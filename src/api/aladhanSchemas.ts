import { z } from 'zod';
import { isValidTimezone, parseAladhanGregorianDate, parseIsoInstantMs } from '../time/prayerTime';
import type { RawPrayerDay } from '../domain/types';

const TimingsSchema = z.object({
  Fajr: z.string().min(1),
  Sunrise: z.string().min(1),
  Dhuhr: z.string().min(1),
  Asr: z.string().min(1),
  Maghrib: z.string().min(1),
  Isha: z.string().min(1),
  Sunset: z.string().optional(),
  Imsak: z.string().optional(),
  Midnight: z.string().optional(),
  Firstthird: z.string().optional(),
  Lastthird: z.string().optional(),
});

const DateSchema = z.object({
  readable: z.string().min(1),
  gregorian: z.object({
    date: z.string().min(1),
    day: z.string().min(1),
    month: z.object({
      number: z.number().int().min(1).max(12),
      en: z.string().min(1),
    }),
    weekday: z.object({
      en: z.string().min(1),
    }),
    year: z.string().min(1),
  }),
  hijri: z.object({
    date: z.string().min(1),
    day: z.string().min(1),
    month: z.object({
      number: z.number().int().min(1).max(12),
      en: z.string().min(1),
      ar: z.string().default(''),
    }),
    year: z.string().min(1),
    designation: z
      .object({
        abbreviated: z.string().default('AH'),
      })
      .optional(),
    holidays: z.array(z.string()).default([]),
    method: z.string().default('HJCoSA'),
  }),
});

const MetaSchema = z.object({
  latitude: z.number(),
  longitude: z.number(),
  timezone: z.string().min(1),
  method: z.object({
    id: z.number().int(),
    name: z.string().min(1),
    params: z
      .object({
        Fajr: z.union([z.number(), z.string()]).optional(),
        Isha: z.union([z.number(), z.string()]).optional(),
        Maghrib: z.union([z.number(), z.string()]).optional(),
      })
      .optional(),
  }),
  latitudeAdjustmentMethod: z.string().default('NONE'),
  midnightMode: z.string().default('STANDARD'),
  school: z.string().default('STANDARD'),
});

export const AladhanDayDataSchema = z.object({
  timings: TimingsSchema,
  date: DateSchema,
  meta: MetaSchema,
});

export const AladhanEnvelopeErrorSchema = z.object({
  code: z.number().int(),
  status: z.string(),
  data: z.unknown(),
});

export const AladhanDailyResponseSchema = z.object({
  code: z.literal(200),
  status: z.string(),
  data: AladhanDayDataSchema,
});

export const AladhanMonthlyResponseSchema = z.object({
  code: z.literal(200),
  status: z.string(),
  data: z.array(AladhanDayDataSchema).min(28).max(31),
});

export type AladhanDayPayload = z.infer<typeof AladhanDayDataSchema>;

export function mapAladhanDayToRawPrayerDay(payload: AladhanDayPayload): RawPrayerDay {
  const { timings, date, meta } = payload;

  if (!isValidTimezone(meta.timezone)) {
    throw new Error(`Invalid IANA timezone returned by provider: ${meta.timezone}`);
  }

  const dateKey = parseAladhanGregorianDate(date.gregorian.date);
  if (!dateKey) {
    throw new Error(`Invalid Gregorian date returned by provider: ${date.gregorian.date}`);
  }

  const requiredFields = ['Fajr', 'Sunrise', 'Dhuhr', 'Asr', 'Maghrib', 'Isha'] as const;
  for (const field of requiredFields) {
    if (parseIsoInstantMs(timings[field]) === null) {
      throw new Error(`Invalid ISO-8601 timing for ${field}: ${timings[field]}`);
    }
  }

  return {
    dateKey,
    readableDate: date.readable,
    timingsIso: {
      Fajr: timings.Fajr,
      Sunrise: timings.Sunrise,
      Dhuhr: timings.Dhuhr,
      Asr: timings.Asr,
      Maghrib: timings.Maghrib,
      Isha: timings.Isha,
    },
    optionalTimingsIso: {
      Sunset: timings.Sunset,
      Imsak: timings.Imsak,
      Midnight: timings.Midnight,
      Firstthird: timings.Firstthird,
      Lastthird: timings.Lastthird,
    },
    gregorian: {
      date: date.gregorian.date,
      day: date.gregorian.day,
      monthNumber: date.gregorian.month.number,
      monthEn: date.gregorian.month.en,
      weekdayEn: date.gregorian.weekday.en,
      year: date.gregorian.year,
    },
    hijri: {
      date: date.hijri.date,
      day: date.hijri.day,
      monthNumber: date.hijri.month.number,
      monthEn: date.hijri.month.en,
      monthAr: date.hijri.month.ar,
      year: date.hijri.year,
      designationAbbreviated: date.hijri.designation?.abbreviated ?? 'AH',
      holidays: date.hijri.holidays,
      method: date.hijri.method,
    },
    meta: {
      latitude: meta.latitude,
      longitude: meta.longitude,
      timezone: meta.timezone,
      methodId: meta.method.id,
      methodName: meta.method.name,
      methodParams: meta.method.params,
      school: meta.school,
      latitudeAdjustmentMethod: meta.latitudeAdjustmentMethod,
      midnightMode: meta.midnightMode,
      providerSource: 'aladhan',
    },
  };
}
