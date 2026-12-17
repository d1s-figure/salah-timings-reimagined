import { expect, test, type Page, type Route } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

function buildAladhanDay(
  dateKey: string,
  opts: {
    timezone?: string;
    offset?: string;
    methodId?: number;
    methodName?: string;
    school?: string;
    fajr?: string;
    dhuhr?: string;
    asr?: string;
    maghrib?: string;
    isha?: string;
  } = {},
) {
  const tz = opts.timezone ?? 'Asia/Kolkata';
  const off = opts.offset ?? '+05:30';
  const [y, m, d] = dateKey.split('-');
  return {
    timings: {
      Fajr: `${dateKey}T${opts.fajr ?? '04:22:00'}${off}`,
      Sunrise: `${dateKey}T05:52:00${off}`,
      Dhuhr: `${dateKey}T${opts.dhuhr ?? '11:11:00'}${off}`,
      Asr: `${dateKey}T${opts.asr ?? '14:11:00'}${off}`,
      Sunset: `${dateKey}T${opts.maghrib ?? '16:30:00'}${off}`,
      Maghrib: `${dateKey}T${opts.maghrib ?? '16:30:00'}${off}`,
      Isha: `${dateKey}T${opts.isha ?? '17:52:00'}${off}`,
      Imsak: `${dateKey}T04:12:00${off}`,
      Midnight: `${dateKey}T23:11:00${off}`,
    },
    date: {
      readable: `${d} Dec ${y}`,
      timestamp: '1796866200',
      gregorian: {
        date: `${d}-${m}-${y}`,
        format: 'DD-MM-YYYY',
        day: d,
        weekday: { en: 'Thursday' },
        month: { number: Number(m), en: 'December' },
        year: y,
      },
      hijri: {
        date: '01-07-1448',
        format: 'DD-MM-YYYY',
        day: '1',
        weekday: { en: 'Al Khamees', ar: 'الخميس' },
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
      timezone: tz,
      method: {
        id: opts.methodId ?? 17,
        name: opts.methodName ?? 'Jabatan Kemajuan Islam Malaysia (JAKIM)',
      },
      latitudeAdjustmentMethod: 'ANGLE_BASED',
      midnightMode: 'STANDARD',
      school: opts.school ?? 'STANDARD',
    },
  };
}

function buildAladhanMonth(year: number, month: number, opts: Parameters<typeof buildAladhanDay>[1] = {}) {
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const data = [];
  for (let day = 1; day <= daysInMonth; day += 1) {
    const key = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    data.push(buildAladhanDay(key, opts));
  }
  return { code: 200, status: 'OK', data };
}

async function setupControlledNetworkMocks(
  page: Page,
  options: {
    failOnMethod?: number;
    failAladhan?: boolean;
    failSecondary?: boolean;
    trackAladhanMethods?: Array<{ url: string; method: string | null }>;
    trackSecondaryRequests?: string[];
    trackNominatim?: string[];
    isOffline?: () => boolean;
  } = {},
) {
  const handleAladhanRoute = async (route: Route) => {
    if (options.isOffline?.()) {
      await route.abort('internetdisconnected');
      return;
    }
    const url = new URL(route.request().url());
    const methodParam = url.searchParams.get('method');
    options.trackAladhanMethods?.push({ url: url.toString(), method: methodParam });

    if (options.failAladhan) {
      await route.fulfill({
        status: 503,
        contentType: 'application/json',
        body: JSON.stringify({ code: 503, status: 'SERVICE_UNAVAILABLE', data: 'Outage' }),
      });
      return;
    }

    const schoolParam = url.searchParams.get('school');
    const lat = Number(url.searchParams.get('latitude') ?? '24.8167');

    if (options.failOnMethod !== undefined && Number(methodParam) === options.failOnMethod) {
      await route.abort('failed');
      return;
    }

    const isLondon = Math.abs(lat - 51.5074) < 0.2;
    const isTokyo = Math.abs(lat - 35.6762) < 0.2;
    const isKl = Math.abs(lat - 3.139) < 0.2;

    const tz = isLondon
      ? 'Europe/London'
      : isTokyo
        ? 'Asia/Tokyo'
        : isKl
          ? 'Asia/Kuala_Lumpur'
          : 'Asia/Kolkata';
    const off = isLondon ? '+00:00' : isTokyo ? '+09:00' : isKl ? '+08:00' : '+05:30';
    // Simulate AlAdhan server's faulty coordinate heuristic when method is omitted!
    const methodId = methodParam ? Number(methodParam) : isLondon ? 3 : 17;
    const methodName =
      methodId === 1
        ? 'University of Islamic Sciences, Karachi'
        : methodId === 2
          ? 'Islamic Society of North America (ISNA)'
          : methodId === 3
            ? 'Muslim World League'
            : 'Jabatan Kemajuan Islam Malaysia (JAKIM)';
    const school = schoolParam === '1' ? 'HANAFI' : 'STANDARD';
    const asr = school === 'HANAFI' ? '15:02:00' : '14:11:00';
    const fajr = methodId === 1 ? '04:35:00' : '04:26:00';

    const calendarMatch = /\/calendar\/(\d{4})\/(\d{1,2})/.exec(url.pathname);
    if (calendarMatch) {
      const year = Number(calendarMatch[1]);
      const month = Number(calendarMatch[2]);
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(buildAladhanMonth(year, month, { timezone: tz, offset: off, methodId, methodName, school, fajr, asr })),
      });
      return;
    }

    const dayMatch = /\/timings\/(\d{2})-(\d{2})-(\d{4})/.exec(url.pathname);
    const dateKey = dayMatch ? `${dayMatch[3]}-${dayMatch[2]}-${dayMatch[1]}` : '2026-12-10';

    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        code: 200,
        status: 'OK',
        data: buildAladhanDay(dateKey, { timezone: tz, offset: off, methodId, methodName, school, fajr, asr }),
      }),
    });
  };

  await page.route('https://api.aladhan.com/**', handleAladhanRoute);
  await page.route('https://aladhan.api.islamic.network/**', handleAladhanRoute);
  await page.route('https://aladhan.api.alislam.ru/**', handleAladhanRoute);

  await page.route('https://ummahapi.com/**', async (route) => {
    if (options.isOffline?.()) {
      await route.abort('internetdisconnected');
      return;
    }
    const url = new URL(route.request().url());
    options.trackSecondaryRequests?.push(url.toString());

    if (options.failSecondary) {
      await route.fulfill({
        status: 503,
        contentType: 'application/json',
        body: JSON.stringify({ success: false, error: 'Outage' }),
      });
      return;
    }

    const lat = Number(url.searchParams.get('lat') ?? '24.8333');
    const lng = Number(url.searchParams.get('lng') ?? '92.7789');
    const method = url.searchParams.get('method') ?? 'Karachi';
    const madhab = url.searchParams.get('madhab') ?? 'Hanafi';

    if (url.pathname.endsWith('/month')) {
      const year = Number(url.searchParams.get('year') ?? '2026');
      const month = Number(url.searchParams.get('month') ?? '12');
      const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
      const days = Array.from({ length: daysInMonth }, (_, idx) => {
        const dd = String(idx + 1).padStart(2, '0');
        const dk = `${year}-${String(month).padStart(2, '0')}-${dd}`;
        return {
          date: dk,
          day: idx + 1,
          day_name: 'Thursday',
          prayer_datetimes: {
            fajr: `${dk}T04:35:00+05:30`,
            sunrise: `${dk}T05:57:00+05:30`,
            dhuhr: `${dk}T11:16:00+05:30`,
            asr: `${dk}T14:57:00+05:30`,
            maghrib: `${dk}T16:33:00+05:30`,
            isha: `${dk}T17:54:00+05:30`,
          },
        };
      });
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          data: {
            location: { latitude: lat, longitude: lng },
            timezone: 'Asia/Kolkata',
            month,
            year,
            days,
          },
        }),
      });
      return;
    }

    const reqDate = url.searchParams.get('date') ?? '2026-12-10';
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        success: true,
        data: {
          date: reqDate,
          timezone: 'Asia/Kolkata',
          location: { latitude: lat, longitude: lng },
          calculation_method: method,
          madhab,
          prayer_datetimes: {
            fajr: `${reqDate}T04:35:00+05:30`,
            sunrise: `${reqDate}T05:57:00+05:30`,
            dhuhr: `${reqDate}T11:16:00+05:30`,
            asr: `${reqDate}T14:57:00+05:30`,
            maghrib: `${reqDate}T16:33:00+05:30`,
            isha: `${reqDate}T17:54:00+05:30`,
          },
        },
      }),
    });
  });

  await page.route('https://geocoding-api.open-meteo.com/**', async (route) => {
    if (options.isOffline?.()) {
      await route.abort('internetdisconnected');
      return;
    }
    const url = new URL(route.request().url());
    const name = (url.searchParams.get('name') ?? '').toLowerCase();
    const results = name.startsWith('lon')
      ? [
          {
            id: 101,
            name: 'London',
            latitude: 51.5074,
            longitude: -0.1278,
            admin1: 'England',
            country: 'United Kingdom',
            country_code: 'GB',
            timezone: 'Europe/London',
            feature_code: 'PPLC',
            population: 8900000,
          },
        ]
      : name.startsWith('silc')
        ? [
            {
              id: 1256287,
              name: 'Silchar',
              latitude: 24.82733,
              longitude: 92.79787,
              admin1: 'Assam',
              country: 'India',
              country_code: 'IN',
              timezone: 'Asia/Kolkata',
              feature_code: 'PPL',
              population: 178865,
            },
          ]
        : name.startsWith('kuala')
          ? [
              {
                id: 1735161,
                name: 'Kuala Lumpur',
                latitude: 3.1412,
                longitude: 101.68653,
                admin1: 'Kuala Lumpur',
                country: 'Malaysia',
                country_code: 'MY',
                timezone: 'Asia/Kuala_Lumpur',
                feature_code: 'PPLC',
                population: 1453975,
              },
            ]
          : name.startsWith('singapo')
            ? [
                {
                  id: 9001,
                  name: 'Singapo',
                  latitude: 3.55,
                  longitude: 19.2,
                  admin1: 'Sud-Ubangi',
                  country: 'Democratic Republic of Congo',
                  country_code: 'CD',
                  timezone: 'Africa/Kinshasa',
                  feature_code: 'PPL',
                  population: 1200,
                },
                {
                  id: 9002,
                  name: 'Singapore',
                  latitude: 1.3521,
                  longitude: 103.8198,
                  country: 'Singapore',
                  country_code: 'SG',
                  timezone: 'Asia/Singapore',
                  feature_code: 'PPLC',
                  population: 5638700,
                },
                {
                  id: 9003,
                  name: 'Singapoor Township',
                  latitude: 17.44,
                  longitude: 78.65,
                  admin1: 'Telangana',
                  country: 'India',
                  country_code: 'IN',
                  timezone: 'Asia/Kolkata',
                  feature_code: 'PPL',
                  population: 45000,
                },
                {
                  id: 9004,
                  name: 'Singapore',
                  latitude: -23.9,
                  longitude: 29.45,
                  admin1: 'Limpopo',
                  country: 'South Africa',
                  country_code: 'ZA',
                  timezone: 'Africa/Johannesburg',
                  feature_code: 'PPL',
                  population: 8000,
                },
                {
                  id: 9005,
                  name: 'Singapore United',
                  latitude: 42.1,
                  longitude: -71.2,
                  admin1: 'Massachusetts',
                  country: 'United States',
                  country_code: 'US',
                  timezone: 'America/New_York',
                  feature_code: 'PPL',
                  population: 3000,
                },
              ]
            : [];

    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ results }),
    });
  });

  await page.route('https://nominatim.openstreetmap.org/**', async (route) => {
    if (options.isOffline?.()) {
      await route.abort('internetdisconnected');
      return;
    }
    const url = new URL(route.request().url());
    options.trackNominatim?.push(url.toString());

    if (url.pathname.includes('/reverse')) {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          place_id: 777,
          lat: '35.6762',
          lon: '139.6503',
          display_name: 'Tokyo, Japan',
          address: { city: 'Tokyo', country: 'Japan' },
        }),
      });
      return;
    }

    const q = (url.searchParams.get('q') ?? '').toLowerCase();
    const results = q.includes('london')
      ? [
          {
            place_id: 101,
            lat: '51.5074',
            lon: '-0.1278',
            display_name: 'London, Greater London, England, United Kingdom',
            address: { city: 'London', state: 'England', country: 'United Kingdom' },
          },
        ]
      : [];

    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(results),
    });
  });
}

function attachErrorCollectors(page: Page) {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      const txt = msg.text();
      // Ignore intentional offline / aborted route test noise if any
      if (!txt.includes('net::ERR_FAILED') && !txt.includes('Failed to load resource')) {
        errors.push(`console.error: ${txt}`);
      }
    }
  });
  return errors;
}

test.describe('Salah Clock E2E & Accessibility Suite', () => {
  test('onboarding skip, real-time partial city autocomplete, saved delete, GPS, calendar & Qibla', async ({ page }) => {
    const errors = attachErrorCollectors(page);
    const nominatimCalls: string[] = [];

    // Fix deterministic time at 2026-12-10T12:30:00+05:30 (Dhuhr active, next Hanafi Asr at 15:02)
    await page.clock.install({ time: new Date('2026-12-10T12:30:00+05:30') });
    await setupControlledNetworkMocks(page, { trackNominatim: nominatimCalls });

    // Track whether geolocation is requested before user clicks
    await page.addInitScript(() => {
      (window as unknown as { __geoCalls: number }).__geoCalls = 0;
      Object.defineProperty(navigator, 'geolocation', {
        configurable: true,
        value: {
          getCurrentPosition: (
            success: PositionCallback,
            error?: PositionErrorCallback,
          ) => {
            (window as unknown as { __geoCalls: number }).__geoCalls += 1;
            const mode = localStorage.getItem('__test_geo_mode') ?? 'grant';
            if (mode === 'deny' && error) {
              error({
                code: 1,
                message: 'Permission denied',
                PERMISSION_DENIED: 1,
                POSITION_UNAVAILABLE: 2,
                TIMEOUT: 3,
              });
              return;
            }
            success({
              coords: {
                latitude: 35.6762,
                longitude: 139.6503,
                accuracy: 25,
                altitude: null,
                altitudeAccuracy: null,
                heading: null,
                speed: null,
                toJSON() { return {}; },
              },
              timestamp: Date.now(),
              toJSON() { return {}; },
            });
          },
        },
      });
    });

    await page.goto('./');
    await expect(page.locator('#salah-pwa-splash-overlay')).toHaveCount(0);
    await expect(page.getByRole('heading', { name: /Set Your Location/i })).toBeVisible();

    const geoCallsBefore = await page.evaluate(() => (window as unknown as { __geoCalls: number }).__geoCalls);
    expect(geoCallsBefore).toBe(0);

    // Skip onboarding -> Default Barak Valley
    await page.getByRole('button', { name: /Use default:/i }).click();
    await expect(page.getByRole('heading', { name: /Barak Valley, Assam, India/i })).toBeAttached();
    await expect(page.getByText(/Default/i).first()).toBeVisible();
    // Hanafi Asr is 15:02 (~2h 32m after 12:30, tolerating the ~1s launch splash elapsed under live clock)
    await expect(page.getByTestId('countdown-digits')).toHaveText(/^02:3[12]:\d{2}$/);
    await expect(page.getByTestId('prayer-row-dhuhr')).toContainText('Active');
    await expect(page.getByTestId('prayer-row-asr')).toContainText('Next');
    await expect(page.getByTestId('prayer-row-asr')).not.toHaveClass(/prayer-row-next/);

    // Expand Night & Tahajjud
    await page.getByRole('button', { name: /Night & Tahajjud/i }).click();
    await expect(page.getByText(/Final Third \(Most Beneficial\)/i)).toBeVisible();

    // Real-time partial prefix autocomplete via Location dialog (zero Nominatim requests)
    await page.getByRole('button', { name: /Change location, current:/i }).click();
    const dialog = page.getByRole('dialog', { name: /Choose Location/i });
    await expect(dialog).toBeVisible();

    await dialog.getByLabel(/Search for a city or town/i).fill('Lon');
    await expect(dialog.getByText(/London, England, United Kingdom/i)).toBeVisible();
    await expect(dialog.getByText(/51\.5074/)).toBeHidden();
    expect(nominatimCalls.length).toBe(0);

    await dialog.getByRole('button', { name: /London, England, United Kingdom/i }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByRole('button', { name: /Change location, current: London/i })).toBeVisible();

    // Verify saved locations (including Default Barak Valley) can be deleted
    await page.getByRole('button', { name: /Change location, current:/i }).click();
    const savedDialog = page.getByRole('dialog', { name: /Choose Location/i });
    const removeDefaultBtn = savedDialog.getByRole('button', { name: /Remove saved location Barak Valley/i });
    await expect(removeDefaultBtn).toBeVisible();
    await removeDefaultBtn.click();
    await expect(savedDialog.getByText(/Barak Valley, Assam, India/i)).toBeHidden();
    await page.keyboard.press('Escape');
    await expect(savedDialog).toBeHidden();

    // GPS Denied then GPS Granted
    await page.getByRole('button', { name: /Change location, current:/i }).click();
    await page.evaluate(() => localStorage.setItem('__test_geo_mode', 'deny'));
    await page.getByRole('dialog').getByRole('button', { name: /Use my location/i }).click();
    await expect(page.getByRole('alert')).toContainText(/permission denied/i);

    await page.evaluate(() => localStorage.setItem('__test_geo_mode', 'grant'));
    await page.getByRole('dialog').getByRole('button', { name: /Use my location/i }).click();
    await expect(page.getByRole('button', { name: /Change location, current: Tokyo/i })).toBeVisible();

    // Keyboard Escape closes dialog cleanly
    await page.getByRole('button', { name: /Change location, current:/i }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toBeHidden();

    // Calendar navigation under /salah-timings/ base path
    await page.getByRole('navigation', { name: /Primary navigation/i }).getByRole('button', { name: 'Calendar' }).click();
    await expect(page).toHaveURL(/\/salah-timings\/calendar$/);
    await expect(page.getByRole('heading', { name: /Monthly Calendar/i })).toBeVisible();
    await page.getByRole('button', { name: 'Next month' }).click();
    await expect(page.getByText(/January 2027/i).first()).toBeVisible();
    await page.getByRole('button', { name: 'Previous month' }).click();
    await expect(page.getByText(/December 2026/i).first()).toBeVisible();

    // Qibla numeric fallback (Tokyo ~293.0 deg) + sensor consent / no-sensor handling
    await page.getByRole('navigation', { name: /Primary navigation/i }).getByRole('button', { name: 'Qibla' }).click();
    await expect(page.getByRole('heading', { name: /Qibla Direction/i })).toBeVisible();
    await expect(page.getByText(/293\.0° WNW/i)).toBeVisible();
    await expect(page.getByRole('button', { name: /Allow compass sensor/i })).toBeVisible();
    await page.getByRole('button', { name: /Allow compass sensor/i }).click();
    await expect(
      page.getByText(/does not have a magnetometer \(compass\) sensor/i),
    ).toBeVisible();
    await expect(page.getByText(/293\.0° WNW/i)).toBeVisible();

    expect(errors).toEqual([]);
  });

  test('settings persistence across reload, themes, and automated axe WCAG checks', async ({ page }) => {
    const errors = attachErrorCollectors(page);
    await page.clock.install({ time: new Date('2026-12-10T10:00:00+05:30') });
    await setupControlledNetworkMocks(page);

    await page.goto('./');
    await expect(page.locator('#salah-pwa-splash-overlay')).toHaveCount(0);
    if (process.env.QA_SCREENSHOT_DIR) {
      await page.setViewportSize({ width: 390, height: 844 });
      await expect(page.getByRole('heading', { name: /Set Your Location/i })).toBeVisible();
      await page.screenshot({ path: `${process.env.QA_SCREENSHOT_DIR}/mobile-390-onboarding.png`, fullPage: true });
      await page.setViewportSize({ width: 1280, height: 720 });
    }
    await page.getByRole('button', { name: /Use default:/i }).click();
    await expect(page.getByRole('heading', { name: /Today's Prayer Times/i })).toBeVisible();

    // Switch to Settings: verify Hanafi is default and Reminders card is removed, then test switches
    await page.getByRole('navigation', { name: /Primary navigation/i }).getByRole('button', { name: 'Settings' }).click();
    await expect(page.getByRole('button', { name: 'Hanafi' })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByRole('heading', { name: /In-App Reminders/i })).toHaveCount(0);
    await page.getByLabel('Calculation Method', { exact: true }).selectOption('1');
    await page.getByRole('button', { name: 'Standard' }).click();
    await page.getByRole('button', { name: 'Hanafi' }).click();
    await page.getByRole('button', { name: '24-hour' }).click();
    await page.getByRole('button', { name: 'Light' }).click();

    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    await expect(
      page.getByText(/Active: University of Islamic Sciences, Karachi · Hanafi/i),
    ).toBeVisible();

    // Reload on /settings -> confirms SPA route reload AND persisted preferences!
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    await expect(page.getByLabel('Calculation Method', { exact: true })).toHaveValue('1');
    await expect(page.getByRole('button', { name: '24-hour' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await page
      .getByRole('navigation', { name: /Primary navigation/i })
      .getByRole('button', { name: 'Today' })
      .click();
    await expect(page.getByTestId('prayer-row-asr')).toContainText('15:02');
    await expect(page.getByTestId('prayer-row-fajr')).toHaveClass(/prayer-row-passed/);
    await expect(page.getByTestId('prayer-row-sunrise')).toHaveClass(/prayer-row-passed/);
    const passedStyle = await page.getByTestId('prayer-row-fajr').evaluate((el) => {
      const st = window.getComputedStyle(el);
      return {
        borderColor: st.borderTopColor,
        borderWidth: st.borderTopWidth,
        opacity: Number.parseFloat(st.opacity),
      };
    });
    expect(passedStyle.borderWidth).toBe('1px');
    expect(passedStyle.borderColor).not.toBe('rgba(0, 0, 0, 0)');
    expect(passedStyle.borderColor).not.toBe('transparent');
    expect(passedStyle.opacity).toBeLessThan(1);
    // At 10:00 (between Sunrise and Dhuhr), "Current" pill must stay hidden while Next Dhuhr remains visible
    await expect(page.getByText(/Between Sunrise & Dhuhr/i)).toBeHidden();
    await expect(page.getByText(/Current:/i)).toBeHidden();

    if (process.env.QA_SCREENSHOT_DIR) {
      await page.screenshot({ path: `${process.env.QA_SCREENSHOT_DIR}/today-light.png` });
      await page.setViewportSize({ width: 390, height: 844 });
      await page.screenshot({ path: `${process.env.QA_SCREENSHOT_DIR}/mobile-390-morning-light.png`, fullPage: true });
      await page.setViewportSize({ width: 1280, height: 720 });
    }

    // Run axe WCAG 2.2 AA check across ALL fully loaded views in Light theme
    const tabHeadings: Record<'Today' | 'Calendar' | 'Qibla' | 'Settings' | 'Privacy', RegExp> = {
      Today: /Today's Prayer Times/i,
      Calendar: /Monthly Calendar/i,
      Qibla: /Qibla Direction/i,
      Settings: /^Settings$/i,
      Privacy: /Privacy & About/i,
    };

    for (const tab of ['Today', 'Calendar', 'Qibla', 'Settings', 'Privacy'] as const) {
      await page
        .getByRole('navigation', { name: /Primary navigation/i })
        .getByRole('button', { name: tab })
        .click();
      await expect(page.getByRole('heading', { name: tabHeadings[tab] })).toBeVisible();
      if (tab === 'Calendar') {
        await expect(page.getByRole('button', { name: 'Export CSV' })).toBeVisible();
      }
      if (process.env.QA_SCREENSHOT_DIR && (tab === 'Calendar' || tab === 'Qibla')) {
        await page.screenshot({
          path: `${process.env.QA_SCREENSHOT_DIR}/${tab.toLowerCase()}.png`,
        });
      }
      const results = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
        .analyze();
      const seriousOrCritical = results.violations.filter(
        (v) => v.impact === 'serious' || v.impact === 'critical',
      );
      expect(seriousOrCritical, `Axe violations on ${tab} (Light)`).toEqual([]);
    }

    // Switch to Dark theme and verify Today axe check too
    await page
      .getByRole('navigation', { name: /Primary navigation/i })
      .getByRole('button', { name: 'Settings' })
      .click();
    await expect(page.getByRole('heading', { name: /^Settings$/i })).toBeVisible();
    await page.getByRole('button', { name: 'Dark' }).click();
    await page
      .getByRole('navigation', { name: /Primary navigation/i })
      .getByRole('button', { name: 'Today' })
      .click();
    await expect(page.getByRole('heading', { name: /Today's Prayer Times/i })).toBeVisible();
    if (process.env.QA_SCREENSHOT_DIR) {
      await page.screenshot({ path: `${process.env.QA_SCREENSHOT_DIR}/today-dark.png` });
      await page.setViewportSize({ width: 390, height: 844 });
      await page.screenshot({ path: `${process.env.QA_SCREENSHOT_DIR}/mobile-390-morning-dark.png`, fullPage: true });
      await page.setViewportSize({ width: 1280, height: 720 });
    }
    const darkResults = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze();
    expect(
      darkResults.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical'),
    ).toEqual([]);

    // Reset all on Settings returns immediately to Set Your Location and re-onboarding lands on Today
    await page
      .getByRole('navigation', { name: /Primary navigation/i })
      .getByRole('button', { name: 'Settings' })
      .click();
    await page.getByRole('button', { name: /Reset all/i }).click();
    await page.getByRole('button', { name: /Confirm reset/i }).click();
    await expect(page.getByRole('heading', { name: /Set Your Location/i })).toBeVisible();
    await page.getByRole('button', { name: /Use default:/i }).click();
    await expect(page.getByRole('heading', { name: /Today's Prayer Times/i })).toBeVisible();
    await expect(page).toHaveURL(/\/salah-timings\/$/);

    expect(errors).toEqual([]);
  });

  test('offline warm reload with SW precache, uncached offline state, and reconnect recovery', async ({ page, context }) => {
    const errors = attachErrorCollectors(page);
    let simulatedOffline = false;
    await setupControlledNetworkMocks(page, { isOffline: () => simulatedOffline });

    await page.goto('./');
    await expect(page.locator('#salah-pwa-splash-overlay')).toHaveCount(0);
    if (process.env.QA_SCREENSHOT_DIR) {
      await page.setViewportSize({ width: 390, height: 844 });
      await expect(page.getByRole('heading', { name: /Set Your Location/i })).toBeVisible();
      await page.screenshot({ path: `${process.env.QA_SCREENSHOT_DIR}/mobile-390-onboarding.png`, fullPage: true });
      await page.setViewportSize({ width: 1280, height: 720 });
    }
    await page.getByRole('button', { name: /Use default:/i }).click();
    await expect(page.getByRole('heading', { name: /Today's Prayer Times/i })).toBeVisible();

    // Wait for SW registration & activation on production preview
    await page.evaluate(async () => {
      if ('serviceWorker' in navigator) {
        await navigator.serviceWorker.ready;
      }
    });

    // Go offline WITHOUT reloading -> Calendar warm-cached from Today still renders (networkMode: 'always')
    simulatedOffline = true;
    await context.setOffline(true);
    await page.getByRole('navigation', { name: /Primary navigation/i }).getByRole('button', { name: 'Calendar' }).click();
    await expect(page.getByRole('button', { name: 'Export CSV' })).toBeVisible();
    await page.getByRole('navigation', { name: /Primary navigation/i }).getByRole('button', { name: 'Today' }).click();

    // Perform full browser reload while still offline
    await page.reload();

    await expect(page.getByRole('button', { name: /Change location, current: Barak Valley/i })).toBeVisible();
    // Unified single offline banner with Retry button (and no redundant Hero "Offline — saved timings" badge)
    await expect(page.getByText(/Offline — showing saved timings/i)).toHaveCount(1);
    await expect(page.getByRole('button', { name: /Retry/i })).toBeVisible();
    await expect(page.getByText(/^Offline — saved timings$/i)).toHaveCount(0);
    if (process.env.QA_SCREENSHOT_DIR) {
      await page.setViewportSize({ width: 390, height: 844 });
      await page.screenshot({ path: `${process.env.QA_SCREENSHOT_DIR}/mobile-390-offline.png`, fullPage: true });
      await page.setViewportSize({ width: 1280, height: 720 });
    }

    // Switch to an uncached method (Method 2 ISNA) while offline -> Tier 4 offline calculation renders immediately (no error screen!)
    await page.getByRole('navigation', { name: /Primary navigation/i }).getByRole('button', { name: 'Settings' }).click();
    await page.getByLabel('Calculation Method', { exact: true }).selectOption('2');
    await page.getByRole('navigation', { name: /Primary navigation/i }).getByRole('button', { name: 'Today' }).click();
    await expect(page.getByRole('heading', { name: /Today's Prayer Times/i })).toBeVisible();
    await expect(page.getByText('Offline calculation')).toBeVisible();
    await expect(page.getByTestId('countdown-digits')).toBeVisible();
    await expect(page.getByRole('heading', { name: /Offline — no saved timings/i })).toHaveCount(0);

    // Reconnect -> automatic online recovery upgrades Today timings cleanly to live without Offline calculation badge
    simulatedOffline = false;
    await context.setOffline(false);
    await expect(page.getByRole('heading', { name: /Today's Prayer Times/i })).toBeVisible();
    await expect(page.getByText(/Offline — saved timings/i)).toBeHidden();
    await expect(page.getByText('Offline calculation')).toBeHidden();
    await expect(page.getByTestId('countdown-digits')).toBeVisible();

    expect(errors).toEqual([]);
  });

  test('responsive layouts (320px, 360px, 390px, 768px, 1024px, 1440px) have zero horizontal overflow and >=44px targets', async ({ page }) => {
    const errors = attachErrorCollectors(page);
    await setupControlledNetworkMocks(page);

    await page.goto('./');
    await expect(page.locator('#salah-pwa-splash-overlay')).toHaveCount(0);
    if (process.env.QA_SCREENSHOT_DIR) {
      await page.setViewportSize({ width: 390, height: 844 });
      await expect(page.getByRole('heading', { name: /Set Your Location/i })).toBeVisible();
      await page.screenshot({ path: `${process.env.QA_SCREENSHOT_DIR}/mobile-390-onboarding.png`, fullPage: true });
      await page.setViewportSize({ width: 1280, height: 720 });
    }
    await page.getByRole('button', { name: /Use default:/i }).click();
    await expect(page.getByRole('heading', { name: /Today's Prayer Times/i })).toBeVisible();

    // Verify dialog keeps input focus across real >1.1s live clock ticks
    await page.getByRole('button', { name: /Change location, current:/i }).click();
    const searchInput = page.getByRole('dialog').getByLabel(/Search for a city or town/i);
    await searchInput.click();
    await page.waitForTimeout(1200);
    await expect(searchInput).toBeFocused();
    await page.keyboard.press('Escape');

    for (const viewport of [
      { width: 320, height: 640 },
      { width: 360, height: 740 },
      { width: 390, height: 844 },
      { width: 768, height: 1024 },
      { width: 1024, height: 768 },
      { width: 1440, height: 900 },
    ]) {
      await page.setViewportSize(viewport);
      if (process.env.QA_SCREENSHOT_DIR && viewport.width === 390) {
        await page.screenshot({ path: `${process.env.QA_SCREENSHOT_DIR}/mobile-390-today.png`, fullPage: true });
        await page.getByRole('button', { name: /Night & Tahajjud/i }).click();
        await expect(page.getByText(/Final Third \(Most Beneficial\)/i)).toBeVisible();
        await page.screenshot({ path: `${process.env.QA_SCREENSHOT_DIR}/mobile-390-night.png`, fullPage: true });
        await page.getByRole('button', { name: /Change location, current:/i }).click();
        await expect(page.getByRole('dialog', { name: /Choose Location/i })).toBeVisible();
        await page.getByRole('dialog').getByLabel(/Search for a city or town/i).fill('silc');
        await expect(page.getByRole('dialog').getByText(/Silchar, Assam, India/i)).toBeVisible();
        await page.screenshot({ path: `${process.env.QA_SCREENSHOT_DIR}/mobile-390-location.png` });
        await page.keyboard.press('Escape');
        await expect(page.getByRole('dialog')).toBeHidden();
        await page.getByRole('navigation', { name: /Mobile navigation/i }).getByRole('button', { name: 'Calendar' }).click();
        await expect(page.getByRole('heading', { name: /Monthly Calendar/i })).toBeVisible();
        await page.screenshot({ path: `${process.env.QA_SCREENSHOT_DIR}/mobile-390-calendar.png`, fullPage: true });
        await page.getByRole('navigation', { name: /Mobile navigation/i }).getByRole('button', { name: 'Qibla' }).click();
        await expect(page.getByRole('heading', { name: /Qibla Direction/i })).toBeVisible();
        await page.screenshot({ path: `${process.env.QA_SCREENSHOT_DIR}/mobile-390-qibla.png`, fullPage: true });
        await page.getByRole('navigation', { name: /Mobile navigation/i }).getByRole('button', { name: 'Settings' }).click();
        await expect(page.getByRole('heading', { name: /^Settings$/i })).toBeVisible();
        await page.screenshot({ path: `${process.env.QA_SCREENSHOT_DIR}/mobile-390-settings.png`, fullPage: true });
        await page.getByRole('navigation', { name: /Mobile navigation/i }).getByRole('button', { name: 'Today' }).click();
        await expect(page.getByRole('heading', { name: /Today's Prayer Times/i })).toBeVisible();
      }
      const metrics = await page.evaluate(() => {
        const overflow = document.documentElement.scrollWidth > window.innerWidth;
        const buttons = Array.from(document.querySelectorAll('button:not([hidden])'))
          .filter((el) => {
            const style = window.getComputedStyle(el);
            const rect = el.getBoundingClientRect();
            return style.display !== 'none' && style.visibility !== 'hidden' && rect.width > 0 && rect.height > 0;
          })
          .map((el) => {
            const rect = el.getBoundingClientRect();
            return {
              text: el.textContent.trim() || el.getAttribute('aria-label') || 'btn',
              width: Math.round(rect.width),
              height: Math.round(rect.height),
            };
          });
        const tooSmall = buttons.filter((b) => b.width < 44 || b.height < 44);
        return { overflow, tooSmall };
      });
      expect(metrics.overflow, `Horizontal overflow at ${viewport.width}px`).toBe(false);
      expect(metrics.tooSmall, `Undersized buttons at ${viewport.width}px`).toEqual([]);
    }

    // 200% zoom simulation (equivalent 640px CSS width at 1280px screen / 200% font-size scaling)
    await page.setViewportSize({ width: 640, height: 480 });
    await page.evaluate(() => {
      document.documentElement.style.fontSize = '32px';
    });
    const zoomedOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    );
    expect(zoomedOverflow, 'Horizontal overflow at 200% zoom').toBe(false);

    expect(errors).toEqual([]);
  });

  test('auto-selects Karachi (method=1) for Silchar and JAKIM (method=17) for Kuala Lumpur', async ({ page }) => {
    const errors = attachErrorCollectors(page);
    const aladhanCalls: Array<{ url: string; method: string | null }> = [];
    await page.clock.install({ time: new Date('2026-12-17T10:00:00+05:30') });
    await setupControlledNetworkMocks(page, { trackAladhanMethods: aladhanCalls });

    await page.goto('./');
    await expect(page.locator('#salah-pwa-splash-overlay')).toHaveCount(0);

    // Search & pick Silchar
    await page.getByLabel(/Search for a city or town/i).fill('Silc');
    await page.getByRole('button', { name: /Silchar, Assam, India/i }).click();
    await expect(page.getByRole('heading', { name: /Today's Prayer Times/i })).toBeVisible();
    await expect(page.getByText(/University of Islamic Sciences, Karachi · Hanafi/i)).toBeVisible();
    await expect(page.getByTestId('prayer-row-fajr')).toContainText('4:35 AM');

    const silcharCalls = aladhanCalls.filter((c) => c.url.includes('24.82733'));
    expect(silcharCalls.length).toBeGreaterThan(0);
    expect(silcharCalls.every((c) => c.method === '1')).toBe(true);

    // Switch to Kuala Lumpur -> must still resolve to JAKIM (method=17)
    await page.getByRole('button', { name: /Change location, current:/i }).click();
    const dialog = page.getByRole('dialog', { name: /Choose Location/i });
    await dialog.getByLabel(/Search for a city or town/i).fill('Kuala');
    await dialog.getByRole('button', { name: /Kuala Lumpur, Malaysia/i }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByText(/Jabatan Kemajuan Islam Malaysia \(JAKIM\)/i)).toBeVisible();

    const klCalls = aladhanCalls.filter((c) => c.url.includes('3.1412'));
    expect(klCalls.length).toBeGreaterThan(0);
    expect(klCalls.every((c) => c.method === '17')).toBe(true);

    expect(errors).toEqual([]);
  });

  test('Tier 2 -> Tier 3 failover serves secondary API on fresh session during full AlAdhan outage', async ({ page }) => {
    const errors = attachErrorCollectors(page);
    const secondaryCalls: string[] = [];
    await page.clock.install({ time: new Date('2026-12-17T10:00:00+05:30') });
    await setupControlledNetworkMocks(page, {
      failAladhan: true,
      trackSecondaryRequests: secondaryCalls,
    });

    await page.goto('./');
    await expect(page.locator('#salah-pwa-splash-overlay')).toHaveCount(0);
    await page.getByLabel(/Search for a city or town/i).fill('Silc');
    await page.getByRole('button', { name: /Silchar, Assam, India/i }).click();

    await expect(page.getByRole('heading', { name: /Today's Prayer Times/i })).toBeVisible();
    await expect(page.getByTestId('prayer-row-fajr')).toContainText('4:35 AM');
    await expect(page.getByTestId('prayer-row-asr')).toContainText('2:57 PM');
    await expect(page.getByText(/University of Islamic Sciences, Karachi · Hanafi/i)).toBeVisible();
    expect(secondaryCalls.some((u) => u.includes('method=Karachi') && u.includes('madhab=Hanafi'))).toBe(true);

    // Night & Tahajjud and Calendar work cleanly via Tier 3
    await page.getByRole('button', { name: /Night & Tahajjud/i }).click();
    await expect(page.getByText(/Final Third \(Most Beneficial\)/i)).toBeVisible();

    await page.getByRole('navigation', { name: /Primary navigation/i }).getByRole('button', { name: 'Calendar' }).click();
    await expect(page.getByRole('heading', { name: /Monthly Calendar/i })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Export CSV' })).toBeVisible();

    expect(errors).toEqual([]);
  });

  test('Tier 3 -> Tier 4 failover calculates Today, Night & Tahajjud, and Calendar locally when all APIs fail', async ({ page }) => {
    const errors = attachErrorCollectors(page);
    await page.clock.install({ time: new Date('2026-12-17T10:00:00+05:30') });
    await setupControlledNetworkMocks(page, {
      failAladhan: true,
      failSecondary: true,
    });

    await page.goto('./');
    await expect(page.locator('#salah-pwa-splash-overlay')).toHaveCount(0);
    await page.getByLabel(/Search for a city or town/i).fill('Silc');
    await page.getByRole('button', { name: /Silchar, Assam, India/i }).click();

    // Immediate on-device calculation renders Today, countdown, Night & Tahajjud, and subtle status with zero error screen
    await expect(page.getByRole('heading', { name: /Today's Prayer Times/i })).toBeVisible();
    await expect(page.getByText('Offline calculation')).toBeVisible();
    await expect(page.getByTestId('prayer-row-fajr')).toContainText('4:35 AM');
    await expect(page.getByTestId('prayer-row-asr')).toContainText('2:57 PM');
    await expect(page.getByText(/University of Islamic Sciences, Karachi · Hanafi/i)).toBeVisible();
    await expect(page.getByTestId('countdown-digits')).toBeVisible();

    await page.getByRole('button', { name: /Night & Tahajjud/i }).click();
    await expect(page.getByText(/Final Third \(Most Beneficial\)/i)).toBeVisible();

    // Calendar works cleanly offline via Tier 4
    await page.getByRole('navigation', { name: /Primary navigation/i }).getByRole('button', { name: 'Calendar' }).click();
    await expect(page.getByRole('heading', { name: /Monthly Calendar/i })).toBeVisible();
    await expect(page.getByText('Offline calculation')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Export CSV' })).toBeVisible();

    expect(errors).toEqual([]);
  });

  test('Choose Location search dropdown and Saved locations wrap long place names cleanly on mobile without overlap or clipping', async ({ page }) => {
    const errors = attachErrorCollectors(page);
    await page.clock.install({ time: new Date('2026-12-17T10:00:00+05:30') });
    await setupControlledNetworkMocks(page);

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('./');
    await expect(page.locator('#salah-pwa-splash-overlay')).toHaveCount(0);
    await page.getByRole('button', { name: /Use default:/i }).click();
    await expect(page.getByRole('heading', { name: /Today's Prayer Times/i })).toBeVisible();

    await page.getByRole('button', { name: /Change location, current:/i }).click();
    const dialog = page.getByRole('dialog', { name: /Choose Location/i });
    await expect(dialog).toBeVisible();

    const searchInput = dialog.getByLabel(/Search for a city or town/i);
    await searchInput.fill('singapo');
    await expect(
      dialog.getByText(/Singapo, Sud-Ubangi, Democratic Republic of Congo/i),
    ).toBeVisible();

    const dropdownCheck = await page.evaluate(() => {
      const dropdown = document.querySelector('.location-dropdown');
      const items = Array.from(document.querySelectorAll('.location-dropdown-item'));
      if (!dropdown || items.length < 5) {
        return { ok: false, reason: 'missing dropdown or items', count: items.length };
      }
      const scrollable = dropdown.scrollHeight > dropdown.clientHeight;
      const issues: string[] = [];
      let prevBottom = -Infinity;

      for (const [idx, item] of items.entries()) {
        const itemRect = item.getBoundingClientRect();
        const label = item.querySelector('.location-dropdown-label');
        const badge = item.querySelector('.location-dropdown-select-badge');
        if (!label || !badge) {
          issues.push(`item ${idx}: missing label or badge`);
          continue;
        }
        const labelRect = label.getBoundingClientRect();
        const badgeRect = badge.getBoundingClientRect();

        if (labelRect.top < itemRect.top + 6 || labelRect.bottom > itemRect.bottom - 6) {
          issues.push(
            `item ${idx}: vertical spacing too tight/overflowing (label ${labelRect.top}..${labelRect.bottom} vs item ${itemRect.top}..${itemRect.bottom})`,
          );
        }
        if (labelRect.right > badgeRect.left + 1) {
          issues.push(`item ${idx}: label overlaps Select badge`);
        }
        if (badgeRect.right > itemRect.right - 6) {
          issues.push(`item ${idx}: badge overflows right border`);
        }
        if (itemRect.top < prevBottom - 0.5) {
          issues.push(`item ${idx}: overlaps previous item (${itemRect.top} < ${prevBottom})`);
        }
        prevBottom = itemRect.bottom;
      }

      return {
        ok: scrollable && issues.length === 0,
        scrollable,
        issues,
        firstItemHeight: Math.round(items[0]!.getBoundingClientRect().height),
      };
    });

    expect(dropdownCheck.scrollable).toBe(true);
    expect(dropdownCheck.issues).toEqual([]);
    expect(dropdownCheck.firstItemHeight).toBeGreaterThan(60);

    // Select the long DRC location and verify Saved locations layout at 390px and 320px
    await dialog
      .getByRole('button', { name: /Singapo, Sud-Ubangi, Democratic Republic of Congo/i })
      .click();
    await expect(dialog).toBeHidden();

    await page.getByRole('button', { name: /Change location, current:/i }).click();
    const savedDialog = page.getByRole('dialog', { name: /Choose Location/i });
    await expect(
      savedDialog.getByText(/Singapo, Sud-Ubangi, Democratic Republic of Congo/i),
    ).toBeVisible();

    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 844 });
      const savedCheck = await page.evaluate(() => {
        const rows = Array.from(document.querySelectorAll('.saved-location-row'));
        const issues: string[] = [];
        let prevBottom = -Infinity;

        for (const [idx, row] of rows.entries()) {
          const rowRect = row.getBoundingClientRect();
          const pin = row.querySelector('.saved-location-pin');
          const name = row.querySelector('.saved-location-name');
          const actions = row.querySelector('.saved-location-actions');
          if (!pin || !name || !actions) {
            issues.push(`row ${idx}: missing elements`);
            continue;
          }
          const pinRect = pin.getBoundingClientRect();
          const nameRect = name.getBoundingClientRect();
          const actionsRect = actions.getBoundingClientRect();

          if (pinRect.right > nameRect.left + 1) {
            issues.push(`row ${idx}: pin overlaps name`);
          }
          if (nameRect.top < rowRect.top + 6 || nameRect.bottom > rowRect.bottom - 6) {
            issues.push(`row ${idx}: name clips or crowds row borders`);
          }
          if (nameRect.right > actionsRect.left + 1) {
            issues.push(`row ${idx}: name overlaps action buttons`);
          }
          if (rowRect.top < prevBottom - 0.5) {
            issues.push(`row ${idx}: overlaps previous saved row`);
          }
          prevBottom = rowRect.bottom;
        }

        const overflow = document.documentElement.scrollWidth > window.innerWidth;
        return { issues, overflow };
      });
      expect(savedCheck.overflow, `Horizontal overflow at ${width}px`).toBe(false);
      expect(savedCheck.issues, `Saved locations layout issues at ${width}px`).toEqual([]);
    }

    expect(errors).toEqual([]);
  });
});
