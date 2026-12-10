import { DateTime, Info } from 'luxon';
import type { TimeFormat } from '../domain/types';

const ISO_WITH_ZONE_RE =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})$/;

export function isValidTimezone(timezone: string | undefined | null): boolean {
  if (!timezone || typeof timezone !== 'string') {
    return false;
  }
  return Info.isValidIANAZone(timezone);
}

/**
 * Parses an ISO-8601 timestamp that includes an explicit UTC offset or Z.
 * Rejects timezone-naive strings so the browser's local timezone can never leak in.
 */
export function parseIsoInstantMs(isoString: string | undefined | null): number | null {
  if (!isoString || typeof isoString !== 'string') {
    return null;
  }
  const trimmed = isoString.trim();
  if (!ISO_WITH_ZONE_RE.test(trimmed)) {
    return null;
  }
  const dt = DateTime.fromISO(trimmed, { setZone: true });
  if (!dt.isValid) {
    return null;
  }
  const millis = dt.toMillis();
  return Number.isFinite(millis) ? millis : null;
}

/**
 * Returns YYYY-MM-DD for the given instant in the location's IANA timezone.
 */
export function getLocationDateKey(nowMs: number, timezone: string): string {
  if (!Number.isFinite(nowMs) || !isValidTimezone(timezone)) {
    throw new Error(`Invalid timestamp or timezone: ${String(nowMs)}, ${timezone}`);
  }
  const dt = DateTime.fromMillis(nowMs, { zone: timezone });
  const isoDate = dt.toISODate();
  if (!dt.isValid || !isoDate) {
    throw new Error(`Failed to resolve date in timezone ${timezone}`);
  }
  return isoDate;
}

/**
 * Shifts a YYYY-MM-DD calendar date by `days` in the target timezone,
 * safely handling month, year, leap-year, and DST transitions.
 */
export function shiftDateKey(dateKey: string, days: number, timezone: string): string {
  if (!isValidTimezone(timezone)) {
    throw new Error(`Invalid timezone: ${timezone}`);
  }
  const dt = DateTime.fromISO(dateKey, { zone: timezone });
  if (!dt.isValid) {
    throw new Error(`Invalid dateKey: ${dateKey}`);
  }
  const shifted = dt.plus({ days }).toISODate();
  if (!shifted) {
    throw new Error(`Failed to shift dateKey ${dateKey} by ${days} days`);
  }
  return shifted;
}

/**
 * Converts YYYY-MM-DD to AlAdhan DD-MM-YYYY path parameter format.
 */
export function toAladhanDateParam(dateKey: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey);
  if (!match) {
    throw new Error(`Invalid dateKey format: ${dateKey}`);
  }
  const [, year, month, day] = match;
  return `${day}-${month}-${year}`;
}

/**
 * Converts AlAdhan DD-MM-YYYY string to canonical YYYY-MM-DD after validating calendar date.
 */
export function parseAladhanGregorianDate(ddMmYyyy: string): string | null {
  const match = /^(\d{2})-(\d{2})-(\d{4})$/.exec(ddMmYyyy.trim());
  if (!match) {
    return null;
  }
  const day = Number(match[1]);
  const month = Number(match[2]);
  const year = Number(match[3]);
  const dt = DateTime.fromObject({ year, month, day }, { zone: 'UTC' });
  if (!dt.isValid) {
    return null;
  }
  return dt.toISODate();
}

export function getDateKeyInZoneForInstant(instantMs: number, timezone: string): string | null {
  if (!Number.isFinite(instantMs) || !isValidTimezone(timezone)) {
    return null;
  }
  const dt = DateTime.fromMillis(instantMs, { zone: timezone });
  return dt.isValid ? dt.toISODate() : null;
}

/**
 * Converts 24-hour components (0..23, 0..59) into explicit 12-hour parts.
 * Handles midnight (00:xx -> 12:xx AM) and noon (12:xx -> 12:xx PM).
 */
export function to12HourParts(
  hour24: number,
  minute: number,
): { hour12: number; minute: number; meridiem: 'AM' | 'PM' } {
  if (!Number.isInteger(hour24) || hour24 < 0 || hour24 > 23) {
    throw new Error(`Invalid 24h hour: ${hour24}`);
  }
  if (!Number.isInteger(minute) || minute < 0 || minute > 59) {
    throw new Error(`Invalid minute: ${minute}`);
  }
  const meridiem: 'AM' | 'PM' = hour24 >= 12 ? 'PM' : 'AM';
  const mod = hour24 % 12;
  const hour12 = mod === 0 ? 12 : mod;
  return { hour12, minute, meridiem };
}

/**
 * Converts 12-hour components (1..12, 0..59, AM/PM) into 24-hour components.
 */
export function to24HourParts(
  hour12: number,
  minute: number,
  meridiem: 'AM' | 'PM',
): { hour24: number; minute: number } {
  if (!Number.isInteger(hour12) || hour12 < 1 || hour12 > 12) {
    throw new Error(`Invalid 12h hour: ${hour12}`);
  }
  if (!Number.isInteger(minute) || minute < 0 || minute > 59) {
    throw new Error(`Invalid minute: ${minute}`);
  }
  let hour24 = hour12 % 12;
  if (meridiem === 'PM') {
    hour24 += 12;
  }
  return { hour24, minute };
}

/**
 * Formats an absolute instant in the target location timezone (never the browser timezone).
 */
export function formatTimeInZone(
  instantMs: number,
  timezone: string,
  format: TimeFormat,
): string {
  if (!Number.isFinite(instantMs) || !isValidTimezone(timezone)) {
    return '—';
  }
  const dt = DateTime.fromMillis(instantMs, { zone: timezone });
  if (!dt.isValid) {
    return '—';
  }
  const minuteStr = String(dt.minute).padStart(2, '0');
  if (format === '24h') {
    const hourStr = String(dt.hour).padStart(2, '0');
    return `${hourStr}:${minuteStr}`;
  }
  const { hour12, meridiem } = to12HourParts(dt.hour, dt.minute);
  return `${hour12}:${minuteStr} ${meridiem}`;
}

export function formatTimeWithSecondsInZone(
  instantMs: number,
  timezone: string,
  format: TimeFormat,
): string {
  if (!Number.isFinite(instantMs) || !isValidTimezone(timezone)) {
    return '—';
  }
  const dt = DateTime.fromMillis(instantMs, { zone: timezone });
  if (!dt.isValid) {
    return '—';
  }
  const minuteStr = String(dt.minute).padStart(2, '0');
  const secondStr = String(dt.second).padStart(2, '0');
  if (format === '24h') {
    const hourStr = String(dt.hour).padStart(2, '0');
    return `${hourStr}:${minuteStr}:${secondStr}`;
  }
  const { hour12, meridiem } = to12HourParts(dt.hour, dt.minute);
  return `${hour12}:${minuteStr}:${secondStr} ${meridiem}`;
}

export function formatReadableDateInZone(instantMs: number, timezone: string): string {
  if (!Number.isFinite(instantMs) || !isValidTimezone(timezone)) {
    return '—';
  }
  const dt = DateTime.fromMillis(instantMs, { zone: timezone });
  if (!dt.isValid) {
    return '—';
  }
  return dt.setLocale('en').toFormat('ccc, d LLL yyyy');
}

export function formatTimezoneOffsetLabel(nowMs: number, timezone: string): string {
  if (!Number.isFinite(nowMs) || !isValidTimezone(timezone)) {
    return '';
  }
  const dt = DateTime.fromMillis(nowMs, { zone: timezone });
  if (!dt.isValid) {
    return '';
  }
  return `UTC${dt.toFormat('ZZ')}`;
}

export interface CountdownParts {
  hours: string;
  minutes: string;
  seconds: string;
  display: string;
  totalSeconds: number;
  spokenSummary: string;
}

export function formatCountdown(remainingMs: number): CountdownParts {
  const safeMs = Number.isFinite(remainingMs) && remainingMs > 0 ? remainingMs : 0;
  const totalSeconds = safeMs === 0 ? 0 : Math.ceil(safeMs / 1000);
  const hoursNum = Math.floor(totalSeconds / 3600);
  const minutesNum = Math.floor((totalSeconds % 3600) / 60);
  const secondsNum = totalSeconds % 60;

  const hours = String(hoursNum).padStart(2, '0');
  const minutes = String(minutesNum).padStart(2, '0');
  const seconds = String(secondsNum).padStart(2, '0');

  const spokenParts: string[] = [];
  if (hoursNum > 0) {
    spokenParts.push(`${hoursNum} ${hoursNum === 1 ? 'hour' : 'hours'}`);
  }
  if (minutesNum > 0) {
    spokenParts.push(`${minutesNum} ${minutesNum === 1 ? 'minute' : 'minutes'}`);
  }
  if (hoursNum === 0 && minutesNum === 0) {
    spokenParts.push(`${secondsNum} ${secondsNum === 1 ? 'second' : 'seconds'}`);
  }

  return {
    hours,
    minutes,
    seconds,
    display: `${hours}:${minutes}:${seconds}`,
    totalSeconds,
    spokenSummary: spokenParts.join(' '),
  };
}

export function formatDurationHuman(durationMs: number): string {
  if (!Number.isFinite(durationMs) || durationMs < 0) {
    return '—';
  }
  const totalMinutes = Math.round(durationMs / 60_000);
  if (totalMinutes < 1) {
    return '< 1m';
  }
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours === 0) {
    return `${minutes}m`;
  }
  if (minutes === 0) {
    return `${hours}h`;
  }
  return `${hours}h ${minutes}m`;
}

export function getLocationYearMonth(
  nowMs: number,
  timezone: string,
): { year: number; month: number } {
  if (!Number.isFinite(nowMs) || !isValidTimezone(timezone)) {
    throw new Error(`Invalid timestamp or timezone: ${String(nowMs)}, ${timezone}`);
  }
  const dt = DateTime.fromMillis(nowMs, { zone: timezone });
  return { year: dt.year, month: dt.month };
}

export function shiftYearMonth(
  year: number,
  month: number,
  deltaMonths: number,
): { year: number; month: number } {
  const dt = DateTime.fromObject({ year, month, day: 1 }, { zone: 'UTC' }).plus({
    months: deltaMonths,
  });
  return { year: dt.year, month: dt.month };
}

export function getDaysInGregorianMonth(year: number, month: number): number {
  const dt = DateTime.fromObject({ year, month, day: 1 }, { zone: 'UTC' });
  return dt.daysInMonth ?? 30;
}

export function getMonthLabel(year: number, month: number): string {
  const dt = DateTime.fromObject({ year, month, day: 1 }, { zone: 'UTC' });
  return dt.setLocale('en').toFormat('LLLL yyyy');
}

/**
 * Returns milliseconds remaining until the next local midnight in `timezone` (+ small buffer).
 */
export function msUntilNextLocationMidnight(nowMs: number, timezone: string): number {
  if (!Number.isFinite(nowMs) || !isValidTimezone(timezone)) {
    return 60_000;
  }
  const nowDt = DateTime.fromMillis(nowMs, { zone: timezone });
  const nextMidnight = nowDt.plus({ days: 1 }).startOf('day');
  const diff = nextMidnight.toMillis() - nowMs;
  return diff > 0 ? diff : 60_000;
}
