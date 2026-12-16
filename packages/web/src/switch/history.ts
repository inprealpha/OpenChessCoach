import { INITIAL_FEN, playLine, positionKey, turnOf, type PlayedMove, type Side } from '@chess-coach/shared/chess';
import type { GameDetail, OpeningCutoff, OpeningGame } from '@chess-coach/shared/protocol';
import { decisions, type Decision } from './cards.ts';

/** One explicitly chosen game, only after the Player confirms the side. Never add it to linked history. */
export function selectedGame(game: GameDetail, playerSide: Side): OpeningGame | undefined {
  if (game.source === 'sample' || game.startFen !== INITIAL_FEN || !['1-0', '0-1', '1/2-1/2'].includes(game.result)) return;
  if (game.source === 'engine' && playerSide !== game.playerSide) return;
  let date = game.date?.slice(0, 10) ?? null;
  // A site game may be listed under the day it was imported. Only carry the date into
  // practice if the game itself confirms it, using the same UTCDate precedence as import.
  if (date && (game.source === 'lichess' || game.source === 'chesscom')) {
    const head = game.pgn.slice(0, 2048).split(/\r?\n\s*\r?\n/, 1)[0]!;
    const tag = head.match(/^\[UTCDate\s+"([^"]*)"\]/m) ?? head.match(/^\[Date\s+"([^"]*)"\]/m);
    if (tag?.[1]?.replaceAll('.', '-') !== date) date = null;
  }
  return { id: game.id, playerSide, date, moves: game.moves.slice(0, 10) };
}

export interface Visit {
  game: OpeningGame;
  /** The actual route to the decision, including the opponent's move, even after a transposition. */
  path: PlayedMove[];
  move: PlayedMove;
  next?: PlayedMove;
}

export interface Suggestion {
  decision: Decision;
  /** Repeat in both positions, optional test, game example, checked answer, or inconclusive. */
  reason: 'repeat' | 'test' | 'played' | 'answered' | 'other';
  /** All recorded answers on each board, including moves outside the examples. */
  usual: Visit[];
  changed: Visit[];
  /** Games with the compared move, out of usual.length and changed.length respectively. */
  uses: number;
  repeats: number;
  /** Only when one game is unambiguously the last on the changed board. */
  latest?: Visit;
}

function encounters(games: readonly OpeningGame[]) {
  const byPosition = new Map<string, Visit[]>();
  const seen = new Set<number>();
  const count = { white: 0, black: 0 };
  const cutoff: Partial<Record<Side, string | null>> = {};
  // Id breaks ties for display only. It doesn't tell us which move was played last.
  const ordered = [...games].sort((a, b) => (b.date ?? '').localeCompare(a.date ?? '') || b.id - a.id);
  for (const game of ordered) {
    if (seen.has(game.id)) continue;
    const moves = game.moves.slice(0, 10);
    const line = playLine(INITIAL_FEN, moves);
    if (!line.length || line.length !== moves.length) continue;
    seen.add(game.id);
    if (++count[game.playerSide] === 15) cutoff[game.playerSide] = game.date;
    // One answer per game and board. A repetition within a game keeps the later choice.
    const visited = new Set<string>();
    for (let i = line.length - 1; i >= 0; i--) {
      const move = line[i]!;
      if (turnOf(move.fenBefore) !== game.playerSide) continue;
      const key = positionKey(move.fenBefore);
      if (visited.has(key)) continue;
      visited.add(key);
      const visits = byPosition.get(key) ?? [];
      visits.push({ game, path: line.slice(0, i), move, next: line[i + 1] });
      byPosition.set(key, visits);
    }
  }
  // Use 15 games per colour for support, including ties on the cutoff day. Beyond that window
  // an undated game can contradict a suggestion but can't establish that a choice is recent.
  const isRecent = ({ game: { playerSide, date } }: Visit) =>
    count[playerSide] <= 15 || (date !== null && date >= (cutoff[playerSide] ?? ''));
  return { byPosition, isRecent };
}

function priority(pick: Suggestion): number {
  if (pick.reason === 'repeat') return 0;
  if (pick.reason === 'test') return 1;
  // For a single game prefer a choice actually made on the changed board to a hypothetical one.
  if (pick.reason === 'played') return pick.repeats ? 2 : 3;
  // Keep a later adjustment in view instead of reversing the pair and losing the earlier repeat.
  return pick.uses && pick.repeats ? 4 : 5;
}

/** One direction per pair. Only games where the Player made the compared move can anchor it. */
export function suggestions(games: readonly OpeningGame[], cutoff?: OpeningCutoff): Suggestion[] {
  const { byPosition, isRecent } = encounters(games);
  const ranked: { pick: Suggestion; weight: number; support: number }[] = [];
  for (const decision of decisions) {
    const usual = byPosition.get(positionKey(decision.usual.reply.fenAfter)) ?? [];
    const changed = byPosition.get(positionKey(decision.changed.reply.fenAfter)) ?? [];
    const matched = (v: Visit) => v.move.uci === decision.usual.habit.uci;
    const uses = usual.filter(matched);
    const repeats = changed.filter(matched);
    if (!uses.length && !repeats.length) continue;

    // Any undated game, or any on the newest day, could be last. Don't hide contrary answers.
    // A tied or missing day at a hard limit may hide a contrary move. Keep the observed
    // positions available as examples, without inferring recency or boosting a repeat.
    const current = cutoff?.uncertain ? [] : changed.filter((v) => !v.game.date || v.game.date === changed[0]?.game.date);
    const latest = current.length === 1 && current[0]?.game.date ? current[0] : undefined;
    const checked = [decision.adjustment, ...decision.otherSound];
    const support = cutoff?.uncertain ? [] : uses.filter(isRecent);
    const recent = current.filter(isRecent);
    let reason: Suggestion['reason'] = 'other';
    if (recent.length && current.every(matched)) {
      const independent = support.some((u) => recent.some((c) => c.game.id !== u.game.id));
      reason = independent ? 'repeat' : 'played';
    } else if (!changed.length && support.length) {
      reason = support.length >= 2 ? 'test' : 'played';
    } else if (current.length && current.every((v) => checked.some((m) => m.uci === v.move.uci))) {
      reason = 'answered';
    }
    const pick = { decision, reason, usual, changed, uses: uses.length, repeats: repeats.length, latest };
    // The public frequency is a tie-breaker for practice, never a personal prediction.
    ranked.push({ pick, weight: support.length * decision.replyRate, support: support.length });
  }
  ranked.sort((a, b) => priority(a.pick) - priority(b.pick)
    || b.weight - a.weight || b.support - a.support || b.pick.changed.length - a.pick.changed.length);
  const picks = ranked.map(({ pick }) => pick);
  return picks.filter((pick, i) => picks.findIndex((p) => p.decision.key === pick.decision.key) === i);
}
