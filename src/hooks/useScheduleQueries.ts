import { useCallback, useEffect, useMemo, useRef } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { DEFAULT_PRAYER_OFFSETS, resolveEffectiveCalculationMethod } from '../domain/methods';
import { validateAndBuildPrayerDay } from '../domain/schedule';
import {
  loadCachedMonthlyBundleSnapshot,
  loadCachedTodayBundleSnapshot,
  loadMonthlyScheduleBundle,
  loadTodayScheduleBundle,
  type DailyBundleResult,
  type MonthlyBundleResult,
} from '../services/scheduleService';
import { buildMonthlyCacheKey } from '../storage/cacheKeys';
import { getCachedMonthlySchedule } from '../storage/prayerDatabase';
import { getLocationYearMonth } from '../time/prayerTime';
import type {
  PrayerOffsets,
  SavedLocation,
  ScheduleQueryParams,
  ValidatedPrayerDay,
} from '../domain/types';

function reapplyOffsetsStrict(
  day: ValidatedPrayerDay | null,
  offsets: PrayerOffsets,
): { day: ValidatedPrayerDay | null; error?: string } {
  if (!day) {
    return { day: null };
  }
  const built = validateAndBuildPrayerDay(day, offsets);
  if (!built.ok) {
    return { day: null, error: built.error };
  }
  return { day: built.day };
}

export function useTodayScheduleQuery(options: {
  location: SavedLocation;
  queryParams: ScheduleQueryParams;
  offsets: PrayerOffsets;
  locationDateKey: string;
  enabled?: boolean;
  onResolvedTimezone: (locationId: string, lat: number, lon: number, tz: string) => void;
}) {
  const {
    location,
    queryParams,
    offsets,
    locationDateKey,
    enabled = true,
    onResolvedTimezone,
  } = options;
  const queryClient = useQueryClient();
  const forceNextRef = useRef(false);

  const effectiveMethod = resolveEffectiveCalculationMethod(queryParams);
  const methodKey =
    queryParams.calculationMethod === 'auto' ? `auto:${effectiveMethod}` : String(effectiveMethod);

  const queryKey = useMemo(
    () =>
      [
        'schedule',
        'today',
        location.id,
        queryParams.latitude.toFixed(4),
        queryParams.longitude.toFixed(4),
        methodKey,
        effectiveMethod === 15 ? queryParams.shafaq : 'na',
        queryParams.asrSchool,
        queryParams.highLatitudeMethod,
        queryParams.hijriOffsetDays,
        locationDateKey,
      ] as const,
    [location.id, queryParams, methodKey, effectiveMethod, locationDateKey],
  );

  const cacheQuery = useQuery({
    queryKey: ['schedule', 'today-snapshot', ...queryKey] as const,
    enabled,
    networkMode: 'always',
    queryFn: () =>
      loadCachedTodayBundleSnapshot({
        location,
        queryParams,
        offsets,
        nowMs: Date.now(),
      }),
    staleTime: Infinity,
    gcTime: 5 * 60 * 1000,
    retry: false,
  });

  const query = useQuery({
    queryKey,
    enabled,
    networkMode: 'always',
    queryFn: ({ signal }) => {
      const forceRefresh = forceNextRef.current;
      forceNextRef.current = false;
      return loadTodayScheduleBundle({
        location,
        queryParams,
        offsets,
        nowMs: Date.now(),
        forceRefresh,
        signal,
      });
    },
    staleTime: 10 * 60 * 1000,
    gcTime: 60 * 60 * 1000,
    refetchOnWindowFocus: true,
    refetchOnReconnect: true,
    refetchInterval: (q) => {
      const k = q.state.data?.kind;
      if (q.state.status === 'pending' || k === 'live') return false;
      if (typeof navigator !== 'undefined' && !navigator.onLine) return false;
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return false;
      return 30_000;
    },
    retry: false,
  });

  // Persist resolved IANA timezone ONLY when backed by real schedule metadata (never synthetic 'UTC' errors)
  useEffect(() => {
    const data = query.data ?? cacheQuery.data;
    if (!data || data.kind === 'error') {
      return;
    }
    const resolvedDay = data.today ?? data.olderFallbackDay;
    const tz = resolvedDay?.meta.timezone;
    if (tz && tz !== 'UTC' && tz !== 'Etc/GMT' && tz !== location.timezone) {
      onResolvedTimezone(
        location.id,
        queryParams.latitude,
        queryParams.longitude,
        tz,
      );
    }
  }, [
    query.data,
    cacheQuery.data,
    location.id,
    location.timezone,
    queryParams.latitude,
    queryParams.longitude,
    onResolvedTimezone,
  ]);

  // Quietly warm-cache the current month in the background when Today loads live
  // so Calendar stays snappy and offline-resilient.
  useEffect(() => {
    const data = query.data;
    if (!data || data.kind !== 'live' || !data.today) {
      return;
    }
    const { year, month } = getLocationYearMonth(Date.now(), data.timezone);
    const cacheKey = buildMonthlyCacheKey(year, month, queryParams);
    const controller = new AbortController();

    void getCachedMonthlySchedule(cacheKey).then((existing) => {
      if (controller.signal.aborted || existing) return;
      void loadMonthlyScheduleBundle({
        year,
        month,
        queryParams,
        offsets: DEFAULT_PRAYER_OFFSETS,
        signal: controller.signal,
      }).catch(() => undefined);
    });

    return () => {
      controller.abort();
    };
  }, [query.data, queryParams]);

  // Refetch explicitly when navigator comes back online or page becomes visible while degraded
  useEffect(() => {
    const onOnline = () => {
      void queryClient.invalidateQueries({ queryKey: ['schedule'] });
    };
    const onVisibility = () => {
      if (
        document.visibilityState === 'visible' &&
        (typeof navigator === 'undefined' || navigator.onLine) &&
        query.data?.kind &&
        query.data.kind !== 'live'
      ) {
        void queryClient.invalidateQueries({ queryKey: ['schedule', 'today'] });
      }
    };
    window.addEventListener('online', onOnline);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('online', onOnline);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [queryClient, query.data?.kind]);

  const forceRefresh = useCallback(async () => {
    forceNextRef.current = true;
    await query.refetch();
  }, [query]);

  // Re-apply local minute offsets reactively without triggering unnecessary API refetches,
  // preserving identical chronological validation behavior to full reload.
  const adjustedData = useMemo<DailyBundleResult | undefined>(() => {
    const raw = query.data ?? cacheQuery.data ?? undefined;
    if (!raw) return undefined;

    const todayRes = reapplyOffsetsStrict(raw.today, offsets);
    if (raw.today && todayRes.error) {
      return {
        ...raw,
        kind: 'error',
        yesterday: null,
        today: null,
        tomorrow: null,
        olderFallbackDay: null,
        refreshErrorMessage: `${todayRes.error} Adjust or reset your local minute offsets in Settings.`,
      };
    }

    const olderRes = reapplyOffsetsStrict(raw.olderFallbackDay, offsets);
    if (raw.olderFallbackDay && olderRes.error) {
      return {
        ...raw,
        kind: 'error',
        yesterday: null,
        today: null,
        tomorrow: null,
        olderFallbackDay: null,
        refreshErrorMessage: `${olderRes.error} Adjust or reset your local minute offsets in Settings.`,
      };
    }

    const tomorrowRes = reapplyOffsetsStrict(raw.tomorrow, offsets);
    const yesterdayRes = reapplyOffsetsStrict(raw.yesterday, offsets);

    return {
      ...raw,
      yesterday: yesterdayRes.day,
      today: todayRes.day,
      tomorrow: tomorrowRes.day,
      olderFallbackDay: olderRes.day,
    };
  }, [query.data, cacheQuery.data, offsets]);

  return {
    data: adjustedData,
    isLoading: query.isLoading && !adjustedData,
    isFetching: query.isFetching,
    forceRefresh,
  };
}

export function useMonthlyScheduleQuery(options: {
  year: number;
  month: number;
  queryParams: ScheduleQueryParams;
  offsets: PrayerOffsets;
}) {
  const { year, month, queryParams, offsets } = options;
  const queryClient = useQueryClient();

  const effectiveMethod = resolveEffectiveCalculationMethod(queryParams);
  const methodKey =
    queryParams.calculationMethod === 'auto' ? `auto:${effectiveMethod}` : String(effectiveMethod);

  const queryKey = useMemo(
    () =>
      [
        'schedule',
        'month',
        year,
        month,
        queryParams.latitude.toFixed(4),
        queryParams.longitude.toFixed(4),
        methodKey,
        effectiveMethod === 15 ? queryParams.shafaq : 'na',
        queryParams.asrSchool,
        queryParams.highLatitudeMethod,
        queryParams.hijriOffsetDays,
      ] as const,
    [year, month, queryParams, methodKey, effectiveMethod],
  );

  const cacheQuery = useQuery({
    queryKey: ['schedule', 'month-snapshot', ...queryKey] as const,
    networkMode: 'always',
    queryFn: () =>
      loadCachedMonthlyBundleSnapshot({
        year,
        month,
        queryParams,
        offsets,
      }),
    staleTime: Infinity,
    gcTime: 5 * 60 * 1000,
    retry: false,
  });

  const query = useQuery({
    queryKey,
    networkMode: 'always',
    queryFn: ({ signal }) =>
      loadMonthlyScheduleBundle({
        year,
        month,
        queryParams,
        offsets,
        signal,
      }),
    staleTime: 30 * 60 * 1000,
    gcTime: 2 * 60 * 60 * 1000,
    refetchOnReconnect: true,
    refetchInterval: (q) => {
      const k = q.state.data?.kind;
      if (q.state.status === 'pending' || k === 'live') return false;
      if (typeof navigator !== 'undefined' && !navigator.onLine) return false;
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return false;
      return 30_000;
    },
    retry: false,
  });

  useEffect(() => {
    const onVisibility = () => {
      if (
        document.visibilityState === 'visible' &&
        (typeof navigator === 'undefined' || navigator.onLine) &&
        query.data?.kind &&
        query.data.kind !== 'live'
      ) {
        void queryClient.invalidateQueries({ queryKey: ['schedule', 'month'] });
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [queryClient, query.data?.kind]);

  const adjustedData = useMemo<MonthlyBundleResult | undefined>(() => {
    const raw = query.data ?? cacheQuery.data ?? undefined;
    if (!raw) return undefined;

    const validDays: ValidatedPrayerDay[] = [];
    let firstError: string | undefined;

    for (const day of raw.days) {
      const built = validateAndBuildPrayerDay(day, offsets);
      if (built.ok) {
        validDays.push(built.day);
      } else if (!firstError) {
        firstError = built.error;
      }
    }

    if (raw.days.length > 0 && validDays.length === 0) {
      return {
        ...raw,
        kind: 'error',
        days: [],
        refreshErrorMessage: `${firstError ?? 'Invalid schedule offsets.'} Adjust or reset your local minute offsets in Settings.`,
      };
    }

    return {
      ...raw,
      days: validDays,
    };
  }, [query.data, cacheQuery.data, offsets]);

  return {
    data: adjustedData,
    isLoading: query.isLoading && !adjustedData,
    isFetching: query.isFetching,
    refetch: query.refetch,
  };
}
