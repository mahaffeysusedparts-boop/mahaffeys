import { addYardDays, yardDate, yardDayStart } from './yardDates';

export type ReportPreset = '1' | '7' | '30' | '365';

export interface ReportWindow {
  start: number;
  end: number;
  label: string;
  days: string[];
}

/** Calendar windows in America/New_York. "Today" is the Lancaster day, and 365 is year to date. */
export function reportWindow(preset: ReportPreset, now = new Date()): ReportWindow {
  const today = yardDate(now);
  const yearStart = `${today.slice(0, 4)}-01-01`;
  const startYmd = preset === '1' ? today : preset === '7' ? addYardDays(today, -6) : preset === '30' ? addYardDays(today, -29) : yearStart;
  const label = preset === '1' ? 'today' : preset === '7' ? 'last 7 days' : preset === '30' ? 'last 30 days' : 'year to date';
  const days: string[] = [];
  for (let cursor = startYmd; cursor <= today && days.length < 400; cursor = addYardDays(cursor, 1)) days.push(cursor);
  return { start: yardDayStart(startYmd), end: yardDayStart(addYardDays(today, 1)), label, days };
}

export function previousReportWindow(preset: ReportPreset, now = new Date()): { start: number; end: number } {
  const current = reportWindow(preset, now);
  if (preset === '365') {
    const today = yardDate(now);
    const [year, month, day] = today.split('-').map(Number);
    const previousYear = year - 1;
    const monthLength = new Date(Date.UTC(previousYear, month, 0)).getUTCDate();
    const sameDay = `${previousYear}-${String(month).padStart(2, '0')}-${String(Math.min(day, monthLength)).padStart(2, '0')}`;
    return { start: yardDayStart(`${previousYear}-01-01`), end: yardDayStart(addYardDays(sameDay, 1)) };
  }
  const lengthDays = preset === '1' ? 1 : preset === '7' ? 7 : 30;
  const today = yardDate(now);
  const currentStart = preset === '1' ? today : addYardDays(today, -(lengthDays - 1));
  const previousStart = addYardDays(currentStart, -lengthDays);
  return { start: yardDayStart(previousStart), end: current.start };
}
