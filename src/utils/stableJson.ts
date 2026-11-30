/** Canonical JSON for dirty checks. Key order is ignored; array order is not. */
export function stableValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stableValue);
  if (value && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, item]) => item !== undefined)
      .sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0));
    return Object.fromEntries(entries.map(([key, item]) => [key, stableValue(item)]));
  }
  return value;
}

export function stableSerialize(value: unknown): string {
  const parsed = typeof value === "string" ? JSON.parse(value) as unknown : value;
  return JSON.stringify(stableValue(parsed));
}

export function sameState(left: unknown, right: unknown): boolean {
  try {
    return stableSerialize(left) === stableSerialize(right);
  } catch {
    return false;
  }
}
