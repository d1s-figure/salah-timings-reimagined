import { describe, expect, it } from 'vitest';
import {
  formatCountdown,
  formatTimeInZone,
  getDaysInGregorianMonth,
  getLocationDateKey,
  isValidTimezone,
  msUntilNextLocationMidnight,
  parseIsoInstantMs,
  shiftDateKey,
  shiftYearMonth,
  to12HourParts,
  to24HourParts,
} from './prayerTime';

describe('prayerTime conversions & timezone correctness', () => {
  it('converts 12:00 AM and 12:00 PM accurately in both directions', () => {
    expect(to12HourParts(0, 0)).toEqual({ hour12: 12, minute: 0, meridiem: 'AM' });
    expect(to12HourParts(0, 45)).toEqual({ hour12: 12, minute: 45, meridiem: 'AM' });
    expect(to12HourParts(12, 0)).toEqual({ hour12: 12, minute: 0, meridiem: 'PM' });
    expect(to12HourParts(12, 15)).toEqual({ hour12: 12, minute: 15, meridiem: 'PM' });
    expect(to12HourParts(13, 5)).toEqual({ hour12: 1, minute: 5, meridiem: 'PM' });

    expect(to24HourParts(12, 0, 'AM')).toEqual({ hour24: 0, minute: 0 });
    expect(to24HourParts(12, 30, 'PM')).toEqual({ hour24: 12, minute: 30 });
    expect(to24HourParts(1, 5, 'PM')).toEqual({ hour24: 13, minute: 5 });
  });

  it('formats 12-hour and 24-hour times strictly in the location timezone regardless of device timezone', () => {
    // 2026-12-10T18:45:00Z is 00:15 next day in Asia/Kolkata (+05:30) and 13:45 in America/New_York (-05:00)
    const instantMs = Date.parse('2026-12-10T18:45:00Z');

    expect(formatTimeInZone(instantMs, 'Asia/Kolkata', '12h')).toBe('12:15 AM');
    expect(formatTimeInZone(instantMs, 'Asia/Kolkata', '24h')).toBe('00:15');

    expect(formatTimeInZone(instantMs, 'America/New_York', '12h')).toBe('1:45 PM');
    expect(formatTimeInZone(instantMs, 'America/New_York', '24h')).toBe('13:45');

    // Exact noon in UTC
    const noonUtc = Date.parse('2026-12-10T12:00:00Z');
    expect(formatTimeInZone(noonUtc, 'UTC', '12h')).toBe('12:00 PM');
    expect(formatTimeInZone(noonUtc, 'UTC', '24h')).toBe('12:00');
  });

  it('resolves location midnight and calendar date independently of device date', () => {
    // 2026-12-10T18:30:00Z = 2026-12-11T00:00:00+05:30 (Kolkata midnight)
    // while in America/New_York it is still 2026-12-10 13:30!
    const kolkataMidnightMs = Date.parse('2026-12-10T18:30:00Z');
    expect(getLocationDateKey(kolkataMidnightMs - 1000, 'Asia/Kolkata')).toBe('2026-12-10');
    expect(getLocationDateKey(kolkataMidnightMs, 'Asia/Kolkata')).toBe('2026-12-11');
    expect(getLocationDateKey(kolkataMidnightMs, 'America/New_York')).toBe('2026-12-10');

    // Time remaining until next midnight in Kolkata from 23:59:00+05:30 is 60s
    const oneMinuteBeforeMidnight = kolkataMidnightMs - 60_000;
    expect(msUntilNextLocationMidnight(oneMinuteBeforeMidnight, 'Asia/Kolkata')).toBe(60_000);
  });

  it('handles DST spring-forward and fall-back transitions cleanly', () => {
    // US Eastern Spring Forward: 2026-03-08 02:00 EST -> 03:00 EDT
    const springFajr = parseIsoInstantMs('2026-03-08T05:10:00-05:00');
    const springIsha = parseIsoInstantMs('2026-03-08T20:10:00-04:00');
    expect(springFajr).not.toBeNull();
    expect(springIsha).not.toBeNull();
    // Elapsed hours from 05:10-05:00 (10:10Z) to 20:10-04:00 (00:10Z+1) is 14 hours (even though clock diff is 15h? Wait: -05 to -04 means 10:10Z -> 00:10Z = 14h!)
    expect(springIsha! - springFajr!).toBe(14 * 3600_000);

    // US Eastern Fall Back: 2026-11-01 02:00 EDT -> 01:00 EST
    expect(shiftDateKey('2026-10-31', 1, 'America/New_York')).toBe('2026-11-01');
    expect(shiftDateKey('2026-11-01', 1, 'America/New_York')).toBe('2026-11-02');
    const fallBackBefore = Date.parse('2026-11-01T05:30:00Z'); // 01:30 EDT (-04:00)
    const fallBackAfter = Date.parse('2026-11-01T06:30:00Z'); // 01:30 EST (-05:00)
    expect(formatTimeInZone(fallBackBefore, 'America/New_York', '24h')).toBe('01:30');
    expect(formatTimeInZone(fallBackAfter, 'America/New_York', '24h')).toBe('01:30');
    expect(fallBackAfter - fallBackBefore).toBe(3600_000);
  });

  it('handles month, year, and leap-year boundaries accurately', () => {
    expect(shiftDateKey('2024-02-28', 1, 'Asia/Kolkata')).toBe('2024-02-29');
    expect(shiftDateKey('2024-02-29', 1, 'Asia/Kolkata')).toBe('2024-03-01');
    expect(shiftDateKey('2025-02-28', 1, 'Asia/Kolkata')).toBe('2025-03-01');
    expect(shiftDateKey('2025-12-31', 1, 'UTC')).toBe('2026-01-01');
    expect(shiftDateKey('2026-01-01', -1, 'UTC')).toBe('2025-12-31');

    expect(getDaysInGregorianMonth(2024, 2)).toBe(29);
    expect(getDaysInGregorianMonth(2025, 2)).toBe(28);
    expect(shiftYearMonth(2026, 12, 1)).toEqual({ year: 2027, month: 1 });
    expect(shiftYearMonth(2026, 1, -1)).toEqual({ year: 2025, month: 12 });
  });

  it('rejects timezone-naive ISO strings and invalid timezones', () => {
    expect(parseIsoInstantMs('2026-12-10T05:00:00')).toBeNull();
    expect(parseIsoInstantMs('05:00')).toBeNull();
    expect(parseIsoInstantMs('not-a-date')).toBeNull();
    expect(parseIsoInstantMs('2026-12-10T05:00:00+05:30')).toBe(Date.parse('2026-12-10T05:00:00+05:30'));

    expect(isValidTimezone('Asia/Kolkata')).toBe(true);
    expect(isValidTimezone('Invalid/Zone')).toBe(false);
  });

  it('formats countdowns cleanly at exact boundaries without negative durations', () => {
    expect(formatCountdown(-5000).display).toBe('00:00:00');
    expect(formatCountdown(0).display).toBe('00:00:00');
    expect(formatCountdown(1).display).toBe('00:00:01');
    expect(formatCountdown(1000).display).toBe('00:00:01');
    expect(formatCountdown(1001).display).toBe('00:00:02');
    expect(formatCountdown(3661_000).display).toBe('01:01:01');
  });
});
