import { useEffect, useState } from 'react';
import { getLocationDateKey, isValidTimezone } from '../time/prayerTime';

/**
 * Provides a single controlled 1-second clock synchronized across visibility/focus changes
 * and detects location-timezone midnight transitions without duplicating intervals.
 */
export function usePrayerClock(timezone: string | undefined): {
  nowMs: number;
  locationDateKey: string;
  isOnline: boolean;
} {
  const validZone = timezone && isValidTimezone(timezone) ? timezone : 'UTC';
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );

  useEffect(() => {
    const syncNow = () => {
      setNowMs(Date.now());
    };

    const intervalId = window.setInterval(syncNow, 1000);

    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        syncNow();
      }
    };

    const onFocus = () => {
      syncNow();
    };

    const onOnline = () => {
      setIsOnline(true);
      syncNow();
    };

    const onOffline = () => {
      setIsOnline(false);
    };

    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('focus', onFocus);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);

    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const locationDateKey = getLocationDateKey(nowMs, validZone);

  return { nowMs, locationDateKey, isOnline };
}
