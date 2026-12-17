# Salah Clock

A calm, privacy-conscious, timezone-accurate prayer times Progressive Web App (PWA).

**Default location:** Barak Valley, Assam, India (`24.8167° N, 92.8000° E`)  
**Attribution:** Made with ❤️ by Gulshan

---

## Features

- **Timezone-correct prayer engine:** Computes "now," calendar dates, midnight rollovers, active prayer windows, and countdowns strictly in the selected location's IANA timezone using ISO-8601 timestamps with explicit offsets (handling DST transitions and post-Isha next-day Fajr accurately).
- **Verified calculation methods:** Supports **Automatic** (deterministic regional authority mapping with a hard India/Bangladesh/Pakistan → Karachi guarantee, passed explicitly on every request) plus 23 verified AlAdhan calculation authorities, Standard/Hanafi Asr schools, Shafaq options for Moonsighting Committee, and high-latitude rules.
- **4-Tier Outage & Offline Resilience:** Serves Tier 1 IndexedDB cache, fails over fast across Tier 2 AlAdhan primary + mirrors (`3.5s` timeout), falls back to Tier 3 independent [UmmahAPI](https://ummahapi.com/prayer-times) (`4s` timeout), and guarantees zero-failure Tier 4 on-device astronomical calculation via [`adhan`](https://github.com/batoulapps/adhan-js) + offline timezone lookup.
- **Night & Tahajjud breakdown:** Computes Maghrib-to-Fajr thirds and midpoint from exact underlying durations without premature integer truncation or artificial gaps.
- **Monthly Calendar & Exports:** Browse any month/year/leap-year timetable, inspect individual dates cleanly, and export verified CSV or iCalendar (`.ics`) files reflecting any local offsets.
- **Local Qibla Direction:** Calculates spherical great-circle bearing and distance to the Kaaba locally with an accessible True North reference dial and optional user-initiated device compass enhancement.
- **Offline PWA:** Revisioned app-shell precaching via Workbox, base-path-aware navigation fallback, IndexedDB persistence with strict parameter keys, honest Live/Cached/Offline/Older-date indicators, and non-disruptive update prompts.
- **Privacy-first:** Zero accounts, zero ads, zero analytics, and zero third-party trackers.

---

## Quick Start & Commands

> Note: On Windows PowerShell where script execution policy blocks `npm.ps1`, invoke `npm.cmd` and `npx.cmd`.

```bash
# Install dependencies cleanly from package-lock.json
npm ci

# Start local development server
npm run dev

# Typecheck (TypeScript strict mode)
npm run typecheck

# Lint (ESLint + typescript-eslint + jsx-a11y)
npm run lint

# Run unit, domain, storage, and API integration tests (Vitest)
npm test

# Run Playwright E2E and axe accessibility checks
npm run test:e2e

# Build production bundle into dist/
npm run build

# Preview production build locally over HTTP
npm run preview
```

If Playwright browsers are not installed yet:

```bash
npx playwright install chromium
```

---

## Configuration & Base Path

Centralized defaults live in [`src/config/appConfig.ts`](src/config/appConfig.ts). Optional environment overrides (see [`.env.example`](.env.example)):

| Variable | Default | Purpose |
| --- | --- | --- |
| `VITE_BASE_PATH` | `/salah-timings/` | Deployment base path (`/salah-timings/` by default for GitHub Pages project site; set `/` for root or custom domains). |
| `VITE_ALADHAN_BASE_URL` | `https://api.aladhan.com/v1` | Prayer timings API base URL. |
| `VITE_OPEN_METEO_GEOCODING_URL` | `https://geocoding-api.open-meteo.com/v1` | Default live autocomplete geocoder URL. |
| `VITE_NOMINATIM_BASE_URL` | `https://nominatim.openstreetmap.org` | GPS reverse-lookup geocoder URL. |
| `VITE_NOMINATIM_EMAIL` | *(unset)* | Optional contact email passed on Nominatim queries per OSMF policy. |
| `VITE_CUSTOM_GEOCODER_URL` | *(unset)* | Optional self-hosted or hosted geocoder base URL implementing `/search` and `/reverse`. |

Do **not** commit secret API keys in frontend `.env` files.

---

## Deployment (GitHub Pages)

The repository includes [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml), which:
1. Installs cleanly with `npm ci`.
2. Runs `npm run typecheck`, `npm run lint`, `npm test`, and `npm run build`.
3. Uses `vars.VITE_BASE_PATH` if configured (set `VITE_BASE_PATH=/` for a custom domain or root page), defaulting to `/salah-timings/` when deployed to a `salah-timings` repository or `/<repo-name>/` for other repository slugs.
4. Emits a matching `dist/404.html` SPA fallback during build so deep links and refreshes resolve properly on GitHub Pages.
5. Uploads `dist/` and deploys via `actions/deploy-pages` on pushes to `main`.

---

## Extending Providers & Schemas

### Adding a Different Geocoder
1. Implement `GeocodingProvider` from [`src/geocoding/types.ts`](src/geocoding/types.ts) (`search` and `reverse` returning `GeocodingPlace`).
2. Wire your provider inside `getActiveGeocodingProvider()` in [`src/geocoding/geocodingService.ts`](src/geocoding/geocodingService.ts) (or configure `VITE_CUSTOM_GEOCODER_URL` for a hosted `/search` and `/reverse` JSON service).

### Geocoding Architecture
By default:
- Real-time prefix city autocomplete uses the CORS-enabled [Open-Meteo Geocoding API](https://open-meteo.com/en/docs/geocoding-api) (GeoNames data, CC BY 4.0) with debouncing, request cancellation, and IndexedDB caching.
- One-off GPS reverse geocoding uses [OpenStreetMap Nominatim](https://operations.osmfoundation.org/policies/nominatim/) strictly rate-limited with a safe coordinate fallback (`Current location`).
- You can configure `VITE_CUSTOM_GEOCODER_URL` for any self-hosted `/search` and `/reverse` JSON service.

### Updating Prayer API Providers & Cache Schemas
- **API transport & schemas:** Update [`src/api/aladhanClient.ts`](src/api/aladhanClient.ts), [`src/api/aladhanSchemas.ts`](src/api/aladhanSchemas.ts), [`src/api/ummahApiClient.ts`](src/api/ummahApiClient.ts), [`src/domain/offlinePrayerEngine.ts`](src/domain/offlinePrayerEngine.ts), and [`src/services/scheduleService.ts`](src/services/scheduleService.ts) to manage the 4-tier schedule cascade and `RawPrayerDay` normalization.
- **Settings schema:** Bump `SETTINGS_VERSION` and extend `migrateAndValidateSettings` in [`src/storage/settingsStorage.ts`](src/storage/settingsStorage.ts).
- **IndexedDB schema:** Bump `DB_VERSION` in [`src/storage/prayerDatabase.ts`](src/storage/prayerDatabase.ts) and update `onupgradeneeded` safely without deleting user settings in `localStorage`.

---

## Known Platform & Browser Limitations

- **Background alarms:** Standard web apps / PWAs cannot deliver reliable background prayer notifications after a browser or installed app is closed.
- **iOS PWA installation:** iOS Safari does not support `beforeinstallprompt`; users install manually via **Share → Add to Home Screen**.
- **Device compass:** Magnetometer / `DeviceOrientationEvent` readings require a secure HTTPS context, supported hardware, and device calibration; the numeric True North bearing always remains available independently.

---

## Attributions

- Prayer calculations: [AlAdhan Prayer Times API](https://aladhan.com/prayer-times-api), [UmmahAPI](https://ummahapi.com/prayer-times), and [`adhan`](https://github.com/batoulapps/adhan-js) (on-device fallback)
- Geocoding data: [Open-Meteo Geocoding / GeoNames](https://open-meteo.com/en/docs/geocoding-api) (CC BY 4.0) & [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) (ODbL 1.0)
- Self-hosted fonts: Newsreader, Plus Jakarta Sans, and JetBrains Mono (Fontsource, SIL OFL 1.1)
- Icons: Lucide Icons (ISC License)

Made with ❤️ by Gulshan.
