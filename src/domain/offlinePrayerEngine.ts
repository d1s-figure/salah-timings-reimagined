import {
  CalculationMethod,
  CalculationParameters,
  Coordinates,
  HighLatitudeRule,
  Madhab,
  PolarCircleResolution,
  PrayerTimes,
  Shafaq,
} from 'adhan';
import tzLookup from '@photostructure/tz-lookup';
import { DateTime } from 'luxon';
import {
  getCalculationMethodInfo,
  isInSouthAsiaKarachiBounds,
  resolveEffectiveCalculationMethod,
} from './methods';
import type {
  HighLatitudeSetting,
  RawPrayerDay,
  ScheduleQueryParams,
  ShafaqOption,
  VerifiedMethodId,
} from './types';
import { buildCalendarMetadataForDate } from '../time/hijriCalendar';
import { getDaysInGregorianMonth, isValidTimezone } from '../time/prayerTime';

const SOUTH_ASIA_ZONES = new Set([
  'Asia/Kolkata',
  'Asia/Calcutta',
  'Asia/Dhaka',
  'Asia/Dacca',
  'Asia/Karachi',
]);

function normalizeCode(code: string | undefined): string | undefined {
  const trimmed = code?.trim().toUpperCase();
  return trimmed || undefined;
}

function normalizeCountry(country: string | undefined): string | undefined {
  const trimmed = country?.trim().toLowerCase();
  return trimmed || undefined;
}

/**
 * Resolves a valid IANA timezone offline from coordinates and optional location metadata.
 * Enforces accurate South Asia zones for border points where coarse spatial trees can drift.
 */
export function resolveOfflineTimezone(
  latitude: number,
  longitude: number,
  context?: {
    countryCode?: string;
    country?: string;
    timezone?: string;
  },
): string {
  const providedTz = context?.timezone?.trim();
  if (providedTz && providedTz !== 'UTC' && isValidTimezone(providedTz)) {
    return providedTz;
  }

  const code = normalizeCode(context?.countryCode);
  const country = normalizeCountry(context?.country);

  if (code === 'IN' || country === 'india' || country === 'republic of india' || country === 'bharat') {
    return 'Asia/Kolkata';
  }
  if (code === 'BD' || country === 'bangladesh') {
    return 'Asia/Dhaka';
  }
  if (code === 'PK' || country === 'pakistan') {
    return 'Asia/Karachi';
  }

  let lookedUp: string | undefined;
  try {
    if (Number.isFinite(latitude) && Number.isFinite(longitude)) {
      lookedUp = tzLookup(latitude, longitude);
    }
  } catch {
    lookedUp = undefined;
  }

  if (isInSouthAsiaKarachiBounds(latitude, longitude)) {
    if (lookedUp && SOUTH_ASIA_ZONES.has(lookedUp) && isValidTimezone(lookedUp)) {
      return lookedUp;
    }
    return 'Asia/Kolkata';
  }

  if (lookedUp && isValidTimezone(lookedUp)) {
    return lookedUp;
  }

  return 'UTC';
}

function mapShafaq(shafaq: ShafaqOption): (typeof Shafaq)[keyof typeof Shafaq] {
  switch (shafaq) {
    case 'ahmer':
      return Shafaq.Ahmer;
    case 'abyad':
      return Shafaq.Abyad;
    default:
      return Shafaq.General;
  }
}

function mapHighLatitudeRule(
  setting: HighLatitudeSetting,
  latitude: number,
): { rule: (typeof HighLatitudeRule)[keyof typeof HighLatitudeRule]; apiLabel: string } {
  switch (setting) {
    case 1:
      return { rule: HighLatitudeRule.MiddleOfTheNight, apiLabel: 'MIDDLE_OF_THE_NIGHT' };
    case 2:
      return { rule: HighLatitudeRule.SeventhOfTheNight, apiLabel: 'ONE_SEVENTH' };
    case 3:
      return { rule: HighLatitudeRule.TwilightAngle, apiLabel: 'ANGLE_BASED' };
    case 'auto':
    default:
      return Math.abs(latitude) > 48
        ? { rule: HighLatitudeRule.SeventhOfTheNight, apiLabel: 'ONE_SEVENTH' }
        : { rule: HighLatitudeRule.MiddleOfTheNight, apiLabel: 'MIDDLE_OF_THE_NIGHT' };
  }
}

function createBaseParametersForMethod(methodId: VerifiedMethodId): CalculationParameters {
  switch (methodId) {
    case 0:
      return new CalculationParameters('Other', 16, 14, 0, 4);
    case 1:
      return CalculationMethod.Karachi();
    case 2:
      return CalculationMethod.NorthAmerica();
    case 3:
      return CalculationMethod.MuslimWorldLeague();
    case 4:
      return CalculationMethod.UmmAlQura();
    case 5:
      return CalculationMethod.Egyptian();
    case 7:
      return CalculationMethod.Tehran();
    case 8:
      return new CalculationParameters('Other', 19.5, 0, 90);
    case 9:
      return CalculationMethod.Kuwait();
    case 10:
      return CalculationMethod.Qatar();
    case 11:
      return CalculationMethod.Singapore();
    case 12:
      return new CalculationParameters('Other', 12, 12);
    case 13:
      return CalculationMethod.Turkey();
    case 14:
      return new CalculationParameters('Other', 16, 15);
    case 15:
      return CalculationMethod.MoonsightingCommittee();
    case 16:
      return CalculationMethod.Dubai();
    case 17:
      return CalculationMethod.Singapore();
    case 18:
      return new CalculationParameters('Other', 18, 18);
    case 19:
      return new CalculationParameters('Other', 18, 17);
    case 20:
      return CalculationMethod.Singapore();
    case 21:
      return new CalculationParameters('Other', 19, 17);
    case 22: {
      const portugal = new CalculationParameters('Other', 18, 0, 77);
      portugal.methodAdjustments.maghrib = 3;
      return portugal;
    }
    case 23: {
      const jordan = new CalculationParameters('Other', 18, 18);
      jordan.methodAdjustments.maghrib = 5;
      return jordan;
    }
    default:
      return CalculationMethod.MuslimWorldLeague();
  }
}

export function buildAdhanCalculationParameters(
  params: ScheduleQueryParams,
  resolvedMethodId: VerifiedMethodId,
): { calculationParams: CalculationParameters; highLatitudeLabel: string } {
  const calculationParams = createBaseParametersForMethod(resolvedMethodId);
  calculationParams.madhab = params.asrSchool === 1 ? Madhab.Hanafi : Madhab.Shafi;
  if (resolvedMethodId === 15) {
    calculationParams.shafaq = mapShafaq(params.shafaq);
  }
  const { rule, apiLabel } = mapHighLatitudeRule(params.highLatitudeMethod, params.latitude);
  calculationParams.highLatitudeRule = rule;
  calculationParams.polarCircleResolution = PolarCircleResolution.AqrabBalad;
  return { calculationParams, highLatitudeLabel: apiLabel };
}

function formatInstantIsoInZone(date: Date, timezone: string): string {
  const dt = DateTime.fromJSDate(date, { zone: timezone });
  const iso = dt.toISO({ suppressMilliseconds: true });
  if (!dt.isValid || !iso) {
    throw new Error(`Unable to format instant in timezone ${timezone}`);
  }
  return iso;
}

function computePrayerTimesAlignedToDateKey(
  coordinates: Coordinates,
  dateKey: string,
  timezone: string,
  calculationParams: CalculationParameters,
): PrayerTimes {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey);
  if (!match) {
    throw new Error(`Invalid dateKey for local prayer calculation: ${dateKey}`);
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);

  // Construct at local noon so local device DST never shifts the intended Y/M/D getters inside adhan
  const initialDate = new Date(year, month - 1, day, 12, 0, 0);
  const initialTimes = new PrayerTimes(coordinates, initialDate, calculationParams);
  const computedFajrKey = DateTime.fromJSDate(initialTimes.fajr, { zone: timezone }).toISODate();

  if (!computedFajrKey || computedFajrKey === dateKey) {
    return initialTimes;
  }

  // Handle extreme International Date Line offsets (e.g. Pacific/Kiritimati UTC+14)
  const targetDt = DateTime.fromISO(dateKey, { zone: 'UTC' });
  const computedDt = DateTime.fromISO(computedFajrKey, { zone: 'UTC' });
  const deltaDays = Math.round(targetDt.diff(computedDt, 'days').days);
  if (Number.isFinite(deltaDays) && Math.abs(deltaDays) <= 2) {
    const adjustedDate = new Date(year, month - 1, day + deltaDays, 12, 0, 0);
    return new PrayerTimes(coordinates, adjustedDate, calculationParams);
  }

  return initialTimes;
}

export function computeLocalPrayerDay(
  dateKey: string,
  params: ScheduleQueryParams,
  preferredTimezone?: string,
): RawPrayerDay {
  const resolvedMethodId = resolveEffectiveCalculationMethod(params);
  const methodInfo = getCalculationMethodInfo(resolvedMethodId);
  const timezone = resolveOfflineTimezone(params.latitude, params.longitude, {
    countryCode: params.countryCode,
    country: params.country,
    timezone: params.timezone ?? preferredTimezone,
  });

  const coordinates = new Coordinates(params.latitude, params.longitude);
  const { calculationParams, highLatitudeLabel } = buildAdhanCalculationParameters(
    params,
    resolvedMethodId,
  );
  const pt = computePrayerTimesAlignedToDateKey(
    coordinates,
    dateKey,
    timezone,
    calculationParams,
  );

  const imsakDate = new Date(pt.fajr.getTime() - 10 * 60_000);
  const { readableDate, gregorian, hijri } = buildCalendarMetadataForDate(
    dateKey,
    params.hijriOffsetDays,
  );

  return {
    dateKey,
    readableDate,
    timingsIso: {
      Fajr: formatInstantIsoInZone(pt.fajr, timezone),
      Sunrise: formatInstantIsoInZone(pt.sunrise, timezone),
      Dhuhr: formatInstantIsoInZone(pt.dhuhr, timezone),
      Asr: formatInstantIsoInZone(pt.asr, timezone),
      Maghrib: formatInstantIsoInZone(pt.maghrib, timezone),
      Isha: formatInstantIsoInZone(pt.isha, timezone),
    },
    optionalTimingsIso: {
      Sunset: formatInstantIsoInZone(pt.sunset, timezone),
      Imsak: formatInstantIsoInZone(imsakDate, timezone),
    },
    gregorian,
    hijri,
    meta: {
      latitude: params.latitude,
      longitude: params.longitude,
      timezone,
      methodId: resolvedMethodId,
      methodName: methodInfo.name,
      methodParams: {
        Fajr: calculationParams.fajrAngle,
        Isha:
          calculationParams.ishaInterval > 0
            ? `${calculationParams.ishaInterval} min`
            : calculationParams.ishaAngle,
        ...(calculationParams.maghribAngle > 0
          ? { Maghrib: calculationParams.maghribAngle }
          : {}),
      },
      school: params.asrSchool === 1 ? 'HANAFI' : 'STANDARD',
      latitudeAdjustmentMethod: highLatitudeLabel,
      midnightMode: 'STANDARD',
      providerSource: 'local',
    },
  };
}

export function computeLocalMonthlyPrayerSchedule(
  year: number,
  month: number,
  params: ScheduleQueryParams,
  preferredTimezone?: string,
): RawPrayerDay[] {
  const daysCount = getDaysInGregorianMonth(year, month);
  const paddedMonth = String(month).padStart(2, '0');
  const days: RawPrayerDay[] = [];

  for (let day = 1; day <= daysCount; day += 1) {
    const paddedDay = String(day).padStart(2, '0');
    const dateKey = `${year}-${paddedMonth}-${paddedDay}`;
    days.push(computeLocalPrayerDay(dateKey, params, preferredTimezone));
  }

  return days;
}
