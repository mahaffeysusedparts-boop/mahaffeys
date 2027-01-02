import type { EquipmentItem } from "@/types/scrap";
import { ApiError } from "./apiClient";
import { apiRequest } from "./apiClient";
import { sharedStorage } from "./sharedStorage";
import { storageService } from "./storageService";

export interface EmployeeSummary {
  id: string;
  displayName: string;
  jobTitle: string;
  phone: string;
  hiredOn: string | null;
  status: "active" | "inactive";
  userId: string | null;
  linkedUsername?: string;
  linkedName?: string;
  linkedRole?: string;
  notes: string;
  certSummary?: { overdue: number; dueSoon: number; current: number };
}

export interface CertificationRecord {
  id: string;
  employeeId: string;
  typeId: string;
  typeName: string;
  kind: string;
  issuedOn: string;
  expiresOn: string | null;
  notes: string;
  fileName: string | null;
  hasFile: boolean;
  window: "current" | "due_soon" | "overdue";
  employeeName?: string;
}

export interface TrainingAssignment {
  id: string;
  resourceId: string | null;
  resourceTitle: string;
  assignedAt?: string;
  completedAt: string | null;
  signedOffAt: string | null;
  templateId?: string | null;
}

export interface WorkforceIncident {
  id: string;
  kind: "incident" | "near_miss";
  occurredOn: string;
  employeeId: string | null;
  employeeName: string | null;
  equipmentId: string | null;
  equipmentName: string;
  description: string;
  createdAt: string;
  photos: Array<{ id: string; fileName: string; contentType: string; byteSize: number }>;
}

async function sendForm<T>(path: string, fields: Record<string, string>, files: File[] = []): Promise<T> {
  const body = new FormData();
  for (const [key, value] of Object.entries(fields)) body.set(key, value);
  for (const file of files) body.append("file", file);
  const response = await fetch(path, { method: "POST", body, credentials: "include" });
  const payload = await response.json().catch(() => null) as { statusMessage?: string; message?: string } | T | null;
  if (!response.ok) {
    const message = payload && typeof payload === "object" && "statusMessage" in payload ? payload.statusMessage || payload.message : null;
    throw new ApiError(message || `Could not save (${response.status})`, response.status);
  }
  return payload as T;
}

export const workforceService = {
  listEmployees: () => apiRequest<{ employees: EmployeeSummary[] }>("/api/workforce/employees"),
  createEmployee: (body: { displayName: string; jobTitle?: string; phone?: string; hiredOn?: string; notes?: string }) =>
    apiRequest<EmployeeSummary>("/api/workforce/employees", { method: "POST", body: JSON.stringify(body) }),
  getEmployee: (id: string) => apiRequest<{
    employee: EmployeeSummary;
    certifications: CertificationRecord[];
    training: TrainingAssignment[];
    incidents: WorkforceIncident[];
    contacts?: Array<{ id: string; name: string; relationship: string; phone: string; notes: string }>;
    documents?: Array<{ id: string; kind: string; fileName: string; contentType: string; byteSize: number; createdAt: string }>;
  }>(`/api/workforce/employees/${id}`),
  updateEmployee: (id: string, body: Record<string, unknown>) =>
    apiRequest<EmployeeSummary>(`/api/workforce/employees/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  linkableUsers: () => apiRequest<{ users: Array<{ id: string; fullName: string; username: string; role: string; status: string }> }>("/api/workforce/linkable-users"),
  me: () => apiRequest<{ employee: EmployeeSummary | null; signoffTypeIds: string[] }>("/api/workforce/me"),
  expiring: () => apiRequest<{ overdue: CertificationRecord[]; dueSoon: CertificationRecord[] }>("/api/workforce/expiring"),
  certificationTypes: () => apiRequest<{ types: Array<{ id: string; name: string; defaultValidMonths: number | null; kind: string }> }>("/api/workforce/certification-types"),
  updateCertificationType: (id: string, defaultValidMonths: number) =>
    apiRequest(`/api/workforce/certification-types/${id}`, { method: "PATCH", body: JSON.stringify({ defaultValidMonths }) }),
  addCertification: (fields: Record<string, string>, file: File | null) =>
    sendForm<CertificationRecord>("/api/workforce/certifications", fields, file ? [file] : []),
  deleteCertification: (id: string) => apiRequest<{ deleted: boolean }>(`/api/workforce/certifications/${id}`, { method: "DELETE" }),
  myTraining: () => apiRequest<{ assignments: TrainingAssignment[] }>("/api/workforce/training/mine"),
  assignTraining: (employeeId: string, resourceId: string) =>
    apiRequest("/api/workforce/training", { method: "POST", body: JSON.stringify({ employeeId, resourceId }) }),
  completeTraining: (id: string) => apiRequest(`/api/workforce/training/${id}/complete`, { method: "POST" }),
  signOffTraining: (id: string) => apiRequest(`/api/workforce/training/${id}/sign-off`, { method: "POST" }),
  templates: () => apiRequest<{ templates: Array<{ id: string; name: string; kind: string; items: Array<{ id: string; resourceId: string | null; resourceTitle: string }> }> }>("/api/workforce/training-templates"),
  saveTemplate: (id: string, body: { name: string; items: Array<{ resourceId: string }> }) =>
    apiRequest(`/api/workforce/training-templates/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  applyTemplate: (id: string, employeeId: string) =>
    apiRequest<{ created: number }>(`/api/workforce/training-templates/${id}/apply`, { method: "POST", body: JSON.stringify({ employeeId }) }),
  machineChecks: (equipmentId = "") => apiRequest<{ checks: Array<{ id: string; hourReading: number; failed: boolean; notes: string; checkedOn: string; employeeName: string; items: Array<{ label: string; passed: boolean }> }> }>(`/api/workforce/machine-checks${equipmentId ? `?equipmentId=${encodeURIComponent(equipmentId)}` : ""}`),
  logMachineCheck: async (body: { equipmentId: string; hourReading: number; notes?: string; greased?: boolean; confirmJump?: boolean; items: Array<{ label: string; passed: boolean }> }) => {
    const result = await apiRequest<{ id: string; failed: boolean; summary: string; equipment: EquipmentItem[] }>("/api/workforce/machine-checks", { method: "POST", body: JSON.stringify(body) });
    const serialized = JSON.stringify(result.equipment);
    sharedStorage.setItem("mahaffeys_equipment", serialized);
    storageService.refreshCacheFromStorage("mahaffeys_equipment", result.equipment);
    return result;
  },
  incidents: (equipmentId = "") => apiRequest<{ incidents: WorkforceIncident[] }>(`/api/workforce/incidents${equipmentId ? `?equipmentId=${encodeURIComponent(equipmentId)}` : ""}`),
  createIncident: (fields: Record<string, string>, files: File[]) => sendForm<{ id: string }>("/api/workforce/incidents", fields, files),
  addContact: (body: { employeeId: string; name: string; relationship?: string; phone: string; notes?: string }) =>
    apiRequest("/api/workforce/contacts", { method: "POST", body: JSON.stringify(body) }),
  deleteContact: (id: string) => apiRequest(`/api/workforce/contacts/${id}`, { method: "DELETE" }),
  addDocument: (fields: Record<string, string>, file: File) => sendForm("/api/workforce/documents", fields, [file]),
};
