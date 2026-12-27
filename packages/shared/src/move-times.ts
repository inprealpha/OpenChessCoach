// How long each move of a game took, from the clock times in its PGN, and what that says. The app states
// it and stops: advice to slow down isn't supported by what was measured, as most quick moves are fine.
import { makeComment, parseComment, parsePgn } from 'chessops/pgn';
import type { Side } from './chess.ts';

export interface MoveTime {
  /** Seconds the move took. */
  spent: number;
  /** Seconds on the player's clock when their turn began. */
  left: number;
}

/** The time control of a game with a clock, in seconds; undefined for one played over days, or when the PGN doesn't say. */
export function timeControl(headers: { get(name: string): string | undefined }): { base: number; increment: number } | undefined {
  const m = headers.get('TimeControl')?.trim().match(/^(\d+)(?:\+(\d+))?$/);
  return m ? { base: Number(m[1]), increment: Number(m[2] ?? 0) } : undefined;
}

export interface GameTimes {
  base: number;
  /** By ply, from 0. Undefined for each side's first move, before which not every site's clock runs, and where the PGN has no time. */
  moves: (MoveTime | undefined)[];
  /** Seconds each side had left at its last move. */
  end: Partial<Record<Side, number>>;
}

/** Undefined for a game with no move times: one played over days, or imported before the app kept them. */
export function gameTimes(pgn: string): GameTimes | undefined {
  if (!pgn.includes('[%clk')) return undefined;
  const game = parsePgn(pgn)[0];
  const control = game && timeControl(game.headers);
  if (!control) return undefined;
  const clocks = [...game.moves.mainline()].map(clockOf);
  const blackFirst = game.headers.get('FEN')?.split(' ')[1] === 'b';
  const end: GameTimes['end'] = {};
  clocks.forEach((left, i) => { if (left !== undefined) end[(i % 2 === 1) === blackFirst ? 'white' : 'black'] = left; });
  return {
    base: control.base,
    moves: clocks.map((after, i) => {
      const left = clocks[i - 2];
      // More than before the move: the opponent gave them time.
      return left === undefined || after === undefined ? undefined : { left, spent: Math.max(0, left + control.increment - after) };
    }),
    end,
  };
}

/** Seconds on the clock after a move, from its comments in a PGN. */
export const clockOf = ({ comments }: { comments?: string[] }): number | undefined => comments?.map((c) => parseComment(c).clock).find((c) => c !== undefined);

/** The same comment again, for a PGN. */
export const clockComment = (clock: number): string => `{${makeComment({ clock })}}`;

/**
 * A move played at once with plenty of time, and one with hardly any left. In rapid games about one mistake in five
 * is so quick, in blitz hardly any; about one mistake in twenty of a blitz game comes with so little time.
 * Wider, the line would stand at every other move (docs/research/play-questions.md).
 */
const QUICK = 3;
export const PLENTY = 300;
const SHORT = 20;
export const isQuick = ({ spent, left }: MoveTime): boolean => Math.floor(spent) <= QUICK && left >= PLENTY;

const count = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;

/** What the clock says about a mistake of the Player's; undefined where it says nothing. It names the move, as it stands below the better one. */
export function timeSays(times: GameTimes | undefined, { ply, san }: { ply: number; san: string }): string | undefined {
  const time = times?.moves[ply - 1];
  if (!times || !time) return undefined;
  if (isQuick(time)) return `You played ${san} in ${count(Math.max(1, Math.floor(time.spent)), 'second')}, with ${Math.floor(time.left / 60)} minutes left.`;
  // In bullet everybody has seconds left.
  return time.left <= Math.min(SHORT, times.base / 10) ? `You had ${count(Math.max(1, Math.floor(time.left)), 'second')} left.` : undefined;
}

/** "8:12", or "1:02:05". */
export function clockText(seconds: number): string {
  const s = Math.floor(seconds);
  const [h, m] = [Math.floor(s / 3600), Math.floor(s / 60) % 60];
  return `${h ? `${h}:${String(m).padStart(2, '0')}` : m}:${String(s % 60).padStart(2, '0')}`;
}

// ---------- Over many games ----------

/** The Player's clock in games of one kind, such as "Lichess blitz". */
export interface ClockRecord {
  name: string;
  games: number;
  lost: number;
  /** Lost because their time ran out, and of those, in a winning position. */
  onTime: number;
  winning: number;
  /** The share of their time they had left when they lost otherwise, half the games more and half less; undefined for fewer than five with move times. */
  left?: number;
}

interface Quick {
  of: number;
  quick: number;
}

export interface PlayerClock {
  kinds: ClockRecord[];
  /** Moves with five minutes or more left while the game was open, and how many of them were played within three seconds; the same of the mistakes among them. */
  moves: Quick;
  mistakes: Quick;
}

/** The site's words for a pool, by what is typical in it: the share of losses that are on time, and of the time left in other losses. Lichess, November 2026, the same from 600 to 2000 within a few points. */
const TYPICAL: Record<string, { onTime: string; left?: number }> = {
  bullet: { onTime: 'about half' },
  blitz: { onTime: 'about 1 in 4', left: 45 },
  rapid: { onTime: 'about 1 in 10', left: 60 },
};
/** Fewer mistakes than this say nothing about how quickly they are played. */
const MIN_MISTAKES = 10;

/** The PGN's own words for a loss because the time ran out. Lichess's words for a player who left are changed when the game is imported. */
export const ranOut = (termination: string | undefined): boolean => /^time forfeit$| won on time$/i.test(termination?.trim() ?? '');

function kindSays({ name, lost, onTime, winning, left }: ClockRecord): string[] {
  if (!lost) return [];
  const typical = Object.entries(TYPICAL).find(([pool]) => name.endsWith(pool))?.[1];
  const inWon = winning ? `, ${winning === onTime ? (winning === 1 ? 'in a winning position' : 'all in winning positions') : `${winning} of them in a winning position`}` : onTime ? `, ${onTime === 1 ? 'not' : 'none of them'} in a winning position` : '';
  return [
    `${name}: ${onTime || 'none'} of your ${lost} ${lost === 1 ? 'loss' : 'losses'} ${onTime === 1 ? 'was' : 'were'} on time${inWon}${typical ? ` (other players: ${typical.onTime})` : ''}.`,
    ...(left === undefined ? [] : [`${onTime ? 'In the others' : 'In them'} you usually had ${Math.round(100 * left)}% of your time left${typical?.left ? ` (other players: about ${typical.left}%)` : ''}.`]),
  ];
}

const share = ({ of, quick }: Quick) => `${Math.round((100 * quick) / of)}%`;

/** What the clock says over the Player's games, a line for each kind of game and one for quick mistakes. */
export function clockSays({ kinds, moves, mistakes }: PlayerClock): string[] {
  return [
    ...kinds.map((k) => kindSays(k).join(' ')).filter(Boolean),
    // Both, as the mistakes alone would sound as if quick moves went wrong more often. They go wrong less: they are the easy ones.
    ...(mistakes.of >= MIN_MISTAKES ? [`With 5 minutes or more left, you played ${share(moves)} of your moves within 3 seconds (other players: about 35%), and ${share(mistakes)} of your mistakes (about 20%).`] : []),
  ];
}
