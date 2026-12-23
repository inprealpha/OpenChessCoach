import { DatabaseSync } from 'node:sqlite';
import { expect, it, onTestFinished, vi } from 'vitest';
import { candidatesFrom, gradeFromAnalyses } from '@chess-coach/shared/analysis';
import { playSan } from '@chess-coach/shared/chess';
import { engineAnswer, placeQuestion } from '@chess-coach/shared/coach/engine-tool';
import type { Analysis } from '@chess-coach/shared/engine';
import { FakeClock } from '../src/clock.ts';
import { FakeCoach } from '../src/coach/fake.ts';
import { CoachDeadlineError } from '../src/coach/port.ts';
import { CoachService } from '../src/coach/service.ts';
import { MIGRATIONS } from '../src/db.ts';
import { EngineService } from '../src/engine/service.ts';
import { importPgn } from '../src/games.ts';
import { checkedRepliesFor, explainReview, getReview, startReview } from '../src/reviews.ts';
import { updateSettings } from '../src/settings.ts';

// The sample game's 18. d5. The original search gives Qe2 Nxd4, but searching after Qe2 gives Qd6.
const fen = 'r1b3k1/pppq1rpp/2n5/2R5/3Pp3/4B3/1P3PPP/3Q1RK1 w - - 4 18';
const line = (cp: number, ...pv: string[]) => ({ depth: 10, score: { cp }, pv });
const before: Analysis = { fen, depth: 10, lines: [line(0, 'd1e2', 'c6d4')] };
const played: Analysis = { fen: playSan(fen, 'd5')!.fenAfter, depth: 10, lines: [line(150, 'c6e5')] };
const checked: Analysis = { fen: playSan(fen, 'Qe2')!.fenAfter, depth: 10, lines: [line(10, 'd7d6'), line(0, 'c6d4')] };
const moment = gradeFromAnalyses(1, 'd4d5', before, played);

it('keeps only the first Engine reply, even when the Coach asks about another, and deduplicates pairs', () => {
  const question = { line: ['Qe2'], move: 'Nxd4' };
  const replies = candidatesFrom(checked);
  const answer = engineAnswer(placeQuestion(fen, question), replies, { move: replies[1]!, replies: [] }, 1);
  const call = { question, answer, ms: 0 };
  expect(answer.move?.uci).toBe('c6d4');
  expect(checkedRepliesFor(moment, [call, call])).toEqual([{ move: 'd1e2', reply: 'd7d6' }]);
  // A separate check that agrees with the original line still counts.
  const same = engineAnswer(placeQuestion(fen, question), replies.slice(1), undefined, 0);
  expect(checkedRepliesFor(moment, [call, { ...call, answer: same }])).toEqual([
    { move: 'd1e2', reply: 'd7d6' }, { move: 'd1e2', reply: 'c6d4' },
  ]);
});

it('warns about a saved reply only when that exact move also received a weak grade', () => {
  const question = { line: ['Qe2'] };
  const replies = candidatesFrom({ ...checked, lines: [line(140, 'd7d6'), line(-380, 'c6d4')] });
  const answer = engineAnswer(placeQuestion(fen, question), replies, undefined, 0);
  const call = { question, answer, ms: 0 };
  expect(checkedRepliesFor(moment, [call])).toEqual([
    { move: 'd1e2', reply: 'd7d6', weaker: { uci: 'c6d4', grade: 'Blunder' } },
  ]);
  const partial = { ...answer, candidates: answer.candidates.slice(0, 1) };
  expect(checkedRepliesFor(moment, [{ ...call, answer: partial }])).toEqual([{ move: 'd1e2', reply: 'd7d6' }]);
});

it('ignores refusals, other positions, longer lines, unknown first moves and missing or illegal top replies', () => {
  const question = { line: ['Qe2'] };
  const answer = engineAnswer(placeQuestion(fen, question), candidatesFrom(checked), undefined, 1);
  const call = { question, answer, ms: 0 };
  const other = { line: ['Qh5'] };
  expect(checkedRepliesFor(moment, [
    { question, refused: 'No answer', ms: 0 },
    { ...call, answer: { ...answer, fen: answer.fen.replace('5 18', '5 19') } },
    { ...call, question: { line: ['Qe2', 'Qd6'] } },
    { ...call, question: other, answer: engineAnswer(placeQuestion(fen, other), candidatesFrom(checked), undefined, 0) },
    { ...call, answer: { ...answer, candidates: [] } },
    { ...call, answer: { ...answer, candidates: [{ ...answer.candidates[0]!, uci: 'd4d5' }, ...answer.candidates] } },
  ])).toEqual([]);
});

it('can find a changed answer even when both first choices agree, without crediting a weak alternative', () => {
  // After 14…c4 15.exd5 cxb3 takes a rook. After 15.Nxd5 the same capture allows Nxc7#.
  const start = 'r1b1kb1r/2q2ppp/2N1pn2/2pp4/4P3/1RN5/P4PPP/3QKB1R b Kkq - 0 14';
  const question = { line: ['c4'] };
  const placed = placeQuestion(start, question);
  const review = gradeFromAnalyses(1, 'c5c4', { fen: start, depth: 10, lines: [line(0, 'c5c4', 'e4d5', 'c4b3')] }, undefined);
  function checkedAt(score: number) {
    const lines = [line(0, 'e4d5'), line(-1, 'f1e2'), line(score, 'c3d5')];
    const answer = engineAnswer(placed, candidatesFrom({ fen: placed.fen, depth: 10, lines }), undefined, 0);
    return checkedRepliesFor(review, [{ question, answer, ms: 0 }]);
  }
  expect(checkedAt(-8)).toEqual([{ move: 'c5c4', reply: 'e4d5' }, { move: 'c5c4', reply: 'c3d5' }]);
  expect(checkedAt(-800)).toEqual([{ move: 'c5c4', reply: 'e4d5' }]);
});

/** Real grading, Coach calls and saved Reviews, with fixed Engine output for the two searches. */
function setup() {
  const db = new DatabaseSync(':memory:');
  onTestFinished(() => db.close());
  db.exec(MIGRATIONS.join('\n'));
  const clock = new FakeClock();
  const { game } = importPgn(db, clock, `[SetUp "1"]\n[FEN "${fen}"]\n[Result "0-1"]\n\n18. d5 0-1`, 'white');
  updateSettings(db, { reviewOverview: false });
  const fake = new FakeCoach({ chunkDelayMs: 0 });
  const coach = new CoachService(db, clock, fake);
  const analyse = vi.fn(async (fen: string) => [before, played, checked].find((a) => a.fen === fen) ?? { fen, depth: 10, lines: [] });
  const engine = new EngineService(async () => ({
    analyse, bestMove: vi.fn(), threat: vi.fn(), stop: vi.fn(), dispose: vi.fn(),
  }), { depth: 10, multiPv: 2 });
  const review = async () => {
    const { moments } = await startReview({ db, clock, engine }, game.id, () => {});
    await explainReview({ db, clock, engine, coach }, game.id, moments[0]!.ply);
    return getReview(db, game.id)!;
  };
  return { db, fake, coach, engine, analyse, review, read: () => getReview(db, game.id) };
}

it('saves a different reply alongside the original line and the played move’s reply, independent of prose or logs', async () => {
  const { db, fake, engine, analyse, review, read } = setup();
  fake.script({ kind: 'reply', questions: [{ line: ['Qe2'] }, { move: 'd5' }], reply: { text: 'Compare the two choices.' } });
  const saved = await review();
  expect(saved.moments[0]?.checkedReplies).toEqual([
    { move: 'd1e2', reply: 'd7d6' }, { move: 'd4d5', reply: 'c6e5' },
  ]);
  expect(saved.moves[0]?.candidates[0]?.pv).toEqual(['d1e2', 'c6d4']);
  // Two game positions, the threat and Qe2. The played move reuses the existing searches.
  expect(analyse).toHaveBeenCalledTimes(4);
  const searches = vi.spyOn(engine, 'analyse');
  db.exec('DELETE FROM coach_questions');
  updateSettings(db, { thinkDeeper: false });
  expect(read()).toEqual(saved);
  expect(await review()).toEqual(saved);
  expect(searches).not.toHaveBeenCalled();
  expect(fake.briefs).toHaveLength(1);
});

it('uses the direct question’s replies, not its old line, and merges the same check asked both ways', async () => {
  const { fake, review } = setup();
  fake.script({ kind: 'reply', questions: [{ move: 'Qe2' }, { line: ['Qe2'] }], reply: {} });
  expect((await review()).moments[0]?.checkedReplies).toEqual([{ move: 'd1e2', reply: 'd7d6' }]);
});

it('omits the field when the Engine fails on the only relevant question', async () => {
  const { fake, engine, review } = setup();
  const analyse = engine.analyse.bind(engine);
  vi.spyOn(engine, 'analyse').mockImplementation((fen, ...options) => {
    if (fen === checked.fen) return Promise.reject(new Error('Search failed'));
    return analyse(fen, ...options);
  });
  fake.script({ kind: 'reply', questions: [{ line: ['Qe2'] }, {}, { line: ['Qe2', 'Qd6'] }], reply: {} });
  expect((await review()).moments[0]).not.toHaveProperty('checkedReplies');
});

it('records no checks for a Review made with Think deeper off, even when reopened with it on', async () => {
  const { db, fake, review } = setup();
  updateSettings(db, { thinkDeeper: false });
  fake.script({ kind: 'reply', reply: { text: 'After Qe2 the reply is Qd6.' } });
  expect((await review()).moments[0]).not.toHaveProperty('checkedReplies');
  updateSettings(db, { thinkDeeper: true });
  expect((await review()).moments[0]).not.toHaveProperty('checkedReplies');
  expect(fake.briefs).toHaveLength(1);
});

it('discards a timed-out check and keeps the grades without a second Coach call', async () => {
  const { fake, review, read } = setup();
  const ask = vi.spyOn(fake, 'ask').mockImplementationOnce(async ({ engine }) => {
    expect((await engine!.ask({ line: ['Qe2'] })).refused).toBe(false);
    throw new CoachDeadlineError(1);
  });
  await expect(review()).rejects.toThrow();
  expect(read()?.moments[0]).not.toHaveProperty('checkedReplies');
  expect(read()?.commentaryPending).toBe(true);
  expect(ask).toHaveBeenCalledOnce();
});

it('never publishes Review checks for other jobs or a failed Coach call', async () => {
  const { fake, coach, engine } = setup();
  const onReviewChecks = vi.fn();
  const ask = (job: 'hint' | 'why' | 'review-moment') =>
    coach.ask({ job, fen, recentMoves: [], candidates: moment.candidates }, () => {}, { engine, onReviewChecks });
  expect((await ask('hint')).engineQuestions).toBe(0);
  expect((await ask('why')).engineQuestions).toBe(1);
  fake.script({ kind: 'limit', questions: [{ line: ['Qe2'] }] });
  await expect(ask('review-moment')).rejects.toMatchObject({ code: 'coach-limit' });
  expect(onReviewChecks).not.toHaveBeenCalled();
});
