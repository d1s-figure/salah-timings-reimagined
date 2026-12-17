import { APP_CONFIG } from '../config/appConfig';
import { resolveEffectiveCalculationMethod } from '../domain/methods';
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

  const resolvedMethod = resolveEffectiveCalculationMethod(params);
  searchParams.set('method', String(resolvedMethod));
  if (resolvedMethod === 15) {
    searchParams.set('shafaq', params.shafaq);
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

function buildAladhanUrl(base: string, pathSegments: string[], params: ScheduleQueryParams): URL {
  const cleanSegments = pathSegments.map((seg) => encodeURIComponent(seg)).join('/');
  const url = new URL(`${base}/${cleanSegments}`);
  url.search = buildAladhanSearchParams(params).toString();
  return url;
}

function getCandidateBaseUrls(): string[] {
  const primary = APP_CONFIG.api.aladhanBaseUrl;
  if (primary !== 'https://api.aladhan.com/v1') {
    return [primary];
  }
  return [primary, ...APP_CONFIG.api.aladhanMirrorUrls];
}

function shouldTryMirror(error: unknown): boolean {
  if (!(error instanceof ApiError)) {
    return false;
  }
  if (
    error.category === 'network' ||
    error.category === 'timeout' ||
    error.category === 'content_type' ||
    error.category === 'invalid_json'
  ) {
    return true;
  }
  return (
    error.category === 'http' &&
    typeof error.status === 'number' &&
    (error.status === 429 || error.status >= 500)
  );
}

async function fetchAladhanWithMirrors(
  pathSegments: string[],
  params: ScheduleQueryParams,
  signal?: AbortSignal,
): Promise<unknown> {
  const bases = getCandidateBaseUrls();
  let lastError: unknown;

  for (let i = 0; i < bases.length; i += 1) {
    const base = bases[i];
    if (!base) continue;
    const url = buildAladhanUrl(base, pathSegments, params);
    try {
      return await httpGetJson({
        url,
        timeoutMs: APP_CONFIG.api.aladhanTimeoutMs,
        maxRetries: 0,
        signal,
      });
    } catch (err) {
      lastError = err;
      if (signal?.aborted || !shouldTryMirror(err)) {
        throw err;
      }
    }
  }

  throw lastError;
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
  const rawJson = await fetchAladhanWithMirrors(['timings', dateParam], params, signal);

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
  const rawJson = await fetchAladhanWithMirrors(['calendar', String(year), String(month)], params, signal);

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
