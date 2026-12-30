import { expect, it } from 'vitest';
import { INITIAL_FEN, playLine } from '@chess-coach/shared/chess';
import { THIS_AGAIN } from '@chess-coach/shared/coach/types';
import type { FakeClock } from '../src/clock.ts';
import { MAX_LOGGED_CALLS } from '../src/coach/service.ts';
import { ANOTHER } from '@chess-coach/shared/coach/types';
import { forget, remembered, toldLines } from '../src/told.ts';
import { client, instance } from './helpers.ts';

it('reminds the Coach in a new conversation of what it told the Player before, and how many games they have played since', async () => {
  const app = await instance();
  const c = await client(app);
  app.app.db.prepare("UPDATE games SET source = 'pgn', played_at = '2025-12-01T12:00:00.000Z' WHERE id = 1").run();
  const { db, clock } = app.app.context;
  const ask = async (question: string, threadId: string) => {
    const { text } = await c.request('coach.ask', { job: 'about-player', fen: INITIAL_FEN, recentMoves: [], question, threadId });
    return { text, told: app.coach.lastBrief!.told };
  };
  app.coach.script({ kind: 'reply', reply: { text: 'Look for queen checks.' } });
  expect((await ask('What should I work on?', 'monday')).told).toBeUndefined();
  // The conversation itself is in the summary.
  expect((await ask('And in the opening?', 'monday')).told).toBeUndefined();
  expect((await ask('Did I do it?', 'later')).told!.at(-1)).toBe('Today, they asked: “What should I work on?” You said: “Look for queen checks.” They have played no game since.');
  (clock as FakeClock).advance(2 * 86_400_000);
  db.prepare('UPDATE games SET played_at = ? WHERE id = 1').run(new Date(clock.now().getTime() - 60_000).toISOString());
  const { told } = await ask('Did I do it?', 'wednesday');
  expect(told).toHaveLength(3);
  expect(told![0]).toMatch(/^\w+day \d+ \w+, they asked: .* Games since: 1 \(1 at 6\+3\)\. They lost on time in 0\./);
  // The same counts for each answer of that evening are said once.
  expect(told!.at(-1)).toMatch(/^\w+day \d+ \w+, they asked: .* The same games since\.$/);
  // Of what is older it hears in short: it denied having said something that the Player had read two days before.
  const older = (await ask('What did you say on Monday?', 'thursday')).told!;
  expect(older).toHaveLength(4);
  expect(older.at(-1)).toMatch(/^In short: \w+day \d+ \w+, they asked: “What should I work on\?” You said: “Look for queen checks\.”$/);
});

it('still knows what it told the Player after hundreds of calls for other things', async () => {
  const app = await instance();
  const c = await client(app);
  const { db } = app.app;
  db.prepare("UPDATE games SET source = 'pgn' WHERE id = 1").run();
  const ask = (job: 'about-player' | 'why', question: string) => c.request('coach.ask', { job, fen: INITIAL_FEN, recentMoves: [], question });
  await ask('about-player', 'What should I work on?');
  const other = db.prepare("INSERT INTO coach_calls (coach, job, model, brief, at) VALUES ('fake', 'lesson-turn', 'fake', '{}', '2026-01-01')");
  for (let i = 0; i < MAX_LOGGED_CALLS; i++) other.run();
  await ask('why', 'What is the plan?');
  expect(toldLines(app.app.context, [])).toEqual([expect.stringContaining('What should I work on?')]);
  expect(db.prepare('SELECT job, COUNT(*) AS n FROM coach_calls GROUP BY job ORDER BY job').all()).toEqual([{ job: 'about-player', n: 1 }, { job: 'lesson-turn', n: MAX_LOGGED_CALLS - 1 }, { job: 'why', n: 1 }]);
});

it('doesn’t remind the Coach of what it said while it was told something they have taken back', async () => {
  const app = await instance();
  const c = await client(app);
  const ask = (question: string, threadId: string) => c.request('coach.ask', { job: 'about-player', fen: INITIAL_FEN, recentMoves: [], question, threadId });
  await c.request('settings.update', { corrections: ['I play on the train', 'I am 12'] });
  await ask('Why do I lose on time?', 'a');
  expect(toldLines(app.app.context, [])).toHaveLength(1);
  await c.request('settings.update', { corrections: ['I am 12'] });
  expect(toldLines(app.app.context, [])).toEqual([]);
  await ask('And now?', 'b');
  expect(toldLines(app.app.context, [])).toEqual([expect.stringContaining('And now?')]);
});

it('reminds the Coach of an answer with a move that it found by looking through the games', async () => {
  const app = await instance({ seed: 'empty' });
  const { context, db } = app.app;
  db.prepare("INSERT INTO coach_calls (coach, job, model, brief, raw_reply, at) VALUES ('fake', 'about-player', 'opus', ?, ?, '2025-12-31T12:00:00.000Z')")
    .run(JSON.stringify({ question: 'And in October?', lately: ['Monday, White, Pirc Defense. 16. Bg5? h6 attacks the bishop.'] }), JSON.stringify({ text: 'In October you lost with 21. Bg5.' }));
  expect(toldLines(context, [])).toEqual([expect.stringContaining('You said: “In October you lost with 21. Bg5.”')]);
});

it('doesn’t show an answer with a move of no game, and doesn’t take it for what it told the Player', async () => {
  const app = await instance();
  const c = await client(app);
  app.app.db.prepare("UPDATE games SET source = 'pgn' WHERE id = 1").run();
  const ask = (question: string, text: string) => {
    app.coach.script({ kind: 'reply', reply: { text } });
    return c.request('coach.ask', { job: 'about-player', fen: INITIAL_FEN, recentMoves: [], question, threadId: 'one' });
  };
  await expect(ask('What do I repeat?', 'You keep playing 21. Bg5.')).rejects.toThrow('The Coach named 21. Bg5, a move it saw in none of your games, so its answer isn’t shown. Try asking again.');
  expect(toldLines(app.app.context, [])).toEqual([]);
  // One that was played isn't made up, though nothing the Coach was given has it.
  const { moves } = app.app.db.prepare('SELECT moves FROM games WHERE id = 1').get() as { moves: string };
  const { san } = playLine(INITIAL_FEN, moves.split(' ')).at(20)!;
  expect((await ask('What did I play?', `You played 11. ${san}.`)).text).toContain(san);
  // Asked about by the Player, it can be denied.
  expect((await ask('Did I play 21.Bg5?', 'No, 21. Bg5 is in none of them.')).text).toContain('21. Bg5');
});

it('reminds the Coach of it too when the Player types a question in a Review, and not when nothing was typed', async () => {
  const app = await instance();
  const c = await client(app);
  app.app.db.prepare("UPDATE games SET source = 'pgn' WHERE id = 1").run();
  await c.request('coach.ask', { job: 'about-player', fen: INITIAL_FEN, recentMoves: [], question: 'What should I work on?' });
  const why = async (question?: string) => {
    await c.request('coach.ask', { job: 'why', fen: INITIAL_FEN, recentMoves: [], playerSide: 'white', gameId: 1, moveUci: 'e2e4', ...(question ? { question } : {}) });
    return app.coach.lastBrief!.told;
  };
  expect(await why('Did I do that again?')).toHaveLength(1);
  expect(await why()).toBeUndefined();
});

/** 100 `games` before the Coach said something and `since` after it. In each, the Player leaves something to be taken as often as `left` says, always at move 20. `bullet`: which of those since then were. */
async function season(before: (i: number) => boolean, since: number, left: (i: number) => boolean, games = 100, bullet: (i: number) => boolean = () => false) {
  const { app } = await instance({ seed: 'empty' });
  const { db, context } = app;
  db.prepare("UPDATE profile SET rating = 1500, rating_site = 'lichess', rating_username = 'Us'").run();
  const game = db.prepare(`INSERT INTO games (kind, source, source_id, pgn, start_fen, moves, white, black, player_side, result, opening, played_at, imported_at)
    VALUES ('imported', 'pgn', ?, ?, ?, 'e2e4', 'Us', 'Them', 'white', '1-0', '', ?, '2025-12-31')`);
  const looked = db.prepare("INSERT INTO game_turns (game_id, turns, ideas) VALUES (?, ?, '[]')");
  const now = context.clock.now().getTime();
  const play = (id: string, at: number, wrong: boolean, clock = 600) => looked.run(game.run(id, `[Site "https://lichess.org/x"]\n[TimeControl "${clock}+0"]\n\n1. e4 *`, INITIAL_FEN, new Date(at).toISOString()).lastInsertRowid, JSON.stringify([[39, 0, wrong ? 0.3 : 0, Number(wrong)]]));
  for (let i = 0; i < games; i++) play(`b${i}`, now - 86_400_000 * (10 + i), before(i));
  for (let i = 0; i < since; i++) play(`s${i}`, now - 60_000 * (i + 1), left(i), bullet(i) ? 60 : 600);
  db.prepare("INSERT INTO coach_calls (coach, job, model, brief, raw_reply, at) VALUES ('fake', 'about-player', 'opus', ?, ?, ?)")
    .run(JSON.stringify({ question: 'What now?' }), JSON.stringify({ text: 'Keep your pieces safe.' }), new Date(now - 86_400_000 * 5).toISOString());
  return toldLines(context, [])[0];
}

it('counts the games they resigned too early since then, of those it knows the end of', async () => {
  const { app } = await instance({ seed: 'empty' });
  const { db, context } = app;
  db.prepare("UPDATE profile SET rating = 1500, rating_site = 'lichess', rating_username = 'Us'").run();
  const now = context.clock.now().getTime();
  const add = (id: string, at: number, how: string, ended: number) => {
    const game = db.prepare(`INSERT INTO games (kind, source, source_id, pgn, start_fen, moves, white, black, player_side, result, opening, played_at, imported_at)
      VALUES ('imported', 'pgn', ?, ?, ?, 'e2e4', 'Us', 'Them', 'white', '0-1', '', ?, '2025-12-31')`).run(id, `[Site "https://lichess.org/x"]\n[TimeControl "600+0"]\n[Termination "${how}"]\n\n1. e4 0-1`, INITIAL_FEN, new Date(at).toISOString());
    db.prepare("INSERT INTO game_turns (game_id, turns, ideas, ended) VALUES (?, '[]', '[]', ?)").run(game.lastInsertRowid, ended);
  };
  for (let i = 0; i < 40; i++) add(`b${i}`, now - 86_400_000 * (10 + i), 'Normal', i % 2 ? -200 : -900);
  // Lost by then, in time trouble, and too early.
  add('s1', now - 60_000, 'Normal', -900);
  add('s2', now - 120_000, 'Time forfeit', -200);
  add('s3', now - 180_000, 'Normal', -200);
  db.prepare("INSERT INTO coach_calls (coach, job, model, brief, raw_reply, at) VALUES ('fake', 'about-player', 'opus', ?, ?, ?)")
    .run(JSON.stringify({ question: 'What now?' }), JSON.stringify({ text: 'Play on.' }), new Date(now - 86_400_000 * 5).toISOString());
  expect(toldLines(context, [])[0]).toContain("resigned when it wasn't lost yet in 1 (before: 50 in 100 games)");
});

it('counts what went wrong since, and calls it a change only when luck can’t be it', async () => {
  const often = (i: number) => i % 10 < 7;
  // Three games without it happen by luck one time in 37.
  expect(await season(often, 3, () => false)).toContain('Games since: 3 (3 at 10+0). They lost on time in 0 (before: 0 in 100 games). In the 3 looked through, they left something to be taken in 0 (before: 70 in 100 games), went wrong in the first ten moves in 0 (before: 0 in 100 games)');
  expect(await season(often, 40, (i) => i % 10 < 3)).toContain('left something to be taken in 12 (before: 70 in 100 games, clearly fewer)');
  expect(await season((i) => i % 10 < 3, 40, often)).toContain('left something to be taken in 28 (before: 30 in 100 games, clearly more)');
  expect(await season(often, 40, (i) => i % 10 < 6)).toContain('left something to be taken in 24 (before: 70 in 100 games)');
  // One game says nothing about before.
  expect(await season(often, 3, often, 1)).toContain('left something to be taken in 3, went wrong');
});

it('takes no evening of bullet for a change', async () => {
  const often = (i: number) => i % 10 < 3;
  expect(await season(often, 40, (i) => i % 2 === 0 || often(i), 100, (i) => i % 2 === 0)).toContain('Games since: 40 (20 at 1+0, 20 at 10+0). They lost on time in 0 (before: 0 in 100 games), bullet left out. In the 20 looked through, bullet left out, they left something to be taken in 4 (before: 30 in 100 games)');
  // With nothing but bullet since, there is none before to hold it against.
  expect(await season(often, 40, () => true, 100, () => true)).toContain('In the 40 looked through, they left something to be taken in 40, went');
});

it('comes back to advice it gave under a move, with what they played since, and not to what it said of the move alone', async () => {
  const app = await instance();
  const c = await client(app);
  const { db, clock } = app.app.context;
  db.prepare("UPDATE games SET source = 'pgn', played_at = '2025-12-01T12:00:00.000Z' WHERE id = 1").run();
  const why = async (question: string, text: string, start?: string, threadId?: string) => {
    app.coach.script({ kind: 'reply', reply: { text, ...(start ? { start } : {}) } });
    await c.request('coach.ask', { job: 'why', fen: INITIAL_FEN, recentMoves: [], playerSide: 'white', gameId: 1, moveUci: 'e2e4', question, ...(threadId ? { threadId } : {}) });
    return app.coach.lastBrief!;
  };
  await why('Why is this bad?', 'It leaves the pawn.');
  await why('Can I try that again?', 'Yes, from here.', THIS_AGAIN);
  await why('How do I stop running out of time?', 'Try games with extra seconds.', 'Keep in mind: Don’t run out of time', 'one');
  // In the same conversation it is in the summary.
  const next = await why('Really?', 'Yes.', undefined, 'one');
  expect(next.told).toBeUndefined();
  expect(next.summary).toContain('extra seconds');
  (clock as FakeClock).advance(3 * 86_400_000);
  db.prepare('UPDATE games SET played_at = ? WHERE id = 1').run(new Date(clock.now().getTime() - 60_000).toISOString());
  const { told } = await why('I ran out of time again', 'You did.');
  expect(told).toEqual([expect.stringMatching(/^\w+day \d+ \w+, they asked about 1\. e4: “How do I stop running out of time\?” You said: “Try games with extra seconds\.” Games since: 1 \(1 at 6\+3\)\./)]);
  // The Player sees it where they see what else the Coach remembers, and can take it out.
  const { talks } = await c.request('coach.remembered', {});
  expect(talks).toMatchObject([{ said: 'How do I stop running out of time?', about: '1. e4', answer: 'Try games with extra seconds.' }]);
  await c.request('coach.forget', { talk: talks[0]!.id });
  expect((await why('And now?', 'Fine.')).told).toBeUndefined();
});

it('keeps each “Another one” with the topic it went on from, and forgets it with that', async () => {
  const app = await instance({ seed: 'empty' });
  const { context, db } = app.app;
  const call = db.prepare("INSERT INTO coach_calls (coach, job, model, brief, raw_reply, at) VALUES ('fake', 'about-player', 'opus', ?, ?, '2025-12-31T12:00:00.000Z')");
  for (const [question, text] of [['Teach me forks', 'From Monday.'], [ANOTHER, 'From Tuesday.'], [ANOTHER, 'From Friday.'], ['Am I better?', 'Yes.']] as const) call.run(JSON.stringify({ question }), JSON.stringify({ text }));
  expect(remembered(db).map((t) => t.said)).toEqual(['Am I better?', 'Teach me forks']);
  expect(toldLines(context, [])[1]).toContain('they asked: “Teach me forks” You said: “From Monday.” Then, each time they asked for another one: “From Tuesday.” “From Friday.”');
  forget(context, remembered(db)[1]!.id);
  expect(db.prepare('SELECT count(*) AS n FROM coach_calls WHERE raw_reply IS NOT NULL').get()).toEqual({ n: 1 });
});

it('still shows an “Another one” whose topic is gone, to be forgotten too', async () => {
  const app = await instance({ seed: 'empty' });
  const { context, db } = app.app;
  const call = db.prepare("INSERT INTO coach_calls (coach, job, model, brief, raw_reply, at) VALUES ('fake', 'about-player', 'opus', ?, ?, '2025-12-31T12:00:00.000Z')");
  for (const text of ['From Tuesday.', 'From Friday.']) call.run(JSON.stringify({ question: ANOTHER }), JSON.stringify({ text }));
  expect(remembered(db).map((t) => t.answer)).toEqual(['From Tuesday.']);
  forget(context, 'all');
  expect(db.prepare('SELECT count(*) AS n FROM coach_calls WHERE raw_reply IS NOT NULL').get()).toEqual({ n: 0 });
});
