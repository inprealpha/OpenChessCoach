// Feature map: First run and Player Profile.
import { readFileSync } from 'node:fs';
import { CoachClient } from '../../packages/backend/src/client.ts';
import { recordedFetch } from '../../packages/backend/src/verify/recorded-sites.ts';
import { suggestNext, type CatalogueItem } from '../../packages/shared/src/content/course.ts';
import { MOVE_GRADES } from '../../packages/shared/src/grader.ts';
import { connection, expect, finishedReview, phoneLater, setUp, storedOnDevice, test } from '../fixtures/app.ts';

/** Each Move Grade's symbol, as the board draws it. */
const SYMBOL = { Best: '★', Good: '✓', Inaccuracy: '?!', Mistake: '?', Blunder: '??' };

const lessonIndex = JSON.parse(readFileSync(new URL('../../data/lessons/index.json', import.meta.url), 'utf8')) as CatalogueItem[];
/** The first Lesson the app suggests to a new Player at this level. */
const firstLesson = (level: 'beginner' | 'casual' | 'club') => suggestNext(lessonIndex, [], { level, rating: null })?.lesson.name;

test.describe('a fresh install', () => {
  test.use({ seed: 'empty' });

  test('the first question fits a short phone, and a beginner without an online account gets past it', { tag: '@browsers' }, async ({ page, app }) => {
    await page.setViewportSize({ width: 390, height: 664 });
    await page.goto(`${app.url}/#pair=${app.code}`);
    const find = page.getByRole('button', { name: 'Find my games' });
    const none = page.getByRole('button', { name: 'I don’t play online' });
    for (const size of [{ width: 390, height: 664 }, { width: 320, height: 568 }]) {
      await page.setViewportSize(size);
      await expect(page.getByRole('group', { name: 'Where do you play?' })).toBeInViewport({ ratio: 1 });
      await expect(find).toBeInViewport({ ratio: 1 });
      await expect(none).toBeInViewport({ ratio: 1 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(size.width);
    }

    await none.click();
    // The next question has the focus, rather than losing it with the button that led there.
    await expect(page.getByRole('radio', { name: /Beginner/ })).toBeChecked();
    await expect(page.getByRole('radio', { name: /Beginner/ })).toBeFocused();
    await expect(page.getByRole('button', { name: 'Start with the Lessons' })).toBeInViewport({ ratio: 1 });
    await page.setViewportSize({ width: 390, height: 664 });
    await expect(page.getByRole('button', { name: 'Start with the Lessons' })).toBeInViewport({ ratio: 1 });
    // And back, for a Player who does.
    await page.getByRole('button', { name: 'I play on Lichess or chess.com' }).click();
    await expect(page.getByRole('radio', { name: 'Lichess' })).toBeFocused();
    await none.click();
    await page.getByRole('button', { name: 'Start with the Lessons' }).click();
    await phoneLater(page);
    await expect(page.getByRole('heading', { name: 'Lessons', exact: true })).toBeInViewport();
    const [profile] = await app.rows('profile');
    expect(profile).toMatchObject({ onboarded: 1, level: 'beginner', rating: null });
  });

  test('without an online account, first run asks the level and saves Goals', async ({ page, app }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(`${app.url}/#pair=${app.code}`);
    await expect(connection(page)).toHaveText(/Desktop connected/);
    await expect(page.getByRole('heading', { name: 'Welcome to your chess Coach' })).toBeVisible();
    await page.getByRole('button', { name: 'I don’t play online' }).click();
    // Where to begin names the first Lesson for the level chosen, from the Lessons the app has.
    await expect(page.getByText(`At your level, the first Lesson is ${firstLesson('beginner')}.`)).toBeVisible();
    await page.getByRole('radio', { name: /Club/ }).check();
    await expect(page.getByText(`At your level, the first Lesson is ${firstLesson('club')}.`)).toBeVisible();
    const start = page.getByRole('button', { name: 'Start with the Lessons' });
    await expect(start).toBeInViewport({ ratio: 1 });
    await page.setViewportSize({ width: 390, height: 480 });
    await page.getByLabel('Goal 1').fill('Learn the Caro-Kann');
    // Reaching optional fields still scrolls the form on a short phone.
    await page.getByLabel('Goal 1').scrollIntoViewIfNeeded();
    expect(await page.evaluate(() => scrollY)).toBeGreaterThan(0);
    await start.click();
    await phoneLater(page);
    // The suggested start opens the Lessons themselves, not the Learn screen above them, at their top.
    await expect(page.getByRole('heading', { name: 'Lessons', exact: true })).toBeInViewport();
    expect(await page.evaluate(() => scrollY)).toBe(0);

    const [profile] = await app.rows<{ onboarded: number; level: string; rating: number | null; goals: string }>('profile');
    expect(profile).toMatchObject({ onboarded: 1, level: 'club', rating: null });
    expect(JSON.parse(profile?.goals ?? '[]')).toEqual(['Learn the Caro-Kann']);

    await page.goto(`${app.url}/#/profile`);
    await expect(page.getByTestId('profile-level')).toHaveText('Club');
    await expect(page.getByRole('list', { name: 'Goals' })).toContainText('Learn the Caro-Kann');
  });

  test('a username gives the rating, and the rating gives the level', async ({ page, app }) => {
    await page.goto(`${app.url}/#pair=${app.code}`);
    await page.getByRole('radio', { name: 'Lichess' }).check();
    await page.getByLabel('Your username there').fill('CoachVerify');
    await page.getByLabel('Your username there').press('Enter');
    // Said on the way, while a desktop asks for the phone.
    await expect(page.getByRole('status').filter({ hasText: 'Rated 1612 on Lichess.' })).toContainText('The app starts you at Casual.');
    await phoneLater(page);
    await expect(page.getByRole('navigation', { name: 'Main menu' })).toBeVisible();
    const [profile] = await app.rows('profile');
    expect(profile).toMatchObject({ onboarded: 1, level: 'casual', rating: 1612, rating_site: 'lichess', rating_username: 'CoachVerify' });
  });

  test('a narrow phone offers all three suggested Goals and keeps the entered ones', async ({ page, app }) => {
    await page.setViewportSize({ width: 320, height: 659 });
    await page.goto(`${app.url}/#pair=${app.code}`);
    await page.getByRole('button', { name: 'I don’t play online' }).click();
    await page.getByLabel('Goal 1').fill('Improve my endgames');
    const more = page.getByRole('button', { name: '+ More ideas' });
    await expect(more).toHaveAttribute('aria-expanded', 'false');
    await more.press('Enter');
    for (const idea of ['Stop blundering pieces', 'Learn the Italian Game', 'Learn the Caro-Kann Defence']) {
      await expect(page.getByRole('button', { name: `+ ${idea}` })).toBeVisible();
    }
    await page.getByRole('button', { name: '+ Learn the Caro-Kann Defence' }).click();
    await expect(page.getByLabel('Goal 2', { exact: true })).toHaveValue('Learn the Caro-Kann Defence');
    await page.getByRole('button', { name: 'Add a Goal' }).click();
    await expect(page.getByLabel('Goal 3', { exact: true })).toBeFocused();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
    await page.getByRole('button', { name: 'Remove Goal 3' }).click();
    await expect(page.getByLabel('Goal 1', { exact: true })).toHaveValue('Improve my endgames');
    await expect(page.getByLabel('Goal 2', { exact: true })).toHaveValue('Learn the Caro-Kann Defence');
  });

  for (const viewport of [
    { width: 1280, height: 800 },
    { width: 390, height: 844 },
  ]) {
    test(`an unknown username is shown under the Username box, which takes the focus, and onboards nothing (${viewport.width}px)`, async ({ page, app }) => {
      await page.setViewportSize(viewport);
      await page.goto(`${app.url}/#pair=${app.code}`);
      const username = page.getByLabel('Your username there');
      const find = page.getByRole('button', { name: 'Find my games' });
      // What is missing is said, one thing at a time.
      await find.click();
      await expect(page.getByRole('alert')).toHaveText('Choose Lichess or chess.com first.');
      await page.getByRole('radio', { name: 'Lichess' }).check();
      await expect(page.getByRole('alert')).toHaveCount(0);
      await find.click();
      await expect(page.getByRole('alert')).toHaveText('Type your username there.');

      await username.fill('NoSuchPlayer');
      await find.click();
      await expect(page.getByRole('alert')).toHaveCount(1);
      await expect(page.getByRole('alert')).toContainText('Lichess has no player called "NoSuchPlayer"');
      await expect(page.getByRole('alert')).toBeInViewport();
      await expect(username).toBeFocused();
      await expect(username).toHaveAttribute('aria-invalid', 'true');
      const [profile] = await app.rows<{ onboarded: number }>('profile');
      expect(profile?.onboarded).toBe(0);

      // Without the account, the Player gets in.
      await setUp(page);
      await expect(page.getByRole('navigation', { name: 'Main menu' })).toBeVisible();
    });
  }

  test('a new Player Profile keeps its empty parts short', async ({ page, app }) => {
    await page.goto(`${app.url}/#pair=${app.code}`);
    await setUp(page);
    // Skip saves the Player Profile, then opens the menu: wait for it, or that late step would
    // take the page back to the menu from the Profile.
    await expect(page.getByRole('navigation', { name: 'Main menu' })).toBeVisible();
    await page.goto(`${app.url}/#/profile`);
    const lessons = page.getByRole('region', { name: 'Lesson progress' });
    await expect(lessons).toContainText('No Lessons started yet.');
    await expect(lessons.getByRole('link', { name: 'Browse the Lessons' })).toHaveAttribute('href', '#/lessons');
    await expect(lessons).not.toContainText('not started');
    await expect(lessons).toContainText('No Puzzles tried yet.');
  });
});

test('the Player Profile edits the level and Goals', async ({ paired, app }) => {
  await paired.goto(`${app.url}/#/profile`);
  await expect(paired.getByTestId('profile-level')).toHaveText('Casual');
  await paired.getByRole('button', { name: 'Edit level, account and Goals' }).click();
  await paired.getByLabel('Level', { exact: true }).selectOption('beginner');
  await paired.getByLabel('Goal 1').fill('Stop hanging pieces');
  await paired.getByRole('button', { name: 'Save' }).click();
  await expect(paired.getByTestId('profile-level')).toHaveText('Beginner');
  const [profile] = await app.rows<{ level: string; goals: string }>('profile');
  expect(profile?.level).toBe('beginner');
  expect(JSON.parse(profile?.goals ?? '[]')[0]).toBe('Stop hanging pieces');
});

test('the Player Profile can pitch each Review at the game’s rating, and the Review follows it (#33)', async ({ paired, app }) => {
  await paired.goto(`${app.url}/#/profile`);
  await paired.getByRole('button', { name: 'Edit level, account and Goals' }).click();
  const box = paired.getByRole('checkbox', { name: 'Pitch each Review at the game’s rating' });
  await expect(box).not.toBeChecked();
  await paired.getByLabel('Level', { exact: true }).selectOption('club');
  await box.check();
  await paired.getByRole('button', { name: 'Save' }).click();
  await expect(paired.getByTestId('profile-level')).toHaveText('Club');
  await expect(paired.getByText('(Reviews follow the game’s rating when it has one)')).toBeVisible();
  const [profile] = await app.rows<{ level: string; level_from_games: number }>('profile');
  expect(profile).toMatchObject({ level: 'club', level_from_games: 1 });
  // The seed's game: the Player had White, rated 1456 in it, so the Review speaks to a casual Player.
  await paired.goto(`${app.url}/#/review/1`);
  await paired.getByRole('button', { name: 'Start the Review' }).click();
  await expect(paired.getByRole('region', { name: 'Move comparison' })).toBeVisible({ timeout: 90_000 });
  await expect.poll(async () => (await app.rows('coach_calls')).length).toBeGreaterThan(1);
  const calls = await app.rows<{ job: string; brief: string }>('coach_calls');
  for (const c of calls) expect(JSON.parse(c.brief)).toMatchObject({ level: 'casual', rating: 1456 });
});

test('the Player Profile links, changes and removes a Lichess or chess.com account', async ({ paired, app }) => {
  await paired.goto(`${app.url}/#/profile`);
  const card = paired.getByRole('region', { name: 'Level, account and Goals' });
  await expect(card).toContainText('Rating: not linked');
  await card.getByRole('button', { name: 'Link an account' }).click();
  const site = card.getByLabel('Site');
  const username = card.getByLabel('Username');
  await expect(site).toBeFocused();

  // An unknown username is refused beside its box, and nothing is saved.
  await site.selectOption('lichess');
  await username.fill('NoSuchPlayer');
  await card.getByRole('button', { name: 'Save' }).click();
  const error = card.getByRole('alert');
  await expect(error).toContainText('NoSuchPlayer');
  await expect(username).toHaveAttribute('aria-invalid', 'true');
  const box = await username.boundingBox();
  const err = await error.boundingBox();
  expect(err && box && err.y - (box.y + box.height)).toBeLessThan(40);
  expect((await app.rows<{ rating: number | null }>('profile'))[0]?.rating).toBeNull();

  await username.fill('CoachVerify');
  await expect(error).toHaveCount(0);
  await card.getByRole('button', { name: 'Save' }).click();
  await expect(card).toContainText('Rating: 1612 (Lichess, CoachVerify)');
  expect((await app.rows<{ rating: number; rating_site: string; rating_username: string }>('profile'))[0]).toMatchObject({
    rating: 1612,
    rating_site: 'lichess',
    rating_username: 'CoachVerify',
  });

  // The game list's import by username starts from the linked account.
  await paired.goto(`${app.url}/#/games`);
  const fetchForm = paired.getByRole('form', { name: 'Import by username' });
  await expect(fetchForm.getByLabel('Username')).toHaveValue('CoachVerify');

  // Changing it to another site reads that site's rating and replaces the link.
  await paired.goto(`${app.url}/#/profile`);
  await card.getByRole('button', { name: 'Edit level, account and Goals' }).click();
  await expect(site).toHaveValue('lichess');
  await site.selectOption('chesscom');
  await username.fill('coachverify');
  await card.getByRole('button', { name: 'Save' }).click();
  await expect(card).toContainText('Rating: 1488 (chess.com, coachverify)');
  expect((await app.rows<{ rating: number; rating_site: string; rating_username: string }>('profile'))[0]).toMatchObject({
    rating: 1488,
    rating_site: 'chesscom',
    rating_username: 'coachverify',
  });

  // Removing the account clears the rating and the link.
  await card.getByRole('button', { name: 'Edit level, account and Goals' }).click();
  await site.selectOption('');
  await expect(username).toBeDisabled();
  await card.getByRole('button', { name: 'Save' }).click();
  await expect(card).toContainText('Rating: not linked');
  expect((await app.rows<{ rating: number | null; rating_site: string | null }>('profile'))[0]).toMatchObject({ rating: null, rating_site: null });
});

test('on a phone, the Player Profile refuses a username in the wrong format under the Username box, which takes the focus', async ({ paired, app }) => {
  await paired.setViewportSize({ width: 390, height: 844 });
  await paired.goto(`${app.url}/#/profile`);
  const card = paired.getByRole('region', { name: 'Level, account and Goals' });
  await card.getByRole('button', { name: 'Link an account' }).click();
  const account = card.getByRole('group', { name: 'Your online account' });
  const username = account.getByLabel('Username');
  await account.getByLabel('Site').selectOption('lichess');
  // A full name and an email address are the usual mistakes: the site is never asked.
  for (const typed of ['Magnus Carlsen', 'magnus@example.com']) {
    await username.fill(typed);
    await card.getByRole('button', { name: 'Save' }).click();
    const error = account.getByRole('alert');
    await expect(error).toContainText('Usernames only use letters, numbers, - and _.');
    await expect(error).toBeInViewport();
    await expect(username).toBeFocused();
    await expect(username).toHaveAttribute('aria-invalid', 'true');
    // Only there: not also at the foot of the page, below the fold.
    await expect(paired.getByRole('alert')).toHaveCount(1);
  }
  expect((await app.rows<{ rating: number | null }>('profile'))[0]?.rating).toBeNull();
});

test.describe('a site that is slow to answer', () => {
  const recorded = recordedFetch();
  let lookups = 0;
  let siteAnswers = Promise.resolve();
  test.use({
    appOptions: {
      fetch: (async (input: RequestInfo | URL, init?: RequestInit) => {
        // Once linked, the account's games come in too: only the lookups of the rating count here.
        if (String(input).endsWith('/stats')) lookups++;
        await siteAnswers;
        return recorded(input as RequestInfo, init);
      }) as typeof fetch,
    },
  });
  /** Holds every site request until the returned function is called. */
  function holdTheSite(): () => void {
    let answer = (): void => {};
    lookups = 0;
    siteAnswers = new Promise((resolve) => (answer = resolve));
    return answer;
  }

  test('the Player Profile waits while the desktop asks the site: one lookup, and nothing to cancel that would land later', async ({ paired, app }) => {
    const answer = holdTheSite();
    await paired.goto(`${app.url}/#/profile`);
    const card = paired.getByRole('region', { name: 'Level, account and Goals' });
    await card.getByRole('button', { name: 'Link an account' }).click();
    await card.getByLabel('Site').selectOption('chesscom');
    await card.getByLabel('Username').fill('coachverify');
    await card.getByRole('button', { name: 'Save' }).dblclick();
    await expect(card.getByRole('button', { name: 'Checking chess.com…' })).toBeDisabled();
    // The desktop can't be called back once asked, so Cancel waits for the answer too.
    await expect(card.getByRole('button', { name: 'Cancel' })).toBeDisabled();
    answer();
    await expect(card).toContainText('Rating: 1488 (chess.com, coachverify)');
    expect(lookups).toBe(1);
  });
});

test('the game list fills its import with the linked account once the Player Profile arrives, unless the Player typed one', async ({ paired, app }) => {
  const desktop = await CoachClient.connect(app.url, app.token);
  await desktop.request('profile.update', { rating: { site: 'chesscom', username: 'coachverify' } });
  await desktop.close();
  // Hold the Player Profile back after a reload, as a desktop that is slow to answer would.
  let holding = true;
  const held: (() => void)[] = [];
  await paired.routeWebSocket(/\/ws\b/, (ws) => {
    const server = ws.connectToServer();
    const profileGets = new Set<string>();
    ws.onMessage((m) => {
      const msg = JSON.parse(String(m)) as { id: string; type: string };
      if (msg.type === 'profile.get') profileGets.add(msg.id);
      server.send(m);
    });
    server.onMessage((m) => {
      const msg = JSON.parse(String(m)) as { id?: string };
      if (holding && msg.id && profileGets.has(msg.id)) held.push(() => ws.send(m));
      else ws.send(m);
    });
  });
  const form = paired.getByRole('form', { name: 'Import by username' });
  await paired.goto(`${app.url}/#/games`);
  await paired.reload();
  await expect(connection(paired)).toHaveText(/Desktop connected/);
  await expect.poll(() => held.length).toBeGreaterThan(0);
  await form.getByLabel('Username').fill('someone');
  holding = false;
  for (const send of held.splice(0)) send();
  // The app keeps the Player Profile on this device once it has it.
  await expect.poll(() => storedOnDevice(paired, 'profile')).toMatchObject({ ratingSource: { site: 'chesscom', username: 'coachverify' } });
  await expect(form.getByLabel('Username')).toHaveValue('someone');
  await expect(form.getByLabel('Site')).toHaveValue('lichess');

  // Left alone, the import starts from the linked account, however the game list was opened.
  await paired.reload();
  await expect(form.getByLabel('Site')).toHaveValue('chesscom');
  await expect(form.getByLabel('Username')).toHaveValue('coachverify');
});

test('a Review adds Move Grade counts and a Coach note, and the Player can delete the note', async ({ paired, app }) => {
  await finishedReview(app);
  await paired.goto(`${app.url}/#/profile`);
  const grades = paired.getByRole('region', { name: 'Move Grades by opening' });
  await expect(grades).toContainText('Italian Game');
  // On a phone every column fits its card, with nothing to scroll inside it or on the page: the headers
  // shrink to the Move Grade symbols, and keep the Move Grades' names for screen readers.
  for (const width of [390, 320]) {
    await paired.setViewportSize({ width, height: 844 });
    await expect
      .poll(() => grades.evaluate((card) => card.querySelector('table')!.getBoundingClientRect().right - card.getBoundingClientRect().right))
      .toBeLessThanOrEqual(0);
    expect(await paired.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    for (const g of MOVE_GRADES) {
      await expect(grades.getByRole('columnheader', { name: g, exact: true }).getByText(SYMBOL[g], { exact: true })).toBeVisible();
    }
    await expect(grades.getByText('★ Best · ✓ Good · ?! Inaccuracy · ? Mistake · ?? Blunder')).toBeVisible();
  }
  // On a wide screen the headers name the Move Grades in full.
  await paired.setViewportSize({ width: 1200, height: 900 });
  for (const g of MOVE_GRADES) await expect(grades.getByRole('columnheader', { name: g, exact: true })).toHaveText(g, { useInnerText: true });
  await expect(grades.getByText('★ Best · ✓ Good · ?! Inaccuracy · ? Mistake · ?? Blunder')).toBeHidden();
  const notes = await app.rows<{ text: string }>('coach_notes');
  expect(notes).toHaveLength(1);
  const note = notes[0]?.text ?? '';
  await paired.getByRole('button', { name: `Delete note: ${note}` }).click();
  await expect(paired.getByRole('button', { name: `Delete note: ${note}` })).toHaveCount(0);
  expect(await app.rows('coach_notes')).toHaveLength(0);
});

test.describe('Settings: Coach quality', () => {
  const BALANCED = { 'review-moment': 'sonnet', why: 'sonnet', 'lesson-turn': 'sonnet', hint: 'haiku', live: 'haiku' };
  const savedModels = async (app: { rows: <T>(t: string) => Promise<T[]> }): Promise<unknown> => {
    const row = (await app.rows<{ key: string; value: string }>('settings')).find((r) => r.key === 'models');
    return row ? JSON.parse(row.value) : undefined;
  };

  test('is Best by default; choosing Balanced sets every job’s model, shown under Advanced', async ({ paired, app }) => {
    await paired.goto(`${app.url}/#/settings`);
    const quality = paired.getByRole('group', { name: 'Coach quality' });
    await expect(quality.getByRole('radio', { name: /^Best \(recommended\)/ })).toBeChecked();
    await expect(quality).toContainText('Haiku for every job. Uses the least of your Claude limits');
    await expect(quality).toContainText('Uses your Claude limits fastest');
    await expect(quality.getByRole('radio', { name: /^Custom/ })).toHaveCount(0);
    // The per-job models are tucked away until the Player opens Advanced.
    await expect(paired.getByLabel('Model for Reviews')).toBeHidden();

    await quality.getByRole('radio', { name: /^Balanced/ }).check();
    await expect.poll(() => savedModels(app)).toEqual(BALANCED);
    // The confirmation shows beside the choice, not at the foot of a long page.
    await expect(quality.getByRole('status')).toHaveText('Saved.');
    await expect(quality.getByRole('status')).toBeInViewport();
    await paired.getByText('Advanced', { exact: true }).click();
    await expect(paired.getByLabel('Model for Reviews')).toHaveValue('sonnet');
    await expect(paired.getByLabel('Model for Reviews').locator('option:checked')).toHaveText('Balanced, latest Sonnet');
    await expect(paired.getByLabel('Model for Hints').locator('option:checked')).toHaveText('Fastest, latest Haiku');

    // One job changed by hand: the choice reads Custom, and a preset puts every job back.
    await paired.getByLabel('Model for Hints').selectOption('sonnet');
    await expect(quality.getByRole('radio', { name: /^Custom/ })).toBeChecked();
    await expect(paired.getByLabel('Model for Hints')).toBeVisible();
    await quality.getByRole('radio', { name: /^Balanced/ }).check();
    await expect(paired.getByLabel('Model for Hints')).toHaveValue('haiku');
    await expect.poll(() => savedModels(app)).toEqual(BALANCED);
  });

  test('Think deeper warns that on Haiku it can add mistakes: shown for Thrifty, not for Balanced or Best', async ({ paired, app }) => {
    await paired.goto(`${app.url}/#/settings`);
    const quality = paired.getByRole('group', { name: 'Coach quality' });
    const warning = paired.getByRole('region', { name: 'Think deeper' }).getByTestId('think-deeper-haiku');
    // Best, the default, runs Why Questions and Reviews on Opus.
    await expect(quality.getByRole('radio', { name: /^Best/ })).toBeChecked();
    await expect(warning).toHaveCount(0);
    await quality.getByRole('radio', { name: /^Thrifty/ }).check();
    await expect(warning).toContainText('On Haiku, Think deeper makes answers fuller but can add mistakes.');
    await quality.getByRole('radio', { name: /^Balanced/ }).check();
    await expect(warning).toHaveCount(0);
  });

  test('an install whose models match no preset shows Custom and keeps them', async ({ paired, app }) => {
    const mine = { 'review-moment': 'opus', why: 'sonnet', 'lesson-turn': 'haiku', hint: 'sonnet', live: 'claude-haiku-4-5' };
    app.app.db.prepare("INSERT INTO settings (key, value) VALUES ('models', ?)").run(JSON.stringify(mine));
    await paired.goto(`${app.url}/#/settings`);
    const quality = paired.getByRole('group', { name: 'Coach quality' });
    await expect(quality.getByRole('radio', { name: /^Custom/ })).toBeChecked();
    for (const name of ['Thrifty', 'Balanced', 'Best']) await expect(quality.getByRole('radio', { name: new RegExp(`^${name}`) })).not.toBeChecked();
    await paired.getByText('Advanced', { exact: true }).click();
    await expect(paired.getByLabel('Model for Reviews')).toHaveValue('opus');
    await expect(paired.getByLabel('Model for Live Coaching')).toHaveValue('claude-haiku-4-5');
    expect(await savedModels(app)).toEqual(mine);
  });
});

test('first-run level and draft Goal survive a browser reload before finishing', async ({ browser }) => {
  const { startVerifyInstance } = await import('../../packages/backend/src/verify/instance.ts');
  const app = await startVerifyInstance({ seed: 'empty' });
  const page = await browser.newPage();
  try {
    await page.goto(`${app.url}/#pair=${app.code}`);
    await expect(connection(page)).toHaveText(/Desktop connected/);
    await page.getByRole('button', { name: 'I don’t play online' }).click();
    await page.getByRole('radio', { name: /^Casual:/ }).check();
    await page.getByLabel('Goal 1').fill('Stop hanging pieces in rapid games');
    await page.reload();
    await expect(connection(page)).toHaveText(/Desktop connected/);
    await expect(page.getByRole('radio', { name: /^Casual:/ })).toBeChecked();
    await expect(page.getByLabel('Goal 1')).toHaveValue('Stop hanging pieces in rapid games');
  } finally {
    await page.close();
    await app.stop();
  }
});
