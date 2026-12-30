// Other people's positions, the Safe moves among the Puzzles: what ships, and that they change nothing about the Player.
import { expect, it } from 'vitest';
import file from '../../../data/new-positions.json' with { type: 'json' };
import { INITIAL_FEN, legalMoves, playLine, positionKey, turnOf } from '@chess-coach/shared/chess';
import { isBadGrade } from '@chess-coach/shared/grader';
import { COMPARES_BELOW, judgedRight, losesSomething } from '@chess-coach/shared/second-chance';
import { weekCounts } from '../src/counts.ts';
import { NewPositions, type NewPosition } from '../src/new-positions.ts';
import { leftBehind } from '../src/turns.ts';
import { standInsTried } from '../src/work.ts';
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
  // None is left out without a word because its trap is no Mistake by its own lines.
  const list = new NewPositions(all);
  expect(all.filter((p) => !list.get(p.position))).toEqual([]);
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

it('begins each level at a place drawn by lot, and stays with it', async () => {
  const list = new NewPositions(all);
  const level = (rating: number, start: number) => list.near(rating, 60, () => false, start).map((p) => p.position);
  for (const rating of [1000, 1200, 1600]) {
    expect(level(rating, 25).slice(0, 30)).toEqual(level(rating, 0).slice(25, 55));
    expect(list.near(rating, 60, () => false, 999_999).every((p) => p.level === rating)).toBe(true);
  }
  const firsts = new Set<string>();
  for (let i = 0; i < 4; i++) {
    const { c } = await scanned('empty');
    const first = async () => (await c.request('chances.next', { others: true })).chance!.position;
    const position = await first();
    expect(await first()).toBe(position);
    firsts.add(position);
  }
  // The same place four times over: once in half a million runs.
  expect(firsts.size).toBeGreaterThan(1);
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

/** Works through `most` of them: `found` or missed. Which ones they were. */
async function sitting(c: Awaited<ReturnType<typeof client>>, most: number, found = true): Promise<string[]> {
  const out: string[] = [];
  while (out.length < most) {
    const chance = (await c.request('chances.next', { others: true })).chance!;
    const { position } = chance;
    out.push(position);
    if (chance.three) await c.request('chances.judged', { position, losing: said(chance, found) });
    else expect(await c.request('chances.answer', { position, uci: found ? new NewPositions(all).get(position)!.known.uci : null })).toMatchObject({ sound: found, solution: { done: found } });
  }
  return out;
}

it('leaves Second chances to the Player’s own, and goes on as long as they like', async () => {
  const { c } = await scanned();
  const own: SecondChance[] = [];
  for (let i = 0; i < 20; i++) {
    const { chance } = await c.request('chances.next', {});
    if (!chance) break;
    own.push(chance);
    await c.request('chances.answer', { position: chance.position, uci: null });
  }
  expect(own.length).toBeGreaterThan(0);
  expect(own.filter((o) => o.level !== undefined)).toEqual([]);
  const seen = await sitting(c, 20);
  expect(new Set(seen).size).toBe(20);
  expect(seen.filter((p) => own.some((o) => o.position === p))).toEqual([]);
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

it('has some for a Player with no games', async () => {
  const { c } = await scanned('empty');
  expect(await c.request('chances.next', {})).toMatchObject({ chance: null, due: 0, scan: { total: 0 } });
  expect(await c.request('chances.next', { others: true })).toMatchObject({ chance: { level: 800, opponent: '' } });
});

it('asks a Player below the line only which of three moves are mistakes, and again when they were wrong', async () => {
  const { app, c } = await scanned('empty');
  const first = (await c.request('chances.next', { others: true })).chance!;
  expect(first.three).toHaveLength(3);
  expect(judgedRight(first.three!, said(first, true))).toBe(true);
  await expect(c.request('chances.judged', { position: first.position, losing: ['a1a1'] })).rejects.toMatchObject({ code: 'bad-request' });
  await expect(c.request('chances.judged', { position: 'nowhere', losing: [] })).rejects.toMatchObject({ code: 'not-found' });
  // Sent twice, as by a device that lost the answer on the way.
  for (let i = 0; i < 2; i++) await c.request('chances.judged', { position: first.position, losing: said(first, false) });
  const second = await c.request('chances.next', { others: true });
  expect(second).toMatchObject({ today: { tried: 1, found: 0 } });
  expect(second.chance!.position).not.toBe(first.position);
  await c.request('chances.judged', { position: second.chance!.position, losing: said(second.chance!, true) });
  expect(await c.request('chances.next', { others: true })).toMatchObject({ today: { tried: 2, found: 1 } });
  expect(rows(app, 'SELECT uci, grade, first FROM chance_tries')).toEqual([
    { uci: said(first, false).join(' '), grade: null, first: 1 }, { uci: said(second.chance!, true).join(' '), grade: 'Good', first: 1 },
  ]);
  await sitting(c, 6);
  app.clock.advance(DAY);
  expect((await c.request('chances.keep', {})).positions.filter((k) => k.tries.length).map((k) => k.chance.position)).toContain(first.position);
  const again = await sitting(c, 8);
  expect(again[1]).toBe(first.position);
  expect(new Set(again).size).toBe(8);
  expect(rows(app, `SELECT first FROM chance_tries WHERE position = '${first.position}'`)).toEqual([{ first: 1 }, { first: 1 }]);
});

it('still asks again about three moves they were wrong about, once their rating is above the line', async () => {
  const { app, c } = await scanned('empty');
  const first = (await c.request('chances.next', { others: true })).chance!;
  await c.request('chances.judged', { position: first.position, losing: said(first, false) });
  app.app.db.prepare("UPDATE profile SET level = 'club'").run();
  app.clock.advance(DAY);
  await sitting(c, 1);
  const again = (await c.request('chances.next', { others: true })).chance!;
  expect(again.position).toBe(first.position);
  expect(again.three).toEqual(first.three);
  // The same on a device that keeps it, and the first time there was nothing to say.
  expect(first.misjudged).toEqual([]);
  expect(again.misjudged).toEqual(first.three!.map((m) => ({ uci: m.move.uci, days: 1 })));
  expect((await c.request('chances.keep', {})).positions.find((k) => k.chance.position === again.position)!.chance.misjudged).toEqual(again.misjudged);
  await c.request('chances.judged', { position: again.position, losing: said(again, true) });
  // What is new is a move to find.
  expect((await c.request('chances.next', { others: true })).chance).not.toHaveProperty('three');
});

it('gives somebody who misses all of them as many new ones as come back', async () => {
  const { app, c } = await scanned('empty');
  const before = await sitting(c, 8, false);
  app.clock.advance(DAY);
  expect((await sitting(c, 8, false)).map((p) => before.includes(p))).toEqual([false, true, false, true, false, true, false, true]);
});

it('asks a stronger Player for a move, as with their own positions', async () => {
  const { app, c } = await scanned('empty');
  app.app.db.prepare("UPDATE profile SET level = 'club'").run();
  const { chance } = await c.request('chances.next', { others: true });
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
  const { chance } = await c.request('chances.next', { others: true });
  expect(Object.keys(chance!).sort()).toEqual(['asksReply', 'gameId', 'games', 'level', 'moves', 'opening', 'opponent', 'playerSide', 'ply', 'position', 'startFen', 'tried']);
  const list = new NewPositions(all);
  const trapped = list.near(1200, 40, () => false).find((p) => p.known.held)!;
  const { move } = trapped.known.held!.trap;
  const wrong = await c.request('chances.answer', { position: trapped.position, uci: move.uci });
  expect(wrong).toMatchObject({ sound: false, repeated: false, solution: null });
  expect(isBadGrade(wrong.move!.grade)).toBe(true);
  const shown = await c.request('chances.answer', { position: trapped.position, uci: null });
  expect(shown.solution).toMatchObject({ held: { danger: trapped.known.held!.danger, trap: { move: { uci: move.uci } } }, done: false });
  // Without a trap no move is called one.
  const plain = list.near(1200, 40, () => false).find((p) => !p.known.held)!;
  expect((await c.request('chances.answer', { position: plain.position, uci: null })).solution).not.toHaveProperty('held');
  expect(rows(app, 'SELECT DISTINCT level FROM chance_tries')).toEqual([{ level: 1200 }]);
});

it('never counts as the Player’s mistakes, in no number', async () => {
  const { app, c, db } = await scanned();
  const about = async () => {
    // How often this screen has explained itself is about the evening.
    const { everTried: _ever, ...practice } = await c.request('chances.next', {});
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

it('asks somebody else’s position in place of one found twice, and counts how those go', async () => {
  const { app, c, db } = await scanned();
  // Their own mistake in the seeded game is one that leaves a piece where it moved to; a second one leaves nothing.
  const list = new NewPositions(all);
  const leaves = (p: NewPosition) => {
    const trap = list.get(p.position)?.known.held?.trap;
return !!trap && trap.move.playedScore.mate === undefined && leftBehind(trap.move, trap.replies[0])?.how === 'moved' && trap.replies[0]!.slice(2, 4) === trap.move.uci.slice(2, 4);
  };
  const { known } = list.get(all.find(leaves)!.position)!;
  const [mine] = db.prepare('SELECT position, ply FROM second_chances ORDER BY ply').all() as { position: string; ply: number }[];
  db.prepare('DELETE FROM second_chances WHERE position <> ?').run(mine!.position);
  db.prepare('UPDATE second_chances SET data = ?').run(JSON.stringify({ ...known.held!.trap.move, ply: mine!.ply, candidates: known.candidates, replies: known.held!.trap.replies }));
  const found = () => db.prepare("INSERT INTO chance_tries (position, at, uci, grade, first, repeated, held) VALUES (?, ?, 'a2a3', 'Best', 1, 0, 0)").run(mine!.position, app.clock.now().toISOString());
  found();
  app.clock.advance(3 * DAY);
  expect((await c.request('chances.next', {})).chance).toMatchObject({ position: mine!.position, tried: 1 });
  found();
  // Not before their own would have come back, and until then it counts as one of the day's.
  expect(await c.request('chances.next', {})).toMatchObject({ chance: null, backIn: 10, today: { tried: 1, found: 1, again: { tried: 1 } } });
  app.clock.advance(DAY);
  const kept = await c.request('chances.keep', {});
  app.clock.advance(9 * DAY);
  const { chance, newToday } = await c.request('chances.next', {});
  expect(chance).toMatchObject({ standsFor: { level: expect.any(Number) as number }, tried: 0, opponent: '' });
  expect(kept.positions.map((k) => k.chance.position)).toEqual(expect.arrayContaining([chance!.position]));
  expect([chance!.position === mine!.position, 'level' in chance!, 'three' in chance!, newToday]).toEqual([false, false, false, 0]);
  const stand = list.get(chance!.position)!.known;
  expect(leftBehind(stand.held!.trap.move, stand.held!.trap.replies[0])!.how).toBe('moved');
  // Missed, it comes back like a mistake of their own; theirs doesn't, and the Safe moves know nothing of it.
  await c.request('chances.answer', { position: chance!.position, uci: null });
  expect(await c.request('chances.next', {})).toMatchObject({ chance: null, backIn: 1, today: { tried: 1, found: 0 } });
  app.clock.advance(DAY);
  expect((await c.request('chances.next', {})).chance).toMatchObject({ position: chance!.position });
  expect(await c.request('chances.answer', { position: chance!.position, uci: stand.uci })).toMatchObject({ sound: true });
  expect(rows(app, 'SELECT * FROM chance_tries WHERE level IS NOT NULL')).toEqual([]);
  expect(standInsTried(app.app.context)).toEqual({ tried: 1, wrong: 1, usual: stand.held!.danger });

  // Five say something, to whoever works on it.
  await c.request('play.keepWork', { topic: 'taken' });
  const says = async () => (await c.request('play.work', {}))!.since;
  expect(await says()).toBe('Your next game against another person counts.');
  const others = all.filter((p) => p.trap && p.position !== chance!.position).slice(0, 4);
  for (const [i, p] of others.entries()) {
    db.prepare('INSERT INTO stand_ins (position, stands_for) VALUES (?, ?)').run(p.position, `made up ${i}`);
    db.prepare("INSERT INTO chance_tries (position, at, uci, grade, first, repeated, held) VALUES (?, ?, 'a2a3', ?, 1, 0, 1)").run(p.position, app.clock.now().toISOString(), i ? 'Good' : 'Blunder');
  }
  const usual = Math.round([stand.held!.danger, ...others.map((p) => p.trap!.danger)].reduce((a, b) => a + b));
  expect(await says()).toBe(`Your next game against another person counts. In 5 positions new to you, you went wrong 2 times. Players at your level do about ${usual} ${usual === 1 ? 'time' : 'times'}.`);
});
