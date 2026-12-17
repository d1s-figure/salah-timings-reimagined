import type {
  AsrSchool,
  CalculationMethodSetting,
  HighLatitudeSetting,
  PrayerOffsets,
  ScheduleQueryParams,
  ShafaqOption,
  VerifiedMethodId,
} from './types';

export interface CalculationMethodInfo {
  id: VerifiedMethodId;
  code: string;
  name: string;
  summary: string;
}

export interface LocationMethodContext {
  latitude: number;
  longitude: number;
  countryCode?: string;
  country?: string;
  timezone?: string;
}

export const CALCULATION_METHODS: readonly CalculationMethodInfo[] = [
  {
    id: 3,
    code: 'MWL',
    name: 'Muslim World League',
    summary: 'Fajr 18°, Isha 17° — widely used internationally.',
  },
  {
    id: 1,
    code: 'KARACHI',
    name: 'University of Islamic Sciences, Karachi',
    summary: 'Fajr 18°, Isha 18° — common across South Asia.',
  },
  {
    id: 2,
    code: 'ISNA',
    name: 'Islamic Society of North America (ISNA)',
    summary: 'Fajr 15°, Isha 15° — standard across North America.',
  },
  {
    id: 4,
    code: 'MAKKAH',
    name: 'Umm Al-Qura University, Makkah',
    summary: 'Fajr 18.5°, Isha 90 min after Maghrib (120 min in Ramadan).',
  },
  {
    id: 5,
    code: 'EGYPT',
    name: 'Egyptian General Authority of Survey',
    summary: 'Fajr 19.5°, Isha 17.5° — widely used in Egypt & Africa.',
  },
  {
    id: 15,
    code: 'MOONSIGHTING',
    name: 'Moonsighting Committee Worldwide (Moonsighting.com)',
    summary: 'Seasonal twilight calculation with configurable Shafaq.',
  },
  {
    id: 13,
    code: 'TURKEY',
    name: 'Diyanet İşleri Başkanlığı, Turkey',
    summary: 'Fajr 18°, Isha 17°.',
  },
  {
    id: 11,
    code: 'SINGAPORE',
    name: 'Majlis Ugama Islam Singapura, Singapore',
    summary: 'Fajr 20°, Isha 18°.',
  },
  {
    id: 17,
    code: 'JAKIM',
    name: 'Jabatan Kemajuan Islam Malaysia (JAKIM)',
    summary: 'Fajr 20°, Isha 18°.',
  },
  {
    id: 20,
    code: 'KEMENAG',
    name: 'Kementerian Agama Republik Indonesia',
    summary: 'Fajr 20°, Isha 18°.',
  },
  {
    id: 12,
    code: 'FRANCE',
    name: 'Union Organization Islamic de France',
    summary: 'Fajr 12°, Isha 12°.',
  },
  {
    id: 14,
    code: 'RUSSIA',
    name: 'Spiritual Administration of Muslims of Russia',
    summary: 'Fajr 16°, Isha 15°.',
  },
  {
    id: 16,
    code: 'DUBAI',
    name: 'Dubai',
    summary: 'Fajr 18.2°, Isha 18.2°.',
  },
  {
    id: 8,
    code: 'GULF',
    name: 'Gulf Region',
    summary: 'Fajr 19.5°, Isha 90 min after Maghrib.',
  },
  {
    id: 9,
    code: 'KUWAIT',
    name: 'Kuwait',
    summary: 'Fajr 18°, Isha 17.5°.',
  },
  {
    id: 10,
    code: 'QATAR',
    name: 'Qatar',
    summary: 'Fajr 18°, Isha 90 min after Maghrib.',
  },
  {
    id: 23,
    code: 'JORDAN',
    name: 'Ministry of Awqaf, Islamic Affairs and Holy Places, Jordan',
    summary: 'Fajr 18°, Maghrib +5 min, Isha 18°.',
  },
  {
    id: 18,
    code: 'TUNISIA',
    name: 'Tunisia',
    summary: 'Fajr 18°, Isha 18°.',
  },
  {
    id: 19,
    code: 'ALGERIA',
    name: 'Algeria',
    summary: 'Fajr 18°, Isha 17°.',
  },
  {
    id: 21,
    code: 'MOROCCO',
    name: 'Morocco',
    summary: 'Fajr 19°, Isha 17°.',
  },
  {
    id: 22,
    code: 'PORTUGAL',
    name: 'Comunidade Islamica de Lisboa',
    summary: 'Fajr 18°, Maghrib +3 min, Isha 77 min.',
  },
  {
    id: 7,
    code: 'TEHRAN',
    name: 'Institute of Geophysics, University of Tehran',
    summary: 'Fajr 17.7°, Maghrib 4.5°, Isha 14°.',
  },
  {
    id: 0,
    code: 'JAFARI',
    name: 'Shia Ithna-Ashari, Leva Institute, Qum',
    summary: 'Fajr 16°, Maghrib 4°, Isha 14°.',
  },
] as const;

export const ASR_SCHOOLS: readonly { id: AsrSchool; label: string; apiValue: string; detail: string }[] = [
  {
    id: 0,
    label: 'Standard (Shafi, Maliki, Hanbali)',
    apiValue: 'STANDARD',
    detail: 'Shadow length equals 1× object height plus noon shadow.',
  },
  {
    id: 1,
    label: 'Hanafi',
    apiValue: 'HANAFI',
    detail: 'Shadow length equals 2× object height plus noon shadow.',
  },
];

export const HIGH_LATITUDE_OPTIONS: readonly {
  id: HighLatitudeSetting;
  label: string;
  apiValue?: string;
  detail: string;
}[] = [
  {
    id: 'auto',
    label: 'Provider Default',
    detail: 'Let the calculation provider select its default high-latitude rule.',
  },
  {
    id: 1,
    label: 'Middle of the Night',
    apiValue: 'MIDDLE_OF_THE_NIGHT',
    detail: 'Adjusts twilight times using the midpoint of sunset to sunrise.',
  },
  {
    id: 2,
    label: 'One Seventh',
    apiValue: 'ONE_SEVENTH',
    detail: 'Caps twilight at 1/7th of the night duration.',
  },
  {
    id: 3,
    label: 'Angle Based',
    apiValue: 'ANGLE_BASED',
    detail: 'Scales night duration proportionally by twilight angle.',
  },
];

export const SHAFAQ_OPTIONS: readonly { id: ShafaqOption; label: string; detail: string }[] = [
  { id: 'general', label: 'General', detail: 'Combined twilight convention (default).' },
  { id: 'ahmer', label: 'Ahmer (Red Twilight)', detail: 'Disappearance of red afterglow.' },
  { id: 'abyad', label: 'Abyad (White Twilight)', detail: 'Disappearance of white twilight.' },
];

export const DEFAULT_PRAYER_OFFSETS: PrayerOffsets = {
  Fajr: 0,
  Sunrise: 0,
  Dhuhr: 0,
  Asr: 0,
  Maghrib: 0,
  Isha: 0,
};

export function getMethodLabel(setting: CalculationMethodSetting): string {
  if (setting === 'auto') {
    return 'Automatic (Regional Default)';
  }
  const found = CALCULATION_METHODS.find((m) => m.id === setting);
  return found ? found.name : `Method #${setting}`;
}

export function getCalculationMethodInfo(methodId: VerifiedMethodId): CalculationMethodInfo {
  return (
    CALCULATION_METHODS.find((m) => m.id === methodId) ?? {
      id: 3,
      code: 'MWL',
      name: 'Muslim World League',
      summary: 'Fajr 18°, Isha 17° — widely used internationally.',
    }
  );
}

const SOUTH_ASIA_KARACHI_CODES = new Set(['IN', 'BD', 'PK']);

const SOUTH_ASIA_KARACHI_COUNTRY_NAMES = new Set([
  'india',
  'republic of india',
  'bharat',
  'bangladesh',
  'peoples republic of bangladesh',
  'pakistan',
  'islamic republic of pakistan',
]);

const SOUTH_ASIA_KARACHI_TIMEZONES = new Set([
  'Asia/Kolkata',
  'Asia/Calcutta',
  'Asia/Dhaka',
  'Asia/Dacca',
  'Asia/Karachi',
]);

const COUNTRY_CODE_TO_METHOD = new Map<string, VerifiedMethodId>([
  ['IN', 1],
  ['BD', 1],
  ['PK', 1],
  ['AF', 1],
  ['US', 2],
  ['CA', 2],
  ['SA', 4],
  ['EG', 5],
  ['SD', 5],
  ['LY', 5],
  ['SY', 5],
  ['IQ', 5],
  ['LB', 5],
  ['PS', 5],
  ['IR', 7],
  ['OM', 8],
  ['BH', 8],
  ['KW', 9],
  ['QA', 10],
  ['SG', 11],
  ['FR', 12],
  ['TR', 13],
  ['RU', 14],
  ['AE', 16],
  ['MY', 17],
  ['TN', 18],
  ['DZ', 19],
  ['ID', 20],
  ['MA', 21],
  ['PT', 22],
  ['JO', 23],
]);

const COUNTRY_NAME_TO_METHOD = new Map<string, VerifiedMethodId>([
  ['india', 1],
  ['republic of india', 1],
  ['bharat', 1],
  ['bangladesh', 1],
  ['peoples republic of bangladesh', 1],
  ['pakistan', 1],
  ['islamic republic of pakistan', 1],
  ['afghanistan', 1],
  ['united states', 2],
  ['united states of america', 2],
  ['usa', 2],
  ['canada', 2],
  ['saudi arabia', 4],
  ['kingdom of saudi arabia', 4],
  ['egypt', 5],
  ['sudan', 5],
  ['libya', 5],
  ['syria', 5],
  ['iraq', 5],
  ['lebanon', 5],
  ['palestine', 5],
  ['iran', 7],
  ['islamic republic of iran', 7],
  ['oman', 8],
  ['bahrain', 8],
  ['kuwait', 9],
  ['qatar', 10],
  ['singapore', 11],
  ['france', 12],
  ['turkey', 13],
  ['turkiye', 13],
  ['russia', 14],
  ['russian federation', 14],
  ['united arab emirates', 16],
  ['uae', 16],
  ['malaysia', 17],
  ['tunisia', 18],
  ['algeria', 19],
  ['indonesia', 20],
  ['morocco', 21],
  ['portugal', 22],
  ['jordan', 23],
]);

const TIMEZONE_TO_METHOD = new Map<string, VerifiedMethodId>([
  ['Asia/Kolkata', 1],
  ['Asia/Calcutta', 1],
  ['Asia/Dhaka', 1],
  ['Asia/Dacca', 1],
  ['Asia/Karachi', 1],
  ['Asia/Kabul', 1],
  ['Asia/Riyadh', 4],
  ['Africa/Cairo', 5],
  ['Africa/Khartoum', 5],
  ['Africa/Tripoli', 5],
  ['Asia/Damascus', 5],
  ['Asia/Baghdad', 5],
  ['Asia/Beirut', 5],
  ['Asia/Gaza', 5],
  ['Asia/Hebron', 5],
  ['Asia/Tehran', 7],
  ['Asia/Muscat', 8],
  ['Asia/Bahrain', 8],
  ['Asia/Kuwait', 9],
  ['Asia/Qatar', 10],
  ['Asia/Singapore', 11],
  ['Europe/Paris', 12],
  ['Europe/Istanbul', 13],
  ['Asia/Istanbul', 13],
  ['Europe/Moscow', 14],
  ['Asia/Yekaterinburg', 14],
  ['Asia/Novosibirsk', 14],
  ['Asia/Vladivostok', 14],
  ['Asia/Dubai', 16],
  ['Asia/Kuala_Lumpur', 17],
  ['Asia/Kuching', 17],
  ['Africa/Tunis', 18],
  ['Africa/Algiers', 19],
  ['Asia/Jakarta', 20],
  ['Asia/Pontianak', 20],
  ['Asia/Makassar', 20],
  ['Asia/Jayapura', 20],
  ['Africa/Casablanca', 21],
  ['Africa/El_Aaiun', 21],
  ['Europe/Lisbon', 22],
  ['Atlantic/Azores', 22],
  ['Atlantic/Madeira', 22],
  ['Asia/Amman', 23],
]);

const NORTH_AMERICA_TIMEZONES = new Set([
  'America/New_York',
  'America/Detroit',
  'America/Chicago',
  'America/Indiana/Indianapolis',
  'America/Denver',
  'America/Phoenix',
  'America/Los_Angeles',
  'America/Anchorage',
  'Pacific/Honolulu',
  'America/Toronto',
  'America/Vancouver',
  'America/Montreal',
  'America/Winnipeg',
  'America/Edmonton',
  'America/Halifax',
  'America/St_Johns',
]);

function normalizeCountryName(country: string | undefined): string | undefined {
  if (!country) return undefined;
  const normalized = country
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .replace(/['’.,()]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
  return normalized || undefined;
}

function normalizeCountryCode(code: string | undefined): string | undefined {
  if (!code) return undefined;
  const normalized = code.trim().toUpperCase();
  return normalized || undefined;
}

/**
 * Deterministic geographic bounds covering all of India (mainland, J&K, Ladakh,
 * Seven Sisters / Northeast India, Andaman & Nicobar Islands), Bangladesh, and Pakistan,
 * without encroaching on Malaysia, Indonesia, or Singapore.
 */
export function isInSouthAsiaKarachiBounds(latitude: number, longitude: number): boolean {
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
    return false;
  }
  const inPakistanOrMainlandIndia =
    latitude >= 8.0 && latitude <= 37.5 && longitude >= 60.8 && longitude <= 88.0;
  const inBangladeshOrCoastalBengal =
    latitude >= 20.5 && latitude <= 26.8 && longitude >= 88.0 && longitude <= 92.75;
  const inNortheastIndia =
    latitude >= 21.9 && latitude <= 29.6 && longitude >= 88.0 && longitude <= 97.5;
  const inAndamanAndNicobar =
    latitude >= 6.6 && latitude <= 13.8 && longitude >= 92.0 && longitude <= 94.5;

  return (
    inPakistanOrMainlandIndia ||
    inBangladeshOrCoastalBengal ||
    inNortheastIndia ||
    inAndamanAndNicobar
  );
}

/**
 * Resolves the regional default calculation method when the user selects Automatic.
 * Guarantees India (IN), Bangladesh (BD), and Pakistan (PK) always resolve to
 * University of Islamic Sciences, Karachi (Method 1) across country metadata,
 * IANA timezone fallback, and coordinate boundary fallback.
 */
export function resolveAutoCalculationMethod(context: LocationMethodContext): VerifiedMethodId {
  const code = normalizeCountryCode(context.countryCode);
  const countryName = normalizeCountryName(context.country);

  // 1. Primary check: hard regional guarantee for IN, BD, PK
  if (
    (code && SOUTH_ASIA_KARACHI_CODES.has(code)) ||
    (countryName && SOUTH_ASIA_KARACHI_COUNTRY_NAMES.has(countryName))
  ) {
    return 1;
  }

  // Known country metadata mapped to national authority (or MWL default if country is outside national authorities)
  const codeMatch = code ? COUNTRY_CODE_TO_METHOD.get(code) : undefined;
  if (codeMatch !== undefined) {
    return codeMatch;
  }
  const nameMatch = countryName ? COUNTRY_NAME_TO_METHOD.get(countryName) : undefined;
  if (nameMatch !== undefined) {
    return nameMatch;
  }
  if ((code && /^[A-Z]{2}$/.test(code)) || countryName) {
    return 3;
  }

  // 2. Secondary fallback: IANA timezone
  const tz = context.timezone?.trim();
  if (tz && tz !== 'UTC') {
    if (SOUTH_ASIA_KARACHI_TIMEZONES.has(tz)) {
      return 1;
    }
    const tzMatch = TIMEZONE_TO_METHOD.get(tz);
    if (tzMatch !== undefined) {
      return tzMatch;
    }
    if (NORTH_AMERICA_TIMEZONES.has(tz)) {
      return 2;
    }
    return 3;
  }

  // 3. Tertiary fallback: coordinate bounds when only raw lat/lon exist
  const { latitude, longitude } = context;
  if (isInSouthAsiaKarachiBounds(latitude, longitude)) {
    return 1;
  }
  if (Number.isFinite(latitude) && Number.isFinite(longitude)) {
    // Singapore
    if (latitude >= 1.15 && latitude <= 1.49 && longitude >= 103.55 && longitude <= 104.15) {
      return 11;
    }
    // Malaysia (Peninsular + East Malaysia)
    if (latitude >= 0.8 && latitude <= 7.5 && longitude >= 99.5 && longitude <= 119.5) {
      return 17;
    }
    // Indonesia
    if (latitude >= -11.2 && latitude <= 6.1 && longitude >= 94.9 && longitude <= 141.1) {
      return 20;
    }
    // United States & Canada
    if (latitude >= 24.5 && latitude <= 72.0 && longitude >= -170.0 && longitude <= -52.0) {
      return 2;
    }
  }

  return 3;
}

export function resolveEffectiveCalculationMethod(
  params: Pick<
    ScheduleQueryParams,
    'calculationMethod' | 'latitude' | 'longitude' | 'countryCode' | 'country' | 'timezone'
  >,
): VerifiedMethodId {
  if (params.calculationMethod !== 'auto') {
    return params.calculationMethod;
  }
  return resolveAutoCalculationMethod({
    latitude: params.latitude,
    longitude: params.longitude,
    countryCode: params.countryCode,
    country: params.country,
    timezone: params.timezone,
  });
}

export function formatDisplayMethodName(methodName: string): string {
  const cleaned = methodName.replace(/\s*\(experimental\)/gi, '').trim();
  return cleaned || methodName;
}

export function getAsrSchoolLabel(school: AsrSchool | string): string {
  if (school === 1 || school === 'HANAFI') {
    return 'Hanafi';
  }
  return 'Standard (Shafi / Maliki / Hanbali)';
}

export function getHighLatitudeLabel(value: HighLatitudeSetting | (string & {})): string {
  switch (value) {
    case 1:
    case 'MIDDLE_OF_THE_NIGHT':
      return 'Middle of the Night';
    case 2:
    case 'ONE_SEVENTH':
      return 'One Seventh';
    case 3:
    case 'ANGLE_BASED':
      return 'Angle Based';
    case 'NONE':
      return 'None';
    case 'auto':
      return 'Provider Default';
    default:
      return value;
  }
}
