import { APP_CONFIG } from '../config/appConfig';
import type { GeocodingPlace } from '../domain/types';
import { buildGeocodeReverseKey, buildGeocodeSearchKey } from '../storage/cacheKeys';
import { getCachedGeocode, putCachedGeocode } from '../storage/prayerDatabase';
import { CustomHostedGeocodingProvider } from './customGeocoderProvider';
import { OpenMeteoGeocodingProvider } from './openMeteoProvider';
import type { GeocodingProvider } from './types';

const GEOCODE_CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export function getActiveGeocodingProvider(): GeocodingProvider {
  if (APP_CONFIG.api.customGeocoderUrl) {
    return new CustomHostedGeocodingProvider(APP_CONFIG.api.customGeocoderUrl);
  }
  return new OpenMeteoGeocodingProvider();
}

export async function searchLocations(
  query: string,
  signal?: AbortSignal,
): Promise<{ places: GeocodingPlace[]; fromCache: boolean; provider: GeocodingProvider }> {
  const provider = getActiveGeocodingProvider();
  const trimmed = query.trim();
  if (!trimmed) {
    return { places: [], fromCache: false, provider };
  }

  const cacheKey = buildGeocodeSearchKey(provider.id, trimmed);
  const cached = await getCachedGeocode(cacheKey);
  if (cached && Date.now() - cached.fetchedAtMs < GEOCODE_CACHE_TTL_MS) {
    return { places: cached.data, fromCache: true, provider };
  }

  const places = await provider.search(trimmed, signal);
  if (places.length > 0) {
    await putCachedGeocode(cacheKey, places);
  }
  return { places, fromCache: false, provider };
}

/**
 * Safely resolves human-readable place labels for GPS coordinates.
 * If reverse geocoding fails or is offline, returns a safe fallback while preserving exact coordinates.
 */
export async function reverseGeocodeSafely(
  latitude: number,
  longitude: number,
  signal?: AbortSignal,
): Promise<{
  name: string;
  region?: string;
  country?: string;
  countryCode?: string;
  displayName: string;
  reverseFailed: boolean;
}> {
  const provider = getActiveGeocodingProvider();
  const cacheKey = buildGeocodeReverseKey(provider.id, latitude, longitude);

  try {
    const cached = await getCachedGeocode(cacheKey);
    const cachedFirst = cached?.data[0];
    if (cached && cachedFirst && Date.now() - cached.fetchedAtMs < GEOCODE_CACHE_TTL_MS) {
      return {
        name: cachedFirst.name,
        region: cachedFirst.region,
        country: cachedFirst.country,
        countryCode: cachedFirst.countryCode,
        displayName: cachedFirst.displayName,
        reverseFailed: false,
      };
    }

    const place = await provider.reverse(latitude, longitude, signal);
    if (place) {
      await putCachedGeocode(cacheKey, [place]);
      return {
        name: place.name,
        region: place.region,
        country: place.country,
        countryCode: place.countryCode,
        displayName: place.displayName,
        reverseFailed: false,
      };
    }
  } catch {
    // Graceful fallback: never discard coordinates if reverse geocoding fails
  }

  return {
    name: 'Current location',
    displayName: `Current location (${latitude.toFixed(4)}°, ${longitude.toFixed(4)}°)`,
    reverseFailed: true,
  };
}
