import { DateTime } from 'luxon';
import type { GregorianDateInfo, HijriDateInfo } from '../domain/types';

const HIJRI_MONTHS: ReadonlyArray<{ number: number; en: string; ar: string }> = [
  { number: 1, en: 'Muharram', ar: 'مُحَرَّم' },
  { number: 2, en: 'Safar', ar: 'صَفَر' },
  { number: 3, en: "Rabi' al-awwal", ar: 'رَبيع الأوّل' },
  { number: 4, en: "Rabi' al-thani", ar: 'رَبيع الثاني' },
  { number: 5, en: 'Jumada al-ula', ar: 'جُمادى الأولى' },
  { number: 6, en: 'Jumada al-akhirah', ar: 'جُمادى الآخرة' },
  { number: 7, en: 'Rajab', ar: 'رَجَب' },
  { number: 8, en: "Sha'ban", ar: 'شَعْبان' },
  { number: 9, en: 'Ramadan', ar: 'رَمَضان' },
  { number: 10, en: 'Shawwal', ar: 'شَوّال' },
  { number: 11, en: "Dhu al-Qi'dah", ar: 'ذو القعدة' },
  { number: 12, en: 'Dhu al-Hijjah', ar: 'ذو الحجة' },
];

/**
 * Fallback mathematical tabular Islamic (Kuwaiti) conversion when Intl islamic-umalqura
 * calendar data is unavailable in a minimal JS runtime.
 */
function computeTabularHijriDate(year: number, month: number, day: number): {
  year: number;
  month: number;
  day: number;
} {
  let y = year;
  let m = month;
  if (m < 3) {
    y -= 1;
    m += 12;
  }
  const a = Math.floor(y / 100);
  let b = 2 - a + Math.floor(a / 4);
  if (y < 1583) b = 0;
  if (y === 1582) {
    if (m > 10) b = -10;
    if (m === 10) {
      b = 0;
      if (day > 4) b = -10;
    }
  }
  const jd =
    Math.floor(365.25 * (y + 4716)) + Math.floor(30.6001 * (m + 1)) + day + b - 1524;

  const iyear = 10631 / 30;
  const epochastro = 1948084;
  const shift1 = 8.01 / 60;

  let z = jd - epochastro;
  const cyc = Math.floor(z / 10631);
  z -= 10631 * cyc;
  const j = Math.floor((z - shift1) / iyear);
  const iy = 30 * cyc + j;
  z -= Math.floor(j * iyear + shift1);
  let im = Math.floor((z + 28.5001) / 29.5);
  if (im === 13) im = 12;
  const id = z - Math.floor(29.5001 * im - 29);

  return {
    year: Math.max(1, iy),
    month: Math.max(1, Math.min(12, im)),
    day: Math.max(1, Math.min(30, Math.round(id))),
  };
}

function resolveHijriParts(utcDate: DateTime): {
  year: number;
  month: number;
  day: number;
  method: string;
} {
  try {
    const formatter = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura-nu-latn', {
      timeZone: 'UTC',
      day: 'numeric',
      month: 'numeric',
      year: 'numeric',
    });
    const parts = formatter.formatToParts(utcDate.toJSDate());
    const dayStr = parts.find((p) => p.type === 'day')?.value;
    const monthStr = parts.find((p) => p.type === 'month')?.value;
    const yearStr = parts.find((p) => p.type === 'year')?.value;
    const day = Number(dayStr);
    const month = Number(monthStr);
    const year = Number(yearStr);

    if (
      Number.isInteger(day) &&
      day >= 1 &&
      day <= 30 &&
      Number.isInteger(month) &&
      month >= 1 &&
      month <= 12 &&
      Number.isInteger(year) &&
      year >= 1300
    ) {
      return { year, month, day, method: 'HJCoSA' };
    }
  } catch {
    // Fall back to tabular Islamic date calculation below
  }

  const fallback = computeTabularHijriDate(utcDate.year, utcDate.month, utcDate.day);
  return { ...fallback, method: 'MATHEMATICAL' };
}

export function buildCalendarMetadataForDate(
  dateKey: string,
  hijriOffsetDays = 0,
): {
  readableDate: string;
  gregorian: GregorianDateInfo;
  hijri: HijriDateInfo;
} {
  const dt = DateTime.fromISO(`${dateKey}T12:00:00Z`, { zone: 'UTC' });
  if (!dt.isValid) {
    throw new Error(`Invalid dateKey for calendar metadata: ${dateKey}`);
  }

  const en = dt.setLocale('en');
  const dayPadded = String(dt.day).padStart(2, '0');
  const monthPadded = String(dt.month).padStart(2, '0');
  const yearStr = String(dt.year);

  const clampedOffset = Math.max(-2, Math.min(2, Math.trunc(hijriOffsetDays)));
  const shiftedForHijri = clampedOffset !== 0 ? dt.plus({ days: clampedOffset }) : dt;
  const hijriParts = resolveHijriParts(shiftedForHijri);
  const monthMeta = HIJRI_MONTHS[hijriParts.month - 1] ?? {
    number: 1,
    en: 'Muharram',
    ar: 'مُحَرَّم',
  };

  const hijriDayPadded = String(hijriParts.day).padStart(2, '0');
  const hijriMonthPadded = String(hijriParts.month).padStart(2, '0');
  const hijriYearStr = String(hijriParts.year);

  return {
    readableDate: en.toFormat('dd LLL yyyy'),
    gregorian: {
      date: `${dayPadded}-${monthPadded}-${yearStr}`,
      day: dayPadded,
      monthNumber: dt.month,
      monthEn: en.toFormat('LLLL'),
      weekdayEn: en.toFormat('EEEE'),
      year: yearStr,
    },
    hijri: {
      date: `${hijriDayPadded}-${hijriMonthPadded}-${hijriYearStr}`,
      day: String(hijriParts.day),
      monthNumber: monthMeta.number,
      monthEn: monthMeta.en,
      monthAr: monthMeta.ar,
      year: hijriYearStr,
      designationAbbreviated: 'AH',
      holidays: [],
      method: clampedOffset !== 0 ? 'MATHEMATICAL' : hijriParts.method,
    },
  };
}
