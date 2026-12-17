import { describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SettingsProvider } from '../state/SettingsContext';
import App from '../App';
import {
  CALCULATION_METHODS,
  DEFAULT_PRAYER_OFFSETS,
  formatDisplayMethodName,
} from '../domain/methods';
import { unwrapHeadingDegrees } from '../domain/qibla';
import { validateAndBuildPrayerDay } from '../domain/schedule';
import { QIBLA_CONSENT_STORAGE_KEY } from '../storage/settingsStorage';
import { CalendarView } from './CalendarView';
import { QiblaView } from './QiblaView';
import { SettingsView } from './SettingsView';
import { TodayView } from './TodayView';

function makeMockAladhanResponse(dateKey: string, fajrTime = '04:22:00') {
  const [y, m, d] = dateKey.split('-');
  return {
    code: 200,
    status: 'OK',
    data: {
      timings: {
        Fajr: `${dateKey}T${fajrTime}+05:30`,
        Sunrise: `${dateKey}T05:52:00+05:30`,
        Dhuhr: `${dateKey}T11:11:00+05:30`,
        Asr: `${dateKey}T14:11:00+05:30`,
        Sunset: `${dateKey}T16:30:00+05:30`,
        Maghrib: `${dateKey}T16:30:00+05:30`,
        Isha: `${dateKey}T17:52:00+05:30`,
      },
      date: {
        readable: `${d} Dec ${y}`,
        gregorian: {
          date: `${d}-${m}-${y}`,
          day: d,
          month: { number: Number(m), en: 'December' },
          weekday: { en: 'Thursday' },
          year: y,
        },
        hijri: {
          date: '01-07-1448',
          day: '1',
          month: { number: 7, en: 'Rajab', ar: 'رَجَب' },
          year: '1448',
          designation: { abbreviated: 'AH' },
          holidays: [],
          method: 'HJCoSA',
        },
      },
      meta: {
        latitude: 24.8167,
        longitude: 92.8,
        timezone: 'Asia/Kolkata',
        method: {
          id: 1,
          name: 'University of Islamic Sciences, Karachi',
        },
        latitudeAdjustmentMethod: 'ANGLE_BASED',
        midnightMode: 'STANDARD',
        school: 'STANDARD',
      },
    },
  };
}

function renderApp() {
  const client = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
    },
  });
  return render(
    <QueryClientProvider client={client}>
      <SettingsProvider>
        <App />
      </SettingsProvider>
    </QueryClientProvider>,
  );
}

describe('Salah Clock UI integration & security checks', () => {
  it('never requests geolocation on initial load and renders location setup with default skip', async () => {
    const geoSpy = vi.fn();
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: { getCurrentPosition: geoSpy },
    });

    vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      const match = /timings\/(\d{2})-(\d{2})-(\d{4})/.exec(url);
      const dateKey = match ? `${match[3]}-${match[2]}-${match[1]}` : '2026-12-10';
      return Promise.resolve(
        new Response(JSON.stringify(makeMockAladhanResponse(dateKey)), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      );
    });

    const user = userEvent.setup();
    renderApp();

    expect(screen.getByRole('heading', { name: /Set Your Location/i })).toBeInTheDocument();
    expect(geoSpy).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: /Use default:/i }));

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /Barak Valley, Assam, India/i })).toBeInTheDocument();
    });
    expect(screen.getByText(/Default/i)).toBeInTheDocument();
    expect(screen.getByText(/Made with ❤️ by Gulshan/i)).toBeInTheDocument();
  });

  it('safely renders untrusted external geocoder strings as plain text and restores dialog focus', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes('geocoding-api.open-meteo.com')) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              results: [
                {
                  id: 999,
                  name: '<script>evil()</script>London',
                  latitude: 51.5074,
                  longitude: -0.1278,
                  country: 'United Kingdom',
                  feature_code: 'PPLC',
                  population: 8900000,
                },
              ],
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          ),
        );
      }
      const match = /timings\/(\d{2})-(\d{2})-(\d{4})/.exec(url);
      const dateKey = match ? `${match[3]}-${match[2]}-${match[1]}` : '2026-12-10';
      return Promise.resolve(
        new Response(JSON.stringify(makeMockAladhanResponse(dateKey)), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      );
    });

    const user = userEvent.setup();
    renderApp();

    await user.click(screen.getByRole('button', { name: /Use default:/i }));
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /Today's Prayer Times/i })).toBeInTheDocument();
    });

    const changeLocBtn = screen.getByRole('button', { name: /Change location, current:/i });
    changeLocBtn.focus();
    await user.click(changeLocBtn);

    const dialog = screen.getByRole('dialog', { name: /Choose Location/i });
    expect(dialog).toBeInTheDocument();

    const searchBox = screen.getByLabelText(/Search for a city or town/i);
    await user.type(searchBox, 'London');
    // Wait >1100ms across debounce + live 1s clock tick to verify dialog keeps focus on input and renders plain text
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 1150));
    });
    expect(document.activeElement).toBe(searchBox);

    await waitFor(() => {
      expect(screen.getByText(/<script>evil\(\)<\/script>London, United Kingdom/i)).toBeInTheDocument();
    });
    // Ensure no injected <script> element was created inside the dialog
    expect(dialog.querySelector('script')).toBeNull();

    await user.keyboard('{Escape}');
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(document.activeElement).toBe(changeLocBtn);
  });

  it('keeps Next prayer row unhighlighted on TodayView and strips experimental method labels', () => {
    expect(CALCULATION_METHODS.some((m) => /\(experimental\)/i.test(m.name))).toBe(false);
    expect(formatDisplayMethodName('Dubai (experimental)')).toBe('Dubai');

    const built = validateAndBuildPrayerDay(
      {
        dateKey: '2026-12-11',
        readableDate: '11 Dec 2026',
        timingsIso: {
          Fajr: '2026-12-11T05:31:00+04:00',
          Sunrise: '2026-12-11T06:54:00+04:00',
          Dhuhr: '2026-12-11T12:15:00+04:00',
          Asr: '2026-12-11T15:54:00+04:00',
          Maghrib: '2026-12-11T17:33:00+04:00',
          Isha: '2026-12-11T18:53:00+04:00',
        },
        gregorian: {
          date: '11-12-2026',
          day: '11',
          monthNumber: 12,
          monthEn: 'December',
          weekdayEn: 'Friday',
          year: '2026',
        },
        hijri: {
          date: '01-07-1448',
          day: '1',
          monthNumber: 7,
          monthEn: 'Rajab',
          monthAr: 'رَجَب',
          year: '1448',
          designationAbbreviated: 'AH',
          holidays: [],
          method: 'HJCoSA',
        },
        meta: {
          latitude: 25.2048,
          longitude: 55.2708,
          timezone: 'Asia/Dubai',
          methodId: 16,
          methodName: 'Dubai (experimental)',
          school: 'HANAFI',
          latitudeAdjustmentMethod: 'ANGLE_BASED',
          midnightMode: 'STANDARD',
        },
      },
      DEFAULT_PRAYER_OFFSETS,
    );
    expect(built.ok).toBe(true);
    if (!built.ok) return;

    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <SettingsProvider>
          <TodayView
            bundle={{
              kind: 'live',
              timezone: 'Asia/Dubai',
              todayDateKey: '2026-12-11',
              yesterday: null,
              today: built.day,
              tomorrow: null,
              olderFallbackDay: null,
              fetchedAtMs: Date.parse('2026-12-11T17:23:00+04:00'),
              isOffline: false,
            }}
            isLoading={false}
            isFetching={false}
            nowMs={Date.parse('2026-12-11T16:30:00+04:00')}
            isOnline={true}
            onRefresh={() => Promise.resolve()}
            onOpenLocationDialog={() => undefined}
          />
        </SettingsProvider>
      </QueryClientProvider>,
    );

    const asrRow = screen.getByTestId('prayer-row-asr');
    const maghribRow = screen.getByTestId('prayer-row-maghrib');
    expect(asrRow).toHaveClass('prayer-row-active');
    expect(maghribRow).toHaveClass('prayer-row');
    expect(maghribRow).not.toHaveClass('prayer-row-next');

    expect(screen.getByText('Dubai · Hanafi')).toBeInTheDocument();
    expect(screen.queryByText(/experimental/i)).not.toBeInTheDocument();
  });

  it('handles Web compass permission, rejects gyro-only events, keeps N/E/S/W upright, and persists consent', async () => {
    expect(unwrapHeadingDegrees(350, 10)).toBe(370);
    expect(unwrapHeadingDegrees(10, 350)).toBe(-10);

    vi.useFakeTimers();
    const fakeDeviceOrientation = Object.assign(function () {}, {
      requestPermission: vi.fn(() => Promise.resolve('prompt')),
    }) as unknown as typeof DeviceOrientationEvent;
    Object.defineProperty(window, 'DeviceOrientationEvent', {
      configurable: true,
      value: fakeDeviceOrientation,
    });
    Object.defineProperty(window, 'isSecureContext', {
      configurable: true,
      value: true,
    });

    // 1. Prompts for sensor permission first (including Chrome's requestPermission() => 'prompt');
    // relative gyro-only events trigger honest no-sensor fallback
    const qc1 = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const firstView = render(
      <QueryClientProvider client={qc1}>
        <SettingsProvider>
          <QiblaView />
        </SettingsProvider>
      </QueryClientProvider>,
    );

    expect(screen.getByRole('button', { name: /Allow compass sensor/i })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Allow compass sensor/i }));
    await act(async () => {
      await Promise.resolve();
    });
    expect(localStorage.getItem(QIBLA_CONSENT_STORAGE_KEY)).toBe('granted');

    act(() => {
      const ev = new Event('deviceorientation') as Event & { alpha?: number; absolute?: boolean };
      ev.alpha = 123;
      ev.absolute = false;
      window.dispatchEvent(ev);
    });

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1900);
    });

    expect(
      screen.getByText(/does not have a magnetometer \(compass\) sensor/i),
    ).toBeInTheDocument();
    expect(screen.queryByRole('img', { name: /Qibla bearing/i })).not.toBeInTheDocument();
    firstView.unmount();

    // 2. Subsequent mount reuses granted consent without re-prompting and keeps N/E/S/W upright
    const qc2 = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const secondView = render(
      <QueryClientProvider client={qc2}>
        <SettingsProvider>
          <QiblaView />
        </SettingsProvider>
      </QueryClientProvider>,
    );

    expect(screen.queryByRole('button', { name: /Allow compass sensor/i })).not.toBeInTheDocument();

    act(() => {
      const ev = new Event('deviceorientationabsolute') as Event & {
        alpha?: number;
        absolute?: boolean;
      };
      // heading = (360 - 175) = 185 deg
      ev.alpha = 175;
      ev.absolute = true;
      window.dispatchEvent(ev);
    });

    const dialSvg = screen.getByRole('img', { name: /Qibla bearing/i });
    expect(dialSvg).toBeInTheDocument();
    expect(screen.getByText(/Live heading: 185°/i)).toBeInTheDocument();

    const cardinals = new Map(
      Array.from(dialSvg.querySelectorAll('text')).map((el) => [el.textContent, el]),
    );
    expect(cardinals.size).toBe(4);
    for (const label of ['N', 'E', 'S', 'W']) {
      expect(cardinals.get(label)?.getAttribute('transform')).toBeNull();
    }
    expect(Number(cardinals.get('N')?.getAttribute('y'))).toBeGreaterThan(220);
    expect(Number(cardinals.get('S')?.getAttribute('y'))).toBeLessThan(40);
    expect(Number(cardinals.get('E')?.getAttribute('x'))).toBeLessThan(40);
    expect(Number(cardinals.get('W')?.getAttribute('x'))).toBeGreaterThan(220);

    secondView.unmount();
    vi.useRealTimers();
  });

  it('does not render In-App Reminders UI on SettingsView and omits Cached pill on CalendarView', async () => {
    const qcSettings = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const settingsRender = render(
      <QueryClientProvider client={qcSettings}>
        <SettingsProvider>
          <SettingsView
            bundle={undefined}
            isFetching={false}
            pwa={{
              canInstallPrompt: false,
              isStandalone: false,
              isIosSafari: false,
              needRefresh: false,
              offlineReady: false,
              promptInstall: () => Promise.resolve('unavailable'),
              applyUpdate: () => Promise.resolve(),
              dismissUpdate: () => undefined,
            }}
            onOpenPrivacy={() => undefined}
          />
        </SettingsProvider>
      </QueryClientProvider>,
    );

    expect(screen.queryByRole('heading', { name: /In-App Reminders/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Enable reminders/i })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Hanafi' })).toHaveAttribute('aria-pressed', 'true');
    settingsRender.unmount();

    const deferred: { resolve: ((res: Response) => void) | null } = { resolve: null };
    vi.spyOn(globalThis, 'fetch')
      .mockImplementationOnce(
        () =>
          new Promise<Response>((resolve) => {
            deferred.resolve = resolve;
          }),
      )
      .mockResolvedValue(new Response('', { status: 503 }));

    const { putCachedMonthlySchedule } = await import('../storage/prayerDatabase');
    const { buildMonthlyCacheKey } = await import('../storage/cacheKeys');
    const decKey = buildMonthlyCacheKey(2026, 12, {
      latitude: 24.8167,
      longitude: 92.8,
      calculationMethod: 'auto',
      shafaq: 'general',
      asrSchool: 1,
      highLatitudeMethod: 'auto',
      hijriOffsetDays: 0,
    });
    const decDays = Array.from({ length: 31 }, (_, idx) => {
      const dayNum = String(idx + 1).padStart(2, '0');
      const dk = `2026-12-${dayNum}`;
      return {
        dateKey: dk,
        readableDate: `${dayNum} Dec 2026`,
        timingsIso: {
          Fajr: `${dk}T04:22:00+05:30`,
          Sunrise: `${dk}T05:52:00+05:30`,
          Dhuhr: `${dk}T11:11:00+05:30`,
          Asr: `${dk}T15:02:00+05:30`,
          Maghrib: `${dk}T16:30:00+05:30`,
          Isha: `${dk}T17:52:00+05:30`,
        },
        gregorian: {
          date: `${dayNum}-12-2026`,
          day: dayNum,
          monthNumber: 12,
          monthEn: 'December',
          weekdayEn: 'Friday',
          year: '2026',
        },
        hijri: {
          date: '01-07-1448',
          day: '1',
          monthNumber: 7,
          monthEn: 'Rajab',
          monthAr: 'رَجَب',
          year: '1448',
          designationAbbreviated: 'AH',
          holidays: [],
          method: 'HJCoSA',
        },
        meta: {
          latitude: 24.8167,
          longitude: 92.8,
          timezone: 'Asia/Kolkata',
          methodId: 17,
          methodName: 'JAKIM',
          school: 'HANAFI',
          latitudeAdjustmentMethod: 'ANGLE_BASED',
          midnightMode: 'STANDARD',
        },
      };
    });
    await putCachedMonthlySchedule(decKey, decDays, Date.parse('2026-12-11T10:00:00+05:30'));

    const qcCal = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qcCal}>
        <SettingsProvider>
          <CalendarView
            activeTimezone="Asia/Kolkata"
            todayDateKey="2026-12-11"
            nowMs={Date.parse('2026-12-11T12:00:00+05:30')}
          />
        </SettingsProvider>
      </QueryClientProvider>,
    );

    await waitFor(() => {
      expect(screen.getAllByText(/11 Dec 2026/i).length).toBeGreaterThan(0);
    });
    expect(screen.queryByText(/^Cached$/)).not.toBeInTheDocument();

    deferred.resolve?.(new Response('', { status: 400 }));
    await waitFor(() => {
      expect(screen.getByText(/Showing cached monthly schedule/i)).toBeInTheDocument();
    });
    expect(screen.queryByText(/^Cached$/)).not.toBeInTheDocument();
  });

  it('passes method=1 explicitly for Silchar and falls back to offline calculation without error screen when all APIs fail', async () => {
    const requestedMethodParams: string[] = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes('geocoding-api.open-meteo.com')) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              results: [
                {
                  id: 1256287,
                  name: 'Silchar',
                  latitude: 24.8333,
                  longitude: 92.7789,
                  admin1: 'Assam',
                  country: 'India',
                  country_code: 'IN',
                  feature_code: 'PPL',
                  timezone: 'Asia/Kolkata',
                  population: 178865,
                },
              ],
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          ),
        );
      }
      if (url.includes('aladhan') || url.includes('islamic.network') || url.includes('alislam.ru')) {
        const parsed = new URL(url);
        const m = parsed.searchParams.get('method');
        if (m) requestedMethodParams.push(m);
      }
      return Promise.resolve(new Response('down', { status: 503 }));
    });

    const user = userEvent.setup();
    renderApp();

    const searchBox = screen.getByLabelText(/Search for a city or town/i);
    await user.type(searchBox, 'Silchar');
    await waitFor(() => {
      expect(screen.getByText(/Silchar, Assam, India/i)).toBeInTheDocument();
    });
    await user.click(screen.getByRole('button', { name: /Silchar, Assam, India/i }));

    // All remote prayer APIs returned 503 on fresh cache -> Tier 4 offline calculation renders immediately with zero error screen
    await waitFor(() => {
      expect(screen.getByText('Offline calculation')).toBeInTheDocument();
    });
    expect(screen.getByRole('heading', { name: /Today's Prayer Times/i })).toBeInTheDocument();
    expect(screen.getByText(/University of Islamic Sciences, Karachi · Hanafi/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Night & Tahajjud/i })).toBeInTheDocument();
    expect(requestedMethodParams.length).toBeGreaterThan(0);
    expect(requestedMethodParams.every((m) => m === '1')).toBe(true);
  });
});
