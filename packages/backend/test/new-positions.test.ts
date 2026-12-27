// Other people's positions in Second chances: what ships, and that they change nothing about the Player.
import { expect, it } from 'vitest';
import file from '../../../data/new-positions.json' with { type: 'json' };
import { INITIAL_FEN, legalMoves, playLine, positionKey, turnOf } from '@chess-coach/shared/chess';
import { isBadGrade } from '@chess-coach/shared/grader';
import { COMPARES_BELOW, judgedRight, losesSomething } from '@chess-coach/shared/second-chance';
import { mistakesApart } from '../src/verify/seed.ts';
import { weekCounts } from '../src/counts.ts';
import { liveDays } from '../src/coachctl/days.ts';
import { NewPositions, type NewPosition } from '../src/new-positions.ts';
import { lookIdle } from '../src/player-picture.ts';
import { scanIdle } from '../src/second-chances.ts';
import type { SecondChance } from '@chess-coach/shared/protocol';
import { client, instance, rows } from './helpers.ts';

const DAY = 86_400_000;
const all = file.positions as unknown as NewPosition[];
const fenOf = (p: NewPosition) => playLine(INITIAL_FEN, p.game.split(' ')).at(-1)!.fenAfter;

it('ships enough for a year at three a day, small, each once, with real moves only', () => {
  expect(all.length).toBeGreaterThanOrEqual(3 * 365);
  expect(new Set(all.map((p) => p.position)).size).toBe(all.length);
  expect(JSON.stringify(file).length).toBeLessThan(1_500_000);
  for (const p of all) {
    const fen = fenOf(p);
    expect(positionKey(fen)).toBe(p.position);
    for (const [line] of p.best) expect(playLine(fen, line.split(' '))).toHaveLength(line.split(' ').length);
    if (p.trap) expect(legalMoves(fen)).toContain(p.trap.uci);
  }
});

it('has three moves to judge in 300 positions at least, and no way to guess which of them lose', () => {
  const threes = all.filter((p) => p.three);
  expect(threes.length).toBeGreaterThanOrEqual(300);
  const list = new NewPositions(threes);
  const judged = threes.flatMap((p) => list.get(p.position)!.three!.map((m) => ({ san: m.move.san, loss: m.move.winLoss, loses: losesSomething(m) })));
  expect(judged).toHaveLength(3 * threes.length);
  expect(judged.filter((m) => m.loses).length / judged.length).toBeCloseTo(0.5, 2);
  // Nothing near the line between the two.
  for (const m of judged) expect(m.loses ? m.loss >= 0.26 : m.loss <= 0.14, `${m.san} ${m.loss}`).toBe(true);
  for (const tell of [/x/, /\+/, /^[a-h]/, /^Q/, /^N/, /^O/]) {
    const right = judged.filter((m) => tell.test(m.san) === m.loses).length / judged.length;
    expect(Math.max(right, 1 - right), String(tell)).toBeLessThan(0.65);
  }
});

it('hides a trap in half of them below 1400 and in four of five from there, whoever moves', () => {
  const share = (of: NewPosition[]) => of.filter((p) => p.trap).length / of.length;
  for (const level of new Set(all.map((p) => p.level))) {
    const here = all.filter((p) => p.level === level);
    for (const side of ['white', 'black']) expect(share(here.filter((p) => turnOf(fenOf(p)) === side)), `${level} ${side}`).toBeCloseTo(level < COMPARES_BELOW ? 0.5 : 0.8, 5);
  }
  // And in about as many of what a Player who is asked for a move meets on any evening, until those from 1400 up run out.
  const near = new NewPositions(all).near(1450, 368, () => false);
  for (let i = 0; i < near.length; i += 8) {
    const traps = near.slice(i, i + 8).filter((p) => p.known.held).length;
    expect(traps).toBeGreaterThanOrEqual(5);
  }
});

it('gives the nearest level first, and leaves out a trap that is no Mistake any more', () => {
  const list = new NewPositions(all);
  expect(new Set(list.near(1190, 30, () => false).map((p) => p.level))).toEqual(new Set([1200]));
  expect(new Set(list.near(400, 30, () => false).map((p) => p.level))).toEqual(new Set([800]));
  const known = list.near(1200, 3, () => false).map((p) => p.position);
  expect(list.near(1200, 3, (p) => known.includes(p)).map((p) => p.position)).not.toEqual(expect.arrayContaining([known[0]]));
  const trap = all.find((p) => p.trap)!;
  const harmless = { ...trap, trap: { ...trap.trap!, after: [trap.best[0]![0].split(' ').slice(1).join(' '), trap.best[0]![1]] as [string, number | string] } };
  expect(new NewPositions([trap]).near(1400, 1, () => false)).toHaveLength(1);
  expect(new NewPositions([harmless]).near(1400, 1, () => false)).toEqual([]);
});

/** An instance with other people's positions and a Player with the seeded game, looked through. */
async function scanned(seed?: 'empty') {
  const app = await instance({ newPositions: all, ...(seed ? { seed } : {}) });
  const c = await client(app);
  if (!seed) {
    app.app.db.prepare("UPDATE games SET source = 'pgn' WHERE id = 1").run();
    await c.request('chances.next', {});
    await scanIdle(app.app.context);
  }
  return { app, c, db: app.app.db };
}

/** Right about all three moves, or wrong about each. */
const said = ({ three }: SecondChance, right: boolean) => three!.filter((m) => losesSomething(m) === right).map((m) => m.move.uci);

/** Works through what comes up today: `found` or missed. Whose each one was. */
async function sitting(c: Awaited<ReturnType<typeof client>>, found = true): Promise<string[]> {
  const out: string[] = [];
  for (let i = 0; i < 20; i++) {
    const { chance } = await c.request('chances.next', {});
    if (!chance) break;
    const { position, level } = chance;
    expect(!!chance.three).toBe(level !== undefined);
    out.push(level === undefined ? 'own' : position);
    if (chance.three) {
      await c.request('chances.judged', { position, losing: said(chance, found) });
      continue;
    }
    const other = new NewPositions(all).get(position);
    const { solution, sound } = await c.request('chances.answer', { position, uci: found && other ? other.known.uci : null });
    expect(solution).toMatchObject(level === undefined ? {} : { done: true });
    if (found && other) expect(sound).toBe(true);
  }
  return out;
}

it('fills the day up to eight after the Player’s own, none of them twice', async () => {
  const { app, c } = await scanned();
  mistakesApart(app.app.db);
  const first = await sitting(c, false);
  expect(first).toHaveLength(8);
  expect(first.slice(0, 3)).toMatchObject(['own', expect.stringContaining(' '), 'own']);
  app.clock.advance(DAY);
  const second = await sitting(c, false);
  expect(second).toHaveLength(8);
  expect(new Set(second.filter((p) => p !== 'own')).size).toBe(second.filter((p) => p !== 'own').length);
});

it('asks again on another day what went wrong in a Lesson, three times at most', async () => {
  const { app, c, db } = await scanned('empty');
  // Decoy, second position: Ne8+ forks after a sacrifice, and Nxe4 lets it go.
  const [startFen, first, wrong, right] = ['8/pp5k/3b1N2/8/4pP2/8/5P1P/7K b - - 0 42', 'h7g7', 'f6e4', 'f6e8'];
  const fen = playLine(startFen, [first])[0]!.fenAfter;
  const played = (uci: string) => c.request('lessons.played', { lessonId: 'decoy', startFen, moves: [first], uci });
  const lessons = async () => {
    const out: SecondChance[] = [];
    for (let i = 0; i < 12; i++) {
      const { chance } = await c.request('chances.next', {});
      if (!chance) break;
      if (chance.lesson) out.push(chance);
      if (chance.three) await c.request('chances.judged', { position: chance.position, losing: said(chance, true) });
      else expect((await c.request('chances.answer', { position: chance.position, uci: out.length === 1 && days === 1 ? wrong : right })).solution ?? {}).toMatchObject(days === 3 && chance.lesson ? { done: true } : {});
      if (days === 1 && chance.lesson) await c.request('chances.answer', { position: chance.position, uci: null });
    }
    return out;
  };
  let days = 0;
  await expect(c.request('lessons.played', { lessonId: 'decoy', startFen, moves: ['a1a1'], uci: wrong })).rejects.toMatchObject({ code: 'bad-request' });
  // A right move leaves nothing behind.
  await played(right);
  expect(rows(app, 'SELECT * FROM chance_tries')).toEqual([]);
  await played(wrong);
  expect(await lessons()).toEqual([]);
  app.clock.advance(DAY);
  days = 1;
  expect(await lessons()).toMatchObject([{ position: positionKey(fen), lesson: 'decoy', startFen, moves: [first], opponent: '', tried: 0 }]);
  // The same Lesson again: the answer is on the screen, so the question waits another day.
  app.clock.advance(DAY);
  days = 2;
  await played(right);
  expect(await lessons()).toEqual([]);
  app.clock.advance(DAY);
  expect(await lessons()).toMatchObject([{ tried: 1 }]);
  // Missed once more on the way, so it comes a third time, and no more.
  app.clock.advance(3 * DAY);
  days = 3;
  expect(await lessons()).toMatchObject([{ tried: 2 }]);
  app.clock.advance(20 * DAY);
  expect(await lessons()).toEqual([]);
  expect(db.prepare('SELECT count(*) AS n FROM lesson_misses').get()).toEqual({ n: 1 });
});

it('gives a Player with no games something to do on the first evening', async () => {
  const { c } = await scanned('empty');
  const next = await c.request('chances.next', {});
  expect(next).toMatchObject({ chance: { gameId: 0, level: 800, opponent: '' }, scan: { total: 0 } });
  // The menu's card offers only the Player's own; its row says how many of these there are to try.
  expect(await c.request('chances.next', { own: true })).toMatchObject({ chance: null, due: 0, others: 8 });
  expect(await sitting(c)).toHaveLength(8);
  expect(await c.request('chances.next', {})).toMatchObject({ others: 0, today: { tried: 8, found: 8 } });
});

it('asks a Player below the line only which of three moves are mistakes, and again when they were wrong', async () => {
  const { app, c } = await scanned('empty');
  const first = (await c.request('chances.next', {})).chance!;
  expect(first.three).toHaveLength(3);
  expect(judgedRight(first.three!, said(first, true))).toBe(true);
  await expect(c.request('chances.judged', { position: first.position, losing: ['a1a1'] })).rejects.toMatchObject({ code: 'bad-request' });
  await expect(c.request('chances.judged', { position: 'nowhere', losing: [] })).rejects.toMatchObject({ code: 'not-found' });
  // Sent twice, as by a device that lost the answer on the way.
  for (let i = 0; i < 2; i++) await c.request('chances.judged', { position: first.position, losing: said(first, false) });
  const second = await c.request('chances.next', {});
  expect(second).toMatchObject({ today: { tried: 1, found: 0 } });
  expect(second.chance!.position).not.toBe(first.position);
  await c.request('chances.judged', { position: second.chance!.position, losing: said(second.chance!, true) });
  expect(await c.request('chances.next', {})).toMatchObject({ today: { tried: 2, found: 1 }, others: 6 });
  expect(rows(app, 'SELECT uci, grade, first FROM chance_tries')).toEqual([
    { uci: said(first, false).join(' '), grade: null, first: 1 }, { uci: said(second.chance!, true).join(' '), grade: 'Good', first: 1 },
  ]);
  await sitting(c);
  app.clock.advance(DAY);
  expect((await c.request('chances.keep', {})).positions.filter((k) => k.tries.length).map((k) => k.chance.position)).toContain(first.position);
  const again = await sitting(c);
  expect(again[0]).toBe(first.position);
  expect(new Set(again).size).toBe(8);
  expect(rows(app, `SELECT first FROM chance_tries WHERE position = '${first.position}'`)).toEqual([{ first: 1 }, { first: 1 }]);
});

it('still asks again about three moves they were wrong about, once their rating is above the line', async () => {
  const { app, c } = await scanned('empty');
  const first = (await c.request('chances.next', {})).chance!;
  await c.request('chances.judged', { position: first.position, losing: said(first, false) });
  app.app.db.prepare("UPDATE profile SET level = 'club'").run();
  app.clock.advance(DAY);
  const again = (await c.request('chances.next', {})).chance!;
  expect(again.position).toBe(first.position);
  expect(again.three).toEqual(first.three);
  await c.request('chances.judged', { position: again.position, losing: said(again, true) });
  // What is new is a move to find.
  expect((await c.request('chances.next', {})).chance).not.toHaveProperty('three');
});

it('gives somebody who misses all of them new ones every day, and coachctl days finds nothing wrong with that', async () => {
  const { app, c } = await scanned('empty');
  const { days, problems } = await liveDays(c, async (ms) => app.clock.advance(ms), { games: [], names: [], start: 0, perDay: 0, days: 4, positions: 8, found: 0 });
  expect(problems).toEqual([]);
  expect(days.map((d) => d.sitting)).toEqual(['tttttttt', 'btbtbtbt', 'btbtbtbt', 'btbtbtbt']);
});

it('asks a stronger Player for a move, as with their own positions', async () => {
  const { app, c } = await scanned('empty');
  app.app.db.prepare("UPDATE profile SET level = 'club'").run();
  const { chance } = await c.request('chances.next', {});
  expect(chance).toMatchObject({ level: 1600 });
  expect(chance).not.toHaveProperty('three');
});

it('has the desktop’s Engine say the deeper line where the usual depth names too much, to the Coach as well', async () => {
  const { c } = await scanned('empty');
  const deeper = all.find((p) => p.trap?.after[2])!;
  const { replies } = await c.request('engine.grade', { fen: fenOf(deeper), uci: deeper.trap!.uci });
  expect(replies[0]!.pv.join(' ')).toBe(deeper.trap!.after[0]);
  // And to whoever plays the trap.
  expect((await c.request('chances.answer', { position: deeper.position, uci: deeper.trap!.uci })).replies.join(' ')).toBe(deeper.trap!.after[0]);
  const list = new NewPositions(all);
  const usual = all.find((p) => p.trap && !p.trap.after[2])!;
  expect(list.deeperLines(playLine(fenOf(usual), [usual.trap!.uci])[0]!.fenAfter)).toEqual([]);
});

it('gives nothing away, refuses the trap, and explains it as the usual mistake', async () => {
  const { app, c } = await scanned('empty');
  app.app.db.prepare("UPDATE profile SET level = 'club'").run();
  const { chance } = await c.request('chances.next', {});
  expect(Object.keys(chance!).sort()).toEqual(['asksReply', 'gameId', 'games', 'level', 'moves', 'opening', 'opponent', 'playerSide', 'ply', 'position', 'startFen', 'tried']);
  const list = new NewPositions(all);
  const trapped = list.near(1200, 40, () => false).find((p) => p.known.held)!;
  const { move } = trapped.known.held!.trap;
  const wrong = await c.request('chances.answer', { position: trapped.position, uci: move.uci });
  expect(wrong).toMatchObject({ sound: false, repeated: false, solution: null });
  expect(isBadGrade(wrong.move!.grade)).toBe(true);
  const shown = await c.request('chances.answer', { position: trapped.position, uci: null });
  expect(shown.solution).toMatchObject({ held: { danger: trapped.known.held!.danger, trap: { move: { uci: move.uci } } }, done: true });
  // Without a trap no move is called one.
  const plain = list.near(1200, 40, () => false).find((p) => !p.known.held)!;
  expect((await c.request('chances.answer', { position: plain.position, uci: null })).solution).not.toHaveProperty('held');
  expect(rows(app, 'SELECT DISTINCT level FROM chance_tries')).toEqual([{ level: 1200 }]);
});

it('never counts as the Player’s mistakes, in no number', async () => {
  const { app, c, db } = await scanned();
  const about = async () => {
    // Those done today and left for today, and how often this screen has explained itself, are about the evening.
    const { today: _, others: _others, everTried: _ever, ...practice } = await c.request('chances.next', { own: true });
    return { practice, profile: await c.request('profile.get', {}), picture: await c.request('play.picture', {}), weeks: weekCounts(db, app.clock).map(({ days: _days, ...counts }) => counts) };
  };
  await about();
  await lookIdle(app.app.context);
  const before = await about();
  for (const [i, p] of new NewPositions(all).near(1200, 6, () => false).entries()) await c.request('chances.answer', { position: p.position, uci: i % 2 ? p.known.uci : null });
  expect(rows(app, 'SELECT * FROM chance_tries')).toHaveLength(6);
  expect(await about()).toEqual(before);
});

it('goes with a device for a week away, answers and all', async () => {
  const { c } = await scanned();
  const { positions } = await c.request('chances.keep', {});
  const kept = positions.filter((k) => k.chance.level !== undefined);
  expect(kept).toHaveLength(21);
  expect(kept[0]!.mistakes).toMatchObject([{ level: 1200, uci: kept[0]!.mistakes[0]!.candidates[0]!.uci }]);
  // Tried there: the desktop hears about it once, however often it is told.
  const { position } = kept[0]!.chance;
  for (let i = 0; i < 2; i++) await c.request('chances.answer', { position, uci: kept[0]!.mistakes[0]!.uci, at: Date.UTC(2026, 0, 1, 12) });
  expect((await c.request('chances.keep', {})).positions.find((k) => k.chance.position === position)?.tries.length ?? 0).toBeLessThanOrEqual(1);
});
