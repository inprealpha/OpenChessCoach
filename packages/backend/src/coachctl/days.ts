// coachctl days: weeks of Second chances as a Player, over the protocol and without a browser. The
// desktop's own code picks the positions, grades the moves and keeps the log, so a change to any of
// that shows in minutes. What a screen says or looks like needs the browser.
import { createHash } from 'node:crypto';
import { playLine } from '@chess-coach/shared/chess';
import { ASKED_AT_MOST, losesSomething } from '@chess-coach/shared/second-chance';
import { splitPgn } from '@chess-coach/shared/pgn';
import type { CoachClient } from '../client.ts';

export interface DaysOptions {
  /** The Player's games, each a PGN, oldest first. */
  games: string[];
  names: string[];
  /** Games there on the first day, and new ones each day after it: 0.5 is one every other day. */
  start: number;
  perDay: number;
  days: number;
  positions: number;
  /** In how many of a hundred positions the Player finds a sound move at the first try. */
  found: number;
}

export interface Day {
  day: number;
  games: number;
  /** The positions in order: n is new, b came back, o is new from other people's games, t is one of those with three moves to judge. */
  sitting: string;
  found: number;
  /** After the sitting: those that wait to come back today, and new ones not tried yet. */
  waiting: number;
  untried: number;
}

const DAY = 86_400_000;
/** Between two positions the clock moves on by this much, so no two tries count as one. */
const PER_POSITION = 75_000;

/** The games of a PGN file, oldest first: the sites export the newest first. */
export function oldestFirst(pgn: string): string[] {
  const played = (game: string) => ['UTCDate', 'Date', 'UTCTime'].map((tag) => new RegExp(`\\[${tag} "([^"]*)"\\]`).exec(game)?.[1] ?? '');
  const key = (game: string) => {
    const [utc, date, time] = played(game);
    return `${utc || date} ${time}`;
  };
  return splitPgn(pgn)
    .map((game) => ({ game, at: key(game) }))
    .sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0))
    .map((g) => g.game);
}

/** The same Player finds the same position on the same day in every run. */
function finds(position: string, day: number, found: number): boolean {
  return createHash('sha256').update(`${position} ${day}`).digest().readUInt32BE(0) % 100 < found;
}

export async function liveDays(client: CoachClient, advance: (ms: number) => Promise<unknown>, options: DaysOptions): Promise<{ days: Day[]; problems: string[] }> {
  const days: Day[] = [];
  const problems: string[] = [];
  /** On how many days each position was asked. */
  const asked = new Map<string, number>();
  let given = 0;
  for (let day = 1; day <= options.days; day++) {
    if (day > 1) await advance(DAY);
    const games = options.games.slice(given, options.start + Math.floor((day - 1) * options.perDay));
    given += games.length;
    if (games.length) {
      const got = await client.request('games.importPgns', { pgn: games.join('\n\n'), names: options.names });
      if (got.ask || got.notYours || got.left.length) problems.push(`Day ${day}: not every game could be imported. ${JSON.stringify(got)}`);
    }
    let next = await client.request('chances.next', {});
    while (next.scan.running) {
      await new Promise((resolve) => setTimeout(resolve, 100));
      next = await client.request('chances.next', {});
    }
    if (next.scan.failed) problems.push(`Day ${day}: the desktop couldn't look through ${next.scan.failed} games.`);

    const seen = new Set<string>();
    let sitting = '';
    let found = 0;
    while (next.chance && seen.size < options.positions) {
      const { position, gameId, ply, moves, startFen, tried, level, three } = next.chance;
      const other = level !== undefined;
      const where = other ? `Day ${day}, other people's ${position}` : `Day ${day}, game ${gameId}, half-move ${ply}`;
      if (seen.has(position)) {
        problems.push(`${where}: asked again on the same day, after its answer.`);
        break;
      }
      seen.add(position);
      sitting += tried ? 'b' : three ? 't' : other ? 'o' : 'n';
      const times = (asked.get(position) ?? 0) + 1;
      asked.set(position, times);
      if (times > (other && !three ? 1 : ASKED_AT_MOST)) problems.push(`${where}: asked on day number ${times}.`);
      await client.request('chances.opened', { position });
      const fen = playLine(startFen, moves).at(-1)?.fenAfter ?? startFen;
      if (three) {
        const right = finds(position, day, options.found);
        await client.request('chances.judged', { position, losing: three.filter((m) => losesSomething(m) === right).map((m) => m.move.uci) });
        if (right) found++;
      } else if (finds(position, day, options.found)) {
        const best = (await client.request('engine.analyse', { fen })).lines[0]!.pv[0]!;
        const answer = await client.request('chances.answer', { position, uci: best });
        if (answer.sound) found++;
        else {
          problems.push(`${where}: the Engine's best move ${best} was refused.`);
          await client.request('chances.answer', { position, uci: null });
        }
      } else if (other) {
        // As a device away from the desktop knows it.
        const kept = (await client.request('chances.keep', {})).positions.find((k) => k.chance.position === position);
        const trap = kept?.mistakes[0]?.held?.trap.move.uci;
        const answer = trap && (await client.request('chances.answer', { position, uci: trap }));
        if (answer && answer.sound) problems.push(`${where}: the trap ${trap} was accepted.`);
        else {
          if (answer && answer.solution) problems.push(`${where}: a wrong move gave the answer away.`);
          await client.request('chances.answer', { position, uci: null });
        }
      } else {
        const own = (await client.request('games.get', { gameId })).moves[ply - 1]!;
        const answer = await client.request('chances.answer', { position, uci: own });
        if (answer.sound) problems.push(`${where}: the game's own mistake ${own} was accepted.`);
        else {
          if (answer.solution) problems.push(`${where}: a wrong move gave the answer away.`);
          await client.request('chances.answer', { position, uci: null });
        }
      }
      await advance(PER_POSITION);
      next = await client.request('chances.next', {});
    }
    days.push({ day, games: given, sitting, found, waiting: next.due, untried: next.fresh });
  }
  return { days, problems };
}
