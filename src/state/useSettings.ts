import { createContext, useContext } from 'react';
import type {
  AsrSchool,
  CalculationMethodSetting,
  HighLatitudeSetting,
  PrayerName,
  ReminderSettings,
  SavedLocation,
  ScheduleQueryParams,
  ShafaqOption,
  ThemePreference,
  TimeFormat,
  UserSettings,
} from '../domain/types';

export interface ToastMessage {
  id: number;
  message: string;
  tone: 'info' | 'success' | 'warn';
}

export interface SettingsContextValue {
  settings: UserSettings;
  queryParams: ScheduleQueryParams;
  resolvedTheme: 'light' | 'dark';
  storageWarning: string | null;
  toasts: ToastMessage[];
  showToast: (message: string, tone?: ToastMessage['tone']) => void;
  dismissToast: (id: number) => void;
  completeOnboarding: (location?: SavedLocation) => void;
  selectLocation: (location: SavedLocation) => void;
  updateLocationTimezone: (locationId: string, lat: number, lon: number, timezone: string) => void;
  toggleFavoriteLocation: (locationId: string) => void;
  removeSavedLocation: (locationId: string) => void;
  setCalculationMethod: (method: CalculationMethodSetting) => void;
  setShafaq: (shafaq: ShafaqOption) => void;
  setAsrSchool: (school: AsrSchool) => void;
  setHighLatitudeMethod: (method: HighLatitudeSetting) => void;
  setHijriOffsetDays: (offset: number) => void;
  setTimeFormat: (format: TimeFormat) => void;
  setTheme: (theme: ThemePreference) => void;
  setPrayerOffset: (prayer: PrayerName, minutes: number) => void;
  resetPrayerOffsets: () => void;
  setReminders: (updater: (prev: ReminderSettings) => ReminderSettings) => void;
  clearCacheOnly: () => Promise<void>;
  resetAllData: () => Promise<void>;
}

export const SettingsContext = createContext<SettingsContextValue | null>(null);

export function useSettings(): SettingsContextValue {
  const ctx = useContext(SettingsContext);
  if (!ctx) {
    throw new Error('useSettings must be used inside SettingsProvider');
  }
  return ctx;
}
