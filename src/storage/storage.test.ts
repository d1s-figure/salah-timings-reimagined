import { describe, expect, it } from 'vitest';
import {
  buildDailyCacheKey,
  buildGeocodeReverseKey,
  buildMonthlyCacheKey,
  buildSettingsSignature,
} from './cacheKeys';
import {
  QIBLA_CONSENT_STORAGE_KEY,
  SETTINGS_STORAGE_KEY,
  createDefaultSettings,
  loadSettings,
  migrateAndValidateSettings,
  resetStoredSettings,
  saveSettings,
} from './settingsStorage';
import {
  findLatestMatchingDailyFallback,
  getCachedDailySchedule,
  putCachedDailySchedule,
  putCachedMonthlySchedule,
} from './prayerDatabase';
import type { RawPrayerDay, ScheduleQueryParams } from '../domain/types';

const baseParams: ScheduleQueryParams = {
  latitude: 24.8167,
  longitude: 92.8,
  calculationMethod: 'auto',
  shafaq: 'general',
  asrSchool: 0,
  highLatitudeMethod: 'auto',
  hijriOffsetDays: 0,
};

function sampleRawDay(dateKey: string): RawPrayerDay {
  return {
    dateKey,
    readableDate: '10 Dec 2026',
    timingsIso: {
      Fajr: `${dateKey}T04:22:00+05:30`,
      Sunrise: `${dateKey}T05:52:00+05:30`,
      Dhuhr: `${dateKey}T11:11:00+05:30`,
      Asr: `${dateKey}T14:11:00+05:30`,
      Maghrib: `${dateKey}T16:30:00+05:30`,
      Isha: `${dateKey}T17:52:00+05:30`,
    },
    gregorian: {
      date: '10-12-2026',
      day: '10',
      monthNumber: 12,
      monthEn: 'December',
      weekdayEn: 'Thursday',
      year: '2026',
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
      timezone: 'Asia/Kolkata',
      methodId: 17,
      methodName: 'JAKIM',
      school: 'STANDARD',
      latitudeAdjustmentMethod: 'ANGLE_BASED',
      midnightMode: 'STANDARD',
    },
  };
}

describe('cache keys, settings persistence, and corrupt storage recovery', () => {
  it('isolates daily and monthly cache keys across coordinates, dates, and settings', () => {
    const k1 = buildDailyCacheKey('2026-12-10', baseParams);
    const k2 = buildDailyCacheKey('2026-12-10', { ...baseParams, asrSchool: 1 });
    const k3 = buildDailyCacheKey('2026-12-10', { ...baseParams, calculationMethod: 1 });
    const k4 = buildDailyCacheKey('2026-12-10', { ...baseParams, latitude: 51.5074 });
    const k5 = buildDailyCacheKey('2026-12-11', baseParams);
    const k6 = buildDailyCacheKey('2026-12-10', {
      ...baseParams,
      calculationMethod: 15,
      shafaq: 'ahmer',
    });

    expect(new Set([k1, k2, k3, k4, k5, k6]).size).toBe(6);

    const m1 = buildMonthlyCacheKey(2026, 12, baseParams);
    const m2 = buildMonthlyCacheKey(2026, 12, { ...baseParams, hijriOffsetDays: 1 });
    expect(m1).not.toBe(m2);

    expect(buildGeocodeReverseKey('nominatim', 24.8167, 92.8)).not.toBe(
      buildGeocodeReverseKey('custom', 24.8167, 92.8),
    );
  });

  it('validates, persists, migrates, and recovers from corrupt settings JSON', () => {
    const defaults = createDefaultSettings();
    expect(defaults.asrSchool).toBe(1);
    saveSettings({ ...defaults, timeFormat: '24h', asrSchool: 0 });
    const loaded = loadSettings();
    expect(loaded.recoveredFromCorruption).toBe(false);
    expect(loaded.settings.timeFormat).toBe('24h');
    expect(loaded.settings.asrSchool).toBe(0);

    // Legacy stored v1 settings containing removed reminders key loads without corruption warnings
    localStorage.setItem(
      SETTINGS_STORAGE_KEY,
      JSON.stringify({
        ...defaults,
        reminders: {
          enabled: true,
          leadMinutes: 10,
          soundEnabled: true,
          prayers: { Fajr: true, Dhuhr: true, Asr: true, Maghrib: true, Isha: true },
        },
      }),
    );
    const legacyLoaded = loadSettings();
    expect(legacyLoaded.recoveredFromCorruption).toBe(false);
    expect((legacyLoaded.settings as unknown as Record<string, unknown>).reminders).toBeUndefined();

    // Malformed JSON
    localStorage.setItem(SETTINGS_STORAGE_KEY, '{broken json');
    const recoveredJson = loadSettings();
    expect(recoveredJson.recoveredFromCorruption).toBe(true);
    expect(recoveredJson.settings.version).toBe(1);

    // Literal "null" string in localStorage
    localStorage.setItem(SETTINGS_STORAGE_KEY, 'null');
    const recoveredNull = loadSettings();
    expect(recoveredNull.recoveredFromCorruption).toBe(true);
    expect(recoveredNull.settings.version).toBe(1);

    // Partial / legacy object with one corrupt field and valid fields
    const migrated = migrateAndValidateSettings({
      version: 0,
      timeFormat: '24h',
      asrSchool: 99, // invalid!
      theme: 'dark',
    });
    expect(migrated.recoveredFromCorruption).toBe(true);
    expect(migrated.settings.timeFormat).toBe('24h');
    expect(migrated.settings.theme).toBe('dark');
    expect(migrated.settings.asrSchool).toBe(1);

    // Full reset restores default Hanafi Asr school and clears persisted compass consent
    localStorage.setItem(QIBLA_CONSENT_STORAGE_KEY, 'granted');
    sessionStorage.setItem(QIBLA_CONSENT_STORAGE_KEY, 'granted');
    const reset = resetStoredSettings();
    expect(reset.asrSchool).toBe(1);
    expect(localStorage.getItem(QIBLA_CONSENT_STORAGE_KEY)).toBeNull();
    expect(sessionStorage.getItem(QIBLA_CONSENT_STORAGE_KEY)).toBeNull();
  });

  it('recovers gracefully when IndexedDB stores a corrupted schedule entry', async () => {
    const key = buildDailyCacheKey('2026-12-10', baseParams);
    await putCachedDailySchedule(key, sampleRawDay('2026-12-10'), 1000);
    const hit = await getCachedDailySchedule(key);
    expect(hit?.data.dateKey).toBe('2026-12-10');

    // Inject corrupt record directly into IndexedDB
    await new Promise<void>((resolve, reject) => {
      const req = indexedDB.open('salah-timings-db', 1);
      req.onsuccess = () => {
        const db = req.result;
        const tx = db.transaction('dailySchedules', 'readwrite');
        tx.objectStore('dailySchedules').put({ key: 'corrupt-key', fetchedAtMs: 'bad', data: {} });
        tx.oncomplete = () => {
          resolve();
        };
        tx.onerror = () => {
          reject(tx.error ?? new Error('IDB transaction error'));
        };
      };
    });

    const corruptResult = await getCachedDailySchedule('corrupt-key');
    expect(corruptResult).toBeNull();
  });

  it('prefers closest date over newer fetch time and falls back to nearest future date cleanly', async () => {
    const prefix = `day|${baseParams.latitude.toFixed(4)},${baseParams.longitude.toFixed(4)}|`;
    const suffix = `|${buildSettingsSignature(baseParams)}`;

    const decDays = Array.from({ length: 31 }, (_, i) =>
      sampleRawDay(`2026-12-${String(i + 1).padStart(2, '0')}`),
    );
    const novDays = Array.from({ length: 30 }, (_, i) =>
      sampleRawDay(`2026-11-${String(i + 1).padStart(2, '0')}`),
    );
    await putCachedMonthlySchedule(buildMonthlyCacheKey(2026, 12, baseParams), decDays, 1000);
    await putCachedMonthlySchedule(buildMonthlyCacheKey(2026, 11, baseParams), novDays, 2000);

    const pastBest = await findLatestMatchingDailyFallback(prefix, suffix, '2027-01-05');
    expect(pastBest?.data.dateKey).toBe('2026-12-31');

    const futureBest = await findLatestMatchingDailyFallback(prefix, suffix, '2026-10-15');
    expect(futureBest?.data.dateKey).toBe('2026-11-01');
  });
});
