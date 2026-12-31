// The board beside a conversation about the Player's own chess, as a tool of the Coach's. The Coach only names a
// position, by a move of one of the Player's games or by an opening's moves: this file finds it, puts it there, and
// answers with what the Engine sees in it. The Coach never writes a position.
import { INITIAL_FEN, legalMoves, moveLabel, playLine, playUci, positionKey, questionMove, SIDE_NAMES, turnOf, type PlayedMove, type Side } from '@chess-coach/shared/chess';
import type { BriefCandidate } from '@chess-coach/shared/coach/brief';
import { placeQuestion, type EngineMove, type EngineQuestion } from '@chess-coach/shared/coach/engine-tool';
import { movesNamed } from '@chess-coach/shared/coach/moves-named';
import type { BoardOnScreen, ShownBoard } from '@chess-coach/shared/coach/types';
import { isSoundGrade } from '@chess-coach/shared/grader';
import { z } from 'zod';
import type { EngineTool } from './engine-tool.ts';
import { MOVE_TO_FIND, WITH_A_BOARD } from './prompts.ts';

export const BOARD_TOOL = 'show_board';
export const BOARD_TOOL_DESCRIPTION = 'Puts a position on the board beside your answer and tells you what the engine finds there. Name it by a move from one of their games, or by the moves of an opening. The Player sees the last one you show.';

/** An opening or a line of one: longer than any the Coach was seen to give. */
const MAX_MOVES = 40;
/** Each is a search of the Engine's, and a turn the Player waits for. */
const MAX_BOARDS = 3;
const MAX_QUESTIONS = 3;
/** Whoever looks at two positions asks for the second within half a second of the first. */
const ALONE_MS = 600;
/** So many games of one day are told apart, and so many moves before the one it named. */
const MAX_TOLD_APART = 12;
const MOVES_BEFORE = 4;
/** How far it is told how the game went on. */
const WENT_ON = 2;

export const BOARD_ARGS = {
  day: z.string().optional().describe('The day of the game, as its line begins: "Monday 21 December".'),
  move: z.string().optional().describe('With the day: a move of that game with its number, such as "14. Nf3" or "31… Bf3", or only the number of a move of the Player’s: "14". The board shows the position before it.'),
  which: z.number().int().optional().describe('With the day, where the game’s line says "game 3 of 8 that day": 3.'),
  opening: z.array(z.string()).max(MAX_MOVES).optional().describe('Without a game: the moves from the start of a game, in SAN, such as ["e4", "e5", "Nf3"].'),
  side: z.enum(['white', 'black']).optional().describe('With an opening: the side the Player has in it. Left out, the one they mostly had there in their games.'),
  find: z.boolean().optional().describe('The Player is to find the move here. The app judges it, and you aren’t told the answer.'),
};
export const BoardArgs = z.object(BOARD_ARGS);

/** One of the Player's games, as far as the board needs it. */
export interface BoardGame {
  id: number;
  startFen: string;
  moves: string[];
  side: Side;
  /** Its day as its line has it, which its number counts in. */
  days: readonly string[];
  /** What else the Coach may call it: a night's game has two days. */
  alsoDays: readonly string[];
  /** How the Player reads it. */
  on: string;
  /** Which game of its day it is, where that has several. */
  nth: number | undefined;
  /** They ask from under its summary, so it is the one they mean. */
  asked: boolean;
  /** Its line in what the Coach is told of the Player's games. */
  says: () => string;
}

export interface BoardSources {
  /** The Player's games, newest first. */
  games: () => BoardGame[];
  opening: (moves: readonly string[]) => string | undefined;
  /** Hears the board before the words: the Player looks at it while the Engine searches and the Coach writes. */
  onShown?: (board: ShownBoard) => void;
  /** The Engine for one position, which the moves lead to. */
  engine: (fen: string, startFen: string, moves: readonly string[]) => EngineTool;
}

interface Placed {
  board: ShownBoard;
  fen: string;
  engine: EngineTool;
  /** How the game went on, in UCI. */
  then: string[];
}

const plain = (day: string) => day.toLowerCase().replace(/^\w+day,? (?=\d)|,/g, '').trim();
const refuse = (text: string) => ({ text, refused: true });

/** The moves as a scoresheet writes them: "1. e4 e5 2. Nf3". */
const written = (moves: readonly PlayedMove[]) => moves.map((m, i) => (i === 0 || turnOf(m.fenBefore) === 'white' ? moveLabel(m.fenBefore, m.san) : m.san)).join(' ');

/** For one answer of the Coach's. */
export class BoardTool {
  readonly maxCalls = MAX_BOARDS + MAX_QUESTIONS + 1;
  private calls = 0;
  private boards = 0;
  private placed: Placed | undefined;
  /** Every board of this answer: a move it saw on an earlier one may be shown on the last. */
  private readonly all: Placed[] = [];
  /** Whether the Coach itself put it there: otherwise it is on the Player's screen already. */
  private isNew = false;
  private up: ShownBoard | undefined;
  /** What it has answered, for checking the moves an answer names. */
  readonly said: string[] = [];
  private readonly sources: BoardSources;

  constructor(sources: BoardSources) {
    this.sources = sources;
  }

  async show(args: unknown): Promise<{ text: string; refused: boolean }> {
    const asked = BoardArgs.safeParse(args ?? {});
    if (++this.calls > this.maxCalls || this.boards >= MAX_BOARDS) return refuse('You have shown enough. Answer now.');
    if (!asked.success) return refuse(`That didn't fit: ${z.prettifyError(asked.error)}`);
    const { day, move, which, opening, side, find } = asked.data;
    const found = opening?.length ? this.byMoves(opening, side) : day && move ? this.inGame(day, move, which) : 'Give a day and a move of one of their games, or the moves of an opening.';
    if (typeof found === 'string') return refuse(found);
    const { board, then } = found;
    const fen = playLine(board.startFen, board.moves).at(-1)?.fenAfter ?? board.startFen;
    if (find && turnOf(fen) !== board.side) return refuse(`It is ${SIDE_NAMES[turnOf(fen)]}'s turn there, and the Player has ${SIDE_NAMES[board.side]}. Name a move of the Player's own.`);
    if (find && !legalMoves(fen).length) return refuse('The game is over there: there is no move to find.');
    this.boards++;
    this.isNew = true;
    const played = then[0] && playUci(fen, then[0]);
    // The board is there seconds before the words: the title says at once which move they will be about.
    const says = find ? { find: true as const, ...(then[0] ? { played: then[0] } : {}) } : played ? { title: `${found.on}, before ${moveLabel(fen, played.san).replace(' ', '\u00a0')}` } : {};
    this.placed = { board: { ...board, ...says }, fen, then, engine: this.sources.engine(fen, board.startFen, board.moves) };
    this.all.push(this.placed);
    if (this.boards === 1) setTimeout(() => this.boards === 1 && this.putUp(), ALONE_MS).unref();
    // `keptBack` needs it once the words are there: searched only then, a finished answer waited for it.
    if (find) void this.placed.engine.ask({});
    return { text: await this.describe(), refused: false };
  }

  /**
   * Puts the board before the Player: a single one almost at once, and otherwise the last one when the words about it
   * begin. 3 answers in 10 look at two positions first, and the board changed under the Player's eyes.
   */
  putUp(): void {
    const board = this.isNew ? this.placed?.board : undefined;
    if (!board || JSON.stringify(board) === JSON.stringify(this.up)) return;
    this.up = board;
    this.sources.onShown?.(board);
  }

  /** The board the Player has before them while they ask, for the Coach to read. '' when it isn't one. */
  async onScreen({ tried, ...board }: BoardOnScreen): Promise<string> {
    const { startFen, moves } = board;
    const played = playLine(startFen, moves);
    const fen = played.at(-1)?.fenAfter ?? startFen;
    if (played.length !== moves.length) return '';
    const game = this.sources.games().find((g) => g.id === board.gameId && g.startFen === startFen && moves.every((m, i) => g.moves[i] === m));
    this.placed = { board, fen, then: game?.moves.slice(moves.length) ?? [], engine: this.sources.engine(fen, startFen, moves) };
    this.all.push(this.placed);
    const move = tried && playUci(fen, tried)?.san;
    return this.describe(move, true);
  }

  async ask(question: EngineQuestion): Promise<{ text: string; refused: boolean }> {
    if (!this.placed) return refuse(`There is no board yet. Show one with ${BOARD_TOOL} first.`);
    if (++this.calls > this.maxCalls) return refuse('You have asked enough. Answer now.');
    if (this.hidden) return refuse('The Player is to find the move here, so the engine tells you nothing about it.');
    const { text, refused } = await this.placed.engine.ask({ ...question, ...(question.line ? { line: this.fromHere(question.line) } : {}) });
    const says = text.replaceAll('the brief’s position', 'the position on the board').replaceAll("the brief's fen", 'there');
    this.said.push(says);
    return { text: says, refused };
  }

  /** A line as moves from the board: the Coach often begins with those that led there. */
  private fromHere(line: string[]): string[] {
    const { startFen, moves } = this.placed!.board;
    const before = playLine(startFen, moves).map((m) => m.san);
    return before.length && before.every((san, i) => line[i] === san) ? line.slice(before.length) : line;
  }

  /** Whether the Coach has just set a move to find: then it is told nothing, and may not tell. */
  get hidden(): boolean {
    return this.isNew && this.placed?.board.find === true;
  }

  /** What stands on the board, for the reply. `line` is what the Coach wants stepped through. */
  shown(line: readonly string[] = []): ShownBoard | undefined {
    if (!this.placed) return undefined;
    const steps = this.hidden ? [] : this.stepsOf(line);
    // Already before them: only a line to step through is new.
    if (!this.isNew && !steps.length) return undefined;
    // Once the Coach has told the move, there is nothing left to find, and the Player can step through.
    const { find: _, ...told } = this.placed.board;
    return { ...(!this.isNew && this.isSound(steps[0]) ? told : this.placed.board), ...(steps.length ? { line: steps } : {}) };
  }

  private isSound(uci: string | undefined): boolean {
    return this.placed!.engine.calls.some(({ question, answer }) => !question.line?.length && !!answer && [...answer.candidates, ...(answer.move ? [answer.move] : [])].some((c) => c.uci === uci && isSoundGrade(c.grade)));
  }

  /** The Player's games from an opening's position, a little way on. */
  private fromThere({ board }: Placed): string[][] {
    return board.gameId === undefined && board.startFen === INITIAL_FEN && board.moves.length ? this.reached(board.moves).map((g) => g.moves.slice(0, board.moves.length + 4)) : [];
  }

  /** What stands before the Player, new or not. */
  get before(): ShownBoard | undefined {
    return this.placed?.board;
  }

  /** The position, and the Engine's moves in it: what an arrow may show. */
  get view(): { fen: string; candidates: BriefCandidate[]; moves: EngineMove[] } | undefined {
    if (!this.placed) return undefined;
    const { board, fen, engine, then } = this.placed;
    if (this.hidden) return { fen, candidates: [], moves: [] };
    const candidates = engine.calls.flatMap(({ question, answer }) => (answer && !question.line?.length ? [...answer.candidates, ...(answer.move ? [answer.move] : [])] : []));
    return { fen, candidates, moves: [...this.all.flatMap((b) => [...b.engine.moves, ...playLine(b.board.startFen, b.board.moves).map((m) => ({ fen: m.fenBefore, uci: m.uci }))]), ...(then[0] ? [{ fen, uci: then[0] }] : []), ...this.fromThere(this.placed).flatMap((g) => g[board.moves.length] ?? []).map((uci) => ({ fen, uci }))] };
  }

  /** What an answer mustn't name while the Player looks for the move: the good ones, and the one they played. */
  async keptBack(): Promise<string[]> {
    if (!this.hidden) return [];
    const { engine, fen, then } = this.placed!;
    await engine.ask({});
    const good = engine.calls.flatMap(({ answer }) => answer?.candidates.filter((c) => isSoundGrade(c.grade)).map((c) => c.san) ?? []);
    const theirs = then[0] && playUci(fen, then[0])?.san;
    return [...new Set([...good, ...(theirs ? [theirs] : [])])];
  }

  private byMoves(sans: readonly string[], side?: Side): { board: ShownBoard; then: string[]; on?: never } | string {
    const moves: string[] = [];
    let fen = INITIAL_FEN;
    for (const san of sans) {
      const move = questionMove(fen, san.replace(/^\d+\.+\s*/, ''));
      if (!move) return `${san} is not a legal move after ${written(playLine(INITIAL_FEN, moves)) || 'the start'}.`;
      moves.push(move.uci);
      fen = move.fenAfter;
    }
    const same = this.reached(moves);
    const white = same.filter((g) => g.side === 'white').length;
    const theirs = white * 2 === same.length ? turnOf(fen) : white * 2 > same.length ? 'white' : 'black';
    return { board: { startFen: INITIAL_FEN, moves, side: side ?? theirs, title: this.sources.opening(moves) ?? 'From the start of a game' }, then: [] };
  }

  private inGame(day: string, move: string, which?: number): { board: ShownBoard; then: string[]; on: string } | string {
    const number = /^\s*(\d{1,3})[\s.…]*$/.exec(move)?.[1];
    const [named] = movesNamed(move);
    if (!named && !number) return `Write the move with its number, as "14. Nf3" or "31… Bf3", or its number alone, not "${move}".`;
    const isDay = (d: string) => plain(d) === plain(day);
    const that = this.sources.games().filter((g) => [...g.days, ...g.alsoDays].some(isDay));
    if (!that.length) return `None of their games is from "${day}". Write the day as the game's line begins.`;
    const fitting = (games: readonly BoardGame[]) => games.flatMap((game) => {
      const ply = named?.ply ?? 2 * Number(number) - Number(game.side === 'white');
      const played = playLine(game.startFen, game.moves.slice(0, ply));
      // "Should I have resigned there?" asks about the move they never made.
      if (number && ply === game.moves.length + 1) return [{ game, ply, played }];
      const last = played[ply - 1];
      return last && (named ? last.san.replace(/[+#]/, '') === named.san : turnOf(last.fenBefore) === game.side) ? [{ game, ply, played }] : [];
    });
    const called = fitting(that.filter((g) => g.days.some(isDay)));
    const fits = called.length ? called : fitting(that);
    if (!fits.length) return `${named?.text ?? `A move ${number} of the Player's`} was played in none of their games of ${day}.`;
    // The newest was taken without a word: of the moves up to the fifth, 15 to 30 in 100 were then shown in another game than the one meant.
    const it = fits.length === 1 ? fits[0] : which === undefined ? fits.find(({ game }) => game.asked) : fits.find(({ game }) => game.nth === which);
    if (!it) return [`${fits.length} of their games of ${day} have that move. Call again with the day and the number of the one you mean, the number as "which", or ask the Player which one they mean.`, ...fits.slice(0, MAX_TOLD_APART).map(({ game, played }) => `${game.says()}. There: ${written(played.slice(-MOVES_BEFORE - 1))}`)].join('\n');
    const { game, ply } = it;
    return { board: { startFen: game.startFen, moves: game.moves.slice(0, ply - 1), side: game.side, title: `Your game of ${game.on}`, gameId: game.id }, then: game.moves.slice(ply - 1), on: game.on };
  }

  private async describe(tried?: string, onScreen = false): Promise<string> {
    const { board, fen, engine, then } = this.placed!;
    const played = playLine(board.startFen, board.moves);
    const opening = board.startFen === INITIAL_FEN ? this.sources.opening(board.moves) : undefined;
    const [theirs, ...on] = playLine(fen, then.slice(0, WENT_ON + 1));
    const facts = {
      ...(opening ? { opening } : {}),
      ...(this.sources.games().some((g) => g.asked && g.id === board.gameId) ? { game: 'The one they ask about. For another of that day call again with "which": 0.' } : {}),
      moves: written(played.slice(this.hidden ? -6 : 0)) || 'none yet',
      toMove: turnOf(fen),
      player: board.side,
      ...(board.gameId === undefined ? this.often(board.moves) : {}),
    };
    if (this.hidden) return `${this.say({ ...facts, find: `The Player is asked for ${SIDE_NAMES[board.side]}'s move. The app says whether it is good and shows the best one.` })}\n${MOVE_TO_FIND}`;
    const move = tried ?? theirs?.san;
    const { text } = await engine.ask(move ? { move } : {});
    const answer = JSON.parse(text.startsWith('{') ? text : 'null') as Record<string, unknown> | null;
    const { questionsLeft: _, after: __, ...engineSays } = answer ?? {};
    return `${this.say({
      ...facts,
      ...(theirs ? { inTheGame: `${moveLabel(fen, theirs.san)} was played${on.length ? `, and then ${written(on)}${then.length > WENT_ON + 1 ? '' : ', which ended the game'}` : ' and ended the game'}` } : board.gameId === undefined ? {} : { inTheGame: 'The game ended here.' }),
      ...(tried ? { tried: `The Player tried ${moveLabel(fen, tried)} on this board` } : {}),
      ...(onScreen && board.find && !tried ? { find: 'The Player is still looking for the move here.' } : {}),
      engine: answer ? engineSays : 'The engine couldn’t look at this. Say nothing about which move is good.',
    })}\n${WITH_A_BOARD}`;
  }

  private say(facts: object): string {
    const text = JSON.stringify(facts);
    this.said.push(text);
    return text;
  }

  /** The Player's games that came to the position after `moves`, in whatever order. */
  private reached(moves: readonly string[]): BoardGame[] {
    const inAnyOrder = (of: readonly string[]) => [...of].sort().join(' ');
    const wanted = inAnyOrder(moves);
    const at = (line: readonly string[]) => positionKey(playLine(INITIAL_FEN, line).at(-1)?.fenAfter ?? INITIAL_FEN);
    const position = at(moves);
    return this.sources.games().filter((g) => {
      const begun = g.moves.slice(0, moves.length);
      return g.startFen === INITIAL_FEN && inAnyOrder(begun) === wanted && at(begun) === position;
    });
  }

  /** In how many of the Player's games this position came up, and how those went on. */
  private often(moves: readonly string[]): { theirGames?: string } {
    if (!moves.length) return {};
    const fen = playLine(INITIAL_FEN, moves).at(-1)!.fenAfter;
    const same = this.reached(moves);
    const next = new Map<string, number>();
    for (const g of same) {
      const move = g.side === turnOf(fen) && g.moves[moves.length];
      const san = move && playUci(fen, move)?.san;
      if (san) next.set(san, (next.get(san) ?? 0) + 1);
    }
    const chose = [...next].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([san, n]) => `${san} ${n}`).join(', ');
    return { theirGames: `${same.length} of their games came to this position, ${same.filter((g) => g.side === 'white').length} of them with White.${chose ? ` There the Player went on with: ${chose}.` : ''}` };
  }

  /** As much of a line as the Engine's own lines or the game have: a move the Coach made up ends it. */
  private stepsOf(line: readonly string[]): string[] {
    const known = new Set<string>();
    const learn = (from: string, ucis: readonly string[]) => { for (const m of playLine(from, ucis)) known.add(`${positionKey(m.fenBefore)} ${m.uci}`); };
    const learnSans = (from: string, sans: readonly string[]) => {
      let at = from;
      for (const san of sans) {
        const m = questionMove(at, san);
        if (!m) return;
        known.add(`${positionKey(at)} ${m.uci}`);
        at = m.fenAfter;
      }
    };
    for (const placed of this.all) {
      const { board, fen, engine, then } = placed;
      learn(board.startFen, [...board.moves, ...then]);
      for (const moves of this.fromThere(placed)) learn(INITIAL_FEN, moves);
      for (const { question, answer } of engine.calls) {
        if (!answer) continue;
        const at = placeQuestion(fen, question);
        learn(fen, at.played.map((m) => m.uci));
        for (const c of [...answer.candidates, ...(answer.likely ?? []), ...(answer.move ? [answer.move] : [])]) learnSans(at.fen, [c.san, ...c.line.split(' ').filter(Boolean)]);
        if (answer.move && at.move) for (const r of answer.move.replies) learnSans(playUci(at.fen, at.move.uci)!.fenAfter, [r.san, ...r.line.split(' ').filter(Boolean)]);
      }
    }
    const steps: string[] = [];
    let at = this.placed!.fen;
    for (const san of line) {
      const m = questionMove(at, san.replace(/^\d+(?:\.+|…)\s*/, ''));
      if (!m || !known.has(`${positionKey(at)} ${m.uci}`)) break;
      steps.push(m.uci);
      at = m.fenAfter;
    }
    return steps;
  }
}
