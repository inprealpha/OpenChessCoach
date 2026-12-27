// The Player's games that an answer of the Coach's names by a move, such as "31… Bf3 on Thursday", for the Player to
// open there. The Coach is told nothing about it: the app looks the moves up, and where more than one game could be
// meant, the move stays plain text.
import { playLine, SAN_IN_TEXT, tidySan } from '@chess-coach/shared/chess';
import type { NamedGame } from '@chess-coach/shared/coach/types';
import type { AppContext } from './handlers/index.ts';
import { dayOf, gameLine } from './lately.ts';
import { ownRows } from './player-picture.ts';

/** Every saved game, to SQLite. */
const EVERY = -1;
/** Whether only one of more games than this had a move isn't looked at: each would be played through, and hardly ever does only one. */
const TOO_MANY = 40;

/** Up to here many games go the same way. Later, the same move with the same number in two games that the Coach heard of hardly happens. */
const ALIKE = 20;

const NUMBERED = new RegExp(String.raw`(?<![\d.])(\d{1,3})\s?(\.{3}|…|\.)\s?${SAN_IN_TEXT.source.replace(String.raw`(?<![\w-])`, '')}[+#!?]*`, 'g');

interface Named {
  text: string;
  ply: number;
  san: string;
}

/** The moves that a text names with their number. */
const movesIn = (text: string): Named[] => [...text.matchAll(NUMBERED)].map(([all, n, dots, san]) => ({ text: all, ply: 2 * Number(n) - Number(dots === '.'), san: tidySan(san!) }));
const names = (text: string, { ply, san }: Named) => movesIn(text).some((m) => m.ply === ply && m.san === san);

/**
 * `told`: what the Coach was given for this answer, line by line; a game's own line begins with `gameLine`. `before`: its
 * earlier answers, which it may still speak of. They can mean another game only where games are alike.
 */
export function gamesNamed({ db, clock }: AppContext, answer: string, told: readonly string[], before: readonly string[] = []): NamedGame[] {
  const moves = movesIn(answer);
  if (!moves.length) return [];
  const now = clock.now();
  const rows = ownRows(db, EVERY).map((game) => ({ game, moves: game.moves.split(' ') }));
  return moves.flatMap((named) => {
    const { ply, san, text } = named;
    const to = san.startsWith('O') ? undefined : san.match(/[a-h][1-8]/g)!.at(-1);
    const maybe = rows.filter((r) => r.moves[ply - 1] && (!to || r.moves[ply - 1]!.slice(2, 4) === to));
    const had = (of: typeof maybe) => of.filter((r) => playLine(r.game.start_fen, r.moves.slice(0, ply)).at(-1)?.san.replace(/[+#]/, '') === san).map((r) => r.game);
    const lines = [...told, ...(ply <= ALIKE ? before : [])].filter((line) => names(line, named));
    // The day first, as the rest of a game's line plays the game through.
    const meant = had(maybe.filter(({ game }) => lines.some((line) => line.startsWith(dayOf(game.played_at, now)) && line.startsWith(gameLine(game, now)))));
    // Told of the move in one game and nowhere else, or it was only ever played in one.
    const one = meant.length === 1 && lines.every((line) => line.startsWith(gameLine(meant[0]!, now))) ? meant : maybe.length > TOO_MANY ? [] : had(maybe);
    const [game] = one.length === 1 ? one : [];
    return game ? [{ text, gameId: game.id, ply }] : [];
  });
}
