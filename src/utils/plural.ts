export function plural(count: number, singular: string, pluralForm = `${singular}s`): string {
  const amount = Number.isFinite(count) ? count : 0;
  return `${amount} ${amount === 1 ? singular : pluralForm}`;
}
