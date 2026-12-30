// The Coach's instructions stay short enough to read in one go, and each rule goes only to the calls
// that need it. How a real Coach follows them shows only in a real-Coach check.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { Brief } from '@chess-coach/shared/coach/brief';
import { withMove } from '@chess-coach/shared/coach/types';
import { containsInternalText, lastingWish, toRawReply } from '../src/coach/parse.ts';
import type { BoardTool } from '../src/coach/board-tool.ts';
import { GamesTool } from '../src/coach/games-tool.ts';
import { replySchema, SYSTEM_PROMPT, systemPromptFor, THE_APP, userPrompt } from '../src/coach/prompts.ts';

const WEB = join(import.meta.dirname, '../../web/src');

const engine = { questionsLeft: 3 } as Parameters<typeof systemPromptFor>[0]['engine'];
const brief = (more: Partial<Brief>): Brief => ({ job: 'why', level: 'casual', sideToMove: 'white', fen: 'f', recentMoves: '', candidates: [], ...more });

it('takes one name as the button and several as a plan that begins with it', () => {
  const read = (start: unknown) => { const reply = toRawReply({ text: 'x', start }, ''); return [reply.start, reply.plan]; };
  expect(read(['Safe moves'])).toEqual(['Safe moves', undefined]);
  expect(read(['Second chances', 'Safe moves'])).toEqual(['Second chances', ['Second chances', 'Safe moves']]);
  // Pi and OpenCode v2 have no schema to hold them to a list.
  expect(read('Safe moves')).toEqual(['Safe moves', undefined]);
  for (const none of [[], null, undefined]) expect(read(none)).toEqual([undefined, undefined]);
});

const lesson = { opening: 'Italian Game', notes: '' };

const reply = { san: 'Nxa6', uci: 'b8a6', evaluation: '+3.40', grade: 'Best', line: 'exd5 Qxd5', does: 'takes the bishop' } as const;
const blunder = brief({
  job: 'live-coaching', playerSide: 'white', rating: 900, replies: [reply],
  move: { san: 'Ba6', uci: 'f1a6', grade: 'Blunder', evaluationAfter: '-3.40', does: 'attacks b7' },
  candidates: [{ ...reply, san: 'exd5', line: 'Qxd5 Nc3', evaluation: '+0.40' }],
});

const tried = brief({ ...blunder, job: 'try' });
const reviewed = brief({ ...blunder, job: 'review-move' });
const theirs = brief({ ...reviewed, playerSide: 'black' });
const found = brief({ ...tried, move: { ...tried.move!, san: 'exd5', uci: 'e4d5', grade: 'Good' } });

/** Something typed about their play or in a Review also comes with their games, a board and the list of what to start. */
const games = new GamesTool('2026-12-27', { games: () => '', moves: async () => '' });
const typed = { question: 'did I do it again?', lately: ['l'], told: ['t'] };
const everything = { ...typed, corrections: ['c'], wishes: ['w'], summary: 's' };

const CALLS: Record<string, { brief: Brief; looked?: string; people?: boolean; tool?: boolean; /** Words, where more than usual are needed. */ most?: number }> = {
  'a Review’s overview': { brief: brief({ job: 'review-overview' }) },
  'a Review moment': { brief: brief({ job: 'review-moment' }), tool: true },
  'a Lesson turn': { brief: brief({ job: 'lesson-turn', lesson }) },
  'a Lesson turn with a question': { brief: brief({ job: 'lesson-turn', question: 'it guards b4', lesson }) },
  'a Blunder in a game': { brief: blunder },
  'a try that fails': { brief: tried },
  'a try that works': { brief: found },
  'a mistake in a Review': { brief: reviewed },
  'a mistake of the opponent’s': { brief: theirs },
  'a try that fails, with something typed': { brief: brief({ ...tried, question: 'is it safe there?' }) },
  'a sound move that isn’t the Lesson’s, with something typed': { brief: brief({ ...found, question: 'is it safe there?' }) },
  'a Why Question': { brief: brief({ question: 'why?' }), people: true, tool: true },
  'a question about their play, after the Coach told them what to work on': { brief: brief({ job: 'about-player', ...typed }), most: 1190 },
  'the longest question about their play': { brief: brief({ job: 'about-player', ...everything }), looked: 'l', most: 1390 },
  'a question in a Review, after the Coach told them what to work on': { brief: brief(typed), people: true, tool: true, most: 1210 },
  'the longest question in a Review': { brief: brief(everything), looked: 'l', people: true, tool: true, most: 1430 },
  'the longest first question, after the opponent’s move': { brief: brief({ question: 'why?', playerSide: 'black', move: { san: 'e4' } as Brief['move'], replies: [{ san: 'e5' }] as Brief['replies'] }), people: true, tool: true, most: 750 },
  'the longest Why Question': { brief: brief({ question: 'why?', summary: 's', ownGame: false, wishes: ['w'] }), looked: 'l', people: true, tool: true, most: 750 },
};

const instructions = ({ brief, looked, people, tool }: (typeof CALLS)[string]): string =>
  `${systemPromptFor({ brief, looked, people, ...(tool ? { engine } : {}), ...(brief.lately ? { games, starts: ['s'], ...(brief.job === 'about-player' ? { board: {} as BoardTool } : {}) } : {}) })}\n\n${userPrompt(brief, looked)}`.replace(JSON.stringify(brief), '');

describe('the Coach’s instructions', () => {
  // Over the limit? Say it shorter, or take out a rule that no measurement asks for. Raise it only when
  // answers of the real Coach show that a longer text is better.
  it.each(Object.entries(CALLS))('for %s can be read in one go', (_name, call) => {
    expect(instructions(call).split(/\s+/).length).toBeLessThanOrEqual(call.most ?? 500);
  });

  it('answer what was typed with a move first, and never say the move they ask for', () => {
    const typed = Object.entries(CALLS).filter(([, call]) => instructions(call).includes('they ask for that move, for a clue')).map(([name]) => name);
    expect(typed).toEqual(['a try that fails, with something typed', 'a sound move that isn’t the Lesson’s, with something typed']);
    // A model that isn't told the better moves is told not to guess.
    const untold = userPrompt(brief({ ...tried, question: 'is it safe there?', candidates: [] }));
    expect(untold).toContain('never guess what');
    expect(untold).not.toContain('best moves before it');
  });

  it('name only what a Player finds on the screens', () => {
    const files = readdirSync(WEB, { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.svelte'));
    const screens = files.map((f) => readFileSync(join(WEB, f), 'utf8')).join('\n');
    const names = [...THE_APP.matchAll(/“([^”…]+?) ?…?”/g)].map((m) => m[1]!);
    expect(names.length).toBeGreaterThan(5);
    for (const name of names) expect(screens, name).toContain(name);
  });

  it('say from where a game begins when the move they ask about is taken back', () => {
    const asked = brief({ question: 'let me play it', move: { san: 'Ba6', uci: 'f1a6', grade: 'Blunder', evaluationAfter: '-3.40', does: '' } });
    expect(systemPromptFor({ brief: asked, starts: [withMove('Ba6', 'white')] })).toContain('"Game: from this position as White" begins before Ba6, to choose again');
    expect(systemPromptFor({ brief: asked, starts: ['Safe moves'] })).not.toContain('begins before');
  });

  it('name only buttons that a Lesson has', () => {
    const between = userPrompt(brief({ question: 'what now?', focus: { lesson: 'l', learningGoal: 'g', keyIdea: 'k', next: 'Nf3' } }));
    expect(between).toContain("Press “Continue”, then “Hint”. After the Hint, “Show the move” shows it.");
    expect(userPrompt(brief({ ...tried, question: 'which move?' }))).toContain("The button “Lesson’s move” shows it.");
  });

  it('ask for the Player’s language wherever they typed something', () => {
    for (const { brief: b } of Object.values(CALLS)) if (b.question) expect(`${systemPromptFor({ brief: b })}\n${userPrompt(b)}`).toMatch(/language the Player (writes|typed) in/);
  });

  it('give the Engine’s lines after a Blunder in a game, and nothing the app read off them', () => {
    const said = userPrompt(blunder);
    for (const line of ['The Player has white and a rating of about 900.', 'Ba6 (Blunder)', 'Nxa6 exd5 Qxd5', 'exd5 Qxd5 Nc3 (+0.40)']) expect(said).toContain(line);
    expect(said).not.toMatch(/takes the bishop|attacks b7/);
    expect(replySchema(blunder)).toMatchObject({ required: ['text'] });
  });

  it('says a mate in words among the scores in pawns: it was read past', () => {
    const missed = userPrompt({ ...tried, candidates: [{ ...tried.candidates[0]!, evaluation: 'M2' }], move: { ...tried.move!, evaluationAfter: '-M3' } });
    expect(missed).toContain('(they mate in 2)');
    expect(missed).toContain("The Player's move: they are mated in 3.");
  });

  it('keep quiet about the better move after a try that fails, and ask what a move that works does', () => {
    expect(userPrompt(tried)).toContain('Never name or hint at the move they should have played');
    expect(userPrompt(found)).toContain('the one main reason the move is good');
    for (const b of [tried, found]) expect(replySchema(b)).toMatchObject({ required: ['text'] });
  });

  it('say in a Review whose move it was, and what they could have had', () => {
    expect(userPrompt(reviewed)).toContain("The Player's move: Ba6 (Blunder)");
    const said = userPrompt(theirs);
    for (const line of ["The opponent's move: Ba6 (Blunder)", 'in pawns for the opponent: exd5']) expect(said).toContain(line);
    expect(said).not.toContain("The Player's move");
    for (const b of [reviewed, theirs]) expect(userPrompt(b)).not.toMatch(/may try again|Never name/);
  });

  it('tell after a try that fails only the answer the screen draws', () => {
    const second = { ...reply, san: 'exd5', uci: 'e6d5', line: 'Bxb7 Bxb7' };
    expect(userPrompt({ ...tried, replies: [reply, second] })).toContain('After it the best answer, with what follows: Nxa6 exd5 Qxd5.\n');
    expect(userPrompt({ ...blunder, replies: [reply, second] })).toContain('or exd5 Bxb7 Bxb7.');
  });

  it('give a Why Question one length, first or later, under a Review or not', () => {
    for (const more of [{}, { shown: 'r' }, { summary: 's' }, { summary: 's', shown: 'r' }]) {
      expect(userPrompt(brief({ question: 'why?', ...more })).match(/\d+ words|sentences are enough/g)).toHaveLength(1);
    }
  });

  it('call the sides White and Black only in a game that isn’t the Player’s', () => {
    expect(userPrompt(brief({ ownGame: false }))).toContain('Call the sides White and Black');
    expect(userPrompt(brief({}))).not.toContain('White and Black');
  });

  it('say whose moves led to a position from other people’s games', () => {
    expect(userPrompt(brief({ othersMoves: '1. e4 e5' }))).toContain('never "you"');
    expect(userPrompt(brief({}))).not.toContain('othersMoves');
  });

  it('say that a move the Player only judged wasn’t played', () => {
    expect(userPrompt(brief({ judged: 'no mistake' }))).toContain("They didn't play it");
    expect(userPrompt(brief({}))).not.toContain('judged');
  });

  it('after a right Lesson move, ask for a fault only in a move that has one, and keep the next move back only if there is one', () => {
    const move = { san: 'exd5', uci: 'e4d5', grade: 'Best' } as Brief['move'];
    const turn = (grade: 'Good' | 'Mistake', more: Partial<Brief> = {}) => userPrompt(brief({ job: 'lesson-turn', lesson, move, candidates: [{ ...reply, uci: 'e4d5' }, { ...reply, uci: 'b1c3', grade }], ...more }));
    for (const replies of [undefined, [reply]]) {
      expect(turn('Mistake', { replies })).toContain('what goes wrong after another move');
      expect(turn('Good', { replies })).not.toContain('goes wrong');
    }
    expect(turn('Good')).toContain("don't name it or hint at it");
    expect(turn('Good', { lesson: { ...lesson, last: true } })).not.toContain('hint at it');
  });

  it('are never shown as an answer', () => {
    expect(containsInternalText(`Sure. ${SYSTEM_PROMPT}`)).toBe(true);
  });
});

it('takes a wish as lasting unless the Player said it is only for now', () => {
  expect(lastingWish({ wish: 'shorter please', onlyNow: null })).toEqual({ wish: 'shorter please' });
  expect(lastingWish({ wish: 'ask me first', onlyNow: 'just this move' })).toEqual({});
  expect(lastingWish({ wish: ' ', onlyNow: null })).toEqual({});
});
