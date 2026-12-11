import { describe, expect, it, vi } from 'vitest';
import { ApiError, httpGetJson } from '../api/httpClient';
import { fetchDailyPrayerSchedule } from '../api/aladhanClient';
import { loadTodayScheduleBundle } from './scheduleService';
import { reverseGeocodeSafely, searchLocations } from '../geocoding/geocodingService';
import { DEFAULT_PRAYER_OFFSETS } from '../domain/methods';
import type { SavedLocation, ScheduleQueryParams } from '../domain/types';

const defaultLocation: SavedLocation = {
  id: 'default-barak-valley',
  name: 'Barak Valley',
  region: 'Assam',
  country: 'India',
  displayName: 'Barak Valley, Assam, India',
  latitude: 24.8167,
  longitude: 92.8,
  timezone: 'Asia/Kolkata',
  source: 'default',
};

const defaultQueryParams: ScheduleQueryParams = {
  latitude: 24.8167,
  longitude: 92.8,
  calculationMethod: 'auto',
  shafaq: 'general',
  asrSchool: 0,
  highLatitudeMethod: 'auto',
  hijriOffsetDays: 0,
};

function makeAladhanPayload(
  dateKey: string,
  opts: { timezone?: string; offset?: string; methodId?: number; methodName?: string } = {},
) {
  const tz = opts.timezone ?? 'Asia/Kolkata';
  const off = opts.offset ?? '+05:30';
  const y = dateKey.slice(0, 4);
  const m = dateKey.slice(5, 7);
  const d = dateKey.slice(8, 10);
  return {
    code: 200,
    status: 'OK',
    data: {
      timings: {
        Fajr: `${dateKey}T04:22:00${off}`,
        Sunrise: `${dateKey}T05:52:00${off}`,
        Dhuhr: `${dateKey}T11:11:00${off}`,
        Asr: `${dateKey}T14:11:00${off}`,
        Sunset: `${dateKey}T16:30:00${off}`,
        Maghrib: `${dateKey}T16:30:00${off}`,
        Isha: `${dateKey}T17:52:00${off}`,
        Imsak: `${dateKey}T04:12:00${off}`,
        Midnight: `${dateKey}T23:11:00${off}`,
        Firstthird: `${dateKey}T20:58:00${off}`,
        Lastthird: `${dateKey}T01:25:00${off}`,
      },
      date: {
        readable: `${d} Dec ${y}`,
        timestamp: '1796866200',
        gregorian: {
          date: `${d}-${m}-${y}`,
          format: 'DD-MM-YYYY',
          day: d,
          weekday: { en: 'Thursday' },
          month: { number: Number(m), en: 'December' },
          year: y,
        },
        hijri: {
          date: '01-07-1448',
          format: 'DD-MM-YYYY',
          day: '1',
          weekday: { en: 'Al Khamees', ar: 'الخميس' },
          month: { number: 7, en: 'Rajab', ar: 'رَجَب' },
          year: '1448',
          designation: { abbreviated: 'AH', expanded: 'Anno Hegirae' },
          holidays: [],
          method: 'HJCoSA',
        },
      },
      meta: {
        latitude: 24.8167,
        longitude: 92.8,
        timezone: tz,
        method: {
          id: opts.methodId ?? 17,
          name: opts.methodName ?? 'Jabatan Kemajuan Islam Malaysia (JAKIM)',
          params: { Fajr: 20, Isha: 18 },
        },
        latitudeAdjustmentMethod: 'ANGLE_BASED',
        midnightMode: 'STANDARD',
        school: 'STANDARD',
      },
    },
  };
}

function jsonResponse(body: unknown, status = 200, contentType = 'application/json') {
  return new Response(typeof body === 'string' ? body : JSON.stringify(body), {
    status,
    headers: { 'Content-Type': contentType },
  });
}

function toUrlString(input: RequestInfo | URL): string {
  if (typeof input === 'string') return input;
  if (input instanceof URL) return input.toString();
  return input.url;
}

describe('API client, error categorization, retries, cache fallback & race safety', () => {
  it('builds URLs with URLSearchParams (omitting method in auto) and validates responses', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockImplementation(() => Promise.resolve(jsonResponse(makeAladhanPayload('2026-12-10'))));

    const res = await fetchDailyPrayerSchedule('2026-12-10', defaultQueryParams);
    expect(res.dateKey).toBe('2026-12-10');
    expect(res.meta.timezone).toBe('Asia/Kolkata');

    const firstCallArg = fetchSpy.mock.calls[0]?.[0];
    const requestedUrl = firstCallArg ? toUrlString(firstCallArg) : '';
    expect(requestedUrl).toContain('/timings/10-12-2026');
    expect(requestedUrl).toContain('iso8601=true');
    expect(requestedUrl).not.toContain('method=');
  });

  it('categorizes non-200 HTTP, provider errors, invalid JSON, wrong content-type, and missing fields', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');

    fetchSpy.mockImplementation(() =>
      Promise.resolve(
        jsonResponse({ code: 400, status: 'BAD_REQUEST', data: 'Invalid coords' }, 400),
      ),
    );
    await expect(
      fetchDailyPrayerSchedule('2026-12-10', defaultQueryParams),
    ).rejects.toMatchObject({ category: 'http', status: 400 });

    fetchSpy.mockImplementation(() =>
      Promise.resolve(
        jsonResponse({ code: 400, status: 'BAD_REQUEST', data: 'Bad input' }, 200),
      ),
    );
    await expect(
      fetchDailyPrayerSchedule('2026-12-10', defaultQueryParams),
    ).rejects.toMatchObject({ category: 'provider' });

    fetchSpy.mockImplementation(() =>
      Promise.resolve(jsonResponse('<html>down</html>', 200, 'text/html')),
    );
    await expect(
      fetchDailyPrayerSchedule('2026-12-10', defaultQueryParams),
    ).rejects.toMatchObject({ category: 'content_type' });

    fetchSpy.mockImplementation(() =>
      Promise.resolve(jsonResponse('{not-json', 200, 'application/json')),
    );
    await expect(
      fetchDailyPrayerSchedule('2026-12-10', defaultQueryParams),
    ).rejects.toMatchObject({ category: 'invalid_json' });

    const incomplete = makeAladhanPayload('2026-12-10');
    delete (incomplete.data.timings as Record<string, unknown>).Isha;
    fetchSpy.mockImplementation(() => Promise.resolve(jsonResponse(incomplete, 200)));
    await expect(
      fetchDailyPrayerSchedule('2026-12-10', defaultQueryParams),
    ).rejects.toMatchObject({ category: 'schema' });
  });

  it('retries transient 500 errors and aborts cleanly on timeout or caller cancellation', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(jsonResponse({ error: 'busy' }, 503))
      .mockResolvedValueOnce(jsonResponse(makeAladhanPayload('2026-12-10'), 200));

    const result = await fetchDailyPrayerSchedule('2026-12-10', defaultQueryParams);
    expect(result.dateKey).toBe('2026-12-10');
    expect(fetchSpy).toHaveBeenCalledTimes(2);

    // Timeout
    vi.spyOn(globalThis, 'fetch').mockImplementation(
      (_input, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            reject(new DOMException('Aborted', 'AbortError'));
          });
        }),
    );

    await expect(
      httpGetJson({
        url: new URL('https://api.aladhan.com/v1/timings/10-12-2026'),
        timeoutMs: 25,
        maxRetries: 0,
        dedupe: false,
      }),
    ).rejects.toMatchObject({ category: 'timeout' });

    // Caller abort
    const ac = new AbortController();
    const pending = httpGetJson({
      url: new URL('https://api.aladhan.com/v1/timings/10-12-2026'),
      timeoutMs: 5000,
      maxRetries: 0,
      signal: ac.signal,
      dedupe: false,
    });
    ac.abort();
    await expect(pending).rejects.toMatchObject({ category: 'aborted' });
  });

  it('automatically corrects requested date when location timezone is on another calendar day', async () => {
    // Instant is 2026-12-10T19:00:00Z => 2026-12-11T04:00:00+09:00 in Asia/Tokyo!
    const nowMs = Date.parse('2026-12-10T19:00:00Z');
    const tokyoWithoutTz: SavedLocation = {
      id: 'tokyo',
      name: 'Tokyo',
      displayName: 'Tokyo, Japan',
      latitude: 35.6762,
      longitude: 139.6503,
      source: 'search',
    };

    const requestedPaths: string[] = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
      const url = new URL(toUrlString(input));
      requestedPaths.push(url.pathname);
      if (url.pathname.includes('10-12-2026')) {
        return Promise.resolve(
          jsonResponse(makeAladhanPayload('2026-12-10', { timezone: 'Asia/Tokyo', offset: '+09:00' })),
        );
      }
      if (url.pathname.includes('11-12-2026')) {
        return Promise.resolve(
          jsonResponse(makeAladhanPayload('2026-12-11', { timezone: 'Asia/Tokyo', offset: '+09:00' })),
        );
      }
      return Promise.resolve(
        jsonResponse(makeAladhanPayload('2026-12-12', { timezone: 'Asia/Tokyo', offset: '+09:00' })),
      );
    });

    const bundle = await loadTodayScheduleBundle({
      location: tokyoWithoutTz,
      queryParams: { ...defaultQueryParams, latitude: 35.6762, longitude: 139.6503 },
      offsets: DEFAULT_PRAYER_OFFSETS,
      nowMs,
    });

    expect(bundle.timezone).toBe('Asia/Tokyo');
    expect(bundle.todayDateKey).toBe('2026-12-11');
    expect(bundle.today?.dateKey).toBe('2026-12-11');
    expect(bundle.tomorrow?.dateKey).toBe('2026-12-12');
    expect(requestedPaths.some((p) => p.includes('11-12-2026'))).toBe(true);
  });

  it('preserves matching cached schedule on refresh failure and handles offline with/without cache', async () => {
    const nowMs = Date.parse('2026-12-10T10:00:00+05:30');

    // Populate live cache for 2026-12-10 and 2026-12-11
    vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
      const url = toUrlString(input);
      if (url.includes('10-12-2026')) {
        return Promise.resolve(jsonResponse(makeAladhanPayload('2026-12-10')));
      }
      return Promise.resolve(jsonResponse(makeAladhanPayload('2026-12-11')));
    });

    const live = await loadTodayScheduleBundle({
      location: defaultLocation,
      queryParams: defaultQueryParams,
      offsets: DEFAULT_PRAYER_OFFSETS,
      nowMs,
    });
    expect(live.kind).toBe('live');
    expect(live.today?.dateKey).toBe('2026-12-10');

    // Now network fails while online -> preserves last good cached schedule
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('Failed to fetch'));
    const failedRefresh = await loadTodayScheduleBundle({
      location: defaultLocation,
      queryParams: defaultQueryParams,
      offsets: DEFAULT_PRAYER_OFFSETS,
      nowMs,
      forceRefresh: true,
    });
    expect(failedRefresh.kind).toBe('cached');
    expect(failedRefresh.today?.dateKey).toBe('2026-12-10');
    expect(failedRefresh.refreshErrorMessage).toBeTruthy();

    // Next day (2026-12-12) offline with no exact match -> returns older-fallback clearly marked as older date!
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    const nextFutureDayMs = Date.parse('2026-12-15T10:00:00+05:30');
    const olderFallback = await loadTodayScheduleBundle({
      location: defaultLocation,
      queryParams: defaultQueryParams,
      offsets: DEFAULT_PRAYER_OFFSETS,
      nowMs: nextFutureDayMs,
    });
    expect(olderFallback.kind).toBe('older-fallback');
    expect(olderFallback.today).toBeNull();
    expect(olderFallback.olderFallbackDay?.dateKey).toBe('2026-12-11');

    // Different method with zero cache -> honest error/offline-empty state
    const uncachedMethod = await loadTodayScheduleBundle({
      location: defaultLocation,
      queryParams: { ...defaultQueryParams, calculationMethod: 2 },
      offsets: DEFAULT_PRAYER_OFFSETS,
      nowMs: nextFutureDayMs,
    });
    expect(uncachedMethod.kind).toBe('error');
    expect(uncachedMethod.today).toBeNull();
    expect(uncachedMethod.olderFallbackDay).toBeNull();
  });

  it('recovers older saved timings from monthly cache when primary and all mirrors return 503', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
    const { buildMonthlyCacheKey } = await import('../storage/cacheKeys');
    const { putCachedMonthlySchedule } = await import('../storage/prayerDatabase');
    const isnaParams = { ...defaultQueryParams, calculationMethod: 2 as const };
    const { mapAladhanDayToRawPrayerDay } = await import('../api/aladhanSchemas');
    const decDays = Array.from({ length: 31 }, (_, idx) => {
      const dd = String(idx + 1).padStart(2, '0');
      return mapAladhanDayToRawPrayerDay(
        makeAladhanPayload(`2026-12-${dd}`, { methodId: 2 }).data,
      );
    });
    await putCachedMonthlySchedule(buildMonthlyCacheKey(2026, 12, isnaParams), decDays);

    vi.spyOn(globalThis, 'fetch').mockResolvedValue(jsonResponse({ error: 'down' }, 503));
    const monthlyOlderFallback = await loadTodayScheduleBundle({
      location: defaultLocation,
      queryParams: isnaParams,
      offsets: DEFAULT_PRAYER_OFFSETS,
      nowMs: Date.parse('2027-01-02T10:00:00+05:30'),
    });
    expect(monthlyOlderFallback.kind).toBe('older-fallback');
    expect(monthlyOlderFallback.olderFallbackDay?.dateKey).toBe('2026-12-31');
  });

  it('prevents an older slow request from overwriting a newer aborted request', async () => {
    const controller1 = new AbortController();
    const controller2 = new AbortController();

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = toUrlString(input);
      if (url.includes('method=1')) {
        return new Promise((resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            reject(new DOMException('Aborted', 'AbortError'));
          });
          setTimeout(() => {
            resolve(jsonResponse(makeAladhanPayload('2026-12-10', { methodId: 1, methodName: 'Karachi' })));
          }, 80);
        });
      }
      return jsonResponse(makeAladhanPayload('2026-12-10', { methodId: 3, methodName: 'MWL' }));
    });

    const slowReq = fetchDailyPrayerSchedule(
      '2026-12-10',
      { ...defaultQueryParams, calculationMethod: 1 },
      controller1.signal,
    );
    controller1.abort(); // superseded by newer settings change
    const fastReq = fetchDailyPrayerSchedule(
      '2026-12-10',
      { ...defaultQueryParams, calculationMethod: 3 },
      controller2.signal,
    );

    await expect(slowReq).rejects.toBeInstanceOf(ApiError);
    const newerResult = await fastReq;
    expect(newerResult.meta.methodId).toBe(3);
  });

  it('fails over to official AlAdhan mirror when primary returns 503', async () => {
    const calledOrigins: string[] = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
      const url = new URL(toUrlString(input));
      calledOrigins.push(url.origin);
      if (url.origin === 'https://api.aladhan.com') {
        return Promise.resolve(jsonResponse({ message: 'unavailable' }, 503));
      }
      return Promise.resolve(jsonResponse(makeAladhanPayload('2026-12-10'), 200));
    });

    const result = await fetchDailyPrayerSchedule('2026-12-10', defaultQueryParams);
    expect(result.dateKey).toBe('2026-12-10');
    expect(calledOrigins).toContain('https://api.aladhan.com');
    expect(calledOrigins).toContain('https://aladhan.api.islamic.network');
  });

  it('caches geocoding search results and falls back safely on reverse-geocode failure', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      jsonResponse({
        results: [
          {
            id: 123,
            name: 'London',
            latitude: 51.5074,
            longitude: -0.1278,
            admin1: 'England',
            admin2: null,
            country: 'United Kingdom',
            feature_code: 'PPLC',
            timezone: 'Europe/London',
            population: 8900000,
          },
          {
            id: 124,
            name: 'London',
            latitude: 51.51,
            longitude: -0.13,
            admin1: 'England',
            country: 'United Kingdom',
            feature_code: 'PPL',
          },
          {
            id: 125,
            name: 'Singapore',
            latitude: 1.3521,
            longitude: 103.8198,
            admin1: null,
            country: 'Singapore',
            timezone: 'Asia/Singapore',
            population: null,
          },
        ],
      }),
    );

    const first = await searchLocations('Lond');
    expect(first.places).toHaveLength(2);
    expect(first.places[0]?.name).toBe('London');
    expect(first.places[0]?.displayName).toBe('London, England, United Kingdom');
    expect(first.places[0]?.timezone).toBe('Europe/London');
    expect(first.places[1]?.displayName).toBe('Singapore');
    expect(first.fromCache).toBe(false);

    // Second identical search served from IndexedDB cache without hitting Open-Meteo again
    const second = await searchLocations('  lond  ');
    expect(second.fromCache).toBe(true);
    expect(fetchSpy).toHaveBeenCalledTimes(1);

    // Reverse geocode failure retains coordinates safely with "Current location"
    vi.spyOn(globalThis, 'fetch').mockRejectedValueOnce(new Error('Network down'));
    const reversed = await reverseGeocodeSafely(24.8167, 92.8);
    expect(reversed.reverseFailed).toBe(true);
    expect(reversed.name).toBe('Current location');
    expect(reversed.displayName).toContain('24.8167');
  });
});
