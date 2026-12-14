const eastern = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', ...options });

export function yardDate(value: string | Date): string {
  const parts = eastern({ year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date(value));
  const values = Object.fromEntries(parts.map((part)=>[part.type,part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

export function yardWeekday(value: string | Date): string {
  return eastern({ weekday: 'short' }).format(new Date(value));
}

/** The Lancaster yard is closed on Sunday. Comparisons should skip that day. */
export function isYardClosedDay(value: string | Date): boolean {
  return yardWeekday(value) === 'Sun';
}

export function previousOpenDay(value: string | Date): Date {
  const cursor = new Date(value);
  for (let step = 0; step < 14; step += 1) {
    cursor.setTime(cursor.getTime() - 24 * 60 * 60 * 1000);
    if (!isYardClosedDay(cursor)) return new Date(cursor);
  }
  return new Date(cursor);
}

export function yardWeekdayName(value: string | Date): string {
  return eastern({ weekday: 'long' }).format(new Date(value));
}

export function yardDateTime(value: string | Date): string {
  return eastern({
    month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit',
  }).format(new Date(value));
}

/** UTC instant when the Lancaster calendar day starts. */
export function yardDayStart(ymd: string): number {
  const [year, month, day] = ymd.split('-').map(Number);
  const formatter = eastern({ hour12: false, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });
  let utc = Date.UTC(year, month - 1, day, 5, 0, 0);
  for (let step = 0; step < 4; step += 1) {
    const parts = Object.fromEntries(formatter.formatToParts(new Date(utc)).map((part) => [part.type, part.value]));
    const hour = Number(parts.hour) % 24;
    const shown = Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day), hour, Number(parts.minute), Number(parts.second));
    utc += Date.UTC(year, month - 1, day, 0, 0, 0) - shown;
  }
  return utc;
}

export function addYardDays(ymd: string, days: number): string {
  return yardDate(new Date(yardDayStart(ymd) + (days * 24 + 12) * 60 * 60 * 1000));
}
