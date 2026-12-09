/** A yard PIN is 4 to 6 digits. It is never a password replacement by itself. */
export function isPin(value: unknown): value is string {
  return typeof value === "string" && /^[0-9]{4,6}$/.test(value);
}

export function canResetPin(role: string | null | undefined) {
  return role === "admin" || role === "yard_manager";
}
