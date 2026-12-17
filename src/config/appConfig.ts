import type { SavedLocation } from '../domain/types';

function readEnv(key: string): string | undefined {
  const env = import.meta.env as Record<string, unknown>;
  const val = env[key];
  return typeof val === 'string' && val.trim().length > 0 ? val.trim() : undefined;
}

function normalizeUrl(url: string): string {
  return url.replace(/\/+$/, '');
}

function normalizeBasePath(basePath: string | undefined): string {
  if (!basePath || basePath === '/') {
    return '/';
  }
  const withLeading = basePath.startsWith('/') ? basePath : `/${basePath}`;
  return withLeading.endsWith('/') ? withLeading : `${withLeading}/`;
}

export const DEFAULT_LOCATION: SavedLocation = {
  id: 'default-barak-valley',
  name: 'Barak Valley',
  region: 'Assam',
  country: 'India',
  countryCode: 'IN',
  displayName: 'Barak Valley, Assam, India',
  latitude: 24.8167,
  longitude: 92.8,
  timezone: 'Asia/Kolkata',
  source: 'default',
};

const customGeocoderUrl = readEnv('VITE_CUSTOM_GEOCODER_URL');

export const APP_CONFIG = {
  appName: 'Salah Clock',
  appShortName: 'Salah Clock',
  appDescription:
    'A calm, privacy-conscious prayer companion with verified calculation methods, timezone-accurate countdowns, monthly schedules, and Qibla bearing.',
  authorName: 'Gulshan',
  footerAttribution: 'Made with ❤️ by Gulshan',
  basePath: normalizeBasePath(import.meta.env.BASE_URL),
  defaultLocation: DEFAULT_LOCATION,
  kaaba: {
    latitude: 21.4225,
    longitude: 39.8262,
  },
  api: {
    aladhanBaseUrl: normalizeUrl(readEnv('VITE_ALADHAN_BASE_URL') ?? 'https://api.aladhan.com/v1'),
    aladhanMirrorUrls: [
      'https://aladhan.api.islamic.network/v1',
      'https://aladhan.api.alislam.ru/v1',
    ] as const,
    ummahApiBaseUrl: normalizeUrl(readEnv('VITE_UMMAH_API_BASE_URL') ?? 'https://ummahapi.com/api'),
    openMeteoGeocodingUrl: normalizeUrl(
      readEnv('VITE_OPEN_METEO_GEOCODING_URL') ?? 'https://geocoding-api.open-meteo.com/v1',
    ),
    nominatimBaseUrl: normalizeUrl(
      readEnv('VITE_NOMINATIM_BASE_URL') ?? 'https://nominatim.openstreetmap.org',
    ),
    nominatimEmail: readEnv('VITE_NOMINATIM_EMAIL'),
    customGeocoderUrl: customGeocoderUrl ? normalizeUrl(customGeocoderUrl) : undefined,
    timeoutMs: 12_000,
    aladhanTimeoutMs: 3_500,
    secondaryApiTimeoutMs: 4_000,
    maxRetries: 2,
    nominatimMinIntervalMs: 1_100,
  },
  links: {
    aladhan: 'https://aladhan.com/prayer-times-api',
    aladhanMethods: 'https://aladhan.com/calculation-methods',
    ummahApi: 'https://ummahapi.com/prayer-times',
    openMeteo: 'https://open-meteo.com/en/docs/geocoding-api',
    osmCopyright: 'https://www.openstreetmap.org/copyright',
    nominatimPolicy: 'https://operations.osmfoundation.org/policies/nominatim/',
  },
} as const;
