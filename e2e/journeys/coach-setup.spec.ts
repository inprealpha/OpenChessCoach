// Feature map: Coach setup. The first steps offer a Coach that is signed in on the desktop, and
// Settings finds one that was set up after the app started.
import type { CoachPort } from '../../packages/backend/src/coach/port.ts';
import { CoachRouter, PROVIDER_LABELS } from '../../packages/backend/src/coach/router.ts';
import type { CoachProvider } from '../../packages/shared/src/protocol.ts';
import { connection, expect, phoneLater, test } from '../fixtures/app.ts';

const port = (provider: CoachProvider) => ({
  name: provider, provider,
  status: async () => ({ state: 'ready', provider }),
  ask: async () => ({ text: `This is ${PROVIDER_LABELS[provider]}.`, arrows: [], highlights: [] }),
}) as CoachPort;

const signedIn: CoachProvider[] = [];
const ports = () => Object.fromEntries(signedIn.map((p) => [p, port(p)]));
const desktop = (initial: 'off' | 'claude') => new CoachRouter({
  initial, providers: ports(),
  find: async () => ({ providers: ports(), unavailableReasons: signedIn.includes('codex') ? {} : { codex: 'Codex is not signed in on your desktop.' } }),
});

test.describe('a fresh install', () => {
  test.describe('with a Coach signed in on the desktop', () => {
    signedIn.push('claude');
    test.use({ seed: 'empty', appOptions: { coachPort: desktop('off') } });

    test('the first steps offer it, and nothing goes to it before the Player says so', { tag: '@browsers' }, async ({ page, app }) => {
      await page.setViewportSize({ width: 390, height: 664 });
      await page.goto(`${app.url}/#pair=${app.code}`);
      await page.getByRole('button', { name: 'Choose my level instead' }).click();
      await page.getByRole('button', { name: 'Skip to the main menu' }).click();
      const step = page.getByRole('region', { name: 'Talk to a Coach' });
      await expect(step.getByRole('heading')).toBeFocused();
      const use = step.getByRole('button', { name: 'Use Claude' });
      await expect(use).toBeInViewport({ ratio: 1 });
      const chosen = async () => (await app.rows<{ key: string; value: string }>('settings')).find((r) => r.key === 'coachProvider')?.value;
      expect(await chosen()).toBeUndefined();
      await use.click();
      await phoneLater(page);
      await expect(page.getByRole('link', { name: /^Play a game/ })).toBeVisible();
      expect(await chosen()).toBe('"claude"');
    });
  });
});

test.describe('Settings before Claude is there', () => {
  let installed = false;
  test.use({ appOptions: { coachPort: new CoachRouter({ initial: 'off', providers: {}, find: async () => ({ providers: installed ? { claude: port('claude') } : {}, unavailableReasons: {} }) }) } });

  test('says how to get it, until it is there', async ({ paired, app }) => {
    await paired.goto(`${app.url}/#/settings`);
    await expect(paired.getByRole('radio', { name: /^Claude Needs a paid Claude plan or an API key/ })).toBeDisabled();
    const how = paired.getByRole('link', { name: 'How to install Claude Code' });
    await expect(how).toHaveAttribute('href', 'https://code.claude.com/docs/en/setup');
    installed = true;
    await paired.getByRole('button', { name: 'Check again' }).click();
    await expect(paired.getByRole('radio', { name: /^Claude/ })).toBeEnabled();
    await expect(how).toHaveCount(0);
  });
});

test.describe('Settings', () => {
  test.use({ appOptions: { coachPort: desktop('claude') } });

  test('finds a Coach signed in to after the app started', async ({ paired, app }) => {
    signedIn.push('codex');
    await paired.goto(`${app.url}/#/settings`);
    await expect(paired.getByRole('radio', { name: /Codex/ })).toBeDisabled();
    await paired.getByRole('button', { name: 'Check again' }).click();
    await expect(paired.getByText('Found one more. Choose it above.')).toBeVisible();
    await paired.getByRole('radio', { name: /Codex/ }).check();
    await expect(paired.getByRole('radio', { name: /Codex/ })).toBeChecked();
    signedIn.pop();
  });

  test('stops an app that has no terminal, and says how to open it again', async ({ page, app }) => {
    let stopped = false;
    app.app.context.stop = () => {
      stopped = true;
      void app.stop();
    };
    await page.goto(`${app.url}/#pair=${app.code}`);
    await expect(connection(page)).toHaveText(/Desktop connected/);
    await page.goto(`${app.url}/#/settings`);
    await page.getByRole('button', { name: 'Stop OpenChessCoach' }).click();
    await expect(page.getByText('OpenChessCoach has stopped. Open it again from its icon')).toBeVisible();
    expect(stopped).toBe(true);
  });
});

test.describe('at a usage limit', () => {
  // The limit ends at 12:15 UTC. This device is 13 hours ahead, and there it is still the evening before.
  test.use({ timezoneId: 'Pacific/Auckland', locale: 'en-GB' });

  test('the device says when to ask again, in its own time', async ({ paired: page, app }) => {
    await page.clock.setFixedTime('2026-01-01T10:50:00Z');
    await page.goto(`${app.url}/#/board`);
    await app.script({ kind: 'limit' });
    const box = page.getByRole('textbox', { name: 'Your Why Question' });
    await box.fill('who is better?');
    await box.press('Enter');
    const said = 'Your Claude usage limit has been reached. Try again tomorrow at 1:15.';
    await expect(page.getByLabel('Coach conversation')).toContainText(said);
    await expect(page.getByRole('tabpanel', { name: 'Coach' }).locator('.reason')).toHaveText(said);
    await page.goto(`${app.url}/#/settings`);
    await expect(page.getByRole('group', { name: 'Choose a Coach' })).toContainText(said);
  });
});
