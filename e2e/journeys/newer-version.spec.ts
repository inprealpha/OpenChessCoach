// Feature map: Main menu. The line about a newer version, and Settings' "Something wrong?" (issue 428).
import { updateLine } from '../../packages/backend/src/newest.ts';
import { recordedFetch } from '../../packages/backend/src/verify/recorded-sites.ts';
import { expect, test } from '../fixtures/app.ts';

const LATEST = 'https://github.test/releases/latest';
let latest: string | undefined;
/** GitHub's redirect to the latest release, or no internet. */
const github: typeof fetch = async (input, init) => {
  if (String(input) !== LATEST) return recordedFetch()(input, init);
  if (!latest) throw new TypeError('fetch failed');
  return new Response(null, { status: 302, headers: { location: `https://github.test/releases/tag/v${latest}` } });
};
const DAY = 86_400_000;

test.beforeEach(() => void (latest = undefined));

test.describe('with GitHub to ask', () => {
  test.use({ appOptions: { latestRelease: LATEST, fetch: github } });

  test('the main menu says when a newer version is out, with the line that updates it, once the desktop has heard of it', async ({ paired, app }) => {
    const news = paired.getByRole('region', { name: /^Version .* is out$/ });
    await expect(paired.getByRole('heading', { name: 'Main menu' })).toBeVisible();
    // Its own version is the latest, on a desktop that asks again the next day.
    latest = app.app.context.version;
    await app.app.context.newest.look();
    await expect(news).toHaveCount(0);
    latest = '99.0.0-beta.1';
    app.clock.advance(DAY);
    await app.app.context.newest.look();
    // The page was open already.
    await expect(news.getByRole('heading')).toHaveText('Version 99.0.0-beta.1 is out');
    await expect(news).toContainText('Your games stay.');
    await expect(news.locator('code')).toHaveText(updateLine().line);
    await paired.context().grantPermissions(['clipboard-read', 'clipboard-write']);
    await news.getByRole('button', { name: 'Copy the line' }).click();
    await expect(news.getByRole('status')).toHaveText('Copied.');
    expect(await paired.evaluate(() => navigator.clipboard.readText())).toBe(updateLine().line);
    await paired.reload();
    await expect(news).toBeVisible();
  });

  test('a phone says where to update instead', async ({ app, browser }) => {
    latest = '99.0.0';
    await app.app.context.newest.look();
    const phone = await (await browser.newContext({ viewport: { width: 390, height: 664 }, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1' })).newPage();
    await phone.goto(`${app.url}/#pair=${app.code}`);
    const news = phone.getByRole('region', { name: 'Version 99.0.0 is out' });
    await expect(news).toContainText('Open the main menu on your desktop to update.');
    await expect(news.locator('code')).toHaveCount(0);
    await phone.goto(`${app.url}/#/settings`);
    await expect(phone.getByRole('region', { name: 'Something wrong?' }).locator('code')).toContainText('| Coach: claude | Safari 18.1 on iPhone or iPad');
  });
});

test('“Something wrong?” shows the whole line that goes into a report, and nothing private, also without the desktop', async ({ paired, app }) => {
  await paired.goto(`${app.url}/#/settings`);
  const wrong = paired.getByRole('region', { name: 'Something wrong?' });
  const line = wrong.locator('code');
  await expect(line).toHaveText(/^OpenChessCoach \d[\w.-]+ \| (Linux|macOS|Windows) [\d.]+ \w+ \| Node [\d.]+ \| Coach: claude \| Chrome \d+ on (Linux|Mac|Windows)$/);
  const text = (await line.textContent())!;
  const report = new URL((await wrong.getByRole('link', { name: 'Report it on GitHub' }).getAttribute('href'))!);
  expect([report.origin + report.pathname, Object.fromEntries(report.searchParams)]).toEqual(['https://github.com/inprealpha/OpenChessCoach/issues/new', { template: 'bug.yml', version: text }]);
  await paired.getByRole('radio', { name: /^Coach off/ }).check();
  await expect(line).toContainText('| Coach: off |');
  await app.stop({ keepData: true });
  await expect(line).toHaveText(/^OpenChessCoach \d.* \| Desktop not reached \| Chrome \d+ on /);
  await expect(wrong.getByRole('button', { name: 'Copy the line' })).toBeVisible();
});
