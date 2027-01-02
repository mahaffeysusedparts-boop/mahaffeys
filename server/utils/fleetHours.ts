import { randomUUID } from "node:crypto";
import { createError } from "nitro/h3";
import type { PoolClient } from "pg";
import type { EquipmentItem, HourReading, HourReadingSource, MaintenanceLogEntry, MaintenancePart, ServiceItem } from "../../src/types/scrap";
import { listDueServices } from "../../src/utils/fleetDue";
import { hasPageAccess } from "../../src/utils/pageAccess";
import { applyCheckedServices, rebuildServiceHistory } from "../../src/utils/serviceApply";
import { hourJumpNeedsConfirm, parseHourReading } from "../../src/utils/serviceSchedule";
import { applyStarterSchedules, MACHINE_LEARN_LINKS } from "../../src/utils/starterSchedules";
import { isIsoDate } from "../../src/utils/certStatus";
import { yardDate } from "../../src/utils/yardDates";
import { auditFor, recordAudit } from "./audit";
import type { PublicUser } from "./auth";
import { query, withTransaction } from "./db";
import { lockFinancialState, putState, stateValue } from "./financialState";
import { resizePhoto } from "./publicInventoryPhotos";
import type { WorkforceUpload } from "./workforceFiles";

const fail = (statusCode: number, statusMessage: string): never => {
  throw createError({ statusCode, statusMessage });
};

const text = (value: unknown, max: number) => String(value ?? "").replace(/\0/g, "").trim().slice(0, max);
const today = () => yardDate(new Date());

export function canLogFleet(role: string) {
  return role === "admin" || role === "yard_manager" || role === "yard_employee";
}

export function canAdminFleet(role: string) {
  return role === "admin";
}

async function seedIfNeeded() {
  const stored = (await query("SELECT value FROM app_state WHERE key = 'mahaffeys_equipment'")).rows[0]?.value;
  const equipment = (Array.isArray(stored) ? stored : []) as EquipmentItem[];
  if (!equipment.length) return;
  const seeded = applyStarterSchedules(equipment);
  if (!seeded.changed) return;
  await query(
    `INSERT INTO app_state (key, value, updated_at) VALUES ('mahaffeys_equipment', $1::jsonb, NOW())
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = EXCLUDED.updated_at`,
    [JSON.stringify(seeded.equipment)],
  );
}

async function requireFleetUser(user: PublicUser) {
  const settings = (await query("SELECT value FROM app_state WHERE key = 'mahaffeys_settings'")).rows[0]?.value as { rolePageAccess?: Record<string, string[]> } | undefined;
  if (!hasPageAccess(user.role, "fleet", settings?.rolePageAccess)) fail(403, "Fleet access is required.");
  await seedIfNeeded();
}

async function audit(user: PublicUser, action: string, entity: string, entityId: string, detail: Record<string, unknown>) {
  await recordAudit(auditFor(user, { action, entity, entityId, detail }));
}

async function readEquipment(client: PoolClient) {
  return stateValue<EquipmentItem[]>(client, "mahaffeys_equipment", []);
}

async function readLogs(client: PoolClient) {
  return stateValue<MaintenanceLogEntry[]>(client, "mahaffeys_maintenance_logs", []);
}

function machineOrFail(equipment: EquipmentItem[], equipmentId: string) {
  const machine = equipment.find((item) => item.id === equipmentId);
  if (!machine) fail(404, "That machine is not on the fleet list.");
  return machine;
}

function mapReading(row: Record<string, unknown>): HourReading {
  return {
    id: String(row.id),
    equipmentId: String(row.equipment_id),
    reading: Number(row.reading),
    recordedAt: row.recorded_at instanceof Date ? row.recorded_at.toISOString() : String(row.recorded_at),
    recordedBy: String(row.recorded_by ?? ""),
    recordedByName: String(row.recorded_by_name ?? ""),
    source: row.source as HourReadingSource,
    reason: String(row.reason ?? "") || undefined,
    previousReading: row.previous_reading == null ? undefined : Number(row.previous_reading),
    voided: row.voided === true,
    voidReason: String(row.void_reason ?? "") || undefined,
  };
}

async function latestReading(client: PoolClient, equipmentId: string, fallback: number) {
  const result = await client.query(
    `SELECT reading FROM equipment_hour_readings
     WHERE equipment_id = $1 AND voided = FALSE
     ORDER BY recorded_at DESC, reading DESC LIMIT 1`,
    [equipmentId],
  );
  if (result.rows[0]) return Number(result.rows[0].reading);
  return fallback;
}

async function insertReading(client: PoolClient, input: {
  equipmentId: string;
  reading: number;
  user: PublicUser;
  source: HourReadingSource;
  reason?: string;
  previousReading: number;
}) {
  const id = randomUUID();
  await client.query(
    `INSERT INTO equipment_hour_readings
      (id, equipment_id, reading, recorded_by, recorded_by_name, source, reason, previous_reading)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
    [id, input.equipmentId, input.reading, input.user.id, input.user.fullName, input.source, input.reason ?? "", input.previousReading],
  );
  return id;
}

function stampMeter(machine: EquipmentItem, reading: number, user: PublicUser): EquipmentItem {
  return {
    ...machine,
    meterReading: reading,
    lastHourReadingAt: new Date().toISOString(),
    lastHourReadingBy: user.fullName,
  };
}

export async function ensureFleetSeed(database: { query: PoolClient["query"] }) {
  for (const link of MACHINE_LEARN_LINKS) {
    await database.query(
      `INSERT INTO learn_resources (id, title, category, kind, summary, external_url, sort_order)
       VALUES ($1, $2, 'Equipment', 'link', $3, $4, 20)
       ON CONFLICT (id) DO NOTHING`,
      [link.id, link.title, link.summary, link.url],
    );
  }
  const stored = (await database.query("SELECT value FROM app_state WHERE key = 'mahaffeys_equipment'")).rows[0]?.value;
  const equipment = (Array.isArray(stored) ? stored : []) as EquipmentItem[];
  if (!equipment.length) return;
  const seeded = applyStarterSchedules(equipment);
  if (seeded.changed) {
    await database.query(
      `INSERT INTO app_state (key, value, updated_at) VALUES ('mahaffeys_equipment', $1::jsonb, NOW())
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = EXCLUDED.updated_at`,
      [JSON.stringify(seeded.equipment)],
    );
  }
  for (const machine of seeded.equipment) {
    const existing = await database.query("SELECT id FROM equipment_hour_readings WHERE equipment_id = $1 LIMIT 1", [machine.id]);
    if (existing.rows[0]) continue;
    const checks = await database.query(
      "SELECT hour_reading, created_at, created_by FROM machine_checks WHERE equipment_id = $1 ORDER BY created_at ASC",
      [machine.id],
    );
    for (const check of checks.rows) {
      await database.query(
        `INSERT INTO equipment_hour_readings
          (id, equipment_id, reading, recorded_at, recorded_by, recorded_by_name, source, previous_reading)
         VALUES ($1,$2,$3,$4,$5,$6,'pre_start',$7)`,
        [randomUUID(), machine.id, Number(check.hour_reading), check.created_at, check.created_by, "", null],
      );
    }
    if (!checks.rows.length && Number.isFinite(machine.meterReading)) {
      await database.query(
        `INSERT INTO equipment_hour_readings
          (id, equipment_id, reading, recorded_by_name, source, reason)
         VALUES ($1,$2,$3,'Imported','admin_correction','Imported from the existing hour meter')`,
        [randomUUID(), machine.id, machine.meterReading],
      );
    }
  }
}

function assertReadingAllowed(previous: number, reading: number, confirmJump: boolean, allowLower: boolean) {
  if (reading < previous && !allowLower) fail(400, "That hour reading is below the last one. An administrator can correct it with a reason.");
  if (hourJumpNeedsConfirm(previous, reading) && !confirmJump) {
    fail(409, `Is this right? The meter jumped from ${previous} to ${reading} hours.`);
  }
}

export async function listHourReadings(user: PublicUser, equipmentId: string) {
  await requireFleetUser(user);
  const result = await query(
    `SELECT * FROM equipment_hour_readings
     WHERE ($1 = '' OR equipment_id = $1)
     ORDER BY recorded_at DESC LIMIT 200`,
    [equipmentId],
  );
  return { readings: result.rows.map((row) => mapReading(row)) };
}

export async function logHourReading(user: PublicUser, body: Record<string, unknown>) {
  await requireFleetUser(user);
  if (!canLogFleet(user.role)) fail(403, "Your role cannot log machine hours.");
  const equipmentId = text(body.equipmentId, 80);
  const reading = parseHourReading(body.reading ?? body.hourReading);
  if (!equipmentId) fail(400, "Choose a machine.");
  if (reading == null) fail(400, "Enter the hour meter.");
  const confirmJump = body.confirmJump === true;
  const saved = await withTransaction(async (client) => {
    await lockFinancialState(client);
    const equipment = await readEquipment(client);
    const machine = machineOrFail(equipment, equipmentId);
    const previous = await latestReading(client, equipmentId, machine.meterReading ?? 0);
    assertReadingAllowed(previous, reading, confirmJump, false);
    const id = await insertReading(client, { equipmentId, reading, user, source: "quick_entry", previousReading: previous });
    const next = equipment.map((item) => item.id === equipmentId ? stampMeter(item, reading, user) : item);
    await putState(client, "mahaffeys_equipment", next, user.id);
    return { id, equipment: next, reading };
  });
  await audit(user, "fleet.hours", "equipment", equipmentId, { reading, source: "quick_entry" });
  return saved;
}

export async function correctHourReading(user: PublicUser, body: Record<string, unknown>) {
  await requireFleetUser(user);
  if (!canAdminFleet(user.role)) fail(403, "Only an administrator can correct a reading or record a meter replacement.");
  const equipmentId = text(body.equipmentId, 80);
  const reading = parseHourReading(body.reading ?? body.hourReading);
  const reason = text(body.reason, 500);
  const replacement = body.meterReplacement === true;
  if (!equipmentId) fail(400, "Choose a machine.");
  if (reading == null) fail(400, "Enter the hour meter.");
  if (!reason) fail(400, "Enter a reason for the correction.");
  const saved = await withTransaction(async (client) => {
    await lockFinancialState(client);
    const equipment = await readEquipment(client);
    const machine = machineOrFail(equipment, equipmentId);
    const previous = await latestReading(client, equipmentId, machine.meterReading ?? 0);
    const id = await insertReading(client, {
      equipmentId,
      reading,
      user,
      source: replacement ? "meter_replacement" : "admin_correction",
      reason,
      previousReading: previous,
    });
    const next = equipment.map((item) => item.id === equipmentId ? stampMeter(item, reading, user) : item);
    await putState(client, "mahaffeys_equipment", next, user.id);
    return { id, equipment: next, reading };
  });
  await audit(user, replacement ? "fleet.meter_replacement" : "fleet.hours_correct", "equipment", equipmentId, { reading, reason });
  return saved;
}

export async function voidHourReading(user: PublicUser, body: Record<string, unknown>) {
  await requireFleetUser(user);
  if (!canAdminFleet(user.role)) fail(403, "Only an administrator can void a reading.");
  const readingId = text(body.id, 80);
  const reason = text(body.reason, 500);
  if (!readingId) fail(400, "Choose a reading.");
  if (!reason) fail(400, "Enter a reason for voiding the reading.");
  const saved = await withTransaction(async (client) => {
    await lockFinancialState(client);
    const row = (await client.query("SELECT * FROM equipment_hour_readings WHERE id = $1", [readingId])).rows[0];
    if (!row) fail(404, "That reading was not found.");
    if (row.voided) fail(400, "That reading is already voided.");
    await client.query(
      "UPDATE equipment_hour_readings SET voided = TRUE, void_reason = $2, voided_by = $3, voided_at = NOW() WHERE id = $1",
      [readingId, reason, user.id],
    );
    const equipment = await readEquipment(client);
    const machine = machineOrFail(equipment, String(row.equipment_id));
    const previous = await latestReading(client, machine.id, machine.meterReading ?? 0);
    const next = equipment.map((item) => item.id === machine.id ? stampMeter(item, previous, user) : item);
    await putState(client, "mahaffeys_equipment", next, user.id);
    return { equipment: next, reading: previous };
  });
  await audit(user, "fleet.hours_void", "equipment_hour_reading", readingId, { reason });
  return saved;
}

export async function recordPreStartHours(client: PoolClient, user: PublicUser, machine: EquipmentItem, reading: number, confirmJump: boolean) {
  const previous = await latestReading(client, machine.id, machine.meterReading ?? 0);
  assertReadingAllowed(previous, reading, confirmJump, false);
  await insertReading(client, { equipmentId: machine.id, reading, user, source: "pre_start", previousReading: previous });
  return previous;
}

function parseParts(value: unknown): MaintenancePart[] {
  if (!Array.isArray(value)) return [];
  return value.slice(0, 30).map((part) => {
    const row = part as Record<string, unknown>;
    return {
      description: text(row.description, 200),
      partNumber: text(row.partNumber, 80),
      qty: Number.isFinite(Number(row.qty)) ? Math.max(0, Number(row.qty)) : 0,
    };
  }).filter((part) => part.description || part.partNumber);
}

function parseServiceIds(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.map((id) => text(id, 80)).filter(Boolean))].slice(0, 40);
}

export async function logService(user: PublicUser, fields: Record<string, unknown>, photo?: WorkforceUpload) {
  await requireFleetUser(user);
  if (!canLogFleet(user.role)) fail(403, "Your role cannot log machine service.");
  const equipmentId = text(fields.equipmentId, 80);
  const reading = fields.meterReading === "" || fields.meterReading == null ? null : parseHourReading(fields.meterReading);
  const completedAt = text(fields.completedAt, 10) || today();
  if (!equipmentId) fail(400, "Choose a machine.");
  if (!isIsoDate(completedAt)) fail(400, "Enter the service date.");
  if (fields.meterReading != null && fields.meterReading !== "" && reading == null) fail(400, "Enter the hour meter.");
  const confirmJump = fields.confirmJump === true || fields.confirmJump === "true";
  const serviceItemIds = parseServiceIds(typeof fields.serviceItemIds === "string" ? JSON.parse(String(fields.serviceItemIds || "[]")) : fields.serviceItemIds);
  const parts = parseParts(typeof fields.parts === "string" ? JSON.parse(String(fields.parts || "[]")) : fields.parts);
  const notes = text(fields.notes, 4000);
  const performedBy = text(fields.performedBy, 120);
  const cost = fields.cost === "" || fields.cost == null ? undefined : Number(fields.cost);
  if (cost != null && (!Number.isFinite(cost) || cost < 0)) fail(400, "Enter a valid cost.");

  let resized: { fileName: string; contentType: string; data: Buffer } | null = null;
  if (photo) {
    if (!photo.contentType.startsWith("image/")) fail(400, "Upload a photo of the receipt or the work.");
    const bytes = await resizePhoto(photo.data, photo.contentType, 1600);
    resized = { fileName: photo.fileName.replace(/\.[^.]+$/, "") + ".jpg", contentType: "image/jpeg", data: bytes };
  }

  const saved = await withTransaction(async (client) => {
    await lockFinancialState(client);
    const equipment = await readEquipment(client);
    const logs = await readLogs(client);
    const machine = machineOrFail(equipment, equipmentId);
    const previous = await latestReading(client, equipmentId, machine.meterReading ?? 0);
    let nextMeter = machine.meterReading ?? 0;
    if (reading != null) {
      if (reading >= previous) {
        assertReadingAllowed(previous, reading, confirmJump, false);
        await insertReading(client, { equipmentId, reading, user, source: "service", previousReading: previous });
        nextMeter = reading;
      }
    }
    const logId = randomUUID();
    const photoIds: string[] = [];
    if (resized) {
      const photoId = randomUUID();
      await client.query(
        `INSERT INTO equipment_service_photos (id, maintenance_log_id, equipment_id, file_name, content_type, byte_size, content)
         VALUES ($1,$2,$3,$4,$5,$6,$7)`,
        [photoId, logId, equipmentId, resized.fileName, resized.contentType, resized.data.length, resized.data],
      );
      photoIds.push(photoId);
    }
    const log: MaintenanceLogEntry = {
      id: logId,
      equipmentId,
      completedAt,
      notes,
      meterReading: reading ?? undefined,
      performedBy: performedBy || user.fullName,
      cost,
      vendor: text(fields.vendor, 120) || undefined,
      taskType: serviceItemIds.length ? "Inspection" : "Repair",
      serviceItemId: serviceItemIds[0],
      serviceItemIds,
      parts,
      recordedBy: user.fullName,
      recordedById: user.id,
      photoIds,
    };
    const nextLogs = [log, ...logs];
    const nextEquipment = equipment.map((item) => {
      if (item.id !== equipmentId) return item;
      const stamped = reading != null && reading >= previous ? stampMeter(item, nextMeter, user) : item;
      return {
        ...stamped,
        lastServiceDate: completedAt,
        serviceItems: applyCheckedServices(stamped.serviceItems ?? [], serviceItemIds, reading ?? stamped.meterReading, completedAt),
      };
    });
    await putState(client, "mahaffeys_maintenance_logs", nextLogs, user.id);
    await putState(client, "mahaffeys_equipment", nextEquipment, user.id);
    return { log, equipment: nextEquipment, logs: nextLogs };
  });
  await audit(user, "fleet.service", "maintenance_log", saved.log.id, { equipmentId, services: serviceItemIds });
  return saved;
}

export async function voidServiceLog(user: PublicUser, body: Record<string, unknown>) {
  await requireFleetUser(user);
  if (!canAdminFleet(user.role)) fail(403, "Only an administrator can void a service entry.");
  const logId = text(body.id, 80);
  const reason = text(body.reason, 500);
  if (!logId) fail(400, "Choose a service entry.");
  if (!reason) fail(400, "Enter a reason for voiding the entry.");
  const saved = await withTransaction(async (client) => {
    await lockFinancialState(client);
    const logs = await readLogs(client);
    const log = logs.find((entry) => entry.id === logId);
    if (!log) fail(404, "That service entry was not found.");
    if (log.voided) fail(400, "That service entry is already voided.");
    const nextLogs = logs.map((entry) => entry.id === logId ? { ...entry, voided: true, voidReason: reason, voidedBy: user.fullName, voidedAt: new Date().toISOString() } : entry);
    const equipment = await readEquipment(client);
    const nextEquipment = equipment.map((item) => item.id === log.equipmentId
      ? { ...item, serviceItems: rebuildServiceHistory(item.serviceItems ?? [], nextLogs, item.id) }
      : item);
    await putState(client, "mahaffeys_maintenance_logs", nextLogs, user.id);
    await putState(client, "mahaffeys_equipment", nextEquipment, user.id);
    return { logs: nextLogs, equipment: nextEquipment };
  });
  await audit(user, "fleet.service_void", "maintenance_log", logId, { reason });
  return saved;
}

export async function saveServiceSchedule(user: PublicUser, body: Record<string, unknown>) {
  await requireFleetUser(user);
  if (!canAdminFleet(user.role)) fail(403, "Only an administrator can edit a service schedule.");
  const equipmentId = text(body.equipmentId, 80);
  const items = Array.isArray(body.serviceItems) ? body.serviceItems as ServiceItem[] : null;
  if (!equipmentId || !items) fail(400, "Choose a machine and its services.");
  const cleaned = items.slice(0, 40).map((item, index) => ({
    id: text(item.id, 80) || `svc-${index + 1}`,
    name: text(item.name, 200),
    intervalHours: item.intervalHours && Number(item.intervalHours) > 0 ? Number(item.intervalHours) : undefined,
    intervalDays: item.intervalDays && Number(item.intervalDays) > 0 ? Number(item.intervalDays) : undefined,
    lastServiceHours: item.lastServiceHours == null || item.lastServiceHours === ("" as unknown) ? undefined : Number(item.lastServiceHours),
    lastServiceDate: item.lastServiceDate && isIsoDate(String(item.lastServiceDate).slice(0, 10)) ? String(item.lastServiceDate).slice(0, 10) : undefined,
    enabled: item.enabled !== false,
    sourceUrl: text(item.sourceUrl, 500) || undefined,
    sourceNote: text(item.sourceNote, 500) || undefined,
    lastServiceUnknown: item.lastServiceUnknown === true,
  })).filter((item) => item.name);
  const learnResourceIds = Array.isArray(body.learnResourceIds) ? body.learnResourceIds.map((id) => text(id, 80)).filter(Boolean).slice(0, 20) : undefined;
  const saved = await withTransaction(async (client) => {
    await lockFinancialState(client);
    const equipment = await readEquipment(client);
    machineOrFail(equipment, equipmentId);
    const next = equipment.map((item) => item.id === equipmentId ? {
      ...item,
      serviceItems: cleaned,
      learnResourceIds: learnResourceIds ?? item.learnResourceIds,
    } : item);
    await putState(client, "mahaffeys_equipment", next, user.id);
    return { equipment: next };
  });
  await audit(user, "fleet.schedule", "equipment", equipmentId, { count: cleaned.length });
  return saved;
}

export async function setupLastService(user: PublicUser, body: Record<string, unknown>) {
  await requireFleetUser(user);
  if (!canAdminFleet(user.role)) fail(403, "Only an administrator can record when a service was last done.");
  const equipmentId = text(body.equipmentId, 80);
  const serviceId = text(body.serviceId, 80);
  const lastServiceHours = body.lastServiceHours == null || body.lastServiceHours === "" ? undefined : parseHourReading(body.lastServiceHours);
  const lastServiceDate = text(body.lastServiceDate, 10);
  if (!equipmentId || !serviceId) fail(400, "Choose a machine and a service.");
  if (body.lastServiceHours != null && body.lastServiceHours !== "" && lastServiceHours == null) fail(400, "Enter the hours when it was last done.");
  if (lastServiceDate && !isIsoDate(lastServiceDate)) fail(400, "Enter the date it was last done.");
  if (lastServiceHours == null && !lastServiceDate) fail(400, "Enter the hours or the date of the last service.");
  const saved = await withTransaction(async (client) => {
    await lockFinancialState(client);
    const equipment = await readEquipment(client);
    const machine = machineOrFail(equipment, equipmentId);
    if (!(machine.serviceItems ?? []).some((item) => item.id === serviceId)) fail(404, "That service is not on this machine.");
    const next = equipment.map((item) => item.id === equipmentId ? {
      ...item,
      serviceItems: (item.serviceItems ?? []).map((service) => service.id === serviceId ? {
        ...service,
        lastServiceHours: lastServiceHours ?? service.lastServiceHours,
        lastServiceDate: lastServiceDate || service.lastServiceDate,
        lastServiceUnknown: false,
      } : service),
    } : item);
    await putState(client, "mahaffeys_equipment", next, user.id);
    return { equipment: next };
  });
  await audit(user, "fleet.last_service", "equipment", equipmentId, { serviceId });
  return saved;
}

export async function listDueServiceRows(user: PublicUser) {
  await requireFleetUser(user);
  const stored = (await query("SELECT value FROM app_state WHERE key = 'mahaffeys_equipment'")).rows[0]?.value;
  const equipment = (Array.isArray(stored) ? stored : []) as EquipmentItem[];
  return { services: listDueServices(equipment, today()) };
}

export async function servicePhoto(user: PublicUser, photoId: string) {
  await requireFleetUser(user);
  const result = await query("SELECT file_name, content_type, content FROM equipment_service_photos WHERE id = $1", [photoId]);
  if (!result.rows[0]) fail(404, "That photo was not found.");
  return result.rows[0] as { file_name: string; content_type: string; content: Buffer };
}

export async function listServicePhotos(user: PublicUser, logId: string) {
  await requireFleetUser(user);
  const result = await query(
    "SELECT id, file_name, content_type, byte_size FROM equipment_service_photos WHERE maintenance_log_id = $1 ORDER BY created_at",
    [logId],
  );
  return { photos: result.rows.map((row) => ({ id: row.id, fileName: row.file_name, contentType: row.content_type, byteSize: row.byte_size })) };
}
