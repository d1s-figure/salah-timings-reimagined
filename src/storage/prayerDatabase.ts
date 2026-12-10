import { z } from 'zod';
import type { GeocodingPlace, RawPrayerDay } from '../domain/types';

const DB_NAME = 'salah-timings-db';
const DB_VERSION = 1;

const STORE_DAILY = 'dailySchedules';
const STORE_MONTHLY = 'monthlySchedules';
const STORE_GEOCODE = 'geocodeCache';

const MAX_DAILY_ENTRIES = 120;
const MAX_MONTHLY_ENTRIES = 24;
const MAX_GEOCODE_ENTRIES = 80;

export const RawPrayerDaySchema: z.ZodType<RawPrayerDay> = z.object({
  dateKey: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  readableDate: z.string().min(1),
  timingsIso: z.object({
    Fajr: z.string().min(1),
    Sunrise: z.string().min(1),
    Dhuhr: z.string().min(1),
    Asr: z.string().min(1),
    Maghrib: z.string().min(1),
    Isha: z.string().min(1),
  }),
  optionalTimingsIso: z
    .object({
      Sunset: z.string().optional(),
      Imsak: z.string().optional(),
      Midnight: z.string().optional(),
      Firstthird: z.string().optional(),
      Lastthird: z.string().optional(),
    })
    .optional(),
  gregorian: z.object({
    date: z.string(),
    day: z.string(),
    monthNumber: z.number().int(),
    monthEn: z.string(),
    weekdayEn: z.string(),
    year: z.string(),
  }),
  hijri: z.object({
    date: z.string(),
    day: z.string(),
    monthNumber: z.number().int(),
    monthEn: z.string(),
    monthAr: z.string(),
    year: z.string(),
    designationAbbreviated: z.string(),
    holidays: z.array(z.string()),
    method: z.string(),
  }),
  meta: z.object({
    latitude: z.number().finite(),
    longitude: z.number().finite(),
    timezone: z.string().min(1),
    methodId: z.number().int(),
    methodName: z.string().min(1),
    methodParams: z
      .object({
        Fajr: z.union([z.number(), z.string()]).optional(),
        Isha: z.union([z.number(), z.string()]).optional(),
        Maghrib: z.union([z.number(), z.string()]).optional(),
      })
      .optional(),
    school: z.string(),
    latitudeAdjustmentMethod: z.string(),
    midnightMode: z.string(),
  }),
});

const DailyCacheRecordSchema = z.object({
  key: z.string().min(1),
  fetchedAtMs: z.number().finite(),
  data: RawPrayerDaySchema,
});

const MonthlyCacheRecordSchema = z.object({
  key: z.string().min(1),
  fetchedAtMs: z.number().finite(),
  data: z.array(RawPrayerDaySchema).min(28).max(31),
});

const GeocodingPlaceSchema: z.ZodType<GeocodingPlace> = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  region: z.string().optional(),
  country: z.string().optional(),
  displayName: z.string().min(1),
  latitude: z.number().finite().min(-90).max(90),
  longitude: z.number().finite().min(-180).max(180),
  category: z.string().optional(),
  provider: z.enum(['nominatim', 'custom']),
});

const GeocodeCacheRecordSchema = z.object({
  key: z.string().min(1),
  fetchedAtMs: z.number().finite(),
  data: z.array(GeocodingPlaceSchema),
});

export interface CachedPayload<T> {
  key: string;
  fetchedAtMs: number;
  data: T;
}

class MemoryFallbackStore {
  daily = new Map<string, CachedPayload<RawPrayerDay>>();
  monthly = new Map<string, CachedPayload<RawPrayerDay[]>>();
  geocode = new Map<string, CachedPayload<GeocodingPlace[]>>();
}

const memoryFallback = new MemoryFallbackStore();

function hasIndexedDb(): boolean {
  try {
    return typeof indexedDB !== 'undefined' && indexedDB !== null;
  } catch {
    return false;
  }
}

let dbPromise: Promise<IDBDatabase | null> | null = null;

function openPrayerDb(): Promise<IDBDatabase | null> {
  if (!hasIndexedDb()) {
    return Promise.resolve(null);
  }
  if (dbPromise) {
    return dbPromise;
  }
  dbPromise = new Promise<IDBDatabase | null>((resolve) => {
    try {
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_DAILY)) {
          const store = db.createObjectStore(STORE_DAILY, { keyPath: 'key' });
          store.createIndex('fetchedAtMs', 'fetchedAtMs', { unique: false });
        }
        if (!db.objectStoreNames.contains(STORE_MONTHLY)) {
          const store = db.createObjectStore(STORE_MONTHLY, { keyPath: 'key' });
          store.createIndex('fetchedAtMs', 'fetchedAtMs', { unique: false });
        }
        if (!db.objectStoreNames.contains(STORE_GEOCODE)) {
          const store = db.createObjectStore(STORE_GEOCODE, { keyPath: 'key' });
          store.createIndex('fetchedAtMs', 'fetchedAtMs', { unique: false });
        }
      };
      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => {
          db.close();
          dbPromise = null;
        };
        resolve(db);
      };
      request.onerror = () => {
        dbPromise = null;
        resolve(null);
      };
      request.onblocked = () => {
        dbPromise = null;
        resolve(null);
      };
    } catch {
      dbPromise = null;
      resolve(null);
    }
  });
  return dbPromise;
}

export function resetDbConnectionForTests(): void {
  dbPromise = null;
  memoryFallback.daily.clear();
  memoryFallback.monthly.clear();
  memoryFallback.geocode.clear();
}

async function idbGet<T>(
  storeName: string,
  key: string,
  schema: z.ZodType<CachedPayload<T>>,
  fallbackMap: Map<string, CachedPayload<T>>,
): Promise<CachedPayload<T> | null> {
  const db = await openPrayerDb();
  if (!db) {
    return fallbackMap.get(key) ?? null;
  }

  try {
    const raw = await new Promise<unknown>((resolve, reject) => {
      const tx = db.transaction(storeName, 'readonly');
      const store = tx.objectStore(storeName);
      const req = store.get(key);
      req.onsuccess = () => {
        resolve(req.result);
      };
      req.onerror = () => {
        reject(req.error ?? new Error('IndexedDB get failed'));
      };
    });

    if (raw === undefined || raw === null) {
      return fallbackMap.get(key) ?? null;
    }

    const parsed = schema.safeParse(raw);
    if (!parsed.success) {
      // Corrupt entry isolated and purged without crashing
      await idbDelete(storeName, key);
      return null;
    }
    return parsed.data;
  } catch {
    return fallbackMap.get(key) ?? null;
  }
}

async function idbDelete(storeName: string, key: string): Promise<void> {
  const db = await openPrayerDb();
  if (!db) {
    return;
  }
  try {
    await new Promise<void>((resolve) => {
      const tx = db.transaction(storeName, 'readwrite');
      const req = tx.objectStore(storeName).delete(key);
      req.onsuccess = () => {
        resolve();
      };
      req.onerror = () => {
        resolve();
      };
    });
  } catch {
    // Ignore cleanup errors
  }
}

async function idbPut<T>(
  storeName: string,
  record: CachedPayload<T>,
  fallbackMap: Map<string, CachedPayload<T>>,
  maxEntries: number,
): Promise<{ persistedToIdb: boolean }> {
  fallbackMap.set(record.key, record);
  const db = await openPrayerDb();
  if (!db) {
    return { persistedToIdb: false };
  }

  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(storeName, 'readwrite');
      tx.objectStore(storeName).put(record);
      tx.oncomplete = () => {
        resolve();
      };
      tx.onerror = () => {
        reject(tx.error ?? new Error('IndexedDB write failed'));
      };
      tx.onabort = () => {
        reject(tx.error ?? new Error('IndexedDB write aborted'));
      };
    });
    await pruneOldRecords(db, storeName, maxEntries);
    return { persistedToIdb: true };
  } catch {
    return { persistedToIdb: false };
  }
}

async function pruneOldRecords(
  db: IDBDatabase,
  storeName: string,
  maxEntries: number,
): Promise<void> {
  try {
    const records = await new Promise<Array<{ key: string; fetchedAtMs: number }>>((resolve) => {
      const tx = db.transaction(storeName, 'readonly');
      const req = tx.objectStore(storeName).getAll();
      req.onsuccess = () => {
        const items = Array.isArray(req.result) ? req.result : [];
        resolve(
          items.map((item: unknown) => {
            const rec = item as { key?: unknown; fetchedAtMs?: unknown };
            return {
              key: typeof rec.key === 'string' ? rec.key : '',
              fetchedAtMs: typeof rec.fetchedAtMs === 'number' ? rec.fetchedAtMs : 0,
            };
          }),
        );
      };
      req.onerror = () => {
        resolve([]);
      };
    });

    if (records.length <= maxEntries) {
      return;
    }

    records.sort((a, b) => a.fetchedAtMs - b.fetchedAtMs);
    const excess = records.length - maxEntries;
    const keysToRemove = records.slice(0, excess).map((r) => r.key).filter(Boolean);
    if (keysToRemove.length === 0) {
      return;
    }

    await new Promise<void>((resolve) => {
      const tx = db.transaction(storeName, 'readwrite');
      const store = tx.objectStore(storeName);
      for (const key of keysToRemove) {
        store.delete(key);
      }
      tx.oncomplete = () => {
        resolve();
      };
      tx.onerror = () => {
        resolve();
      };
    });
  } catch {
    // Non-critical pruning error
  }
}

export async function getCachedDailySchedule(
  key: string,
): Promise<CachedPayload<RawPrayerDay> | null> {
  return idbGet(STORE_DAILY, key, DailyCacheRecordSchema, memoryFallback.daily);
}

export async function putCachedDailySchedule(
  key: string,
  data: RawPrayerDay,
  fetchedAtMs: number = Date.now(),
): Promise<{ persistedToIdb: boolean }> {
  return idbPut(
    STORE_DAILY,
    { key, fetchedAtMs, data },
    memoryFallback.daily,
    MAX_DAILY_ENTRIES,
  );
}

/**
 * Finds the most recently cached daily schedule for the exact coordinates & calculation settings
 * when today's exact key isn't available offline, so the UI can honestly label the older date.
 */
export async function findLatestMatchingDailyFallback(
  prefixWithoutDate: string,
  exactParamsSuffix: string,
): Promise<CachedPayload<RawPrayerDay> | null> {
  const matches = (key: string) =>
    key.startsWith(prefixWithoutDate) && key.endsWith(exactParamsSuffix);

  const db = await openPrayerDb();
  if (db) {
    try {
      const all = await new Promise<unknown[]>((resolve) => {
        const tx = db.transaction(STORE_DAILY, 'readonly');
        const req = tx.objectStore(STORE_DAILY).getAll();
        req.onsuccess = () => {
          resolve(Array.isArray(req.result) ? req.result : []);
        };
        req.onerror = () => {
          resolve([]);
        };
      });

      const validMatches: CachedPayload<RawPrayerDay>[] = [];
      for (const item of all) {
        const parsed = DailyCacheRecordSchema.safeParse(item);
        if (parsed.success && matches(parsed.data.key)) {
          validMatches.push(parsed.data);
        }
      }
      if (validMatches.length > 0) {
        validMatches.sort((a, b) => b.fetchedAtMs - a.fetchedAtMs);
        return validMatches[0] ?? null;
      }
    } catch {
      // Fall through to memory fallback
    }
  }

  const memMatches = Array.from(memoryFallback.daily.values()).filter((r) => matches(r.key));
  memMatches.sort((a, b) => b.fetchedAtMs - a.fetchedAtMs);
  return memMatches[0] ?? null;
}

export async function getCachedMonthlySchedule(
  key: string,
): Promise<CachedPayload<RawPrayerDay[]> | null> {
  return idbGet(STORE_MONTHLY, key, MonthlyCacheRecordSchema, memoryFallback.monthly);
}

export async function putCachedMonthlySchedule(
  key: string,
  data: RawPrayerDay[],
  fetchedAtMs: number = Date.now(),
): Promise<{ persistedToIdb: boolean }> {
  return idbPut(
    STORE_MONTHLY,
    { key, fetchedAtMs, data },
    memoryFallback.monthly,
    MAX_MONTHLY_ENTRIES,
  );
}

export async function getCachedGeocode(
  key: string,
): Promise<CachedPayload<GeocodingPlace[]> | null> {
  return idbGet(STORE_GEOCODE, key, GeocodeCacheRecordSchema, memoryFallback.geocode);
}

export async function putCachedGeocode(
  key: string,
  data: GeocodingPlace[],
  fetchedAtMs: number = Date.now(),
): Promise<{ persistedToIdb: boolean }> {
  return idbPut(
    STORE_GEOCODE,
    { key, fetchedAtMs, data },
    memoryFallback.geocode,
    MAX_GEOCODE_ENTRIES,
  );
}

export async function clearAllCachedSchedules(): Promise<void> {
  memoryFallback.daily.clear();
  memoryFallback.monthly.clear();
  memoryFallback.geocode.clear();

  const db = await openPrayerDb();
  if (!db) {
    return;
  }

  try {
    await new Promise<void>((resolve) => {
      const tx = db.transaction([STORE_DAILY, STORE_MONTHLY, STORE_GEOCODE], 'readwrite');
      tx.objectStore(STORE_DAILY).clear();
      tx.objectStore(STORE_MONTHLY).clear();
      tx.objectStore(STORE_GEOCODE).clear();
      tx.oncomplete = () => {
        resolve();
      };
      tx.onerror = () => {
        resolve();
      };
    });
  } catch {
    // Ignore errors during cache clear
  }
}
