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
      style={{ maxWidth: '520px', margin: 'var(--space-4) auto' }}
    >
      <div style={{ display: 'grid', gap: 'var(--space-5)' }}>
        <div style={{ display: 'grid', gap: 'var(--space-2)' }}>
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
            Set your location to load prayer times and Qibla direction.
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
            gap: 'var(--space-1)',
          }}
        >
          <button
            type="button"
            className="btn btn-ghost"
            style={{ width: '100%' }}
            onClick={() => onComplete()}
          >
            <MapPin size={16} aria-hidden="true" />
            <span>Use default: {APP_CONFIG.defaultLocation.displayName}</span>
          </button>
          <p className="field-hint" style={{ textAlign: 'center', margin: 0 }}>
            Default location (not GPS detected)
          </p>
        </div>
      </div>
    </section>
  );
}
