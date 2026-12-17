import { useMemo, useState } from 'react';
import {
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  Download,
  RefreshCw,
} from 'lucide-react';
import { buildMonthlyCsv, buildMonthlyIcs } from '../domain/export';
import { PRAYER_NAMES, type ValidatedPrayerDay } from '../domain/types';
import { useMonthlyScheduleQuery } from '../hooks/useScheduleQueries';
import { useSettings } from '../state/useSettings';
import {
  formatTimeInZone,
  getLocationYearMonth,
  getMonthLabel,
  shiftYearMonth,
} from '../time/prayerTime';

interface CalendarViewProps {
  activeTimezone: string;
  todayDateKey: string;
  nowMs: number;
}

function triggerFileDownload(content: string, filename: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 1000);
}

export function CalendarView({ activeTimezone, todayDateKey, nowMs }: CalendarViewProps) {
  const { settings, queryParams, showToast } = useSettings();
  const initialYm = getLocationYearMonth(nowMs, activeTimezone);
  const [yearMonth, setYearMonth] = useState(initialYm);
  const [selectedDateKey, setSelectedDateKey] = useState<string>(todayDateKey);

  const monthQuery = useMonthlyScheduleQuery({
    year: yearMonth.year,
    month: yearMonth.month,
    queryParams,
    offsets: settings.prayerOffsets,
  });

  const days = useMemo(() => monthQuery.data?.days ?? [], [monthQuery.data?.days]);

  const selectedDay: ValidatedPrayerDay | undefined =
    days.find((d) => d.dateKey === selectedDateKey) ??
    days.find((d) => d.dateKey === todayDateKey) ??
    days[0];

  const monthLabel = getMonthLabel(yearMonth.year, yearMonth.month);
  const currentMonthYm = getLocationYearMonth(nowMs, activeTimezone);
  const isCurrentMonth =
    yearMonth.year === currentMonthYm.year && yearMonth.month === currentMonthYm.month;

  const handleExportCsv = () => {
    if (days.length === 0) return;
    const csv = buildMonthlyCsv(days, settings.location, settings.timeFormat);
    const safeSlug =
      settings.location.name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '') || 'location';
    triggerFileDownload(
      csv,
      `salah-clock-${safeSlug}-${yearMonth.year}-${String(yearMonth.month).padStart(2, '0')}.csv`,
      'text/csv;charset=utf-8',
    );
    showToast(`Exported ${monthLabel} CSV schedule.`, 'success');
  };

  const handleExportIcs = () => {
    if (days.length === 0) return;
    const ics = buildMonthlyIcs(days, settings.location);
    const safeSlug =
      settings.location.name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '') || 'location';
    triggerFileDownload(
      ics,
      `salah-clock-${safeSlug}-${yearMonth.year}-${String(yearMonth.month).padStart(2, '0')}.ics`,
      'text/calendar;charset=utf-8',
    );
    showToast(`Exported ${monthLabel} iCalendar (.ics) file.`, 'success');
  };

  const bundleKind = monthQuery.data?.kind;

  return (
    <div style={{ display: 'grid', gap: 'var(--space-5)' }}>
      <section className="card" aria-labelledby="calendar-heading">
        <div className="calendar-header-bar">
          <h1
            id="calendar-heading"
            style={{ margin: 0, fontFamily: 'var(--font-serif)', fontSize: '1.6rem' }}
          >
            Monthly Calendar
          </h1>

          <div className="calendar-month-nav">
            {bundleKind === 'offline-cached' && (
              <span className="badge badge-warn">Offline — saved timings</span>
            )}
            {bundleKind === 'offline-local' && (
              <span className="badge badge-neutral">Offline calculation</span>
            )}
            <button
              type="button"
              className="icon-btn"
              aria-label="Previous month"
              onClick={() => setYearMonth((ym) => shiftYearMonth(ym.year, ym.month, -1))}
            >
              <ChevronLeft size={18} aria-hidden="true" />
            </button>
            <span
              style={{
                flex: 1,
                minWidth: '132px',
                textAlign: 'center',
                fontWeight: 600,
                fontSize: '0.98rem',
              }}
            >
              {monthLabel}
            </span>
            <button
              type="button"
              className="icon-btn"
              aria-label="Next month"
              onClick={() => setYearMonth((ym) => shiftYearMonth(ym.year, ym.month, 1))}
            >
              <ChevronRight size={18} aria-hidden="true" />
            </button>
            {!isCurrentMonth && (
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => setYearMonth(currentMonthYm)}
              >
                <CalendarIcon size={15} aria-hidden="true" />
                <span>Today</span>
              </button>
            )}
          </div>
        </div>

        {/* Export actions */}
        {days.length > 0 && (
          <div className="calendar-export-row">
            <button
              type="button"
              className="btn btn-secondary"
              style={{ width: '100%' }}
              onClick={handleExportCsv}
            >
              <Download size={15} aria-hidden="true" />
              <span>Export CSV</span>
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              style={{ width: '100%' }}
              onClick={handleExportIcs}
            >
              <Download size={15} aria-hidden="true" />
              <span>Export ICS</span>
            </button>
          </div>
        )}

        {monthQuery.data?.refreshErrorMessage &&
          days.length > 0 &&
          bundleKind !== 'offline-local' && (
          <div role="status" className="status-banner status-banner-warn">
            <span>{monthQuery.data.refreshErrorMessage} Showing cached monthly schedule.</span>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => void monthQuery.refetch()}
            >
              <RefreshCw size={15} aria-hidden="true" />
              <span>Retry</span>
            </button>
          </div>
        )}

        {monthQuery.isLoading && days.length === 0 && (
          <div style={{ display: 'grid', gap: 'var(--space-2)' }}>
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="skeleton" style={{ height: '42px', width: '100%' }} />
            ))}
          </div>
        )}

        {!monthQuery.isLoading && days.length === 0 && (
          <div role="alert" className="status-banner status-banner-error">
            <span>
              {monthQuery.data?.refreshErrorMessage ??
                `Monthly schedule for ${monthLabel} is unavailable offline.`}
            </span>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => void monthQuery.refetch()}
            >
              <RefreshCw size={15} aria-hidden="true" />
              <span>Retry</span>
            </button>
          </div>
        )}

        {/* Selected-day Detail Card (no misleading countdown!) */}
        {selectedDay && (
          <div
            aria-label={`Selected day details for ${selectedDay.readableDate}`}
            style={{
              background: 'var(--bg-elevated)',
              border: '1px solid var(--border-strong)',
              borderRadius: 'var(--radius-md)',
              padding: 'var(--space-4)',
              marginBottom: 'var(--space-4)',
            }}
          >
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                justifyContent: 'space-between',
                gap: 'var(--space-2)',
                marginBottom: 'var(--space-3)',
              }}
            >
              <div>
                <h2 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 600 }}>
                  {selectedDay.gregorian.weekdayEn}, {selectedDay.readableDate}
                  {selectedDay.dateKey === todayDateKey ? ' (Today)' : ''}
                </h2>
                <p className="field-hint">
                  {selectedDay.hijri.day} {selectedDay.hijri.monthEn} {selectedDay.hijri.year}{' '}
                  {selectedDay.hijri.designationAbbreviated} · {selectedDay.meta.timezone}
                </p>
              </div>
              {selectedDay.hasLocalOffsets && (
                <span className="badge badge-neutral">Local offsets applied</span>
              )}
            </div>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))',
                gap: 'var(--space-2)',
              }}
            >
              {PRAYER_NAMES.map((prayer) => (
                <div
                  key={prayer}
                  style={{
                    background: 'var(--bg-surface)',
                    border: '1px solid var(--border-card)',
                    borderRadius: 'var(--radius-sm)',
                    padding: 'var(--space-2) var(--space-3)',
                  }}
                >
                  <div className="field-hint">{prayer}</div>
                  <div
                    style={{
                      fontFamily: 'var(--font-mono)',
                      fontVariantNumeric: 'tabular-nums',
                      fontWeight: 600,
                    }}
                  >
                    {formatTimeInZone(
                      selectedDay.instantsMs[prayer],
                      selectedDay.meta.timezone,
                      settings.timeFormat,
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Desktop Accessible Table */}
        {days.length > 0 && (
          <div
            className="calendar-table-wrap"
            role="region"
            aria-label={`Prayer times table for ${monthLabel}`}
          >
            <table className="calendar-table">
              <caption className="sr-only">
                Prayer times for {monthLabel} in {settings.location.displayName}
              </caption>
              <thead>
                <tr>
                  <th scope="col">Date</th>
                  <th scope="col">Hijri</th>
                  {PRAYER_NAMES.map((p) => (
                    <th key={p} scope="col">
                      {p}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {days.map((day) => {
                  const isToday = day.dateKey === todayDateKey;
                  const isSelected = day.dateKey === selectedDay?.dateKey;
                  return (
                    <tr
                      key={day.dateKey}
                      className={`${isToday ? 'calendar-row-today' : ''} ${isSelected ? 'calendar-row-selected' : ''}`}
                    >
                      <td>
                        <button
                          type="button"
                          onClick={() => setSelectedDateKey(day.dateKey)}
                          aria-pressed={isSelected}
                          style={{
                            background: 'transparent',
                            border: 0,
                            padding: '4px 0',
                            fontWeight: isToday || isSelected ? 700 : 500,
                            textAlign: 'left',
                            minWidth: '44px',
                            minHeight: '44px',
                          }}
                        >
                          {day.gregorian.day} {day.gregorian.weekdayEn.slice(0, 3)}
                          {isToday ? ' · Today' : ''}
                        </button>
                      </td>
                      <td>
                        {day.hijri.day} {day.hijri.monthEn}
                      </td>
                      {PRAYER_NAMES.map((prayer) => (
                        <td key={prayer}>
                          {formatTimeInZone(
                            day.instantsMs[prayer],
                            day.meta.timezone,
                            settings.timeFormat,
                          )}
                        </td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Mobile Card List */}
        {days.length > 0 && (
          <ul
            className="calendar-mobile-list"
            style={{ listStyle: 'none', margin: 0, padding: 0 }}
          >
            {days.map((day) => {
              const isToday = day.dateKey === todayDateKey;
              const isSelected = day.dateKey === selectedDay?.dateKey;
              return (
                <li key={day.dateKey}>
                  <button
                    type="button"
                    className={`prayer-row ${isToday ? 'prayer-row-active' : isSelected ? 'prayer-row-next' : ''}`}
                    style={{ width: '100%', textAlign: 'left', display: 'grid', gap: 'var(--space-2)' }}
                    onClick={() => setSelectedDateKey(day.dateKey)}
                    aria-pressed={isSelected}
                  >
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        width: '100%',
                        gap: 'var(--space-2)',
                      }}
                    >
                      <strong>
                        {day.gregorian.weekdayEn.slice(0, 3)}, {day.readableDate}
                        {isToday ? ' · Today' : ''}
                      </strong>
                      <span className="field-hint">
                        {day.hijri.day} {day.hijri.monthEn}
                      </span>
                    </div>
                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
                        gap: '6px 10px',
                        fontSize: '0.82rem',
                      }}
                    >
                      {PRAYER_NAMES.map((prayer) => (
                        <div key={prayer}>
                          <span style={{ color: 'var(--text-muted)' }}>{prayer}: </span>
                          <span style={{ fontFamily: 'var(--font-mono)', fontVariantNumeric: 'tabular-nums' }}>
                            {formatTimeInZone(
                              day.instantsMs[prayer],
                              day.meta.timezone,
                              settings.timeFormat,
                            )}
                          </span>
                        </div>
                      ))}
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
