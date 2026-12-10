import { useEffect, useRef } from 'react';
import {
  OBLIGATORY_PRAYER_NAMES,
  type ReminderSettings,
  type TimeFormat,
  type ValidatedPrayerDay,
} from '../domain/types';
import { formatTimeInZone } from '../time/prayerTime';

function playGentleChime(): void {
  try {
    const AudioCtx = (
      window as unknown as {
        AudioContext?: typeof AudioContext;
        webkitAudioContext?: typeof AudioContext;
      }
    ).AudioContext ??
      (
        window as unknown as {
          webkitAudioContext?: typeof AudioContext;
        }
      ).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(528, ctx.currentTime);
    gain.gain.setValueAtTime(0.001, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.08, ctx.currentTime + 0.08);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 1.1);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 1.15);
    osc.onended = () => {
      void ctx.close();
    };
  } catch {
    // Ignore audio context restrictions
  }
}

/**
 * Triggers truthful in-app / in-focus reminders when enabled and the prayer instant arrives.
 * Does not claim to deliver background alarms after the PWA/tab is closed.
 */
export function useInAppReminders(options: {
  today: ValidatedPrayerDay | null;
  locationName: string;
  nowMs: number;
  reminders: ReminderSettings;
  timeFormat: TimeFormat;
  onInAppReminder: (message: string) => void;
}): void {
  const { today, locationName, nowMs, reminders, timeFormat, onInAppReminder } = options;
  const firedRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (!reminders.enabled || !today) {
      return;
    }

    for (const prayer of OBLIGATORY_PRAYER_NAMES) {
      if (!reminders.prayers[prayer]) {
        continue;
      }
      const prayerMs = today.instantsMs[prayer];
      const triggerMs = prayerMs - reminders.leadMinutes * 60_000;
      const deltaMs = nowMs - triggerMs;
      // Trigger only within a tight 15s arrival window so opening the app hours later does not fire stale alarms
      if (deltaMs >= 0 && deltaMs < 15_000) {
        const key = `${today.dateKey}|${prayer}|${prayerMs}|${reminders.leadMinutes}|${locationName}`;
        if (firedRef.current.has(key)) {
          continue;
        }
        firedRef.current.add(key);

        const formattedTime = formatTimeInZone(prayerMs, today.meta.timezone, timeFormat);
        const body =
          reminders.leadMinutes > 0
            ? `${prayer} in ${reminders.leadMinutes} minutes (${formattedTime}) — ${locationName}`
            : `Time for ${prayer} (${formattedTime}) — ${locationName}`;

        onInAppReminder(body);

        if (reminders.soundEnabled) {
          playGentleChime();
        }

        if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
          try {
            new Notification(`${prayer} Reminder`, {
              body,
              tag: key,
            });
          } catch {
            // Some browsers disallow `new Notification()` on Android without SW; in-app toast already fired
          }
        }
      }
    }
  }, [today, locationName, nowMs, reminders, timeFormat, onInAppReminder]);
}
