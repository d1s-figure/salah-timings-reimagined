import { useEffect, useState } from 'react';
import { Compass, MapPin, ShieldAlert } from 'lucide-react';
import { calculateQibla } from '../domain/qibla';
import { useSettings } from '../state/useSettings';

interface QiblaViewProps {
  onOpenLocationDialog: () => void;
}

type SensorState =
  | { status: 'idle' }
  | { status: 'requesting' }
  | {
      status: 'active';
      headingDeg: number | null;
      isTrueNorthCertain: boolean;
      note: string;
    }
  | { status: 'denied'; message: string }
  | { status: 'unsupported'; message: string };

interface ExtendedOrientationEvent extends DeviceOrientationEvent {
  webkitCompassHeading?: number;
  webkitCompassAccuracy?: number;
}

interface OrientationStatic {
  requestPermission?: () => Promise<'granted' | 'denied'>;
}

export function QiblaView({ onOpenLocationDialog }: QiblaViewProps) {
  const { settings } = useSettings();
  const { location } = settings;
  const qibla = calculateQibla(location.latitude, location.longitude);

  const [sensorState, setSensorState] = useState<SensorState>({ status: 'idle' });

  useEffect(() => {
    if (sensorState.status !== 'active') {
      return;
    }

    let gotValidReading = false;
    let receivedAbsoluteEvent = false;
    const noDataTimer = window.setTimeout(() => {
      if (!gotValidReading) {
        setSensorState({
          status: 'unsupported',
          message:
            'No magnetometer or orientation readings arrived from this device. Use the True North numeric bearing above.',
        });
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
          note: accurate
            ? 'Live magnetic/compass sensor active. Calibration accuracy depends on your device.'
            : 'Device compass reports uncalibrated heading. Rotate device in a figure-8 or rely on True North bearing.',
        });
        return;
      }

      if (typeof ev.alpha === 'number' && Number.isFinite(ev.alpha)) {
        const isAbsolute = fromAbsoluteListener || ev.absolute;
        if (isAbsolute) {
          receivedAbsoluteEvent = true;
        } else if (receivedAbsoluteEvent) {
          // Do not allow non-absolute relative events to overwrite verified absolute readings
          return;
        }

        gotValidReading = true;
        const headingFromAlpha = ((360 - ev.alpha) % 360 + 360) % 360;
        setSensorState({
          status: 'active',
          headingDeg: Math.round(headingFromAlpha * 10) / 10,
          isTrueNorthCertain: isAbsolute,
          note: isAbsolute
            ? 'Absolute device orientation active; verify against visual landmarks when possible.'
            : 'Relative device heading only (not guaranteed True North). Do not treat as an absolute compass without calibration.',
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

  const handleEnableCompass = async () => {
    if (typeof window === 'undefined') return;

    if (!window.isSecureContext) {
      setSensorState({
        status: 'unsupported',
        message:
          'Compass sensors require a secure HTTPS context. Use the numeric True North bearing below.',
      });
      return;
    }

    if (!('DeviceOrientationEvent' in window)) {
      setSensorState({
        status: 'unsupported',
        message: 'Device orientation sensors are unavailable in this browser.',
      });
      return;
    }

    const OrientationCtor = window.DeviceOrientationEvent as unknown as OrientationStatic;
    if (typeof OrientationCtor.requestPermission === 'function') {
      setSensorState({ status: 'requesting' });
      try {
        const result = await OrientationCtor.requestPermission();
        if (result !== 'granted') {
          setSensorState({
            status: 'denied',
            message:
              'Motion & orientation permission was denied. You can continue using the True North bearing.',
          });
          return;
        }
      } catch {
        setSensorState({
          status: 'denied',
          message: 'Unable to obtain motion & orientation permission from this browser.',
        });
        return;
      }
    }

    setSensorState({
      status: 'active',
      headingDeg: null,
      isTrueNorthCertain: false,
      note: 'Listening for device orientation sensors…',
    });
  };

  const activeHeading =
    sensorState.status === 'active' && sensorState.headingDeg !== null
      ? sensorState.headingDeg
      : null;

  // Dial rotates only if we actually have a numeric device heading; otherwise stays fixed to True North!
  const dialRotation = activeHeading !== null ? -activeHeading : 0;
  const qiblaAngle = qibla.bearingDeg ?? 0;

  return (
    <div className="qibla-layout">
      <section className="card" aria-labelledby="qibla-heading">
        <div style={{ display: 'grid', gap: 'var(--space-4)' }}>
          <div>
            <h1
              id="qibla-heading"
              style={{ margin: 0, fontFamily: 'var(--font-serif)', fontSize: '1.65rem' }}
            >
              Qibla Direction
            </h1>
            <p className="field-hint" style={{ marginTop: '4px' }}>
              Calculated locally via spherical great-circle formula from{' '}
              <strong>{location.displayName}</strong> ({location.latitude.toFixed(4)}°,{' '}
              {location.longitude.toFixed(4)}°) to the Kaaba (21.4225° N, 39.8262° E).
            </p>
          </div>

          {!qibla.valid ? (
            <div role="alert" className="status-banner status-banner-error">
              {qibla.error}
            </div>
          ) : qibla.atKaaba ? (
            <div className="hero-countdown-block" style={{ margin: 0 }}>
              <p className="hero-eyebrow">Location status</p>
              <p className="hero-prayer-name">At the Kaaba</p>
              <p className="hero-subline">
                Selected coordinates are directly at Al-Masjid al-Haram in Makkah.
              </p>
            </div>
          ) : qibla.bearingDeg !== null ? (
            <div className="hero-countdown-block" style={{ margin: 0 }}>
              <p className="hero-eyebrow">True North Initial Bearing</p>
              <p className="hero-countdown-digits" style={{ marginBottom: '4px' }}>
                {qibla.bearingDeg.toFixed(1)}° {qibla.cardinal}
              </p>
              <p className="hero-subline">
                Clockwise from True North · Great-circle distance:{' '}
                <strong>{qibla.distanceKm?.toLocaleString()} km</strong>
              </p>
              {qibla.atPole && (
                <p className="field-hint" style={{ marginTop: 'var(--space-2)' }}>
                  Near the geographic {qibla.atPole === 'north' ? 'North' : 'South'} Pole, direction
                  follows the Kaaba meridian ({qibla.bearingDeg}°).
                </p>
              )}
              {qibla.isAntipodal && (
                <p className="field-hint" style={{ marginTop: 'var(--space-2)' }}>
                  Near the antipodal point of Makkah, all great-circle paths share nearly equal
                  distance.
                </p>
              )}
            </div>
          ) : null}

          {/* Sensor Progressive Enhancement */}
          <div style={{ display: 'grid', gap: 'var(--space-3)' }}>
            {sensorState.status !== 'active' ? (
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => void handleEnableCompass()}
                disabled={sensorState.status === 'requesting' || !qibla.valid || qibla.atKaaba}
              >
                <Compass size={17} aria-hidden="true" />
                <span>
                  {sensorState.status === 'requesting'
                    ? 'Requesting compass access…'
                    : 'Enable live device compass (optional)'}
                </span>
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => setSensorState({ status: 'idle' })}
              >
                <span>Disable live compass (return to True North dial)</span>
              </button>
            )}

            {sensorState.status === 'active' && (
              <div
                role="status"
                className={`status-banner ${sensorState.isTrueNorthCertain ? 'status-banner-live' : 'status-banner-warn'}`}
                style={{ marginBottom: 0 }}
              >
                <div>
                  <strong>
                    {activeHeading !== null
                      ? `Device heading: ${activeHeading.toFixed(1)}° (${sensorState.isTrueNorthCertain ? 'Absolute' : 'Uncertain / Relative'})`
                      : 'Waiting for compass reading…'}
                  </strong>
                  <div style={{ fontSize: '0.84rem', marginTop: '2px' }}>{sensorState.note}</div>
                </div>
              </div>
            )}

            {(sensorState.status === 'denied' || sensorState.status === 'unsupported') && (
              <div role="status" className="status-banner status-banner-warn" style={{ marginBottom: 0 }}>
                <span style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)' }}>
                  <ShieldAlert size={17} aria-hidden="true" />
                  <span>{sensorState.message}</span>
                </span>
              </div>
            )}
          </div>

          <button
            type="button"
            className="btn btn-ghost"
            style={{ width: 'fit-content' }}
            onClick={onOpenLocationDialog}
          >
            <MapPin size={16} aria-hidden="true" />
            <span>Change location</span>
          </button>
        </div>
      </section>

      {/* Visual True-North Reference Dial */}
      <section className="card qibla-dial-box" aria-label="Qibla bearing reference diagram">
        <svg
          className="qibla-svg"
          viewBox="0 0 260 260"
          role="img"
          aria-label={
            qibla.bearingDeg !== null
              ? `Bearing dial showing Qibla at ${qibla.bearingDeg.toFixed(1)} degrees clockwise from True North`
              : 'Qibla location indicator at the Kaaba'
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

        <p className="field-hint" style={{ textAlign: 'center', maxWidth: '320px' }}>
          {activeHeading !== null
            ? 'Dial rotates with live sensor heading. Compare against True North (N) and beware nearby magnetic interference.'
            : 'Fixed True-North reference dial. Align N with geographic North (via map or landmark), then face the highlighted Qibla arrow.'}
        </p>
      </section>
    </div>
  );
}
