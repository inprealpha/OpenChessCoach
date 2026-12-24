// The Player tells the Coach how to teach them (ADR 0031): what is kept, what the Coach is then told,
// and that nothing is kept without the Player.
import { expect, it } from 'vitest';
import { BRIEF_BUDGET, briefSize } from '@chess-coach/shared/coach/brief';
import { MAX_WISH_LENGTH, MAX_WISHES } from '@chess-coach/shared/coach/wishes';
import type { CoachRequest } from '@chess-coach/shared/coach/types';
import { replySchema, systemPromptFor, userPrompt } from '../src/coach/prompts.ts';
import { client, instance, reviewed } from './helpers.ts';

const FEN = 'rnbqkbnr/ppp1pppp/8/3p4/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2';
const why: CoachRequest = { job: 'why', fen: FEN, recentMoves: ['e4', 'd5'], playerSide: 'white', moveUci: 'g1f3', question: 'why is Nf3 bad? short answers please' };

it('offers to keep a wish in the Player’s words, keeps nothing by itself, and stops offering once it is kept', async () => {
  const app = await instance();
  const c = await client(app);
  const found = { kind: 'reply' as const, reply: { wish: 'short answers please' } };
  app.coach.script(found);
  expect((await c.request('coach.ask', why)).wish).toBe('short answers please');
  expect((await c.request('settings.get', {})).wishes).toEqual([]);
  expect(app.coach.lastBrief).not.toHaveProperty('wishes');

  await c.request('settings.update', { wishes: ['short answers please'] });
  app.coach.script(found);
  expect(await c.request('coach.ask', why)).not.toHaveProperty('wish');
  expect(app.coach.lastBrief).toMatchObject({ wishes: ['short answers please'], opening: 'Scandinavian Defense' });

  // Words the Player never wrote are the Coach's own idea of them.
  app.coach.script({ kind: 'reply', reply: { wish: 'The Player prefers a gentle tone' } });
  expect(await c.request('coach.ask', why)).not.toHaveProperty('wish');
});

it('tells the Coach the wishes in Reviews and Why Questions, and in nothing else', async () => {
  const app = await instance();
  const c = await client(app);
  await c.request('settings.update', { wishes: ['show me the plan too'] });
  await c.request('coach.ask', why);
  await c.request('coach.ask', { ...why, job: 'hint', moveUci: undefined, question: undefined });
  await c.request('coach.ask', { ...why, job: 'live', question: undefined });
  await reviewed(c, 1);
  const { briefs } = app.coach;
  expect([...new Set(briefs.map((b) => b.job))].sort()).toEqual(['hint', 'live', 'review-moment', 'review-overview', 'why']);
  for (const b of briefs) expect(b.wishes).toEqual(b.job === 'why' || b.job === 'review-moment' ? ['show me the plan too'] : undefined);
});

it('changes the Coach’s instructions only for a Player with wishes, and asks for one only where they typed', async () => {
  const app = await instance();
  const c = await client(app);
  await c.request('coach.ask', { ...why, question: undefined });
  const plain = app.coach.lastBrief!;
  expect(systemPromptFor({ brief: plain }) + userPrompt(plain)).not.toMatch(/wish/i);
  expect(JSON.stringify(replySchema(plain))).not.toContain('wish');
  await c.request('coach.ask', why);
  const typed = app.coach.lastBrief!;
  expect(replySchema(typed)).toHaveProperty('properties.wish');
  expect(systemPromptFor({ brief: typed })).not.toContain('how they want to be taught. The brief');
  await c.request('settings.update', { wishes: ['no arrows'] });
  await c.request('coach.ask', { ...why, question: undefined });
  const kept = app.coach.lastBrief!;
  expect(systemPromptFor({ brief: kept })).toContain('They change how you explain, never what is true');
  expect(replySchema(kept)).not.toHaveProperty('properties.wish');
});

it('keeps at most eight short lines, and the longest still fit the brief', async () => {
  const app = await instance();
  const c = await client(app);
  const lines = Array.from({ length: MAX_WISHES }, (_, i) => `${i} ${'x'.repeat(MAX_WISH_LENGTH - 2)}`);
  await expect(c.request('settings.update', { wishes: [...lines, 'one more'] })).rejects.toThrow('8 lines at most');
  await expect(c.request('settings.update', { wishes: ['x'.repeat(MAX_WISH_LENGTH + 1)] })).rejects.toThrow('120 characters');
  await expect(c.request('settings.update', { wishes: 'short' as unknown as string[] })).rejects.toThrow('must be a list');
  expect((await c.request('settings.update', { wishes: [' a  b ', ''] })).wishes).toEqual(['a b']);
  await c.request('settings.update', { wishes: lines });
  await c.request('coach.ask', { ...why, question: 'q'.repeat(300) });
  expect(app.coach.lastBrief?.wishes).toEqual(lines);
  expect(briefSize(app.coach.lastBrief!)).toBeLessThanOrEqual(BRIEF_BUDGET);
});
