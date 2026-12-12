import { expect, it, vi } from 'vitest';
import { INITIAL_FEN } from '@chess-coach/shared/chess';
import { buildBrief, briefSize, BRIEF_BUDGET } from '@chess-coach/shared/coach/brief';
import { userPrompt } from '../src/coach/prompts.ts';
import { gamePositions } from '../src/tempting-moves/maia.ts';
import { client, instance, rows } from './helpers.ts';

const fen = gamePositions(INITIAL_FEN, ['e2e4', 'e7e5', 'd1h5', 'b8c6']).at(-1)!;
const profile = { level: 'casual' as const, rating: 900, goals: [], weaknesses: [], notes: [] };

it('checks the predicted sacrifice with the Engine and can teach it from the brief alone', async () => {
  const app = await instance();
  const c = await client(app);
  const predict = vi.spyOn(app.app.context.temptingMoves, 'suggest').mockResolvedValue({
    source: 'maia', moves: ['h5f7', 'h5e5'], ms: 10,
  });
  const ask = { job: 'why' as const, fen, recentMoves: [], playerSide: 'white' as const };
  const reply = await c.request('coach.ask', { ...ask, question: 'What should I look out for?' });
  expect(predict).toHaveBeenCalledTimes(1);
  expect(app.coach.lastBrief?.commonTrap).toBe('Qxf7+');
  expect(userPrompt(app.coach.lastBrief!)).toContain('use Qxf7+ as the one tempting mistake');
  expect(reply.text).toContain('Kxf7');
  expect(rows(app, 'SELECT question FROM coach_questions')).toEqual([{ question: JSON.stringify({ line: ['Qxf7+'] }) }]);
  await c.request('settings.update', { thinkDeeper: false });
  expect((await c.request('coach.ask', { ...ask, moveUci: 'h5f7' })).engineQuestions).toBe(0);
  expect(app.coach.lastBrief?.commonTrap).toBe('Qxf7+');
  predict.mockRestore();
  await c.request('coach.ask', ask);
  expect(app.coach.lastBrief?.commonTrap).toBeUndefined();
});

it('preserves prediction order across Engine lists and respects exercises and follow-ups', () => {
  const best = { uci: 'g1f3', san: 'Nf3', score: { cp: 25 }, pv: ['g1f3'] };
  const a = { uci: 'h5f7', san: 'Qxf7+', score: { cp: -800 }, pv: ['h5f7', 'e8f7'] };
  const b = { uci: 'h5e5', san: 'Qxe5+', score: { cp: -700 }, pv: ['h5e5', 'c6e5'] };
  const ask = {
    job: 'review-moment' as const, fen, recentMoves: [], candidates: [best, b],
    tempting: [best, a, b], temptingFrom: { source: 'maia' as const, moves: [best.uci, a.uci, b.uci], ms: 5 },
  };
  const brief = buildBrief({ ask, profile });
  expect(brief.commonTrap).toBe('Qxf7+');
  expect(briefSize(brief)).toBeLessThanOrEqual(BRIEF_BUDGET);
  expect(buildBrief({ ask: { ...ask, tempting: [b, a] }, profile }).commonTrap).toBe('Qxe5+');
  for (const change of [{ job: 'hint' as const }, { hideWinningChances: true }, { tempting: [best] },
    { temptingFrom: { ...ask.temptingFrom, source: 'opus' as const } }]) {
    expect(buildBrief({ ask: { ...ask, ...change }, profile }).commonTrap).toBeUndefined();
  }
  expect(buildBrief({ ask, profile, summary: 'Earlier question' }).commonTrap).toBeUndefined();
});
