// Other people's positions in Second chances (ADR 0016): what ships, and that they change nothing about the Player.
import { expect, it } from 'vitest';
import file from '../../../data/new-positions.json' with { type: 'json' };
import { INITIAL_FEN, legalMoves, playLine, positionKey, turnOf } from '@chess-coach/shared/chess';
import { isBadGrade } from '@chess-coach/shared/grader';
import { PLAY_TOPICS } from '@chess-coach/shared/play-questions';
import { weekCounts } from '../src/counts.ts';
import { NewPositions, type NewPosition } from '../src/new-positions.ts';
import { scanIdle } from '../src/second-chances.ts';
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

it('hides a trap in half of them, whoever moves, at every level', () => {
  const share = (of: NewPosition[]) => of.filter((p) => p.trap).length / of.length;
  for (const level of new Set(all.map((p) => p.level))) {
    const here = all.filter((p) => p.level === level);
    for (const side of ['white', 'black']) expect(share(here.filter((p) => turnOf(fenOf(p)) === side)), `${level} ${side}`).toBeCloseTo(0.5, 5);
  }
  // And in about half of what a Player meets on any evening.
  const near = new NewPositions(all).near(1200, 400, () => false);
  for (let i = 0; i < 400; i += 8) {
    const traps = near.slice(i, i + 8).filter((p) => p.known.held).length;
    expect(traps).toBeGreaterThanOrEqual(2);
    expect(traps).toBeLessThanOrEqual(6);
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
  expect(new NewPositions([harmless]).near(1200, 1, () => false)).toEqual([]);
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

/** Works through what comes up today: `found` or missed. Whose each one was. */
async function sitting(c: Awaited<ReturnType<typeof client>>, found = true): Promise<string[]> {
  const out: string[] = [];
  for (let i = 0; i < 20; i++) {
    const { chance } = await c.request('chances.next', {});
    if (!chance) break;
    const { position, level } = chance;
    expect(chance.tried === 0 || level === undefined).toBe(true);
    out.push(level === undefined ? 'own' : position);
    const other = new NewPositions(all).get(position);
    const { solution, sound } = await c.request('chances.answer', { position, uci: found && other ? other.known.uci : null });
    expect(solution).toMatchObject(level === undefined ? {} : { done: true, fixed: false });
    if (found && other) expect(sound).toBe(true);
  }
  return out;
}

it('fills the day up to eight after the Player’s own, none of them twice', async () => {
  const { app, c } = await scanned();
  const first = await sitting(c, false);
  expect(first).toHaveLength(8);
  expect(first.slice(0, 3)).toMatchObject(['own', expect.stringContaining(' '), 'own']);
  app.clock.advance(DAY);
  const second = await sitting(c, false);
  expect(second).toHaveLength(8);
  expect(second.filter((p) => p !== 'own' && first.includes(p))).toEqual([]);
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

it('gives nothing away, refuses the trap, and explains it as the usual mistake', async () => {
  const { app, c } = await scanned('empty');
  const { chance } = await c.request('chances.next', {});
  expect(Object.keys(chance!).sort()).toEqual(['asksReply', 'date', 'gameId', 'games', 'level', 'moves', 'opening', 'opponent', 'playerSide', 'ply', 'position', 'startFen', 'tried']);
  const list = new NewPositions(all);
  const trapped = list.near(1200, 40, () => false).find((p) => p.known.held)!;
  const { move } = trapped.known.held!.trap;
  const wrong = await c.request('chances.answer', { position: trapped.position, uci: move.uci });
  expect(wrong).toMatchObject({ sound: false, repeated: false, solution: null });
  expect(isBadGrade(wrong.move!.grade)).toBe(true);
  const shown = await c.request('chances.answer', { position: trapped.position, uci: null });
  expect(shown.solution).toMatchObject({ held: { danger: trapped.known.held!.danger, trap: { move: { uci: move.uci } } }, fixed: false, done: true });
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
    return { practice, profile: await c.request('profile.get', {}), questions: await Promise.all(PLAY_TOPICS.map((topic) => c.request('play.answer', { topic }))), weeks: weekCounts(db, app.clock).map(({ days: _days, ...counts }) => counts) };
  };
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
