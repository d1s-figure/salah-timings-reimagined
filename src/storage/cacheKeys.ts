import { resolveEffectiveCalculationMethod } from '../domain/methods';
import type { ScheduleQueryParams } from '../domain/types';

function formatCoord(value: number): string {
  return value.toFixed(4);
}

type SettingsSignatureInput = Pick<
  ScheduleQueryParams,
  'calculationMethod' | 'shafaq' | 'asrSchool' | 'highLatitudeMethod' | 'hijriOffsetDays'
> &
  Partial<Pick<ScheduleQueryParams, 'latitude' | 'longitude' | 'countryCode' | 'country' | 'timezone'>>;

export function buildSettingsSignature(params: SettingsSignatureInput): string {
  const effectiveMethod =
    params.calculationMethod !== 'auto'
      ? params.calculationMethod
      : resolveEffectiveCalculationMethod({
          calculationMethod: 'auto',
          latitude: params.latitude ?? 0,
          longitude: params.longitude ?? 0,
          countryCode: params.countryCode,
          country: params.country,
          timezone: params.timezone,
        });
  const methodTag =
    params.calculationMethod === 'auto' ? `auto:${effectiveMethod}` : String(effectiveMethod);
  const shafaqPart = effectiveMethod === 15 ? params.shafaq : 'na';
  return [
    `m:${methodTag}`,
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
