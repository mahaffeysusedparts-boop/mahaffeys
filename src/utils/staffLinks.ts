/** Staff search opens the yard record, not the public catalog. */
export function staffVehiclePath(id: string): string {
  return `/yard-vehicles/${encodeURIComponent(id)}`;
}

export const DEFAULT_YARD_NAME = "Mahaffey's Used Cars & Parts";
export const DEFAULT_CUSTOMER_ID_STATE = 'SC';
