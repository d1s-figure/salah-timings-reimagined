import { ShieldCheck } from 'lucide-react';
import { APP_CONFIG } from '../config/appConfig';

interface PrivacyAboutViewProps {
  onOpenSettings: () => void;
}

export function PrivacyAboutView({ onOpenSettings }: PrivacyAboutViewProps) {
  return (
    <div style={{ display: 'grid', gap: 'var(--space-5)' }}>
      <section className="card" aria-labelledby="privacy-heading">
        <div style={{ display: 'grid', gap: 'var(--space-4)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)' }}>
            <ShieldCheck size={22} aria-hidden="true" />
            <h1 id="privacy-heading" style={{ margin: 0, fontFamily: 'var(--font-serif)', fontSize: '1.7rem' }}>
              Privacy, Methodology &amp; About
            </h1>
          </div>

          <div>
            <h2 style={{ margin: '0 0 var(--space-2)', fontSize: '1.1rem' }}>
              What stays on your device
            </h2>
            <p style={{ margin: 0, color: 'var(--text-secondary)' }}>
              {APP_CONFIG.appName} has no user accounts, no advertising, no third-party analytics,
              and no behavioral tracking. Your preferences, saved locations, local prayer offsets,
              and cached prayer schedules are stored exclusively in your browser’s local storage and
              IndexedDB database.
            </p>
          </div>

          <div>
            <h2 style={{ margin: '0 0 var(--space-2)', fontSize: '1.1rem' }}>
              Network requests made by the app
            </h2>
            <ul style={{ margin: 0, paddingLeft: '1.25rem', color: 'var(--text-secondary)', display: 'grid', gap: 'var(--space-2)' }}>
              <li>
                <strong>Prayer schedules ({APP_CONFIG.api.aladhanBaseUrl}):</strong> Receives your
                selected coordinates (latitude/longitude), Gregorian date/month, and chosen
                calculation settings to compute prayer times. Like any HTTPS request, the provider
                can see your IP address.
              </li>
              <li>
                <strong>
                  City search &amp; reverse lookup (
                  {APP_CONFIG.api.customGeocoderUrl ?? APP_CONFIG.api.nominatimBaseUrl}):
                </strong>{' '}
                Only called when you explicitly submit a city search or request GPS reverse lookup.
                Search queries are cached locally and rate-limited (never sent keystroke-by-keystroke).
              </li>
              <li>
                <strong>Qibla bearing:</strong> Computed 100% locally in your browser using
                spherical trigonometry. No network request is made for Qibla calculation.
              </li>
            </ul>
          </div>

          <div>
            <h2 style={{ margin: '0 0 var(--space-2)', fontSize: '1.1rem' }}>
              Calculation accuracy &amp; platform honesty
            </h2>
            <p style={{ margin: 0, color: 'var(--text-secondary)' }}>
              Astronomical calculations can differ from local mosque timetables due to local moon
              sightings, precautionary buffers, or regional authority rulings. Always verify against
              your local mosque when possible. Additionally, browser reminders operate only while the
              app is open and active; standard web apps cannot guarantee closed-app background alarms.
            </p>
          </div>

          <div>
            <h2 style={{ margin: '0 0 var(--space-2)', fontSize: '1.1rem' }}>
              Data sources &amp; open-source attributions
            </h2>
            <ul style={{ margin: 0, paddingLeft: '1.25rem', color: 'var(--text-secondary)', display: 'grid', gap: 'var(--space-2)' }}>
              <li>
                Prayer time calculations:{' '}
                <a href={APP_CONFIG.links.aladhan} target="_blank" rel="noopener noreferrer">
                  AlAdhan Prayer Times API
                </a>
              </li>
              <li>
                City search &amp; geocoding data:{' '}
                <a href={APP_CONFIG.links.osmCopyright} target="_blank" rel="noopener noreferrer">
                  OpenStreetMap contributors (ODbL 1.0)
                </a>{' '}
                via Nominatim (
                <a href={APP_CONFIG.links.nominatimPolicy} target="_blank" rel="noopener noreferrer">
                  usage policy
                </a>
                )
              </li>
              <li>
                Self-hosted typography: Newsreader, Plus Jakarta Sans, and JetBrains Mono via
                Fontsource (SIL Open Font License 1.1)
              </li>
              <li>Icons: Lucide Icons (ISC License) &amp; original {APP_CONFIG.appName} SVG mark</li>
            </ul>
          </div>

          <div>
            <button type="button" className="btn btn-secondary" onClick={onOpenSettings}>
              Manage data &amp; reset settings
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
