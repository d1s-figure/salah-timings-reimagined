import { useId, useState } from 'react';
import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  MapPin,
  Moon,
  RefreshCw,
  WifiOff,
} from 'lucide-react';
import {
  formatDisplayMethodName,
  getAsrSchoolLabel,
  getMethodLabel,
} from '../domain/methods';
import {
  computeNightInterval,
  getPrayerRowState,
  resolvePrayerState,
} from '../domain/schedule';
import { PRAYER_NAMES } from '../domain/types';
import type { DailyBundleResult } from '../services/scheduleService';
import { useSettings } from '../state/useSettings';
import {
  formatCountdown,
  formatReadableDateInZone,
  formatTimeInZone,
  formatTimeWithSecondsInZone,
  getLocationDateKey,
} from '../time/prayerTime';

interface TodayViewProps {
  bundle: DailyBundleResult | undefined;
  isLoading: boolean;
  isFetching: boolean;
  nowMs: number;
  isOnline: boolean;
  onRefresh: () => Promise<void>;
  onOpenLocationDialog: () => void;
}

export function TodayView({
  bundle,
  isLoading,
  isFetching,
  nowMs,
  isOnline,
  onRefresh,
  onOpenLocationDialog,
}: TodayViewProps) {
  const { settings } = useSettings();
  const [nightExpanded, setNightExpanded] = useState(false);

  const nightPanelId = useId();

  if (isLoading && !bundle) {
    return (
      <section aria-label="Loading today's prayer timings" className="today-grid">
        <div className="hero-card" style={{ display: 'grid', gap: 'var(--space-4)' }}>
          <div className="skeleton" style={{ width: '55%', height: '24px' }} />
          <div className="skeleton" style={{ width: '40%', height: '18px' }} />
          <div className="skeleton" style={{ width: '70%', height: '56px' }} />
        </div>
        <div className="card" style={{ display: 'grid', gap: 'var(--space-3)' }}>
          {PRAYER_NAMES.map((name) => (
            <div key={name} className="skeleton" style={{ width: '100%', height: '48px' }} />
          ))}
        </div>
      </section>
    );
  }

  const activeDay = bundle?.today ?? null;
  const fallbackDay = bundle?.olderFallbackDay ?? null;
  const displayDay = activeDay ?? fallbackDay;

  if (!bundle || !displayDay) {
    const isOffsetErrorOnCached = bundle?.fetchedAtMs != null && Boolean(bundle.refreshErrorMessage);
    const offlineState = !isOffsetErrorOnCached && (!isOnline || bundle?.isOffline);
    return (
      <section aria-label="Prayer schedule unavailable" className="card">
        <div style={{ display: 'grid', gap: 'var(--space-4)', maxWidth: '540px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)' }}>
            {offlineState ? (
              <WifiOff size={22} aria-hidden="true" />
            ) : (
              <AlertTriangle size={22} aria-hidden="true" />
            )}
            <h1 style={{ margin: 0, fontFamily: 'var(--font-serif)', fontSize: '1.5rem' }}>
              {isOffsetErrorOnCached
                ? 'Invalid local offsets'
                : offlineState
                  ? 'Offline — no saved timings'
                  : 'Timings unavailable'}
            </h1>
          </div>
          <p style={{ margin: 0, color: 'var(--text-secondary)' }}>
            {isOffsetErrorOnCached
              ? bundle.refreshErrorMessage
              : offlineState
                ? `No saved schedule on this device for ${settings.location.displayName}.`
                : bundle?.refreshErrorMessage ?? 'Could not load prayer timings right now.'}
          </p>
          <p style={{ margin: 0, fontSize: '0.88rem', color: 'var(--text-muted)' }}>
            {getMethodLabel(settings.calculationMethod)} · {getAsrSchoolLabel(settings.asrSchool)}
          </p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--space-3)' }}>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => void onRefresh()}
              disabled={isFetching}
            >
              <RefreshCw size={16} aria-hidden="true" />
              <span>{isFetching ? 'Retrying…' : 'Retry'}</span>
            </button>
            <button type="button" className="btn btn-secondary" onClick={onOpenLocationDialog}>
              <MapPin size={16} aria-hidden="true" />
              <span>Change location</span>
            </button>
          </div>
        </div>
      </section>
    );
  }

  const isOlderFallbackOnly = bundle.kind === 'older-fallback' && !activeDay;
  const tz = displayDay.meta.timezone;
  const locationNowDate = formatReadableDateInZone(nowMs, tz);
  const locationClock = formatTimeWithSecondsInZone(nowMs, tz, settings.timeFormat);
  const hijriLine = `${displayDay.hijri.day} ${displayDay.hijri.monthEn} ${displayDay.hijri.year} ${displayDay.hijri.designationAbbreviated}`;

  const status = activeDay
    ? resolvePrayerState(activeDay, bundle.tomorrow, nowMs, bundle.yesterday)
    : null;
  const countdown =
    status && status.remainingMs !== null ? formatCountdown(status.remainingMs) : null;

  const night = activeDay
    ? computeNightInterval({
        yesterday: bundle.yesterday,
        today: activeDay,
        tomorrow: bundle.tomorrow,
        nowMs,
      })
    : null;

  const isOfflineLocal = bundle.kind === 'offline-local';
  const freshnessBadges = getFreshnessBadges(displayDay.hasLocalOffsets, isOfflineLocal);

  const regionParts = [settings.location.region, settings.location.country].filter(Boolean);
  const regionWithDefault =
    regionParts.length > 0
      ? `${regionParts.join(', ')}${settings.location.source === 'default' ? ' (Default)' : ''}`
      : settings.location.source === 'default'
        ? 'Default location'
        : '';
  const hijriOffsetText =
    settings.hijriOffsetDays !== 0
      ? ` (${settings.hijriOffsetDays > 0 ? `+${settings.hijriOffsetDays}` : settings.hijriOffsetDays}d)`
      : '';
  const heroMetaLine = [regionWithDefault, `${hijriLine}${hijriOffsetText}`]
    .filter(Boolean)
    .join(' · ');

  const relevantIshaMs =
    night?.scope === 'ongoing-overnight'
      ? bundle.yesterday?.instantsMs.Isha
      : activeDay?.instantsMs.Isha;

  const firstThirdDisplayStartMs =
    night?.valid && night.nightStartMs !== undefined && night.firstThirdEndMs !== undefined
      ? relevantIshaMs !== undefined &&
        relevantIshaMs >= night.nightStartMs &&
        relevantIshaMs < night.firstThirdEndMs
        ? relevantIshaMs
        : night.nightStartMs
      : undefined;

  const isOfflineState =
    !isOfflineLocal && (!isOnline || bundle.isOffline || bundle.kind === 'offline-cached');
  const showStatusBanner =
    !isOfflineLocal &&
    (isOlderFallbackOnly || isOfflineState || Boolean(bundle.refreshErrorMessage));

  const formatSavedMoment = (ms: number): string => {
    const timePart = formatTimeInZone(ms, tz, settings.timeFormat);
    const cachedDateKey = getLocationDateKey(ms, tz);
    if (cachedDateKey === bundle.todayDateKey) {
      return timePart;
    }
    return `${formatReadableDateInZone(ms, tz)}, ${timePart}`;
  };

  const savedAtText = bundle.fetchedAtMs ? formatSavedMoment(bundle.fetchedAtMs) : null;

  const bannerMessage = isOlderFallbackOnly
    ? isOfflineState
      ? `Offline — showing older saved timings (${displayDay.readableDate}). Live updates resume once reconnected.`
      : !bundle.refreshErrorMessage
        ? isFetching
          ? `Showing older saved timings (${displayDay.readableDate}) while checking for updates…`
          : `Showing older saved timings (${displayDay.readableDate}).`
        : `Service unavailable — showing older saved timings (${displayDay.readableDate}). Retrying automatically.`
    : isOfflineState
      ? `Offline — showing saved timings${savedAtText ? ` from ${savedAtText}` : ''}. Live updates resume once reconnected.`
      : `Service unavailable — showing saved timings${savedAtText ? ` from ${savedAtText}` : ''}. Retrying automatically.`;

  return (
    <div style={{ display: 'grid', gap: 'var(--space-4)' }}>
      {showStatusBanner && (
        <div role="status" className="status-banner status-banner-warn">
          <span>{bannerMessage}</span>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => void onRefresh()}
            disabled={isFetching}
          >
            <RefreshCw size={15} aria-hidden="true" />
            <span>{isFetching ? 'Retrying…' : 'Retry'}</span>
          </button>
        </div>
      )}

      <div className="today-grid">
        {/* Hero Card */}
        <section className="hero-card" aria-labelledby="today-location-heading">
          <svg className="hero-ornament" viewBox="0 0 200 200" fill="none" aria-hidden="true">
            <rect
              x="40"
              y="40"
              width="120"
              height="120"
              rx="10"
              stroke="currentColor"
              strokeWidth="2"
            />
            <rect
              x="40"
              y="40"
              width="120"
              height="120"
              rx="10"
              transform="rotate(45 100 100)"
              stroke="currentColor"
              strokeWidth="2"
            />
            <circle cx="100" cy="100" r="46" stroke="currentColor" strokeWidth="1.5" />
          </svg>

          <h1 id="today-location-heading" className="sr-only">
            {settings.location.displayName}
          </h1>

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 'var(--space-2)',
              marginBottom: 'var(--space-3)',
            }}
          >
            <p className="hero-date-line" style={{ margin: 0 }}>
              {isOlderFallbackOnly
                ? `${displayDay.gregorian.weekdayEn}, ${displayDay.readableDate}`
                : `${locationNowDate} · ${locationClock}`}
            </p>
            {freshnessBadges.length > 0 && (
              <span style={{ display: 'inline-flex', flexWrap: 'wrap', gap: '6px' }}>
                {freshnessBadges.map((badge) => (
                  <span key={badge.label} className={`badge ${badge.className}`}>
                    {badge.label}
                  </span>
                ))}
              </span>
            )}
          </div>

          <p className="hero-hijri-line" style={{ margin: 0 }}>
            {heroMetaLine}
          </p>

          {!isOlderFallbackOnly && status?.activePrayer && (
            <div>
              <span className="hero-active-pill prayer-active-glow">
                Current: {status.activePrayer}
              </span>
            </div>
          )}

          {/* Next Prayer Hero Countdown */}
          <div className="hero-countdown-block">
            {isOlderFallbackOnly ? (
              <>
                <p className="hero-eyebrow">Live countdown unavailable</p>
                <p className="hero-subline">
                  Reconnect to load today’s timings for {settings.location.displayName}.
                </p>
              </>
            ) : status?.missingTomorrowForNextFajr ? (
              <>
                <p className="hero-eyebrow">Next prayer · Tomorrow</p>
                <p className="hero-prayer-name">Fajr</p>
                <p className="hero-subline">Tomorrow’s Fajr timing is unavailable right now.</p>
              </>
            ) : status && status.nextPrayer && status.nextPrayerInstantMs !== null ? (
              <>
                <p className="hero-eyebrow">
                  Next prayer{status.nextPrayerDay === 'tomorrow' ? ' · Tomorrow' : ''}
                </p>
                <p className="hero-prayer-name">{status.nextPrayer}</p>
                <p
                  className="hero-countdown-digits"
                  aria-hidden="true"
                  data-testid="countdown-digits"
                >
                  {countdown?.display ?? '00:00:00'}
                </p>
                <p className="sr-only">
                  Next prayer is {status.nextPrayer} at{' '}
                  {formatTimeInZone(status.nextPrayerInstantMs, tz, settings.timeFormat)}, in{' '}
                  {countdown?.spokenSummary ?? 'less than a minute'}.
                </p>
                <p className="hero-subline">
                  Begins at{' '}
                  <strong>
                    {formatTimeInZone(status.nextPrayerInstantMs, tz, settings.timeFormat)}
                  </strong>
                </p>
              </>
            ) : null}
          </div>
        </section>

        {/* Daily Timetable */}
        <section className="card" aria-labelledby="today-timetable-heading">
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'baseline',
              justifyContent: 'space-between',
              gap: 'var(--space-1) var(--space-2)',
              marginBottom: 'var(--space-3)',
            }}
          >
            <h2
              id="today-timetable-heading"
              style={{
                margin: 0,
                fontFamily: 'var(--font-serif)',
                fontSize: 'clamp(1.12rem, 4.2vw, 1.35rem)',
              }}
            >
              {isOlderFallbackOnly
                ? `Saved Timetable (${displayDay.readableDate})`
                : "Today's Prayer Times"}
            </h2>
            {savedAtText && (
              <span
                className="field-hint"
                style={{ fontSize: '0.78rem', whiteSpace: 'nowrap', flexShrink: 0 }}
              >
                Updated {savedAtText}
              </span>
            )}
          </div>

          <ul className="timetable-list">
            {PRAYER_NAMES.map((prayer) => {
              const rowState =
                !isOlderFallbackOnly && status
                  ? getPrayerRowState(prayer, displayDay, status, nowMs)
                  : 'upcoming';
              const offset = displayDay.appliedOffsets[prayer];
              const isSunrise = prayer === 'Sunrise';

              const rowClass =
                rowState === 'active'
                  ? 'prayer-row prayer-row-active prayer-active-glow'
                  : rowState === 'passed'
                    ? 'prayer-row prayer-row-passed'
                    : 'prayer-row';

              return (
                <li
                  key={prayer}
                  className={rowClass}
                  data-testid={`prayer-row-${prayer.toLowerCase()}`}
                >
                  <span className="prayer-row-name">
                    <span>{prayer}</span>
                    {rowState === 'active' && <span className="badge badge-live">Active</span>}
                    {rowState === 'next' && <span className="badge badge-warn">Next</span>}
                    {isSunrise && <span className="badge badge-neutral">Informational</span>}
                    {offset !== 0 && (
                      <span className="badge badge-neutral">
                        {offset > 0 ? `+${offset}` : offset}m
                      </span>
                    )}
                  </span>
                  <span className="prayer-row-time">
                    {formatTimeInZone(displayDay.instantsMs[prayer], tz, settings.timeFormat)}
                  </span>
                </li>
              );
            })}
          </ul>
        </section>
      </div>

      {/* Expandable Night & Tahajjud Section */}
      {!isOlderFallbackOnly && night && (
        <section className="disclosure-card" aria-label="Night and Tahajjud intervals">
          <button
            type="button"
            className="disclosure-trigger"
            aria-expanded={nightExpanded}
            aria-controls={nightPanelId}
            onClick={() => setNightExpanded((v) => !v)}
          >
            <span style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-3)' }}>
              <Moon size={19} aria-hidden="true" />
              <span>
                <strong style={{ display: 'block', fontSize: '1rem' }}>Night &amp; Tahajjud</strong>
                {night.valid &&
                night.midpointMs !== undefined &&
                night.lastThirdStartMs !== undefined &&
                night.nightEndMs !== undefined ? (
                  <span
                    style={{
                      display: 'grid',
                      gap: '2px',
                      marginTop: '2px',
                      fontSize: '0.84rem',
                      color: 'var(--text-muted)',
                    }}
                  >
                    <span>
                      Islamic midnight:{' '}
                      {formatTimeInZone(night.midpointMs, tz, settings.timeFormat)}
                    </span>
                    <span>
                      Final third:{' '}
                      {formatTimeInZone(night.lastThirdStartMs, tz, settings.timeFormat)} –{' '}
                      {formatTimeInZone(night.nightEndMs, tz, settings.timeFormat)}
                    </span>
                  </span>
                ) : (
                  <span style={{ fontSize: '0.84rem', color: 'var(--text-muted)' }}>
                    Night divisions
                  </span>
                )}
              </span>
            </span>
            {nightExpanded ? (
              <ChevronUp size={18} aria-hidden="true" />
            ) : (
              <ChevronDown size={18} aria-hidden="true" />
            )}
          </button>

          {nightExpanded && (
            <div id={nightPanelId} className="disclosure-body">
              {!night.valid ||
              night.nightStartMs === undefined ||
              night.firstThirdEndMs === undefined ||
              night.lastThirdStartMs === undefined ||
              night.nightEndMs === undefined ||
              firstThirdDisplayStartMs === undefined ? (
                <p className="field-hint" style={{ marginTop: 'var(--space-4)' }}>
                  {night.reason}
                </p>
              ) : (
                <div className="night-grid">
                  <div className="night-segment">
                    <div className="night-label">
                      {firstThirdDisplayStartMs > night.nightStartMs
                        ? 'First Third (from Isha)'
                        : 'First Third'}
                    </div>
                    <div className="night-value">
                      {formatTimeInZone(firstThirdDisplayStartMs, tz, settings.timeFormat)} –{' '}
                      {formatTimeInZone(night.firstThirdEndMs, tz, settings.timeFormat)}
                    </div>
                    {night.ishaAfterFirstThird && (
                      <div className="prayer-row-note" style={{ marginTop: '4px' }}>
                        Isha begins after first third
                      </div>
                    )}
                  </div>

                  <div className="night-segment">
                    <div className="night-label">Middle Third</div>
                    <div className="night-value">
                      {formatTimeInZone(night.firstThirdEndMs, tz, settings.timeFormat)} –{' '}
                      {formatTimeInZone(night.lastThirdStartMs, tz, settings.timeFormat)}
                    </div>
                  </div>

                  <div className="night-segment night-segment-highlight">
                    <div className="night-label">Final Third (Most Beneficial)</div>
                    <div className="night-value">
                      {formatTimeInZone(night.lastThirdStartMs, tz, settings.timeFormat)} –{' '}
                      {formatTimeInZone(night.nightEndMs, tz, settings.timeFormat)}
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {/* Subtle centered calculation summary */}
      <p
        className="field-hint"
        style={{ margin: 0, textAlign: 'center', fontSize: '0.8rem' }}
      >
        {formatDisplayMethodName(displayDay.meta.methodName)} · {getAsrSchoolLabel(displayDay.meta.school)}
      </p>
    </div>
  );
}

function getFreshnessBadges(
  hasLocalOffsets: boolean,
  isOfflineLocal: boolean,
): Array<{ label: string; className: string }> {
  const badges: Array<{ label: string; className: string }> = [];
  if (isOfflineLocal) {
    badges.push({ label: 'Offline calculation', className: 'badge-neutral' });
  }
  if (hasLocalOffsets) {
    badges.push({ label: 'Adjusted', className: 'badge-neutral' });
  }
  return badges;
}
