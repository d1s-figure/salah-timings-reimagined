export interface SplashControllerDependencies {
  prefersReducedMotion: () => boolean;
  requestAnimationFrameFn: (cb: FrameRequestCallback) => number;
  setTimeoutFn: (fn: () => void, ms: number) => ReturnType<typeof window.setTimeout>;
  clearTimeoutFn: (id: ReturnType<typeof window.setTimeout>) => void;
}

export const SPLASH_OVERLAY_ID = 'salah-pwa-splash-overlay';
const STYLE_ID = 'salah-pwa-splash-style';

export const SPLASH_TOTAL_DURATION_MS = 780;
export const SPLASH_EXIT_START_MS = 520;
export const SPLASH_WATCHDOG_MS = 1600;

const SPLASH_CSS = `
#${SPLASH_OVERLAY_ID} {
  position: fixed;
  inset: 0;
  z-index: 9999;
  display: flex;
  align-items: center;
  justify-content: center;
  background-color: var(--salah-splash-bg, #071312);
  color: var(--salah-splash-ink, #f5f1e8);
  pointer-events: all;
  opacity: 1;
  transition: opacity 260ms cubic-bezier(0.22, 1, 0.36, 1);
  will-change: opacity;
}

#${SPLASH_OVERLAY_ID}.salah-pwa-splash--exit {
  opacity: 0;
  pointer-events: none;
}

.salah-pwa-splash-stage {
  position: relative;
  width: 100%;
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
}

.salah-pwa-splash-logo {
  width: 144px;
  height: 144px;
  transform: translateY(0) scale(1);
  transition: transform 340ms cubic-bezier(0.22, 1, 0.36, 1);
  will-change: transform;
}

#${SPLASH_OVERLAY_ID}.salah-pwa-splash--active .salah-pwa-splash-logo {
  transform: translateY(-22px) scale(0.95);
}

.salah-pwa-splash-lockup {
  position: absolute;
  top: calc(50% + 66px);
  left: 50%;
  transform: translate(-50%, 10px);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
  opacity: 0;
  transition:
    opacity 320ms cubic-bezier(0.22, 1, 0.36, 1) 70ms,
    transform 320ms cubic-bezier(0.22, 1, 0.36, 1) 70ms;
  will-change: opacity, transform;
}

#${SPLASH_OVERLAY_ID}.salah-pwa-splash--active .salah-pwa-splash-lockup {
  opacity: 1;
  transform: translate(-50%, 0);
}

.salah-pwa-splash-wordmark {
  font-family: var(--font-serif, Georgia, 'Times New Roman', serif);
  font-size: 1.72rem;
  font-weight: 600;
  letter-spacing: -0.015em;
  line-height: 1.15;
  white-space: nowrap;
}

.salah-pwa-splash-rule {
  width: 56px;
  height: 2px;
  border-radius: 999px;
  background: linear-gradient(90deg, #C9A55C 0%, #4EA899 100%);
  transform: scaleX(0);
  transform-origin: center;
  transition: transform 320ms cubic-bezier(0.22, 1, 0.36, 1) 130ms;
}

#${SPLASH_OVERLAY_ID}.salah-pwa-splash--active .salah-pwa-splash-rule {
  transform: scaleX(1);
}
`;

const LOGO_SVG = `<svg viewBox="0 0 512 512" width="144" height="144" fill="none" aria-hidden="true">
  <rect width="512" height="512" rx="116" fill="#071312"/>
  <rect x="14" y="14" width="484" height="484" rx="102" stroke="#C9A55C" stroke-opacity="0.34" stroke-width="6"/>
  <g transform="translate(256 256)">
    <rect x="-156" y="-156" width="312" height="312" rx="22" stroke="#C9A55C" stroke-width="14" stroke-opacity="0.92"/>
    <rect x="-156" y="-156" width="312" height="312" rx="22" transform="rotate(45)" stroke="#4EA899" stroke-width="14" stroke-opacity="0.92"/>
    <circle r="112" fill="#0C1D1B" stroke="#C9A55C" stroke-width="8" stroke-opacity="0.82"/>
    <path d="M26 -62 A68 68 0 1 0 26 62 A52 52 0 1 1 26 -62 Z" fill="#F5F1E8"/>
    <circle cx="42" cy="-24" r="11" fill="#C9A55C"/>
  </g>
</svg>`;

const defaultDeps: SplashControllerDependencies = {
  prefersReducedMotion: () =>
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  requestAnimationFrameFn: (cb) =>
    typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function'
      ? window.requestAnimationFrame(cb)
      : window.setTimeout(() => cb(Date.now()), 16),
  setTimeoutFn: (fn, ms) => window.setTimeout(fn, ms),
  clearTimeoutFn: (id) => window.clearTimeout(id),
};

export function createSplashController(
  partialDeps: Partial<SplashControllerDependencies> = {},
) {
  const deps: SplashControllerDependencies = { ...defaultDeps, ...partialDeps };

  let hasLaunchedThisSession = false;
  let hasFinishedThisSession = false;
  let frameReadyHandled = false;
  let overlayEl: HTMLDivElement | null = null;
  let styleEl: HTMLStyleElement | null = null;
  let watchdogTimer: ReturnType<typeof window.setTimeout> | null = null;
  const timers: Array<ReturnType<typeof window.setTimeout>> = [];

  const cleanupDom = () => {
    if (watchdogTimer !== null) {
      deps.clearTimeoutFn(watchdogTimer);
      watchdogTimer = null;
    }
    while (timers.length > 0) {
      const id = timers.pop();
      if (id !== undefined) {
        deps.clearTimeoutFn(id);
      }
    }
    if (overlayEl && overlayEl.parentNode) {
      overlayEl.parentNode.removeChild(overlayEl);
    }
    overlayEl = null;
    if (styleEl && styleEl.parentNode) {
      styleEl.parentNode.removeChild(styleEl);
    }
    styleEl = null;
    hasFinishedThisSession = true;
  };

  const resolveColors = () => {
    const attr =
      typeof document !== 'undefined'
        ? document.documentElement.getAttribute('data-theme')
        : 'dark';
    const isLight = attr === 'light';
    return {
      bg: isLight ? '#F5F1E8' : '#071312',
      ink: isLight ? '#102421' : '#F5F1E8',
    };
  };

  const mountLaunchSplash = () => {
    if (
      hasLaunchedThisSession ||
      hasFinishedThisSession ||
      typeof document === 'undefined'
    ) {
      return;
    }
    hasLaunchedThisSession = true;

    if (deps.prefersReducedMotion()) {
      hasFinishedThisSession = true;
      return;
    }

    const { bg, ink } = resolveColors();

    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = SPLASH_CSS;
    document.head.appendChild(style);
    styleEl = style;

    const overlay = document.createElement('div');
    overlay.id = SPLASH_OVERLAY_ID;
    overlay.className = 'salah-pwa-splash';
    overlay.setAttribute('aria-hidden', 'true');
    overlay.style.setProperty('--salah-splash-bg', bg);
    overlay.style.setProperty('--salah-splash-ink', ink);
    overlay.innerHTML = `<div class="salah-pwa-splash-stage">
      <div class="salah-pwa-splash-logo">${LOGO_SVG}</div>
      <div class="salah-pwa-splash-lockup">
        <span class="salah-pwa-splash-wordmark">Salah Clock</span>
        <span class="salah-pwa-splash-rule"></span>
      </div>
    </div>`;

    document.body.appendChild(overlay);
    overlayEl = overlay;

    // Failsafe watchdog ensures initialization failures never trap the user on the splash screen
    watchdogTimer = deps.setTimeoutFn(() => {
      cleanupDom();
    }, SPLASH_WATCHDOG_MS);
  };

  const markAppFirstFrameReady = () => {
    if (hasFinishedThisSession || frameReadyHandled) {
      return;
    }
    frameReadyHandled = true;

    if (!hasLaunchedThisSession) {
      hasFinishedThisSession = true;
      return;
    }

    const startHandoff = () => {
      if (deps.prefersReducedMotion() || !overlayEl) {
        cleanupDom();
        return;
      }

      deps.requestAnimationFrameFn(() => {
        if (overlayEl) {
          overlayEl.classList.add('salah-pwa-splash--active');
        }
      });

      timers.push(
        deps.setTimeoutFn(() => {
          if (overlayEl) {
            overlayEl.classList.add('salah-pwa-splash--exit');
          }
        }, SPLASH_EXIT_START_MS),
      );

      timers.push(
        deps.setTimeoutFn(() => {
          cleanupDom();
        }, SPLASH_TOTAL_DURATION_MS),
      );
    };

    // Wait two rAF ticks so the first application frame has committed before dismissing
    deps.requestAnimationFrameFn(() => {
      deps.requestAnimationFrameFn(() => {
        startHandoff();
      });
    });
  };

  return {
    mountLaunchSplash,
    markAppFirstFrameReady,
    getState: () => ({
      hasLaunchedThisSession,
      hasFinishedThisSession,
      frameReadyHandled,
      isOverlayMounted: overlayEl !== null,
    }),
  };
}

export const defaultSplashController = createSplashController();
