import { randomUUID } from "node:crypto";
import { createError } from "nitro/h3";
import type { PoolClient } from "pg";
import type { EquipmentItem } from "../../src/types/scrap";
import { certWindow, expiryFromIssue, isIsoDate } from "../../src/utils/certStatus";
import { applyMachineCheck, gradePreUseCheck, machineChecklist, parseHourReading } from "../../src/utils/serviceSchedule";
import { recordPreStartHours } from "./fleetHours";
import { yardDate } from "../../src/utils/yardDates";
import { auditFor, recordAudit } from "./audit";
import type { PublicUser } from "./auth";
import { query, withTransaction } from "./db";
import { lockFinancialState, putState } from "./financialState";
import type { WorkforceUpload } from "./workforceFiles";

const fail = (statusCode: number, statusMessage: string): never => {
  throw createError({ statusCode, statusMessage });
};

const today = () => yardDate(new Date());
const text = (value: unknown, max: number) => String(value ?? "").replace(/\0/g, "").trim().slice(0, max);
const id = () => randomUUID();

export function isManager(role: string) {
  return role === "admin" || role === "yard_manager";
}

function requireManager(user: PublicUser) {
  if (!isManager(user.role)) fail(403, "A yard manager or administrator is required.");
}

function requireAdmin(user: PublicUser) {
  if (user.role !== "admin") fail(403, "Only an administrator can see emergency contacts and hiring paperwork.");
}

async function audit(user: PublicUser, action: string, entity: string, entityId: string, detail: Record<string, unknown>) {
  await recordAudit(auditFor(user, { action, entity, entityId, detail }));
}

interface EmployeeRow {
  id: string;
  display_name: string;
  job_title: string;
  phone: string;
  hired_on: string | null;
  status: "active" | "inactive";
  user_id: string | null;
  notes: string;
  username?: string | null;
  linked_name?: string | null;
  linked_role?: string | null;
}

function mapEmployee(row: EmployeeRow) {
  return {
    id: row.id,
    displayName: row.display_name,
    jobTitle: row.job_title,
    phone: row.phone,
    hiredOn: row.hired_on,
    status: row.status,
    userId: row.user_id,
    linkedUsername: row.username || undefined,
    linkedName: row.linked_name || undefined,
    linkedRole: row.linked_role || undefined,
    notes: row.notes,
  };
}

const EMPLOYEE_SQL = `
  SELECT e.*, u.username, u.full_name AS linked_name, u.role AS linked_role
  FROM employees e
  LEFT JOIN users u ON u.id = e.user_id
`;

async function employeeRow(employeeId: string) {
  const result = await query<EmployeeRow>(`${EMPLOYEE_SQL} WHERE e.id = $1`, [employeeId]);
  return result.rows[0] ?? null;
}

async function requireEmployee(employeeId: string) {
  const row = await employeeRow(employeeId);
  if (!row) fail(404, "That employee was not found.");
  return row;
}

function mapCert(row: Record<string, unknown>, day: string) {
  const expiresOn = (row.expires_on as string | null) ?? null;
  return {
    id: row.id,
    employeeId: row.employee_id,
    typeId: row.type_id,
    typeName: row.type_name,
    kind: row.kind,
    issuedOn: row.issued_on,
    expiresOn,
    notes: row.notes,
    fileName: row.file_name,
    contentType: row.content_type,
    byteSize: row.byte_size,
    hasFile: Boolean(row.file_name),
    window: certWindow(expiresOn, day),
  };
}

const CERT_SQL = `
  SELECT c.id, c.employee_id, c.type_id, t.name AS type_name, t.kind, c.issued_on, c.expires_on,
         c.notes, c.file_name, c.content_type, c.byte_size, c.created_at
  FROM employee_certifications c
  JOIN certification_types t ON t.id = c.type_id
`;

export async function listEmployees(user: PublicUser) {
  requireManager(user);
  const day = today();
  const employees = (await query<EmployeeRow>(`${EMPLOYEE_SQL} ORDER BY e.display_name`)).rows;
  const certs = employees.length
    ? (await query(`${CERT_SQL} WHERE c.employee_id = ANY($1::text[])`, [employees.map((employee) => employee.id)])).rows
    : [];
  return {
    employees: employees.map((employee) => {
      const mine = certs.filter((cert) => cert.employee_id === employee.id).map((cert) => mapCert(cert, day));
      return {
        ...mapEmployee(employee),
        certSummary: {
          overdue: mine.filter((cert) => cert.window === "overdue").length,
          dueSoon: mine.filter((cert) => cert.window === "due_soon").length,
          current: mine.filter((cert) => cert.window === "current").length,
        },
      };
    }),
  };
}

export async function createEmployee(user: PublicUser, body: Record<string, unknown>) {
  requireManager(user);
  const displayName = text(body.displayName, 120);
  if (!displayName) fail(400, "Enter the employee's name.");
  const hiredOn = text(body.hiredOn, 10);
  if (hiredOn && !isIsoDate(hiredOn)) fail(400, "Hire date must be a real date.");
  const employeeId = id();
  await query(
    `INSERT INTO employees (id, display_name, job_title, phone, hired_on, notes) VALUES ($1, $2, $3, $4, $5, $6)`,
    [employeeId, displayName, text(body.jobTitle, 80), text(body.phone, 40), hiredOn || null, text(body.notes, 2000)],
  );
  await audit(user, "employee.create", "employee", employeeId, { displayName });
  return mapEmployee((await requireEmployee(employeeId)));
}

async function assertLinkTarget(actor: PublicUser, userId: string) {
  const result = await query<{ id: string; role: string }>("SELECT id, role FROM users WHERE id = $1", [userId]);
  const account = result.rows[0];
  if (!account) fail(404, "That login was not found.");
  if (actor.role !== "admin" && !["yard_employee", "scale_operator"].includes(account.role)) {
    fail(403, "Managers can link yard employee and scale operator logins. An administrator can link any login.");
  }
}

export async function updateEmployee(user: PublicUser, employeeId: string, body: Record<string, unknown>) {
  requireManager(user);
  const current = await requireEmployee(employeeId);
  const displayName = text(body.displayName, 120);
  if (!displayName) fail(400, "Enter the employee's name.");
  const hiredOn = text(body.hiredOn, 10);
  if (hiredOn && !isIsoDate(hiredOn)) fail(400, "Hire date must be a real date.");
  const status = body.status === "inactive" ? "inactive" : "active";
  let userId: string | null = null;
  if (body.userId != null && text(body.userId, 80)) {
    userId = text(body.userId, 80);
    if (userId !== current.user_id) await assertLinkTarget(user, userId);
    const taken = await query("SELECT id FROM employees WHERE user_id = $1 AND id <> $2", [userId, employeeId]);
    if (taken.rows[0]) fail(409, "That login is already linked to an employee.");
  }
  try {
    await query(
      `UPDATE employees SET display_name = $2, job_title = $3, phone = $4, hired_on = $5, status = $6, user_id = $7, notes = $8, updated_at = NOW() WHERE id = $1`,
      [employeeId, displayName, text(body.jobTitle, 80), text(body.phone, 40), hiredOn || null, status, userId, text(body.notes, 2000)],
    );
  } catch (error) {
    if ((error as { code?: string }).code === "23505") fail(409, "That login is already linked to an employee.");
    throw error;
  }
  await audit(user, "employee.update", "employee", employeeId, { displayName, userId });
  return mapEmployee(await requireEmployee(employeeId));
}

export async function linkableUsers(user: PublicUser) {
  requireManager(user);
  const limited = user.role !== "admin";
  const result = await query<{ id: string; full_name: string; username: string; role: string; status: string }>(
    `SELECT id, full_name, username, role, status FROM users ${limited ? "WHERE role IN ('yard_employee', 'scale_operator')" : ""} ORDER BY full_name`,
  );
  return {
    users: result.rows.map((row) => ({ id: row.id, fullName: row.full_name, username: row.username, role: row.role, status: row.status })),
  };
}

export async function myWorkforce(user: PublicUser) {
  const employee = (await query<EmployeeRow>(`${EMPLOYEE_SQL} WHERE e.user_id = $1`, [user.id])).rows[0];
  if (!employee) return { employee: null, signoffTypeIds: [] as string[] };
  const day = today();
  const certs = (await query(`${CERT_SQL} WHERE c.employee_id = $1`, [employee.id])).rows.map((row) => mapCert(row, day));
  return {
    employee: mapEmployee(employee),
    signoffTypeIds: certs.filter((cert) => cert.kind === "machine_signoff" && cert.window === "current").map((cert) => String(cert.typeId)),
  };
}

export async function certificationTypes() {
  const result = await query("SELECT id, name, default_valid_months, kind, sort_order FROM certification_types ORDER BY sort_order");
  return {
    types: result.rows.map((row) => ({
      id: row.id,
      name: row.name,
      defaultValidMonths: row.default_valid_months,
      kind: row.kind,
      sortOrder: row.sort_order,
    })),
  };
}

export async function updateCertificationType(user: PublicUser, typeId: string, body: Record<string, unknown>) {
  requireManager(user);
  const existing = await query("SELECT id, kind FROM certification_types WHERE id = $1", [typeId]);
  if (!existing.rows[0]) fail(404, "That certification type was not found.");
  if (existing.rows[0].kind === "machine_signoff") fail(400, "Machine sign-offs do not expire.");
  const months = Number(body.defaultValidMonths);
  if (!Number.isInteger(months) || months < 1 || months > 120) fail(400, "Validity must be a whole number of months from 1 to 120.");
  await query("UPDATE certification_types SET default_valid_months = $2 WHERE id = $1", [typeId, months]);
  await audit(user, "certification_type.update", "certification_type", typeId, { defaultValidMonths: months });
  return { id: typeId, defaultValidMonths: months };
}

export async function expiringCertifications(user: PublicUser) {
  requireManager(user);
  const day = today();
  const rows = (await query(`
    ${CERT_SQL.replace("SELECT", "SELECT e.display_name AS employee_name,")}
    JOIN employees e ON e.id = c.employee_id
    WHERE c.expires_on IS NOT NULL
    ORDER BY c.expires_on
  `)).rows;
  const items = rows.map((row) => ({ ...mapCert(row, day), employeeName: row.employee_name as string })).filter((item) => item.window !== "current");
  return {
    overdue: items.filter((item) => item.window === "overdue"),
    dueSoon: items.filter((item) => item.window === "due_soon"),
  };
}

async function trainingFor(employeeId: string) {
  const result = await query(`
    SELECT id, employee_id, resource_id, resource_title, template_id, assigned_at, completed_at, signed_off_at, signed_off_by
    FROM training_assignments WHERE employee_id = $1 ORDER BY assigned_at DESC
  `, [employeeId]);
  return result.rows.map((row) => ({
    id: row.id,
    employeeId: row.employee_id,
    resourceId: row.resource_id,
    resourceTitle: row.resource_title,
    templateId: row.template_id,
    assignedAt: row.assigned_at,
    completedAt: row.completed_at,
    signedOffAt: row.signed_off_at,
    signedOffBy: row.signed_off_by,
  }));
}

async function incidentsFor(employeeId: string) {
  return listIncidentRows("WHERE i.employee_id = $1", [employeeId]);
}

export async function getEmployee(user: PublicUser, employeeId: string) {
  const employee = await requireEmployee(employeeId);
  const self = employee.user_id === user.id;
  if (!isManager(user.role) && !self) fail(403, "You can open your own employee profile.");
  const day = today();
  const certifications = (await query(`${CERT_SQL} WHERE c.employee_id = $1 ORDER BY t.sort_order, c.issued_on DESC`, [employeeId])).rows.map((row) => mapCert(row, day));
  const training = await trainingFor(employeeId);
  const incidents = await incidentsFor(employeeId);
  const admin = user.role === "admin";
  const contacts = admin
    ? (await query("SELECT id, name, relationship, phone, notes FROM employee_emergency_contacts WHERE employee_id = $1 ORDER BY name", [employeeId])).rows
    : undefined;
  const documents = admin
    ? (await query("SELECT id, kind, file_name, content_type, byte_size, created_at FROM employee_documents WHERE employee_id = $1 ORDER BY created_at DESC", [employeeId])).rows.map((row) => ({
      id: row.id, kind: row.kind, fileName: row.file_name, contentType: row.content_type, byteSize: row.byte_size, createdAt: row.created_at,
    }))
    : undefined;
  return { employee: mapEmployee(employee), certifications, training, incidents, contacts, documents };
}

export async function addCertification(user: PublicUser, fields: Record<string, string>, file: WorkforceUpload | null) {
  requireManager(user);
  const employeeId = text(fields.employeeId, 80);
  const typeId = text(fields.typeId, 80);
  const issuedOn = text(fields.issuedOn, 10);
  await requireEmployee(employeeId);
  if (!isIsoDate(issuedOn)) fail(400, "Enter the date the card was issued.");
  const type = (await query<{ id: string; default_valid_months: number | null; kind: string }>("SELECT id, default_valid_months, kind FROM certification_types WHERE id = $1", [typeId])).rows[0];
  if (!type) fail(404, "That certification type was not found.");
  let expiresOn = text(fields.expiresOn, 10) || null;
  if (type.kind === "machine_signoff") expiresOn = null;
  else if (!expiresOn) expiresOn = expiryFromIssue(issuedOn, type.default_valid_months);
  if (expiresOn && !isIsoDate(expiresOn)) fail(400, "Expiry must be a real date.");
  const certId = id();
  await query(
    `INSERT INTO employee_certifications (id, employee_id, type_id, issued_on, expires_on, notes, file_name, content_type, byte_size, content, created_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
    [certId, employeeId, typeId, issuedOn, expiresOn, text(fields.notes, 2000), file?.fileName ?? null, file?.contentType ?? null, file?.data.length ?? null, file?.data ?? null, user.id],
  );
  await audit(user, "certification.create", "employee_certification", certId, { employeeId, typeId, expiresOn });
  const row = (await query(`${CERT_SQL} WHERE c.id = $1`, [certId])).rows[0];
  return mapCert(row, today());
}

export async function deleteCertification(user: PublicUser, certId: string) {
  requireManager(user);
  const result = await query("DELETE FROM employee_certifications WHERE id = $1 RETURNING id", [certId]);
  if (!result.rows[0]) fail(404, "That certification was not found.");
  await audit(user, "certification.delete", "employee_certification", certId, {});
  return { deleted: true };
}

export async function certificationFile(user: PublicUser, certId: string) {
  const result = await query<{ employee_id: string; file_name: string | null; content_type: string | null; content: Buffer | string | null; user_id: string | null }>(`
    SELECT c.employee_id, c.file_name, c.content_type, c.content, e.user_id
    FROM employee_certifications c JOIN employees e ON e.id = c.employee_id WHERE c.id = $1
  `, [certId]);
  const row = result.rows[0];
  if (!row?.content || !row.file_name) fail(404, "That card photo was not found.");
  if (!isManager(user.role) && row.user_id !== user.id) fail(403, "You can open your own certification file.");
  return row;
}

async function resourceTitle(resourceId: string) {
  const result = await query<{ title: string }>("SELECT title FROM learn_resources WHERE id = $1", [resourceId]);
  if (!result.rows[0]) fail(404, "That Learn guide was not found.");
  return result.rows[0].title;
}

export async function assignTraining(user: PublicUser, body: Record<string, unknown>) {
  requireManager(user);
  const employeeId = text(body.employeeId, 80);
  const resourceId = text(body.resourceId, 80);
  await requireEmployee(employeeId);
  const title = await resourceTitle(resourceId);
  const assignmentId = id();
  await query(
    `INSERT INTO training_assignments (id, employee_id, resource_id, resource_title, assigned_by) VALUES ($1,$2,$3,$4,$5)`,
    [assignmentId, employeeId, resourceId, title, user.id],
  );
  await audit(user, "training.assign", "training_assignment", assignmentId, { employeeId, resourceTitle: title });
  return { id: assignmentId, employeeId, resourceId, resourceTitle: title };
}

export async function myTraining(user: PublicUser) {
  const result = await query(`
    SELECT a.id, a.resource_id, a.resource_title, a.assigned_at, a.completed_at, a.signed_off_at
    FROM training_assignments a
    JOIN employees e ON e.id = a.employee_id
    WHERE e.user_id = $1
    ORDER BY a.assigned_at DESC
  `, [user.id]);
  return {
    assignments: result.rows.map((row) => ({
      id: row.id,
      resourceId: row.resource_id,
      resourceTitle: row.resource_title,
      assignedAt: row.assigned_at,
      completedAt: row.completed_at,
      signedOffAt: row.signed_off_at,
    })),
  };
}

async function assignmentAccess(user: PublicUser, assignmentId: string) {
  const result = await query<{ id: string; user_id: string | null }>(`
    SELECT a.id, e.user_id FROM training_assignments a JOIN employees e ON e.id = a.employee_id WHERE a.id = $1
  `, [assignmentId]);
  const row = result.rows[0];
  if (!row) fail(404, "That assignment was not found.");
  if (!isManager(user.role) && row.user_id !== user.id) fail(403, "You can update training assigned to you.");
  return row;
}

export async function completeTraining(user: PublicUser, assignmentId: string) {
  await assignmentAccess(user, assignmentId);
  await query("UPDATE training_assignments SET completed_at = COALESCE(completed_at, NOW()) WHERE id = $1", [assignmentId]);
  await audit(user, "training.complete", "training_assignment", assignmentId, {});
  return { id: assignmentId, completed: true };
}

export async function signOffTraining(user: PublicUser, assignmentId: string) {
  requireManager(user);
  await assignmentAccess(user, assignmentId);
  await query(
    "UPDATE training_assignments SET completed_at = COALESCE(completed_at, NOW()), signed_off_at = COALESCE(signed_off_at, NOW()), signed_off_by = COALESCE(signed_off_by, $2) WHERE id = $1",
    [assignmentId, user.id],
  );
  await audit(user, "training.signoff", "training_assignment", assignmentId, {});
  return { id: assignmentId, signedOff: true };
}

export async function listTemplates(user: PublicUser) {
  requireManager(user);
  const templates = (await query("SELECT id, name, kind FROM training_templates ORDER BY kind DESC, name")).rows;
  const items = (await query("SELECT id, template_id, resource_id, resource_title, sort_order FROM training_template_items ORDER BY sort_order")).rows;
  return {
    templates: templates.map((template) => ({
      id: template.id,
      name: template.name,
      kind: template.kind,
      items: items.filter((item) => item.template_id === template.id).map((item) => ({
        id: item.id, resourceId: item.resource_id, resourceTitle: item.resource_title, sortOrder: item.sort_order,
      })),
    })),
  };
}

export async function saveTemplate(user: PublicUser, templateId: string | null, body: Record<string, unknown>) {
  requireManager(user);
  const name = text(body.name, 120) || "New hire checklist";
  const rawItems = Array.isArray(body.items) ? body.items.slice(0, 40) : [];
  const resolved: Array<{ resourceId: string; title: string }> = [];
  for (const item of rawItems) {
    const resourceId = text((item as { resourceId?: string }).resourceId, 80);
    if (!resourceId) continue;
    resolved.push({ resourceId, title: await resourceTitle(resourceId) });
  }
  const savedId = await withTransaction(async (client) => {
    let nextId = templateId;
    if (nextId) {
      const existing = await client.query("SELECT id FROM training_templates WHERE id = $1", [nextId]);
      if (!existing.rows[0]) fail(404, "That checklist was not found.");
      await client.query("UPDATE training_templates SET name = $2, updated_at = NOW() WHERE id = $1", [nextId, name]);
      await client.query("DELETE FROM training_template_items WHERE template_id = $1", [nextId]);
    } else {
      nextId = id();
      await client.query("INSERT INTO training_templates (id, name, kind, created_by) VALUES ($1, $2, 'custom', $3)", [nextId, name, user.id]);
    }
    for (const [index, item] of resolved.entries()) {
      await client.query(
        "INSERT INTO training_template_items (id, template_id, resource_id, resource_title, sort_order) VALUES ($1,$2,$3,$4,$5)",
        [id(), nextId, item.resourceId, item.title, (index + 1) * 10],
      );
    }
    return nextId;
  });
  await audit(user, "training.template", "training_template", savedId, { name, count: resolved.length });
  return { id: savedId, name, count: resolved.length };
}

export async function applyTemplate(user: PublicUser, templateId: string, body: Record<string, unknown>) {
  requireManager(user);
  const employeeId = text(body.employeeId, 80);
  await requireEmployee(employeeId);
  const template = await query("SELECT id FROM training_templates WHERE id = $1", [templateId]);
  if (!template.rows[0]) fail(404, "That checklist was not found.");
  const items = (await query<{ resource_id: string | null; resource_title: string }>(
    "SELECT resource_id, resource_title FROM training_template_items WHERE template_id = $1 ORDER BY sort_order",
    [templateId],
  )).rows;
  const created = await withTransaction(async (client) => {
    const ids: string[] = [];
    for (const item of items) {
      const open = await client.query(
        "SELECT id FROM training_assignments WHERE employee_id = $1 AND resource_id IS NOT DISTINCT FROM $2 AND completed_at IS NULL",
        [employeeId, item.resource_id],
      );
      if (open.rows[0]) continue;
      let title = item.resource_title;
      if (item.resource_id) {
        const current = await client.query("SELECT title FROM learn_resources WHERE id = $1", [item.resource_id]);
        if (current.rows[0]?.title) title = current.rows[0].title as string;
      }
      const assignmentId = id();
      await client.query(
        `INSERT INTO training_assignments (id, employee_id, resource_id, resource_title, template_id, assigned_by) VALUES ($1,$2,$3,$4,$5,$6)`,
        [assignmentId, employeeId, item.resource_id, title, templateId, user.id],
      );
      ids.push(assignmentId);
    }
    return ids;
  });
  await audit(user, "training.apply", "training_template", templateId, { employeeId, created: created.length });
  return { created: created.length };
}

async function readEquipment(client: PoolClient) {
  const result = await client.query("SELECT value FROM app_state WHERE key = 'mahaffeys_equipment'");
  const value = result.rows[0]?.value;
  return (Array.isArray(value) ? value : []) as EquipmentItem[];
}

export async function logMachineCheck(user: PublicUser, body: Record<string, unknown>) {
  const equipmentId = text(body.equipmentId, 80);
  const hourReading = parseHourReading(body.hourReading);
  if (!equipmentId) fail(400, "Choose a machine.");
  if (hourReading == null) fail(400, "Enter the hour meter.");
  const notes = text(body.notes, 2000);
  const greased = body.greased === true;
  const confirmJump = body.confirmJump === true;
  const submitted = Array.isArray(body.items) ? body.items as Array<{ label?: string; passed?: boolean }> : [];
  const saved = await withTransaction(async (client) => {
    await lockFinancialState(client);
    const equipment = await readEquipment(client);
    const machine = equipment.find((item) => item.id === equipmentId);
    if (!machine) fail(404, "That machine is not on the fleet list.");
    const employee = (await client.query<EmployeeRow>("SELECT * FROM employees WHERE user_id = $1 AND status = 'active'", [user.id])).rows[0];
    if (!employee) fail(403, "Ask a manager to link your login to your employee profile.");
    if (!machine.signoffTypeId) fail(400, "Set a machine sign-off on this machine before a check can be logged.");
    const certs = await client.query(
      "SELECT expires_on FROM employee_certifications WHERE employee_id = $1 AND type_id = $2",
      [employee.id, machine.signoffTypeId],
    );
    const day = today();
    const current = certs.rows.some((row) => !row.expires_on || (isIsoDate(String(row.expires_on)) && String(row.expires_on) >= day));
    if (!current) fail(403, "Only an operator with a current sign-off for this machine can log the pre-use check.");
    await recordPreStartHours(client, user, machine, hourReading, confirmJump);
    const graded = gradePreUseCheck(machineChecklist(machine), submitted);
    if (graded.error) fail(400, graded.error);
    const checkId = id();
    await client.query(
      `INSERT INTO machine_checks (id, equipment_id, equipment_name, employee_id, hour_reading, items, failed, notes, checked_on, created_by, greased)
       VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7,$8,$9,$10,$11)`,
      [checkId, equipmentId, machine.name, employee.id, hourReading, JSON.stringify(graded.items), graded.failed, notes, day, user.id, greased],
    );
    const next = applyMachineCheck(equipment, equipmentId, { hourReading, failed: graded.failed, summary: graded.summary }).map((item) => (
      item.id === equipmentId ? { ...item, lastHourReadingAt: new Date().toISOString(), lastHourReadingBy: user.fullName } : item
    ));
    await putState(client, "mahaffeys_equipment", next, user.id);
    return { id: checkId, failed: graded.failed, summary: graded.summary, equipment: next };
  });
  await audit(user, "machine_check.create", "machine_check", saved.id, { equipmentId, failed: saved.failed });
  return saved;
}

export async function listMachineChecks(equipmentId: string) {
  const result = await query(`
    SELECT c.id, c.equipment_id, c.equipment_name, c.hour_reading, c.items, c.failed, c.notes, c.checked_on, c.created_at, c.greased, e.display_name
    FROM machine_checks c JOIN employees e ON e.id = c.employee_id
    WHERE ($1 = '' OR c.equipment_id = $1)
    ORDER BY c.created_at DESC LIMIT 40
  `, [equipmentId]);
  return {
    checks: result.rows.map((row) => ({
      id: row.id,
      equipmentId: row.equipment_id,
      equipmentName: row.equipment_name,
      hourReading: Number(row.hour_reading),
      items: row.items,
      failed: row.failed,
      notes: row.notes,
      checkedOn: row.checked_on,
      createdAt: row.created_at,
      greased: row.greased === true,
      employeeName: row.display_name,
    })),
  };
}

function mapIncident(row: Record<string, unknown>, photos: Array<Record<string, unknown>>) {
  return {
    id: row.id,
    kind: row.kind,
    occurredOn: row.occurred_on,
    employeeId: row.employee_id,
    employeeName: row.employee_name,
    equipmentId: row.equipment_id,
    equipmentName: row.equipment_name,
    description: row.description,
    reportedBy: row.reported_by,
    createdAt: row.created_at,
    photos: photos.filter((photo) => photo.incident_id === row.id).map((photo) => ({
      id: photo.id, fileName: photo.file_name, contentType: photo.content_type, byteSize: photo.byte_size,
    })),
  };
}

async function listIncidentRows(where: string, values: unknown[]) {
  const rows = (await query(`
    SELECT i.*, e.display_name AS employee_name
    FROM incidents i LEFT JOIN employees e ON e.id = i.employee_id
    ${where}
    ORDER BY i.occurred_on DESC, i.created_at DESC LIMIT 100
  `, values)).rows;
  const photos = rows.length
    ? (await query("SELECT id, incident_id, file_name, content_type, byte_size FROM incident_photos WHERE incident_id = ANY($1::text[])", [rows.map((row) => row.id)])).rows
    : [];
  return rows.map((row) => mapIncident(row, photos));
}

export async function listIncidents(user: PublicUser, equipmentId: string) {
  if (isManager(user.role)) {
    const where = equipmentId ? "WHERE i.equipment_id = $1" : "";
    return { incidents: await listIncidentRows(where, equipmentId ? [equipmentId] : []) };
  }
  const where = equipmentId
    ? "WHERE i.equipment_id = $2 AND (i.reported_by = $1 OR e.user_id = $1)"
    : "WHERE i.reported_by = $1 OR e.user_id = $1";
  return { incidents: await listIncidentRows(where, equipmentId ? [user.id, equipmentId] : [user.id]) };
}

export async function createIncident(user: PublicUser, fields: Record<string, string>, files: WorkforceUpload[]) {
  const kind = fields.kind === "near_miss" ? "near_miss" : fields.kind === "incident" ? "incident" : "";
  if (!kind) fail(400, "Choose incident or near miss.");
  const occurredOn = text(fields.occurredOn, 10);
  if (!isIsoDate(occurredOn)) fail(400, "Enter the date it happened.");
  const description = text(fields.description, 4000);
  if (description.length < 3) fail(400, "Describe what happened.");
  const employeeId = text(fields.employeeId, 80);
  if (!employeeId) fail(400, "Link the report to an employee.");
  const employee = await requireEmployee(employeeId);
  if (!isManager(user.role)) {
    const mine = (await query("SELECT id FROM employees WHERE user_id = $1", [user.id])).rows[0];
    if (!mine || mine.id !== employeeId) fail(403, "You can file a report for your own employee profile.");
  }
  const equipmentId = text(fields.equipmentId, 80) || null;
  let equipmentName = text(fields.equipmentName, 120);
  if (equipmentId) {
    const stored = (await query("SELECT value FROM app_state WHERE key = 'mahaffeys_equipment'")).rows[0]?.value;
    const match = Array.isArray(stored) ? (stored as EquipmentItem[]).find((item) => item.id === equipmentId) : undefined;
    if (match) equipmentName = match.name;
  }
  if (files.length > 4) fail(400, "Attach up to 4 photos.");
  const incidentId = id();
  await withTransaction(async (client) => {
    await client.query(
      `INSERT INTO incidents (id, kind, occurred_on, employee_id, equipment_id, equipment_name, description, reported_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [incidentId, kind, occurredOn, employee.id, equipmentId, equipmentName, description, user.id],
    );
    for (const file of files) {
      await client.query(
        `INSERT INTO incident_photos (id, incident_id, file_name, content_type, byte_size, content) VALUES ($1,$2,$3,$4,$5,$6)`,
        [id(), incidentId, file.fileName, file.contentType, file.data.length, file.data],
      );
    }
  });
  await audit(user, "incident.create", "incident", incidentId, { kind, employeeId, equipmentId });
  return { id: incidentId };
}

export async function incidentPhoto(user: PublicUser, incidentId: string, photoId: string) {
  const result = await query<{ file_name: string; content_type: string; content: Buffer | string; reported_by: string | null; user_id: string | null }>(`
    SELECT p.file_name, p.content_type, p.content, i.reported_by, e.user_id
    FROM incident_photos p
    JOIN incidents i ON i.id = p.incident_id
    LEFT JOIN employees e ON e.id = i.employee_id
    WHERE p.id = $1 AND p.incident_id = $2
  `, [photoId, incidentId]);
  const row = result.rows[0];
  if (!row) fail(404, "That photo was not found.");
  if (!isManager(user.role) && row.reported_by !== user.id && row.user_id !== user.id) fail(403, "You can open photos on your own reports.");
  return row;
}

export async function addContact(user: PublicUser, body: Record<string, unknown>) {
  requireAdmin(user);
  const employeeId = text(body.employeeId, 80);
  await requireEmployee(employeeId);
  const name = text(body.name, 120);
  const phone = text(body.phone, 40);
  if (!name || !phone) fail(400, "Enter the contact's name and phone.");
  const contactId = id();
  await query(
    `INSERT INTO employee_emergency_contacts (id, employee_id, name, relationship, phone, notes) VALUES ($1,$2,$3,$4,$5,$6)`,
    [contactId, employeeId, name, text(body.relationship, 80), phone, text(body.notes, 500)],
  );
  await audit(user, "employee.contact", "employee", employeeId, { contactId });
  return { id: contactId, name, relationship: text(body.relationship, 80), phone, notes: text(body.notes, 500) };
}

export async function deleteContact(user: PublicUser, contactId: string) {
  requireAdmin(user);
  const result = await query("DELETE FROM employee_emergency_contacts WHERE id = $1 RETURNING id", [contactId]);
  if (!result.rows[0]) fail(404, "That contact was not found.");
  return { deleted: true };
}

export async function addDocument(user: PublicUser, fields: Record<string, string>, file: WorkforceUpload) {
  requireAdmin(user);
  const employeeId = text(fields.employeeId, 80);
  const kind = fields.kind === "w4" || fields.kind === "i9" ? fields.kind : "";
  if (!kind) fail(400, "Choose W-4 or I-9.");
  await requireEmployee(employeeId);
  const docId = id();
  await query(
    `INSERT INTO employee_documents (id, employee_id, kind, file_name, content_type, byte_size, content, uploaded_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
    [docId, employeeId, kind, file.fileName, file.contentType, file.data.length, file.data, user.id],
  );
  await audit(user, "employee.document", "employee_document", docId, { employeeId, kind });
  return { id: docId, kind, fileName: file.fileName };
}

export async function documentFile(user: PublicUser, docId: string) {
  requireAdmin(user);
  const result = await query<{ file_name: string; content_type: string; content: Buffer | string }>(
    "SELECT file_name, content_type, content FROM employee_documents WHERE id = $1",
    [docId],
  );
  const row = result.rows[0];
  if (!row) fail(404, "That document was not found.");
  return row;
}
