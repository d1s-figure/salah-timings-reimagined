export const PRAYER_NAMES = [
  'Fajr',
  'Sunrise',
  'Dhuhr',
  'Asr',
  'Maghrib',
  'Isha',
] as const;

export type PrayerName = (typeof PRAYER_NAMES)[number];

export const OBLIGATORY_PRAYER_NAMES = [
  'Fajr',
  'Dhuhr',
  'Asr',
  'Maghrib',
  'Isha',
] as const;

export type ObligatoryPrayerName = (typeof OBLIGATORY_PRAYER_NAMES)[number];

export const VERIFIED_METHOD_IDS = [
  0, 1, 2, 3, 4, 5, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23,
] as const;

export type VerifiedMethodId = (typeof VERIFIED_METHOD_IDS)[number];
export type CalculationMethodSetting = 'auto' | VerifiedMethodId;

export type AsrSchool = 0 | 1;
export type HighLatitudeSetting = 'auto' | 1 | 2 | 3;
export type ShafaqOption = 'general' | 'ahmer' | 'abyad';
export type TimeFormat = '12h' | '24h';
export type ThemePreference = 'system' | 'light' | 'dark';

export type PrayerOffsets = Record<PrayerName, number>;

export interface SavedLocation {
  id: string;
  name: string;
  region?: string;
  country?: string;
  countryCode?: string;
  displayName: string;
  latitude: number;
  longitude: number;
  timezone?: string;
  source: 'default' | 'search' | 'gps';
  isFavorite?: boolean;
  lastUsedAt?: number;
}

export interface UserSettings {
  version: 1;
  onboardingCompleted: boolean;
  location: SavedLocation;
  savedLocations: SavedLocation[];
  calculationMethod: CalculationMethodSetting;
  shafaq: ShafaqOption;
  asrSchool: AsrSchool;
  highLatitudeMethod: HighLatitudeSetting;
  hijriOffsetDays: number;
  timeFormat: TimeFormat;
  theme: ThemePreference;
  prayerOffsets: PrayerOffsets;
}

export interface ScheduleQueryParams {
  latitude: number;
  longitude: number;
  countryCode?: string;
  country?: string;
  timezone?: string;
  calculationMethod: CalculationMethodSetting;
  shafaq: ShafaqOption;
  asrSchool: AsrSchool;
  highLatitudeMethod: HighLatitudeSetting;
  hijriOffsetDays: number;
}

export interface HijriDateInfo {
  date: string;
  day: string;
  monthNumber: number;
  monthEn: string;
  monthAr: string;
  year: string;
  designationAbbreviated: string;
  holidays: string[];
  method: string;
}

export interface GregorianDateInfo {
  date: string;
  day: string;
  monthNumber: number;
  monthEn: string;
  weekdayEn: string;
  year: string;
}

export interface ScheduleMeta {
  latitude: number;
  longitude: number;
  timezone: string;
  methodId: number;
  methodName: string;
  methodParams?: {
    Fajr?: number | string;
    Isha?: number | string;
    Maghrib?: number | string;
  };
  school: string;
  latitudeAdjustmentMethod: string;
  midnightMode: string;
  providerSource?: 'aladhan' | 'ummahapi' | 'local';
}

export interface RawPrayerDay {
  /** Canonical Gregorian date YYYY-MM-DD in location timezone */
  dateKey: string;
  readableDate: string;
  timingsIso: Record<PrayerName, string>;
  optionalTimingsIso?: {
    Sunset?: string;
    Imsak?: string;
    Midnight?: string;
    Firstthird?: string;
    Lastthird?: string;
  };
  gregorian: GregorianDateInfo;
  hijri: HijriDateInfo;
  meta: ScheduleMeta;
}

export interface ValidatedPrayerDay extends RawPrayerDay {
  /** Absolute epoch ms for each event after applying per-prayer local offsets */
  instantsMs: Record<PrayerName, number>;
  /** True if any per-prayer local offset is non-zero */
  hasLocalOffsets: boolean;
  appliedOffsets: PrayerOffsets;
}

export interface PrayerStatus {
  /** Currently active obligatory prayer period (Fajr lasts until Sunrise; null between Sunrise and Dhuhr) */
  activePrayer: ObligatoryPrayerName | null;
  /** True when in pre-Fajr overnight period where Isha from previous evening is active */
  isPreFajrOvernight: boolean;
  /** Next obligatory prayer (never Sunrise) */
  nextPrayer: ObligatoryPrayerName | null;
  /** Absolute epoch ms of next obligatory prayer */
  nextPrayerInstantMs: number | null;
  /** Which day the next obligatory prayer belongs to */
  nextPrayerDay: 'today' | 'tomorrow' | null;
  /** Remaining milliseconds until next obligatory prayer (>= 0) */
  remainingMs: number | null;
  /** True if after Isha and tomorrow's schedule is missing so next Fajr cannot be shown accurately */
  missingTomorrowForNextFajr: boolean;
  /** Day-progress percentage between Fajr and Isha (or current period progress 0..100) */
  dayProgressPercent: number | null;
}

export interface NightIntervalAnalysis {
  valid: boolean;
  reason?: string;
  /** Epoch ms of Maghrib starting the night */
  nightStartMs?: number;
  /** Epoch ms of the following Fajr ending the night */
  nightEndMs?: number;
  /** Total night duration in ms */
  totalDurationMs?: number;
  /** End of first third (= start of middle third) */
  firstThirdEndMs?: number;
  /** Exact midpoint of Maghrib..Fajr */
  midpointMs?: number;
  /** Start of final third / Tahajjud (= end of middle third) */
  lastThirdStartMs?: number;
  /** True when Isha begins after the first-third boundary */
  ishaAfterFirstThird?: boolean;
  /** True when Isha begins after the midpoint boundary */
  ishaAfterMidpoint?: boolean;
  /** Whether this interval represents tonight (today Maghrib -> tomorrow Fajr) or current ongoing overnight (yesterday Maghrib -> today Fajr) */
  scope?: 'ongoing-overnight' | 'upcoming-tonight';
  /** True if local offsets modified Maghrib, Isha, or Fajr */
  hasLocalOffsets?: boolean;
}

export type FreshnessState =
  | 'live'
  | 'cached'
  | 'offline-cached'
  | 'offline-local'
  | 'adjusted'
  | 'error'
  | 'offline-empty';

export interface GeocodingPlace {
  id: string;
  name: string;
  region?: string;
  country?: string;
  countryCode?: string;
  displayName: string;
  latitude: number;
  longitude: number;
  timezone?: string;
  category?: string;
  provider: 'openmeteo' | 'nominatim' | 'custom';
}
