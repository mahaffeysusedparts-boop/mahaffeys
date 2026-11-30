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
