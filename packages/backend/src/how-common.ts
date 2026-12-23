// Which moves players at the Player's rating are likely to make in a position (Maia-3), and how many of
// those go wrong (the Engine). No Coach call.
import type { GradedMove } from '@chess-coach/shared/analysis';
import { alreadyGraded } from '@chess-coach/shared/chance-answer';
import type { Analysis } from '@chess-coach/shared/engine';
import { isBadGrade } from '@chess-coach/shared/grader';
import { COMMON, RARE_MOVE } from '@chess-coach/shared/how-common';
import { isDecided } from '@chess-coach/shared/key-moments';
import { RATING_FOR_LEVEL } from '@chess-coach/shared/opponent';
import type { GameDetail } from '@chess-coach/shared/protocol';
import { gamePitch, gameRatings, ownersGame } from './game-pitch.ts';
import type { AppContext } from './handlers/index.ts';
import { getProfile } from './profile.ts';
import { DEFAULT_RATING } from './tempting-moves/port.ts';

/** How likely players of the Player's rating are to make each move, by Maia-3 on this desktop; undefined without it. */
export async function guessAt(app: AppContext, game: GameDetail, ply: number, unrated: number = DEFAULT_RATING, signal = app.stopping): Promise<ReadonlyMap<string, number> | undefined> {
  const { maia } = gamePitch(app.db, game);
  const rating = maia.rating ?? gameRatings(game)[game.playerSide] ?? unrated;
  const guess = await app.temptingMoves.suggestMaia({
    startFen: game.startFen, moves: game.moves.slice(0, ply - 1), rating, opponentRating: maia.opponentRating ?? rating, signal,
  });
  return guess?.probabilities;
}

/**
 * The share of the likely moves that go wrong, and the likeliest of those. Undefined as soon as the
 * share can't reach `atLeast`, so most positions take few searches. `known` are moves already graded.
 */
export async function shareWrong(likely: ReadonlyMap<string, number>, known: (uci: string) => boolean | undefined, goesWrong: (uci: string) => Promise<boolean>, atLeast: number): Promise<{ share: number; trap: string } | undefined> {
  const usual = [...likely].filter(([, chance]) => chance >= RARE_MOVE).sort((a, b) => b[1] - a[1]);
  const all = usual.reduce((sum, [, chance]) => sum + chance, 0);
  let bad = 0;
  let trap: string | undefined;
  let open = 0;
  const unknown: typeof usual = [];
  for (const [uci, chance] of usual) {
    const wrong = known(uci);
    if (wrong === undefined) {
      open += chance;
      unknown.push([uci, chance]);
    } else if (wrong) bad += chance;
  }
  for (const [uci, chance] of unknown) {
    if ((bad + open) / all < atLeast) return undefined;
    open -= chance;
    if (!(await goesWrong(uci))) continue;
    bad += chance;
    trap ??= uci;
  }
  if (!all || bad / all < atLeast) return undefined;
  return { share: bad / all, trap: usual.find(([uci]) => uci === trap || known(uci))![0] };
}

/** How many players at the Player's level go wrong where the Player did (`wentWrongToo`); undefined when that isn't common or can't be told. */
export async function howCommon(app: AppContext, game: GameDetail, move: GradedMove, signal: AbortSignal): Promise<number | undefined> {
  const profile = getProfile(app.db);
  if (move.side !== game.playerSide || !isBadGrade(move.grade) || isDecided(move) || !ownersGame(profile, game)) return undefined;
  const likely = await guessAt(app, game, move.ply, RATING_FOR_LEVEL[profile.level], signal);
  if (!likely) return undefined;
  const mistake = { ...move, replies: [] };
  const seen = new Map<string, Analysis>();
  return (await shareWrong(
    likely,
    (uci) => {
      const graded = alreadyGraded(mistake, uci)?.move.grade;
      return graded && isBadGrade(graded);
    },
    async (uci) => {
      const [tried] = await app.desktopEngine.sweep([uci], move.fenBefore, signal, seen, 'player');
      return !!tried && isBadGrade(tried.grade);
    },
    COMMON,
  ))?.share;
}
