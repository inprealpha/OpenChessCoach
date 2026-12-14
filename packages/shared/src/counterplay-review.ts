// Mine one contrast from a completed Review. Board geometry rejects most
// positions without a search. The Engine checks the remaining alternatives.
import type { GradedMove } from './analysis.ts';
import { isCheck, legalMoves, moveNumberOf, piecesOf, playUci, turnOf, type Side } from './chess.ts';
import { readLine, type LinePly } from './coach/explain.ts';
import type { Counterplay } from './counterplay.ts';
import {
  advance, assessFirst, assessProof, assessRepair, cancelled, replay, searches, value,
  type CounterplaySource, type Position, type Search,
} from './counterplay-search.ts';
import { isBadGrade } from './grader.ts';

const MATERIAL = { pawn: 1, knight: 3, bishop: 3, rook: 5, queen: 9, king: 0 };

export function gain(m: LinePly): number {
  return (m.captured ? MATERIAL[m.captured] : 0) + (m.promotion ? MATERIAL[m.promotion] - 1 : 0);
}

export function captures(fen: string, square: string): LinePly[] {
  return legalMoves(fen).filter(u => u.slice(2, 4) === square).flatMap(u => readLine(fen, [u])).filter(m => m.captured);
}

/** Count just the plan, the reply and one immediate recapture. No claim about later material. */
export function swing(plan: LinePly, reply: LinePly): number {
  const recapture = Math.max(0, ...captures(reply.fenAfter, reply.to).map(gain));
  return gain(reply) - gain(plan) - recapture;
}

function mateInOne(fen: string): boolean {
  return legalMoves(fen).some(u => playUci(fen, u)?.san.endsWith('#'));
}

/** Both positions are after the plan. Check a particular reply, or look for any visible difference. */
function witness(bad: Position, good: Position, reply?: string): boolean {
  const last = bad.moves.at(-1)!;
  const plan = readLine(last.fenBefore, [last.uci])[0]!;
  const targets = piecesOf(bad.fen).filter(p => p.color !== turnOf(bad.fen) && p.role !== 'pawn' && p.role !== 'king');
  const possible = reply ? [reply] : legalMoves(bad.fen).filter(u => targets.some(t => t.square === u.slice(2, 4)));
  for (const uci of possible) {
    const next = advance(bad, uci);
    if (next?.end?.reason === 'checkmate') return !mateInOne(good.fen);
    if (!next || next.end) continue;
    const take = readLine(bad.fen, [uci])[0]!;
    if (!take.captured || take.captured === 'pawn' || swing(plan, take) < 2) continue;
    const sameTarget = piecesOf(good.fen).some(p => p.square === take.to && p.role === take.captured && p.color !== take.side);
    if (sameTarget && captures(good.fen, take.to).every(m => swing(plan, m) <= 0)) return true;
  }
  return !reply && mateInOne(bad.fen) && !mateInOne(good.fen);
}

interface Lead {
  root: Position;
  stop: Position;
  keep: Position;
  bad: Position;
  good: Position;
  actualMistake: boolean;
  rank: number;
}

function leads(rows: readonly GradedMove[], side: Side): Lead[] {
  const startFen = rows[0]?.fenBefore;
  const game = startFen && replay(startFen, rows.map(m => m.uci));
  if (!game || rows.some((row, i) => {
    const m = game.moves[i]!;
    return row.ply !== i + 1 || row.side !== turnOf(m.fenBefore) || row.san !== m.san ||
      row.fenBefore !== m.fenBefore || row.fenAfter !== m.fenAfter;
  })) return [];

  const found: Lead[] = [];
  for (let i = 1; i < rows.length; i++) {
    const prior = rows[i - 1]!;
    const player = rows[i]!;
    if (player.side !== side || moveNumberOf(player.fenBefore) < 5 || isCheck(player.fenBefore)) continue;
    // The historical opponent move is one of the two examples. Don't
    // recommend it if this same Review calls it a Mistake or Blunder.
    if (isBadGrade(prior.grade) || !player.candidates[0] || !prior.candidates[0]) continue;
    const best = value(player.candidates[0].score);
    const played = value(player.playedScore);
    if (!(best >= -200 && best <= 500) || !Number.isFinite(played)) continue;
    const actualMistake = best - played >= 130 && played <= 180;
    if (!actualMistake && !(best - played <= 110 && played >= -180)) continue;
    const root = { startFen, moves: game.moves.slice(0, i - 1), fen: prior.fenBefore, end: undefined };
    const actual = advance(root, prior.uci)!;
    const original = advance(actual, player.uci)!;
    if (original.end) continue;
    const move = readLine(actual.fen, [player.uci])[0]!;
    const top = value(prior.candidates[0].score);
    for (const [rank, candidate] of prior.candidates.slice(0, 5).entries()) {
      const score = value(candidate.score);
      if (candidate.uci === prior.uci || !(score >= -500 && score <= 200 && top - score <= 100)) continue;
      const other = advance(root, candidate.uci);
      if (!other || other.end || isCheck(other.fen)) continue;
      const alternative = advance(other, player.uci);
      if (!alternative || alternative.end) continue;
      const here = readLine(other.fen, [player.uci])[0]!;
      if (here.san !== move.san || here.captured !== move.captured || here.capturedAt !== move.capturedAt) continue;
      const [stop, keep, bad, good] = actualMistake
        ? [actual, other, original, alternative] as const : [other, actual, alternative, original] as const;
      found.push({ root, stop, keep, bad, good, actualMistake, rank });
    }
  }
  return found.sort((a, b) => Number(b.actualMistake) - Number(a.actualMistake) || a.rank - b.rank);
}

const SCREEN = 6_000;

async function screen(lead: Lead, search: Search) {
  // Before the plan the Player is on move. After it the opponent is on
  // move, so adding the two scores measures what the plan gave up.
  const reply = await search(lead.bad, SCREEN);
  if (!reply || reply.cp < -140 || !witness(lead.bad, lead.good, reply.uci)) return;
  const repair = await search(lead.stop, SCREEN);
  if (!repair || repair.cp < -180 || repair.cp + reply.cp < 160) return;
  const allowed = await search(lead.good, SCREEN);
  if (!allowed || allowed.cp > 170) return;
  const best = await search(lead.keep, SCREEN);
  if (!best || best.cp + allowed.cp > 80) return;
  const clear = repair.cp + reply.cp >= 230 && reply.cp >= 100 && best.cp + allowed.cp <= 40;
  const balanced = Math.min(repair.cp, -allowed.cp) >= -100 && Math.max(repair.cp, best.cp) <= 250;
  return { lead, reply: reply.uci, clear, balanced, regret: Math.max(0, best.cp + allowed.cp) };
}

function covers(lead: Lead, repair: string, reply: string): boolean {
  const next = advance(lead.stop, repair);
  if (!next || repair === lead.bad.moves.at(-1)!.uci) return false;
  if (next.end) return true;
  if (playUci(lead.bad.fen, reply)!.san.endsWith('#')) return !mateInOne(next.fen);
  const move = readLine(lead.stop.fen, [repair])[0]!;
  return !captures(next.fen, reply.slice(2, 4)).some(r => swing(move, r) >= 2);
}

/** At most eight four-root screens and one ten-root verification per Review. */
export async function findCounterplay(
  rows: readonly GradedMove[], side: Side, source: CounterplaySource, signal?: AbortSignal,
): Promise<Counterplay | undefined> {
  cancelled(signal);
  const search = searches(source, signal);
  const screened = [];
  let attempts = 0;
  for (const lead of leads(rows, side)) {
    if (!witness(lead.bad, lead.good)) continue;
    const pair = await screen(lead, search);
    if (pair) screened.push(pair);
    if (++attempts === 8) break;
  }
  const chosen = screened.sort((a, b) =>
    Number(b.lead.actualMistake) - Number(a.lead.actualMistake) ||
    Number(b.clear) - Number(a.clear) || Number(b.balanced) - Number(a.balanced) ||
    a.lead.rank - b.lead.rank || a.regret - b.regret || a.lead.root.moves.length - b.lead.root.moves.length,
  )[0];
  if (!chosen) return;
  const { lead, reply } = chosen;
  const { root } = lead;
  const ply = root.moves.length + 2;
  const plan = rows[ply - 1]!.uci;
  const stop = lead.stop.moves.at(-1)!.uci;
  const keep = lead.keep.moves.at(-1)!.uci;
  const proof = await assessProof(search, root, lead.stop, lead.bad, reply);
  if (typeof proof === 'string' || 'counter' in proof || !covers(lead, proof.repair, reply)) return;
  const alternative = await assessFirst(search, root, lead.keep);
  if (typeof alternative === 'string' || 'counter' in alternative) return;
  const allowed = await assessRepair(search, lead.keep, plan);
  if (!allowed?.accepted || allowed.chosen.cp < -170) return;
  return {
    startFen: root.startFen, moves: root.moves.map(m => m.uci), fen: root.fen, side, ply,
    plan, played: rows[ply - 2]!.uci, gameReply: rows[ply]?.uci,
    stop, keep, reply, repair: proof.repair,
  };
}
