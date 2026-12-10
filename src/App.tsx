import { Suspense, lazy, useCallback, useEffect, useState } from 'react';
import {
  Calendar,
  Compass,
  MapPin,
  RefreshCw,
  Settings as SettingsIcon,
  ShieldCheck,
  Sun,
  X,
} from 'lucide-react';
import { APP_CONFIG } from './config/appConfig';
import { AccessibleDialog } from './components/AccessibleDialog';
import { LocationManager } from './components/LocationManager';
import { OnboardingView } from './components/OnboardingView';
import { TodayView } from './components/TodayView';
import { useInAppReminders } from './hooks/useInAppReminders';
import { usePrayerClock } from './hooks/usePrayerClock';
import { useTodayScheduleQuery } from './hooks/useScheduleQueries';
import { usePwaStatus } from './pwa/usePwaStatus';
import { useSettings } from './state/useSettings';
import type { SavedLocation } from './domain/types';

const CalendarView = lazy(() =>
  import('./components/CalendarView').then((m) => ({ default: m.CalendarView })),
);
const QiblaView = lazy(() =>
  import('./components/QiblaView').then((m) => ({ default: m.QiblaView })),
);
const SettingsView = lazy(() =>
  import('./components/SettingsView').then((m) => ({ default: m.SettingsView })),
);
const PrivacyAboutView = lazy(() =>
  import('./components/PrivacyAboutView').then((m) => ({ default: m.PrivacyAboutView })),
);

type AppTab = 'today' | 'calendar' | 'qibla' | 'settings' | 'privacy';

function parseTabFromPathname(pathname: string, basePath: string): AppTab {
  let rel = pathname;
  if (basePath !== '/' && rel.startsWith(basePath)) {
    rel = rel.slice(basePath.length);
  } else if (rel.startsWith('/')) {
    rel = rel.slice(1);
  }
  const segment = rel.split('/')[0]?.toLowerCase() ?? '';
  switch (segment) {
    case 'calendar':
      return 'calendar';
    case 'qibla':
      return 'qibla';
    case 'settings':
      return 'settings';
    case 'privacy':
      return 'privacy';
    default:
      return 'today';
  }
}

function buildRoutePath(tab: AppTab, basePath: string): string {
  const normalizedBase = basePath.endsWith('/') ? basePath : `${basePath}/`;
  return tab === 'today' ? normalizedBase : `${normalizedBase}${tab}`;
}

export function App() {
  const {
    settings,
    queryParams,
    storageWarning,
    toasts,
    showToast,
    dismissToast,
    completeOnboarding,
    selectLocation,
    updateLocationTimezone,
  } = useSettings();

  const [activeTab, setActiveTab] = useState<AppTab>(() =>
    parseTabFromPathname(window.location.pathname, APP_CONFIG.basePath),
  );
  const [locationDialogOpen, setLocationDialogOpen] = useState(false);

  const closeLocationDialog = useCallback(() => {
    setLocationDialogOpen(false);
  }, []);

  useEffect(() => {
    const onPopState = () => {
      setActiveTab(parseTabFromPathname(window.location.pathname, APP_CONFIG.basePath));
    };
    window.addEventListener('popstate', onPopState);
    return () => {
      window.removeEventListener('popstate', onPopState);
    };
  }, []);

  const navigate = useCallback((tab: AppTab) => {
    setActiveTab(tab);
    const nextUrl = buildRoutePath(tab, APP_CONFIG.basePath);
    if (window.location.pathname !== nextUrl) {
      window.history.pushState(null, '', nextUrl);
    }
  }, []);

  const activeTimezone = settings.location.timezone ?? 'UTC';
  const { nowMs, locationDateKey, isOnline } = usePrayerClock(activeTimezone);
  const pwa = usePwaStatus();

  const todayQuery = useTodayScheduleQuery({
    location: settings.location,
    queryParams,
    offsets: settings.prayerOffsets,
    locationDateKey,
    enabled: settings.onboardingCompleted,
    onResolvedTimezone: updateLocationTimezone,
  });

  const handleReminderMessage = useCallback(
    (msg: string) => {
      showToast(msg, 'info');
    },
    [showToast],
  );

  useInAppReminders({
    today: settings.onboardingCompleted ? (todayQuery.data?.today ?? null) : null,
    locationName: settings.location.name,
    nowMs,
    reminders: settings.reminders,
    timeFormat: settings.timeFormat,
    onInAppReminder: handleReminderMessage,
  });

  const handleLocationPicked = (loc: SavedLocation) => {
    selectLocation(loc);
    setLocationDialogOpen(false);
    showToast(`Location updated to ${loc.displayName}.`, 'success');
  };

  const resolvedTz = todayQuery.data?.timezone ?? settings.location.timezone ?? 'UTC';
  const resolvedTodayKey = todayQuery.data?.todayDateKey ?? locationDateKey;

  return (
    <div className="app-shell">
      <a className="skip-link" href="#main-content">
        Skip to main content
      </a>

      <header className="app-header">
        <div className="app-header-inner">
          <div className="brand-group">
            {settings.onboardingCompleted ? (
              <button
                type="button"
                className="brand-mark-btn"
                onClick={() => navigate('today')}
                aria-label={`${APP_CONFIG.appName} — go to Today`}
              >
                <img
                  src={`${APP_CONFIG.basePath}icon.svg`}
                  alt=""
                  width={38}
                  height={38}
                  aria-hidden="true"
                  style={{ borderRadius: '9px' }}
                />
                <span className="brand-title">{APP_CONFIG.appName}</span>
              </button>
            ) : (
              <div className="brand-mark-btn" style={{ cursor: 'default' }}>
                <img
                  src={`${APP_CONFIG.basePath}icon.svg`}
                  alt=""
                  width={38}
                  height={38}
                  aria-hidden="true"
                  style={{ borderRadius: '9px' }}
                />
                <span className="brand-title">{APP_CONFIG.appName}</span>
              </div>
            )}

            {settings.onboardingCompleted && (
              <nav className="desktop-nav" aria-label="Primary navigation">
                <button
                  type="button"
                  className="nav-pill"
                  aria-current={activeTab === 'today' ? 'page' : undefined}
                  onClick={() => navigate('today')}
                >
                  <Sun size={16} aria-hidden="true" />
                  <span>Today</span>
                </button>
                <button
                  type="button"
                  className="nav-pill"
                  aria-current={activeTab === 'calendar' ? 'page' : undefined}
                  onClick={() => navigate('calendar')}
                >
                  <Calendar size={16} aria-hidden="true" />
                  <span>Calendar</span>
                </button>
                <button
                  type="button"
                  className="nav-pill"
                  aria-current={activeTab === 'qibla' ? 'page' : undefined}
                  onClick={() => navigate('qibla')}
                >
                  <Compass size={16} aria-hidden="true" />
                  <span>Qibla</span>
                </button>
                <button
                  type="button"
                  className="nav-pill"
                  aria-current={activeTab === 'settings' ? 'page' : undefined}
                  onClick={() => navigate('settings')}
                >
                  <SettingsIcon size={16} aria-hidden="true" />
                  <span>Settings</span>
                </button>
                <button
                  type="button"
                  className="nav-pill"
                  aria-current={activeTab === 'privacy' ? 'page' : undefined}
                  onClick={() => navigate('privacy')}
                >
                  <ShieldCheck size={16} aria-hidden="true" />
                  <span>Privacy</span>
                </button>
              </nav>
            )}
          </div>

          {settings.onboardingCompleted && (
            <div className="header-actions">
              <button
                type="button"
                className="location-chip-btn"
                onClick={() => setLocationDialogOpen(true)}
                aria-label={`Change location, current: ${settings.location.displayName}`}
              >
                <MapPin size={15} aria-hidden="true" style={{ flexShrink: 0 }} />
                <span className="location-chip-text">{settings.location.name}</span>
              </button>

              <button
                type="button"
                className="icon-btn"
                aria-label="Refresh timings"
                disabled={todayQuery.isFetching}
                onClick={() => void todayQuery.forceRefresh()}
              >
                <RefreshCw size={16} aria-hidden="true" />
              </button>
            </div>
          )}
        </div>
      </header>

      <main id="main-content" className="app-main" tabIndex={-1}>
        {pwa.needRefresh && (
          <div role="status" className="status-banner status-banner-live">
            <span>A new version of {APP_CONFIG.appName} is available.</span>
            <div style={{ display: 'flex', gap: 'var(--space-2)' }}>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => void pwa.applyUpdate()}
              >
                Reload to update
              </button>
              <button type="button" className="btn btn-ghost" onClick={pwa.dismissUpdate}>
                Later
              </button>
            </div>
          </div>
        )}

        {!isOnline && (
          <div role="status" className="status-banner status-banner-warn">
            <span>
              Offline mode — showing saved device data where available. Live updates resume once
              reconnected.
            </span>
          </div>
        )}

        {storageWarning && (
          <div role="status" className="status-banner status-banner-warn">
            <span>{storageWarning}</span>
          </div>
        )}

        {!settings.onboardingCompleted ? (
          <OnboardingView
            onComplete={(loc) => {
              completeOnboarding(loc);
              setLocationDialogOpen(false);
              navigate('today');
            }}
          />
        ) : activeTab === 'today' ? (
          <TodayView
            bundle={todayQuery.data}
            isLoading={todayQuery.isLoading}
            isFetching={todayQuery.isFetching}
            nowMs={nowMs}
            isOnline={isOnline}
            onRefresh={() => todayQuery.forceRefresh()}
            onOpenLocationDialog={() => setLocationDialogOpen(true)}
          />
        ) : (
          <Suspense
            fallback={
              <div className="card" role="status">
                Loading view…
              </div>
            }
          >
            {activeTab === 'calendar' ? (
              <CalendarView
                key={`${settings.location.id}:${resolvedTz}`}
                activeTimezone={resolvedTz}
                todayDateKey={resolvedTodayKey}
                nowMs={nowMs}
              />
            ) : activeTab === 'qibla' ? (
              <QiblaView />
            ) : activeTab === 'settings' ? (
              <SettingsView
                bundle={todayQuery.data}
                isFetching={todayQuery.isFetching}
                pwa={pwa}
                onOpenPrivacy={() => navigate('privacy')}
              />
            ) : (
              <PrivacyAboutView onOpenSettings={() => navigate('settings')} />
            )}
          </Suspense>
        )}
      </main>

      <footer className="app-footer">
        <span>{APP_CONFIG.footerAttribution}</span>
      </footer>

      {/* Mobile Bottom Navigation */}
      {settings.onboardingCompleted && (
        <nav className="mobile-bottom-nav" aria-label="Mobile navigation">
          <button
            type="button"
            className="mobile-nav-btn"
            aria-current={activeTab === 'today' ? 'page' : undefined}
            onClick={() => navigate('today')}
          >
            <Sun size={18} aria-hidden="true" />
            <span>Today</span>
          </button>
          <button
            type="button"
            className="mobile-nav-btn"
            aria-current={activeTab === 'calendar' ? 'page' : undefined}
            onClick={() => navigate('calendar')}
          >
            <Calendar size={18} aria-hidden="true" />
            <span>Calendar</span>
          </button>
          <button
            type="button"
            className="mobile-nav-btn"
            aria-current={activeTab === 'qibla' ? 'page' : undefined}
            onClick={() => navigate('qibla')}
          >
            <Compass size={18} aria-hidden="true" />
            <span>Qibla</span>
          </button>
          <button
            type="button"
            className="mobile-nav-btn"
            aria-current={activeTab === 'settings' || activeTab === 'privacy' ? 'page' : undefined}
            onClick={() => navigate('settings')}
          >
            <SettingsIcon size={18} aria-hidden="true" />
            <span>Settings</span>
          </button>
        </nav>
      )}

      {/* Location Switcher Dialog */}
      <AccessibleDialog
        open={locationDialogOpen && settings.onboardingCompleted}
        title="Choose Location"
        onClose={closeLocationDialog}
      >
        <LocationManager onLocationSelected={handleLocationPicked} />
      </AccessibleDialog>

      {/* Non-blocking Toasts */}
      {toasts.length > 0 && (
        <div className="toast-container" aria-live="polite" aria-atomic="false">
          {toasts.map((toast) => (
            <div key={toast.id} className="toast-card" role="status">
              <span>{toast.message}</span>
              <button
                type="button"
                className="icon-btn"
                aria-label="Dismiss message"
                onClick={() => dismissToast(toast.id)}
              >
                <X size={15} aria-hidden="true" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default App;
