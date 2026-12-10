import { useId, useState } from 'react';
import {
  Bell,
  Download,
  MapPin,
  RotateCcw,
  Smartphone,
  Trash2,
} from 'lucide-react';
import {
  ASR_SCHOOLS,
  CALCULATION_METHODS,
  HIGH_LATITUDE_OPTIONS,
  SHAFAQ_OPTIONS,
  getAsrSchoolLabel,
} from '../domain/methods';
import {
  OBLIGATORY_PRAYER_NAMES,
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
  onOpenLocationDialog: () => void;
  onOpenPrivacy: () => void;
}

export function SettingsView({
  bundle,
  isFetching,
  pwa,
  onOpenLocationDialog,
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
    setReminders,
    clearCacheOnly,
    resetAllData,
    showToast,
  } = useSettings();

  const [confirmClearCache, setConfirmClearCache] = useState(false);
  const [confirmResetAll, setConfirmResetAll] = useState(false);

  const methodSelectId = useId();
  const shafaqSelectId = useId();
  const highLatSelectId = useId();
  const hijriSelectId = useId();
  const leadSelectId = useId();

  const confirmedMeta = bundle?.today?.meta;
  const notificationSupported = typeof window !== 'undefined' && 'Notification' in window;
  const [notificationPermission, setNotificationPermission] = useState<string>(() =>
    notificationSupported ? Notification.permission : 'unsupported',
  );

  const handleToggleReminders = async (enabled: boolean) => {
    if (!enabled) {
      setReminders((prev) => ({ ...prev, enabled: false }));
      return;
    }

    if (notificationSupported && Notification.permission === 'default') {
      try {
        const perm = await Notification.requestPermission();
        setNotificationPermission(perm);
        if (perm === 'denied') {
          showToast(
            'Browser notifications were denied; in-app visual/audio reminders remain available while the app is open.',
            'warn',
          );
        }
      } catch {
        // Continue with in-app toast reminders
      }
    } else if (notificationSupported) {
      setNotificationPermission(Notification.permission);
    }

    setReminders((prev) => ({ ...prev, enabled: true }));
  };

  return (
    <div style={{ display: 'grid', gap: 'var(--space-5)' }}>
      <header>
        <h1 style={{ margin: 0, fontFamily: 'var(--font-serif)', fontSize: '1.7rem' }}>
          Settings &amp; Methodology
        </h1>
        <p className="field-hint" style={{ marginTop: '4px' }}>
          All preferences are validated and stored strictly on your device.
        </p>
      </header>

      {/* Location Summary */}
      <section className="card" aria-labelledby="settings-location-heading">
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 'var(--space-3)',
          }}
        >
          <div>
            <h2 id="settings-location-heading" style={{ margin: 0, fontSize: '1.15rem' }}>
              Active Location
            </h2>
            <p className="field-hint" style={{ marginTop: '4px' }}>
              <strong>{settings.location.displayName}</strong> ·{' '}
              {settings.location.latitude.toFixed(4)}°, {settings.location.longitude.toFixed(4)}°
              {settings.location.timezone ? ` · ${settings.location.timezone}` : ''}
            </p>
          </div>
          <button type="button" className="btn btn-secondary" onClick={onOpenLocationDialog}>
            <MapPin size={16} aria-hidden="true" />
            <span>Manage locations</span>
          </button>
        </div>
      </section>

      {/* Calculation Method & Juristic Rules */}
      <section className="card" aria-labelledby="settings-calc-heading">
        <div style={{ display: 'grid', gap: 'var(--space-4)' }}>
          <div>
            <h2 id="settings-calc-heading" style={{ margin: 0, fontSize: '1.15rem' }}>
              Prayer Calculation Methodology
            </h2>
            <p className="field-hint" style={{ marginTop: '4px' }}>
              {isFetching
                ? 'Confirming updated calculation settings with provider…'
                : confirmedMeta
                  ? `Confirmed active in current schedule: ${confirmedMeta.methodName} (ID #${confirmedMeta.methodId}), ${getAsrSchoolLabel(confirmedMeta.school)}.`
                  : 'Provider confirmation will appear once timings are loaded.'}
            </p>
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
              <option value="auto">Automatic (Provider regional default)</option>
              {CALCULATION_METHODS.map((m) => (
                <option key={m.id} value={String(m.id)}>
                  {m.name} (ID {m.id})
                </option>
              ))}
            </select>
            <p className="field-hint">
              Automatic omits the method parameter so the provider selects its regional authority.
            </p>
          </div>

          {settings.calculationMethod === 15 && (
            <div className="field-group">
              <label htmlFor={shafaqSelectId} className="field-label">
                Shafaq (Moonsighting Committee Twilight)
              </label>
              <select
                id={shafaqSelectId}
                className="select"
                value={settings.shafaq}
                onChange={(e) => setShafaq(e.target.value as ShafaqOption)}
              >
                {SHAFAQ_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label} — {opt.detail}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="field-group">
            <span className="field-label">Asr Juristic School</span>
            <div className="segmented" role="group" aria-label="Asr juristic school">
              {ASR_SCHOOLS.map((school) => (
                <button
                  key={school.id}
                  type="button"
                  className="segmented-btn"
                  aria-pressed={settings.asrSchool === school.id}
                  onClick={() => setAsrSchool(school.id)}
                >
                  {school.label}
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
                  {opt.label} — {opt.detail}
                </option>
              ))}
            </select>
          </div>

          <div className="field-group">
            <label htmlFor={hijriSelectId} className="field-label">
              Hijri Date Display Adjustment
            </label>
            <select
              id={hijriSelectId}
              className="select"
              value={String(settings.hijriOffsetDays)}
              onChange={(e) => setHijriOffsetDays(Number(e.target.value))}
            >
              <option value="-2">-2 days (Mathematical)</option>
              <option value="-1">-1 day (Mathematical)</option>
              <option value="0">0 days (Default HJCoSA)</option>
              <option value="1">+1 day (Mathematical)</option>
              <option value="2">+2 days (Mathematical)</option>
            </select>
            <p className="field-hint">
              Non-zero adjustments request the provider’s mathematical Hijri offset to align with
              local moon sighting announcements.
            </p>
          </div>
        </div>
      </section>

      {/* Display & Appearance */}
      <section className="card" aria-labelledby="settings-display-heading">
        <div style={{ display: 'grid', gap: 'var(--space-4)' }}>
          <h2 id="settings-display-heading" style={{ margin: 0, fontSize: '1.15rem' }}>
            Display &amp; Appearance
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
                12-hour (AM / PM)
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
            <p className="field-hint">
              Animations automatically respect your operating system’s reduced-motion setting.
            </p>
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
              <h2 id="settings-offsets-heading" style={{ margin: 0, fontSize: '1.15rem' }}>
                Local Mosque Minute Adjustments
              </h2>
              <p className="field-hint" style={{ marginTop: '4px' }}>
                Fine-tune individual times (-60 to +60 min). Applied consistently to Today,
                countdowns, Night &amp; Tahajjud, Calendar, and exports.
              </p>
            </div>
            {hasAnyPrayerOffset(settings.prayerOffsets) && (
              <button type="button" className="btn btn-secondary" onClick={resetPrayerOffsets}>
                <RotateCcw size={15} aria-hidden="true" />
                <span>Reset offsets</span>
              </button>
            )}
          </div>

          {bundle?.kind === 'error' && hasAnyPrayerOffset(settings.prayerOffsets) && bundle.refreshErrorMessage && (
            <p role="alert" className="status-banner status-banner-error" style={{ margin: 0 }}>
              {bundle.refreshErrorMessage}
            </p>
          )}

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
              gap: 'var(--space-3)',
            }}
          >
            {PRAYER_NAMES.map((prayer) => {
              const offsetId = `offset-${prayer.toLowerCase()}`;
              return (
                <div key={prayer} className="field-group">
                  <label htmlFor={offsetId} className="field-label">
                    {prayer} (min)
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

      {/* In-App Reminders (Truthful PWA scope) */}
      <section className="card" aria-labelledby="settings-reminders-heading">
        <div style={{ display: 'grid', gap: 'var(--space-4)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)' }}>
            <Bell size={19} aria-hidden="true" />
            <h2 id="settings-reminders-heading" style={{ margin: 0, fontSize: '1.15rem' }}>
              In-App Reminders
            </h2>
          </div>

          <p className="field-hint" style={{ margin: 0 }}>
            <strong>Platform honesty:</strong> As a web app, reminders run only while Salah Timings
            is open and active in your browser. Standard web apps cannot guarantee exact OS alarms
            after the app is closed.
          </p>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--space-3)', alignItems: 'center' }}>
            <button
              type="button"
              className={`btn ${settings.reminders.enabled ? 'btn-primary' : 'btn-secondary'}`}
              aria-pressed={settings.reminders.enabled}
              onClick={() => void handleToggleReminders(!settings.reminders.enabled)}
            >
              {settings.reminders.enabled ? 'In-app reminders enabled' : 'Enable in-app reminders'}
            </button>

            <span className="badge badge-neutral">
              Browser notification permission:{' '}
              {notificationSupported ? notificationPermission : 'unsupported'}
            </span>
          </div>

          {settings.reminders.enabled && (
            <div style={{ display: 'grid', gap: 'var(--space-3)' }}>
              <div className="field-group" style={{ maxWidth: '280px' }}>
                <label htmlFor={leadSelectId} className="field-label">
                  Remind me
                </label>
                <select
                  id={leadSelectId}
                  className="select"
                  value={String(settings.reminders.leadMinutes)}
                  onChange={(e) =>
                    setReminders((prev) => ({ ...prev, leadMinutes: Number(e.target.value) }))
                  }
                >
                  <option value="0">At prayer time</option>
                  <option value="5">5 minutes before</option>
                  <option value="10">10 minutes before</option>
                  <option value="15">15 minutes before</option>
                </select>
              </div>

              <label
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 'var(--space-2)',
                  minHeight: 'var(--touch-target)',
                  cursor: 'pointer',
                }}
              >
                <input
                  type="checkbox"
                  checked={settings.reminders.soundEnabled}
                  onChange={(e) =>
                    setReminders((prev) => ({ ...prev, soundEnabled: e.target.checked }))
                  }
                />
                <span>Play gentle tone chime when reminder triggers</span>
              </label>

              <fieldset
                style={{
                  border: '1px solid var(--border-subtle)',
                  borderRadius: 'var(--radius-md)',
                  padding: 'var(--space-3)',
                  margin: 0,
                }}
              >
                <legend className="field-label" style={{ padding: '0 6px' }}>
                  Prayers to remind
                </legend>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--space-4)' }}>
                  {OBLIGATORY_PRAYER_NAMES.map((prayer) => (
                    <label
                      key={prayer}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 'var(--space-2)',
                        minHeight: 'var(--touch-target)',
                        cursor: 'pointer',
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={settings.reminders.prayers[prayer]}
                        onChange={(e) =>
                          setReminders((prev) => ({
                            ...prev,
                            prayers: { ...prev.prayers, [prayer]: e.target.checked },
                          }))
                        }
                      />
                      <span>{prayer}</span>
                    </label>
                  ))}
                </div>
              </fieldset>
            </div>
          )}
        </div>
      </section>

      {/* PWA Installation Guidance */}
      <section className="card" aria-labelledby="settings-install-heading">
        <div style={{ display: 'grid', gap: 'var(--space-3)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)' }}>
            <Smartphone size={19} aria-hidden="true" />
            <h2 id="settings-install-heading" style={{ margin: 0, fontSize: '1.15rem' }}>
              Install as Offline App (PWA)
            </h2>
          </div>

          {pwa.isStandalone ? (
            <p className="field-hint" style={{ margin: 0 }}>
              Salah Timings is currently running in installed standalone mode. Previously loaded
              timings work offline.
            </p>
          ) : pwa.canInstallPrompt ? (
            <div>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => void pwa.promptInstall()}
              >
                <Download size={16} aria-hidden="true" />
                <span>Install Salah Timings</span>
              </button>
            </div>
          ) : pwa.isIosSafari ? (
            <p className="field-hint" style={{ margin: 0 }}>
              <strong>On iPhone / iPad Safari:</strong> Tap the <strong>Share</strong> icon in the
              Safari toolbar, then choose <strong>Add to Home Screen</strong>. (iOS Safari does not
              support Android-style automatic install prompts.)
            </p>
          ) : (
            <p className="field-hint" style={{ margin: 0 }}>
              Install prompt is managed by your browser when supported (e.g., use your browser’s
              menu → <strong>Install app</strong> / <strong>Add to Home Screen</strong>).
            </p>
          )}
        </div>
      </section>

      {/* Cache & Local Data Controls */}
      <section className="card" aria-labelledby="settings-data-heading">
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
              <h2 id="settings-data-heading" style={{ margin: 0, fontSize: '1.15rem' }}>
                Local Data &amp; Cache Management
              </h2>
              <p className="field-hint" style={{ marginTop: '4px' }}>
                Clear cached schedules without losing your saved cities, or reset everything.
              </p>
            </div>
            <button type="button" className="btn btn-ghost" onClick={onOpenPrivacy}>
              Privacy &amp; About
            </button>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--space-3)' }}>
            {!confirmClearCache ? (
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setConfirmClearCache(true)}
              >
                <Trash2 size={15} aria-hidden="true" />
                <span>Clear cached schedules</span>
              </button>
            ) : (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--space-2)', alignItems: 'center' }}>
                <span className="field-hint">Clear cached timings?</span>
                <button
                  type="button"
                  className="btn btn-danger"
                  onClick={() => {
                    void clearCacheOnly();
                    setConfirmClearCache(false);
                  }}
                >
                  Confirm clear cache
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
                <span>Reset all settings &amp; data</span>
              </button>
            ) : (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--space-2)', alignItems: 'center' }}>
                <span className="field-hint">Reset everything to defaults?</span>
                <button
                  type="button"
                  className="btn btn-danger"
                  onClick={() => {
                    void resetAllData();
                    setConfirmResetAll(false);
                  }}
                >
                  Confirm full reset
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
        </div>
      </section>
    </div>
  );
}
