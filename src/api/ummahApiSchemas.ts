import { z } from 'zod';
import { getCalculationMethodInfo } from '../domain/methods';
import type {
  AsrSchool,
  HighLatitudeSetting,
  RawPrayerDay,
  VerifiedMethodId,
} from '../domain/types';
import { buildCalendarMetadataForDate } from '../time/hijriCalendar';
import { isValidTimezone, parseIsoInstantMs } from '../time/prayerTime';

const PrayerDatetimesSchema = z.object({
  imsak: z.string().optional(),
  fajr: z.string().min(1),
  sunrise: z.string().min(1),
  dhuhr: z.string().min(1),
  asr: z.string().min(1),
  maghrib: z.string().min(1),
  isha: z.string().min(1),
});

export const UmmahApiDailyResponseSchema = z.object({
  success: z.literal(true),
  data: z.object({
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    timezone: z.string().min(1),
    location: z.object({
      latitude: z.number(),
      longitude: z.number(),
    }),
    calculation_method: z.string().min(1),
    madhab: z.string().min(1),
    high_latitude_rule: z.string().optional(),
    prayer_datetimes: PrayerDatetimesSchema,
  }),
});

const UmmahApiMonthDaySchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  day: z.number().int(),
  day_name: z.string().min(1),
  prayer_datetimes: PrayerDatetimesSchema,
});

export const UmmahApiMonthlyResponseSchema = z.object({
  success: z.literal(true),
  data: z.object({
    location: z.object({
      latitude: z.number(),
      longitude: z.number(),
    }),
    timezone: z.string().min(1),
    month: z.number().int().min(1).max(12),
    year: z.number().int(),
    days: z.array(UmmahApiMonthDaySchema).min(28).max(31),
  }),
});

export const UmmahApiErrorResponseSchema = z.object({
  success: z.literal(false),
  error: z.string().optional(),
  message: z.string().optional(),
});

function normalizeHighLatLabel(
  setting: HighLatitudeSetting,
  rawRule: string | undefined,
  latitude: number,
): string {
  switch (setting) {
    case 1:
      return 'MIDDLE_OF_THE_NIGHT';
    case 2:
      return 'ONE_SEVENTH';
    case 3:
      return 'ANGLE_BASED';
    default: {
      if (rawRule?.includes('Seventh')) return 'ONE_SEVENTH';
      if (rawRule?.includes('Twilight')) return 'ANGLE_BASED';
      if (rawRule?.includes('Middle')) return 'MIDDLE_OF_THE_NIGHT';
      return Math.abs(latitude) > 48 ? 'ONE_SEVENTH' : 'MIDDLE_OF_THE_NIGHT';
    }
  }
}

export function mapUmmahDayToRawPrayerDay(input: {
  dateKey: string;
  timezone: string;
  latitude: number;
  longitude: number;
  prayerDatetimes: z.infer<typeof PrayerDatetimesSchema>;
  resolvedMethodId: VerifiedMethodId;
  asrSchool: AsrSchool;
  highLatitudeMethod: HighLatitudeSetting;
  rawHighLatRule?: string;
  hijriOffsetDays: number;
}): RawPrayerDay {
  const {
    dateKey,
    timezone,
    latitude,
    longitude,
    prayerDatetimes,
    resolvedMethodId,
    asrSchool,
    highLatitudeMethod,
    rawHighLatRule,
    hijriOffsetDays,
  } = input;

  if (!isValidTimezone(timezone)) {
    throw new Error(`Invalid IANA timezone returned by secondary provider: ${timezone}`);
  }

  const requiredFields = [
    ['Fajr', prayerDatetimes.fajr],
    ['Sunrise', prayerDatetimes.sunrise],
    ['Dhuhr', prayerDatetimes.dhuhr],
    ['Asr', prayerDatetimes.asr],
    ['Maghrib', prayerDatetimes.maghrib],
    ['Isha', prayerDatetimes.isha],
  ] as const;

  for (const [label, iso] of requiredFields) {
    if (parseIsoInstantMs(iso) === null) {
      throw new Error(`Invalid ISO-8601 timing from secondary provider for ${label}: ${iso}`);
    }
  }

  const methodInfo = getCalculationMethodInfo(resolvedMethodId);
  const { readableDate, gregorian, hijri } = buildCalendarMetadataForDate(
    dateKey,
    hijriOffsetDays,
  );

  return {
    dateKey,
    readableDate,
    timingsIso: {
      Fajr: prayerDatetimes.fajr,
      Sunrise: prayerDatetimes.sunrise,
      Dhuhr: prayerDatetimes.dhuhr,
      Asr: prayerDatetimes.asr,
      Maghrib: prayerDatetimes.maghrib,
      Isha: prayerDatetimes.isha,
    },
    optionalTimingsIso: {
      Sunset: prayerDatetimes.maghrib,
      Imsak: prayerDatetimes.imsak,
    },
    gregorian,
    hijri,
    meta: {
      latitude,
      longitude,
      timezone,
      methodId: resolvedMethodId,
      methodName: methodInfo.name,
      school: asrSchool === 1 ? 'HANAFI' : 'STANDARD',
      latitudeAdjustmentMethod: normalizeHighLatLabel(
        highLatitudeMethod,
        rawHighLatRule,
        latitude,
      ),
      midnightMode: 'STANDARD',
      providerSource: 'ummahapi',
    },
  };
}
