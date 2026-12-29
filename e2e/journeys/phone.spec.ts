// Feature map: Play on your phone. Most people play chess on their phone, so a desktop browser asks
// the Player to pair one, once: first run's last step on a fresh install. The main menu never asks,
// and a phone or tablet never asks. (A phone that connects is a paired phone, so the phone's own
// checks show what it sees, not that it would hold back on its own.)
import { type Browser, type BrowserContextOptions, devices, type Page } from '@playwright/test';
import { answerFirstRun, connection, expect, setUp, test, type AppFixture } from '../fixtures/app.ts';

const menu = (page: Page) => page.getByRole('navigation', { name: 'Main menu' });

/** A pairing code as the app shows it: in groups of four. */
const grouped = (code: string): string => code.replace(/(.{4})(?!$)/g, '$1 ');

const device = (name: string): BrowserContextOptions => {
  const { viewport, userAgent, deviceScaleFactor, isMobile, hasTouch } = devices[name]!;
  return { viewport, userAgent, deviceScaleFactor, isMobile, hasTouch };
};

/** A phone or tablet (an iPhone unless told otherwise) that scanned the QR code: it opens the pairing link. */
async function phoneScans(browser: Browser, app: AppFixture, options = device('iPhone 13')): Promise<Page> {
  const context = await browser.newContext(options);
  // Playwright's Safari and Firefox emulate a touch screen but still say it has no touch points.
  await context.addInitScript(() => Object.defineProperty(Navigator.prototype, 'maxTouchPoints', { get: () => 5 }));
  const phone = await context.newPage();
  await phone.goto(`${app.url}/#pair=${app.code}`);
  await expect(connection(phone)).toHaveText(/Desktop connected/);
  return phone;
}

test.describe('a fresh install', () => {
  test.use({ seed: 'empty' });

  test('a desktop asks for the phone once it knows the Player, says when it pairs, and the phone opens the app', async ({ page, app, browser }) => {
    await page.goto(`${app.url}/#pair=${app.code}`);
    await expect(page.getByRole('heading', { name: 'Welcome to OpenChessCoach' })).toBeVisible();
    await expect(page.getByText('Step 1 of 2')).toBeVisible();
    const step = page.getByRole('region', { name: 'Play on your phone' });
    await expect(step).toHaveCount(0);
    await page.getByRole('button', { name: 'Choose my level instead' }).click();
    await page.getByRole('radio', { name: /Club/ }).check();
    await page.getByRole('button', { name: 'Skip to the main menu' }).click();

    await expect(page.getByText('Step 2 of 2')).toBeVisible();
    await expect(step.getByRole('heading', { name: 'Play on your phone' })).toBeFocused();
    await expect(step.getByRole('figure', { name: 'Pairing QR code' })).toBeVisible();
    await expect(step.getByRole('listitem')).toHaveText([/same Wi-Fi/, /camera/, /Tap the link/]);
    // A phone whose camera opens no link types the code instead.
    await step.getByText('No link appears?').click();
    await expect(step.getByTestId('phone-pairing-code')).toHaveText(grouped(app.code));

    // The Player has answered already: the phone opens the main menu.
    const phone = await phoneScans(browser, app);
    await expect(menu(phone)).toBeVisible();

    // The desktop sees it pair, without a reload, and the focus, on the disclosure that went with
    // the QR code, moves to the button that replaced it.
    await expect(step.getByRole('status')).toContainText('Your phone is paired.');
    await expect(step.getByRole('figure', { name: 'Pairing QR code' })).toHaveCount(0);
    await expect(step.getByRole('button', { name: 'Continue here' })).toBeFocused();
    // What the phone needs, and the one thing that helps: the desktop starts the app by itself, if they want.
    await expect(step.getByRole('status')).toContainText('only while this desktop is awake');
    const atLogin = step.getByRole('checkbox', { name: 'Start OpenChessCoach when you log in to this desktop' });
    await expect(atLogin).not.toBeChecked();
    await atLogin.click();
    await expect.poll(() => app.app.context.atLogin?.on()).toBe(true);
    await expect(atLogin).toBeChecked();
    const names = (await app.rows<{ name: string; revoked_at: string | null }>('devices')).map((d) => d.name);
    expect(names).toContain('iPhone or iPad browser');
    await step.getByRole('button', { name: 'Continue here' }).click();
    await expect(menu(page)).toBeVisible();
    // Settings keeps the choice, on the desktop only.
    await page.goto(`${app.url}/#/settings`);
    const kept = page.getByRole('region', { name: 'Pairing' }).getByRole('checkbox', { name: /when you log in/ });
    await expect(kept).toBeChecked();
    await kept.click();
    await expect.poll(() => app.app.context.atLogin?.on()).toBe(false);
    await expect(kept).not.toBeChecked();
    await phone.goto(`${app.url}/#/settings`);
    await expect(phone.getByRole('region', { name: 'Pairing' })).toBeVisible();
    await expect(phone.getByRole('checkbox', { name: /when you log in/ })).toHaveCount(0);
    const [profile] = await app.rows<{ onboarded: number; level: string }>('profile');
    expect(profile).toMatchObject({ onboarded: 1, level: 'club' });
    await phone.context().close();
  });

  test('a connection that drops for a moment, as when the laptop sleeps, leaves the QR code up', async ({ page, app }) => {
    let away = false;
    let drop = () => {};
    await page.routeWebSocket(/./, (ws) => {
      if (away) return void ws.close();
      ws.connectToServer();
      drop = () => void ws.close();
    });
    await page.goto(`${app.url}/#pair=${app.code}`);
    await answerFirstRun(page);
    const qr = page.getByRole('region', { name: 'Play on your phone' }).getByRole('figure', { name: 'Pairing QR code' });
    await expect(qr).toBeVisible();
    away = true;
    drop();
    await expect(connection(page)).toHaveText(/Desktop offline/);
    away = false;
    await expect(connection(page)).toHaveText(/Desktop connected/);
    await page.waitForTimeout(500);
    await expect(qr).toBeVisible();
  });

  test('a Player who set up on their phone isn’t asked again on the desktop', async ({ page, app, browser }) => {
    await page.goto(`${app.url}/#pair=${app.code}`);
    await expect(page.getByRole('button', { name: 'Find my games' })).toBeVisible();
    // The code can be scanned from Settings or the terminal meanwhile. A phone never asks for a phone.
    const phone = await phoneScans(browser, app);
    await expect(phone.getByRole('group', { name: 'Where do you play?' })).toBeVisible();
    await expect(phone.getByText('Step 1 of 2')).toHaveCount(0);
    await phone.getByRole('button', { name: 'Choose my level instead' }).click();
    await phone.getByRole('radio', { name: /Club/ }).check();
    await phone.getByRole('button', { name: 'Skip to the main menu' }).click();
    await expect(menu(phone)).toBeVisible();

    // The phone's answers stay.
    await page.getByRole('button', { name: 'Choose my level instead' }).click();
    await page.getByRole('button', { name: 'Skip to the main menu' }).click();
    await expect(menu(page)).toBeVisible();
    const [profile] = await app.rows<{ level: string }>('profile');
    expect(profile?.level).toBe('club');
    await phone.context().close();
  });

  test('"I\'ll do it later" goes on to the main menu, which doesn\'t ask', async ({ page, app }) => {
    await page.goto(`${app.url}/#pair=${app.code}`);
    await setUp(page);
    await expect(menu(page)).toBeVisible();
    app.clock.advance(30 * 24 * 60 * 60 * 1000);
    await page.reload();
    await expect(menu(page)).toBeVisible();
    await expect(page.getByText('Desktop connected')).toBeVisible();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.getByText(/on your phone/i)).toHaveCount(0);
  });
});

test.describe('an Android tablet that asks for desktop sites, as Chrome on a large one does', () => {
  test.use({ seed: 'empty' });

  test('counts as a phone, though it calls itself Linux', async ({ page, app, browser, browserName }) => {
    test.skip(browserName === 'firefox', 'Playwright’s Firefox stops reporting a touch pointer once the app has loaded');
    await page.goto(`${app.url}/#pair=${app.code}`);
    await answerFirstRun(page);
    const step = page.getByRole('region', { name: 'Play on your phone' });
    await expect(step.getByRole('figure', { name: 'Pairing QR code' })).toBeVisible();
    const linuxChrome = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/129.0.0.0 Safari/537.36';
    const tablet = await phoneScans(browser, app, { ...device('Galaxy Tab S4'), userAgent: linuxChrome });
    await expect(menu(tablet)).toBeVisible();
    await expect(step.getByRole('status')).toContainText('Your phone is paired.');
    const names = (await app.rows<{ name: string }>('devices')).map((d) => d.name);
    expect(names).toContain('Android browser');
    await tablet.context().close();
  });
});

test.describe('a phone the desktop\'s firewall keeps out (#31)', () => {
  test.use({ seed: 'empty' });

  test('after two minutes with no phone, "Connect another way" swaps in the tunnel\'s QR code, and the phone pairs through it', async ({ page, app, browser }) => {
    await page.clock.install();
    const connection = page.waitForEvent('websocket');
    await page.goto(`${app.url}/#pair=${app.code}`);
    await answerFirstRun(page);
    const step = page.getByRole('region', { name: 'Play on your phone' });
    const qr = step.getByRole('figure', { name: 'Pairing QR code' });
    await expect(qr).toHaveAttribute('data-way', 'wifi');
    // Not before the Player has had time to try.
    // After a jump the app checks that the desktop is still there: it has 5 seconds by the page's
    // clock to answer, so the next jump waits for that.
    const answer = (await connection).waitForEvent('framereceived');
    await page.clock.fastForward('01:50');
    await answer;
    await expect(step.getByText('Phone can’t open it?')).toHaveCount(0);
    await page.clock.fastForward('00:10');
    await expect(step.getByText('Phone can’t open it?')).toBeVisible();
    await expect(step.getByTestId('another-way')).toContainText('scan again after a restart');

    await step.getByRole('button', { name: 'Connect another way' }).click();
    await expect(qr).toHaveAttribute('data-way', 'tunnel');
    await expect(step.getByTestId('another-way')).toContainText('Scan this new code.');
    await expect(step.getByTestId('another-way')).toBeFocused();
    // The Wi-Fi step goes; a phone whose camera opens no link types the code at the tunnel's address.
    await expect(step.getByRole('listitem')).toHaveText([/camera/, /Tap the link/]);
    await step.getByText('No link appears?').click();
    await expect(step.getByText('https://verify-mode.trycloudflare.com', { exact: true })).toBeVisible();
    await expect(step.getByTestId('phone-pairing-code')).toHaveText(grouped(app.code));
    // Saved like Settings' Away from home checkbox, so it comes back after a restart.
    const settings = await app.rows<{ key: string; value: string }>('settings');
    expect(settings.find((r) => r.key === 'tunnelEnabled')?.value).toBe('true');

    // Pairing still applies: the phone opens the tunnel's pairing link (here the same instance).
    const phone = await phoneScans(browser, app);
    await expect(step.getByRole('status')).toContainText('Your phone is paired.');
    await expect(step.getByRole('status')).toContainText('scan the new code in Settings, under Away from home');
    await phone.context().close();
  });

  test.describe('when the tunnel fails to start', () => {
    let starts = 0;
    test.beforeEach(() => {
      starts = 0;
    });
    test.use({
      appOptions: {
        tunnelStarter: async () => {
          if (++starts === 1) throw new Error('The tunnel did not start within 45 seconds.');
          return { url: 'https://second-try.trycloudflare.com', stop: async () => {}, onExit: () => {} };
        },
      },
    });

    test('it says so, and "Try again" starts it again', async ({ page, app }) => {
      await page.clock.install();
      await page.goto(`${app.url}/#pair=${app.code}`);
      await answerFirstRun(page);
      const step = page.getByRole('region', { name: 'Play on your phone' });
      await expect(step.getByRole('figure', { name: 'Pairing QR code' })).toBeVisible();
      await page.clock.fastForward('02:00');
      await step.getByRole('button', { name: 'Connect another way' }).click();
      await expect(step.getByTestId('another-way')).toContainText('Connecting another way didn’t work. Check this desktop is online, then try again.');
      await expect(step.getByRole('figure', { name: 'Pairing QR code' })).toHaveAttribute('data-way', 'wifi');
      await step.getByRole('button', { name: 'Try again' }).click();
      await expect(step.getByRole('figure', { name: 'Pairing QR code' })).toHaveAttribute('data-way', 'tunnel');
      await step.getByText('No link appears?').click();
      await expect(step.getByText('https://second-try.trycloudflare.com', { exact: true })).toBeVisible();
    });
  });

  test('a Windows desktop warns about its question on Node.js beside the QR code', async ({ page, app }) => {
    process.env.CHESS_COACH_DESKTOP_SYSTEM = 'windows';
    try {
      await page.goto(`${app.url}/#pair=${app.code}`);
      await answerFirstRun(page);
      const step = page.getByRole('region', { name: 'Play on your phone' });
      await expect(step.getByText('Windows may ask whether Node.js can use your networks. For phone access on trusted home Wi-Fi, select Private networks only and click Allow access.')).toBeVisible();
    } finally {
      delete process.env.CHESS_COACH_DESKTOP_SYSTEM;
    }
  });
});
