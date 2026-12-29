// The Player's own openings among those the course has a Lesson on, for which Lesson comes next. Counted
// from the names and moves already stored, so it needs no Engine and no Coach.
import { INITIAL_FEN, moveLabel, playLine } from '@chess-coach/shared/chess';
import type { CatalogueItem, KnownPlayer, PlayedOpening } from '@chess-coach/shared/content/course';
import catalogue from '../../../data/lessons/index.json' with { type: 'json' };
import type { Db } from './db.ts';
import { speedOf } from './game-record.ts';
import { ownRows } from './player-picture.ts';

const LAST_GAMES = 200;
/** Fewer games with a colour say nothing about what somebody plays. */
const ENOUGH = 20;
/** An opening is theirs from one game in ten on. */
const OFTEN = 0.1;
/** A move they chose this often is what they play there, not a slip. */
const USUAL = 5;

const LESSONS = (catalogue as CatalogueItem[]).flatMap(({ id, side, opening }) => (opening ? [{ id, side, ...opening }] : []));

/** An opening's name as Lichess writes it in a puzzle's tags: "Queen's Gambit Declined: Exchange" is Queens_Gambit_Declined_Exchange. */
const tagOf = (name: string): string => name.replace(/[’',:.]/g, '').replace(/ /g, '_');
const isIn = (tag: string, family: string): boolean => tag === family || tag.startsWith(`${family}_`);

export function playedOpenings(db: Db): Pick<KnownPlayer, 'openings'> {
  const games = ownRows(db).filter((g) => g.start_fen === INITIAL_FEN && speedOf(g) !== 'bullet').slice(0, LAST_GAMES).map((g) => ({ side: g.player_side, tag: tagOf(g.opening), moves: g.moves.split(' ') }));
  const as = { white: games.filter((g) => g.side === 'white'), black: games.filter((g) => g.side === 'black') };
  if (Math.min(as.white.length, as.black.length) < ENOUGH) return {};
  const openings = LESSONS.flatMap(({ id, side, tags, line }): PlayedOpening[] => {
    const turn = side === 'white' ? 0 : 1;
    // Somebody who answers 1.d4 with ...g6 plays another opening, whatever its name.
    const own = as[side].filter(({ tag, moves }) => moves[turn] === line[turn] && tags.some((family) => isIn(tag, family)));
    if (own.length < OFTEN * as[side].length) return [];
    const instead = usualInstead(own.map((g) => g.moves), line, turn);
    return [{ lessonId: id, games: own.length, of: as[side].length, ...(instead ? { instead } : {}) }];
  });
  return { openings: openings.sort((a, b) => b.games / b.of - a.games / a.of) };
}

/** The move the Player most often leaves the Lesson's line with. `turn`: 0 when they are White, 1 when Black. */
function usualInstead(games: readonly string[][], line: readonly string[], turn: number): PlayedOpening['instead'] {
  const left = new Map<string, number>();
  for (const moves of games) {
    const at = line.findIndex((uci, i) => moves[i] !== uci);
    if (at < 0 || at % 2 !== turn || !moves[at]) continue;
    const start = moves.slice(0, at + 1).join(' ');
    left.set(start, (left.get(start) ?? 0) + 1);
  }
  const [start, times] = [...left].sort((a, b) => b[1] - a[1])[0] ?? ['', 0];
  const last = times >= USUAL && playLine(INITIAL_FEN, start.split(' ')).at(-1);
  return last ? { move: moveLabel(last.fenBefore, last.san), games: times } : undefined;
}
