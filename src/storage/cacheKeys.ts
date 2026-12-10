import type { ScheduleQueryParams } from '../domain/types';

function formatCoord(value: number): string {
  return value.toFixed(4);
}

export function buildSettingsSignature(params: Omit<ScheduleQueryParams, 'latitude' | 'longitude'>): string {
  const shafaqPart = params.calculationMethod === 15 ? params.shafaq : 'na';
  return [
    `m:${params.calculationMethod}`,
    `sh:${shafaqPart}`,
    `sc:${params.asrSchool}`,
    `hl:${params.highLatitudeMethod}`,
    `ho:${params.hijriOffsetDays}`,
  ].join('|');
}

export function buildDailyCacheKey(dateKey: string, params: ScheduleQueryParams): string {
  return [
    'day',
    `${formatCoord(params.latitude)},${formatCoord(params.longitude)}`,
    dateKey,
    buildSettingsSignature(params),
  ].join('|');
}

export function buildMonthlyCacheKey(
  year: number,
  month: number,
  params: ScheduleQueryParams,
): string {
  const paddedMonth = String(month).padStart(2, '0');
  return [
    'month',
    `${formatCoord(params.latitude)},${formatCoord(params.longitude)}`,
    `${year}-${paddedMonth}`,
    buildSettingsSignature(params),
  ].join('|');
}

export function buildGeocodeSearchKey(provider: string, query: string): string {
  const normalized = query.trim().toLowerCase().replace(/\s+/g, ' ');
  return `geo:search:${provider}:${normalized}`;
}

export function buildGeocodeReverseKey(
  provider: string,
  latitude: number,
  longitude: number,
): string {
  return `geo:rev:${provider}:${formatCoord(latitude)},${formatCoord(longitude)}`;
}
