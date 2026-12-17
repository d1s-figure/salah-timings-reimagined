import {
  fetchDailyPrayerSchedule,
  fetchMonthlyPrayerSchedule,
} from '../api/aladhanClient';
import { ApiError } from '../api/httpClient';
import {
  fetchSecondaryDailyPrayerSchedule,
  fetchSecondaryMonthlyPrayerSchedule,
} from '../api/ummahApiClient';
import {
  computeLocalMonthlyPrayerSchedule,
  computeLocalPrayerDay,
} from '../domain/offlinePrayerEngine';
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
} from '../storage/cacheKeys';
import {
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
  | 'offline-local'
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
  providerSource?: 'aladhan' | 'ummahapi' | 'local';
}

export interface MonthlyBundleResult {
  kind: 'live' | 'cached' | 'offline-cached' | 'offline-local' | 'error';
  days: ValidatedPrayerDay[];
  fetchedAtMs: number | null;
  refreshErrorMessage?: string;
  isOffline: boolean;
  providerSource?: 'aladhan' | 'ummahapi' | 'local';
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

function tryComputeLocalDay(
  dateKey: string,
  params: ScheduleQueryParams,
  preferredTimezone?: string,
): RawPrayerDay | null {
  try {
    return computeLocalPrayerDay(dateKey, params, preferredTimezone);
  } catch {
    return null;
  }
}

function tryComputeLocalMonth(
  year: number,
  month: number,
  params: ScheduleQueryParams,
): RawPrayerDay[] | null {
  try {
    return computeLocalMonthlyPrayerSchedule(year, month, params);
  } catch {
    return null;
  }
}

/**
 * Instant cache-only snapshot loader (zero network calls) so UI renders existing
 * exact cached timings immediately even while background API refresh is in flight.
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
    return null;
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
    providerSource: validatedToday.meta.providerSource ?? 'aladhan',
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
    providerSource: days[0]?.meta.providerSource ?? 'aladhan',
  };
}

interface SingleDayOutcome {
  day: RawPrayerDay | null;
  fromLive: boolean;
  fromLocalEngine: boolean;
  providerSource?: 'aladhan' | 'ummahapi' | 'local';
  aladhanFailed: boolean;
  fetchedAtMs: number | null;
  error?: unknown;
}

async function resolveSingleDay(
  dateKey: string,
  params: ScheduleQueryParams,
  preferredTimezone: string | undefined,
  forceRefresh: boolean,
  signal?: AbortSignal,
  options: { cacheOrLocalOnly?: boolean; skipAladhan?: boolean } = {},
): Promise<SingleDayOutcome> {
  const { cacheOrLocalOnly = false, skipAladhan = false } = options;
  const cacheKey = buildDailyCacheKey(dateKey, params);
  const bestCached = await readBestCachedDay(dateKey, params);

  const fallbackToCacheOrLocal = (err?: unknown, aladhanFailed = false): SingleDayOutcome => {
    if (bestCached) {
      return {
        day: bestCached.data,
        fromLive: false,
        fromLocalEngine: false,
        providerSource: bestCached.data.meta.providerSource ?? 'aladhan',
        aladhanFailed,
        fetchedAtMs: bestCached.fetchedAtMs,
        error: err,
      };
    }
    const localDay = tryComputeLocalDay(dateKey, params, preferredTimezone);
    if (localDay) {
      return {
        day: localDay,
        fromLive: false,
        fromLocalEngine: true,
        providerSource: 'local',
        aladhanFailed,
        fetchedAtMs: null,
        error: err,
      };
    }
    return {
      day: null,
      fromLive: false,
      fromLocalEngine: false,
      aladhanFailed,
      fetchedAtMs: null,
      error: err,
    };
  };

  if (cacheOrLocalOnly || (getNavigatorOffline() && !forceRefresh)) {
    return fallbackToCacheOrLocal(undefined, false);
  }

  let aladhanFailed = skipAladhan;
  let lastError: unknown;

  // Tier 2: AlAdhan primary + mirrors (short timeout, fail-fast)
  if (!skipAladhan) {
    try {
      const live = await fetchDailyPrayerSchedule(dateKey, params, signal);
      const now = Date.now();
      await putCachedDailySchedule(cacheKey, live, now);
      return {
        day: live,
        fromLive: true,
        fromLocalEngine: false,
        providerSource: 'aladhan',
        aladhanFailed: false,
        fetchedAtMs: now,
      };
    } catch (err) {
      if (err instanceof ApiError && err.category === 'aborted') {
        throw err;
      }
      aladhanFailed = true;
      lastError = err;
    }
  }

  // Tier 3: Independent free secondary API (UmmahAPI)
  try {
    const secondaryLive = await fetchSecondaryDailyPrayerSchedule(dateKey, params, signal);
    const now = Date.now();
    await putCachedDailySchedule(cacheKey, secondaryLive, now);
    return {
      day: secondaryLive,
      fromLive: true,
      fromLocalEngine: false,
      providerSource: 'ummahapi',
      aladhanFailed,
      fetchedAtMs: now,
    };
  } catch (err) {
    if (err instanceof ApiError && err.category === 'aborted') {
      throw err;
    }
    lastError = err;
  }

  // Tier 1 (Cache) or Tier 4 (On-device adhan calculation)
  return fallbackToCacheOrLocal(lastError, aladhanFailed);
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

  // Step 1: Resolve today via Tier 2 -> Tier 3 -> Tier 1 -> Tier 4
  let todayOutcome = await resolveSingleDay(
    todayDateKey,
    queryParams,
    location.timezone,
    forceRefresh,
    signal,
  );

  // Auto-correct requested calendar date if resolved location timezone puts `nowMs` on another day
  if (todayOutcome.day && isValidTimezone(todayOutcome.day.meta.timezone)) {
    const resolvedTz = todayOutcome.day.meta.timezone;
    const actualTodayKey = getLocationDateKey(nowMs, resolvedTz);
    if (resolvedTz !== timezone || actualTodayKey !== todayDateKey) {
      timezone = resolvedTz;
      if (actualTodayKey !== todayDateKey) {
        todayDateKey = actualTodayKey;
        todayOutcome = await resolveSingleDay(
          todayDateKey,
          queryParams,
          timezone,
          forceRefresh,
          signal,
          {
            cacheOrLocalOnly: !todayOutcome.fromLive && Boolean(todayOutcome.error),
            skipAladhan: todayOutcome.aladhanFailed,
          },
        );
      }
    }
  }

  if (!todayOutcome.day) {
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
      providerSource: todayOutcome.providerSource,
    };
  }

  const validatedToday = builtToday.day;
  timezone = validatedToday.meta.timezone;

  const todayOutage = !todayOutcome.fromLive && Boolean(todayOutcome.error);
  const skipAladhan = todayOutcome.aladhanFailed;

  // Step 2: Resolve tomorrow (required for post-Isha Fajr and tonight's Night & Tahajjud interval)
  const tomorrowDateKey = shiftDateKey(todayDateKey, 1, timezone);
  const tomorrowOutcome = await resolveSingleDay(
    tomorrowDateKey,
    queryParams,
    timezone,
    forceRefresh,
    signal,
    { cacheOrLocalOnly: todayOutage, skipAladhan },
  );
  let validatedTomorrow: ValidatedPrayerDay | null = null;
  if (tomorrowOutcome.day) {
    const builtTomorrow = validateAndBuildPrayerDay(tomorrowOutcome.day, offsets);
    if (builtTomorrow.ok) {
      validatedTomorrow = builtTomorrow.day;
    }
  }

  // Step 3: If currently pre-Fajr overnight (or within +60m positive offset window), resolve yesterday
  let validatedYesterday: ValidatedPrayerDay | null = null;
  if (nowMs < validatedToday.instantsMs.Fajr + 60 * 60_000) {
    const yesterdayDateKey = shiftDateKey(todayDateKey, -1, timezone);
    const yesterdayOutcome = await resolveSingleDay(
      yesterdayDateKey,
      queryParams,
      timezone,
      forceRefresh,
      signal,
      { cacheOrLocalOnly: todayOutage, skipAladhan },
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
  } else if (todayOutcome.fromLocalEngine) {
    kind = 'offline-local';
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
    providerSource: todayOutcome.providerSource,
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

  const fallbackMonthly = (err?: unknown): MonthlyBundleResult => {
    if (cached) {
      return {
        kind: isOffline ? 'offline-cached' : 'cached',
        days: buildValidDays(cached.data, offsets),
        fetchedAtMs: cached.fetchedAtMs,
        refreshErrorMessage: err ? toFriendlyErrorMessage(err) : undefined,
        isOffline,
        providerSource: cached.data[0]?.meta.providerSource ?? 'aladhan',
      };
    }

    const localDays = tryComputeLocalMonth(year, month, queryParams);
    if (localDays) {
      const validatedLocal = buildValidDays(localDays, offsets);
      if (validatedLocal.length > 0) {
        return {
          kind: 'offline-local',
          days: validatedLocal,
          fetchedAtMs: null,
          refreshErrorMessage: err ? toFriendlyErrorMessage(err) : undefined,
          isOffline,
          providerSource: 'local',
        };
      }
    }

    return {
      kind: 'error',
      days: [],
      fetchedAtMs: null,
      refreshErrorMessage: err ? toFriendlyErrorMessage(err) : 'Monthly schedule unavailable.',
      isOffline,
    };
  };

  if (isOffline && !forceRefresh) {
    return fallbackMonthly();
  }

  let lastError: unknown;

  // Tier 2: AlAdhan primary + mirrors
  try {
    const liveDays = await fetchMonthlyPrayerSchedule(year, month, queryParams, signal);
    const now = Date.now();
    await putCachedMonthlySchedule(cacheKey, liveDays, now);
    const validatedDays = buildValidDays(liveDays, offsets);
    if (validatedDays.length > 0) {
      return {
        kind: 'live',
        days: validatedDays,
        fetchedAtMs: now,
        isOffline,
        providerSource: 'aladhan',
      };
    }
    lastError = new Error('Monthly schedule contained unusable timing entries.');
  } catch (err) {
    if (err instanceof ApiError && err.category === 'aborted') {
      throw err;
    }
    lastError = err;
  }

  // Tier 3: Independent free secondary API (UmmahAPI)
  try {
    const secondaryDays = await fetchSecondaryMonthlyPrayerSchedule(
      year,
      month,
      queryParams,
      signal,
    );
    const now = Date.now();
    await putCachedMonthlySchedule(cacheKey, secondaryDays, now);
    const validatedDays = buildValidDays(secondaryDays, offsets);
    if (validatedDays.length > 0) {
      return {
        kind: 'live',
        days: validatedDays,
        fetchedAtMs: now,
        isOffline,
        providerSource: 'ummahapi',
      };
    }
    lastError = new Error('Secondary monthly schedule contained unusable timing entries.');
  } catch (err) {
    if (err instanceof ApiError && err.category === 'aborted') {
      throw err;
    }
    lastError = err;
  }

  // Tier 1 (Cache) or Tier 4 (Local adhan engine)
  return fallbackMonthly(lastError);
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
