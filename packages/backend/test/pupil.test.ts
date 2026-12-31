// The pupil the Player teaches: it plays exactly by what it was told, and what goes wrong is shown and can be put right.
import { expect, it, vi } from 'vitest';
import file from '../../../data/pupil.json' with { type: 'json' };
import { FakeCoach } from '../src/coach/fake.ts';
import { CoachLimitError } from '../src/coach/port.ts';
import { PupilTurns } from '../src/pupil-moves.ts';
import { pupilLines } from '../src/pupil.ts';
import { client, instance } from './helpers.ts';

const positions = file.positions.slice(0, 200);
const CASTLES = 'castles IS NOT NULL';
const read = PupilTurns.read(positions);

const taught = async (fillIn?: FakeCoach['fillIn']) => {
  const coach = Object.assign(new FakeCoach({ chunkDelayMs: 0 }), fillIn ? { fillIn } : {});
  const app = await instance({ coachPort: coach, pupilPositions: positions });
  const c = await client(app);
  return { app, c, tell: (text: string, said: string[] = []) => c.request('pupil.tell', { text, said }) };
};

it('plays its own moves until it is told something, and then the likeliest that fits', async () => {
  const turns = await read;
  expect(turns.playedBy([])).toEqual(turns.turns.map((t) => t.plays));
  const plays = turns.playedBy([{ way: 'always', move: CASTLES }]);
  expect(plays.filter((m) => m.row.castles).length).toBeGreaterThan(10);
  for (const [i, m] of plays.entries()) {
    const could = turns.turns[i]!.moves.filter(({ row }) => row.castles);
    if (could.length) expect(could).toContain(m);
    else expect(m).toBe(turns.turns[i]!.plays);
  }
});

it('takes what comes first as more important, and leaves out what it must never do unless nothing remains', async () => {
  const turns = await read;
  const [checks, castles] = [{ way: 'always', move: 'gives_check = 1' }, { way: 'always', move: CASTLES }] as const;
  const both = turns.turns.findIndex(({ moves }) => moves.some((m) => m.row.gives_check && !m.row.castles) && moves.some((m) => m.row.castles && !m.row.gives_check));
  expect(turns.playedBy([checks, castles])[both]!.row.gives_check).toBe(1);
  expect(turns.playedBy([castles, checks])[both]!.row.castles).toBeTruthy();
  expect(turns.playedBy([{ way: 'never', move: CASTLES }, castles]).some((m) => m.row.castles)).toBe(false);
  expect(turns.playedBy([{ way: 'never', move: 'move > 0' }])).toEqual(turns.turns.map((t) => t.plays));
});

it('knows what a move leaves to be taken', async () => {
  // 1. e4 e5 2. Qh5: Qxf7+ throws the queen away, and Qxe5+ wins a pawn.
  const { turns: [turn] } = await PupilTurns.read([{ game: 'e2e4 e7e5 d1h5 g8h6', moves: 'h5e5:0 h5f7:60 h5g5:60', plays: 'h5e5' }]);
  const row = (uci: string) => turn!.moves.find((m) => m.uci === uci)!.row;
  expect(row('h5e5')).toMatchObject({ takes: 'pawn', wins: 1, leaves: 0, gives_check: 1, was_attacked: 0 });
  expect(row('h5f7')).toMatchObject({ takes: 'pawn', wins: -8 });
  expect(row('h5f7').leaves).toBeGreaterThanOrEqual(8);
  expect(row('h5g5')).toMatchObject({ takes: null, wins: null, leaves: 9 });
});

it('lets a condition do nothing but compare', async () => {
  const turns = await read;
  const fault = (move: string) => turns.faultIn([{ way: 'never', move }]);
  expect(fault(CASTLES)).toBeUndefined();
  expect(fault('hangs = 1')).toContain('"hangs" is no column');
  expect(fault('(SELECT 1 FROM moves)')).toContain('is no column');
  expect(fault('leaves >=')).toBeTruthy();
});

it('shows where a rule goes wrong, and what putting it right changes', async () => {
  const { app, c, tell } = await taught();
  expect(await c.request('pupil.now', {})).toBeNull();
  const first = await tell('Give check when you can');
  expect(first.score.caused).toBeGreaterThan(first.score.saved);
  expect(first.wrong!.bad.move.san).toMatch(/[+#]$/);
  expect(first.wrong!.bad.move.winLoss).toBeGreaterThan(0.2);
  const second = await tell('not when you lose something', first.said);
  expect(second.again!.place).toEqual(first.wrong);
  expect(second.first).toEqual(first.score);
  expect(second.score.caused).toBeLessThan(first.score.caused);
  expect(second.wrong?.fen).not.toBe(first.wrong!.fen);
  expect(await c.request('pupil.now', {})).toEqual(second);
  // The Coach hears it in their words.
  expect(pupilLines(app.app.context)).toEqual([expect.stringMatching(/"Give check when you can".*they added: "not when you lose something"/)]);
});

it('has learnt it after three corrections, and is then taught something else', async () => {
  const { app, tell } = await taught();
  let last = await tell('Give check when you can');
  for (const more of ['a', 'b', 'c']) if (last.wrong) last = await tell(more, last.said);
  expect(last.wrong).toBeUndefined();
  await expect(tell('d', last.said)).rejects.toThrow('has learnt this');
  expect((await tell('Castle')).said).toEqual(['Castle']);
  expect(pupilLines(app.app.context)).toHaveLength(2);
});

it('tells the Coach once what was wrong with a condition, and then asks the Player for other words', async () => {
  const bad = { list: [{ way: 'always', move: 'fun = 1' }], understood: 'I have fun.', missing: '' };
  const fillIn = vi.fn(async () => bad as unknown);
  const { c, tell } = await taught(fillIn);
  await expect(tell('Have fun')).rejects.toThrow('Say it in other words');
  expect(fillIn).toHaveBeenCalledTimes(2);
  expect(fillIn.mock.calls.at(-1)).toMatchObject([{ prompt: expect.stringContaining('"fun" is no column') }]);
  expect(await c.request('pupil.now', {})).toBeNull();
});

it('says so when the Coach is at its limit, and keeps what it knew', async () => {
  const { app, c, tell } = await taught(async () => { throw new CoachLimitError('Your Claude usage limit has been reached.'); });
  await expect(tell('Castle')).rejects.toMatchObject({ code: 'coach-limit' });
  expect((await app.app.context.coach.status()).state).toBe('limit-reached');
  expect(await c.request('pupil.now', {})).toBeNull();
});

it('keeps nothing where it has nothing new to go by, and a correction isn’t used up', async () => {
  const { app, c, tell } = await taught();
  await expect(tell('Trust your instincts')).rejects.toThrow('I didn’t get that');
  expect(await c.request('pupil.now', {})).toBeNull();
  expect(pupilLines(app.app.context)).toEqual([]);

  const checks = { list: [{ way: 'always', move: 'gives_check = 1' }], understood: 'I give check.' };
  const fillIn = vi.fn(async (): Promise<unknown> => ({ ...checks, missing: '' }));
  const again = await taught(fillIn);
  const first = await again.tell('Give check');
  fillIn.mockResolvedValue({ ...checks, missing: 'Why what?' });
  await expect(again.tell('why?', first.said)).rejects.toThrow('Why what?');
  expect(await again.c.request('pupil.now', {})).toEqual(first);
});

it('puts nothing right in what another device has meanwhile replaced', async () => {
  const { c, tell } = await taught();
  const checks = await tell('Give check when you can');
  const castles = await tell('Castle');
  await expect(tell('not when you lose something', checks.said)).rejects.toThrow('something else meanwhile');
  expect(await c.request('pupil.now', {})).toEqual(castles);
});

it('is among what the Coach remembers, and can be forgotten there', async () => {
  const { app, c, tell } = await taught();
  await tell('Give check when you can');
  await tell('Castle');
  const { talks } = await c.request('coach.remembered', {});
  expect(talks.map((t) => t.said).sort()).toEqual(['Castle', 'Give check when you can']);
  const left = await c.request('coach.forget', { talk: talks.find((t) => t.said === 'Castle')!.id });
  expect(left.talks.map((t) => t.said)).toEqual(['Give check when you can']);
  expect(await c.request('pupil.now', {})).toBeNull();
  expect(pupilLines(app.app.context)).toEqual([expect.stringContaining('Give check when you can')]);
  await c.request('coach.forget', { talk: 'all' });
  expect(pupilLines(app.app.context)).toEqual([]);
});

it('tells a fork from a piece that attacks two guarded ones', async () => {
  // 4. Nxf7 attacks queen and rook, but the king takes the knight. In the other game 4. Nxc7+ attacks king and rook, and nobody can take it.
  const { turns: [taken, stands] } = await PupilTurns.read([
    { game: 'e2e4 e7e5 g1f3 b8c6 f3g5 h7h6', moves: 'g5f7:0', plays: 'g5f7' },
    { game: 'e2e4 e7e5 b1c3 d8h4 c3d5 a7a6', moves: 'd5c7:0', plays: 'd5c7' },
  ]);
  expect(taken!.plays.row).toMatchObject({ attacks_count: 2, forks: 0 });
  expect(stands!.plays.row).toMatchObject({ attacks_count: 1, forks: 1 });
});

it('tries it on their own games first: a turn they played well and by their rule would not have', async () => {
  const { app, c, tell } = await taught();
  const { game } = await c.request('games.importPgn', { pgn: '[White "Me"]\n[Black "Rival"]\n[Result "1-0"]\n\n1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. c3 Nf6 5. d4 exd4 6. cxd4 Bb4+ 7. Nc3 1-0', playerSide: 'white' });
  // 5. d4 was fine. 5. Bxf7+ throws the bishop away.
  app.app.db.prepare("INSERT INTO game_turns (game_id, turns, ideas) VALUES (?, '[[9,0,0,0]]', '[]')").run(game.id);
  const first = await tell('Give check when you can');
  expect(first.wrong).toMatchObject({ game: { id: game.id, ply: 9, against: 'Rival' }, good: { san: 'd4' }, bad: { move: { san: 'Bxf7+' } } });
  const second = await tell('not when you lose something', first.said);
  expect(second.again).toMatchObject({ san: 'd4', went: 'well' });
  // It was their only one.
  expect(second.wrong?.game).toBeUndefined();
});
