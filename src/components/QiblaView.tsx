import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertCircle, Compass } from 'lucide-react';
import { calculateQibla, unwrapHeadingDegrees } from '../domain/qibla';
import { useSettings } from '../state/useSettings';
import { QIBLA_CONSENT_STORAGE_KEY } from '../storage/settingsStorage';

type QiblaSensorState =
  | { status: 'needs-permission' }
  | { status: 'requesting' }
  | {
      status: 'active';
      headingDeg: number | null;
      unwrappedHeadingDeg: number | null;
      isTrueNorthCertain: boolean;
    }
  | { status: 'denied' }
  | { status: 'no-sensor' };

interface ExtendedOrientationEvent extends DeviceOrientationEvent {
  webkitCompassHeading?: number;
  webkitCompassAccuracy?: number;
}

interface OrientationStatic {
  requestPermission?: () => Promise<'granted' | 'denied' | 'prompt'>;
}

function getCompassConsentStorage(): Storage | null {
  if (typeof window === 'undefined') {
    return null;
  }
  // iOS Safari clears motion/orientation permission across cold app closes and requires a fresh tap
  if ('DeviceOrientationEvent' in window && typeof navigator !== 'undefined') {
    const ctor = window.DeviceOrientationEvent as unknown as OrientationStatic;
    const isIos =
      /iPhone|iPad|iPod/i.test(navigator.userAgent) ||
      (/Macintosh/i.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
    if (isIos && typeof ctor.requestPermission === 'function') {
      return window.sessionStorage;
    }
  }
  return window.localStorage;
}

function readCompassConsent(): boolean {
  try {
    return getCompassConsentStorage()?.getItem(QIBLA_CONSENT_STORAGE_KEY) === 'granted';
  } catch {
    return false;
  }
}

function writeCompassConsent(granted: boolean): void {
  try {
    const storage = getCompassConsentStorage();
    if (!storage) {
      return;
    }
    if (granted) {
      storage.setItem(QIBLA_CONSENT_STORAGE_KEY, 'granted');
    } else {
      storage.removeItem(QIBLA_CONSENT_STORAGE_KEY);
    }
  } catch {
    // Ignore storage restrictions
  }
}

export function QiblaView() {
  const { settings } = useSettings();
  const { location } = settings;
  const qibla = calculateQibla(location.latitude, location.longitude);

  const [sensorState, setSensorState] = useState<QiblaSensorState>(() => {
    if (typeof window === 'undefined' || !window.isSecureContext || !('DeviceOrientationEvent' in window)) {
      return { status: 'no-sensor' };
    }
    return readCompassConsent()
      ? {
          status: 'active',
          headingDeg: null,
          unwrappedHeadingDeg: null,
          isTrueNorthCertain: false,
        }
      : { status: 'needs-permission' };
  });

  const smoothedVectorRef = useRef<{ sin: number; cos: number } | null>(null);
  const unwrappedRef = useRef<number | null>(null);

  // Track strict absolute orientation events (rejects relative gyro-only devices without a magnetometer)
  useEffect(() => {
    if (sensorState.status !== 'active' || !qibla.valid || qibla.atKaaba) {
      return;
    }

    smoothedVectorRef.current = null;
    unwrappedRef.current = null;

    let gotAbsoluteReading = false;
    const noDataTimer = window.setTimeout(() => {
      if (!gotAbsoluteReading) {
        setSensorState({ status: 'no-sensor' });
      }
    }, 1800);

    const pushSmoothedWebHeading = (rawDeg: number, trueNorthCertain: boolean) => {
      if (!gotAbsoluteReading) {
        gotAbsoluteReading = true;
        window.clearTimeout(noDataTimer);
      }
      const rad = (rawDeg * Math.PI) / 180;
      const sinVal = Math.sin(rad);
      const cosVal = Math.cos(rad);
      const alpha = 0.25;
      if (!smoothedVectorRef.current) {
        smoothedVectorRef.current = { sin: sinVal, cos: cosVal };
      } else {
        smoothedVectorRef.current = {
          sin: alpha * sinVal + (1 - alpha) * smoothedVectorRef.current.sin,
          cos: alpha * cosVal + (1 - alpha) * smoothedVectorRef.current.cos,
        };
      }
      const smoothed =
        ((Math.atan2(smoothedVectorRef.current.sin, smoothedVectorRef.current.cos) * 180) /
          Math.PI +
          360) %
        360;
      const rounded = Math.round(smoothed * 10) / 10;
      const nextUnwrapped = unwrapHeadingDegrees(unwrappedRef.current, rounded);
      unwrappedRef.current = nextUnwrapped;

      setSensorState({
        status: 'active',
        headingDeg: rounded,
        unwrappedHeadingDeg: nextUnwrapped,
        isTrueNorthCertain: trueNorthCertain,
      });
    };

    const handleOrientation = (rawEvent: Event, fromAbsoluteListener: boolean) => {
      const ev = rawEvent as ExtendedOrientationEvent;

      if (typeof ev.webkitCompassHeading === 'number' && Number.isFinite(ev.webkitCompassHeading)) {
        const accurate =
          typeof ev.webkitCompassAccuracy !== 'number' || ev.webkitCompassAccuracy >= 0;
        const normalized = ((ev.webkitCompassHeading % 360) + 360) % 360;
        pushSmoothedWebHeading(normalized, accurate);
        return;
      }

      // Only trust absolute readings backed by a real magnetometer; ignore relative gyro/accel alpha
      if (
        (fromAbsoluteListener || ev.absolute) &&
        typeof ev.alpha === 'number' &&
        Number.isFinite(ev.alpha)
      ) {
        const headingFromAlpha = ((360 - ev.alpha) % 360 + 360) % 360;
        pushSmoothedWebHeading(headingFromAlpha, true);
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
  }, [qibla.atKaaba, qibla.valid, sensorState.status]);

  const handleRequestPermission = useCallback(async () => {
    if (typeof window === 'undefined' || !window.isSecureContext || !('DeviceOrientationEvent' in window)) {
      setSensorState({ status: 'no-sensor' });
      return;
    }
    const OrientationCtor = window.DeviceOrientationEvent as unknown as OrientationStatic;
    if (typeof OrientationCtor.requestPermission === 'function') {
      setSensorState({ status: 'requesting' });
      try {
        const result = await OrientationCtor.requestPermission();
        // Chrome resolves 'prompt' when no iOS modal applies, whereas explicit denial stays denied
        if (result === 'denied') {
          writeCompassConsent(false);
          setSensorState({ status: 'denied' });
          return;
        }
      } catch {
        writeCompassConsent(false);
        setSensorState({ status: 'denied' });
        return;
      }
    }
    writeCompassConsent(true);
    setSensorState({
      status: 'active',
      headingDeg: null,
      unwrappedHeadingDeg: null,
      isTrueNorthCertain: false,
    });
  }, []);

  const handleDeclinePermission = useCallback(() => {
    writeCompassConsent(false);
    setSensorState({ status: 'denied' });
  }, []);

  const activeHeading =
    sensorState.status === 'active' && sensorState.headingDeg !== null
      ? sensorState.headingDeg
      : null;

  const unwrappedHeading =
    sensorState.status === 'active' && sensorState.unwrappedHeadingDeg !== null
      ? sensorState.unwrappedHeadingDeg
      : null;

  const dialRotation = unwrappedHeading !== null ? -unwrappedHeading : 0;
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
                {qibla.distanceKm.toLocaleString()} km to Makkah from {location.name}
              </p>
            )}
          </div>

          {!qibla.valid ? (
            <div role="alert" className="status-banner status-banner-error">
              {qibla.error}
            </div>
          ) : qibla.atKaaba ? (
            <div className="qibla-bearing-block">
              <p className="hero-prayer-name">At the Kaaba</p>
              <p className="hero-subline">Al-Masjid al-Haram, Makkah</p>
            </div>
          ) : qibla.bearingDeg !== null ? (
            <div className="qibla-bearing-block">
              <p className="hero-eyebrow">Bearing from True North</p>
              <p className="hero-countdown-digits">
                {qibla.bearingDeg.toFixed(1)}° {qibla.cardinal}
              </p>
              {sensorState.status === 'active' && activeHeading !== null && (
                <p className="hero-subline">
                  Live heading: {activeHeading.toFixed(0)}°
                  {!sensorState.isTrueNorthCertain
                    ? ' (move phone in a figure-8 to calibrate)'
                    : ''}
                </p>
              )}
            </div>
          ) : null}
        </div>
      </section>

      {/* Compass Display / Sensor Permission / Unavailable State */}
      {qibla.valid && !qibla.atKaaba && (
        <section className="card qibla-dial-box" aria-label="Qibla compass dial">
          {sensorState.status === 'no-sensor' ? (
            <div
              role="status"
              className="status-banner status-banner-warn"
              style={{
                width: '100%',
                textAlign: 'left',
                flexWrap: 'nowrap',
                alignItems: 'flex-start',
                justifyContent: 'flex-start',
                marginBottom: 0,
              }}
            >
              <AlertCircle
                size={18}
                aria-hidden="true"
                style={{ flexShrink: 0, marginTop: '2px' }}
              />
              <span>
                This device does not have a magnetometer (compass) sensor, so the live Qibla compass
                feature is unavailable. Use the True North bearing above for reference.
              </span>
            </div>
          ) : sensorState.status === 'needs-permission' ? (
            <div
              style={{
                display: 'grid',
                gap: 'var(--space-3)',
                justifyItems: 'center',
                textAlign: 'center',
                maxWidth: '340px',
                padding: 'var(--space-4) 0',
              }}
            >
              <Compass size={32} aria-hidden="true" style={{ color: 'var(--accent-teal)' }} />
              <div style={{ display: 'grid', gap: 'var(--space-1)' }}>
                <strong style={{ fontSize: '1.02rem' }}>Allow compass sensor access</strong>
                <p className="field-hint" style={{ margin: 0 }}>
                  Uses your device’s magnetometer sensor while this screen is open to orient toward
                  the Qibla.
                </p>
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--space-2)', justifyContent: 'center' }}>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => void handleRequestPermission()}
                >
                  <Compass size={16} aria-hidden="true" />
                  <span>Allow compass sensor</span>
                </button>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={handleDeclinePermission}
                >
                  Not now
                </button>
              </div>
            </div>
          ) : sensorState.status === 'denied' ? (
            <div
              style={{
                display: 'grid',
                gap: 'var(--space-3)',
                justifyItems: 'center',
                textAlign: 'center',
                maxWidth: '340px',
                padding: 'var(--space-4) 0',
              }}
            >
              <p className="field-hint" style={{ margin: 0 }}>
                Compass sensor access was declined. Allow sensor access to align the live dial with
                your device.
              </p>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => void handleRequestPermission()}
              >
                <Compass size={16} aria-hidden="true" />
                <span>Allow compass sensor</span>
              </button>
            </div>
          ) : sensorState.status === 'requesting' || activeHeading === null ? (
            <p className="field-hint" style={{ margin: 'var(--space-6) 0' }}>
              {sensorState.status === 'requesting'
                ? 'Requesting compass permission…'
                : 'Reading magnetometer sensor…'}
            </p>
          ) : (
            <svg
              className="qibla-svg"
              viewBox="0 0 260 260"
              role="img"
              aria-label={`Qibla bearing ${qiblaAngle.toFixed(1)} degrees clockwise from True North`}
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
              </g>

              {(
                [
                  { label: 'N', baseDeg: 0, fill: 'var(--text-primary)', fontSize: '14', fontWeight: '700' },
                  { label: 'E', baseDeg: 90, fill: 'var(--text-muted)', fontSize: '12', fontWeight: '600' },
                  { label: 'S', baseDeg: 180, fill: 'var(--text-muted)', fontSize: '12', fontWeight: '600' },
                  { label: 'W', baseDeg: 270, fill: 'var(--text-muted)', fontSize: '12', fontWeight: '600' },
                ] as const
              ).map(({ label, baseDeg, fill, fontSize, fontWeight }) => {
                // Orbit labels around the dial center in unrotated SVG space so glyphs remain upright
                const rad = ((baseDeg + dialRotation) * Math.PI) / 180;
                const x = (130 + 102 * Math.sin(rad)).toFixed(2);
                const y = (130 - 102 * Math.cos(rad)).toFixed(2);
                return (
                  <text
                    key={label}
                    x={x}
                    y={y}
                    textAnchor="middle"
                    dominantBaseline="central"
                    fill={fill}
                    fontSize={fontSize}
                    fontWeight={fontWeight}
                  >
                    {label}
                  </text>
                );
              })}

              <circle cx="130" cy="130" r="5" fill="var(--text-primary)" />
            </svg>
          )}
        </section>
      )}
    </div>
  );
}
