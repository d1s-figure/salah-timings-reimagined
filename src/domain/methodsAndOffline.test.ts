import { describe, expect, it } from 'vitest';
import {
  DEFAULT_PRAYER_OFFSETS,
  isInSouthAsiaKarachiBounds,
  resolveAutoCalculationMethod,
  resolveEffectiveCalculationMethod,
} from './methods';
import {
  computeLocalMonthlyPrayerSchedule,
  computeLocalPrayerDay,
  resolveOfflineTimezone,
} from './offlinePrayerEngine';
import { computeNightInterval, validateAndBuildPrayerDay } from './schedule';
import type { ScheduleQueryParams } from './types';

describe('regional auto calculation method & South Asia guarantee', () => {
  const southAsiaCases = [
    { name: 'Silchar', lat: 24.8333, lon: 92.7789, code: 'IN', country: 'India', tz: 'Asia/Kolkata' },
    { name: 'Guwahati', lat: 26.1445, lon: 91.7362, code: 'IN', country: 'India', tz: 'Asia/Kolkata' },
    { name: 'Agartala', lat: 23.8315, lon: 91.2868, code: 'IN', country: 'India', tz: 'Asia/Kolkata' },
    { name: 'Imphal', lat: 24.817, lon: 93.9368, code: 'IN', country: 'India', tz: 'Asia/Kolkata' },
    { name: 'Dhaka', lat: 23.8103, lon: 90.4125, code: 'BD', country: 'Bangladesh', tz: 'Asia/Dhaka' },
    { name: 'Chittagong', lat: 22.3569, lon: 91.7832, code: 'BD', country: 'Bangladesh', tz: 'Asia/Dhaka' },
    { name: 'Delhi', lat: 28.6139, lon: 77.209, code: 'IN', country: 'India', tz: 'Asia/Kolkata' },
    { name: 'Mumbai', lat: 19.076, lon: 72.8777, code: 'IN', country: 'India', tz: 'Asia/Kolkata' },
    { name: 'Karachi', lat: 24.8607, lon: 67.0011, code: 'PK', country: 'Pakistan', tz: 'Asia/Karachi' },
    { name: 'Lahore', lat: 31.5204, lon: 74.3587, code: 'PK', country: 'Pakistan', tz: 'Asia/Karachi' },
  ] as const;

  it.each(southAsiaCases)(
    'resolves $name to University of Islamic Sciences, Karachi (Method 1) across country, timezone, and coordinate tiers',
    ({ lat, lon, code, country, tz }) => {
      // Primary: ISO country code
      expect(
        resolveAutoCalculationMethod({ latitude: lat, longitude: lon, countryCode: code }),
      ).toBe(1);
      // Primary: country name without code
      expect(
        resolveAutoCalculationMethod({ latitude: lat, longitude: lon, country }),
      ).toBe(1);
      // Secondary: IANA timezone without country metadata (including legacy Asia/Calcutta)
      expect(
        resolveAutoCalculationMethod({ latitude: lat, longitude: lon, timezone: tz }),
      ).toBe(1);
      // Tertiary: raw coordinates ONLY without country or timezone metadata
      expect(resolveAutoCalculationMethod({ latitude: lat, longitude: lon })).toBe(1);
    },
  );

  it('covers extreme Indian territories (J&K, Ladakh, Seven Sisters, Andaman & Nicobar) without encroaching on Malaysia/Indonesia/Singapore', () => {
    // Ladakh / Leh & Siachen
    expect(isInSouthAsiaKarachiBounds(34.1526, 77.5771)).toBe(true);
    expect(isInSouthAsiaKarachiBounds(35.67, 76.78)).toBe(true);
    // Easternmost Arunachal (Kibithu) & Southernmost Mizoram
    expect(isInSouthAsiaKarachiBounds(28.28, 97.02)).toBe(true);
    expect(isInSouthAsiaKarachiBounds(22.49, 92.98)).toBe(true);
    // Andaman & Nicobar (Port Blair & Indira Point)
    expect(isInSouthAsiaKarachiBounds(11.6234, 92.7265)).toBe(true);
    expect(isInSouthAsiaKarachiBounds(6.7467, 93.8258)).toBe(true);
    // Legacy timezone alias Asia/Calcutta
    expect(
      resolveAutoCalculationMethod({ latitude: 22.5726, longitude: 88.3639, timezone: 'Asia/Calcutta' }),
    ).toBe(1);

    // Kuala Lumpur must ALWAYS resolve to JAKIM (Method 17) across all tiers
    expect(isInSouthAsiaKarachiBounds(3.139, 101.6869)).toBe(false);
    expect(
      resolveAutoCalculationMethod({
        latitude: 3.139,
        longitude: 101.6869,
        countryCode: 'MY',
        country: 'Malaysia',
        timezone: 'Asia/Kuala_Lumpur',
      }),
    ).toBe(17);
    expect(
      resolveAutoCalculationMethod({
        latitude: 3.139,
        longitude: 101.6869,
        timezone: 'Asia/Kuala_Lumpur',
      }),
    ).toBe(17);
    expect(resolveAutoCalculationMethod({ latitude: 3.139, longitude: 101.6869 })).toBe(17);

    // Indonesia (Jakarta & Sabang) and Singapore must NOT map to Karachi
    expect(isInSouthAsiaKarachiBounds(5.89, 95.32)).toBe(false);
    expect(isInSouthAsiaKarachiBounds(-6.2088, 106.8456)).toBe(false);
    expect(isInSouthAsiaKarachiBounds(1.3521, 103.8198)).toBe(false);
    expect(resolveAutoCalculationMethod({ latitude: -6.2088, longitude: 106.8456 })).toBe(20);
    expect(resolveAutoCalculationMethod({ latitude: 1.3521, longitude: 103.8198 })).toBe(11);

    // Global authorities
    expect(
      resolveAutoCalculationMethod({ latitude: 51.5074, longitude: -0.1278, countryCode: 'GB' }),
    ).toBe(3);
    expect(
      resolveAutoCalculationMethod({ latitude: 40.7128, longitude: -74.006, countryCode: 'US' }),
    ).toBe(2);
  });

  it('respects explicit user calculation method override in Settings', () => {
    expect(
      resolveEffectiveCalculationMethod({
        calculationMethod: 3,
        latitude: 24.8333,
        longitude: 92.7789,
        countryCode: 'IN',
        country: 'India',
        timezone: 'Asia/Kolkata',
      }),
    ).toBe(3);
  });
});

describe('offline adhan prayer engine & timezone lookup', () => {
  const silcharParams: ScheduleQueryParams = {
    latitude: 24.8333,
    longitude: 92.7789,
    countryCode: 'IN',
    country: 'India',
    timezone: 'Asia/Kolkata',
    calculationMethod: 'auto',
    shafaq: 'general',
    asrSchool: 1,
    highLatitudeMethod: 'auto',
    hijriOffsetDays: 0,
  };

  it('computes accurate Silchar (Karachi + Hanafi) daily schedule, night intervals, and monthly schedule offline', () => {
    const todayRaw = computeLocalPrayerDay('2026-12-17', silcharParams);
    const tomorrowRaw = computeLocalPrayerDay('2026-12-18', silcharParams);

    expect(todayRaw.meta.methodId).toBe(1);
    expect(todayRaw.meta.methodName).toBe('University of Islamic Sciences, Karachi');
    expect(todayRaw.meta.school).toBe('HANAFI');
    expect(todayRaw.meta.timezone).toBe('Asia/Kolkata');
    expect(todayRaw.meta.providerSource).toBe('local');
    expect(todayRaw.timingsIso.Fajr).toBe('2026-12-17T04:35:00+05:30');
    expect(todayRaw.timingsIso.Sunrise).toBe('2026-12-17T05:57:00+05:30');
    expect(todayRaw.timingsIso.Asr).toBe('2026-12-17T14:57:00+05:30');
    expect(todayRaw.timingsIso.Maghrib).toBe('2026-12-17T16:33:00+05:30');
    expect(todayRaw.timingsIso.Isha).toBe('2026-12-17T17:54:00+05:30');

    const builtToday = validateAndBuildPrayerDay(todayRaw, DEFAULT_PRAYER_OFFSETS);
    const builtTomorrow = validateAndBuildPrayerDay(tomorrowRaw, DEFAULT_PRAYER_OFFSETS);
    expect(builtToday.ok).toBe(true);
    expect(builtTomorrow.ok).toBe(true);
    if (!builtToday.ok || !builtTomorrow.ok) return;

    const night = computeNightInterval({
      yesterday: null,
      today: builtToday.day,
      tomorrow: builtTomorrow.day,
      nowMs: Date.parse('2026-12-17T20:00:00+05:30'),
    });
    expect(night.valid).toBe(true);
    expect(night.midpointMs).toBeDefined();
    expect(night.lastThirdStartMs).toBeDefined();

    // Leap-year February offline calendar
    const feb2024 = computeLocalMonthlyPrayerSchedule(2024, 2, silcharParams);
    expect(feb2024).toHaveLength(29);
    expect(feb2024[0]?.dateKey).toBe('2024-02-01');
    expect(feb2024[28]?.dateKey).toBe('2024-02-29');
    expect(feb2024.every((d) => validateAndBuildPrayerDay(d, DEFAULT_PRAYER_OFFSETS).ok)).toBe(true);
  });

  it('resolves South Asia border timezones and International Date Line dates safely offline', () => {
    expect(resolveOfflineTimezone(28.28, 97.02)).toBe('Asia/Kolkata');
    expect(resolveOfflineTimezone(6.7467, 93.8258)).toBe('Asia/Kolkata');
    expect(resolveOfflineTimezone(23.8103, 90.4125)).toBe('Asia/Dhaka');
    expect(resolveOfflineTimezone(24.8607, 67.0011)).toBe('Asia/Karachi');
    expect(resolveOfflineTimezone(3.139, 101.6869)).toBe('Asia/Kuala_Lumpur');

    const kiritimati = computeLocalPrayerDay('2026-12-17', {
      latitude: 1.8721,
      longitude: -157.4278,
      timezone: 'Pacific/Kiritimati',
      calculationMethod: 'auto',
      shafaq: 'general',
      asrSchool: 0,
      highLatitudeMethod: 'auto',
      hijriOffsetDays: 0,
    });
    const built = validateAndBuildPrayerDay(kiritimati, DEFAULT_PRAYER_OFFSETS);
    expect(built.ok).toBe(true);
  });
});
