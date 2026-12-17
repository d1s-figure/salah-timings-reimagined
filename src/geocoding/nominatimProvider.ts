import { z } from 'zod';
import { APP_CONFIG } from '../config/appConfig';
import { httpGetJson } from '../api/httpClient';
import type { GeocodingPlace } from '../domain/types';
import type { GeocodingProvider } from './types';

const NominatimAddressSchema = z
  .object({
    city: z.string().optional(),
    town: z.string().optional(),
    village: z.string().optional(),
    municipality: z.string().optional(),
    suburb: z.string().optional(),
    county: z.string().optional(),
    state_district: z.string().optional(),
    state: z.string().optional(),
    region: z.string().optional(),
    country: z.string().optional(),
    country_code: z.string().optional(),
  })
  .loose();

const NominatimItemSchema = z.object({
  place_id: z.union([z.number(), z.string()]),
  lat: z.string(),
  lon: z.string(),
  name: z.string().optional(),
  display_name: z.string().min(1),
  category: z.string().optional(),
  type: z.string().optional(),
  address: NominatimAddressSchema.optional(),
});

const NominatimSearchArraySchema = z.array(NominatimItemSchema);

function extractPlaceParts(item: z.infer<typeof NominatimItemSchema>): {
  name: string;
  region?: string;
  country?: string;
  displayName: string;
} {
  const addr = item.address;
  const primaryCity =
    addr?.city ??
    addr?.town ??
    addr?.village ??
    addr?.municipality ??
    item.name?.trim() ??
    item.display_name.split(',')[0]?.trim() ??
    'Selected location';

  const region = addr?.state ?? addr?.region ?? addr?.state_district ?? addr?.county;
  const country = addr?.country;

  const parts = [primaryCity];
  if (region && region.toLowerCase() !== primaryCity.toLowerCase()) {
    parts.push(region);
  }
  if (
    country &&
    country.toLowerCase() !== primaryCity.toLowerCase() &&
    country.toLowerCase() !== (region ?? '').toLowerCase()
  ) {
    parts.push(country);
  }

  return {
    name: primaryCity,
    region,
    country,
    displayName: parts.join(', '),
  };
}

function mapNominatimItem(item: z.infer<typeof NominatimItemSchema>): GeocodingPlace | null {
  const latitude = Number(item.lat);
  const longitude = Number(item.lon);
  if (
    !Number.isFinite(latitude) ||
    !Number.isFinite(longitude) ||
    latitude < -90 ||
    latitude > 90 ||
    longitude < -180 ||
    longitude > 180
  ) {
    return null;
  }

  const parts = extractPlaceParts(item);
  const countryCode = item.address?.country_code?.trim().toUpperCase() || undefined;
  return {
    id: `nom-${String(item.place_id)}`,
    name: parts.name,
    region: parts.region,
    country: parts.country,
    countryCode,
    displayName: parts.displayName,
    latitude,
    longitude,
    category: item.type ?? item.category,
    provider: 'nominatim',
  };
}

let lastNominatimRequestMs = 0;
let rateLimitChain: Promise<void> = Promise.resolve();

export function resetNominatimRateLimiterForTests(): void {
  lastNominatimRequestMs = 0;
  rateLimitChain = Promise.resolve();
}

function enqueueRateLimit(minIntervalMs: number, signal?: AbortSignal): Promise<void> {
  const waitTask = rateLimitChain.then(async () => {
    if (signal?.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }
    const elapsed = Date.now() - lastNominatimRequestMs;
    const waitMs = Math.max(0, minIntervalMs - elapsed);
    if (waitMs > 0) {
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => {
          signal?.removeEventListener('abort', onAbort);
          resolve();
        }, waitMs);
        const onAbort = () => {
          clearTimeout(timer);
          reject(new DOMException('Aborted', 'AbortError'));
        };
        signal?.addEventListener('abort', onAbort, { once: true });
      });
    }
    lastNominatimRequestMs = Date.now();
  });

  rateLimitChain = waitTask.catch(() => {
    // Keep queue alive if one caller aborts
  });
  return waitTask;
}

export class NominatimGeocodingProvider implements GeocodingProvider {
  readonly id = 'nominatim' as const;
  readonly supportsAutocomplete = false;
  readonly attributionLabel = 'Search powered by OpenStreetMap Nominatim';
  readonly attributionUrl = APP_CONFIG.links.osmCopyright;

  async search(query: string, signal?: AbortSignal): Promise<GeocodingPlace[]> {
    const trimmed = query.trim();
    if (!trimmed) {
      return [];
    }

    await enqueueRateLimit(APP_CONFIG.api.nominatimMinIntervalMs, signal);

    const url = new URL(`${APP_CONFIG.api.nominatimBaseUrl}/search`);
    const params = new URLSearchParams({
      q: trimmed,
      format: 'jsonv2',
      addressdetails: '1',
      limit: '6',
      'accept-language': 'en',
    });
    if (APP_CONFIG.api.nominatimEmail) {
      params.set('email', APP_CONFIG.api.nominatimEmail);
    }
    url.search = params.toString();

    const raw = await httpGetJson({
      url,
      timeoutMs: APP_CONFIG.api.timeoutMs,
      maxRetries: 1,
      signal,
    });

    const parsed = NominatimSearchArraySchema.safeParse(raw);
    if (!parsed.success) {
      return [];
    }

    const mapped: GeocodingPlace[] = [];
    const sorted = [...parsed.data].sort((a, b) => {
      const rankCategory = (item: z.infer<typeof NominatimItemSchema>) =>
        item.category === 'boundary' || item.category === 'place' ? 0 : 1;
      return rankCategory(a) - rankCategory(b);
    });
    for (const item of sorted) {
      const place = mapNominatimItem(item);
      if (
        place &&
        !mapped.some(
          (existing) =>
            existing.displayName.toLowerCase() === place.displayName.toLowerCase() &&
            Math.abs(existing.latitude - place.latitude) < 0.05 &&
            Math.abs(existing.longitude - place.longitude) < 0.05,
        )
      ) {
        mapped.push(place);
      }
    }
    return mapped;
  }

  async reverse(
    latitude: number,
    longitude: number,
    signal?: AbortSignal,
  ): Promise<GeocodingPlace | null> {
    await enqueueRateLimit(APP_CONFIG.api.nominatimMinIntervalMs, signal);

    const url = new URL(`${APP_CONFIG.api.nominatimBaseUrl}/reverse`);
    const params = new URLSearchParams({
      lat: latitude.toFixed(5),
      lon: longitude.toFixed(5),
      format: 'jsonv2',
      addressdetails: '1',
      zoom: '10',
      'accept-language': 'en',
    });
    if (APP_CONFIG.api.nominatimEmail) {
      params.set('email', APP_CONFIG.api.nominatimEmail);
    }
    url.search = params.toString();

    const raw = await httpGetJson({
      url,
      timeoutMs: APP_CONFIG.api.timeoutMs,
      maxRetries: 0,
      signal,
    });

    const parsed = NominatimItemSchema.safeParse(raw);
    if (!parsed.success) {
      return null;
    }

    return mapNominatimItem(parsed.data);
  }
}
