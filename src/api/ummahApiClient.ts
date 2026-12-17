import { APP_CONFIG } from '../config/appConfig';
import { resolveEffectiveCalculationMethod } from '../domain/methods';
import type {
  HighLatitudeSetting,
  RawPrayerDay,
  ScheduleQueryParams,
  VerifiedMethodId,
} from '../domain/types';
import { ApiError, httpGetJson } from './httpClient';
import {
  UmmahApiDailyResponseSchema,
  UmmahApiErrorResponseSchema,
  UmmahApiMonthlyResponseSchema,
  mapUmmahDayToRawPrayerDay,
} from './ummahApiSchemas';

const METHOD_ID_TO_UMMAH_KEY: Partial<Record<VerifiedMethodId, string>> = {
  0: 'Jafari',
  1: 'Karachi',
  2: 'NorthAmerica',
  3: 'MuslimWorldLeague',
  4: 'UmmAlQura',
  5: 'Egyptian',
  7: 'Tehran',
  8: 'Gulf',
  9: 'Kuwait',
  10: 'Qatar',
  11: 'Singapore',
  12: 'UOIF',
  13: 'Turkey',
  15: 'MoonsightingCommittee',
  16: 'Dubai',
  17: 'JAKIM',
  18: 'Tunisia',
  19: 'Algeria',
  20: 'Singapore',
  21: 'Morocco',
  23: 'Jordan',
};

export function mapMethodToUmmahApiKey(
  methodId: VerifiedMethodId,
  shafaq: ScheduleQueryParams['shafaq'],
): string | null {
  if (methodId === 15 && shafaq !== 'general') {
    return null;
  }
  return METHOD_ID_TO_UMMAH_KEY[methodId] ?? null;
}

function mapHighLatitudeToUmmahParam(setting: HighLatitudeSetting): string {
  switch (setting) {
    case 1:
      return 'MiddleOfNight';
    case 2:
      return 'SeventhOfNight';
    case 3:
      return 'TwilightAngle';
    case 'auto':
    default:
      return 'recommended';
  }
}

function buildUmmahBaseParams(
  params: ScheduleQueryParams,
  methodKey: string,
): URLSearchParams {
  const searchParams = new URLSearchParams();
  searchParams.set('lat', String(params.latitude));
  searchParams.set('lng', String(params.longitude));
  searchParams.set('method', methodKey);
  searchParams.set('madhab', params.asrSchool === 1 ? 'Hanafi' : 'Shafi');
  searchParams.set('highLatitudeRule', mapHighLatitudeToUmmahParam(params.highLatitudeMethod));
  return searchParams;
}

function assertSecondaryOkEnvelope(raw: unknown): void {
  const errCheck = UmmahApiErrorResponseSchema.safeParse(raw);
  if (errCheck.success) {
    throw new ApiError({
      category: 'provider',
      message: `Secondary API error: ${errCheck.data.message ?? errCheck.data.error ?? 'Unknown error'}`,
      userMessage: 'Secondary prayer-time provider could not compute timings.',
    });
  }
}

export async function fetchSecondaryDailyPrayerSchedule(
  dateKey: string,
  params: ScheduleQueryParams,
  signal?: AbortSignal,
): Promise<RawPrayerDay> {
  const resolvedMethodId = resolveEffectiveCalculationMethod(params);
  const methodKey = mapMethodToUmmahApiKey(resolvedMethodId, params.shafaq);
  if (!methodKey) {
    throw new ApiError({
      category: 'provider',
      message: `Secondary API does not support exact parameters for method ${resolvedMethodId}`,
      userMessage: 'Secondary API method mapping unavailable; falling back to local calculation.',
    });
  }

  const searchParams = buildUmmahBaseParams(params, methodKey);
  searchParams.set('date', dateKey);

  const url = new URL(`${APP_CONFIG.api.ummahApiBaseUrl}/prayer-times`);
  url.search = searchParams.toString();

  const rawJson = await httpGetJson({
    url,
    timeoutMs: APP_CONFIG.api.secondaryApiTimeoutMs,
    maxRetries: 0,
    signal,
  });

  assertSecondaryOkEnvelope(rawJson);

  const parsed = UmmahApiDailyResponseSchema.safeParse(rawJson);
  if (!parsed.success) {
    throw new ApiError({
      category: 'schema',
      message: `Secondary API daily validation failed: ${parsed.error.message}`,
      userMessage: 'Received invalid prayer timings from secondary provider.',
      cause: parsed.error,
    });
  }

  if (parsed.data.data.date !== dateKey) {
    throw new ApiError({
      category: 'schema',
      message: `Secondary API returned date ${parsed.data.data.date} instead of ${dateKey}`,
      userMessage: 'Secondary provider returned mismatched date.',
    });
  }

  try {
    return mapUmmahDayToRawPrayerDay({
      dateKey: parsed.data.data.date,
      timezone: parsed.data.data.timezone,
      latitude: parsed.data.data.location.latitude,
      longitude: parsed.data.data.location.longitude,
      prayerDatetimes: parsed.data.data.prayer_datetimes,
      resolvedMethodId,
      asrSchool: params.asrSchool,
      highLatitudeMethod: params.highLatitudeMethod,
      rawHighLatRule: parsed.data.data.high_latitude_rule,
      hijriOffsetDays: params.hijriOffsetDays,
    });
  } catch (err) {
    throw new ApiError({
      category: 'schema',
      message: err instanceof Error ? err.message : 'Invalid secondary daily fields',
      userMessage: 'Secondary provider returned unusable prayer timing values.',
      cause: err,
    });
  }
}

export async function fetchSecondaryMonthlyPrayerSchedule(
  year: number,
  month: number,
  params: ScheduleQueryParams,
  signal?: AbortSignal,
): Promise<RawPrayerDay[]> {
  const resolvedMethodId = resolveEffectiveCalculationMethod(params);
  const methodKey = mapMethodToUmmahApiKey(resolvedMethodId, params.shafaq);
  if (!methodKey) {
    throw new ApiError({
      category: 'provider',
      message: `Secondary API does not support exact parameters for method ${resolvedMethodId}`,
      userMessage: 'Secondary API method mapping unavailable; falling back to local calculation.',
    });
  }

  const searchParams = buildUmmahBaseParams(params, methodKey);
  searchParams.set('month', String(month));
  searchParams.set('year', String(year));

  const url = new URL(`${APP_CONFIG.api.ummahApiBaseUrl}/prayer-times/month`);
  url.search = searchParams.toString();

  const rawJson = await httpGetJson({
    url,
    timeoutMs: APP_CONFIG.api.secondaryApiTimeoutMs,
    maxRetries: 0,
    signal,
  });

  assertSecondaryOkEnvelope(rawJson);

  const parsed = UmmahApiMonthlyResponseSchema.safeParse(rawJson);
  if (!parsed.success) {
    throw new ApiError({
      category: 'schema',
      message: `Secondary API monthly validation failed: ${parsed.error.message}`,
      userMessage: 'Received invalid monthly schedule from secondary provider.',
      cause: parsed.error,
    });
  }

  if (parsed.data.data.year !== year || parsed.data.data.month !== month) {
    throw new ApiError({
      category: 'schema',
      message: `Secondary API returned ${parsed.data.data.year}-${parsed.data.data.month} instead of ${year}-${month}`,
      userMessage: 'Secondary provider returned mismatched month.',
    });
  }

  try {
    return parsed.data.data.days.map((day) =>
      mapUmmahDayToRawPrayerDay({
        dateKey: day.date,
        timezone: parsed.data.data.timezone,
        latitude: parsed.data.data.location.latitude,
        longitude: parsed.data.data.location.longitude,
        prayerDatetimes: day.prayer_datetimes,
        resolvedMethodId,
        asrSchool: params.asrSchool,
        highLatitudeMethod: params.highLatitudeMethod,
        hijriOffsetDays: params.hijriOffsetDays,
      }),
    );
  } catch (err) {
    throw new ApiError({
      category: 'schema',
      message: err instanceof Error ? err.message : 'Invalid secondary monthly fields',
      userMessage: 'Secondary provider returned unusable monthly timing values.',
      cause: err,
    });
  }
}
