import { DEFAULT_PRAYER_OFFSETS } from './methods';
import {
  PRAYER_NAMES,
  type NightIntervalAnalysis,
  type ObligatoryPrayerName,
  type PrayerName,
  type PrayerOffsets,
  type PrayerStatus,
  type RawPrayerDay,
  type ValidatedPrayerDay,
} from './types';
import {
  getDateKeyInZoneForInstant,
  isValidTimezone,
  parseIsoInstantMs,
} from '../time/prayerTime';

const MIN_OFFSET_MINUTES = -60;
const MAX_OFFSET_MINUTES = 60;
const MIN_REASONABLE_NIGHT_MS = 60_000; // 1 minute
const MAX_REASONABLE_NIGHT_MS = 20 * 60 * 60 * 1000; // 20 hours

export function normalizePrayerOffsets(offsets?: Partial<PrayerOffsets>): PrayerOffsets {
  const normalized = { ...DEFAULT_PRAYER_OFFSETS };
  if (!offsets) {
    return normalized;
  }
  for (const name of PRAYER_NAMES) {
    const raw = offsets[name];
    if (typeof raw === 'number' && Number.isFinite(raw)) {
      const clamped = Math.max(MIN_OFFSET_MINUTES, Math.min(MAX_OFFSET_MINUTES, Math.trunc(raw)));
      normalized[name] = clamped;
    }
  }
  return normalized;
}

export function hasAnyPrayerOffset(offsets: PrayerOffsets): boolean {
  return PRAYER_NAMES.some((name) => offsets[name] !== 0);
}

export type PrayerDayValidationResult =
  | { ok: true; day: ValidatedPrayerDay }
  | { ok: false; error: string };

/**
 * Validates raw provider prayer day, parses all ISO-8601 instants in absolute epoch ms,
 * applies per-prayer offsets consistently, and guarantees strict chronological ordering.
 */
export function validateAndBuildPrayerDay(
  raw: RawPrayerDay,
  offsets?: Partial<PrayerOffsets>,
): PrayerDayValidationResult {
  if (!isValidTimezone(raw.meta.timezone)) {
    return {
      ok: false,
      error: `Provider returned an unrecognized timezone (${raw.meta.timezone}).`,
    };
  }

  const appliedOffsets = normalizePrayerOffsets(offsets);
  const instants = {} as Record<PrayerName, number>;

  for (const name of PRAYER_NAMES) {
    const iso = raw.timingsIso[name];
    const parsedMs = parseIsoInstantMs(iso);
    if (parsedMs === null) {
      return {
        ok: false,
        error: `Missing or invalid ${name} timestamp in prayer schedule.`,
      };
    }
    instants[name] = parsedMs + appliedOffsets[name] * 60_000;
  }

  // Verify Fajr occurs on the expected location calendar date (within normal schedule bounds)
  const fajrUnadjustedMs = parseIsoInstantMs(raw.timingsIso.Fajr);
  if (fajrUnadjustedMs !== null) {
    const fajrDateKey = getDateKeyInZoneForInstant(fajrUnadjustedMs, raw.meta.timezone);
    if (fajrDateKey && fajrDateKey !== raw.dateKey) {
      return {
        ok: false,
        error: `Prayer schedule date mismatch: expected ${raw.dateKey}, received Fajr on ${fajrDateKey}.`,
      };
    }
  }

  // Enforce strictly ordered chronological progression during the day
  const ordered: PrayerName[] = ['Fajr', 'Sunrise', 'Dhuhr', 'Asr', 'Maghrib', 'Isha'];
  for (let i = 0; i < ordered.length - 1; i += 1) {
    const current = ordered[i];
    const next = ordered[i + 1];
    if (!current || !next) {
      continue;
    }
    const currentMs = instants[current];
    const nextMs = instants[next];

    const isAllowedEqual = current === 'Maghrib' && next === 'Isha';
    if (isAllowedEqual ? currentMs > nextMs : currentMs >= nextMs) {
      return {
        ok: false,
        error: `Calculated prayer sequence is out of chronological order (${current} vs ${next}).`,
      };
    }
  }

  return {
    ok: true,
    day: {
      ...raw,
      instantsMs: instants,
      hasLocalOffsets: hasAnyPrayerOffset(appliedOffsets),
      appliedOffsets,
    },
  };
}

/**
 * Resolves the active prayer period, next obligatory prayer (excluding Sunrise),
 * remaining duration, and day progress at exact instant `nowMs`.
 */
export function resolvePrayerState(
  today: ValidatedPrayerDay,
  tomorrow: ValidatedPrayerDay | null,
  nowMs: number,
  yesterday: ValidatedPrayerDay | null = null,
): PrayerStatus {
  const t = today.instantsMs;

  if (!Number.isFinite(nowMs)) {
    return {
      activePrayer: null,
      isPreFajrOvernight: false,
      nextPrayer: null,
      nextPrayerInstantMs: null,
      nextPrayerDay: null,
      remainingMs: null,
      missingTomorrowForNextFajr: false,
      dayProgressPercent: null,
    };
  }

  // 1. Pre-Fajr overnight (00:00 -> Fajr): Isha remains active ONLY until Islamic midnight (midpoint of Maghrib -> Fajr)
  if (nowMs < t.Fajr) {
    const yesterdayMaghribMs =
      yesterday && yesterday.instantsMs.Maghrib < t.Fajr
        ? yesterday.instantsMs.Maghrib
        : t.Maghrib - 24 * 3600_000;
    const yesterdayIshaMs =
      yesterday && yesterday.instantsMs.Isha < t.Fajr ? yesterday.instantsMs.Isha : yesterdayMaghribMs;
    const overnightMidnightMs = yesterdayMaghribMs + (t.Fajr - yesterdayMaghribMs) / 2;
    const beforeMidnight = nowMs >= yesterdayIshaMs && nowMs < overnightMidnightMs;

    return {
      activePrayer: beforeMidnight ? 'Isha' : null,
      isPreFajrOvernight: beforeMidnight,
      nextPrayer: 'Fajr',
      nextPrayerInstantMs: t.Fajr,
      nextPrayerDay: 'today',
      remainingMs: Math.max(0, t.Fajr - nowMs),
      missingTomorrowForNextFajr: false,
      dayProgressPercent: 0,
    };
  }

  // 2. Fajr window (Fajr <= now < Sunrise): Fajr active, next obligatory is Dhuhr (Sunrise is skipped!)
  if (nowMs < t.Sunrise) {
    return {
      activePrayer: 'Fajr',
      isPreFajrOvernight: false,
      nextPrayer: 'Dhuhr',
      nextPrayerInstantMs: t.Dhuhr,
      nextPrayerDay: 'today',
      remainingMs: Math.max(0, t.Dhuhr - nowMs),
      missingTomorrowForNextFajr: false,
      dayProgressPercent: computeSpanProgress(nowMs, t.Fajr, t.Isha),
    };
  }

  // 3. Post-Sunrise / Duha window (Sunrise <= now < Dhuhr): no active fard window, next obligatory is Dhuhr
  if (nowMs < t.Dhuhr) {
    return {
      activePrayer: null,
      isPreFajrOvernight: false,
      nextPrayer: 'Dhuhr',
      nextPrayerInstantMs: t.Dhuhr,
      nextPrayerDay: 'today',
      remainingMs: Math.max(0, t.Dhuhr - nowMs),
      missingTomorrowForNextFajr: false,
      dayProgressPercent: computeSpanProgress(nowMs, t.Fajr, t.Isha),
    };
  }

  // 4. Dhuhr window (Dhuhr <= now < Asr)
  if (nowMs < t.Asr) {
    return {
      activePrayer: 'Dhuhr',
      isPreFajrOvernight: false,
      nextPrayer: 'Asr',
      nextPrayerInstantMs: t.Asr,
      nextPrayerDay: 'today',
      remainingMs: Math.max(0, t.Asr - nowMs),
      missingTomorrowForNextFajr: false,
      dayProgressPercent: computeSpanProgress(nowMs, t.Fajr, t.Isha),
    };
  }

  // 5. Asr window (Asr <= now < Maghrib)
  if (nowMs < t.Maghrib) {
    return {
      activePrayer: 'Asr',
      isPreFajrOvernight: false,
      nextPrayer: 'Maghrib',
      nextPrayerInstantMs: t.Maghrib,
      nextPrayerDay: 'today',
      remainingMs: Math.max(0, t.Maghrib - nowMs),
      missingTomorrowForNextFajr: false,
      dayProgressPercent: computeSpanProgress(nowMs, t.Fajr, t.Isha),
    };
  }

  // 6. Maghrib window (Maghrib <= now < Isha)
  if (nowMs < t.Isha) {
    return {
      activePrayer: 'Maghrib',
      isPreFajrOvernight: false,
      nextPrayer: 'Isha',
      nextPrayerInstantMs: t.Isha,
      nextPrayerDay: 'today',
      remainingMs: Math.max(0, t.Isha - nowMs),
      missingTomorrowForNextFajr: false,
      dayProgressPercent: computeSpanProgress(nowMs, t.Fajr, t.Isha),
    };
  }

  // 7. Post-Isha (now >= Isha): Isha active only until Islamic midnight; next obligatory uses tomorrow's actual Fajr
  const validTomorrow =
    tomorrow !== null &&
    Number.isFinite(tomorrow.instantsMs.Fajr) &&
    tomorrow.instantsMs.Fajr > t.Isha;
  const tonightEndRefMs = validTomorrow ? tomorrow.instantsMs.Fajr : t.Fajr + 24 * 3600_000;
  const tonightMidnightMs = t.Maghrib + (tonightEndRefMs - t.Maghrib) / 2;
  const activeIsha = nowMs < tonightMidnightMs ? 'Isha' : null;

  if (!validTomorrow) {
    return {
      activePrayer: activeIsha,
      isPreFajrOvernight: false,
      nextPrayer: 'Fajr',
      nextPrayerInstantMs: null,
      nextPrayerDay: 'tomorrow',
      remainingMs: null,
      missingTomorrowForNextFajr: true,
      dayProgressPercent: 100,
    };
  }

  const nextFajrMs = tomorrow.instantsMs.Fajr;
  return {
    activePrayer: activeIsha,
    isPreFajrOvernight: false,
    nextPrayer: 'Fajr',
    nextPrayerInstantMs: nextFajrMs,
    nextPrayerDay: 'tomorrow',
    remainingMs: Math.max(0, nextFajrMs - nowMs),
    missingTomorrowForNextFajr: false,
    dayProgressPercent: 100,
  };
}

function computeSpanProgress(nowMs: number, startMs: number, endMs: number): number {
  const span = endMs - startMs;
  if (span <= 0) {
    return 0;
  }
  const pct = ((nowMs - startMs) / span) * 100;
  return Math.max(0, Math.min(100, Math.round(pct * 10) / 10));
}

export function getPrayerRowState(
  prayer: PrayerName,
  today: ValidatedPrayerDay,
  status: PrayerStatus,
  nowMs: number,
): 'passed' | 'active' | 'next' | 'upcoming' {
  if (status.activePrayer === prayer && !status.isPreFajrOvernight) {
    return 'active';
  }
  if (status.nextPrayer === prayer && status.nextPrayerDay === 'today') {
    return 'next';
  }
  const instantMs = today.instantsMs[prayer];
  if (nowMs >= instantMs) {
    return 'passed';
  }
  return 'upcoming';
}

/**
 * Computes Maghrib-to-Fajr night midpoint and contiguous thirds from exact underlying instants
 * without integer-minute truncation or artificial safety gaps.
 */
export function computeNightInterval(params: {
  yesterday: ValidatedPrayerDay | null;
  today: ValidatedPrayerDay;
  tomorrow: ValidatedPrayerDay | null;
  nowMs: number;
}): NightIntervalAnalysis {
  const { yesterday, today, tomorrow, nowMs } = params;

  const isPreFajr = nowMs < today.instantsMs.Fajr;

  let maghribMs: number | undefined;
  let ishaMs: number | undefined;
  let nextFajrMs: number | undefined;
  let scope: 'ongoing-overnight' | 'upcoming-tonight';
  let hasLocalOffsets = false;

  if (isPreFajr) {
    scope = 'ongoing-overnight';
    if (!yesterday) {
      return {
        valid: false,
        scope,
        reason:
          'Yesterday’s Maghrib timing is unavailable right now, so the ongoing overnight interval cannot be derived.',
      };
    }
    maghribMs = yesterday.instantsMs.Maghrib;
    ishaMs = yesterday.instantsMs.Isha;
    nextFajrMs = today.instantsMs.Fajr;
    hasLocalOffsets =
      yesterday.appliedOffsets.Maghrib !== 0 ||
      yesterday.appliedOffsets.Isha !== 0 ||
      today.appliedOffsets.Fajr !== 0;
  } else {
    scope = 'upcoming-tonight';
    if (!tomorrow) {
      return {
        valid: false,
        scope,
        reason:
          'Tomorrow’s Fajr timing is unavailable right now, so tonight’s Maghrib-to-Fajr night interval cannot be derived.',
      };
    }
    maghribMs = today.instantsMs.Maghrib;
    ishaMs = today.instantsMs.Isha;
    nextFajrMs = tomorrow.instantsMs.Fajr;
    hasLocalOffsets =
      today.appliedOffsets.Maghrib !== 0 ||
      today.appliedOffsets.Isha !== 0 ||
      tomorrow.appliedOffsets.Fajr !== 0;
  }

  return analyzeMaghribToFajrInterval({
    maghribMs,
    nextFajrMs,
    ishaMs,
    scope,
    hasLocalOffsets,
  });
}

export function analyzeMaghribToFajrInterval(input: {
  maghribMs: number;
  nextFajrMs: number;
  ishaMs?: number;
  scope?: 'ongoing-overnight' | 'upcoming-tonight';
  hasLocalOffsets?: boolean;
}): NightIntervalAnalysis {
  const { maghribMs, nextFajrMs, ishaMs, scope, hasLocalOffsets } = input;

  if (!Number.isFinite(maghribMs) || !Number.isFinite(nextFajrMs)) {
    return {
      valid: false,
      scope,
      reason: 'Maghrib or following Fajr timestamp is missing.',
    };
  }

  const totalDurationMs = nextFajrMs - maghribMs;
  if (totalDurationMs <= 0) {
    return {
      valid: false,
      scope,
      reason:
        'Following Fajr is not after Maghrib, so night divisions cannot be calculated.',
    };
  }

  if (totalDurationMs < MIN_REASONABLE_NIGHT_MS) {
    return {
      valid: false,
      scope,
      reason:
        'The Maghrib-to-Fajr interval is under one minute, which is too brief for meaningful night divisions.',
    };
  }

  if (totalDurationMs > MAX_REASONABLE_NIGHT_MS) {
    return {
      valid: false,
      scope,
      reason:
        'The Maghrib-to-Fajr interval exceeds 20 hours, indicating an extreme high-latitude or anomalous schedule.',
    };
  }

  // Exact fractions of total duration in milliseconds; contiguous boundaries without overlap or gap
  const firstThirdEndMs = maghribMs + Math.round(totalDurationMs / 3);
  const midpointMs = maghribMs + Math.round(totalDurationMs / 2);
  const lastThirdStartMs = maghribMs + Math.round((totalDurationMs * 2) / 3);

  const ishaAfterFirstThird =
    typeof ishaMs === 'number' && Number.isFinite(ishaMs) ? ishaMs > firstThirdEndMs : false;
  const ishaAfterMidpoint =
    typeof ishaMs === 'number' && Number.isFinite(ishaMs) ? ishaMs > midpointMs : false;

  return {
    valid: true,
    scope,
    nightStartMs: maghribMs,
    nightEndMs: nextFajrMs,
    totalDurationMs,
    firstThirdEndMs,
    midpointMs,
    lastThirdStartMs,
    ishaAfterFirstThird,
    ishaAfterMidpoint,
    hasLocalOffsets: Boolean(hasLocalOffsets),
  };
}

export function isObligatoryPrayer(name: PrayerName): name is ObligatoryPrayerName {
  return name !== 'Sunrise';
}
