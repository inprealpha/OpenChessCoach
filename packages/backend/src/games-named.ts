// The Player's games that an answer of the Coach's names by a move, such as "31… Bf3 on Thursday", for the Player to
// open there. The Coach is told nothing about it: the app looks the moves up, and where more than one game could be
// meant, the move stays plain text.
import { playLine } from '@chess-coach/shared/chess';
import { movesNamed, names, type NamedMove } from '@chess-coach/shared/coach/moves-named';
import type { NamedGame } from '@chess-coach/shared/coach/types';
import type { AppContext } from './handlers/index.ts';
import { askedAbout, dayOf, gameLine } from './lately.ts';
import { withGame, type OwnGame } from './player-picture.ts';

/** Every saved game, to SQLite. */
const EVERY = -1;
/** Whether only one of more games than this had a move isn't looked at: each would be played through, and hardly ever does only one. */
const TOO_MANY = 40;

/** Up to here many games go the same way. Later, the same move with the same number in two games that the Coach heard of hardly happens. */
const ALIKE = 20;

/** The games in which a move with that number was played. */
const hadIn = (rows: readonly { game: OwnGame; moves: string[] }[], { ply, san }: NamedMove): OwnGame[] => {
  const to = san.startsWith('O') ? undefined : san.match(/[a-h][1-8]/g)!.at(-1);
  return rows.filter((r) => r.moves[ply - 1] && (!to || r.moves[ply - 1]!.slice(2, 4) === to))
    .filter((r) => playLine(r.game.start_fen, r.moves.slice(0, ply)).at(-1)?.san.replace(/[+#]/, '') === san).map((r) => r.game);
};
const withMoves = (games: readonly OwnGame[]) => games.map((game) => ({ game, moves: game.moves.split(' ') }));

/** Whether any of the Player's games has the move, whatever the Coach was told of. */
export const wasPlayed = (app: AppContext, named: NamedMove): boolean => hadIn(withMoves(askedAbout(app, EVERY)), named).length > 0;

/**
 * `told`: what the Coach was given for this answer, line by line; a game's own line begins with `gameLine`. `before`: its
 * earlier answers, which it may still speak of. They can mean another game only where games are alike. `asked`: the game
 * they ask about, which a move of it means unless the Coach was told of the move in another.
 */
export function gamesNamed(app: AppContext, answer: string, told: readonly string[], before: readonly string[] = [], asked?: OwnGame): NamedGame[] {
  const moves = movesNamed(answer);
  if (!moves.length) return [];
  const now = app.clock.now();
  const rows = withMoves(withGame(askedAbout(app, EVERY), asked));
  return moves.flatMap((named) => {
    const { ply, san, text } = named;
    const to = san.startsWith('O') ? undefined : san.match(/[a-h][1-8]/g)!.at(-1);
    const maybe = rows.filter((r) => r.moves[ply - 1] && (!to || r.moves[ply - 1]!.slice(2, 4) === to));
    const had = (of: typeof maybe) => hadIn(of, named);
    const lines = [...told, ...(ply <= ALIKE ? before : [])].filter((line) => names(line, named));
    // The day first, as the rest of a game's line plays the game through.
    const meant = had(maybe.filter(({ game }) => lines.some((line) => line.startsWith(dayOf(game.played_at, now)) && line.startsWith(gameLine(game, now)))));
    // Told of the move in one game and nowhere else, or it was only ever played in one.
    const one = meant.length === 1 && lines.every((line) => line.startsWith(gameLine(meant[0]!, now))) ? meant : asked && had(maybe).some((g) => g.id === asked.id) && !told.some((line) => names(line, named) && !line.startsWith(gameLine(asked, now))) ? [asked] : maybe.length > TOO_MANY ? [] : had(maybe);
    const [game] = one.length === 1 ? one : [];
    return game ? [{ text, gameId: game.id, ply }] : [];
  });
}
