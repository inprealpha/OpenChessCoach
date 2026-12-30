// What clients send when they want the Coach, and what they get back after the guard.
import type { CheckedLine } from './engine-tool.ts';
import type { Candidate } from '../analysis.ts';
import { SIDE_NAMES, type Side } from '../chess.ts';
import type { Score } from '../engine.ts';
import type { MoveGrade, Standing } from '../grader.ts';
import type { WinLost } from '../overview.ts';
import type { PositionScore } from '../position-score.ts';
import type { CoachJob, ClientJob } from '../protocol.ts';
import type { Threat } from '../threat.ts';
import type { PlayTopic } from '../traits.ts';
import type { PlanStep } from '../plan.ts';

export type Brush = 'green' | 'blue' | 'red' | 'yellow';

/** Ready-made Review prompts are never a report of what the Player was thinking. */
export const REVIEW_REFLECTIONS: readonly string[] = [
  'How could I spot their reply?',
  'I rushed. What did I miss?',
];

export interface Arrow {
  from: string;
  to: string;
  brush: Brush;
}

/** The two answers to whether a move is a mistake, as the Coach reads them. */
export const JUDGED = ['a mistake', 'no mistake'] as const;
export type Judged = (typeof JUDGED)[number];

/** A question of the app's about a mistake that came back, and what they answered on other days, newest first. */
export interface WeAsked { asked: string; before: string[] }

/**
 * What a client sends when it wants the Coach: the position and the moves played, never Engine
 * findings. The desktop's Engine computes every fact in the brief.
 */
export interface CoachRequest {
  /** A Review's overview is never asked for by a client: the desktop makes it from its own Review. */
  job: ClientJob;
  /** Follow-up questions in the same thread share a short summary, never the full history. */
  threadId?: string;
  /** The position under discussion: before the move, if there is one. */
  fen: string;
  /** SAN moves that led to `fen`. The brief keeps only the most recent. */
  recentMoves: string[];
  /** How many of them, from the first on, other people played: the Player met the position after those. */
  othersMoves?: number;
  /** The Player was shown the move and said what it does. They didn't play it. */
  judged?: Judged;
  /** What the app asked the Player on the screen, when their question is the answer to it: about a mistake they work on and made again. */
  weAsked?: string;
  playerSide?: Side;
  /** The move under discussion, in UCI, played from `fen`. */
  moveUci?: string;
  /** The Player's question or typed answer. */
  question?: string;
  /** The words about the move that the screen shows, the Coach's or the app's, so that "I don't get the last part" has a last part. */
  shown?: string;
  /** Lesson context: its bundled notes. */
  lesson?: CoachAsk['lesson'];
  /** Sent with every Coach call during a Lesson. */
  lessonFocus?: CoachAsk['lessonFocus'];
  /** See `CoachAsk`. */
  toFind?: string;
  /**
   * The game a Review's Why Question is about: the desktop then scores the positions either side of
   * the move from that Review's graded moves, as the Review shows them. With a question about the
   * Player's own chess: the game whose summary they ask it under.
   */
  gameId?: number;
  /** The Player's game that a second chance is from, once its answer is on the screen: the Coach hears how that game went. */
  fromGame?: number;
  /** With a question about the Player's own chess: the board beside the conversation. */
  board?: BoardOnScreen;
  /**
   * The screen hides the Winning Chances bar so it doesn't give the answer away, as a Lesson and a
   * Puzzle do: the brief then leaves them out as well, and which mistakes wait in Second chances.
   */
  hideWinningChances?: boolean;
  /**
   * The side whose Winning Chances the screen's bar names, when it isn't the Player's: White on the
   * Board, as on Lichess (#52). The brief quotes that side's, so the Coach quotes the bar.
   */
  chancesSide?: Side;
}

/** A position the Coach put beside its answer, as the moves that lead there: only the desktop makes one (board-tool.ts). */
export interface ShownBoard {
  startFen: string;
  /** In UCI, up to the position. */
  moves: string[];
  /** The Player's side, at the bottom of the board. */
  side: Side;
  title: string;
  /** The game it is from. */
  gameId?: number;
  /** The Player is to find the move here. */
  find?: true;
  /** With `find`: what they played there, in UCI, to say once it is found. */
  played?: string;
  /** How it goes on, in UCI, for the Player to step through. */
  line?: string[];
}

/** The board as it stands when the Player asks something. */
export interface BoardOnScreen extends Pick<ShownBoard, 'startFen' | 'moves' | 'side' | 'title' | 'gameId' | 'find'> {
  /** The move they last tried there, in UCI. */
  tried?: string;
}

/** A move of a reviewed game, as a Review's overview names it. */
export interface GameMoveFact {
  ply: number;
  side: Side;
  uci: string;
  san: string;
  /** As a scoresheet writes it: "11. Bxf7+", "24… Nxf2". */
  label: string;
  grade: MoveGrade;
  /** How the Player stood before and after it, whoever played it. */
  stood?: { before: Standing; after: Standing };
}

/**
 * The whole game for a Review's overview, from the Review's own graded moves. What the key moments
 * say, such as the better moves, is left out.
 */
export interface GameFacts {
  opening: string;
  result: string;
  /** The key moments, the other moves that stood out on both sides (see `pickStandouts`) and the one that settled the game, in game order. */
  moves: (GameMoveFact & { only: boolean; /** A bad move after which one side stood winning to the end. */ decided?: true })[];
  /** How the Player stood when it stopped, unless mate or a drawn position ended it. */
  end?: Standing;
  /** The Player was winning and didn't win, which the app says above the overview in these words. */
  winLost?: WinLost;
  /** The Player lost because their time ran out, which the app says above the overview too. */
  lostOnTime?: true;
  /** How many moves the Player took back when the game stopped for them. They aren't among the game's moves. */
  takenBack?: number;
}

/** A Coach request with the desktop Engine's facts added. Every chess fact in it comes from the Engine. */
export interface CoachAsk {
  job: CoachJob;
  /** What the app has counted in the Player's own games: everything for a question about themselves, else only what is about this move. Only the desktop sets it. */
  player?: string[];
  /** Their newest games with what went wrong in each, for something they typed. Only the desktop sets it. */
  lately?: string[];
  /** With `lately`: what the Coach has told them about their play before (told.ts). Only the desktop sets it. */
  told?: string[];
  /** With `lately`: what the Player says is so about them (`Settings.corrections`). Only the desktop sets it. */
  corrections?: string[];
  /** The game the question is about, all of it: they ask about its opening from a move much later. Only the desktop sets it. */
  wholeGame?: { ended: string; moves: string; story?: string };
  /** With a question under a game's summary: which game that is, and what the screen says of it. Only the desktop sets it. */
  thisGame?: string;
  /** Follow-up questions in the same thread share a short summary, never the full history. */
  threadId?: string;
  /** The position the candidates were computed in: before the move under discussion, if there is one. */
  fen: string;
  /** SAN moves that led to `fen`. The brief keeps only the most recent. */
  recentMoves: string[];
  /** How many of them, from the first on, other people played. */
  othersMoves?: number;
  judged?: Judged;
  weAsked?: WeAsked;
  playerSide?: Side;
  /** The move under discussion, played from `fen`. */
  move?: { uci: string; san: string; grade: MoveGrade; playedScore: Score; draw?: string };
  /** The Engine's candidate moves in `fen`, best first. */
  candidates: Candidate[];
  /**
   * The moves in `fen` a Why Question names, besides the move: a candidate as it is, and any other
   * graded by the desktop's Engine as it grades a move, with its score for the side that plays it
   * and the Engine's line after it. Only the desktop sets them.
   */
  asked?: Candidate[];
  /**
   * The scores the screen shows for `fen` and for the position after `move` when they aren't the
   * Engine's best line there: a Review scores each position with the graded move that led to it.
   * Only the desktop sets them.
   */
  positionBefore?: PositionScore;
  positionAfter?: PositionScore;
  /** The Engine's candidate replies after `move`, best first. */
  replies?: Candidate[];
  /** What the opponent threatens in `fen`, when the Engine finds a real threat. Only the desktop sets it. */
  threat?: Threat;
  /** The opponent's move the Player says they saw coming (see `moveFeared`), as the Engine scores it had the Player passed. Only the desktop sets it. */
  feared?: Candidate;
  /** The Player's question or typed answer. */
  question?: string;
  /** Lesson context: its bundled notes. */
  lesson?: {
    /** The Lesson's name: an opening, a Theme or an endgame. */
    opening: string;
    notes: string;
  };
  /**
   * During a Lesson, on every Coach call (a Lesson turn, a Why Question): the Lesson's name,
   * its learning goal and the current part's key idea, so the Coach stays on the Lesson's point.
   * The brief's `focus` uses the same names.
   */
  lessonFocus?: { lesson: string; learningGoal: string; keyIdea: string };
  /**
   * The Lesson's move that the Player still has to find, in SAN: this decision's after another move, and otherwise the
   * next one's. The Coach's words never give it away, and only a Why Question's brief holds it (see `Brief.focus`).
   */
  toFind?: string;
  /** The opening this game came from, by its moves, for a Player who wishes to hear it. Only the desktop sets it. */
  openingName?: string;
  /** For a Review's overview: the whole game. */
  game?: GameFacts;
  /** What the Player has just read about the move, for the Coach not to say again and to know what "that" is. In a Review the desktop sets it. */
  shown?: string;
  /** The owner didn't play this game: its `playerSide` is the side the Review follows, not the Player's (#33). Only the desktop sets it. */
  ownGame?: false;
  /** The screen hides the Winning Chances bar (a Lesson or a Puzzle), so the brief leaves them out. */
  hideWinningChances?: boolean;
  /** The side whose Winning Chances the screen's bar names, when it isn't `playerSide` (the Board: White). */
  chancesSide?: Side;
}

/** What a Coach implementation returns before the guard. */
export interface CoachRawReply {
  text: string;
  arrows: { uci: string; brush: Brush }[];
  highlights: string[];
  /** Moves to step through from the board it showed, in SAN. */
  line?: string[];
  /** What the Player can start from this answer, by its name in the list the call came with. */
  start?: string;
  /** The steps of a plan they asked for, by the same names. */
  plan?: string[];
  /** What the Coach took for a lasting wish in the Player's message. */
  wish?: string;
  /** What the Player's message told about themselves, in their words. */
  aboutThem?: string;
  /** What the call cost, when the Coach reports it. Logged, never shown. */
  usage?: CoachUsage;
}

/** One Coach call's cost: tokens, turns and time, as the Claude Agent SDK reports them. */
export interface CoachUsage {
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  turns: number;
  ms: number;
  /** The SDK's estimate of what the call would cost at API prices, in US dollars. */
  costUsd: number;
  /** The exact models the call ran on, as the model alias resolved. */
  models: string[];
}

/** Something false the Coach wrote about a move, and what the Engine shows instead. */
export interface FoundFalse {
  said: string;
  because: string;
}

/** A move of the answer's that was played in one of the Player's games, as the answer writes it. */
export interface NamedGame {
  text: string;
  gameId: number;
  ply: number;
}

/** What the button after a found move says, and asks the Coach: the next one on the same topic. */
export const ANOTHER = 'Another one';

/** The starts that depend on what the answer is about, by the names the Coach gives them. */
export const THIS_AGAIN = 'Again: this position';
/** The Player may want the other side too, to see how it feels. */
export const FROM_HERE = { white: 'Game: from this position as White', black: 'Game: from this position as Black' } as const satisfies Record<Side, string>;
/** Where the move they ask about is taken back for whoever made it, to play on with that move all the same: “it doesn’t lose, let me prove it”. */
export const withMove = (san: string, side: Side): string => `Game: with ${san} played, as ${SIDE_NAMES[side]}`;

/** What the button of an answer opens. Only the desktop makes one (starts.ts). */
export type Start =
  /** Second chances, at this position (`positionKey`) or wherever it is. */
  | { kind: 'again'; position: string }
  | { kind: 'chances'; /** Those of the game the answer is about. */ gameId?: number }
  | { kind: 'safe-moves' }
  | { kind: 'puzzles' | 'lesson'; id: string; name: string }
  | { kind: 'review'; gameId: number }
  /** An Engine Game: any, one of the Player's own openings, or one from a position. */
  | { kind: 'game' }
  /** An Engine Game against somebody who begins as a person the Player names there. */
  | { kind: 'somebody' }
  /** One of their won games that got away, from where it was won. */
  | { kind: 'got-away'; gameId?: number }
  | { kind: 'opening'; name: string; side: Side }
  | { kind: 'from-here'; startFen: string; moves: string[]; side: Side };

/** What clients receive: the guarded reply. */
export interface CoachReply {
  text: string;
  arrows: Arrow[];
  highlights: string[];
  /** How many things the guard removed. */
  stripped: number;
  model: string;
  /** How many questions the Coach asked the Engine while it answered. */
  engineQuestions: number;
  /** The lines the Engine looked at for this answer, for the Player to play through on the board. */
  checked?: CheckedLine[];
  /** The Player's games it names, in the order of its words, where only one can be meant. */
  games?: NamedGame[];
  /** The position it put on the board. `arrows` belong to it. */
  board?: ShownBoard;
  /** What the Player can start from here. */
  start?: Start;
  /** The plan it makes, which the Player can keep on the main menu. */
  plan?: PlanStep[];
  /** The piece of work it advises, which the Player can keep on the main menu. */
  work?: PlayTopic;
  /** What was false in it, when that was the whole reason why the Player's move fails and only the better move is left. */
  lostReason?: FoundFalse[];
  /** A way of being taught the Player asked for in this message, in their words, for the app to offer to keep. */
  wish?: string;
  /** Something about themselves the Player told in this message, in their words, for the app to offer to remember. */
  aboutThem?: string;
}
