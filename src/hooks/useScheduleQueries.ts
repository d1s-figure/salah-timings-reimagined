import { useEffect, useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  loadMonthlyScheduleBundle,
  loadTodayScheduleBundle,
} from '../services/scheduleService';
import type {
  PrayerOffsets,
  SavedLocation,
  ScheduleQueryParams,
} from '../domain/types';

export function useTodayScheduleQuery(options: {
  location: SavedLocation;
  queryParams: ScheduleQueryParams;
  offsets: PrayerOffsets;
  locationDateKey: string;
  onResolvedTimezone: (locationId: string, lat: number, lon: number, tz: string) => void;
}) {
  const { location, queryParams, offsets, locationDateKey, onResolvedTimezone } = options;
  const queryClient = useQueryClient();

  const queryKey = useMemo(
    () =>
      [
        'schedule',
        'today',
        location.id,
        queryParams.latitude.toFixed(4),
        queryParams.longitude.toFixed(4),
        queryParams.calculationMethod,
        queryParams.calculationMethod === 15 ? queryParams.shafaq : 'na',
        queryParams.asrSchool,
        queryParams.highLatitudeMethod,
        queryParams.hijriOffsetDays,
        locationDateKey,
      ] as const,
    [location.id, queryParams, locationDateKey],
  );

  const query = useQuery({
    queryKey,
    queryFn: ({ signal }) =>
      loadTodayScheduleBundle({
        location,
        queryParams,
        offsets,
        nowMs: Date.now(),
        signal,
      }),
    staleTime: 10 * 60 * 1000,
    gcTime: 60 * 60 * 1000,
    refetchOnWindowFocus: true,
    refetchOnReconnect: true,
    retry: false,
  });

  // Persist resolved IANA timezone back onto location safely (guarded by id + coords match)
  useEffect(() => {
    const tz = query.data?.timezone;
    if (tz && tz !== location.timezone) {
      onResolvedTimezone(
        location.id,
        queryParams.latitude,
        queryParams.longitude,
        tz,
      );
    }
  }, [
    query.data?.timezone,
    location.id,
    location.timezone,
    queryParams.latitude,
    queryParams.longitude,
    onResolvedTimezone,
  ]);

  // Refetch explicitly when navigator comes back online
  useEffect(() => {
    const onOnline = () => {
      void queryClient.invalidateQueries({ queryKey: ['schedule'] });
    };
    window.addEventListener('online', onOnline);
    return () => {
      window.removeEventListener('online', onOnline);
    };
  }, [queryClient]);

  const forceRefresh = async () => {
    const fresh = await loadTodayScheduleBundle({
      location,
      queryParams,
      offsets,
      nowMs: Date.now(),
      forceRefresh: true,
    });
    queryClient.setQueryData(queryKey, fresh);
  };

  return { ...query, forceRefresh };
}

export function useMonthlyScheduleQuery(options: {
  year: number;
  month: number;
  queryParams: ScheduleQueryParams;
  offsets: PrayerOffsets;
}) {
  const { year, month, queryParams, offsets } = options;

  const queryKey = useMemo(
    () =>
      [
        'schedule',
        'month',
        year,
        month,
        queryParams.latitude.toFixed(4),
        queryParams.longitude.toFixed(4),
        queryParams.calculationMethod,
        queryParams.calculationMethod === 15 ? queryParams.shafaq : 'na',
        queryParams.asrSchool,
        queryParams.highLatitudeMethod,
        queryParams.hijriOffsetDays,
      ] as const,
    [year, month, queryParams],
  );

  return useQuery({
    queryKey,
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
    retry: false,
  });
}
