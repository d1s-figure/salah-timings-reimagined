import { describe, expect, it } from 'vitest';
import {
  analyzeMaghribToFajrInterval,
  computeNightInterval,
  resolvePrayerState,
  validateAndBuildPrayerDay,
} from './schedule';
import { buildMonthlyCsv, buildMonthlyIcs } from './export';
import type { RawPrayerDay, SavedLocation } from './types';

function makeRawDay(
  dateKey: string,
  timings: Partial<RawPrayerDay['timingsIso']> & { timezone?: string; offset?: string } = {},
): RawPrayerDay {
  const tz = timings.timezone ?? 'Asia/Kolkata';
  const off = timings.offset ?? '+05:30';
  return {
    dateKey,
    readableDate: dateKey,
    timingsIso: {
      Fajr: timings.Fajr ?? `${dateKey}T04:22:00${off}`,
      Sunrise: timings.Sunrise ?? `${dateKey}T05:52:00${off}`,
      Dhuhr: timings.Dhuhr ?? `${dateKey}T11:11:00${off}`,
      Asr: timings.Asr ?? `${dateKey}T14:11:00${off}`,
      Maghrib: timings.Maghrib ?? `${dateKey}T16:30:00${off}`,
      Isha: timings.Isha ?? `${dateKey}T17:52:00${off}`,
    },
    gregorian: {
      date: dateKey.split('-').reverse().join('-'),
      day: dateKey.slice(8, 10),
      monthNumber: Number(dateKey.slice(5, 7)),
      monthEn: 'December',
      weekdayEn: 'Thursday',
      year: dateKey.slice(0, 4),
    },
    hijri: {
      date: '01-07-1448',
      day: '1',
      monthNumber: 7,
      monthEn: 'Rajab',
      monthAr: 'رَجَب',
      year: '1448',
      designationAbbreviated: 'AH',
      holidays: [],
      method: 'HJCoSA',
    },
    meta: {
      latitude: 24.8167,
      longitude: 92.8,
      timezone: tz,
      methodId: 1,
      methodName: 'University of Islamic Sciences, Karachi',
      school: 'STANDARD',
      latitudeAdjustmentMethod: 'ANGLE_BASED',
      midnightMode: 'STANDARD',
    },
  };
}

describe('prayer schedule domain engine', () => {
  it('excludes Sunrise as next obligatory prayer and distinguishes active vs post-Sunrise gap', () => {
    const built = validateAndBuildPrayerDay(makeRawDay('2026-12-10'));
    expect(built.ok).toBe(true);
    if (!built.ok) return;
    const today = built.day;

    // Pre-Fajr AFTER Islamic midnight (03:00+05:30; midpoint ~22:26): Isha is NO longer active, next is Fajr
    const preFajr = resolvePrayerState(today, null, Date.parse('2026-12-10T03:00:00+05:30'));
    expect(preFajr.activePrayer).toBeNull();
    expect(preFajr.isPreFajrOvernight).toBe(false);
    expect(preFajr.nextPrayer).toBe('Fajr');

    // Exact Fajr instant (04:22): Fajr becomes active, next obligatory is Dhuhr (NOT Sunrise!)
    const atFajr = resolvePrayerState(today, null, today.instantsMs.Fajr);
    expect(atFajr.activePrayer).toBe('Fajr');
    expect(atFajr.nextPrayer).toBe('Dhuhr');
    expect(atFajr.remainingMs).toBe(today.instantsMs.Dhuhr - today.instantsMs.Fajr);

    // 1ms before Sunrise: still Fajr active
    const justBeforeSunrise = resolvePrayerState(today, null, today.instantsMs.Sunrise - 1);
    expect(justBeforeSunrise.activePrayer).toBe('Fajr');
    expect(justBeforeSunrise.nextPrayer).toBe('Dhuhr');

    // Exact Sunrise instant: Fajr window ends, no obligatory prayer active until Dhuhr
    const atSunrise = resolvePrayerState(today, null, today.instantsMs.Sunrise);
    expect(atSunrise.activePrayer).toBeNull();
    expect(atSunrise.nextPrayer).toBe('Dhuhr');
    expect(atSunrise.remainingMs).toBe(today.instantsMs.Dhuhr - today.instantsMs.Sunrise);
  });

  it('uses tomorrow actual Fajr after Isha instead of shifting today Fajr by 24h', () => {
    const todayRes = validateAndBuildPrayerDay(makeRawDay('2026-12-10'));
    // Tomorrow's Fajr is 2 minutes later (04:24 instead of 04:22)
    const tomorrowRes = validateAndBuildPrayerDay(
      makeRawDay('2026-12-11', {
        Fajr: '2026-12-11T04:24:00+05:30',
        Sunrise: '2026-12-11T05:53:00+05:30',
        Dhuhr: '2026-12-11T11:12:00+05:30',
        Asr: '2026-12-11T14:12:00+05:30',
        Maghrib: '2026-12-11T16:31:00+05:30',
        Isha: '2026-12-11T17:53:00+05:30',
      }),
    );
    expect(todayRes.ok && tomorrowRes.ok).toBe(true);
    if (!todayRes.ok || !tomorrowRes.ok) return;

    // Post-Isha BEFORE Islamic midnight (Maghrib 16:30, next Fajr 04:24 -> midnight 22:27): Isha active, next tomorrow Fajr
    const afterIsha = resolvePrayerState(
      todayRes.day,
      tomorrowRes.day,
      Date.parse('2026-12-10T22:00:00+05:30'),
    );
    expect(afterIsha.activePrayer).toBe('Isha');
    expect(afterIsha.nextPrayer).toBe('Fajr');
    expect(afterIsha.nextPrayerDay).toBe('tomorrow');
    expect(afterIsha.nextPrayerInstantMs).toBe(tomorrowRes.day.instantsMs.Fajr);
    expect(afterIsha.nextPrayerInstantMs).not.toBe(
      todayRes.day.instantsMs.Fajr + 24 * 3600_000,
    );

    // At & after Islamic midnight (22:27 onward): Isha stops tracking, next Fajr stays active
    const atIslamicMidnight = resolvePrayerState(
      todayRes.day,
      tomorrowRes.day,
      Date.parse('2026-12-10T22:27:00+05:30'),
    );
    expect(atIslamicMidnight.activePrayer).toBeNull();
    expect(atIslamicMidnight.nextPrayer).toBe('Fajr');
    expect(atIslamicMidnight.nextPrayerDay).toBe('tomorrow');

    const afterCalendarMidnight = resolvePrayerState(
      tomorrowRes.day,
      null,
      Date.parse('2026-12-11T00:13:00+05:30'),
      todayRes.day,
    );
    expect(afterCalendarMidnight.activePrayer).toBeNull();
    expect(afterCalendarMidnight.nextPrayer).toBe('Fajr');
    expect(afterCalendarMidnight.nextPrayerDay).toBe('today');

    // If tomorrow is unavailable, flag missingTomorrowForNextFajr honestly rather than fabricating
    const missingTomorrow = resolvePrayerState(
      todayRes.day,
      null,
      Date.parse('2026-12-10T22:00:00+05:30'),
    );
    expect(missingTomorrow.missingTomorrowForNextFajr).toBe(true);
    expect(missingTomorrow.nextPrayerInstantMs).toBeNull();
  });

  it('handles ISO timestamps with differing offsets across DST boundary', () => {
    const built = validateAndBuildPrayerDay(
      makeRawDay('2026-03-08', {
        timezone: 'America/New_York',
        Fajr: '2026-03-08T01:45:00-05:00',
        Sunrise: '2026-03-08T07:19:00-04:00',
        Dhuhr: '2026-03-08T13:07:00-04:00',
        Asr: '2026-03-08T16:21:00-04:00',
        Maghrib: '2026-03-08T18:55:00-04:00',
        Isha: '2026-03-08T20:10:00-04:00',
      }),
    );
    expect(built.ok).toBe(true);
    if (!built.ok) return;

    // 01:45-05:00 = 06:45Z, 07:19-04:00 = 11:19Z => difference is 4h34m, NOT 5h34m
    expect(built.day.instantsMs.Sunrise - built.day.instantsMs.Fajr).toBe(
      (4 * 60 + 34) * 60_000,
    );
  });

  it('computes night midpoint and contiguous thirds without gaps or safety margin', () => {
    const today = validateAndBuildPrayerDay(
      makeRawDay('2026-12-10', {
        Maghrib: '2026-12-10T18:00:00+05:30',
        Isha: '2026-12-10T19:30:00+05:30',
      }),
    );
    const tomorrow = validateAndBuildPrayerDay(
      makeRawDay('2026-12-11', {
        Fajr: '2026-12-11T03:00:00+05:30', // 9 hours exact night
      }),
    );
    expect(today.ok && tomorrow.ok).toBe(true);
    if (!today.ok || !tomorrow.ok) return;

    const night = computeNightInterval({
      yesterday: null,
      today: today.day,
      tomorrow: tomorrow.day,
      nowMs: Date.parse('2026-12-10T20:00:00+05:30'),
    });

    expect(night.valid).toBe(true);
    expect(night.totalDurationMs).toBe(9 * 3600_000);
    expect(night.firstThirdEndMs).toBe(Date.parse('2026-12-10T21:00:00+05:30'));
    expect(night.midpointMs).toBe(Date.parse('2026-12-10T22:30:00+05:30'));
    expect(night.lastThirdStartMs).toBe(Date.parse('2026-12-11T00:00:00+05:30'));
    expect(night.nightEndMs).toBe(tomorrow.day.instantsMs.Fajr);
    expect(night.ishaAfterFirstThird).toBe(false);
  });

  it('handles ongoing pre-Fajr overnight interval and detects Isha after first third', () => {
    const yesterday = validateAndBuildPrayerDay(
      makeRawDay('2026-12-09', {
        Maghrib: '2026-12-09T21:00:00+00:00',
        Isha: '2026-12-09T23:10:00+00:00',
        timezone: 'UTC',
        offset: '+00:00',
      }),
    );
    const today = validateAndBuildPrayerDay(
      makeRawDay('2026-12-10', {
        Fajr: '2026-12-10T03:00:00+00:00', // 6-hour night: thirds at 23:00 and 01:00 -> Isha 23:10 > 23:00!
        timezone: 'UTC',
        offset: '+00:00',
      }),
    );
    expect(yesterday.ok && today.ok).toBe(true);
    if (!yesterday.ok || !today.ok) return;

    const night = computeNightInterval({
      yesterday: yesterday.day,
      today: today.day,
      tomorrow: null,
      nowMs: Date.parse('2026-12-10T01:30:00+00:00'),
    });
    expect(night.valid).toBe(true);
    expect(night.scope).toBe('ongoing-overnight');
    expect(night.ishaAfterFirstThird).toBe(true);
  });

  it('accepts very short valid nights and rejects missing/invalid/unreasonable intervals', () => {
    // Valid 12-minute night
    const shortValid = analyzeMaghribToFajrInterval({
      maghribMs: Date.parse('2026-06-21T23:50:00Z'),
      nextFajrMs: Date.parse('2026-06-22T00:02:00Z'),
    });
    expect(shortValid.valid).toBe(true);
    expect(shortValid.totalDurationMs).toBe(12 * 60_000);
    expect(shortValid.firstThirdEndMs).toBe(Date.parse('2026-06-21T23:54:00Z'));
    expect(shortValid.midpointMs).toBe(Date.parse('2026-06-21T23:56:00Z'));
    expect(shortValid.lastThirdStartMs).toBe(Date.parse('2026-06-21T23:58:00Z'));

    // Unreasonable <= 0
    expect(
      analyzeMaghribToFajrInterval({
        maghribMs: Date.parse('2026-06-21T22:00:00Z'),
        nextFajrMs: Date.parse('2026-06-21T21:00:00Z'),
      }).valid,
    ).toBe(false);

    // Unreasonable < 1 min
    expect(
      analyzeMaghribToFajrInterval({
        maghribMs: Date.parse('2026-06-21T23:59:30Z'),
        nextFajrMs: Date.parse('2026-06-22T00:00:00Z'),
      }).valid,
    ).toBe(false);

    // Unreasonable > 20h
    expect(
      analyzeMaghribToFajrInterval({
        maghribMs: Date.parse('2026-12-21T13:00:00Z'),
        nextFajrMs: Date.parse('2026-12-22T10:00:00Z'),
      }).valid,
    ).toBe(false);
  });

  it('rejects missing, malformed, impossible, or unsorted timings', () => {
    const unsorted = validateAndBuildPrayerDay(
      makeRawDay('2026-12-10', {
        Asr: '2026-12-10T10:00:00+05:30', // before Dhuhr!
      }),
    );
    expect(unsorted.ok).toBe(false);

    const malformed = validateAndBuildPrayerDay(
      makeRawDay('2026-12-10', {
        Fajr: 'invalid-iso',
      }),
    );
    expect(malformed.ok).toBe(false);

    const wrongDate = validateAndBuildPrayerDay(
      makeRawDay('2026-12-10', {
        Fajr: '2026-12-11T04:22:00+05:30',
        Sunrise: '2026-12-11T05:52:00+05:30',
        Dhuhr: '2026-12-11T11:11:00+05:30',
        Asr: '2026-12-11T14:11:00+05:30',
        Maghrib: '2026-12-11T16:30:00+05:30',
        Isha: '2026-12-11T17:52:00+05:30',
      }),
    );
    expect(wrongDate.ok).toBe(false);
  });

  it('applies local offsets consistently to state, night intervals, CSV, and ICS exports', () => {
    const built = validateAndBuildPrayerDay(makeRawDay('2026-12-10'), {
      Fajr: -5,
      Sunrise: 0,
      Dhuhr: 10,
      Asr: 0,
      Maghrib: 2,
      Isha: 0,
    });
    expect(built.ok).toBe(true);
    if (!built.ok) return;

    expect(built.day.hasLocalOffsets).toBe(true);
    expect(built.day.instantsMs.Fajr).toBe(Date.parse('2026-12-10T04:17:00+05:30'));
    expect(built.day.instantsMs.Dhuhr).toBe(Date.parse('2026-12-10T11:21:00+05:30'));
    expect(built.day.instantsMs.Maghrib).toBe(Date.parse('2026-12-10T16:32:00+05:30'));

    const loc: SavedLocation = {
      id: 'default-barak-valley',
      name: 'Barak Valley',
      displayName: 'Barak Valley, Assam, India',
      latitude: 24.8167,
      longitude: 92.8,
      timezone: 'Asia/Kolkata',
      source: 'default',
    };

    const csv = buildMonthlyCsv([built.day], loc, '24h');
    expect(csv).toContain('04:17');
    expect(csv).toContain('11:21');
    expect(csv).toContain('Local offset applied');

    const ics = buildMonthlyIcs([built.day], loc, Date.parse('2026-12-10T00:00:00Z'));
    // 04:17+05:30 = 2026-12-09T22:47:00Z
    expect(ics).toContain('DTSTART:20261209T224700Z');
    // 11:21+05:30 = 2026-12-10T05:51:00Z
    expect(ics).toContain('DTSTART:20261210T055100Z');
    expect(ics).toContain('Adjusted +10 min locally');
  });
});
