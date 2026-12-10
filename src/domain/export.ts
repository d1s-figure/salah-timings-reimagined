import { DateTime } from 'luxon';
import {
  PRAYER_NAMES,
  type SavedLocation,
  type TimeFormat,
  type ValidatedPrayerDay,
} from './types';
import { formatTimeInZone } from '../time/prayerTime';

function escapeCsvCell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

function escapeIcsText(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;');
}

function formatIcsUtcTimestamp(ms: number): string {
  const dt = DateTime.fromMillis(ms, { zone: 'UTC' });
  return dt.toFormat("yyyyMMdd'T'HHmmss'Z'");
}

export function buildMonthlyCsv(
  days: readonly ValidatedPrayerDay[],
  location: SavedLocation,
  timeFormat: TimeFormat,
): string {
  const headers = [
    'Date',
    'Weekday',
    'Hijri Date',
    'Location',
    'Timezone',
    ...PRAYER_NAMES,
    'Method',
    'Asr School',
    'Adjusted',
  ];

  const rows = days.map((day) => {
    const times = PRAYER_NAMES.map((name) =>
      formatTimeInZone(day.instantsMs[name], day.meta.timezone, timeFormat),
    );
    const hijriLabel = `${day.hijri.day} ${day.hijri.monthEn} ${day.hijri.year} ${day.hijri.designationAbbreviated}`;
    const cells = [
      day.dateKey,
      day.gregorian.weekdayEn,
      hijriLabel,
      location.displayName,
      day.meta.timezone,
      ...times,
      day.meta.methodName,
      day.meta.school,
      day.hasLocalOffsets ? 'Local offset applied' : 'No',
    ];
    return cells.map(escapeCsvCell).join(',');
  });

  return [headers.map(escapeCsvCell).join(','), ...rows].join('\r\n');
}

export function buildMonthlyIcs(
  days: readonly ValidatedPrayerDay[],
  location: SavedLocation,
  dtStampMs: number = Date.now(),
): string {
  const dtStamp = formatIcsUtcTimestamp(dtStampMs);
  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Salah Timings//Prayer Schedule//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escapeIcsText(`Salah Timings — ${location.displayName}`)}`,
  ];

  for (const day of days) {
    for (const prayer of PRAYER_NAMES) {
      if (prayer === 'Sunrise') {
        continue;
      }
      const startMs = day.instantsMs[prayer];
      const endMs = startMs + 15 * 60_000;
      const uid = `${day.dateKey}-${prayer.toLowerCase()}-${location.latitude.toFixed(4)}-${location.longitude.toFixed(4)}@salah-timings.local`;
      const offsetMin = day.appliedOffsets[prayer];
      const offsetNote =
        offsetMin !== 0
          ? ` (Adjusted ${offsetMin > 0 ? `+${offsetMin}` : offsetMin} min locally)`
          : '';
      const description = `${prayer} prayer for ${location.displayName} (${day.meta.timezone}). Method: ${day.meta.methodName}, School: ${day.meta.school}.${offsetNote} Calculated timings may differ from local mosque timetables.`;

      lines.push(
        'BEGIN:VEVENT',
        `UID:${uid}`,
        `DTSTAMP:${dtStamp}`,
        `DTSTART:${formatIcsUtcTimestamp(startMs)}`,
        `DTEND:${formatIcsUtcTimestamp(endMs)}`,
        `SUMMARY:${escapeIcsText(`${prayer} — ${location.name}`)}`,
        `LOCATION:${escapeIcsText(location.displayName)}`,
        `DESCRIPTION:${escapeIcsText(description)}`,
        'END:VEVENT',
      );
    }
  }

  lines.push('END:VCALENDAR');
  return lines.join('\r\n');
}
