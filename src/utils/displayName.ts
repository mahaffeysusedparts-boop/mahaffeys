function titleWord(word: string): string {
  if (!word) return word;
  if (word !== word.toLowerCase() && word !== word.toUpperCase()) return word;
  const lower = word.toLowerCase();
  return lower.charAt(0).toUpperCase() + lower.slice(1);
}

/** Display-only capitalization. Stored names are left unchanged. */
export function displayPersonName(value: string | null | undefined): string {
  if (!value) return "";
  return value.trim().split(/\s+/).filter(Boolean).map(titleWord).join(" ");
}
