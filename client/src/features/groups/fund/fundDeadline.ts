/** CLIENT-GROUP-FUND-2: the InFlow deadline is a calendar day in Vietnam (the server's default is the end of the month there, B30). */
const VN_OFFSET = '+07:00';
const VN_TIME_ZONE = 'Asia/Ho_Chi_Minh';

/** Today's date in Vietnam as `yyyy-MM-dd`. */
export function vietnamToday(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: VN_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

/** The last day of the current month in Vietnam, as `yyyy-MM-dd` (the field's default). */
export function endOfMonthVietnam(now: Date = new Date()): string {
  const [year, month] = vietnamToday(now).split('-').map(Number) as [number, number];
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return `${year}-${String(month).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
}

/** The instant the server stores for a chosen day: the last millisecond of that day in Vietnam. */
export function deadlineIso(day: string): string {
  return new Date(`${day}T23:59:59.999${VN_OFFSET}`).toISOString();
}
