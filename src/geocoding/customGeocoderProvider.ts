import { z } from 'zod';
import { APP_CONFIG } from '../config/appConfig';
import { httpGetJson } from '../api/httpClient';
import type { GeocodingPlace } from '../domain/types';
import type { GeocodingProvider } from './types';

const CustomResultItemSchema = z.object({
  id: z.union([z.string(), z.number()]).optional(),
  name: z.string().min(1),
  region: z.string().optional(),
  country: z.string().optional(),
  countryCode: z.string().optional(),
  country_code: z.string().optional(),
  displayName: z.string().optional(),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
});

const CustomResponseSchema = z.union([
  z.array(CustomResultItemSchema),
  z.object({ results: z.array(CustomResultItemSchema) }),
]);

/**
 * Optional hosted geocoder adapter configured via VITE_CUSTOM_GEOCODER_URL.
 * Allows plugging in a self-hosted Nominatim/Photon/custom proxy without storing secret keys in frontend code.
 */
export class CustomHostedGeocodingProvider implements GeocodingProvider {
  readonly id = 'custom' as const;
  readonly supportsAutocomplete = true;
  readonly attributionLabel = 'Configured geocoding service';

  private readonly baseUrl: string;

  constructor(baseUrl: string) {
    this.baseUrl = baseUrl;
  }

  async search(query: string, signal?: AbortSignal): Promise<GeocodingPlace[]> {
    const trimmed = query.trim();
    if (!trimmed) {
      return [];
    }
    const url = new URL(`${this.baseUrl}/search`);
    url.search = new URLSearchParams({ q: trimmed, limit: '6' }).toString();

    const raw = await httpGetJson({
      url,
      timeoutMs: APP_CONFIG.api.timeoutMs,
      maxRetries: 1,
      signal,
    });

    const parsed = CustomResponseSchema.safeParse(raw);
    if (!parsed.success) {
      return [];
    }

    const items = Array.isArray(parsed.data) ? parsed.data : parsed.data.results;
    return items.map((item, idx) => ({
      id: `custom-${String(item.id ?? idx)}`,
      name: item.name,
      region: item.region,
      country: item.country,
      countryCode: (item.countryCode ?? item.country_code)?.trim().toUpperCase() || undefined,
      displayName:
        item.displayName ??
        [item.name, item.region, item.country].filter(Boolean).join(', '),
      latitude: item.latitude,
      longitude: item.longitude,
      provider: 'custom' as const,
    }));
  }

  async reverse(
    latitude: number,
    longitude: number,
    signal?: AbortSignal,
  ): Promise<GeocodingPlace | null> {
    const url = new URL(`${this.baseUrl}/reverse`);
    url.search = new URLSearchParams({
      lat: latitude.toFixed(5),
      lon: longitude.toFixed(5),
    }).toString();

    const raw = await httpGetJson({
      url,
      timeoutMs: APP_CONFIG.api.timeoutMs,
      maxRetries: 0,
      signal,
    });

    const parsed = CustomResponseSchema.safeParse(raw);
    if (!parsed.success) {
      return null;
    }
    const items = Array.isArray(parsed.data) ? parsed.data : parsed.data.results;
    const first = items[0];
    if (!first) {
      return null;
    }
    return {
      id: `custom-rev-${latitude.toFixed(4)}-${longitude.toFixed(4)}`,
      name: first.name,
      region: first.region,
      country: first.country,
      countryCode: (first.countryCode ?? first.country_code)?.trim().toUpperCase() || undefined,
      displayName:
        first.displayName ??
        [first.name, first.region, first.country].filter(Boolean).join(', '),
      latitude: first.latitude,
      longitude: first.longitude,
      provider: 'custom',
    };
  }
}
