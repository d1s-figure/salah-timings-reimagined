import { MapPin } from 'lucide-react';
import { APP_CONFIG } from '../config/appConfig';
import type { SavedLocation } from '../domain/types';
import { LocationManager } from './LocationManager';

interface OnboardingViewProps {
  onComplete: (location?: SavedLocation) => void;
}

export function OnboardingView({ onComplete }: OnboardingViewProps) {
  return (
    <section
      aria-labelledby="onboarding-title"
      className="card"
      style={{ maxWidth: '580px', margin: 'var(--space-4) auto' }}
    >
      <div style={{ display: 'grid', gap: 'var(--space-5)' }}>
        <div style={{ display: 'grid', gap: 'var(--space-2)' }}>
          <span className="badge badge-neutral" style={{ width: 'fit-content' }}>
            Private · Local-first · No tracking
          </span>
          <h1
            id="onboarding-title"
            style={{
              margin: 0,
              fontFamily: 'var(--font-serif)',
              fontSize: 'clamp(1.7rem, 5vw, 2.2rem)',
              lineHeight: 1.15,
            }}
          >
            Welcome to {APP_CONFIG.appName}
          </h1>
          <p style={{ margin: 0, color: 'var(--text-secondary)' }}>
            Choose how you would like to set your location for accurate prayer timings, local
            timezone countdowns, and Qibla bearing. Location permission is never requested
            automatically.
          </p>
        </div>

        <LocationManager
          showSavedList={false}
          compact
          onLocationSelected={(loc) => onComplete(loc)}
        />

        <div
          style={{
            borderTop: '1px solid var(--border-subtle)',
            paddingTop: 'var(--space-4)',
            display: 'grid',
            gap: 'var(--space-2)',
          }}
        >
          <button
            type="button"
            className="btn btn-ghost"
            style={{ width: '100%' }}
            onClick={() => onComplete()}
          >
            <MapPin size={16} aria-hidden="true" />
            <span>Skip &amp; use default: {APP_CONFIG.defaultLocation.displayName}</span>
          </button>
          <p className="field-hint" style={{ textAlign: 'center' }}>
            Default location ({APP_CONFIG.defaultLocation.latitude.toFixed(4)}°,{' '}
            {APP_CONFIG.defaultLocation.longitude.toFixed(4)}°) — not GPS detected. You can change
            it anytime.
          </p>
        </div>
      </div>
    </section>
  );
}
