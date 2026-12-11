import type {
  AsrSchool,
  CalculationMethodSetting,
  HighLatitudeSetting,
  PrayerOffsets,
  ShafaqOption,
  VerifiedMethodId,
} from './types';

export interface CalculationMethodInfo {
  id: VerifiedMethodId;
  code: string;
  name: string;
  summary: string;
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
    return 'Automatic (provider regional default)';
  }
  const found = CALCULATION_METHODS.find((m) => m.id === setting);
  return found ? found.name : `Method #${setting}`;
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
