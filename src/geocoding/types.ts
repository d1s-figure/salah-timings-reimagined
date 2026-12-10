import type { GeocodingPlace } from '../domain/types';

export interface GeocodingProvider {
  readonly id: 'openmeteo' | 'nominatim' | 'custom';
  readonly supportsAutocomplete: boolean;
  readonly attributionLabel: string;
  readonly attributionUrl?: string;
  search(query: string, signal?: AbortSignal): Promise<GeocodingPlace[]>;
  reverse(latitude: number, longitude: number, signal?: AbortSignal): Promise<GeocodingPlace | null>;
}
