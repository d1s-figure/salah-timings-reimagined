import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  SPLASH_EXIT_START_MS,
  SPLASH_OVERLAY_ID,
  SPLASH_TOTAL_DURATION_MS,
  SPLASH_WATCHDOG_MS,
  createSplashController,
} from './splashController';

describe('PWA launch splash controller', () => {
  afterEach(() => {
    vi.useRealTimers();
    document.getElementById(SPLASH_OVERLAY_ID)?.remove();
    document.getElementById('salah-pwa-splash-style')?.remove();
    document.documentElement.removeAttribute('data-theme');
  });

  it('plays once on launch without network dependency and transitions cleanly', async () => {
    vi.useFakeTimers();
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    document.documentElement.setAttribute('data-theme', 'dark');

    const controller = createSplashController({
      prefersReducedMotion: () => false,
      requestAnimationFrameFn: (cb) => window.setTimeout(() => cb(0), 16),
    });

    controller.mountLaunchSplash();
    const overlay = document.getElementById(SPLASH_OVERLAY_ID);
    expect(overlay).toBeInTheDocument();
    expect(overlay?.style.getPropertyValue('--salah-splash-bg')).toBe('#071312');

    // First application frame ready -> waits 2 rAFs + handoff rAF (48ms), runs 780ms animation handoff
    controller.markAppFirstFrameReady();
    await vi.advanceTimersByTimeAsync(55);
    expect(document.getElementById(SPLASH_OVERLAY_ID)).toBeInTheDocument();
    expect(overlay).toHaveClass('salah-pwa-splash--active');

    await vi.advanceTimersByTimeAsync(SPLASH_EXIT_START_MS);
    expect(overlay).toHaveClass('salah-pwa-splash--exit');

    await vi.advanceTimersByTimeAsync(SPLASH_TOTAL_DURATION_MS - SPLASH_EXIT_START_MS + 10);
    expect(document.getElementById(SPLASH_OVERLAY_ID)).not.toBeInTheDocument();
    expect(controller.getState().hasFinishedThisSession).toBe(true);

    // Calling mountLaunchSplash / markAppFirstFrameReady again does NOT replay splash
    controller.mountLaunchSplash();
    controller.markAppFirstFrameReady();
    expect(document.getElementById(SPLASH_OVERLAY_ID)).not.toBeInTheDocument();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('honors reduced motion by skipping animated overlay cleanly', () => {
    document.documentElement.setAttribute('data-theme', 'light');

    const controller = createSplashController({
      prefersReducedMotion: () => true,
    });

    controller.mountLaunchSplash();
    expect(document.getElementById(SPLASH_OVERLAY_ID)).not.toBeInTheDocument();
    controller.markAppFirstFrameReady();
    expect(controller.getState().hasFinishedThisSession).toBe(true);
  });

  it('uses light theme colors when data-theme is light and dismisses via watchdog on stall', async () => {
    vi.useFakeTimers();
    document.documentElement.setAttribute('data-theme', 'light');

    const controller = createSplashController({
      prefersReducedMotion: () => false,
    });

    controller.mountLaunchSplash();
    const overlay = document.getElementById(SPLASH_OVERLAY_ID);
    expect(overlay).toBeInTheDocument();
    expect(overlay?.style.getPropertyValue('--salah-splash-bg')).toBe('#F5F1E8');
    expect(overlay?.style.getPropertyValue('--salah-splash-ink')).toBe('#102421');

    await vi.advanceTimersByTimeAsync(SPLASH_WATCHDOG_MS + 10);
    expect(document.getElementById(SPLASH_OVERLAY_ID)).not.toBeInTheDocument();
    expect(controller.getState().hasFinishedThisSession).toBe(true);
  });
});
