/** The typed reason is what gets stored. An empty box is not a saved reason. */
export function reconciliationReason(reason: string): string | null {
  const clean = reason.trim();
  return clean ? clean : null;
}
