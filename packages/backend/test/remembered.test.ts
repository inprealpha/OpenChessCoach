import { expect, it } from 'vitest';
import { INITIAL_FEN } from '@chess-coach/shared/chess';
import { replySchema, userPrompt } from '../src/coach/prompts.ts';
import { client, instance, rows } from './helpers.ts';

async function talking() {
  const app = await instance();
  const c = await client(app);
  app.app.db.prepare("UPDATE games SET source = 'pgn' WHERE id = 1").run();
  const ask = async (question: string, threadId: string, text = 'Watch your clock.') => {
    app.coach.script({ kind: 'reply', reply: { text } });
    await c.request('coach.ask', { job: 'about-player', fen: INITIAL_FEN, recentMoves: [], question, threadId });
    return app.coach.lastBrief!;
  };
  const why = async (more: { question?: string; weAsked?: string }) => {
    await c.request('coach.ask', { job: 'why', fen: INITIAL_FEN, recentMoves: [], playerSide: 'white', gameId: 1, moveUci: 'e2e4', ...more });
    return app.coach.lastBrief!;
  };
  return { app, c, ask, why };
}

it('shows what they talked about, and forgets it everywhere: in the next question, the same conversation and the log', async () => {
  const { app, c, ask, why } = await talking();
  await ask('I resigned because my phone died', 'one', 'You give up too early.');
  await why({ question: 'I only looked at checks', weAsked: 'How did you look?' });
  await ask('What else?', 'one');
  const { talks } = await c.request('coach.remembered', {});
  expect(talks).toMatchObject([
    { said: 'What else?', answer: 'Watch your clock.' },
    { said: 'I only looked at checks', about: '1. e4' },
    { said: 'I resigned because my phone died', answer: 'You give up too early.' },
  ]);
  const calls = rows(app, 'SELECT id FROM coach_calls').length;
  const left = await c.request('coach.forget', { talk: talks[2]!.id });
  expect(left.talks.map((t) => t.said)).toEqual(['What else?', 'I only looked at checks']);
  expect(JSON.stringify(rows(app, 'SELECT * FROM coach_calls'))).not.toMatch(/phone died|give up too early/);
  // The conversation goes on without it, and another one isn't reminded of it.
  expect((await ask('And now?', 'one')).summary).not.toMatch(/phone died|give up/);
  expect(JSON.stringify(await ask('Anything new?', 'two'))).not.toMatch(/phone died|give up/);
  expect((await c.request('coach.forget', { talk: 'all' })).talks).toEqual([]);
  const brief = await ask('Hello?', 'one');
  expect(brief).not.toHaveProperty('told');
  expect(brief).not.toHaveProperty('summary');
  expect((await why({ question: 'At nothing', weAsked: 'How did you look?' })).weAsked!.before).toEqual([]);
  // Calls are counted, so the rows stay.
  expect(rows(app, 'SELECT id FROM coach_calls')).toHaveLength(calls + 4);
});

it('forgets a long question in its conversation too, where the log has only its start', async () => {
  const { app, c, ask } = await talking();
  await ask(`My phone died. ${'And then it happened again. '.repeat(9)}`, 'one', 'You give up too early.');
  app.app.db.exec("UPDATE coach_calls SET brief = json_set(brief, '$.question', substr(brief ->> '$.question', 1, 199) || '…')");
  await c.request('coach.forget', { talk: (await c.request('coach.remembered', {})).talks[0]!.id });
  expect(await ask('And now?', 'one')).not.toHaveProperty('summary');
});

it('offers to remember what the Player tells about themselves, in their words, keeps nothing by itself, and stops once it is kept', async () => {
  const { app, c, why } = await talking();
  const ask = async (question: string, aboutThem: string) => {
    app.coach.script({ kind: 'reply', reply: { text: 'Watch your clock.', aboutThem } });
    return c.request('coach.ask', { job: 'about-player', fen: INITIAL_FEN, recentMoves: [], question });
  };
  const said = 'I play on the bus';
  expect(await ask(`${said}. What now?`, said)).toMatchObject({ aboutThem: said });
  expect((await c.request('settings.get', {})).corrections).toEqual([]);
  // Asked for only about their play. It stands after the brief, or Haiku overlooks it.
  expect(replySchema(app.coach.lastBrief!)).toHaveProperty('properties.aboutThem');
  expect(userPrompt(app.coach.lastBrief!)).toMatch(/Brief:.*"aboutThem"/s);
  const typed = await why({ question: 'why?' });
  expect(JSON.stringify([replySchema(typed), userPrompt(typed)])).not.toContain('aboutThem');
  // The Coach's own idea of the Player isn't offered.
  expect(await ask('What should I work on?', 'The Player is often in a hurry')).not.toHaveProperty('aboutThem');
  await c.request('settings.update', { corrections: [said] });
  expect(await ask(`${said}. What now?`, said)).not.toHaveProperty('aboutThem');
});

it('tells the Coach at once what the Player says is so, where they ask about their play or type a question', async () => {
  const { c, ask, why } = await talking();
  expect(await ask('What should I work on?', 'one')).not.toHaveProperty('corrections');
  const corrections = ['I resign early when I have to go'];
  await c.request('settings.update', { corrections });
  expect((await ask('Do I resign too early?', 'one')).corrections).toEqual(corrections);
  expect((await why({ question: 'Did I do that before?' })).corrections).toEqual(corrections);
  expect(await why({})).not.toHaveProperty('corrections');
  await expect(c.request('settings.update', { corrections: ['x'.repeat(200)] })).rejects.toThrow('120 characters');
  await c.request('settings.update', { corrections: [] });
  expect(await ask('And now?', 'one')).not.toHaveProperty('corrections');
});
