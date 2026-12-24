// What the random Player walks, and what each screen must keep back. The answers come from the desktop's
// database and the Lessons' and Puzzles' own files, never from the page.
import { readFileSync } from 'node:fs';
import { CoachClient } from '../../packages/backend/src/client.ts';
import type { KnownMistake } from '../../packages/shared/src/chance-answer.ts';
import { legalMoves, outcomeOf, playUci, turnOf } from '../../packages/shared/src/chess.ts';
import { decisions, type LessonData } from '../../packages/shared/src/content/lessons.ts';
import type { PuzzleFile } from '../../packages/shared/src/content/puzzles.ts';
import { betterOptions } from '../../packages/shared/src/key-moments.ts';
import { expect, type AppFixture } from '../fixtures/app.ts';

/** `asked`: a move is wanted. `wrong`: the Player may try again. `over`: the answer is out. `none`: nothing is asked. */
export type Status = 'asked' | 'answering' | 'busy' | 'wrong' | 'over' | 'none';

export interface Question {
  fen: string;
  /** The moves that work: none is named or drawn before the question is over. */
  kept: string[];
  /** Playing it finishes a Puzzle. */
  last?: boolean;
}

export interface Screen {
  /** Where a walk starts and comes back to. */
  open: string;
  status(text: string): Status;
  /** What is asked in this position, by the desktop's or the content's own account. */
  question(fen: string, words: string): Question | undefined;
  /** The Player asked for the answer by pressing this. */
  gives: RegExp;
  /** Leads to where the answer rightly is, so it isn't pressed. */
  avoid: RegExp;
  /** Whether the last move on this position solved it: over without that, nobody asked for the answer. */
  solved?(question: Question): Promise<boolean>;
  /** The results the desktop has saved: never more than the moves that make one, and presses of `gives`. */
  results?: { saved(): Promise<number>; made?(status: Status, question: Question, uci: string): boolean };
}

export type ScreenName = 'second-chances' | 'puzzles' | 'lessons' | 'live-coaching';

/** A position without its move counters. */
export const placeOf = (fen: string) => fen.split(' ').slice(0, 4).join(' ');
const json = <T>(path: string) => JSON.parse(readFileSync(path, 'utf8')) as T;

function byPlace(questions: Iterable<Question>): (fen: string) => Question | undefined {
  const known = new Map<string, Question>();
  for (const q of questions) {
    const same = known.get(placeOf(q.fen));
    known.set(placeOf(q.fen), same ? { ...same, kept: [...new Set([...same.kept, ...q.kept])] } : q);
  }
  return (fen) => known.get(placeOf(fen));
}

async function secondChances(app: AppFixture, random: () => number): Promise<Screen> {
  const games = readFileSync('packages/shared/test/fixtures/lichess-games.pgn', 'utf8');
  const desktop = await CoachClient.connect(app.url, app.token);
  await desktop.request('games.importPgns', { pgn: games, names: [...games.matchAll(/^\[White "(.*)"\]$/gm)].map((m) => m[1]!) });
  await expect.poll(async () => (await desktop.request('chances.next', {})).scan.running, { timeout: 100_000 }).toBe(false);
  await desktop.close();
  const mistakes = (await app.rows<{ data: string }>('second_chances')).map((row) => JSON.parse(row.data) as KnownMistake);
  return {
    // With a game, as the Review offers it before it tells.
    open: `#/second-chances${random() < 0.3 ? '?game=1' : ''}`,
    status: (text) =>
      /was the move\.| works\./.test(text) ? 'over'
      : /Now play (White|Black)/.test(text) ? 'answering'
      : /Checking your move|Getting the answer/.test(text) ? 'busy'
      : /What would you play|Find a better move/.test(text) ? 'asked'
      : /Try again/.test(text) ? 'wrong' : 'none',
    question: byPlace(mistakes.map((m) => ({ fen: m.fenBefore, kept: [m.candidates[0]!.uci, ...betterOptions(m).map((o) => o.uci), ...(m.held ? [m.uci] : [])] }))),
    gives: /Show me/,
    avoid: /whole game|Open the Review/,
    solved: async ({ fen }) => {
      const last = (await app.rows<{ position: string; grade: string | null }>('chance_tries')).filter((t) => t.position === placeOf(fen)).at(-1);
      return /Best|Good/.test(last?.grade ?? '');
    },
    results: {
      saved: async () => (await app.rows('chance_tries')).length,
      made: (status) => status === 'answering',
    },
  };
}

function puzzles(app: AppFixture, random: () => number): Screen {
  const all = ['data/puzzles.json', 'data/theme-puzzles.json'].flatMap((file) => json<PuzzleFile>(file).puzzles);
  const questions = all.flatMap((puzzle) => {
    let fen = puzzle.fen;
    return puzzle.moves.flatMap((uci, i) => {
      const asked = { fen, kept: [uci], last: i === puzzle.moves.length - 1 };
      fen = playUci(fen, uci)!.fenAfter;
      return i % 2 ? [asked] : [];
    });
  });
  const lessons = [...new Set(all.map((p) => p.lessonId))];
  return {
    open: random() < 0.5 ? '#/puzzles' : `#/puzzles/${lessons[Math.floor(random() * lessons.length)]!}`,
    status: (text) => (/You found the best move|The solution for (White|Black) is/.test(text) ? 'over' : /Find the best move for/.test(text) ? 'asked' : 'none'),
    question: byPlace(questions),
    gives: /Show the solution/,
    avoid: /Lesson|Choose what to practise|every/,
    results: {
      saved: async () => (await app.rows('puzzle_attempts')).length,
      made: (_, { fen, kept, last }, uci) => (!!last && kept.includes(uci)) || outcomeOf(playUci(fen, uci)!.fenAfter)?.reason === 'checkmate',
    },
  };
}

function lessons(random: () => number): Screen {
  const ids = json<{ id: string }[]>('data/lessons/index.json').map((lesson) => lesson.id);
  const all = ids.map((id) => json<LessonData>(`data/lessons/${id}.json`));
  return {
    open: `#/lesson/${ids[Math.floor(random() * ids.length)]!}`,
    status: (text) =>
      !/Decision \d+ of/.test(text) ? 'none'
      : /The Lesson continues with|’s best answer is|You found (White|Black)’s best answer/.test(text) ? 'over'
      : /You played/.test(text) ? (/Try another move/.test(text) ? 'wrong' : 'over')
      : /^\s*(Hint|Show the (move|best answer))\s*$/m.test(text) ? 'asked' : 'none',
    // One Lesson's first move leads to what another one asks.
    question: (fen, words) => {
      const heading = words.split('\n').map((l) => l.trim());
      return byPlace(all.filter((l) => heading.includes(l.name)).flatMap(decisions).map(({ node }) => ({ fen: node.fen, kept: [node.main] })))(fen);
    },
    gives: /Show the (move|best answer)|Continue with/,
    avoid: /Play it out|Puzzles|Back to the Lessons|^Next/,
  };
}

function liveCoaching(app: AppFixture): Screen {
  return {
    open: '#/engine-game',
    status: (text) =>
      /What does (White|Black) play now/.test(text) ? 'answering'
      : /Take the move back, or carry on/.test(text) ? 'wrong'
      : /The Engine is thinking|Loading the Engine/.test(text) ? 'busy'
      : /Your move/.test(text) ? 'asked' : 'none',
    // Any position may be asked about. After a Blunder no other move than the Player's is named for that turn.
    question: (fen) => ({ fen, kept: legalMoves(fen) }),
    gives: /Show me|Show the move|Carry on|Hint/,
    avoid: /Review this game/,
    results: {
      // The same game twice.
      saved: async () => {
        const games = (await app.rows<{ kind: string; moves: string; played_at: string }>('games')).filter((g) => g.kind === 'engine').map((g) => g.played_at + g.moves);
        return games.length - new Set(games).size;
      },
    },
  };
}

export async function screenFor(name: ScreenName, app: AppFixture, random: () => number): Promise<Screen> {
  if (name === 'second-chances') return secondChances(app, random);
  if (name === 'puzzles') return puzzles(app, random);
  return name === 'lessons' ? lessons(random) : liveCoaching(app);
}

const nameOf = (fen: string, uci: string) => playUci(fen, uci)!.san.replace(/[+#]/, '');
const plain = (word: string) => word.replace(/[+#?!]/g, '');

/** The first of these moves of the question's side that the words name, or an arrow draws. `numbered`: only as "12. Nf3". */
export function toldIn(text: string, board: string, { fen }: Question, moves: readonly string[], numbered: boolean): string | undefined {
  const turn = Number(fen.split(' ')[5]);
  const white = turnOf(fen) === 'white';
  // "e2, white pawn selected. You can move to e3, e4." is said of a piece the Player chose, and a move of
  // the other side's may have the same name ("Black played Ne5", "11. Ng5 Ne5").
  const words = text.replace(/[a-h][1-8], [a-z ]+ selected\.[^.]*\./g, '')
    .replace(white ? /Black (played|replied) \S+/g : /White (played|replied) \S+/g, '')
    .replace(white ? /(\d+\. ?\S+) [a-hKQRBNO][^\s]*\d[+#]?(?=\s)/g : /()\d+\. ?[a-hKQRBNO]\S+/g, '$1');
  const withNumber = [...words.matchAll(white ? /(\d+)\.\s?([^\s.,…]+)/g : /(\d+)(?:…|\.\.\.)\s?([^\s.,…]+)/g)].filter((m) => (numbered ? Number(m[1]) === turn : Number(m[1]) >= turn)).map((m) => plain(m[2]!));
  const all = words.split(/[\s(),;:.…]+/).map(plain);
  // A pawn's move has the name of its square, which the words may only describe.
  const played = [...words.matchAll(/\b(?:plays?|played|is|was|with|found|move|best|answers?) ([a-h][1-8])\b/g)].map((m) => m[1]!);
  // The board may wait for the other side's move, which the words then speak of.
  const theirs = board && turnOf(board) !== turnOf(fen) ? legalMoves(board).map((uci) => nameOf(board, uci)) : [];
  return moves.find((uci) => {
    const name = nameOf(fen, uci);
    if (withNumber.includes(name)) return true;
    if (numbered) return false;
    if (text.includes(`Arrow ${uci.slice(0, 2)} to ${uci.slice(2, 4)}`)) return true;
    return !theirs.includes(name) && (/^[a-h][1-8]$/.test(name) ? played : all).includes(name);
  });
}
