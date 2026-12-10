# AGENTS.md — Salah Clock

## Project Overview
**Salah Clock** is a local-first, timezone-accurate prayer times PWA built with React 19, TypeScript (`strict: true`), Vite, TanStack Query, Zod, Luxon, IndexedDB, and `vite-plugin-pwa`.

## Commands
Use `npm.cmd` in Windows PowerShell if script execution policy blocks `npm.ps1`.
- Install from lockfile: `npm ci`
- Dev server: `npm run dev`
- Typecheck: `npm run typecheck` (`tsc --noEmit`)
- Lint: `npm run lint` (`eslint .`)
- Unit & integration tests (Vitest + Testing Library + fake-indexeddb): `npm test`
- E2E & accessibility tests (Playwright + axe-core): `npm run test:e2e`
- Production build: `npm run build` (`tsc -b && vite build`)
- Local production preview: `npm run preview`

## Architecture
- `src/config/appConfig.ts`: Centralized app title, author, default location (`Barak Valley, Assam, India`), API endpoints, and base path.
- `src/domain/`: Pure domain logic (`types.ts`, `methods.ts`, `schedule.ts`, `qibla.ts`, `export.ts`). No React or browser timezone assumptions.
- `src/time/prayerTime.ts`: Luxon-based IANA timezone arithmetic, ISO-8601 parsing with offset enforcement, DST-safe calendar shifting, 12h/24h formatting, and countdown helpers.
- `src/api/`: Centralized `httpClient.ts` (`URLSearchParams`, `AbortController` timeouts, content-type/JSON checks, retry backoff, ref-counted request deduplication) and `aladhanClient.ts` + `aladhanSchemas.ts`.
- `src/geocoding/`: Provider abstraction (`GeocodingProvider`), debounced `OpenMeteoGeocodingProvider` prefix search, rate-limited `NominatimGeocodingProvider` reverse lookup, optional `CustomHostedGeocodingProvider`, and safe reverse-geocode fallback.
- `src/storage/`: Versioned Zod-validated `settingsStorage.ts`, canonical `cacheKeys.ts`, and `prayerDatabase.ts` (IndexedDB with corrupt-entry isolation and in-memory fallback).
- `src/services/scheduleService.ts`: Orchestrates today/tomorrow/yesterday resolution, timezone date-mismatch auto-correction, offline cache fallback, and older-date fallback labelling.
- `src/state/`, `src/hooks/`, `src/components/`, `src/pwa/`: React UI, single controlled clock (`usePrayerClock`), TanStack Query hooks, accessible dialogs, in-app reminders, and production SW prompt registration.

## Verification & Git Rules
- Always verify `typecheck`, `lint`, `test`, `build`, and `test:e2e` (against a built/served production or preview server) after code changes.
- Commit locally at milestones; do not push or publish without explicit user approval.
