import { useId, useState } from 'react';
import {
  Download,
  RotateCcw,
  Smartphone,
  Trash2,
} from 'lucide-react';
import {
  ASR_SCHOOLS,
  CALCULATION_METHODS,
  HIGH_LATITUDE_OPTIONS,
  SHAFAQ_OPTIONS,
  formatDisplayMethodName,
} from '../domain/methods';
import {
  PRAYER_NAMES,
  type CalculationMethodSetting,
  type HighLatitudeSetting,
  type PrayerName,
  type ShafaqOption,
} from '../domain/types';
import { hasAnyPrayerOffset } from '../domain/schedule';
import type { PwaStatus } from '../pwa/usePwaStatus';
import type { DailyBundleResult } from '../services/scheduleService';
import { useSettings } from '../state/useSettings';

function OffsetNumberInput({
  id,
  prayer,
  committedValue,
  onCommit,
}: {
  id: string;
  prayer: PrayerName;
  committedValue: number;
  onCommit: (prayer: PrayerName, minutes: number) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);

  return (
    <input
      id={id}
      type="number"
      min={-60}
      max={60}
      step={1}
      className="input"
      value={draft ?? String(committedValue)}
      onFocus={() => setDraft(String(committedValue))}
      onChange={(e) => {
        const raw = e.target.value;
        setDraft(raw);
        if (raw === '' || raw === '-') {
          return;
        }
        const parsed = Number(raw);
        if (Number.isInteger(parsed) && parsed >= -60 && parsed <= 60) {
          onCommit(prayer, parsed);
        }
      }}
      onBlur={() => {
        const current = draft ?? String(committedValue);
        const parsed = Number(current);
        if (current.trim() === '' || current === '-' || !Number.isFinite(parsed)) {
          onCommit(prayer, 0);
        } else {
          const clamped = Math.max(-60, Math.min(60, Math.trunc(parsed)));
          onCommit(prayer, clamped);
        }
        setDraft(null);
      }}
    />
  );
}

interface SettingsViewProps {
  bundle: DailyBundleResult | undefined;
  isFetching: boolean;
  pwa: PwaStatus;
  onOpenPrivacy: () => void;
}

export function SettingsView({
  bundle,
  isFetching,
  pwa,
  onOpenPrivacy,
}: SettingsViewProps) {
  const {
    settings,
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
  } = useSettings();

  const [confirmClearCache, setConfirmClearCache] = useState(false);
  const [confirmResetAll, setConfirmResetAll] = useState(false);

  const methodSelectId = useId();
  const shafaqSelectId = useId();
  const highLatSelectId = useId();
  const hijriSelectId = useId();

  const confirmedMeta = bundle?.today?.meta;

  const showInstallSection = pwa.canInstallPrompt || (pwa.isIosSafari && !pwa.isStandalone);

  return (
    <div style={{ display: 'grid', gap: 'var(--space-4)' }}>
      <h1 style={{ margin: 0, fontFamily: 'var(--font-serif)', fontSize: '1.7rem' }}>
        Settings
      </h1>

      {/* Calculation Method & Juristic Rules */}
      <section className="card" aria-labelledby="settings-calc-heading">
        <div style={{ display: 'grid', gap: 'var(--space-4)' }}>
          <div>
            <h2 id="settings-calc-heading" style={{ margin: 0, fontSize: '1.1rem' }}>
              Calculation
            </h2>
            {isFetching ? (
              <p className="field-hint" style={{ marginTop: '4px' }}>
                Updating…
              </p>
            ) : confirmedMeta ? (
              <p className="field-hint" style={{ marginTop: '4px' }}>
                Active: {formatDisplayMethodName(confirmedMeta.methodName)} ·{' '}
                {confirmedMeta.school === 'HANAFI' ? 'Hanafi' : 'Standard'}
              </p>
            ) : null}
          </div>

          <div className="field-group">
            <label htmlFor={methodSelectId} className="field-label">
              Calculation Method
            </label>
            <select
              id={methodSelectId}
              className="select"
              value={String(settings.calculationMethod)}
              onChange={(e) => {
                const val = e.target.value;
                setCalculationMethod(
                  val === 'auto' ? 'auto' : (Number(val) as CalculationMethodSetting),
                );
              }}
            >
              <option value="auto">Automatic (Regional Default)</option>
              {CALCULATION_METHODS.map((m) => (
                <option key={m.id} value={String(m.id)}>
                  {m.name}
                </option>
              ))}
            </select>
          </div>

          {settings.calculationMethod === 15 && (
            <div className="field-group">
              <label htmlFor={shafaqSelectId} className="field-label">
                Shafaq
              </label>
              <select
                id={shafaqSelectId}
                className="select"
                value={settings.shafaq}
                onChange={(e) => setShafaq(e.target.value as ShafaqOption)}
              >
                {SHAFAQ_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="field-group">
            <span className="field-label">Asr School</span>
            <div className="segmented" role="group" aria-label="Asr juristic school">
              {ASR_SCHOOLS.map((school) => (
                <button
                  key={school.id}
                  type="button"
                  className="segmented-btn"
                  aria-pressed={settings.asrSchool === school.id}
                  onClick={() => setAsrSchool(school.id)}
                >
                  {school.id === 0 ? 'Standard' : 'Hanafi'}
                </button>
              ))}
            </div>
          </div>

          <div className="field-group">
            <label htmlFor={highLatSelectId} className="field-label">
              High-Latitude Adjustment
            </label>
            <select
              id={highLatSelectId}
              className="select"
              value={String(settings.highLatitudeMethod)}
              onChange={(e) => {
                const val = e.target.value;
                setHighLatitudeMethod(
                  val === 'auto' ? 'auto' : (Number(val) as HighLatitudeSetting),
                );
              }}
            >
              {HIGH_LATITUDE_OPTIONS.map((opt) => (
                <option key={String(opt.id)} value={String(opt.id)}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div className="field-group">
            <label htmlFor={hijriSelectId} className="field-label">
              Hijri Date Adjustment
            </label>
            <select
              id={hijriSelectId}
              className="select"
              value={String(settings.hijriOffsetDays)}
              onChange={(e) => setHijriOffsetDays(Number(e.target.value))}
            >
              <option value="-2">-2 days</option>
              <option value="-1">-1 day</option>
              <option value="0">0 days (Default)</option>
              <option value="1">+1 day</option>
              <option value="2">+2 days</option>
            </select>
          </div>
        </div>
      </section>

      {/* Display & Appearance */}
      <section className="card" aria-labelledby="settings-display-heading">
        <div style={{ display: 'grid', gap: 'var(--space-4)' }}>
          <h2 id="settings-display-heading" style={{ margin: 0, fontSize: '1.1rem' }}>
            Display
          </h2>

          <div className="field-group">
            <span className="field-label">Time Format</span>
            <div className="segmented" role="group" aria-label="Time format">
              <button
                type="button"
                className="segmented-btn"
                aria-pressed={settings.timeFormat === '12h'}
                onClick={() => setTimeFormat('12h')}
              >
                12-hour
              </button>
              <button
                type="button"
                className="segmented-btn"
                aria-pressed={settings.timeFormat === '24h'}
                onClick={() => setTimeFormat('24h')}
              >
                24-hour
              </button>
            </div>
          </div>

          <div className="field-group">
            <span className="field-label">Theme</span>
            <div className="segmented" role="group" aria-label="Color theme">
              {(['system', 'light', 'dark'] as const).map((themeOption) => {
                const label =
                  themeOption === 'system'
                    ? 'System'
                    : themeOption === 'light'
                      ? 'Light'
                      : 'Dark';
                return (
                  <button
                    key={themeOption}
                    type="button"
                    className="segmented-btn"
                    aria-pressed={settings.theme === themeOption}
                    onClick={() => setTheme(themeOption)}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* Local Minute Adjustments */}
      <section className="card" aria-labelledby="settings-offsets-heading">
        <div style={{ display: 'grid', gap: 'var(--space-4)' }}>
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: 'var(--space-2)',
            }}
          >
            <div>
              <h2 id="settings-offsets-heading" style={{ margin: 0, fontSize: '1.1rem' }}>
                Mosque Minute Offsets
              </h2>
              <p className="field-hint" style={{ marginTop: '2px' }}>
                Minutes (-60 to +60)
              </p>
            </div>
            {hasAnyPrayerOffset(settings.prayerOffsets) && (
              <button type="button" className="btn btn-secondary" onClick={resetPrayerOffsets}>
                <RotateCcw size={15} aria-hidden="true" />
                <span>Reset</span>
              </button>
            )}
          </div>

          {bundle?.kind === 'error' &&
            hasAnyPrayerOffset(settings.prayerOffsets) &&
            bundle.refreshErrorMessage && (
              <p role="alert" className="status-banner status-banner-error" style={{ margin: 0 }}>
                {bundle.refreshErrorMessage}
              </p>
            )}

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))',
              gap: 'var(--space-3)',
            }}
          >
            {PRAYER_NAMES.map((prayer) => {
              const offsetId = `offset-${prayer.toLowerCase()}`;
              return (
                <div key={prayer} className="field-group">
                  <label htmlFor={offsetId} className="field-label">
                    {prayer}
                  </label>
                  <OffsetNumberInput
                    id={offsetId}
                    prayer={prayer}
                    committedValue={settings.prayerOffsets[prayer]}
                    onCommit={setPrayerOffset}
                  />
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Install App (only shown when native prompt or iOS Safari is available) */}
      {showInstallSection && (
        <section className="card" aria-labelledby="settings-install-heading">
          <div style={{ display: 'grid', gap: 'var(--space-3)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)' }}>
              <Smartphone size={18} aria-hidden="true" />
              <h2 id="settings-install-heading" style={{ margin: 0, fontSize: '1.1rem' }}>
                Install App
              </h2>
            </div>

            {pwa.canInstallPrompt ? (
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => void pwa.promptInstall()}
              >
                <Download size={16} aria-hidden="true" />
                <span>Install {`Salah Clock`}</span>
              </button>
            ) : (
              <p className="field-hint" style={{ margin: 0 }}>
                On iPhone/iPad Safari: tap <strong>Share</strong> →{' '}
                <strong>Add to Home Screen</strong>.
              </p>
            )}
          </div>
        </section>
      )}

      {/* Local Data & Privacy */}
      <section className="card" aria-labelledby="settings-data-heading">
        <div style={{ display: 'grid', gap: 'var(--space-3)' }}>
          <h2 id="settings-data-heading" style={{ margin: 0, fontSize: '1.1rem' }}>
            Data &amp; Privacy
          </h2>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--space-3)' }}>
            {!confirmClearCache ? (
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setConfirmClearCache(true)}
              >
                <Trash2 size={15} aria-hidden="true" />
                <span>Clear cache</span>
              </button>
            ) : (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--space-2)', alignItems: 'center' }}>
                <button
                  type="button"
                  className="btn btn-danger"
                  onClick={() => {
                    void clearCacheOnly();
                    setConfirmClearCache(false);
                  }}
                >
                  Confirm clear
                </button>
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() => setConfirmClearCache(false)}
                >
                  Cancel
                </button>
              </div>
            )}

            {!confirmResetAll ? (
              <button
                type="button"
                className="btn btn-danger"
                onClick={() => setConfirmResetAll(true)}
              >
                <RotateCcw size={15} aria-hidden="true" />
                <span>Reset all</span>
              </button>
            ) : (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--space-2)', alignItems: 'center' }}>
                <button
                  type="button"
                  className="btn btn-danger"
                  onClick={() => {
                    void resetAllData();
                    setConfirmResetAll(false);
                  }}
                >
                  Confirm reset
                </button>
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() => setConfirmResetAll(false)}
                >
                  Cancel
                </button>
              </div>
            )}
          </div>

          <div style={{ paddingTop: 'var(--space-1)' }}>
            <button type="button" className="btn btn-ghost" onClick={onOpenPrivacy}>
              Privacy &amp; About
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
