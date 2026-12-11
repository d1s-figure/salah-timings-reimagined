import '@testing-library/jest-dom/vitest';
import 'fake-indexeddb/auto';
import { afterEach, vi } from 'vitest';
import { cleanup } from '@testing-library/react';
import { resetDbConnectionForTests } from '../storage/prayerDatabase';
import { clearInFlightRequestsForTests } from '../api/httpClient';
import { resetNominatimRateLimiterForTests } from '../geocoding/nominatimProvider';

afterEach(() => {
  cleanup();
  resetDbConnectionForTests();
  clearInFlightRequestsForTests();
  resetNominatimRateLimiterForTests();
  vi.restoreAllMocks();
  localStorage.clear();
  sessionStorage.clear();
});
