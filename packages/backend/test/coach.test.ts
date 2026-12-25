// The Coach port through the protocol seam.
import { describe, expect, it } from 'vitest';
import type { Options, query } from '@anthropic-ai/claude-agent-sdk';
import type { CoachRequest } from '@chess-coach/shared/coach/types';
import { BRIEF_BUDGET, MAX_KEY_IDEA, MAX_LEARNING_GOAL, type Brief } from '@chess-coach/shared/coach/brief';
import { LESSON_FALLBACK } from '@chess-coach/shared/coach/guard';
import { candidatesFrom, gradeFromAnalyses } from '@chess-coach/shared/analysis';
import { playSan } from '@chess-coach/shared/chess';
import { formatScore } from '@chess-coach/shared/grader';
import { scoreAfterPly } from '@chess-coach/shared/position-score';
import { RATING_FOR_LEVEL } from '@chess-coach/shared/opponent';
import { winningChancesFor } from '@chess-coach/shared/winning-chances';
// The bar's own function on the Board and in Engine Games, so the test compares with the screen.
import { scoreFromAnalysis } from '../../web/src/lib/position-score.ts';
import { createNodeEngine } from '../src/engine/node-engine.ts';
import { userPrompt } from '../src/coach/prompts.ts';
import { VERIFY_ENGINE } from '../src/verify/instance.ts';
import { CoachLimitError, type CoachPort } from '../src/coach/port.ts';
import { CoachRouter } from '../src/coach/router.ts';
import { RealCoach } from '../src/coach/real.ts';
import { client, instance, rows, reviewed } from './helpers.ts';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

/** A Why Question about 1. e4, as a client sends it: the position and the move, no Engine facts. */
function whyAsk(): CoachRequest {
  return { job: 'why', fen: START, recentMoves: [], moveUci: 'e2e4', question: 'Why e4?' };
}

const CASUAL = RATING_FOR_LEVEL.casual;
/** What the Winning Chances bar on the Board shows in a position, from the Engine at verify mode's settings, which the browser shares. */
async function barAt(fen: string, side: 'white' | 'black' = 'white', form: 'text' | 'short' = 'text'): Promise<string> {
  barEngine ??= createNodeEngine();
  const shown = scoreFromAnalysis(fen, await (await barEngine).analyse(fen, { depth: VERIFY_ENGINE.depth, multiPv: VERIFY_ENGINE.multiPv }));
  if (!shown) throw new Error('the Engine found no line');
  return winningChancesFor(shown.score, shown.pov, side, { rating: CASUAL })[form];
}

/** The bar's numbers without its label, as the brief carries them (#32). */
const numbersAt = (fen: string) => barAt(fen, 'white', 'short');
let barEngine: ReturnType<typeof createNodeEngine> | undefined;

/** The desktop Engine's own facts for 1. e4, from Node Stockfish at the verify depth. */
async function engineFacts() {
  const engine = await createNodeEngine();
  const { depth, multiPv } = VERIFY_ENGINE;
  const before = await engine.analyse(START, { depth, multiPv });
  const after = await engine.analyse('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1', { depth, multiPv });
  return { move: gradeFromAnalyses(1, 'e2e4', before, after), replies: candidatesFrom(after) };
}

describe('the Coach port', () => {
  it('streams the reply and strips a move the Engine never suggested before it reaches the client', async () => {
    const app = await instance();
    const c = await client(app);
    app.coach.script({ kind: 'reply', reply: { text: 'Push the h-pawn.', arrows: [{ uci: 'h2h4', brush: 'red' }, { uci: 'e2e4', brush: 'red' }] } });
    const deltas: string[] = [];
    const reply = await c.request('coach.ask', whyAsk(), (t) => deltas.push(t));
    expect(deltas.join('')).toBe('Push the h-pawn.');
    expect(reply.arrows.map((a) => a.from + a.to)).toEqual(['e2e4']);
    expect(reply.stripped).toBe(1);
    // Without the guard the move would have gone through: the Coach really sent it.
    const [call] = rows<{ raw_reply: string; stripped: string }>(app, 'SELECT raw_reply, stripped FROM coach_calls');
    expect(JSON.parse(call?.raw_reply ?? '{}').arrows).toContainEqual({ uci: 'h2h4', brush: 'red' });
    expect(JSON.parse(call?.stripped ?? '[]')).toHaveLength(1);
  });

  it('shows a Why answer sentence by sentence, and never takes back what it showed', async () => {
    const app = await instance();
    const c = await client(app);
    const text = 'It hangs a pawn. After 1… e5 Black is fine! Play 1. Nf3 instead.';
    app.coach.script({ kind: 'reply', reply: { text } });
    const deltas: string[] = [];
    expect((await c.request('coach.ask', whyAsk(), (t) => t && deltas.push(t))).text).toBe(text);
    expect(deltas).toEqual(['It hangs a pawn.', ' After 1… e5 Black is fine!', ' Play 1. Nf3 instead.']);
  });

  it.each([
    ['its instructions leak into it', { text: 'It hangs a pawn here. So {"job": "why"} it was bad. Yes.' }, ['It hangs a pawn here.']],
    ['they are at its start', { text: 'Brief: here. It hangs a pawn. Yes.' }, []],
  ])('shows nothing more of a Why answer once %s', async (_, reply, seen) => {
    const app = await instance();
    const c = await client(app);
    app.coach.script({ kind: 'reply', reply });
    const deltas: string[] = [];
    await expect(c.request('coach.ask', whyAsk(), (t) => t && deltas.push(t))).rejects.toMatchObject({ code: 'coach-error' });
    expect(deltas).toEqual(seen);
  });

  it('keeps a wrong Lesson move’s answer back until all of it is checked', async () => {
    const app = await instance();
    const c = await client(app);
    app.coach.script({ kind: 'reply', reply: { text: 'That loosens your king. The Lesson plays b4 here.' } });
    const deltas: string[] = [];
    const lesson = { opening: 'Italian Game', notes: '', isLessonMove: false, answer: 'b2b4' };
    await c.request('coach.ask', { job: 'lesson-turn', fen: START, recentMoves: [], playerSide: 'white', moveUci: 'g2g4', lesson }, (t) => t && deltas.push(t));
    expect(deltas).toEqual([LESSON_FALLBACK]);
  });

  it('records the brief the backend sent, within budget', async () => {
    const app = await instance();
    const c = await client(app);
    await c.request('coach.ask', whyAsk());
    const [call] = rows<{ brief: string; job: string; model: string; coach: string }>(app, 'SELECT * FROM coach_calls');
    expect(call).toMatchObject({ job: 'why', model: 'opus', coach: 'fake' });
    expect(call?.brief.length).toBeLessThanOrEqual(BRIEF_BUDGET);
    const brief = JSON.parse(call?.brief ?? '{}');
    expect(brief).toMatchObject({ job: 'why', level: 'casual', fen: START, question: 'Why e4?', move: { san: 'e4' } });
    expect(brief).not.toHaveProperty('evaluation');
    expect(app.coach.lastBrief).toEqual(brief);
  });

  it('says whose turn it is when the last move was the opponent\'s, so "What should I do here?" is about the Player\'s next move', async () => {
    const app = await instance();
    const c = await client(app);
    const told = async (more: Partial<CoachRequest>) => {
      await c.request('coach.ask', { ...whyAsk(), question: 'What should I do here?', ...more });
      return /The board now shows.*/.exec(userPrompt(app.coach.lastBrief!))?.[0];
    };
    expect(await told({ playerSide: 'black' })).toBe('The board now shows the position after e4, the opponent\'s move, and it is the Player\'s turn, with Black. If they ask what to do now, answer with one of the "replies". If they ask about e4 or what was better, answer about White\'s move: e4 and the "candidates".');
    // On the Board nobody has a side, and a friend's Player is never "the Player" (#33).
    const neither = 'The board now shows the position after e4, and it is Black\'s turn. If they ask what to do now, answer with one of the "replies". If they ask about e4 or what was better, answer about White\'s move: e4 and the "candidates".';
    expect(await told({ playerSide: undefined })).toBe(neither);
    // The Player's own move: they ask what they should have played.
    expect(await told({ playerSide: 'white' })).toBeUndefined();
    expect(await told({ playerSide: 'black', question: undefined })).toBeUndefined();
    // After mate there is nothing left to do.
    expect(await told({ fen: 'rnbqkbnr/pppp1ppp/8/4p3/6P1/5P2/PPPPP2P/RNBQKBNR b KQkq - 0 2', recentMoves: ['f3', 'e5', 'g4'], moveUci: 'd8h4', playerSide: 'white' })).toBeUndefined();
    const brief = app.coach.lastBrief!;
    expect(userPrompt({ ...brief, replies: brief.candidates, ownGame: false })).toMatch(/after Qh4#, and it is White's turn\./);
  });

  it('tells the Coach which move each of the last four answers was about, and the last one nearly whole', async () => {
    const app = await instance();
    const c = await client(app);
    const long = (n: number) => `Answer ${n}. ${'word '.repeat(60)}End ${n}.`;
    const ask = (question: string, more: Partial<CoachRequest> = {}) => c.request('coach.ask', { ...whyAsk(), threadId: 'one', question, ...more });
    for (const n of [1, 2, 3, 4]) {
      app.coach.script({ kind: 'reply', reply: { text: long(n), arrows: [] } });
      await ask(`Question ${n}?`);
    }
    const reply = playSan(START, 'e4')!;
    app.coach.script({ kind: 'reply', reply: { text: long(5), arrows: [] } });
    await ask('And my reply?', { fen: reply.fenAfter, recentMoves: ['e4'], moveUci: 'c7c5' });
    await ask('Back to the first move.');
    const briefs = rows<{ brief: string }>(app, 'SELECT brief FROM coach_calls ORDER BY id').map((r) => JSON.parse(r.brief) as Brief);
    expect(briefs.map((b) => userPrompt(b).includes('This is a follow-up'))).toEqual([false, true, true, true, true, true]);
    const summaries = briefs.map((b) => b.summary);
    expect(summaries[0]).toBeUndefined();
    const parts = summaries.at(-1)!.split(' | ');
    expect(parts.map((p) => p.slice(0, 40))).toEqual([
      ...[2, 3, 4].map((n) => `About 1. e4: Player asked: Question ${n}? Coach said`.slice(0, 40)),
      'About 1… c5: Player asked: And my reply?',
    ]);
    expect(parts.map((p) => /End \d/.test(p))).toEqual([false, false, false, true]);
  });

  it('quotes the Board’s Winning Chances bar either side of the move: the Engine’s best line in each position', async () => {
    const app = await instance();
    const c = await client(app);
    // A Why Question about 3. Bc4, as the Board sends it: the position, the move and no side.
    const before = 'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3';
    const bc4 = playSan(before, 'Bc4');
    if (!bc4) throw new Error('bad fixture');
    await c.request('coach.ask', { job: 'why', fen: before, recentMoves: ['e4', 'e5', 'Nf3', 'Nc6'], moveUci: bc4.uci, question: 'How did my winning chances change?' });
    const [call] = rows<{ brief: string; raw_reply: string }>(app, 'SELECT brief, raw_reply FROM coach_calls');
    expect(JSON.parse(call?.brief ?? '{}').winningChances).toEqual({ side: 'white', before: await numbersAt(before), after: await numbersAt(bc4.fenAfter) });
    // The fake Coach repeats them, so journeys show what the real Coach is told.
    expect(JSON.parse(call?.raw_reply ?? '{}').text).toContain(`After it, ${await barAt(bc4.fenAfter)}.`);
  });

  it('quotes White’s Winning Chances for a Black move asked about on the Board, as its bar names them (#52)', async () => {
    const app = await instance();
    const c = await client(app);
    // 1… e5, as the Board sends it: the position, the move, no Player's side, and the bar's side.
    const before = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';
    const e5 = playSan(before, 'e5');
    if (!e5) throw new Error('bad fixture');
    await c.request('coach.ask', { job: 'why', fen: before, recentMoves: ['e4'], moveUci: e5.uci, question: 'How did my winning chances change?', chancesSide: 'white' });
    // A side that isn't one is dropped, so the brief falls back to the side to move.
    await c.request('coach.ask', { job: 'why', fen: before, recentMoves: ['e4'], moveUci: e5.uci, question: 'How did my winning chances change?', chancesSide: 'purple' as 'white' });
    const [board, odd] = rows<{ brief: string; raw_reply: string }>(app, 'SELECT brief, raw_reply FROM coach_calls ORDER BY id');
    const brief = JSON.parse(board?.brief ?? '{}');
    expect(brief.winningChances).toEqual({ side: 'white', before: await numbersAt(before), after: await numbersAt(e5.fenAfter) });
    expect(brief).not.toHaveProperty('playerSide');
    expect(JSON.parse(board?.raw_reply ?? '{}').text).toContain(`Before it, ${await barAt(before)}.`);
    expect(JSON.parse(odd?.brief ?? '{}').winningChances.side).toBe('black');
  });

  it('quotes the bar’s Winning Chances and mate count after a move that was among the Engine’s lines', async () => {
    const app = await instance();
    const c = await client(app);
    // Board positions from the user-driven review (u6): before the fix the brief counted a mate from
    // the search before the move, one move or more longer than the bar.
    const cases = [
      { fen: 'r1bq3r/p1nppkbp/1p3ppn/2pP3P/4PP1N/8/PPP1B1P1/RNBQK2R w KQ - 5 10', san: 'd6', bar: 'White’s winning chances: 67%' },
      { fen: 'r1b2bR1/p2pk2p/1p3pP1/3QP3/2p1P1nN/8/PPP1B1P1/RNB1K2R w KQ - 1 17', san: 'Qd6+', bar: 'White mates in 1' },
      { fen: 'r1b2bR1/p2pk2p/1p3pP1/3QP3/2p1P1nN/8/PPP1B1P1/RNB1K2R w KQ - 1 17', san: 'exf6+', bar: 'White mates in 5' },
      // The Back-rank mate Lesson's third decision, set up on the Board, where the bar shows.
      { fen: 'r5k1/p4ppp/qp6/8/8/1P1R4/P1B2PPP/3R2K1 w - - 0 3', san: 'Rd8+', bar: 'White mates in 1' },
    ];
    for (const { fen, san } of cases) {
      const played = playSan(fen, san);
      if (!played) throw new Error(`${san} is not legal`);
      await c.request('coach.ask', { job: 'why', fen, recentMoves: [], moveUci: played.uci, question: 'How did my winning chances change?' });
    }
    const said = rows<{ brief: string }>(app, 'SELECT brief FROM coach_calls ORDER BY id').map((r) => JSON.parse(r.brief).winningChances?.after);
    const shown = await Promise.all(cases.map(async ({ fen, san }) => barAt(playSan(fen, san)?.fenAfter ?? '')));
    expect(shown).toEqual(cases.map((x) => x.bar));
    expect(said).toEqual(await Promise.all(cases.map(async ({ fen, san }) => numbersAt(playSan(fen, san)?.fenAfter ?? ''))));
  });

  it('leaves Winning Chances out where the screen hides the bar: Lesson turns, and Why Questions in a Lesson or a Puzzle', async () => {
    const app = await instance();
    const c = await client(app);
    const fen = 'r5k1/p4ppp/qp6/8/8/1P1R4/P1B2PPP/3R2K1 w - - 0 3';
    const rd8 = playSan(fen, 'Rd8+');
    if (!rd8) throw new Error('bad fixture');
    const lesson = { opening: 'Back-rank mate', notes: '' };
    await c.request('coach.ask', { job: 'lesson-turn', fen, recentMoves: [], playerSide: 'white', moveUci: rd8.uci, lesson });
    await c.request('coach.ask', { job: 'why', fen, recentMoves: [], playerSide: 'white', moveUci: rd8.uci, question: 'How did my winning chances change?', hideWinningChances: true });
    // The same Why Question on the Board, which shows the bar, still carries them.
    await c.request('coach.ask', { job: 'why', fen, recentMoves: [], playerSide: 'white', moveUci: rd8.uci, question: 'How did my winning chances change?' });
    const briefs = rows<{ job: string; brief: string; raw_reply: string }>(app, 'SELECT job, brief, raw_reply FROM coach_calls ORDER BY id');
    expect(briefs.map((r) => [r.job, JSON.parse(r.brief).winningChances])).toEqual([
      ['lesson-turn', undefined],
      ['why', undefined],
      ['why', { side: 'white', before: 'White mates in 2', after: 'White mates in 1' }],
    ]);
    for (const r of briefs.slice(0, 2)) expect(JSON.parse(r.raw_reply).text).not.toMatch(/winning chances|mates in/);
  });

  it('quotes the Review’s Winning Chances from its graded moves, in each key moment and in a Why Question asked from the Review', async () => {
    const app = await instance();
    const c = await client(app);
    const game = await c.request('games.get', { gameId: 1 });
    const review = await reviewed(c, 1);
    // What the key-moment card and the bar show either side of the move (Review.svelte).
    const card = (ply: number) => {
      const [best, after] = [review.moves[ply - 1]?.candidates[0], scoreAfterPly(review.moves, ply)];
      if (!best || !after) throw new Error(`no score around ply ${ply}`);
      return { side: game.playerSide, before: winningChancesFor(best.score, after.pov, game.playerSide, { rating: CASUAL }).short, after: winningChancesFor(after.score, after.pov, game.playerSide, { rating: CASUAL, before: after.before }).short };
    };
    const briefs = (job: string) => rows<{ brief: string }>(app, 'SELECT brief FROM coach_calls WHERE job = ? ORDER BY id', job).map((r) => JSON.parse(r.brief).winningChances);
    expect(review.moments.length).toBeGreaterThan(0);
    expect(briefs('review-moment')).toEqual(review.moments.map((m) => card(m.ply)));
    // The Player selects each key moment's move, and two other moves the user-driven review (u6)
    // caught (3. Nf3 and 10. a3, whose numbers differed from the bar's), and asks why, as the
    // Review sends it.
    const plies = [...review.moments.map((m) => m.ply), 5, 19];
    expect([review.moves[4]?.san, review.moves[18]?.san]).toEqual(['Nf3', 'a3']);
    for (const ply of plies) {
      const move = review.moves[ply - 1];
      if (!move) throw new Error(`no graded move at ply ${ply}`);
      await c.request('coach.ask', {
        job: 'why',
        fen: move.fenBefore,
        recentMoves: review.moves.slice(0, ply - 1).map((x) => x.san),
        playerSide: game.playerSide,
        moveUci: move.uci,
        gameId: game.id,
        question: 'How did my winning chances change?',
      });
    }
    expect(briefs('why')).toEqual(plies.map(card));
  });

  it('runs each job on the model of the Coach quality chosen in Settings', async () => {
    const app = await instance();
    const c = await client(app);
    await c.request('settings.update', { quality: 'balanced' });
    const ask = whyAsk();
    await c.request('coach.ask', ask);
    await c.request('settings.update', { quality: 'thrifty' });
    await c.request('coach.ask', ask);
    expect(rows<{ job: string; model: string }>(app, 'SELECT job, model FROM coach_calls ORDER BY id')).toEqual([
      { job: 'why', model: 'sonnet' },
      { job: 'why', model: 'haiku' },
    ]);
    expect(app.coach.models).toEqual(['sonnet', 'haiku']);
  });

  it('reports a usage limit and an unavailable Coach in plain language', async () => {
    const app = await instance();
    const c = await client(app);
    const ask = whyAsk();
    app.coach.script({ kind: 'limit' });
    await expect(c.request('coach.ask', ask)).rejects.toMatchObject({ code: 'coach-limit' });
    expect(c.events.some((e) => e.kind === 'coach-status' && e.status.state === 'limit-reached')).toBe(true);
    await expect(c.request('coach.ask', ask)).rejects.toMatchObject({ code: 'coach-limit' });
    app.clock.advance(2 * 3_600_000);
    app.coach.script({ kind: 'unavailable' });
    await expect(c.request('coach.ask', ask)).rejects.toMatchObject({ code: 'coach-unavailable', message: expect.stringContaining('not logged in') });
  });

  it('builds the brief from the desktop Engine’s facts and ignores any a client sends', async () => {
    const app = await instance();
    const c = await client(app);
    const forged = {
      ...whyAsk(),
      question: 'How did my winning chances change?',
      move: { uci: 'e2e4', san: 'e4', grade: 'Blunder', playedScore: { cp: -900 } },
      candidates: [{ uci: 'h2h4', san: 'h4', score: { cp: 500 }, pv: ['h2h4'] }],
      replies: [{ uci: 'a7a5', san: 'a5', score: { cp: 0 }, pv: ['a7a5'] }],
      positionBefore: { score: { mate: 2 }, pov: 'white' },
      positionAfter: { score: { mate: 2 }, pov: 'white' },
      winningChances: { before: 'White’s winning chances: 99%' },
      threat: { side: 'black', uci: 'e7e5', san: 'e5', pv: ['e7e5'], score: { cp: 900 }, winLoss: 0.5 },
      asked: [{ uci: 'h2h4', san: 'h4', score: { cp: 500 }, pv: ['h2h4'] }],
    } as CoachRequest;
    app.coach.script({ kind: 'reply', reply: { text: 'h4 is best.', arrows: [{ uci: 'h2h4', brush: 'green' }] } });
    const reply = await c.request('coach.ask', forged);
    const facts = await engineFacts();
    const brief = app.coach.lastBrief;
    expect(brief?.move).toMatchObject({ uci: 'e2e4', grade: facts.move.grade });
    const briefCandidates = brief?.candidates.map((x) => x.uci) ?? [];
    const briefReplies = brief?.replies?.map((x) => x.uci) ?? [];
    expect(briefCandidates.length).toBeGreaterThan(1);
    expect(briefCandidates).toEqual(facts.move.candidates.map((x) => x.uci).slice(0, briefCandidates.length));
    expect(briefReplies).toEqual(facts.replies.map((x) => x.uci).slice(0, briefReplies.length));
    expect(brief?.candidates.map((x) => x.uci)).not.toContain('h2h4');
    expect(brief?.winningChances).toEqual({
      side: 'white',
      before: winningChancesFor(facts.move.candidates[0]?.score ?? { cp: 0 }, 'white', 'white', { rating: CASUAL }).short,
      after: winningChancesFor(facts.replies[0]?.score ?? { cp: 0 }, 'black', 'white', { rating: CASUAL }).short,
    });
    // The start position holds no threat for the desktop's Engine, whatever the client claims.
    expect(brief).not.toHaveProperty('threat');
    // The guard checks the Coach against the desktop's facts, so the forged move is stripped.
    expect(reply.arrows).toEqual([]);
  });

  it('tells the Coach the opponent’s threat from the desktop’s Engine, and none in a quiet position or in check', async () => {
    const app = await instance();
    const c = await client(app);
    // 1. e4 d5: Black threatens dxe4.
    const fen = 'rnbqkbnr/ppp1pppp/8/3p4/4P3/8/PPPP1PPP/RNBQKBNR w KQkq d6 0 2';
    const { threat } = await c.request('engine.threat', { fen });
    expect(threat).toMatchObject({ side: 'black', uci: 'd5e4', san: 'dxe4' });
    // A Why Question about the position: the threat as the Engine found it after a pass.
    const position = await c.request('coach.ask', { job: 'why', fen, recentMoves: ['e4', 'd5'], playerSide: 'white' });
    expect(app.coach.lastBrief?.threat).toEqual({ by: 'black', san: 'dxe4', uci: 'd5e4', line: expect.any(String) });
    // The fake Coach names it, so journeys show what the real Coach is told.
    expect(position.text).toContain('Watch out: Black threatens dxe4.');
    // 2. Nf3 does nothing about it: the Engine's best reply is still dxe4, and the brief says so.
    const nf3 = await c.request('coach.ask', { job: 'why', fen, recentMoves: ['e4', 'd5'], playerSide: 'white', moveUci: 'g1f3' });
    expect(app.coach.lastBrief?.replies?.[0]?.uci).toBe('d5e4');
    expect(app.coach.lastBrief?.threat).toMatchObject({ by: 'black', san: 'dxe4', uci: 'd5e4', ignored: true });
    expect(nf3.text).toContain('Nf3 leaves Black\'s threat dxe4 on.');

    // A quiet position: the start position's best "threat" is a free tempo, not a threat.
    await c.request('coach.ask', whyAsk());
    expect(app.coach.lastBrief).not.toHaveProperty('threat');
    // In check there is no threat to speak of: the side to move must answer the check.
    const check = 'rnbqkbnr/ppppp1pp/8/5p1Q/4P3/8/PPPP1PPP/RNB1KBNR b KQkq - 1 2';
    await c.request('coach.ask', { job: 'why', fen: check, recentMoves: ['e4', 'f5', 'Qh5+'] });
    expect(app.coach.lastBrief).not.toHaveProperty('threat');
  });

  it('tells the Coach what the key moves do', async () => {
    const app = await instance();
    const c = await client(app);
    // 1. e4 e5 2. Nf3 Nc6 3. Bc4 Nd4 4. Nxe5: Black's best reply Qg5 attacks the knight and the g2 pawn at once.
    const fen = 'r1bqkbnr/pppp1ppp/8/4p3/2BnP3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4';
    const ask = { fen, recentMoves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Nd4'], playerSide: 'white' as const, moveUci: 'f3e5' };
    await c.request('coach.ask', { job: 'why', ...ask });
    const why = app.coach.lastBrief;
    expect(why?.move?.does).toContain("takes Black's pawn on e5");
    expect(why?.candidates.slice(1).some((x) => x.does)).toBe(true);
  });

  it('grades and explains a move the Player’s Why Question names when the Engine didn’t list it, and lets the Coach show it', async () => {
    const app = await instance();
    const c = await client(app);
    // 1. e4 e5 2. Nf3 Nc6 3. Bc4 Nd4: the Player castled and asks about 4. Nxe5, which the Engine doesn't list.
    const fen = 'r1bqkbnr/pppp1ppp/8/4p3/2BnP3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4';
    const ask = { job: 'why' as const, fen, recentMoves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Nd4'], playerSide: 'white' as const, moveUci: 'e1g1' };
    const graded = await c.request('engine.grade', { fen, uci: 'f3e5' });
    const asked = {
      san: 'Nxe5',
      uci: 'f3e5',
      evaluation: formatScore(graded.move.playedScore),
      grade: graded.move.grade,
      line: expect.stringMatching(new RegExp(`^${graded.replies[0]?.san.replace('+', '\\+')} `)),
      does: expect.stringContaining("takes Black's pawn on e5"),
      asked: true,
    };
    const reply = await c.request('coach.ask', { ...ask, question: 'Why not Nxe5?' });
    const brief = app.coach.lastBrief;
    expect(brief?.move?.san).toBe('O-O');
    expect(brief?.candidates).toHaveLength(6);
    expect(brief?.candidates.slice(0, 5).every((x) => x.uci !== 'f3e5' && !x.asked)).toBe(true);
    expect(brief?.candidates[5]).toEqual(expect.objectContaining(asked));
    // The guard lets the Coach show it: the move now comes from the Engine.
    expect(reply.text).toContain(`You asked about Nxe5: it is graded ${graded.move.grade}. It takes Black's pawn on e5`);
    expect(reply.arrows).toContainEqual({ from: 'f3', to: 'e5', brush: 'red' });
    expect(reply.stripped).toBe(0);
    // The Coach draws only the move itself, not the Engine's reply to it.
    const lineMove = graded.replies[0]?.uci as string;
    app.coach.script({ kind: 'reply', reply: { text: 'Nxe5 runs into a strong reply.', arrows: [{ uci: 'f3e5', brush: 'blue' }, { uci: lineMove, brush: 'red' }] } });
    const shown = await c.request('coach.ask', { ...ask, question: '   Why not Nxe5?   ' });
    expect(shown).toMatchObject({ arrows: [{ from: 'f3', to: 'e5', brush: 'red' }], stripped: 1 });
    expect(app.coach.lastBrief?.question).toBe('Why not Nxe5?');
    // Asked about the position, with the move named among others in a sentence.
    await c.request('coach.ask', { ...ask, moveUci: undefined, question: 'I wanted to play Nxe5!? here, why is it bad?' });
    expect(app.coach.lastBrief?.candidates.find((x) => x.asked)).toEqual(expect.objectContaining(asked));
  });

  it('marks a named move the Engine already listed, and changes nothing for a move that isn’t legal or isn’t named', async () => {
    const app = await instance();
    const c = await client(app);
    const fen = 'r1bqkbnr/pppp1ppp/8/4p3/2BnP3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4';
    const ask = { job: 'why' as const, fen, recentMoves: [], playerSide: 'white' as const, moveUci: 'e1g1' };
    const briefFor = async (question: string, job: 'why' | 'lesson-turn' = 'why') => {
      const lesson = { opening: 'Italian Game', notes: '' };
      await c.request('coach.ask', { ...ask, job, question, ...(job === 'lesson-turn' ? { lesson } : {}) });
      if (!app.coach.lastBrief) throw new Error('no Coach call');
      // What the board shows on the named squares comes with each question, and isn't meant here.
      const { question: _q, board: _board, ...brief } = app.coach.lastBrief;
      return brief;
    };
    const plain = await briefFor('Why?');
    // c3 is one of the Engine's candidates: it is marked, and the brief gains no candidate.
    const c3 = await briefFor('Why not c3?');
    expect(c3.candidates.map((x) => x.uci)).toEqual(plain.candidates.map((x) => x.uci));
    expect(c3.candidates.filter((x) => x.asked).map((x) => x.san)).toEqual(['c3']);
    // A queen move that isn't legal, a pawn push onto a pawn, the move itself and a move in words.
    for (const question of ['Why not Qxf7?', 'Why is e5 weak?', 'Why O-O?', 'Why not take the pawn on e5?']) {
      expect(await briefFor(question)).toEqual(plain);
    }
    // A square named for a piece is not a pawn push, though d3 is legal; "Why not d3?" is one.
    expect(await briefFor('Why can’t my bishop go to d3?')).toEqual(plain);
    expect((await briefFor('Why not d3?')).candidates.filter((x) => x.asked).map((x) => x.uci)).toEqual(['d2d3']);
    // Asked about the Engine's best move, the fake Coach draws it in green and the next option in blue.
    const [top, next] = plain.candidates;
    const reply = await c.request('coach.ask', { ...ask, moveUci: undefined, question: `Why not ${top?.san}?` });
    expect(reply.arrows).toEqual(expect.arrayContaining([
      { from: top?.uci.slice(0, 2), to: top?.uci.slice(2, 4), brush: 'green' },
      { from: next?.uci.slice(0, 2), to: next?.uci.slice(2, 4), brush: 'blue' },
    ]));
    // A Lesson turn's typed reasoning counts too: "why can't I just play X?" is a question about X.
    expect((await briefFor('I played it because Nxe5 loses a piece', 'lesson-turn')).candidates.filter((x) => x.asked).map((x) => x.uci)).toEqual(['f3e5']);
  });

  it('keeps later captures out of the question’s list of immediate alternatives', async () => {
    const app = await instance();
    const c = await client(app);
    const fen = 'rn1q1rk1/1p2bppp/p2pbn2/4p3/4P3/1NN1BP2/PPPQ2PP/R3KB1R w KQ - 3 10';
    const ask = { job: 'why' as const, fen, recentMoves: [], moveUci: 'e1c1', playerSide: 'black' as const };
    await c.request('coach.ask', { ...ask, question: 'After O-O-O b5, does Nxb5 axb5 Bxb5 work?' });
    expect(app.coach.lastBrief?.candidates.filter((m) => m.asked)).toEqual([]);
    await c.request('coach.ask', { ...ask, question: 'Could White have played Nb5 or Bb5?' });
    expect(app.coach.lastBrief?.candidates.filter((m) => m.asked).map((m) => m.san).sort()).toEqual(['Bb5', 'Nb5']);
  });

  it('leaves out a named move either side could mean, unless the move asked about is the Player’s own', async () => {
    const app = await instance();
    const c = await client(app);
    // 1. e4 e5 2. Nf3 Nc6 3. Bc4, asked about Black's 3... Bc5: Black's knight could go to d4 instead, and White's can go there next.
    const fen = 'r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R b KQkq - 3 3';
    const askedFor = async (question: string, playerSide?: 'white' | 'black') => {
      await c.request('coach.ask', { job: 'why', fen, recentMoves: [], moveUci: 'f8c5', question, ...(playerSide ? { playerSide } : {}) });
      return app.coach.lastBrief?.candidates.filter((x) => x.asked).map((x) => x.san);
    };
    // White's Player, or one the Board doesn't name, may mean White's Nd4 next: it is left out.
    expect(await askedFor('Why not Nd4?', 'white')).toEqual([]);
    expect(await askedFor('Why not Nd4?')).toEqual([]);
    // Black's Player asks about their own other option; only Black can play Nf6.
    expect(await askedFor('Why not Nd4?', 'black')).toEqual(['Nd4']);
    expect(await askedFor('Why not Nf6?', 'white')).toEqual(['Nf6']);
  });

  it('drops the threat once the move dealt with it, so the Coach neither names it nor shows it', async () => {
    const app = await instance();
    const c = await client(app);
    const fen = 'rnbqkbnr/ppp1pppp/8/3p4/4P3/8/PPPP1PPP/RNBQKBNR w KQkq d6 0 2';
    // 2. exd5 takes the pawn that threatened, and 2. Nc3 defends e4: the Engine's best reply is no longer dxe4.
    for (const moveUci of ['e4d5', 'b1c3']) {
      const reply = await c.request('coach.ask', { job: 'why', fen, recentMoves: ['e4', 'd5'], playerSide: 'white', moveUci });
      expect(app.coach.lastBrief?.replies?.[0]?.uci).not.toBe('d5e4');
      expect(app.coach.lastBrief).not.toHaveProperty('threat');
      expect(reply.text).not.toMatch(/threat/);
      expect(reply.arrows).not.toContainEqual(expect.objectContaining({ from: 'd5', to: 'e4' }));
    }
    // A Coach that names it anyway after exd5, where it isn't legal, has it stripped: no red arrow
    // from White's own pawn on d5 back to e4.
    app.coach.script({ kind: 'reply', reply: { text: 'Black threatens dxe4.', arrows: [{ uci: 'd5e4', brush: 'red' }] } });
    const forced = await c.request('coach.ask', { job: 'why', fen, recentMoves: ['e4', 'd5'], playerSide: 'white', moveUci: 'e4d5' });
    expect(forced).toMatchObject({ arrows: [], stripped: 1 });

    // After 1. g4 d5 2. f3, f3 defends g4, and the Engine's best reply is no longer Bxg4.
    const g4 = 'rnbqkbnr/ppp1pppp/8/3p4/6P1/8/PPPPPP1P/RNBQKBNR w KQkq - 0 2';
    expect((await c.request('engine.threat', { fen: g4 })).threat).toMatchObject({ san: 'Bxg4' });
    const met = await c.request('coach.ask', { job: 'why', fen: g4, recentMoves: ['g4', 'd5'], playerSide: 'white', moveUci: 'f2f3' });
    expect(app.coach.lastBrief?.replies?.[0]?.uci).not.toBe('c8g4');
    expect(app.coach.lastBrief).not.toHaveProperty('threat');
    expect(met.text).not.toMatch(/threat/);
  });

  it('never tells the Coach a threat after a move that ends the game: Rxd8# in the Back-rank mate Lesson', async () => {
    const app = await instance();
    const c = await client(app);
    // Decision 4: Black's rook on d8 threatens Rxd1+, and Rxd8# takes it with mate.
    const fen = '3r2k1/p4ppp/qp6/8/8/1P6/P1B2PPP/3R2K1 w - - 0 4';
    expect((await c.request('engine.threat', { fen })).threat).toMatchObject({ san: 'Rxd1+' });
    const lesson = { opening: 'Back-rank mate', notes: '' };
    const reply = await c.request('coach.ask', { job: 'lesson-turn', fen, recentMoves: [], playerSide: 'white', moveUci: 'd1d8', lesson });
    expect(app.coach.lastBrief?.move?.san).toBe('Rxd8#');
    expect(app.coach.lastBrief).not.toHaveProperty('threat');
    expect(reply.text).not.toMatch(/Rxd1|threat/);
  });

  it('names the threat by the side that makes it, when the Player asks about the opponent’s move', async () => {
    const app = await instance();
    const c = await client(app);
    // 1. e4 e5 2. Qh5 Nc6 3. Bc4: White, the Player, threatens Qxf7#, and Black's 3... Nf6 leaves it on.
    const fen = 'r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 3 3';
    const reply = await c.request('coach.ask', { job: 'why', fen, recentMoves: ['e4', 'e5', 'Qh5', 'Nc6', 'Bc4'], playerSide: 'white', moveUci: 'g8f6' });
    expect(app.coach.lastBrief).toMatchObject({ playerSide: 'white', threat: { by: 'white', san: 'Qxf7#', ignored: true } });
    expect(reply.text).toContain('Nf6 leaves White\'s threat Qxf7# on.');
  });

  it('says that a move made in check blocks it, and what it leaves unguarded (#32)', async () => {
    const app = await instance();
    const c = await client(app);
    // 7. Qe5+ and Black blocks with 7... Be7, the only guard of g7 (1. e4 e5 2. Nf3 Nc6 3. d4 exd4
    // 4. Nxd4 Nxd4 5. Qxd4 b6 6. Bc4 Bb7 7. Qe5+).
    const fen = 'r2qkbnr/pbpp1ppp/1p6/4Q3/2B1P3/8/PPP2PPP/RNB1K2R b KQkq - 3 7';
    await c.request('coach.ask', { job: 'why', fen, recentMoves: ['Bc4', 'Bb7', 'Qe5+'], playerSide: 'black', moveUci: 'f8e7' });
    const does = app.coach.lastBrief?.move?.does ?? '';
    expect(does).toContain("blocks the check from White's queen on e5");
    expect(does).toContain("stops guarding Black's pawn on g7");
    expect(does).not.toContain('brings the bishop out');
  });

  it('keeps an arrow for the threat, and still strips a move the Engine never produced', async () => {
    const app = await instance();
    const c = await client(app);
    const fen = 'rnbqkbnr/ppp1pppp/8/3p4/4P3/8/PPPP1PPP/RNBQKBNR w KQkq d6 0 2';
    app.coach.script({
      kind: 'reply',
      reply: { text: 'Black threatens dxe4.', arrows: [{ uci: 'd5e4', brush: 'red' }, { uci: 'h2h3', brush: 'blue' }] },
    });
    const reply = await c.request('coach.ask', { job: 'why', fen, recentMoves: ['e4', 'd5'] });
    expect(reply.arrows).toEqual([{ from: 'd5', to: 'e4', brush: 'red' }]);
    expect(reply.stripped).toBe(1);
  });

  it('tells the Coach the threat in a key moment of a Review only when the move left it on, as the desktop’s Engine finds it', async () => {
    const app = await instance();
    const c = await client(app);
    await reviewed(c, 1);
    const briefs = app.coach.briefs.filter((b) => b.job === 'review-moment');
    expect(briefs.length).toBeGreaterThan(0);
    for (const b of briefs) {
      const { threat } = await c.request('engine.threat', { fen: b.fen });
      if (threat && b.replies?.[0]?.uci === threat.uci) expect(b.threat).toMatchObject({ by: threat.side, uci: threat.uci, ignored: true });
      else expect(b).not.toHaveProperty('threat');
    }
  });

  it('grades a move on the desktop’s Engine for clients without one', async () => {
    const app = await instance();
    const c = await client(app);
    const graded = await c.request('engine.grade', { fen: START, uci: 'e2e4' });
    const facts = await engineFacts();
    expect(graded.move.grade).toBe(facts.move.grade);
    expect(graded.replies.map((x) => x.uci)).toEqual(facts.replies.map((x) => x.uci));
    const analysis = await c.request('engine.analyse', { fen: START });
    expect(analysis.lines.map((l) => l.pv[0])).toEqual(facts.move.candidates.map((x) => x.uci));
    await expect(c.request('engine.grade', { fen: START, uci: 'e2e5' })).rejects.toMatchObject({ code: 'bad-request' });
  });

  it('treats an empty reply as a Coach error, not a silent answer', async () => {
    const app = await instance();
    const c = await client(app);
    app.coach.script({ kind: 'reply', reply: { text: '  ' } });
    await expect(c.request('coach.ask', whyAsk())).rejects.toMatchObject({ code: 'coach-error', message: expect.stringContaining('empty') });
    expect(rows(app, 'SELECT * FROM coach_calls')).toHaveLength(1);
  });

  it('lets no client have words that give the better move away while the Player may still find it', async () => {
    const app = await instance();
    const c = await client(app);
    // The Lesson's own move, one the Engine doesn't list, sent with the move that was played.
    app.coach.script({ kind: 'reply', reply: { text: 'The Lesson plays b4 here.' } });
    const turn = { job: 'lesson-turn' as const, fen: START, recentMoves: [], playerSide: 'white' as const, moveUci: 'g2g4', lesson: { opening: 'Italian Game', notes: '', isLessonMove: false, answer: 'b2b4' } };
    expect((await c.request('coach.ask', turn)).text).toBe(LESSON_FALLBACK);
    expect(app.coach.lastBrief && JSON.stringify(app.coach.lastBrief)).not.toMatch(/b2b4|"answer"/);
    await expect(c.request('coach.ask', { ...turn, lesson: { ...turn.lesson, answer: 5 as unknown as string } })).rejects.toMatchObject({ code: 'bad-request' });
    // The log keeps what the Coach said, and why it was refused.
    expect(rows<{ stripped: string }>(app, 'SELECT * FROM coach_calls').map((r) => JSON.parse(r.stripped))).toEqual([['text gives b4 away, which the Player may still find']]);
  });

  it('says why a Blunder in a game fails only on the best model, and only for a move the desktop’s Engine finds bad', async () => {
    const app = await instance();
    const c = await client(app);
    const turn = { job: 'live-coaching' as const, fen: 'rnbqkbnr/ppp1pppp/8/3p4/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2', recentMoves: [], playerSide: 'white' as const, moveUci: 'f1a6' };
    app.coach.script({ kind: 'reply', reply: { text: 'The knight takes your bishop.' } });
    expect((await c.request('coach.ask', turn)).text).toBe('The knight takes your bishop.');
    expect(app.coach.lastBrief).toMatchObject({ job: 'live-coaching', move: { san: 'Ba6', grade: 'Blunder' } });
    await expect(c.request('coach.ask', { ...turn, moveUci: 'e4d5' })).rejects.toMatchObject({ code: 'bad-request' });
    for (const quality of ['balanced', 'thrifty'] as const) {
      await c.request('settings.update', { quality });
      await expect(c.request('coach.ask', turn)).rejects.toMatchObject({ code: 'coach-unavailable' });
    }
    expect(rows(app, 'SELECT * FROM coach_calls')).toHaveLength(1);
  });

  it('says in a Second chance why any move works or fails, and names a better one only after a move that works', async () => {
    const app = await instance();
    const c = await client(app);
    const turn = { job: 'second-chance' as const, fen: 'rnbqkbnr/ppp1pppp/8/3p4/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2', recentMoves: [], playerSide: 'white' as const, moveUci: 'f1a6' };
    const text = 'Taking the pawn with exd5 was better.';
    for (const [moveUci, said] of [['f1a6', ''], ['e4d5', text]] as const) {
      app.coach.script({ kind: 'reply', reply: { text } });
      expect((await c.request('coach.ask', { ...turn, moveUci })).text).toBe(said);
    }
    const { moveUci: _, ...noMove } = turn;
    await expect(c.request('coach.ask', noMove)).rejects.toMatchObject({ code: 'bad-request' });
    await c.request('settings.update', { quality: 'balanced' });
    await expect(c.request('coach.ask', turn)).rejects.toMatchObject({ code: 'coach-unavailable' });
  });

  it('says in a Lesson why a move that fails does, and never the Lesson’s own move', async () => {
    const app = await instance();
    const c = await client(app);
    // The Lesson's move here is a3, which isn't among the Engine's best.
    const turn = { job: 'lesson-try' as const, fen: 'rnbqkbnr/ppp1pppp/8/3p4/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2', recentMoves: [], playerSide: 'white' as const, moveUci: 'f1a6', lesson: { opening: 'A Lesson', notes: '', answer: 'a2a3' } };
    for (const [text, said] of [['The knight takes your bishop for free.', 'The knight takes your bishop for free.'], ['Pushing your pawn to a3 was better.', ''], ['Taking the pawn with exd5 was better.', '']] as const) {
      app.coach.script({ kind: 'reply', reply: { text } });
      expect((await c.request('coach.ask', turn)).text).toBe(said);
    }
    const { moveUci: _, ...noMove } = turn;
    await expect(c.request('coach.ask', noMove)).rejects.toMatchObject({ code: 'bad-request' });
    await c.request('settings.update', { quality: 'balanced' });
    await expect(c.request('coach.ask', turn)).rejects.toMatchObject({ code: 'coach-unavailable' });
  });

  it('keeps the claude.ai account\'s connectors out of real Coach calls', async () => {
    let sent: Options | undefined;
    const fakeQuery = (({ options }: { options?: Options }) => {
      sent = options;
      return (async function* () {})();
    }) as unknown as typeof query;
    const brief: Brief = { job: 'why', level: 'casual', sideToMove: 'white', fen: START, recentMoves: '', candidates: [] };
    await new RealCoach({ query: fakeQuery }).ask({ job: 'why', model: 'haiku', brief }, () => {});
    expect(sent?.mcpServers).toEqual({});
    expect(sent?.env?.ENABLE_CLAUDEAI_MCP_SERVERS).toBe('false');
    // The env option replaces Claude Code's whole environment, so the rest must come along.
    expect(sent?.env?.PATH).toBe(process.env.PATH);
  });

  it('pays for nothing beside the answer: no session title, and nothing stored for an hour', async () => {
    const sent: (Options | undefined)[] = [];
    const fakeQuery = (({ options }: { options?: Options }) => {
      sent.push(options);
      return (async function* () {})();
    }) as unknown as typeof query;
    const coach = new RealCoach({ query: fakeQuery });
    const brief: Brief = { job: 'why', level: 'casual', sideToMove: 'white', fen: START, recentMoves: '', candidates: [] };
    await coach.ask({ job: 'why', model: 'haiku', brief }, () => {});
    await coach.proofread({ model: 'haiku', prompt: '' }).catch(() => {});
    expect(sent).toHaveLength(2);
    for (const options of sent) {
      expect(options?.title).toBeTruthy();
      expect(options?.env?.FORCE_PROMPT_CACHING_5M).toBe('1');
    }
  });

  it('refuses an illegal position or move before calling the Coach', async () => {
    const app = await instance();
    const c = await client(app);
    await expect(c.request('coach.ask', { job: 'why', fen: 'not a fen', recentMoves: [] })).rejects.toMatchObject({ code: 'bad-request' });
    await expect(c.request('coach.ask', { ...whyAsk(), moveUci: 'e2e5' })).rejects.toMatchObject({ code: 'bad-request', message: expect.stringContaining('not a legal move') });
    expect(rows(app, 'SELECT * FROM coach_calls')).toHaveLength(0);
  });

  it('refuses a Review overview asked for by a client: only a Review makes one, from its own Engine facts', async () => {
    const app = await instance();
    const c = await client(app);
    await expect(c.request('coach.ask', { ...whyAsk(), job: 'review-overview' as never })).rejects.toMatchObject({ code: 'bad-request', message: 'Unknown Coach job.' });
    expect(rows(app, 'SELECT * FROM coach_calls')).toHaveLength(0);
  });

  it('refuses a Why Question over the length limit before calling the Coach', async () => {
    const app = await instance();
    const c = await client(app);
    await expect(c.request('coach.ask', { ...whyAsk(), question: 'Why? '.repeat(1000) })).rejects.toMatchObject({
      code: 'bad-request',
      message: 'A question can be at most 300 characters.',
    });
    await expect(c.request('coach.ask', { ...whyAsk(), question: 3 as never })).rejects.toMatchObject({ code: 'bad-request' });
    expect(rows(app, 'SELECT * FROM coach_calls')).toHaveLength(0);
    // At the limit it goes through whole: the brief keeps every character of it.
    const longest = `Why e4 ${'and not d4 '.repeat(40)}`.slice(0, 300);
    await c.request('coach.ask', { ...whyAsk(), question: longest });
    const [call] = rows<{ brief: string }>(app, 'SELECT brief FROM coach_calls');
    expect(call?.brief).toContain(longest.trim());
  });

  it('refuses a malformed Lesson context before calling the Coach', async () => {
    const app = await instance();
    const c = await client(app);
    const lesson = { opening: 'Italian Game', notes: '' };
    const ask: CoachRequest = { ...whyAsk(), job: 'lesson-turn', lesson };
    const { notes: _missing, ...noNotes } = lesson;
    for (const bad of [noNotes, { ...lesson, notes: 3 }, { ...lesson, isLessonMove: 'no' }, { ...lesson, shown: 3 }, 'Italian Game']) {
      await expect(c.request('coach.ask', { ...ask, lesson: bad as never })).rejects.toMatchObject({ code: 'bad-request' });
    }
    expect(rows(app, 'SELECT * FROM coach_calls')).toHaveLength(0);
    await expect(c.request('coach.ask', ask)).resolves.toMatchObject({ stripped: expect.any(Number) });
  });

  it('keeps the answer back in a Lesson turn whose move isn’t the Lesson’s, so the Coach can’t give it away', async () => {
    const app = await instance();
    const c = await client(app);
    const lessonFocus = { lesson: 'Italian Game', learningGoal: 'Play the first moves of the Italian Game.', keyIdea: 'Take the centre with a pawn.' };
    const lesson = { opening: 'Italian Game', notes: 'e4 takes the centre and frees the bishop.' };
    // 1. a3, where the Lesson teaches 1. e4.
    const ask: CoachRequest = { job: 'lesson-turn', fen: START, recentMoves: [], playerSide: 'white', moveUci: 'a2a3', question: 'it guards b4', lesson: { ...lesson, isLessonMove: false }, lessonFocus };
    const reply = await c.request('coach.ask', ask);
    const brief = app.coach.lastBrief as Brief;
    // None of the Engine's moves for White, no notes and no key idea,
    // which can all but name the answer; the move, the replies to it and the learning goal stay.
    expect(brief.candidates).toEqual([]);
    expect(brief.lesson).toEqual({ opening: 'Italian Game', notes: '', isLessonMove: false });
    expect(brief.move?.san).toBe('a3');
    expect(brief.replies?.length).toBeGreaterThan(0);
    expect(brief.focus).toEqual({ learningGoal: lessonFocus.learningGoal });
    // The fake Coach explains a3 and the reply, offers both ways on, and names no other move for
    // White, nor the key idea.
    expect(reply.text).toMatch(/^You chose a3, graded (Best|Good|Inaccuracy|Mistake|Blunder)/);
    expect(reply.text).not.toContain('Key idea');
    expect(reply.text).toContain('Try another move, or continue with the Lesson’s move.');
    expect(reply.text).not.toMatch(/\be4\b|top choice/);
    expect(reply.arrows.map((a) => a.brush)).not.toContain('green');
    // Asked in the Player's own words why not e4, the Coach may say that it is worth trying, and no more:
    // the desktop's Engine grades it, and nothing about why it is good goes along.
    await c.request('coach.ask', { ...ask, question: 'why cant i just push the pawn to e4' });
    expect(app.coach.lastBrief?.candidates).toEqual([{ uci: 'e2e4', san: 'e4', grade: 'Good', evaluation: '', line: '', asked: true }]);
    // A Coach that shows the answer anyway has it stripped before it reaches the client.
    app.coach.script({ kind: 'reply', reply: { text: 'Play e4 instead.', arrows: [{ uci: 'e2e4', brush: 'green' }] } });
    const forged = await c.request('coach.ask', ask);
    expect(forged).toMatchObject({ text: LESSON_FALLBACK, arrows: [], stripped: 2 });
    // The Lesson's own move, or a client that doesn't say, gets the brief as before.
    const lessonMove = await c.request('coach.ask', { ...ask, moveUci: 'e2e4', lesson: { ...lesson, isLessonMove: true } });
    expect(app.coach.lastBrief?.candidates.length).toBeGreaterThan(0);
    expect(app.coach.lastBrief?.focus).toEqual({ learningGoal: lessonFocus.learningGoal, keyIdea: lessonFocus.keyIdea });
    // Its arrows are the move and the reply: another move for White may be the next decision's answer.
    expect(lessonMove.arrows.filter((a) => a.from[1] === '2' || a.from[1] === '1').map((a) => `${a.from}${a.to}`)).toEqual(['e2e4']);
    expect(app.coach.lastBrief?.lesson).toEqual({ opening: 'Italian Game', notes: lesson.notes });
    await c.request('coach.ask', { ...ask, lesson });
    expect(app.coach.lastBrief?.candidates.length).toBeGreaterThan(0);
  });

  it('carries a Lesson’s focus from the request into the brief of a Lesson turn and a Why Question', async () => {
    const app = await instance();
    const c = await client(app);
    const lessonFocus = {
      lesson: 'Italian Game',
      learningGoal: 'Play the first moves of the Italian Game and say what each one is for.',
      keyIdea: 'Take the centre with a pawn and bring the pieces out behind it.',
    };
    const lesson = { opening: 'Italian Game', notes: '' };
    const turn = await c.request('coach.ask', { ...whyAsk(), job: 'lesson-turn', question: undefined, lesson, lessonFocus });
    // A Lesson turn's brief names the Lesson in lesson.opening, so its focus doesn't repeat it.
    expect(app.coach.lastBrief?.focus).toEqual({ learningGoal: lessonFocus.learningGoal, keyIdea: lessonFocus.keyIdea });
    // The fake Coach names the key idea, so Player journeys see the focus reached the Coach.
    expect(turn.text).toContain(`Key idea: ${lessonFocus.keyIdea}`);
    await c.request('coach.ask', { ...whyAsk(), hideWinningChances: true, lessonFocus });
    expect(app.coach.lastBrief?.focus).toEqual(lessonFocus);
    // Outside a Lesson there is none.
    await c.request('coach.ask', whyAsk());
    expect(app.coach.lastBrief).not.toHaveProperty('focus');
    // It is the client's text, not an Engine fact: clipped to the Lesson limits.
    await c.request('coach.ask', { ...whyAsk(), lessonFocus: { lesson: 'n'.repeat(5000), learningGoal: 'g'.repeat(5000), keyIdea: 'k'.repeat(5000) } });
    expect(app.coach.lastBrief?.focus).toEqual({
      lesson: `${'n'.repeat(79)}…`,
      learningGoal: `${'g'.repeat(MAX_LEARNING_GOAL - 1)}…`,
      keyIdea: `${'k'.repeat(MAX_KEY_IDEA - 1)}…`,
    });
  });

  it('turns control characters a client sends in Lesson text into spaces, so a forged focus can’t push the brief over its budget', async () => {
    const app = await instance();
    const c = await client(app);
    // Each control character is six characters in JSON, and half of a UTF-16 pair five.
    const forged = (n: number) => '\u0001\ud83d'.repeat(n).slice(0, n);
    const lessonFocus = { lesson: forged(80), learningGoal: forged(MAX_LEARNING_GOAL), keyIdea: forged(MAX_KEY_IDEA) };
    const lesson = { opening: forged(80), notes: forged(700) };
    await c.request('coach.ask', { ...whyAsk(), job: 'lesson-turn', question: undefined, lesson, lessonFocus });
    const brief = app.coach.lastBrief as Brief;
    const text = JSON.stringify([brief.focus, brief.lesson]);
    expect(text).not.toMatch(/\\u00|\\ud8/);
    // A control character becomes a space and half a pair the replacement character; the brief trims the ends.
    expect(brief.focus?.keyIdea).toBe(' \ufffd'.repeat(MAX_KEY_IDEA / 2).trim());
    const [call] = rows<{ brief: string }>(app, 'SELECT brief FROM coach_calls ORDER BY id DESC LIMIT 1');
    expect(call?.brief.length).toBeLessThanOrEqual(BRIEF_BUDGET);
  });

  it('names the active provider (not Claude) when OpenCode, Codex, or Pi hits a usage limit', async () => {
    for (const [provider, label] of [
      ['opencode', 'OpenCode'],
      ['codex', 'Codex'],
      ['pi', 'Pi'],
    ] as const) {
      const limitedPort: CoachPort = {
        name: provider,
        status: async () => ({ state: 'ready', provider }),
        ask: async () => {
          throw new CoachLimitError(`${label} usage limit reached.`);
        },
      };
      const router = new CoachRouter({ providers: { [provider]: limitedPort }, initial: provider });
      const app = await instance({ coachPort: router });
      const c = await client(app);
      await expect(c.request('coach.ask', whyAsk())).rejects.toMatchObject({
        code: 'coach-limit',
        message: expect.stringContaining(`Your ${label} usage limit has been reached.`),
      });
      const statusEvent = c.events.find((e) => e.kind === 'coach-status' && e.status.state === 'limit-reached');
      expect(statusEvent?.kind === 'coach-status' && 'reason' in statusEvent.status ? statusEvent.status.reason : '').toContain(label);
      expect(statusEvent?.kind === 'coach-status' && 'reason' in statusEvent.status ? statusEvent.status.reason : '').not.toContain('Claude');
    }
  });

  it('refuses a malformed Lesson focus before calling the Coach', async () => {
    const app = await instance();
    const c = await client(app);
    const lessonFocus = { lesson: 'Italian Game', learningGoal: 'Play the first moves of the Italian Game.', keyIdea: 'Aim the bishop at f7.' };
    const { keyIdea: _missing, ...noKeyIdea } = lessonFocus;
    for (const bad of [noKeyIdea, { ...lessonFocus, lesson: 5 }, { ...lessonFocus, learningGoal: 3 }, { ...lessonFocus, keyIdea: ['Aim the bishop at f7.'] }, 'Italian Game', null]) {
      await expect(c.request('coach.ask', { ...whyAsk(), lessonFocus: bad as never })).rejects.toMatchObject({ code: 'bad-request' });
    }
    expect(rows(app, 'SELECT * FROM coach_calls')).toHaveLength(0);
    await expect(c.request('coach.ask', { ...whyAsk(), lessonFocus })).resolves.toMatchObject({ stripped: expect.any(Number) });
  });
});
