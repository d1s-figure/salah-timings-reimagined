import { ShieldCheck } from 'lucide-react';
import { APP_CONFIG } from '../config/appConfig';

interface PrivacyAboutViewProps {
  onOpenSettings: () => void;
}

export function PrivacyAboutView({ onOpenSettings }: PrivacyAboutViewProps) {
  return (
    <section className="card" aria-labelledby="privacy-heading">
      <div style={{ display: 'grid', gap: 'var(--space-4)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)' }}>
          <ShieldCheck size={20} aria-hidden="true" />
          <h1 id="privacy-heading" style={{ margin: 0, fontFamily: 'var(--font-serif)', fontSize: '1.65rem' }}>
            Privacy &amp; About
          </h1>
        </div>

        <p style={{ margin: 0, color: 'var(--text-secondary)' }}>
          {APP_CONFIG.appName} has no accounts, ads, or trackers. Settings, saved cities, and cached
          schedules stay on your device.
        </p>

        <ul style={{ margin: 0, paddingLeft: '1.25rem', color: 'var(--text-secondary)', display: 'grid', gap: 'var(--space-2)' }}>
          <li>
            <strong>Prayer schedules:</strong> Fetched from{' '}
            <a href={APP_CONFIG.links.aladhan} target="_blank" rel="noopener noreferrer">
              AlAdhan API
            </a>{' '}
            (with{' '}
            <a href={APP_CONFIG.links.ummahApi} target="_blank" rel="noopener noreferrer">
              UmmahAPI
            </a>{' '}
            and on-device astronomical calculation fallback) using your selected coordinates, date,
            and calculation method.
          </li>
          <li>
            <strong>City search &amp; GPS lookup:</strong> City autocomplete uses{' '}
            <a href={APP_CONFIG.links.openMeteo} target="_blank" rel="noopener noreferrer">
              Open-Meteo Geocoding API
            </a>{' '}
            (GeoNames, CC BY 4.0); GPS coordinate lookup uses{' '}
            <a href={APP_CONFIG.links.osmCopyright} target="_blank" rel="noopener noreferrer">
              OpenStreetMap Nominatim
            </a>{' '}
            (ODbL 1.0) and caches locally.
          </li>
          <li>
            <strong>Qibla:</strong> Calculated 100% locally on your device.
          </li>
          <li>
            <strong>Accuracy:</strong> Timings are astronomical estimates; follow your local mosque
            where different.
          </li>
        </ul>

        <div>
          <button type="button" className="btn btn-secondary" onClick={onOpenSettings}>
            Back to Settings
          </button>
        </div>
      </div>
    </section>
  );
}
