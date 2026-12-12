/** Calendar-only values stay in local time; UTC conversion can change the day. */
const CALENDAR_MS_CACHE = new Map<string, number | null>();
const MAX_CALENDAR_CACHE = 4000;

export function localDateISO(date: Date) {
  return `${String(date.getFullYear()).padStart(4, '0')}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export function parseCalendarDateMs(value?: string): number | null {
  if (!value || value.length !== 10 || value.charCodeAt(4) !== 45 || value.charCodeAt(7) !== 45) {
    return null;
  }
  const cached = CALENDAR_MS_CACHE.get(value);
  if (cached !== undefined) {
    return cached;
  }
  const year = Number(value.slice(0, 4));
  const month = Number(value.slice(5, 7));
  const day = Number(value.slice(8, 10));
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day) || month < 1 || month > 12 || day < 1 || day > 31) {
    CALENDAR_MS_CACHE.set(value, null);
    return null;
  }
  const date = new Date(0);
  date.setFullYear(year, month - 1, day);
  date.setHours(0, 0, 0, 0);
  const valid = date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day;
  const ms = valid ? date.getTime() : null;
  if (CALENDAR_MS_CACHE.size >= MAX_CALENDAR_CACHE) {
    CALENDAR_MS_CACHE.clear();
  }
  CALENDAR_MS_CACHE.set(value, ms);
  return ms;
}

export function parseCalendarDate(value?: string): Date | null {
  const ms = parseCalendarDateMs(value);
  return ms === null ? null : new Date(ms);
}
