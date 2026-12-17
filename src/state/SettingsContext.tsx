import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { APP_CONFIG } from '../config/appConfig';
import { DEFAULT_PRAYER_OFFSETS } from '../domain/methods';
import type {
  AsrSchool,
  CalculationMethodSetting,
  HighLatitudeSetting,
  PrayerName,
  SavedLocation,
  ScheduleQueryParams,
  ShafaqOption,
  ThemePreference,
  TimeFormat,
  UserSettings,
} from '../domain/types';
import { clearAllCachedSchedules } from '../storage/prayerDatabase';
import {
  loadSettings,
  resetStoredSettings,
  saveSettings,
} from '../storage/settingsStorage';
import {
  SettingsContext,
  type SettingsContextValue,
  type ToastMessage,
} from './useSettings';

function resolveSystemTheme(): 'light' | 'dark' {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return 'dark';
  }
  return window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
}

export function SettingsProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [initialLoad] = useState(() => loadSettings());
  const [settings, setSettings] = useState<UserSettings>(initialLoad.settings);
  const [systemTheme, setSystemTheme] = useState<'light' | 'dark'>(resolveSystemTheme);
  const [storageWarning, setStorageWarning] = useState<string | null>(() => {
    if (!initialLoad.storageAvailable) {
      return 'Local browser storage is unavailable; settings changes will apply for this session only.';
    }
    if (initialLoad.recoveredFromCorruption) {
      return 'Corrupted local settings were safely repaired to valid defaults.';
    }
    return null;
  });
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const dismissToast = useCallback((id: number) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const showToast = useCallback((message: string, tone: ToastMessage['tone'] = 'info') => {
    const id = Date.now() + Math.floor(Math.random() * 1000);
    setToasts((prev) => [...prev.slice(-2), { id, message, tone }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 5000);
  }, []);

  useEffect(() => {
    if (typeof window.matchMedia !== 'function') {
      return;
    }
    const mq = window.matchMedia('(prefers-color-scheme: light)');
    const onChange = (e: MediaQueryListEvent) => {
      setSystemTheme(e.matches ? 'light' : 'dark');
    };
    mq.addEventListener('change', onChange);
    return () => {
      mq.removeEventListener('change', onChange);
    };
  }, []);

  const resolvedTheme: 'light' | 'dark' =
    settings.theme === 'system' ? systemTheme : settings.theme;

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', resolvedTheme);
  }, [resolvedTheme]);

  const updateAndPersist = useCallback((updater: (prev: UserSettings) => UserSettings) => {
    setSettings((prev) => {
      const next = updater(prev);
      const res = saveSettings(next);
      if (!res.ok) {
        setStorageWarning('Unable to save settings to browser storage (storage full or blocked).');
      }
      return next;
    });
  }, []);

  const completeOnboarding = useCallback(
    (location?: SavedLocation) => {
      updateAndPersist((prev) => {
        const chosen: SavedLocation = location
          ? { ...location, lastUsedAt: Date.now() }
          : { ...APP_CONFIG.defaultLocation, lastUsedAt: Date.now() };
        const merged = mergeSavedLocations(prev.savedLocations, chosen);
        return {
          ...prev,
          onboardingCompleted: true,
          location: chosen,
          savedLocations: merged,
        };
      });
    },
    [updateAndPersist],
  );

  const selectLocation = useCallback(
    (location: SavedLocation) => {
      const stamped: SavedLocation = { ...location, lastUsedAt: Date.now() };
      updateAndPersist((prev) => {
        const existingMatch = prev.savedLocations.find((loc) => isSamePlace(loc, stamped));
        const resolvedLocation: SavedLocation = {
          ...stamped,
          timezone: stamped.timezone ?? existingMatch?.timezone,
          countryCode: stamped.countryCode ?? existingMatch?.countryCode,
        };
        return {
          ...prev,
          onboardingCompleted: true,
          location: resolvedLocation,
          savedLocations: mergeSavedLocations(prev.savedLocations, resolvedLocation),
        };
      });
    },
    [updateAndPersist],
  );

  const updateLocationTimezone = useCallback(
    (locationId: string, lat: number, lon: number, timezone: string) => {
      updateAndPersist((prev) => {
        const matchesCurrent =
          prev.location.id === locationId &&
          Math.abs(prev.location.latitude - lat) < 0.0001 &&
          Math.abs(prev.location.longitude - lon) < 0.0001;

        const nextLocation =
          matchesCurrent && prev.location.timezone !== timezone
            ? { ...prev.location, timezone }
            : prev.location;

        const nextSaved = prev.savedLocations.map((loc) =>
          loc.id === locationId &&
          Math.abs(loc.latitude - lat) < 0.0001 &&
          Math.abs(loc.longitude - lon) < 0.0001
            ? { ...loc, timezone }
            : loc,
        );

        return {
          ...prev,
          location: nextLocation,
          savedLocations: nextSaved,
        };
      });
    },
    [updateAndPersist],
  );

  const toggleFavoriteLocation = useCallback(
    (locationId: string) => {
      updateAndPersist((prev) => ({
        ...prev,
        savedLocations: prev.savedLocations.map((loc) =>
          loc.id === locationId ? { ...loc, isFavorite: !loc.isFavorite } : loc,
        ),
      }));
    },
    [updateAndPersist],
  );

  const removeSavedLocation = useCallback(
    (locationId: string) => {
      const deletingCurrent = settings.location.id === locationId;
      const remainingAfter = settings.savedLocations.filter((loc) => loc.id !== locationId);
      const nextFallback = remainingAfter[0];

      updateAndPersist((prev) => {
        const filtered = prev.savedLocations.filter((loc) => loc.id !== locationId);
        const isCurrent = prev.location.id === locationId;
        if (!isCurrent) {
          return {
            ...prev,
            savedLocations: filtered,
          };
        }
        if (filtered[0]) {
          return {
            ...prev,
            location: filtered[0],
            savedLocations: filtered,
          };
        }
        return {
          ...prev,
          onboardingCompleted: false,
          location: { ...APP_CONFIG.defaultLocation },
          savedLocations: [],
        };
      });

      if (deletingCurrent && nextFallback) {
        showToast(`Switched location to ${nextFallback.name}.`, 'info');
      }
    },
    [settings.location.id, settings.savedLocations, updateAndPersist, showToast],
  );

  const setCalculationMethod = useCallback(
    (calculationMethod: CalculationMethodSetting) => {
      updateAndPersist((prev) => ({ ...prev, calculationMethod }));
    },
    [updateAndPersist],
  );

  const setShafaq = useCallback(
    (shafaq: ShafaqOption) => {
      updateAndPersist((prev) => ({ ...prev, shafaq }));
    },
    [updateAndPersist],
  );

  const setAsrSchool = useCallback(
    (asrSchool: AsrSchool) => {
      updateAndPersist((prev) => ({ ...prev, asrSchool }));
    },
    [updateAndPersist],
  );

  const setHighLatitudeMethod = useCallback(
    (highLatitudeMethod: HighLatitudeSetting) => {
      updateAndPersist((prev) => ({ ...prev, highLatitudeMethod }));
    },
    [updateAndPersist],
  );

  const setHijriOffsetDays = useCallback(
    (offset: number) => {
      const clamped = Math.max(-2, Math.min(2, Math.trunc(offset)));
      updateAndPersist((prev) => ({ ...prev, hijriOffsetDays: clamped }));
    },
    [updateAndPersist],
  );

  const setTimeFormat = useCallback(
    (timeFormat: TimeFormat) => {
      updateAndPersist((prev) => ({ ...prev, timeFormat }));
    },
    [updateAndPersist],
  );

  const setTheme = useCallback(
    (theme: ThemePreference) => {
      updateAndPersist((prev) => ({ ...prev, theme }));
    },
    [updateAndPersist],
  );

  const setPrayerOffset = useCallback(
    (prayer: PrayerName, minutes: number) => {
      const clamped = Math.max(-60, Math.min(60, Math.trunc(minutes)));
      updateAndPersist((prev) => ({
        ...prev,
        prayerOffsets: { ...prev.prayerOffsets, [prayer]: clamped },
      }));
    },
    [updateAndPersist],
  );

  const resetPrayerOffsets = useCallback(() => {
    updateAndPersist((prev) => ({
      ...prev,
      prayerOffsets: { ...DEFAULT_PRAYER_OFFSETS },
    }));
  }, [updateAndPersist]);

  const clearCacheOnly = useCallback(async () => {
    await clearAllCachedSchedules();
    queryClient.removeQueries({ queryKey: ['schedule'] });
    showToast('Cleared cached daily, monthly, and geocoding schedules.', 'success');
  }, [queryClient, showToast]);

  const resetAllData = useCallback(async () => {
    await clearAllCachedSchedules();
    queryClient.removeQueries({ queryKey: ['schedule'] });
    const fresh = resetStoredSettings();
    setSettings(fresh);
    showToast('All local data and settings have been reset.', 'success');
  }, [queryClient, showToast]);

  const queryParams = useMemo<ScheduleQueryParams>(
    () => ({
      latitude: settings.location.latitude,
      longitude: settings.location.longitude,
      countryCode: settings.location.countryCode,
      country: settings.location.country,
      timezone: settings.location.timezone,
      calculationMethod: settings.calculationMethod,
      shafaq: settings.shafaq,
      asrSchool: settings.asrSchool,
      highLatitudeMethod: settings.highLatitudeMethod,
      hijriOffsetDays: settings.hijriOffsetDays,
    }),
    [
      settings.location.latitude,
      settings.location.longitude,
      settings.location.countryCode,
      settings.location.country,
      settings.location.timezone,
      settings.calculationMethod,
      settings.shafaq,
      settings.asrSchool,
      settings.highLatitudeMethod,
      settings.hijriOffsetDays,
    ],
  );

  const value = useMemo<SettingsContextValue>(
    () => ({
      settings,
      queryParams,
      resolvedTheme,
      storageWarning,
      toasts,
      showToast,
      dismissToast,
      completeOnboarding,
      selectLocation,
      updateLocationTimezone,
      toggleFavoriteLocation,
      removeSavedLocation,
      setCalculationMethod,
      setShafaq,
      setAsrSchool,
      setHighLatitudeMethod,
      setHijriOffsetDays,
      setTimeFormat,
      setTheme,
      setPrayerOffset,
      resetPrayerOffsets,
      clearCacheOnly,
      resetAllData,
    }),
    [
      settings,
      queryParams,
      resolvedTheme,
      storageWarning,
      toasts,
      showToast,
      dismissToast,
      completeOnboarding,
      selectLocation,
      updateLocationTimezone,
      toggleFavoriteLocation,
      removeSavedLocation,
      setCalculationMethod,
      setShafaq,
      setAsrSchool,
      setHighLatitudeMethod,
      setHijriOffsetDays,
      setTimeFormat,
      setTheme,
      setPrayerOffset,
      resetPrayerOffsets,
      clearCacheOnly,
      resetAllData,
    ],
  );

  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>;
}

function isSamePlace(a: SavedLocation, b: SavedLocation): boolean {
  if (a.id === b.id) return true;
  if (a.displayName.trim().toLowerCase() === b.displayName.trim().toLowerCase()) return true;
  return (
    Math.abs(a.latitude - b.latitude) < 0.02 &&
    Math.abs(a.longitude - b.longitude) < 0.02 &&
    a.name.trim().toLowerCase() === b.name.trim().toLowerCase()
  );
}

function mergeSavedLocations(existing: SavedLocation[], incoming: SavedLocation): SavedLocation[] {
  const deduplicated: SavedLocation[] = [];
  for (const loc of existing) {
    if (!deduplicated.some((seen) => isSamePlace(seen, loc))) {
      deduplicated.push(loc);
    }
  }

  const matchIdx = deduplicated.findIndex((loc) => isSamePlace(loc, incoming));
  const prevItem = matchIdx >= 0 ? deduplicated[matchIdx] : undefined;

  if (matchIdx >= 0 && prevItem) {
    deduplicated[matchIdx] = {
      ...prevItem,
      ...incoming,
      timezone: incoming.timezone ?? prevItem.timezone,
      countryCode: incoming.countryCode ?? prevItem.countryCode,
      isFavorite: prevItem.isFavorite ?? incoming.isFavorite,
    };
  } else {
    deduplicated.unshift(incoming);
  }

  return deduplicated.slice(0, 20);
}
