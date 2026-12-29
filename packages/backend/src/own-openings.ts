// Which openings the Player gets, counted from their own games each time it is asked for (shared/own-openings.ts).
import { INITIAL_FEN, otherSide, playLine, positionKey, turnOf, type PlayedMove, type Side } from '@chess-coach/shared/chess';
import type { OwnOpening, Replies } from '@chess-coach/shared/own-openings';
import type { Db } from './db.ts';
import { ownRows, type OwnGame } from './player-picture.ts';

/** The newest games: what somebody played years ago says little about what they get now. */
const NEWEST = 300;
/** So many openings for each colour. */
const SHOWN = 3;
const LEAST_GAMES = 5;
/** An answer is one the Player gets, and not one opponent's, once so many games were in its position. */
const LEAST_MET = 2;
/** Ten moves: further on hardly any position comes back. */
const PLIES = 20;
/** The moves that show an opening stop here. */
const NAMED_PLIES = 10;

export const openingFamily = (g: Pick<OwnGame, 'opening'>): string => g.opening.split(':')[0]!;

export function ownOpenings(db: Db): OwnOpening[] {
  const games = ownRows(db, NEWEST).filter((g) => g.start_fen === INITIAL_FEN && g.opening !== 'Unknown opening');
  return (['white', 'black'] as const).flatMap((side) => {
    const byName = new Map<string, OwnGame[]>();
    for (const g of games) if (g.player_side === side) byName.set(openingFamily(g), [...(byName.get(openingFamily(g)) ?? []), g]);
    return [...byName].filter(([, those]) => those.length >= LEAST_GAMES)
      .sort((a, b) => b[1].length - a[1].length)
      .slice(0, SHOWN)
      .map(([name, those]) => ({ name, side, games: those.length, ...linesOf(those.map((g) => openingOf(g.moves.split(' '))), side) }));
  });
}

/** The first moves of a game, as far as its positions come back. */
export const openingOf = (moves: readonly string[]): PlayedMove[] => playLine(INITIAL_FEN, moves.slice(0, PLIES));

/** What `side` played in these games, by position. */
export function repliesOf(lines: readonly PlayedMove[][], side: Side): Replies {
  const met = new Map<string, Record<string, number>>();
  for (const m of lines.flat()) {
    if (turnOf(m.fenBefore) !== side) continue;
    const key = positionKey(m.fenBefore);
    const answers = met.get(key) ?? {};
    answers[m.uci] = (answers[m.uci] ?? 0) + 1;
    met.set(key, answers);
  }
  return Object.fromEntries([...met].filter(([, answers]) => Object.values(answers).reduce((a, b) => a + b) >= LEAST_MET));
}

function linesOf(lines: readonly PlayedMove[][], side: Side): Pick<OwnOpening, 'moves' | 'replies'> {
  const begun = new Map<string, number>();
  for (const line of lines) {
    let moves = '';
    for (const m of line.slice(0, NAMED_PLIES)) {
      moves = `${moves} ${m.uci}`.trim();
      begun.set(moves, (begun.get(moves) ?? 0) + 1);
    }
  }
  const longest = [...begun].filter(([, n]) => n * 2 > lines.length).sort(([a], [b]) => b.length - a.length)[0]?.[0] ?? '';
  return { moves: longest ? longest.split(' ') : [], replies: repliesOf(lines, otherSide(side)) };
}
