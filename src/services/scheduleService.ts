import {
  fetchDailyPrayerSchedule,
  fetchMonthlyPrayerSchedule,
} from '../api/aladhanClient';
import { ApiError } from '../api/httpClient';
import { validateAndBuildPrayerDay } from '../domain/schedule';
import type {
  PrayerOffsets,
  RawPrayerDay,
  SavedLocation,
  ScheduleQueryParams,
  ValidatedPrayerDay,
} from '../domain/types';
import {
  buildDailyCacheKey,
  buildMonthlyCacheKey,
  buildSettingsSignature,
} from '../storage/cacheKeys';
import {
  findLatestMatchingDailyFallback,
  getCachedDailySchedule,
  getCachedMonthlySchedule,
  putCachedDailySchedule,
  putCachedMonthlySchedule,
} from '../storage/prayerDatabase';
import {
  getLocationDateKey,
  isValidTimezone,
  shiftDateKey,
} from '../time/prayerTime';

export type ScheduleLoadKind =
  | 'live'
  | 'cached'
  | 'offline-cached'
  | 'older-fallback'
  | 'error';

export interface DailyBundleResult {
  kind: ScheduleLoadKind;
  timezone: string;
  todayDateKey: string;
  yesterday: ValidatedPrayerDay | null;
  today: ValidatedPrayerDay | null;
  tomorrow: ValidatedPrayerDay | null;
  olderFallbackDay: ValidatedPrayerDay | null;
  fetchedAtMs: number | null;
  refreshErrorMessage?: string;
  isOffline: boolean;
}

export interface MonthlyBundleResult {
  kind: 'live' | 'cached' | 'offline-cached' | 'error';
  days: ValidatedPrayerDay[];
  fetchedAtMs: number | null;
  refreshErrorMessage?: string;
  isOffline: boolean;
}

function getNavigatorOffline(): boolean {
  try {
    return typeof navigator !== 'undefined' && !navigator.onLine;
  } catch {
    return false;
  }
}

function toFriendlyErrorMessage(err: unknown): string {
  if (err instanceof ApiError) {
    return err.userMessage;
  }
  if (err instanceof Error && err.message) {
    return err.message;
  }
  return 'Unable to load prayer timings right now.';
}

async function findDayInCachedMonth(
  dateKey: string,
  params: ScheduleQueryParams,
): Promise<{ day: RawPrayerDay; fetchedAtMs: number } | null> {
  const match = /^(\d{4})-(\d{2})-\d{2}$/.exec(dateKey);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const monthlyKey = buildMonthlyCacheKey(year, month, params);
  const cachedMonth = await getCachedMonthlySchedule(monthlyKey);
  if (!cachedMonth) return null;
  const found = cachedMonth.data.find((d) => d.dateKey === dateKey);
  return found ? { day: found, fetchedAtMs: cachedMonth.fetchedAtMs } : null;
}

async function readBestCachedDay(
  dateKey: string,
  params: ScheduleQueryParams,
): Promise<{ data: RawPrayerDay; fetchedAtMs: number } | null> {
  const cacheKey = buildDailyCacheKey(dateKey, params);
  const cached = await getCachedDailySchedule(cacheKey);
  if (cached) {
    return { data: cached.data, fetchedAtMs: cached.fetchedAtMs };
  }
  const cachedFromMonth = await findDayInCachedMonth(dateKey, params);
  return cachedFromMonth ? { data: cachedFromMonth.day, fetchedAtMs: cachedFromMonth.fetchedAtMs } : null;
}

/**
 * Instant cache-only snapshot loader (zero network calls) so UI renders existing
 * cached or older saved timings immediately even when all APIs time out or hang.
 */
export async function loadCachedTodayBundleSnapshot(options: {
  location: SavedLocation;
  queryParams: ScheduleQueryParams;
  offsets: PrayerOffsets;
  nowMs?: number;
}): Promise<DailyBundleResult | null> {
  const { location, queryParams, offsets, nowMs = Date.now() } = options;
  const isOffline = getNavigatorOffline();
  let timezone =
    location.timezone && isValidTimezone(location.timezone) ? location.timezone : 'UTC';
  let todayDateKey = getLocationDateKey(nowMs, timezone);

  let todayCached = await readBestCachedDay(todayDateKey, queryParams);
  if (todayCached && isValidTimezone(todayCached.data.meta.timezone)) {
    const resolvedTz = todayCached.data.meta.timezone;
    const actualTodayKey = getLocationDateKey(nowMs, resolvedTz);
    if (resolvedTz !== timezone || actualTodayKey !== todayDateKey) {
      timezone = resolvedTz;
      if (actualTodayKey !== todayDateKey) {
        todayDateKey = actualTodayKey;
        todayCached = await readBestCachedDay(todayDateKey, queryParams);
      }
    }
  }

  if (!todayCached) {
    const prefix = `day|${queryParams.latitude.toFixed(4)},${queryParams.longitude.toFixed(4)}|`;
    const suffix = `|${buildSettingsSignature(queryParams)}`;
    const older = await findLatestMatchingDailyFallback(prefix, suffix, todayDateKey);
    if (!older) return null;
    const builtOlder = validateAndBuildPrayerDay(older.data, offsets);
    if (!builtOlder.ok) return null;
    return {
      kind: 'older-fallback',
      timezone: builtOlder.day.meta.timezone,
      todayDateKey: getLocationDateKey(nowMs, builtOlder.day.meta.timezone),
      yesterday: null,
      today: null,
      tomorrow: null,
      olderFallbackDay: builtOlder.day,
      fetchedAtMs: older.fetchedAtMs,
      isOffline,
    };
  }

  const builtToday = validateAndBuildPrayerDay(todayCached.data, offsets);
  if (!builtToday.ok) return null;
  const validatedToday = builtToday.day;
  timezone = validatedToday.meta.timezone;

  const tomorrowDateKey = shiftDateKey(todayDateKey, 1, timezone);
  const tomorrowCached = await readBestCachedDay(tomorrowDateKey, queryParams);
  const builtTomorrow = tomorrowCached
    ? validateAndBuildPrayerDay(tomorrowCached.data, offsets)
    : null;

  let validatedYesterday: ValidatedPrayerDay | null = null;
  if (nowMs < validatedToday.instantsMs.Fajr + 60 * 60_000) {
    const yesterdayDateKey = shiftDateKey(todayDateKey, -1, timezone);
    const yesterdayCached = await readBestCachedDay(yesterdayDateKey, queryParams);
    const builtYesterday = yesterdayCached
      ? validateAndBuildPrayerDay(yesterdayCached.data, offsets)
      : null;
    if (builtYesterday?.ok) {
      validatedYesterday = builtYesterday.day;
    }
  }

  return {
    kind: isOffline ? 'offline-cached' : 'cached',
    timezone,
    todayDateKey,
    yesterday: validatedYesterday,
    today: validatedToday,
    tomorrow: builtTomorrow?.ok ? builtTomorrow.day : null,
    olderFallbackDay: null,
    fetchedAtMs: todayCached.fetchedAtMs,
    isOffline,
  };
}

export async function loadCachedMonthlyBundleSnapshot(options: {
  year: number;
  month: number;
  queryParams: ScheduleQueryParams;
  offsets: PrayerOffsets;
}): Promise<MonthlyBundleResult | null> {
  const { year, month, queryParams, offsets } = options;
  const cacheKey = buildMonthlyCacheKey(year, month, queryParams);
  const cached = await getCachedMonthlySchedule(cacheKey);
  if (!cached) return null;
  const days = buildValidDays(cached.data, offsets);
  if (days.length === 0) return null;
  return {
    kind: getNavigatorOffline() ? 'offline-cached' : 'cached',
    days,
    fetchedAtMs: cached.fetchedAtMs,
    isOffline: getNavigatorOffline(),
  };
}

async function resolveSingleDay(
  dateKey: string,
  params: ScheduleQueryParams,
  forceRefresh: boolean,
  signal?: AbortSignal,
  cacheOnly = false,
): Promise<{
  day: RawPrayerDay | null;
  fromLive: boolean;
  fetchedAtMs: number | null;
  error?: unknown;
}> {
  const cacheKey = buildDailyCacheKey(dateKey, params);
  const cached = await getCachedDailySchedule(cacheKey);
  const cachedFromMonth = cached ? null : await findDayInCachedMonth(dateKey, params);
  const bestCached = cached
    ? { data: cached.data, fetchedAtMs: cached.fetchedAtMs }
    : cachedFromMonth
      ? { data: cachedFromMonth.day, fetchedAtMs: cachedFromMonth.fetchedAtMs }
      : null;

  // Serve cached immediately when offline OR when an outage was already detected for Today
  if ((cacheOnly || (getNavigatorOffline() && !forceRefresh)) && bestCached) {
    return {
      day: bestCached.data,
      fromLive: false,
      fetchedAtMs: bestCached.fetchedAtMs,
    };
  }
  if (cacheOnly) {
    return { day: null, fromLive: false, fetchedAtMs: null };
  }

  try {
    const live = await fetchDailyPrayerSchedule(dateKey, params, signal);
    const now = Date.now();
    await putCachedDailySchedule(cacheKey, live, now);
    return {
      day: live,
      fromLive: true,
      fetchedAtMs: now,
    };
  } catch (err) {
    if (err instanceof ApiError && err.category === 'aborted') {
      throw err;
    }
    if (bestCached) {
      return {
        day: bestCached.data,
        fromLive: false,
        fetchedAtMs: bestCached.fetchedAtMs,
        error: err,
      };
    }
    return {
      day: null,
      fromLive: false,
      fetchedAtMs: null,
      error: err,
    };
  }
}

export async function loadTodayScheduleBundle(options: {
  location: SavedLocation;
  queryParams: ScheduleQueryParams;
  offsets: PrayerOffsets;
  nowMs?: number;
  forceRefresh?: boolean;
  signal?: AbortSignal;
}): Promise<DailyBundleResult> {
  const {
    location,
    queryParams,
    offsets,
    nowMs = Date.now(),
    forceRefresh = false,
    signal,
  } = options;

  const isOffline = getNavigatorOffline();
  let timezone =
    location.timezone && isValidTimezone(location.timezone) ? location.timezone : 'UTC';
  let todayDateKey = getLocationDateKey(nowMs, timezone);

  // Step 1: Resolve initial today candidate
  let todayOutcome = await resolveSingleDay(todayDateKey, queryParams, forceRefresh, signal);

  // Check if provider returned a different real IANA timezone for this location (first load or unknown zone)
  if (todayOutcome.day && isValidTimezone(todayOutcome.day.meta.timezone)) {
    const resolvedTz = todayOutcome.day.meta.timezone;
    const actualTodayKey = getLocationDateKey(nowMs, resolvedTz);
    if (resolvedTz !== timezone || actualTodayKey !== todayDateKey) {
      timezone = resolvedTz;
      if (actualTodayKey !== todayDateKey) {
        todayDateKey = actualTodayKey;
        todayOutcome = await resolveSingleDay(todayDateKey, queryParams, forceRefresh, signal);
      }
    }
  }

  // Step 2: If today could not be loaded at all, look for an older cached day matching exact coordinates + settings
  if (!todayOutcome.day) {
    const prefix = `day|${queryParams.latitude.toFixed(4)},${queryParams.longitude.toFixed(4)}|`;
    const suffix = `|${buildSettingsSignature(queryParams)}`;
    const older = await findLatestMatchingDailyFallback(prefix, suffix, todayDateKey);

    if (older) {
      const builtOlder = validateAndBuildPrayerDay(older.data, offsets);
      if (builtOlder.ok) {
        return {
          kind: 'older-fallback',
          timezone: builtOlder.day.meta.timezone,
          todayDateKey: getLocationDateKey(nowMs, builtOlder.day.meta.timezone),
          yesterday: null,
          today: null,
          tomorrow: null,
          olderFallbackDay: builtOlder.day,
          fetchedAtMs: older.fetchedAtMs,
          refreshErrorMessage: toFriendlyErrorMessage(todayOutcome.error),
          isOffline,
        };
      }
    }

    return {
      kind: 'error',
      timezone,
      todayDateKey,
      yesterday: null,
      today: null,
      tomorrow: null,
      olderFallbackDay: null,
      fetchedAtMs: null,
      refreshErrorMessage: toFriendlyErrorMessage(todayOutcome.error),
      isOffline,
    };
  }

  const builtToday = validateAndBuildPrayerDay(todayOutcome.day, offsets);
  if (!builtToday.ok) {
    return {
      kind: 'error',
      timezone,
      todayDateKey,
      yesterday: null,
      today: null,
      tomorrow: null,
      olderFallbackDay: null,
      fetchedAtMs: todayOutcome.fetchedAtMs,
      refreshErrorMessage: builtToday.error,
      isOffline,
    };
  }

  const validatedToday = builtToday.day;
  timezone = validatedToday.meta.timezone;

  const todayOutage = !todayOutcome.fromLive && Boolean(todayOutcome.error);

  // Step 3: Resolve tomorrow (required for post-Isha Fajr and tonight's Night interval)
  const tomorrowDateKey = shiftDateKey(todayDateKey, 1, timezone);
  const tomorrowOutcome = await resolveSingleDay(
    tomorrowDateKey,
    queryParams,
    forceRefresh,
    signal,
    todayOutage,
  );
  let validatedTomorrow: ValidatedPrayerDay | null = null;
  if (tomorrowOutcome.day) {
    const builtTomorrow = validateAndBuildPrayerDay(tomorrowOutcome.day, offsets);
    if (builtTomorrow.ok) {
      validatedTomorrow = builtTomorrow.day;
    }
  }

  // Step 4: If currently pre-Fajr overnight (or within +60m positive offset window), resolve yesterday
  let validatedYesterday: ValidatedPrayerDay | null = null;
  if (nowMs < validatedToday.instantsMs.Fajr + 60 * 60_000) {
    const yesterdayDateKey = shiftDateKey(todayDateKey, -1, timezone);
    const yesterdayOutcome = await resolveSingleDay(
      yesterdayDateKey,
      queryParams,
      forceRefresh,
      signal,
      todayOutage,
    );
    if (yesterdayOutcome.day) {
      const builtYesterday = validateAndBuildPrayerDay(yesterdayOutcome.day, offsets);
      if (builtYesterday.ok) {
        validatedYesterday = builtYesterday.day;
      }
    }
  }

  let kind: ScheduleLoadKind;
  if (todayOutcome.fromLive) {
    kind = 'live';
  } else if (isOffline) {
    kind = 'offline-cached';
  } else {
    kind = 'cached';
  }

  const surfaceError = !todayOutcome.fromLive ? todayOutcome.error : undefined;

  return {
    kind,
    timezone,
    todayDateKey,
    yesterday: validatedYesterday,
    today: validatedToday,
    tomorrow: validatedTomorrow,
    olderFallbackDay: null,
    fetchedAtMs: todayOutcome.fetchedAtMs,
    refreshErrorMessage: surfaceError ? toFriendlyErrorMessage(surfaceError) : undefined,
    isOffline: todayOutcome.fromLive ? false : isOffline,
  };
}

export async function loadMonthlyScheduleBundle(options: {
  year: number;
  month: number;
  queryParams: ScheduleQueryParams;
  offsets: PrayerOffsets;
  forceRefresh?: boolean;
  signal?: AbortSignal;
}): Promise<MonthlyBundleResult> {
  const { year, month, queryParams, offsets, forceRefresh = false, signal } = options;
  const isOffline = getNavigatorOffline();
  const cacheKey = buildMonthlyCacheKey(year, month, queryParams);
  const cached = await getCachedMonthlySchedule(cacheKey);

  if (isOffline && cached && !forceRefresh) {
    const validatedDays = buildValidDays(cached.data, offsets);
    return {
      kind: 'offline-cached',
      days: validatedDays,
      fetchedAtMs: cached.fetchedAtMs,
      isOffline: true,
    };
  }

  try {
    const liveDays = await fetchMonthlyPrayerSchedule(year, month, queryParams, signal);
    const now = Date.now();
    await putCachedMonthlySchedule(cacheKey, liveDays, now);
    const validatedDays = buildValidDays(liveDays, offsets);
    if (validatedDays.length === 0) {
      return {
        kind: 'error',
        days: [],
        fetchedAtMs: now,
        refreshErrorMessage: 'Monthly schedule contained unusable timing entries.',
        isOffline,
      };
    }
    return {
      kind: 'live',
      days: validatedDays,
      fetchedAtMs: now,
      isOffline,
    };
  } catch (err) {
    if (err instanceof ApiError && err.category === 'aborted') {
      throw err;
    }
    if (cached) {
      return {
        kind: isOffline ? 'offline-cached' : 'cached',
        days: buildValidDays(cached.data, offsets),
        fetchedAtMs: cached.fetchedAtMs,
        refreshErrorMessage: toFriendlyErrorMessage(err),
        isOffline,
      };
    }
    return {
      kind: 'error',
      days: [],
      fetchedAtMs: null,
      refreshErrorMessage: toFriendlyErrorMessage(err),
      isOffline,
    };
  }
}

function buildValidDays(rawDays: RawPrayerDay[], offsets: PrayerOffsets): ValidatedPrayerDay[] {
  const result: ValidatedPrayerDay[] = [];
  for (const raw of rawDays) {
    const built = validateAndBuildPrayerDay(raw, offsets);
    if (built.ok) {
      result.push(built.day);
    }
  }
  return result;
}
