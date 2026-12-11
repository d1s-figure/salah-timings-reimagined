import { APP_CONFIG } from '../config/appConfig';

const EARTH_RADIUS_KM = 6371.0088;
const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;
const KAABA_AT_PROXIMITY_THRESHOLD_DEG = 0.0001;
const POLE_THRESHOLD_DEG = 89.9999;

const CARDINAL_LABELS = [
  'N',
  'NNE',
  'NE',
  'ENE',
  'E',
  'ESE',
  'SE',
  'SSE',
  'S',
  'SSW',
  'SW',
  'WSW',
  'W',
  'WNW',
  'NW',
  'NNW',
] as const;

export interface QiblaResult {
  valid: boolean;
  error?: string;
  bearingDeg: number | null;
  cardinal: string | null;
  distanceKm: number | null;
  atKaaba: boolean;
  atPole: 'north' | 'south' | null;
  isAntipodal: boolean;
}

export function isValidCoordinates(latitude: number, longitude: number): boolean {
  return (
    Number.isFinite(latitude) &&
    Number.isFinite(longitude) &&
    latitude >= -90 &&
    latitude <= 90 &&
    longitude >= -180 &&
    longitude <= 180
  );
}

export function getCardinalDirection(bearingDeg: number): string {
  const normalized = ((bearingDeg % 360) + 360) % 360;
  const index = Math.round(normalized / 22.5) % 16;
  return CARDINAL_LABELS[index] ?? 'N';
}

/**
 * Calculates the initial great-circle bearing (degrees clockwise from true North)
 * and Haversine surface distance (km) from (latitude, longitude) to the Kaaba.
 */
export function calculateQibla(latitude: number, longitude: number): QiblaResult {
  if (!isValidCoordinates(latitude, longitude)) {
    return {
      valid: false,
      error: 'Coordinates must be finite with latitude in [-90, 90] and longitude in [-180, 180].',
      bearingDeg: null,
      cardinal: null,
      distanceKm: null,
      atKaaba: false,
      atPole: null,
      isAntipodal: false,
    };
  }

  const kaabaLat = APP_CONFIG.kaaba.latitude;
  const kaabaLon = APP_CONFIG.kaaba.longitude;

  const latDiff = Math.abs(latitude - kaabaLat);
  const lonDiff = Math.abs(normalizeLonDiff(longitude - kaabaLon));
  if (latDiff < KAABA_AT_PROXIMITY_THRESHOLD_DEG && lonDiff < KAABA_AT_PROXIMITY_THRESHOLD_DEG) {
    return {
      valid: true,
      bearingDeg: null,
      cardinal: null,
      distanceKm: 0,
      atKaaba: true,
      atPole: null,
      isAntipodal: false,
    };
  }

  const distanceKm = haversineDistanceKm(latitude, longitude, kaabaLat, kaabaLon);

  if (latitude >= POLE_THRESHOLD_DEG) {
    return {
      valid: true,
      bearingDeg: 180,
      cardinal: 'S',
      distanceKm,
      atKaaba: false,
      atPole: 'north',
      isAntipodal: false,
    };
  }

  if (latitude <= -POLE_THRESHOLD_DEG) {
    return {
      valid: true,
      bearingDeg: 0,
      cardinal: 'N',
      distanceKm,
      atKaaba: false,
      atPole: 'south',
      isAntipodal: false,
    };
  }

  const antipodeLat = -kaabaLat;
  const antipodeLon = kaabaLon - 180;
  const isAntipodal =
    Math.abs(latitude - antipodeLat) < 0.001 &&
    Math.abs(normalizeLonDiff(longitude - antipodeLon)) < 0.001;

  const phi1 = latitude * DEG_TO_RAD;
  const phi2 = kaabaLat * DEG_TO_RAD;
  const deltaLambda = (kaabaLon - longitude) * DEG_TO_RAD;

  const y = Math.sin(deltaLambda) * Math.cos(phi2);
  const x =
    Math.cos(phi1) * Math.sin(phi2) -
    Math.sin(phi1) * Math.cos(phi2) * Math.cos(deltaLambda);

  const rawBearing = Math.atan2(y, x) * RAD_TO_DEG;
  const bearingDeg = ((rawBearing % 360) + 360) % 360;
  const roundedBearing = Math.round(bearingDeg * 10) / 10;
  const normalizedRounded = roundedBearing >= 360 ? 0 : roundedBearing;

  return {
    valid: true,
    bearingDeg: normalizedRounded,
    cardinal: getCardinalDirection(normalizedRounded),
    distanceKm: Math.round(distanceKm),
    atKaaba: false,
    atPole: null,
    isAntipodal,
  };
}

function normalizeLonDiff(diff: number): number {
  let d = ((diff + 180) % 360 + 360) % 360 - 180;
  if (d === -180) d = 180;
  return d;
}

function haversineDistanceKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const phi1 = lat1 * DEG_TO_RAD;
  const phi2 = lat2 * DEG_TO_RAD;
  const dPhi = (lat2 - lat1) * DEG_TO_RAD;
  const dLambda = (lon2 - lon1) * DEG_TO_RAD;

  const a =
    Math.sin(dPhi / 2) * Math.sin(dPhi / 2) +
    Math.cos(phi1) * Math.cos(phi2) * Math.sin(dLambda / 2) * Math.sin(dLambda / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return EARTH_RADIUS_KM * c;
}

/**
 * Unwraps heading transitions across 0°/360° so compass rotation moves smoothly
 * along the shortest arc without jumping backwards.
 */
export function unwrapHeadingDegrees(prevUnwrapped: number | null, nextHeadingDeg: number): number {
  const normalized = ((nextHeadingDeg % 360) + 360) % 360;
  if (prevUnwrapped === null) {
    return normalized;
  }
  const prevNormalized = ((prevUnwrapped % 360) + 360) % 360;
  let delta = normalized - prevNormalized;
  if (delta > 180) {
    delta -= 360;
  } else if (delta < -180) {
    delta += 360;
  }
  return prevUnwrapped + delta;
}
