import { z } from 'zod';
import { APP_CONFIG } from '../config/appConfig';
import { httpGetJson } from '../api/httpClient';
import type { GeocodingPlace } from '../domain/types';
import { NominatimGeocodingProvider } from './nominatimProvider';
import type { GeocodingProvider } from './types';

const OpenMeteoResultSchema = z.object({
  id: z.number(),
  name: z.string().min(1),
  latitude: z.number(),
  longitude: z.number(),
  country: z.string().nullish(),
  country_code: z.string().nullish(),
  admin1: z.string().nullish(),
  admin2: z.string().nullish(),
  feature_code: z.string().nullish(),
  population: z.number().nullish(),
  timezone: z.string().nullish(),
});

const OpenMeteoResponseSchema = z
  .object({
    results: z.array(OpenMeteoResultSchema).optional(),
  })
  .loose();

function foldAscii(input: string): string {
  return input
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .trim();
}

function buildDisplayName(item: z.infer<typeof OpenMeteoResultSchema>): {
  name: string;
  region?: string;
  country?: string;
  displayName: string;
} {
  const name = item.name.trim();
  const region = item.admin1?.trim() || item.admin2?.trim() || undefined;
  const country = item.country?.trim() || undefined;

  const parts = [name];
  if (region && region.toLowerCase() !== name.toLowerCase()) {
    parts.push(region);
  }
  if (
    country &&
    country.toLowerCase() !== name.toLowerCase() &&
    country.toLowerCase() !== (region ?? '').toLowerCase()
  ) {
    parts.push(country);
  }

  return {
    name,
    region,
    country,
    displayName: parts.join(', '),
  };
}

export class OpenMeteoGeocodingProvider implements GeocodingProvider {
  readonly id = 'openmeteo' as const;
  readonly supportsAutocomplete = true;
  readonly attributionLabel = 'Search via Open-Meteo Geocoding (GeoNames)';
  readonly attributionUrl = APP_CONFIG.links.openMeteo;

  private readonly reverseDelegate = new NominatimGeocodingProvider();

  async search(query: string, signal?: AbortSignal): Promise<GeocodingPlace[]> {
    const trimmed = query.trim();
    if (!trimmed) {
      return [];
    }

    const url = new URL(`${APP_CONFIG.api.openMeteoGeocodingUrl}/search`);
    url.search = new URLSearchParams({
      name: trimmed,
      count: '20',
      language: 'en',
      format: 'json',
    }).toString();

    const raw = await httpGetJson({
      url,
      timeoutMs: APP_CONFIG.api.timeoutMs,
      maxRetries: 1,
      signal,
    });

    const parsed = OpenMeteoResponseSchema.safeParse(raw);
    if (!parsed.success || !parsed.data.results) {
      return [];
    }

    const foldedQuery = foldAscii(trimmed);

    const ranked = [...parsed.data.results].sort((a, b) => {
      const aExact = foldAscii(a.name) === foldedQuery ? 0 : 1;
      const bExact = foldAscii(b.name) === foldedQuery ? 0 : 1;
      if (aExact !== bExact) return aExact - bExact;

      const aPrefix = foldAscii(a.name).startsWith(foldedQuery) ? 0 : 1;
      const bPrefix = foldAscii(b.name).startsWith(foldedQuery) ? 0 : 1;
      if (aPrefix !== bPrefix) return aPrefix - bPrefix;

      const aSettlement = (a.feature_code ?? '').startsWith('PPL') ? 0 : 1;
      const bSettlement = (b.feature_code ?? '').startsWith('PPL') ? 0 : 1;
      if (aSettlement !== bSettlement) return aSettlement - bSettlement;

      return (b.population ?? 0) - (a.population ?? 0);
    });

    const deduped: GeocodingPlace[] = [];
    for (const item of ranked) {
      if (
        !Number.isFinite(item.latitude) ||
        !Number.isFinite(item.longitude) ||
        item.latitude < -90 ||
        item.latitude > 90 ||
        item.longitude < -180 ||
        item.longitude > 180
      ) {
        continue;
      }

      const parts = buildDisplayName(item);
      const duplicate = deduped.some(
        (existing) =>
          existing.displayName.toLowerCase() === parts.displayName.toLowerCase() &&
          Math.abs(existing.latitude - item.latitude) < 0.05 &&
          Math.abs(existing.longitude - item.longitude) < 0.05,
      );
      if (duplicate) {
        continue;
      }

      deduped.push({
        id: `om-${item.id}`,
        name: parts.name,
        region: parts.region,
        country: parts.country,
        countryCode: item.country_code?.trim().toUpperCase() || undefined,
        displayName: parts.displayName,
        latitude: item.latitude,
        longitude: item.longitude,
        timezone: item.timezone?.trim() || undefined,
        category: item.feature_code ?? undefined,
        provider: 'openmeteo',
      });

      if (deduped.length >= 8) {
        break;
      }
    }

    return deduped;
  }

  async reverse(
    latitude: number,
    longitude: number,
    signal?: AbortSignal,
  ): Promise<GeocodingPlace | null> {
    return this.reverseDelegate.reverse(latitude, longitude, signal);
  }
}
