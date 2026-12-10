import { describe, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SettingsProvider } from '../state/SettingsContext';
import App from '../App';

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

describe('Salah Timings UI integration & security checks', () => {
  it('never requests geolocation on initial load and renders onboarding with default skip', async () => {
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

    expect(screen.getByRole('heading', { name: /Welcome to Salah Timings/i })).toBeInTheDocument();
    expect(geoSpy).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: /Skip & use default/i }));

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /Barak Valley, Assam, India/i })).toBeInTheDocument();
    });
    expect(screen.getByText(/Default location/i)).toBeInTheDocument();
    expect(screen.getByText(/Made with ❤️ by Gulshan/i)).toBeInTheDocument();
  });

  it('safely renders untrusted external geocoder strings as plain text and restores dialog focus', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes('nominatim')) {
        return Promise.resolve(
          new Response(
            JSON.stringify([
              {
                place_id: 999,
                lat: '51.5074',
                lon: '-0.1278',
                display_name: '<img src=x onerror=alert(1)>London, UK',
                address: {
                  city: '<script>evil()</script>London',
                  country: 'United Kingdom',
                },
              },
            ]),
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

    await user.click(screen.getByRole('button', { name: /Skip & use default/i }));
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
    // Wait >1100ms across live 1s clock tick to verify AccessibleDialog does not steal focus back to Close button
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 1150));
    });
    expect(document.activeElement).toBe(searchBox);

    // Typing alone must NOT fire Nominatim request!
    const hasNominatimCall = vi.mocked(globalThis.fetch).mock.calls.some((call) => {
      const arg = call[0];
      const url = typeof arg === 'string' ? arg : arg instanceof URL ? arg.toString() : arg.url;
      return url.includes('nominatim');
    });
    expect(hasNominatimCall).toBe(false);

    await user.click(screen.getByRole('button', { name: /^Search$/i }));

    await waitFor(() => {
      expect(screen.getByText(/<script>evil\(\)<\/script>London, United Kingdom/i)).toBeInTheDocument();
    });
    // Ensure no injected <img> or <script> element was created inside the dialog
    expect(dialog.querySelector('script')).toBeNull();
    expect(dialog.querySelector('img[src="x"]')).toBeNull();

    await user.keyboard('{Escape}');
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(document.activeElement).toBe(changeLocBtn);
  });
});
