import { expect, it } from 'vitest';
import { INITIAL_FEN, moveLabel, otherSide, playLine } from '@chess-coach/shared/chess';
import { isBadGrade } from '@chess-coach/shared/grader';
import type { RequestBody } from '@chess-coach/shared/protocol';
import { findGames } from '../src/find-games.ts';
import { gamesNamed } from '../src/games-named.ts';
import { latelyLines } from '../src/lately.ts';
import { lookIdle } from '../src/player-picture.ts';
import { KEPT_BACK } from '../src/quick-look.ts';
import { scanIdle, stillToTry } from '../src/second-chances.ts';
import { copyGame } from '../src/verify/seed.ts';
import { client, instance, reviewed } from './helpers.ts';

type CoachRequest = RequestBody<'coach.ask'>;

const gameMoves = (app: Awaited<ReturnType<typeof instance>>, id: number) => (app.app.db.prepare('SELECT moves FROM games WHERE id = ?').get(id) as { moves: string }).moves.split(' ');

/** The seeded game as the Player's own, played today, with a Review; and a copy of it from the day before that has none. */
async function twoEvenings() {
  const app = await instance();
  const c = await client(app);
  const { db, context } = app.app;
  const now = context.clock.now().getTime();
  db.prepare("UPDATE games SET source = 'pgn', played_at = ? WHERE id = 1").run(new Date(now - 60_000).toISOString());
  const review = await reviewed(c, 1);
  db.prepare('UPDATE games SET played_at = ? WHERE id = ?').run(new Date(now - 86_400_000).toISOString(), copyGame(db));
  return { app, c, review };
}

const typed = (rest: Partial<CoachRequest> = {}): CoachRequest => ({ job: 'why', fen: INITIAL_FEN, recentMoves: [], playerSide: 'white', gameId: 1, question: 'Did I do this yesterday too?', ...rest });

it('tells the Coach of the other games and of the whole of this one, when the Player types a question', async () => {
  const { app, c, review } = await twoEvenings();
  await c.request('coach.ask', typed());
  const brief = app.coach.lastBrief!;
  expect(brief.lately!.join('\n')).toMatch(/^The last 7 days: 2 games, /);
  expect(brief.lately!.filter((l) => l.startsWith('Today'))).toEqual([]);
  expect(brief.lately!.filter((l) => l.startsWith('Yesterday, '))).toHaveLength(1);
  expect(brief.wholeGame!.moves).toMatch(/^1\. e4 e5 2\. /);
  const mistakes = review.moves.filter((m) => m.grade === 'Mistake');
  expect(mistakes).not.toEqual([]);
  // With the move the Review shows as better: asked about another moment, the Coach said that it can't tell which one it was.
  const best = mistakes.map((m) => `${m.san}? [best: ${m.candidates[0]!.san}]`);
  for (const said of best) expect(brief.wholeGame!.moves).toContain(said);
  expect(brief.wholeGame!.story).toBe(review.overview!.text);
  // On a screen that keeps answers back, only that they went wrong, while they wait to be tried.
  await c.request('coach.ask', typed({ hideWinningChances: true }));
  const { moves } = app.coach.lastBrief!.wholeGame!;
  expect(moves).toContain(`${mistakes[0]!.san}? [waits in Second chances`);
  expect(moves).not.toContain('best:');
});

it('tells the Coach how the game went, in Second chances once the answer is shown', async () => {
  const { app, c } = await twoEvenings();
  await c.request('coach.ask', typed({ gameId: undefined, hideWinningChances: true }));
  expect(app.coach.lastBrief!.wholeGame).toBeUndefined();
  await c.request('coach.ask', typed({ gameId: undefined, hideWinningChances: true, fromGame: 1 }));
  const { lately, wholeGame } = app.coach.lastBrief!;
  expect(wholeGame!.moves).toMatch(/^1\. e4 e5 2\. /);
  // Not told twice.
  expect(lately!.filter((l) => /^(Today|Yesterday), /.test(l))).toHaveLength(1);
});

it('tells the Coach the moves of a game without a Review too, with the mistakes found so far', async () => {
  const { app, c, review } = await twoEvenings();
  app.app.db.prepare('DELETE FROM reviews WHERE game_id = 1').run();
  await c.request('chances.next', {});
  await scanIdle(app.app.context);
  await c.request('coach.ask', typed());
  const { ended, moves, story } = app.coach.lastBrief!.wholeGame!;
  expect(ended).toContain('It has no Review yet');
  expect(story).toBeUndefined();
  expect(moves).toMatch(/^1\. e4 e5 2\. /);
  const { san, candidates } = review.moves.find((m) => m.ply === review.moments[0]!.ply)!;
  expect(moves).toMatch(new RegExp(`${san.replace('+', '\\+')}\\?+ \\[best: ${candidates[0]!.san}\\]`));
});

it('tells the Coach that the Player’s time ran out in a game they were winning, which no move shows', async () => {
  const { app, c } = await twoEvenings();
  app.app.db.prepare("UPDATE games SET result = '1/2-1/2', player_side = 'black', pgn = ? WHERE id = 1").run('[Termination "Time forfeit"]\n\n*');
  await c.request('coach.ask', typed({ playerSide: 'black', question: 'why was that a draw?' }));
  expect(app.coach.lastBrief!.wholeGame!.ended).toMatch(/ and drew by time running out\. The app told them: "You were winning when your time ran out\. It’s a draw because/);
});

it('keeps them out of a question nobody typed, and out of one about somebody else’s game', async () => {
  const { app, c } = await twoEvenings();
  const heard = async (rest: Partial<CoachRequest>) => {
    await c.request('coach.ask', typed(rest));
    const { lately, wholeGame } = app.coach.lastBrief!;
    return lately ?? wholeGame;
  };
  expect(await heard({})).toBeDefined();
  expect(await heard({ question: undefined, moveUci: 'e2e4' })).toBeUndefined();
  expect(await heard({ hideWinningChances: true, lessonFocus: { lesson: 'Italian Game', learningGoal: 'Take the centre.', keyIdea: '' } })).toBeUndefined();
  app.app.db.prepare("UPDATE games SET source = 'sample' WHERE id = 1").run();
  expect(await heard({})).toBeUndefined();
});

it('says for a question about the Player what went wrong in each game, and whether they have found it since', async () => {
  const { app, c, review } = await twoEvenings();
  const about = async () => {
    await c.request('coach.ask', { job: 'about-player', fen: INITIAL_FEN, recentMoves: [], question: 'What went wrong today?' });
    return app.coach.lastBrief!.lately!;
  };
  const today = (await about()).find((l) => l.startsWith('Today, '))!;
  expect(today).toMatch(/\d+\. \S+\?\?? \w/);
  expect(today).not.toMatch(/was better|Second chances/);
  // Yesterday's has no Review, so its mistakes come from the Engine alone.
  expect((await about()).find((l) => l.startsWith('Yesterday'))).toContain('Not looked through yet.');
  await c.request('chances.next', {});
  await scanIdle(app.app.context);
  const { chance } = await c.request('chances.next', {});
  expect((await about()).find((l) => l.startsWith('Yesterday'))).toMatch(/\d+\. \S+\?\?? \w/);
  const better = review.moves[chance!.ply - 1]!.candidates[0]!.uci;
  expect(await c.request('chances.answer', { position: chance!.position, uci: better })).toMatchObject({ sound: true });
  const [, tries, since] = await about();
  expect(tries).toBe('In Second chances in the last 7 days they tried 1 position for the first time, 1 right at once.');
  expect(since).toContain('(In Second chances since: right once.)');
});

/** Second chances at a mistake from a game of today, and what the Coach hears of it afterwards. */
async function secondChance() {
  const { app, c, review } = await twoEvenings();
  await c.request('chances.next', {});
  await scanIdle(app.app.context);
  const { chance } = await c.request('chances.next', {});
  const { fenBefore, uci, candidates } = review.moves[chance!.ply - 1]!;
  const better = candidates[0]!;
  const heard = async () => {
    await c.request('coach.ask', { job: 'about-player', fen: INITIAL_FEN, recentMoves: [], question: 'Did I find it?' });
    return app.coach.lastBrief!.lately!.join('\n');
  };
  return { c, position: chance!.position, wrong: uci, better: better.uci, found: `wrong at first, then found ${moveLabel(fenBefore, better.san)}`, heard };
}

it('tells the Coach that the Player found the move when they tried again', async () => {
  const { c, position, wrong, better, found, heard } = await secondChance();
  expect(await c.request('chances.answer', { position, uci: wrong })).toMatchObject({ sound: false });
  expect(await heard()).toContain('(In Second chances since: wrong again.)');
  expect(await c.request('chances.answer', { position, uci: better })).toMatchObject({ sound: true });
  expect(await heard()).toContain(`(In Second chances since: ${found}.)`);
  // Right at once is another thing.
  expect(await heard()).toContain('tried 1 position for the first time, 0 right at once.');
});

it('doesn’t say they found a move that they were shown', async () => {
  const { c, position, wrong, better, heard } = await secondChance();
  await c.request('chances.answer', { position, uci: wrong });
  await c.request('chances.answer', { position, uci: null });
  await c.request('chances.answer', { position, uci: better });
  expect(await heard()).toContain('(In Second chances since: wrong again.)');
});

it('tells the Coach of the other games in Second chances too, but not of the mistakes still to be tried', async () => {
  const { app, c } = await twoEvenings();
  const { context } = app.app;
  await c.request('chances.next', {});
  await scanIdle(context);
  await lookIdle(context);
  const typedThere = async () => {
    await c.request('coach.ask', { ...typed({ hideWinningChances: true }), gameId: undefined });
    return [...app.coach.lastBrief!.lately!, findGames(context, {}, stillToTry(context)), findGames(context, { mistake: 'any' }, stillToTry(context))].join('\n');
  };
  const { chance } = await c.request('chances.next', {});
  const { moves, startFen, ply, position } = chance!;
  const played = moveLabel(playLine(startFen, moves).at(-1)!.fenAfter, playLine(startFen, gameMoves(app, chance!.gameId).slice(0, ply)).at(-1)!.san);
  // It is told everywhere else, so its silence here means something.
  expect(latelyLines(context).join('\n')).toContain(played);
  const keepsQuiet = async () => {
    const told = await typedThere();
    expect(told).toContain(KEPT_BACK);
    expect(told).not.toContain(played);
  };
  await keepsQuiet();
  // Not looked through to the end, the game may still have more to ask about.
  app.app.db.exec('CREATE TEMP TABLE done AS SELECT * FROM game_scans; DELETE FROM game_scans');
  await keepsQuiet();
  app.app.db.exec('INSERT INTO game_scans SELECT * FROM done');
  // Seen, it isn't a secret any more.
  await c.request('chances.answer', { position, uci: gameMoves(app, chance!.gameId)[ply - 1]! });
  await c.request('chances.answer', { position, uci: null });
  expect(await typedThere()).toContain(played);
  // Nor while the rest of its game is still looked through: "waiting for you in Second chances" was said right after it was found there.
  app.app.db.exec('DELETE FROM game_scans');
  expect(await typedThere()).toContain(played);
});

it('tells the Coach which game’s summary the Player asks under, and where it turned', async () => {
  const { app, c, review } = await twoEvenings();
  const heard = async (gameId: number) => {
    await c.request('coach.ask', { job: 'about-player', fen: INITIAL_FEN, recentMoves: [], question: 'Where did I lose this?', gameId });
    return app.coach.lastBrief!.thisGame;
  };
  const line = (await heard(1))!;
  expect(line).toMatch(/^Today.*The Player asks from under its summary\./);
  const [own, theirs] = line.split('They have just read')[0]!.split("The Player's ")[1]!.split("The opponent's ");
  for (const [said, side] of [[own!, review.playerSide], [theirs!, otherSide(review.playerSide)]] as const) {
    const moves = review.moves.filter((m) => m.side === side);
    for (const m of moves) expect(said.includes(`${moveLabel(m.fenBefore, m.san)} `), m.san).toBe(isBadGrade(m.grade));
    const bad = moves.filter((m) => isBadGrade(m.grade)).length;
    expect(said).toMatch(bad ? new RegExp(`^${bad}: `) : /^none\./);
  }
  expect(line).toMatch(/ \d+→(\d+|White mates|Black mates)[,.]/);
  expect(line).toContain(`They have just read there: “${review.overview!.text}”`);
  // Its Review isn't made yet.
  expect(await heard(2)).toMatch(/from under its summary\.$/);
  // A game against the computer is theirs too, the sample game isn't.
  app.app.db.prepare("UPDATE games SET source = 'engine' WHERE id = 1").run();
  expect(await heard(1)).toContain(', against the app, so in none of the counts of their games. ');
  app.app.db.prepare("UPDATE games SET source = 'sample' WHERE id = 1").run();
  expect(await heard(1)).toBeUndefined();
});

it('tells the Coach of the last game against the app too, as one that no count has', async () => {
  const { app, c } = await twoEvenings();
  const { db, context } = app.app;
  const ask = async () => {
    await c.request('coach.ask', { job: 'about-player', fen: INITIAL_FEN, recentMoves: [], question: 'How was my game just now?' });
    return app.coach.lastBrief!.lately ?? [];
  };
  db.prepare("UPDATE games SET source = 'engine' WHERE id = 1").run();
  const lately = await ask();
  expect(lately[0]).toMatch(/^The last 7 days: 1 game, /);
  expect(lately.filter((l) => l.includes('against the app'))).toEqual([expect.stringMatching(/^Today, .* moves, against the app, so in none of the counts of their games\. \d+\. /)]);
  // A move of it leads to it.
  db.exec('DELETE FROM games WHERE id = 2');
  const [named] = lately.find((l) => l.startsWith('Today'))!.match(/\d+(\.|…) [A-Z][a-h1-8x]+/)!;
  expect(gamesNamed(context, `You went wrong with ${named} there.`, lately)).toEqual([expect.objectContaining({ gameId: 1 })]);
  // From its Review, all of it.
  await c.request('coach.ask', typed());
  expect(app.coach.lastBrief!.wholeGame!.moves).toMatch(/^1\. e4 e5 2\. /);
  // Not one of last month.
  db.prepare('UPDATE games SET played_at = ? WHERE id = 1').run(new Date(context.clock.now().getTime() - 30 * 86_400_000).toISOString());
  expect((await ask()).join()).not.toContain('against the app');
});
