// The tempting moves of a Coach call (ADR 0011): Maia-3 on the desktop
// guesses the moves many players at the Player's level would reach for, and the desktop's Engine
// grades each one as it grades a move the Player asks about, before the brief is built. The guess
// starts alongside the Engine's other searches.
import { INITIAL_FEN, playSan, positionKey, turnOf, type Side } from '@chess-coach/shared/chess';
import type { Candidate } from '@chess-coach/shared/analysis';
import type { CoachAsk } from '@chess-coach/shared/coach/types';
import type { CoachJob } from '@chess-coach/shared/protocol';
import type { AskPeople } from '../coach/engine-tool.ts';
import type { EngineService } from '../engine/service.ts';
import { DEFAULT_RATING } from './port.ts';
import type { TemptingMovesResult, TemptingMovesService } from './service.ts';

/**
 * The jobs whose brief gets tempting moves. Why Questions and Review moments, where the Coach has
 * room to say why the obvious move fails; Hints, only from the local model, to point at a trap
 * without naming it; never Live Coaching, which must stay short, nor Lesson turns, which have the
 * players' own popularity list.
 */
export const TEMPTING_JOBS: readonly CoachJob[] = ['why', 'review-moment', 'hint'];
/** How many tempting moves a brief gets. */
export const TEMPTING_COUNT = 3;

export interface Guess {
  service: TemptingMovesService;
  /** The position, and the Player's side when it is known. */
  fen: string;
  playerSide?: Side | undefined;
  /** The Player's rating on the Lichess blitz scale (see rating.ts). */
  rating: number | undefined;
  /** Why Questions inside Lessons and puzzles stay on the exercise. */
  practice?: boolean;
  /** The opponent's, when a game's record gives it (#33). */
  opponentRating?: number | undefined;
  /** The game up to the position: its first position and its moves in UCI. */
  history: { startFen: string; moves: readonly string[] };
  signal?: AbortSignal;
}

/** Starts a local guess for a Coach job, or undefined when the job gets none. */
export function guessTempting(job: CoachJob, guess: Guess): Promise<TemptingMovesResult> | undefined {
  if (!TEMPTING_JOBS.includes(job)) return undefined;
  // The moves "many players at your level would reach for" only fit the Player's own turn.
  if (guess.playerSide && turnOf(guess.fen) !== guess.playerSide) return undefined;
  if (guess.service.status().source === 'off') return undefined;
  const { startFen, moves } = guess.history;
  const rating = guess.rating ?? DEFAULT_RATING;
  const compare = job !== 'hint' && !guess.practice && guess.rating !== undefined;
  const out = guess.service.suggest({
    startFen,
    moves,
    rating,
    // Without the game's record, the opponent's rating isn't known: Players mostly meet opponents near their own.
    opponentRating: guess.opponentRating ?? rating,
    count: TEMPTING_COUNT,
    ...(guess.signal ? { signal: guess.signal } : {}),
  }, compare);
  // A request the Engine then refuses never reads the guess: don't let it fail unseen.
  out.catch(() => undefined);
  return out;
}

/**
 * What people at this level play after a line from the position, for the Engine's answers to the
 * Coach (ADR 0028): each side at its own rating. Undefined without a model.
 */
export function peopleFrom({ service, fen, playerSide, rating = DEFAULT_RATING, opponentRating = rating, history }: Omit<Guess, 'practice' | 'signal'>): AskPeople | undefined {
  if (service.status().source === 'off') return undefined;
  const playersTurn = !playerSide || turnOf(fen) === playerSide;
  return (line, signal) => {
    const player = playersTurn === (line.length % 2 === 0);
    return service.shares({
      startFen: history.startFen,
      moves: [...history.moves, ...line],
      rating: player ? rating : opponentRating,
      opponentRating: player ? opponentRating : rating,
      count: TEMPTING_COUNT,
      ...(signal ? { signal } : {}),
    });
  };
}

/**
 * The game up to `fen` from a client's SAN moves, when they are the game from its usual start and
 * lead to `fen`; otherwise `fen` alone, as for a position set up by hand. Maia-3 reads the last 8
 * positions, and a history that doesn't end at `fen` would describe a different game.
 */
export function historyFromSans(fen: string, sans: readonly unknown[]): Guess['history'] {
  let current = INITIAL_FEN;
  const moves: string[] = [];
  for (const san of sans) {
    const played = typeof san === 'string' ? playSan(current, san) : undefined;
    if (!played) return { startFen: fen, moves: [] };
    moves.push(played.uci);
    current = played.fenAfter;
  }
  return positionKey(current) === positionKey(fen) ? { startFen: INITIAL_FEN, moves } : { startFen: fen, moves: [] };
}

/**
 * The ask with its tempting moves graded by the Engine: an Engine candidate as it is, any other as
 * `gradeAsked` grades a move the Player asks about, cached like the brief's other searches. A Hint,
 * which must stay quick, keeps only those among the Engine's candidates: no search of its own.
 * Records where they came from for the call log.
 */
export async function withTempting(ask: CoachAsk, guess: Promise<TemptingMovesResult> | undefined, engine: EngineService, signal?: AbortSignal): Promise<CoachAsk> {
  if (!guess) return ask;
  const result = await guess;
  if (result.source === 'off') return ask;
  const moves = ask.job === 'hint' ? result.moves.filter((uci) => ask.candidates.some((c) => c.uci === uci)) : result.moves;
  const tempting: Candidate[] = await Promise.all(
    moves.map(async (uci) => ask.candidates.find((c) => c.uci === uci) ?? (await engine.gradeAsked(ask.fen, uci, signal)).move),
  );
  return {
    ...ask,
    ...(tempting.length ? { tempting } : {}),
    ...(result.source === 'maia' && result.moreLikely ? { moreLikely: result.moreLikely } : {}),
    temptingFrom: { source: result.source, moves: result.moves, ms: result.ms },
  };
}
