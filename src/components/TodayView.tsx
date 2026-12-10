import { useId, useState } from 'react';
import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Clock,
  Info,
  MapPin,
  Moon,
  RefreshCw,
  SlidersHorizontal,
  WifiOff,
} from 'lucide-react';
import {
  getAsrSchoolLabel,
  getHighLatitudeLabel,
  getMethodLabel,
} from '../domain/methods';
import {
  computeNightInterval,
  getPrayerRowState,
  resolvePrayerState,
} from '../domain/schedule';
import {
  PRAYER_NAMES,
  type PrayerName,
} from '../domain/types';
import { useSettings } from '../state/useSettings';
import type { DailyBundleResult } from '../services/scheduleService';
import {
  formatCountdown,
  formatDurationHuman,
  formatReadableDateInZone,
  formatTimeInZone,
  formatTimeWithSecondsInZone,
  formatTimezoneOffsetLabel,
} from '../time/prayerTime';

interface TodayViewProps {
  bundle: DailyBundleResult | undefined;
  isLoading: boolean;
  isFetching: boolean;
  nowMs: number;
  isOnline: boolean;
  onRefresh: () => Promise<void>;
  onOpenLocationDialog: () => void;
  onOpenSettings: () => void;
}

const PRAYER_DESCRIPTIONS: Record<PrayerName, string> = {
  Fajr: 'Dawn prayer until sunrise',
  Sunrise: 'Informational marker (end of Fajr window)',
  Dhuhr: 'Midday prayer after solar zenith',
  Asr: 'Afternoon prayer',
  Maghrib: 'Sunset prayer',
  Isha: 'Night prayer',
};

export function TodayView({
  bundle,
  isLoading,
  isFetching,
  nowMs,
  isOnline,
  onRefresh,
  onOpenLocationDialog,
  onOpenSettings,
}: TodayViewProps) {
  const { settings } = useSettings();
  const [nightExpanded, setNightExpanded] = useState(false);
  const [methodologyExpanded, setMethodologyExpanded] = useState(false);

  const nightPanelId = useId();
  const methodologyPanelId = useId();

  // Initial skeleton only when there is no data yet
  if (isLoading && !bundle) {
    return (
      <section aria-label="Loading today's prayer timings" className="today-grid">
        <div className="hero-card" style={{ display: 'grid', gap: 'var(--space-4)' }}>
          <div className="skeleton" style={{ width: '55%', height: '24px' }} />
          <div className="skeleton" style={{ width: '40%', height: '18px' }} />
          <div className="skeleton" style={{ width: '70%', height: '56px' }} />
          <div className="skeleton" style={{ width: '100%', height: '16px' }} />
        </div>
        <div className="card" style={{ display: 'grid', gap: 'var(--space-3)' }}>
          {PRAYER_NAMES.map((name) => (
            <div key={name} className="skeleton" style={{ width: '100%', height: '52px' }} />
          ))}
        </div>
      </section>
    );
  }

  const activeDay = bundle?.today ?? null;
  const fallbackDay = bundle?.olderFallbackDay ?? null;
  const displayDay = activeDay ?? fallbackDay;

  if (!bundle || !displayDay) {
    const offlineState = !isOnline || bundle?.isOffline;
    return (
      <section aria-label="Prayer schedule unavailable" className="card">
        <div style={{ display: 'grid', gap: 'var(--space-4)', maxWidth: '540px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)' }}>
            {offlineState ? (
              <WifiOff size={22} aria-hidden="true" />
            ) : (
              <AlertTriangle size={22} aria-hidden="true" />
            )}
            <h1 style={{ margin: 0, fontFamily: 'var(--font-serif)', fontSize: '1.6rem' }}>
              {offlineState ? 'Offline — no saved timings for this configuration' : 'Timings unavailable'}
            </h1>
          </div>
          <p style={{ margin: 0, color: 'var(--text-secondary)' }}>
            {offlineState
              ? `No cached prayer schedule was found on this device for ${settings.location.displayName} with the selected calculation settings.`
              : bundle?.refreshErrorMessage ??
                'Could not load prayer timings right now. Please try refreshing.'}
          </p>
          <p style={{ margin: 0, fontSize: '0.88rem', color: 'var(--text-muted)' }}>
            Requested settings: {getMethodLabel(settings.calculationMethod)} ·{' '}
            {getAsrSchoolLabel(settings.asrSchool)}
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
  const tzOffsetLabel = formatTimezoneOffsetLabel(nowMs, tz);
  const locationNowDate = formatReadableDateInZone(nowMs, tz);
  const locationClock = formatTimeWithSecondsInZone(nowMs, tz, settings.timeFormat);
  const hijriLine = `${displayDay.hijri.day} ${displayDay.hijri.monthEn} ${displayDay.hijri.year} ${displayDay.hijri.designationAbbreviated}`;

  const status = activeDay
    ? resolvePrayerState(activeDay, bundle.tomorrow, nowMs)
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

  const freshnessBadge = getFreshnessBadge(bundle, displayDay.hasLocalOffsets, isOnline);

  return (
    <div style={{ display: 'grid', gap: 'var(--space-5)' }}>
      {/* Honest status banner when older-date fallback, refresh error, or offline cached */}
      {isOlderFallbackOnly && (
        <div role="status" className="status-banner status-banner-warn">
          <div>
            <strong>
              {!isOnline || bundle.isOffline
                ? `Offline — older saved date (${displayDay.readableDate}).`
                : `Saved older date (${displayDay.readableDate}) — live update unavailable.`}
            </strong>{' '}
            Today’s schedule is not cached yet for {settings.location.displayName}. Do not rely on
            this as today’s exact timetable.
          </div>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => void onRefresh()}
            disabled={isFetching}
          >
            <RefreshCw size={15} aria-hidden="true" />
            <span>Retry</span>
          </button>
        </div>
      )}

      {!isOlderFallbackOnly && bundle.refreshErrorMessage && (
        <div role="status" className="status-banner status-banner-warn">
          <span>
            {bundle.refreshErrorMessage} Showing saved timings from{' '}
            {bundle.fetchedAtMs ? formatTimeInZone(bundle.fetchedAtMs, tz, settings.timeFormat) : 'cache'}.
          </span>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => void onRefresh()}
            disabled={isFetching}
          >
            <RefreshCw size={15} aria-hidden="true" />
            <span>Retry</span>
          </button>
        </div>
      )}

      <div className="today-grid">
        {/* Hero Card */}
        <section className="hero-card" aria-labelledby="today-location-heading">
          {/* Restrained geometric ornament */}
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

          <div className="hero-meta-row">
            <span className={`badge ${freshnessBadge.className}`}>
              {freshnessBadge.label}
            </span>
            <span className="badge badge-neutral">
              {settings.location.source === 'default'
                ? 'Default location'
                : settings.location.source === 'gps'
                  ? 'GPS coordinates'
                  : 'Selected city'}
            </span>
          </div>

          <div>
            <h1 id="today-location-heading" className="hero-location-title">
              {settings.location.displayName}
            </h1>
            <p className="hero-date-line">
              {isOlderFallbackOnly
                ? `Saved timetable for ${displayDay.gregorian.weekdayEn}, ${displayDay.readableDate}`
                : `${locationNowDate} · ${locationClock}`}
            </p>
            <p className="hero-hijri-line">
              {hijriLine}
              {settings.hijriOffsetDays !== 0
                ? ` (Hijri adjusted ${settings.hijriOffsetDays > 0 ? `+${settings.hijriOffsetDays}` : settings.hijriOffsetDays}d)`
                : ''}
              {' · '}
              <span>
                {tz} ({tzOffsetLabel})
              </span>
            </p>
          </div>

          {/* Next Prayer Hero Countdown */}
          <div className="hero-countdown-block">
            {isOlderFallbackOnly ? (
              <div>
                <p className="hero-eyebrow">Live countdown unavailable</p>
                <p className="hero-subline">
                  Reconnect to load today’s timings for {settings.location.displayName}.
                </p>
              </div>
            ) : status?.missingTomorrowForNextFajr ? (
              <div>
                <p className="hero-eyebrow">Next obligatory prayer · Fajr (Tomorrow)</p>
                <p className="hero-prayer-name">Fajr</p>
                <p className="hero-subline">
                  Tomorrow’s Fajr timing could not be fetched yet, so an exact countdown is hidden
                  rather than estimated.
                </p>
              </div>
            ) : status && status.nextPrayer && status.nextPrayerInstantMs !== null ? (
              <div>
                <p className="hero-eyebrow">
                  Next obligatory prayer
                  {status.nextPrayerDay === 'tomorrow' ? ' · Tomorrow' : ''}
                </p>
                <p className="hero-prayer-name">{status.nextPrayer}</p>
                {/* aria-hidden on ticking seconds prevents screen readers announcing every second */}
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
                  {' · '}
                  {status.activePrayer
                    ? status.isPreFajrOvernight
                      ? `Overnight ${status.activePrayer} window`
                      : `Current window: ${status.activePrayer}`
                    : 'Between Sunrise and Dhuhr'}
                </p>
              </div>
            ) : null}
          </div>

          {/* Subtle Accessible Day Progress Bar */}
          {!isOlderFallbackOnly && status && status.dayProgressPercent !== null && (
            <div className="day-progress-wrap">
              <div className="day-progress-labels">
                <span>Fajr {formatTimeInZone(displayDay.instantsMs.Fajr, tz, settings.timeFormat)}</span>
                <span>Day arc ({Math.round(status.dayProgressPercent)}%)</span>
                <span>Isha {formatTimeInZone(displayDay.instantsMs.Isha, tz, settings.timeFormat)}</span>
              </div>
              <div
                className="day-progress-track"
                role="progressbar"
                aria-label="Daylight prayer arc from Fajr to Isha"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(status.dayProgressPercent)}
              >
                <div
                  className="day-progress-fill"
                  style={{ width: `${status.dayProgressPercent}%` }}
                />
              </div>
            </div>
          )}

          {/* Action Row */}
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              gap: 'var(--space-2)',
              marginTop: 'var(--space-4)',
            }}
          >
            <button type="button" className="btn btn-secondary" onClick={onOpenLocationDialog}>
              <MapPin size={16} aria-hidden="true" />
              <span>Change location</span>
            </button>
            <button type="button" className="btn btn-ghost" onClick={onOpenSettings}>
              <SlidersHorizontal size={16} aria-hidden="true" />
              <span>Method &amp; settings</span>
            </button>
          </div>
        </section>

        {/* Daily Timetable */}
        <section className="card" aria-labelledby="today-timetable-heading">
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 'var(--space-2)',
              marginBottom: 'var(--space-4)',
            }}
          >
            <div>
              <h2
                id="today-timetable-heading"
                style={{ margin: 0, fontFamily: 'var(--font-serif)', fontSize: '1.35rem' }}
              >
                {isOlderFallbackOnly ? `Saved Timetable (${displayDay.readableDate})` : "Today's Prayer Times"}
              </h2>
              <p className="field-hint" style={{ marginTop: '2px' }}>
                {bundle.fetchedAtMs
                  ? `Last updated ${formatReadableDateInZone(bundle.fetchedAtMs, tz)} at ${formatTimeInZone(bundle.fetchedAtMs, tz, settings.timeFormat)}`
                  : 'Timings loaded'}
              </p>
            </div>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => void onRefresh()}
              disabled={isFetching}
              aria-label="Refresh prayer timings"
            >
              <RefreshCw size={15} aria-hidden="true" />
              <span>{isFetching ? 'Refreshing…' : 'Refresh'}</span>
            </button>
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
                  ? 'prayer-row prayer-row-active'
                  : rowState === 'next'
                    ? 'prayer-row prayer-row-next'
                    : rowState === 'passed'
                      ? 'prayer-row prayer-row-passed'
                      : 'prayer-row';

              return (
                <li key={prayer} className={rowClass} data-testid={`prayer-row-${prayer.toLowerCase()}`}>
                  <div className="prayer-row-name-wrap">
                    <span className="prayer-row-name">
                      <span>{prayer}</span>
                      {rowState === 'active' && (
                        <span className="badge badge-live">Active window</span>
                      )}
                      {rowState === 'next' && (
                        <span className="badge badge-warn">Next prayer</span>
                      )}
                      {isSunrise && (
                        <span className="badge badge-neutral">Informational</span>
                      )}
                      {offset !== 0 && (
                        <span className="badge badge-neutral">
                          Adjusted {offset > 0 ? `+${offset}` : offset}m
                        </span>
                      )}
                    </span>
                    <span className="prayer-row-note">{PRAYER_DESCRIPTIONS[prayer]}</span>
                  </div>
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
                <strong style={{ display: 'block', fontSize: '1rem' }}>
                  Night &amp; Tahajjud (Maghrib to Fajr)
                </strong>
                <span style={{ fontSize: '0.84rem', color: 'var(--text-muted)' }}>
                  {night.valid && night.lastThirdStartMs && night.nightEndMs
                    ? `Final third: ${formatTimeInZone(night.lastThirdStartMs, tz, settings.timeFormat)} – ${formatTimeInZone(night.nightEndMs, tz, settings.timeFormat)}`
                    : 'View night midpoint and thirds'}
                </span>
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
              night.totalDurationMs === undefined ||
              night.nightStartMs === undefined ||
              night.firstThirdEndMs === undefined ||
              night.midpointMs === undefined ||
              night.lastThirdStartMs === undefined ||
              night.nightEndMs === undefined ? (
                <p className="field-hint" style={{ marginTop: 'var(--space-4)' }}>
                  {night.reason}
                </p>
              ) : (
                <>
                  <p className="field-hint" style={{ marginTop: 'var(--space-4)' }}>
                    {night.scope === 'ongoing-overnight'
                      ? 'Ongoing overnight interval from yesterday’s Maghrib to today’s Fajr.'
                      : activeDay && nowMs >= activeDay.instantsMs.Maghrib
                        ? 'Current night interval from today’s Maghrib to tomorrow’s Fajr.'
                        : 'Upcoming night interval from today’s Maghrib to tomorrow’s Fajr.'}{' '}
                    Total night duration:{' '}
                    <strong>{formatDurationHuman(night.totalDurationMs)}</strong>. Computed from
                    exact underlying timestamps without premature rounding.
                    {night.hasLocalOffsets ? ' Includes your local prayer adjustments.' : ''}
                  </p>

                  <div className="night-grid">
                    <div className="night-segment">
                      <div className="night-label">First Third</div>
                      <div className="night-value">
                        {formatTimeInZone(night.nightStartMs, tz, settings.timeFormat)} –{' '}
                        {formatTimeInZone(night.firstThirdEndMs, tz, settings.timeFormat)}
                      </div>
                    </div>

                    <div className="night-segment">
                      <div className="night-label">Middle Third &amp; Midpoint</div>
                      <div className="night-value">
                        {formatTimeInZone(night.firstThirdEndMs, tz, settings.timeFormat)} –{' '}
                        {formatTimeInZone(night.lastThirdStartMs, tz, settings.timeFormat)}
                      </div>
                      <div className="prayer-row-note" style={{ marginTop: '4px' }}>
                        Night midpoint: {formatTimeInZone(night.midpointMs, tz, settings.timeFormat)}
                      </div>
                    </div>

                    <div className="night-segment night-segment-highlight">
                      <div className="night-label">Final Third (Tahajjud)</div>
                      <div className="night-value">
                        {formatTimeInZone(night.lastThirdStartMs, tz, settings.timeFormat)} –{' '}
                        {formatTimeInZone(night.nightEndMs, tz, settings.timeFormat)}
                      </div>
                      <div className="prayer-row-note" style={{ marginTop: '4px' }}>
                        Concludes exactly at Fajr
                      </div>
                    </div>
                  </div>

                  {night.ishaAfterFirstThird && (
                    <p
                      className="status-banner status-banner-warn"
                      style={{ marginTop: 'var(--space-3)', marginBottom: 0 }}
                    >
                      Note: On this date, Isha begins after the end of the first third of the
                      Maghrib–Fajr interval. Follow your local mosque or trusted scholar when
                      applying night-prayer conventions.
                    </p>
                  )}
                </>
              )}
            </div>
          )}
        </section>
      )}

      {/* Accessible Methodology Details & Mosque Disclaimer */}
      <section className="disclosure-card" aria-label="Calculation methodology details">
        <button
          type="button"
          className="disclosure-trigger"
          aria-expanded={methodologyExpanded}
          aria-controls={methodologyPanelId}
          onClick={() => setMethodologyExpanded((v) => !v)}
        >
          <span style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-3)' }}>
            <Info size={19} aria-hidden="true" />
            <span>
              <strong style={{ display: 'block', fontSize: '1rem' }}>
                Methodology: {displayDay.meta.methodName}
              </strong>
              <span style={{ fontSize: '0.84rem', color: 'var(--text-muted)' }}>
                Asr: {getAsrSchoolLabel(displayDay.meta.school)} · High latitude:{' '}
                {getHighLatitudeLabel(displayDay.meta.latitudeAdjustmentMethod)}
              </span>
            </span>
          </span>
          {methodologyExpanded ? (
            <ChevronUp size={18} aria-hidden="true" />
          ) : (
            <ChevronDown size={18} aria-hidden="true" />
          )}
        </button>

        {methodologyExpanded && (
          <div id={methodologyPanelId} className="disclosure-body">
            <dl
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
                gap: 'var(--space-3)',
                marginTop: 'var(--space-4)',
                marginBottom: 'var(--space-3)',
              }}
            >
              <div>
                <dt className="field-hint">Confirmed Calculation Method</dt>
                <dd style={{ margin: '2px 0 0', fontWeight: 600 }}>
                  {displayDay.meta.methodName} (ID #{displayDay.meta.methodId})
                  {settings.calculationMethod === 'auto' ? ' — selected automatically by provider' : ''}
                </dd>
              </div>
              <div>
                <dt className="field-hint">Asr Juristic School</dt>
                <dd style={{ margin: '2px 0 0', fontWeight: 600 }}>
                  {getAsrSchoolLabel(displayDay.meta.school)}
                </dd>
              </div>
              <div>
                <dt className="field-hint">High-Latitude Rule</dt>
                <dd style={{ margin: '2px 0 0', fontWeight: 600 }}>
                  {getHighLatitudeLabel(displayDay.meta.latitudeAdjustmentMethod)}
                </dd>
              </div>
              <div>
                <dt className="field-hint">Coordinates &amp; Timezone</dt>
                <dd style={{ margin: '2px 0 0', fontWeight: 600 }}>
                  {displayDay.meta.latitude.toFixed(4)}°, {displayDay.meta.longitude.toFixed(4)}° ·{' '}
                  {tz}
                </dd>
              </div>
            </dl>
            <p className="field-hint">
              <Clock size={14} aria-hidden="true" style={{ display: 'inline', verticalAlign: 'text-bottom', marginRight: '6px' }} />
              Calculated prayer timings are astronomical estimates and can differ by a few minutes
              from your local mosque or regional Islamic authority timetable. Please follow your
              local congregation when observing prayers and fasting.
            </p>
          </div>
        )}
      </section>

      {!methodologyExpanded && (
        <p className="field-hint" style={{ margin: 0 }}>
          Calculated timings may differ slightly from local mosque or authority timetables; follow
          your local mosque when available.
        </p>
      )}
    </div>
  );
}

function getFreshnessBadge(
  bundle: DailyBundleResult,
  hasLocalOffsets: boolean,
  isOnline: boolean,
): { label: string; className: string } {
  if (bundle.kind === 'older-fallback') {
    return {
      label:
        !isOnline || bundle.isOffline
          ? 'Offline — older saved date'
          : 'Cached — older saved date',
      className: 'badge-warn',
    };
  }
  if (bundle.kind === 'offline-cached' || (!isOnline && bundle.kind === 'cached')) {
    return {
      label: hasLocalOffsets ? 'Offline — saved & adjusted' : 'Offline — saved timings',
      className: 'badge-warn',
    };
  }
  if (bundle.kind === 'cached') {
    return {
      label: hasLocalOffsets ? 'Cached & adjusted' : 'Cached timings',
      className: 'badge-warn',
    };
  }
  if (hasLocalOffsets) {
    return { label: 'Live · Locally adjusted', className: 'badge-live' };
  }
  return { label: 'Live', className: 'badge-live' };
}
