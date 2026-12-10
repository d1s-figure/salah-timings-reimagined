import { APP_CONFIG } from '../config/appConfig';
import type { RawPrayerDay, ScheduleQueryParams } from '../domain/types';
import { toAladhanDateParam } from '../time/prayerTime';
import { ApiError, httpGetJson } from './httpClient';
import {
  AladhanDailyResponseSchema,
  AladhanEnvelopeErrorSchema,
  AladhanMonthlyResponseSchema,
  mapAladhanDayToRawPrayerDay,
} from './aladhanSchemas';

function buildAladhanSearchParams(params: ScheduleQueryParams): URLSearchParams {
  const searchParams = new URLSearchParams();
  searchParams.set('latitude', String(params.latitude));
  searchParams.set('longitude', String(params.longitude));
  searchParams.set('school', String(params.asrSchool));
  searchParams.set('iso8601', 'true');

  if (params.calculationMethod !== 'auto') {
    searchParams.set('method', String(params.calculationMethod));
    if (params.calculationMethod === 15) {
      searchParams.set('shafaq', params.shafaq);
    }
  }

  if (params.highLatitudeMethod !== 'auto') {
    searchParams.set('latitudeAdjustmentMethod', String(params.highLatitudeMethod));
  }

  if (params.hijriOffsetDays !== 0) {
    searchParams.set('calendarMethod', 'MATHEMATICAL');
    searchParams.set('adjustment', String(params.hijriOffsetDays));
  }

  return searchParams;
}

function buildAladhanUrl(pathSegments: string[], params: ScheduleQueryParams): URL {
  const base = APP_CONFIG.api.aladhanBaseUrl;
  const cleanSegments = pathSegments.map((seg) => encodeURIComponent(seg)).join('/');
  const url = new URL(`${base}/${cleanSegments}`);
  url.search = buildAladhanSearchParams(params).toString();
  return url;
}

function assertProviderOkEnvelope(raw: unknown): void {
  const errCheck = AladhanEnvelopeErrorSchema.safeParse(raw);
  if (errCheck.success && errCheck.data.code !== 200) {
    const detail =
      typeof errCheck.data.data === 'string'
        ? errCheck.data.data
        : `Provider status ${errCheck.data.status}`;
    throw new ApiError({
      category: 'provider',
      status: errCheck.data.code,
      message: `AlAdhan provider error ${errCheck.data.code}: ${detail}`,
      userMessage: 'The prayer-time provider could not compute timings for these parameters.',
    });
  }
}

export async function fetchDailyPrayerSchedule(
  dateKey: string,
  params: ScheduleQueryParams,
  signal?: AbortSignal,
): Promise<RawPrayerDay> {
  const dateParam = toAladhanDateParam(dateKey);
  const url = buildAladhanUrl(['timings', dateParam], params);

  const rawJson = await httpGetJson({
    url,
    timeoutMs: APP_CONFIG.api.timeoutMs,
    maxRetries: APP_CONFIG.api.maxRetries,
    signal,
  });

  assertProviderOkEnvelope(rawJson);

  const parsed = AladhanDailyResponseSchema.safeParse(rawJson);
  if (!parsed.success) {
    throw new ApiError({
      category: 'schema',
      message: `Daily prayer response validation failed: ${parsed.error.message}`,
      userMessage: 'Received incomplete or invalid prayer timings from the service.',
      cause: parsed.error,
    });
  }

  try {
    return mapAladhanDayToRawPrayerDay(parsed.data.data);
  } catch (err) {
    throw new ApiError({
      category: 'schema',
      message: err instanceof Error ? err.message : 'Invalid prayer day fields',
      userMessage: 'The service returned unusable prayer timing values.',
      cause: err,
    });
  }
}

export async function fetchMonthlyPrayerSchedule(
  year: number,
  month: number,
  params: ScheduleQueryParams,
  signal?: AbortSignal,
): Promise<RawPrayerDay[]> {
  const url = buildAladhanUrl(['calendar', String(year), String(month)], params);

  const rawJson = await httpGetJson({
    url,
    timeoutMs: APP_CONFIG.api.timeoutMs,
    maxRetries: APP_CONFIG.api.maxRetries,
    signal,
  });

  assertProviderOkEnvelope(rawJson);

  const parsed = AladhanMonthlyResponseSchema.safeParse(rawJson);
  if (!parsed.success) {
    throw new ApiError({
      category: 'schema',
      message: `Monthly prayer response validation failed: ${parsed.error.message}`,
      userMessage: 'Received incomplete or invalid monthly schedule data from the service.',
      cause: parsed.error,
    });
  }

  try {
    return parsed.data.data.map(mapAladhanDayToRawPrayerDay);
  } catch (err) {
    throw new ApiError({
      category: 'schema',
      message: err instanceof Error ? err.message : 'Invalid monthly schedule entry',
      userMessage: 'Some days in the monthly schedule contained unusable timing values.',
      cause: err,
    });
  }
}
