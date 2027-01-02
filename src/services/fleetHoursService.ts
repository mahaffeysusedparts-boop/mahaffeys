import type { EquipmentItem, HourReading, MaintenanceLogEntry } from "@/types/scrap";
import type { DueServiceRow } from "@/utils/fleetDue";
import { ApiError, apiRequest } from "./apiClient";
import { sharedStorage } from "./sharedStorage";
import { storageService } from "./storageService";

function refreshEquipment(equipment: EquipmentItem[]) {
  sharedStorage.setItem("mahaffeys_equipment", JSON.stringify(equipment));
  storageService.refreshCacheFromStorage("mahaffeys_equipment", equipment);
}

function refreshLogs(logs: MaintenanceLogEntry[]) {
  sharedStorage.setItem("mahaffeys_maintenance_logs", JSON.stringify(logs));
  storageService.refreshCacheFromStorage("mahaffeys_maintenance_logs", logs);
}

async function sendForm<T>(path: string, fields: Record<string, string>, file?: File | null): Promise<T> {
  const body = new FormData();
  for (const [key, value] of Object.entries(fields)) body.set(key, value);
  if (file) body.append("file", file);
  const response = await fetch(path, { method: "POST", body, credentials: "include" });
  const payload = await response.json().catch(() => null) as { statusMessage?: string; message?: string } | T | null;
  if (!response.ok) {
    const message = payload && typeof payload === "object" && "statusMessage" in payload ? payload.statusMessage || payload.message : null;
    throw new ApiError(message || `Could not save (${response.status})`, response.status);
  }
  return payload as T;
}

export const fleetHoursService = {
  readings: (equipmentId = "") => apiRequest<{ readings: HourReading[] }>(`/api/fleet/hours${equipmentId ? `?equipmentId=${encodeURIComponent(equipmentId)}` : ""}`),
  dueServices: () => apiRequest<{ services: DueServiceRow[] }>("/api/fleet/due-services"),
  logHours: async (body: { equipmentId: string; reading: number; confirmJump?: boolean }) => {
    const result = await apiRequest<{ id: string; equipment: EquipmentItem[]; reading: number }>("/api/fleet/hours", { method: "POST", body: JSON.stringify(body) });
    refreshEquipment(result.equipment);
    return result;
  },
  correctHours: async (body: { equipmentId: string; reading: number; reason: string; meterReplacement?: boolean }) => {
    const result = await apiRequest<{ id: string; equipment: EquipmentItem[]; reading: number }>("/api/fleet/hours-correct", { method: "POST", body: JSON.stringify(body) });
    refreshEquipment(result.equipment);
    return result;
  },
  voidHours: async (body: { id: string; reason: string }) => {
    const result = await apiRequest<{ equipment: EquipmentItem[]; reading: number }>("/api/fleet/hours-void", { method: "POST", body: JSON.stringify(body) });
    refreshEquipment(result.equipment);
    return result;
  },
  logService: async (fields: Record<string, string>, file?: File | null) => {
    const result = await sendForm<{ log: MaintenanceLogEntry; equipment: EquipmentItem[]; logs: MaintenanceLogEntry[] }>("/api/fleet/service", fields, file);
    refreshEquipment(result.equipment);
    refreshLogs(result.logs);
    return result;
  },
  voidService: async (body: { id: string; reason: string }) => {
    const result = await apiRequest<{ logs: MaintenanceLogEntry[]; equipment: EquipmentItem[] }>("/api/fleet/service-void", { method: "POST", body: JSON.stringify(body) });
    refreshEquipment(result.equipment);
    refreshLogs(result.logs);
    return result;
  },
  saveSchedule: async (body: { equipmentId: string; serviceItems: EquipmentItem["serviceItems"]; learnResourceIds?: string[] }) => {
    const result = await apiRequest<{ equipment: EquipmentItem[] }>("/api/fleet/schedule", { method: "PUT", body: JSON.stringify(body) });
    refreshEquipment(result.equipment);
    return result;
  },
  setupLastService: async (body: { equipmentId: string; serviceId: string; lastServiceHours?: number; lastServiceDate?: string }) => {
    const result = await apiRequest<{ equipment: EquipmentItem[] }>("/api/fleet/last-service", { method: "POST", body: JSON.stringify(body) });
    refreshEquipment(result.equipment);
    return result;
  },
  photoUrl: (photoId: string) => `/api/fleet/photos/${photoId}`,
};
