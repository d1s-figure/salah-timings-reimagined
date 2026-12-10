import { z } from 'zod';
import { APP_CONFIG } from '../config/appConfig';
import { DEFAULT_PRAYER_OFFSETS } from '../domain/methods';
import {
  VERIFIED_METHOD_IDS,
  type CalculationMethodSetting,
  type SavedLocation,
  type UserSettings,
} from '../domain/types';

export const SETTINGS_STORAGE_KEY = 'salah-timings:settings';
export const SETTINGS_VERSION = 1 as const;

const VerifiedMethodIdSet = new Set<number>(VERIFIED_METHOD_IDS);

const CalculationMethodSchema = z.union([
  z.literal('auto'),
  z.number().int().refine((n) => VerifiedMethodIdSet.has(n), 'Unsupported method ID'),
]);

export const SavedLocationSchema: z.ZodType<SavedLocation> = z.object({
  id: z.string().min(1).max(160),
  name: z.string().min(1).max(160),
  region: z.string().max(160).optional(),
  country: z.string().max(160).optional(),
  displayName: z.string().min(1).max(260),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  timezone: z.string().min(1).max(100).optional(),
  source: z.enum(['default', 'search', 'gps']),
  isFavorite: z.boolean().optional(),
  lastUsedAt: z.number().optional(),
});

const PrayerOffsetsSchema = z.object({
  Fajr: z.number().int().min(-60).max(60),
  Sunrise: z.number().int().min(-60).max(60),
  Dhuhr: z.number().int().min(-60).max(60),
  Asr: z.number().int().min(-60).max(60),
  Maghrib: z.number().int().min(-60).max(60),
  Isha: z.number().int().min(-60).max(60),
});

const ReminderSettingsSchema = z.object({
  enabled: z.boolean(),
  leadMinutes: z.number().int().min(0).max(60),
  soundEnabled: z.boolean(),
  prayers: z.object({
    Fajr: z.boolean(),
    Dhuhr: z.boolean(),
    Asr: z.boolean(),
    Maghrib: z.boolean(),
    Isha: z.boolean(),
  }),
});

export const UserSettingsV1Schema = z.object({
  version: z.literal(1),
  onboardingCompleted: z.boolean(),
  location: SavedLocationSchema,
  savedLocations: z.array(SavedLocationSchema).max(30),
  calculationMethod: CalculationMethodSchema as z.ZodType<CalculationMethodSetting>,
  shafaq: z.enum(['general', 'ahmer', 'abyad']),
  asrSchool: z.union([z.literal(0), z.literal(1)]),
  highLatitudeMethod: z.union([z.literal('auto'), z.literal(1), z.literal(2), z.literal(3)]),
  hijriOffsetDays: z.number().int().min(-2).max(2),
  timeFormat: z.enum(['12h', '24h']),
  theme: z.enum(['system', 'light', 'dark']),
  prayerOffsets: PrayerOffsetsSchema,
  reminders: ReminderSettingsSchema,
});

export function createDefaultSettings(): UserSettings {
  return {
    version: 1,
    onboardingCompleted: false,
    location: { ...APP_CONFIG.defaultLocation },
    savedLocations: [{ ...APP_CONFIG.defaultLocation, isFavorite: true }],
    calculationMethod: 'auto',
    shafaq: 'general',
    asrSchool: 0,
    highLatitudeMethod: 'auto',
    hijriOffsetDays: 0,
    timeFormat: '12h',
    theme: 'system',
    prayerOffsets: { ...DEFAULT_PRAYER_OFFSETS },
    reminders: {
      enabled: false,
      leadMinutes: 0,
      soundEnabled: false,
      prayers: {
        Fajr: true,
        Dhuhr: true,
        Asr: true,
        Maghrib: true,
        Isha: true,
      },
    },
  };
}

/**
 * Migrates legacy/partial settings objects to current v1 schema safely.
 * Never throws; recovers valid individual fields while discarding invalid values.
 */
export function migrateAndValidateSettings(raw: unknown): {
  settings: UserSettings;
  recoveredFromCorruption: boolean;
} {
  const defaults = createDefaultSettings();
  if (!raw || typeof raw !== 'object') {
    return { settings: defaults, recoveredFromCorruption: raw !== undefined };
  }

  const parsedStrict = UserSettingsV1Schema.safeParse(raw);
  if (parsedStrict.success) {
    const dedupedSaved: SavedLocation[] = [];
    for (const loc of parsedStrict.data.savedLocations) {
      const exists = dedupedSaved.some(
        (seen) =>
          seen.id === loc.id ||
          seen.displayName.trim().toLowerCase() === loc.displayName.trim().toLowerCase() ||
          (Math.abs(seen.latitude - loc.latitude) < 0.02 &&
            Math.abs(seen.longitude - loc.longitude) < 0.02 &&
            seen.name.trim().toLowerCase() === loc.name.trim().toLowerCase()),
      );
      if (!exists) {
        dedupedSaved.push(loc);
      }
    }
    return {
      settings:
        dedupedSaved.length !== parsedStrict.data.savedLocations.length
          ? { ...parsedStrict.data, savedLocations: dedupedSaved }
          : parsedStrict.data,
      recoveredFromCorruption: false,
    };
  }

  const candidate = raw as Record<string, unknown>;
  const recovered: UserSettings = { ...defaults };

  if (typeof candidate.onboardingCompleted === 'boolean') {
    recovered.onboardingCompleted = candidate.onboardingCompleted;
  }

  const locResult = SavedLocationSchema.safeParse(candidate.location);
  if (locResult.success) {
    recovered.location = locResult.data;
  }

  if (Array.isArray(candidate.savedLocations)) {
    const validSaved: SavedLocation[] = [];
    for (const item of candidate.savedLocations) {
      const parsedItem = SavedLocationSchema.safeParse(item);
      if (parsedItem.success) {
        validSaved.push(parsedItem.data);
      }
    }
    if (validSaved.length > 0) {
      recovered.savedLocations = validSaved.slice(0, 30);
    }
  }

  const methodResult = CalculationMethodSchema.safeParse(candidate.calculationMethod);
  if (methodResult.success) {
    recovered.calculationMethod = methodResult.data as CalculationMethodSetting;
  }

  if (candidate.shafaq === 'general' || candidate.shafaq === 'ahmer' || candidate.shafaq === 'abyad') {
    recovered.shafaq = candidate.shafaq;
  }

  if (candidate.asrSchool === 0 || candidate.asrSchool === 1) {
    recovered.asrSchool = candidate.asrSchool;
  }

  if (
    candidate.highLatitudeMethod === 'auto' ||
    candidate.highLatitudeMethod === 1 ||
    candidate.highLatitudeMethod === 2 ||
    candidate.highLatitudeMethod === 3
  ) {
    recovered.highLatitudeMethod = candidate.highLatitudeMethod;
  }

  if (
    typeof candidate.hijriOffsetDays === 'number' &&
    Number.isInteger(candidate.hijriOffsetDays) &&
    candidate.hijriOffsetDays >= -2 &&
    candidate.hijriOffsetDays <= 2
  ) {
    recovered.hijriOffsetDays = candidate.hijriOffsetDays;
  }

  if (candidate.timeFormat === '12h' || candidate.timeFormat === '24h') {
    recovered.timeFormat = candidate.timeFormat;
  }

  if (candidate.theme === 'system' || candidate.theme === 'light' || candidate.theme === 'dark') {
    recovered.theme = candidate.theme;
  }

  const offsetsResult = PrayerOffsetsSchema.safeParse(candidate.prayerOffsets);
  if (offsetsResult.success) {
    recovered.prayerOffsets = offsetsResult.data;
  }

  const remindersResult = ReminderSettingsSchema.safeParse(candidate.reminders);
  if (remindersResult.success) {
    recovered.reminders = remindersResult.data;
  }

  return { settings: recovered, recoveredFromCorruption: true };
}

export interface SettingsLoadResult {
  settings: UserSettings;
  storageAvailable: boolean;
  recoveredFromCorruption: boolean;
}

export function loadSettings(): SettingsLoadResult {
  try {
    const rawText = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!rawText) {
      return {
        settings: createDefaultSettings(),
        storageAvailable: true,
        recoveredFromCorruption: false,
      };
    }

    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(rawText);
    } catch {
      const defaults = createDefaultSettings();
      saveSettings(defaults);
      return {
        settings: defaults,
        storageAvailable: true,
        recoveredFromCorruption: true,
      };
    }

    const migrated = migrateAndValidateSettings(parsedJson);
    if (migrated.recoveredFromCorruption) {
      saveSettings(migrated.settings);
    }
    return {
      settings: migrated.settings,
      storageAvailable: true,
      recoveredFromCorruption: migrated.recoveredFromCorruption,
    };
  } catch {
    return {
      settings: createDefaultSettings(),
      storageAvailable: false,
      recoveredFromCorruption: false,
    };
  }
}

export function saveSettings(settings: UserSettings): { ok: boolean; error?: string } {
  try {
    const validated = UserSettingsV1Schema.parse(settings);
    window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(validated));
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Unable to save settings locally.',
    };
  }
}

export function resetStoredSettings(): UserSettings {
  const fresh = createDefaultSettings();
  try {
    window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(fresh));
  } catch {
    // Graceful fallback when storage is unavailable
  }
  return fresh;
}
