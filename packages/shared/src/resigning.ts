// Resigning a game that could still be saved. Players of one rating differ in it more than in most things they do
// on the board, and it is theirs to change tomorrow (docs/research/play-questions.md). The app says it and stops:
// whether to play on in a lost game is the Player's own business.
import type { Side } from './chess.ts';
import type { GradedMove } from './analysis.ts';
import { scoreToCp, standing, winningChances } from './grader.ts';
import { terminationOf } from './move-times.ts';
import { scoreAfterPly } from './position-score.ts';
import type { GameDetail, Review } from './protocol.ts';

/**
 * No further behind than this by the app's Engine, a rook or so, players who go on still win or draw about 1 game in 5.
 * A little further it is 1 in 6, and most resignations come later still.
 */
const COULD_BE_SAVED = -360;
/**
 * Whether the loser of a game against another person resigned, or was checkmated: Lichess calls both "Normal", and only
 * the last position tells them apart.
 */
export function resignedOrMated({ pgn, source, result }: Pick<GameDetail, 'pgn' | 'source' | 'result'>): boolean {
  if (source === 'engine' || !/^(1-0|0-1)$/.test(result)) return false;
  const how = terminationOf(pgn);
  return / by resignation$/i.test(how) || (how === 'Normal' && (source === 'lichess' || /^\[Site "https:\/\/lichess\.org\//im.test(pgn)));
}

/** The last position as one side's score, in hundredths of a pawn; a mate counts as more than any material. Undefined for a game without moves. */
export function endFor(moves: readonly GradedMove[], side: Side): number | undefined {
  const at = scoreAfterPly(moves, moves.length);
  return at ? (at.pov === side ? 1 : -1) * scoreToCp(at.score) : undefined;
}

/** Whether the side with this score at the end could still have saved the game. One that was checkmated couldn't. */
export const couldBeSaved = (score: number): boolean => score >= COULD_BE_SAVED;

/** How somebody with this score at the end stood, if no worse than the other side: resigning then cost more than their mistakes. */
export function gaveUpUnbeaten(score: number): 'winning' | 'better' | 'level' | undefined {
  const stood = standing(winningChances({ cp: score }));
  return stood === 'worse' || stood === 'losing' ? undefined : stood;
}

/** What players of the Player's strength still make of such positions, for the end of a sentence. */
export const STILL_SAVED = 'players of your strength still win or draw about 1 game in 5';

/** Whether the Player resigned the reviewed game, and whether it could still be saved then. Undefined for any other end. */
export function resignation(game: Pick<GameDetail, 'pgn' | 'source' | 'result'>, { playerSide, result, moves }: Pick<Review, 'playerSide' | 'result' | 'moves'>): 'early' | 'lost' | undefined {
  const score = endFor(moves, playerSide);
  if (score === undefined || result !== (playerSide === 'white' ? '0-1' : '1-0') || !resignedOrMated(game) || moves.at(-1)?.san.endsWith('#')) return undefined;
  return couldBeSaved(score) ? 'early' : 'lost';
}

/** Whether the Player resigned the reviewed game too early. */
export const resignedEarly = (...ended: Parameters<typeof resignation>): boolean => resignation(...ended) === 'early';
