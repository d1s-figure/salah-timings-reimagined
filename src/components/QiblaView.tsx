import { useCallback, useEffect, useState } from 'react';
import { Compass } from 'lucide-react';
import { calculateQibla } from '../domain/qibla';
import { useSettings } from '../state/useSettings';

type SensorState =
  | { status: 'idle' }
  | { status: 'needs-gesture' }
  | { status: 'requesting' }
  | {
      status: 'active';
      headingDeg: number | null;
      isTrueNorthCertain: boolean;
    }
  | { status: 'denied' }
  | { status: 'unavailable' };

interface ExtendedOrientationEvent extends DeviceOrientationEvent {
  webkitCompassHeading?: number;
  webkitCompassAccuracy?: number;
}

interface OrientationStatic {
  requestPermission?: () => Promise<'granted' | 'denied' | 'prompt'>;
}

export function QiblaView() {
  const { settings } = useSettings();
  const { location } = settings;
  const qibla = calculateQibla(location.latitude, location.longitude);

  const [sensorState, setSensorState] = useState<SensorState>(() => {
    if (typeof window === 'undefined' || !window.isSecureContext || !('DeviceOrientationEvent' in window)) {
      return { status: 'unavailable' };
    }
    const OrientationCtor = window.DeviceOrientationEvent as unknown as OrientationStatic;
    if (typeof OrientationCtor.requestPermission === 'function') {
      return { status: 'needs-gesture' };
    }
    return { status: 'active', headingDeg: null, isTrueNorthCertain: false };
  });

  useEffect(() => {
    if (sensorState.status !== 'needs-gesture') {
      return;
    }
    if (
      typeof navigator === 'undefined' ||
      !('permissions' in navigator) ||
      typeof navigator.permissions.query !== 'function'
    ) {
      return;
    }
    let cancelled = false;
    void navigator.permissions
      .query({ name: 'accelerometer' as PermissionName })
      .then((res) => {
        if (!cancelled && res.state === 'granted') {
          setSensorState({ status: 'active', headingDeg: null, isTrueNorthCertain: false });
        }
      })
      .catch(() => {
        // Ignore unsupported Permissions API sensor query (e.g., iOS Safari)
      });
    return () => {
      cancelled = true;
    };
  }, [sensorState.status]);

  useEffect(() => {
    if (sensorState.status !== 'active') {
      return;
    }

    let gotValidReading = false;
    let receivedAbsoluteEvent = false;
    const noDataTimer = window.setTimeout(() => {
      if (!gotValidReading) {
        setSensorState({ status: 'unavailable' });
      }
    }, 3000);

    const handleOrientation = (rawEvent: Event, fromAbsoluteListener: boolean) => {
      const ev = rawEvent as ExtendedOrientationEvent;

      if (typeof ev.webkitCompassHeading === 'number' && Number.isFinite(ev.webkitCompassHeading)) {
        gotValidReading = true;
        const accurate =
          typeof ev.webkitCompassAccuracy !== 'number' || ev.webkitCompassAccuracy >= 0;
        const normalized = ((ev.webkitCompassHeading % 360) + 360) % 360;
        setSensorState({
          status: 'active',
          headingDeg: Math.round(normalized * 10) / 10,
          isTrueNorthCertain: accurate,
        });
        return;
      }

      if (typeof ev.alpha === 'number' && Number.isFinite(ev.alpha)) {
        const isAbsolute = fromAbsoluteListener || ev.absolute;
        if (isAbsolute) {
          receivedAbsoluteEvent = true;
        } else if (receivedAbsoluteEvent) {
          return;
        }

        gotValidReading = true;
        const headingFromAlpha = ((360 - ev.alpha) % 360 + 360) % 360;
        setSensorState({
          status: 'active',
          headingDeg: Math.round(headingFromAlpha * 10) / 10,
          isTrueNorthCertain: isAbsolute,
        });
      }
    };

    const onAbsolute = (e: Event) => {
      handleOrientation(e, true);
    };
    const onRelative = (e: Event) => {
      handleOrientation(e, false);
    };

    window.addEventListener('deviceorientationabsolute', onAbsolute);
    window.addEventListener('deviceorientation', onRelative);

    return () => {
      window.clearTimeout(noDataTimer);
      window.removeEventListener('deviceorientationabsolute', onAbsolute);
      window.removeEventListener('deviceorientation', onRelative);
    };
  }, [sensorState.status]);

  const handleRequestPermission = useCallback(async () => {
    if (typeof window === 'undefined' || !('DeviceOrientationEvent' in window)) {
      setSensorState({ status: 'unavailable' });
      return;
    }
    const OrientationCtor = window.DeviceOrientationEvent as unknown as OrientationStatic;
    if (typeof OrientationCtor.requestPermission === 'function') {
      setSensorState({ status: 'requesting' });
      try {
        const result = await OrientationCtor.requestPermission();
        if (result === 'denied') {
          setSensorState({ status: 'denied' });
          return;
        }
        if (result !== 'granted') {
          setSensorState({ status: 'needs-gesture' });
          return;
        }
      } catch {
        setSensorState({ status: 'denied' });
        return;
      }
    }
    setSensorState({ status: 'active', headingDeg: null, isTrueNorthCertain: false });
  }, []);

  const activeHeading =
    sensorState.status === 'active' && sensorState.headingDeg !== null
      ? sensorState.headingDeg
      : null;

  const dialRotation = activeHeading !== null ? -activeHeading : 0;
  const qiblaAngle = qibla.bearingDeg ?? 0;

  return (
    <div className="qibla-layout">
      <section className="card" aria-labelledby="qibla-heading">
        <div style={{ display: 'grid', gap: 'var(--space-3)' }}>
          <div>
            <h1
              id="qibla-heading"
              style={{ margin: 0, fontFamily: 'var(--font-serif)', fontSize: '1.65rem' }}
            >
              Qibla Direction
            </h1>
            {qibla.distanceKm !== null && !qibla.atKaaba && (
              <p className="field-hint" style={{ marginTop: '4px' }}>
                {qibla.distanceKm.toLocaleString()} km to Makkah
              </p>
            )}
          </div>

          {!qibla.valid ? (
            <div role="alert" className="status-banner status-banner-error">
              {qibla.error}
            </div>
          ) : qibla.atKaaba ? (
            <div className="hero-countdown-block" style={{ margin: 0, borderBottom: 0 }}>
              <p className="hero-prayer-name">At the Kaaba</p>
              <p className="hero-subline">Al-Masjid al-Haram, Makkah</p>
            </div>
          ) : qibla.bearingDeg !== null ? (
            <div className="hero-countdown-block" style={{ margin: 0, borderBottom: 0 }}>
              <p className="hero-eyebrow">Bearing from True North</p>
              <p className="hero-countdown-digits" style={{ marginBottom: '4px' }}>
                {qibla.bearingDeg.toFixed(1)}° {qibla.cardinal}
              </p>
              {sensorState.status === 'active' && sensorState.headingDeg !== null && (
                <p className="hero-subline">
                  Live heading: {sensorState.headingDeg.toFixed(0)}°
                  {!sensorState.isTrueNorthCertain ? ' (uncalibrated)' : ''}
                </p>
              )}
            </div>
          ) : null}

          {sensorState.status === 'requesting' && (
            <p className="field-hint">Requesting compass permission…</p>
          )}

          {sensorState.status === 'denied' && (
            <p className="field-hint">
              Compass access denied; showing fixed True North bearing.
            </p>
          )}
        </div>
      </section>

      {/* Compass Reference Dial */}
      <section className="card qibla-dial-box" aria-label="Qibla compass dial">
        <svg
          className="qibla-svg"
          viewBox="0 0 260 260"
          role="img"
          aria-label={
            qibla.bearingDeg !== null
              ? `Qibla bearing ${qibla.bearingDeg.toFixed(1)} degrees clockwise from True North`
              : 'At the Kaaba'
          }
        >
          <g transform={`rotate(${dialRotation} 130 130)`}>
            <circle
              cx="130"
              cy="130"
              r="112"
              fill="none"
              stroke="var(--border-strong)"
              strokeWidth="2"
            />
            <circle
              cx="130"
              cy="130"
              r="86"
              fill="none"
              stroke="var(--border-subtle)"
              strokeWidth="1"
              strokeDasharray="4 4"
            />
            <text
              x="130"
              y="32"
              textAnchor="middle"
              fill="var(--text-primary)"
              fontSize="14"
              fontWeight="700"
            >
              N
            </text>
            <text
              x="232"
              y="135"
              textAnchor="middle"
              fill="var(--text-muted)"
              fontSize="12"
              fontWeight="600"
            >
              E
            </text>
            <text
              x="130"
              y="240"
              textAnchor="middle"
              fill="var(--text-muted)"
              fontSize="12"
              fontWeight="600"
            >
              S
            </text>
            <text
              x="28"
              y="135"
              textAnchor="middle"
              fill="var(--text-muted)"
              fontSize="12"
              fontWeight="600"
            >
              W
            </text>

            {qibla.bearingDeg !== null && (
              <g transform={`rotate(${qiblaAngle} 130 130)`}>
                <line
                  x1="130"
                  y1="130"
                  x2="130"
                  y2="46"
                  stroke="var(--accent-teal)"
                  strokeWidth="4"
                  strokeLinecap="round"
                />
                <polygon points="130,36 121,54 139,54" fill="var(--accent-teal)" />
                <rect
                  x="122"
                  y="112"
                  width="16"
                  height="16"
                  rx="3"
                  fill="var(--text-primary)"
                  stroke="var(--accent-teal)"
                  strokeWidth="2"
                />
              </g>
            )}
          </g>

          <circle cx="130" cy="130" r="5" fill="var(--text-primary)" />
        </svg>

        {sensorState.status === 'needs-gesture' && qibla.valid && !qibla.atKaaba && (
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => void handleRequestPermission()}
          >
            <Compass size={16} aria-hidden="true" />
            <span>Tap to start live compass</span>
          </button>
        )}
      </section>
    </div>
  );
}
