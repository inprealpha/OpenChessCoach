// Why a move fails or works, in a sentence or two and with no Coach call: what the reply does, what
// the Engine's line wins, and how the position changed. These are the facts the Coach is given
// (ADR 0009), said to the Player: each is left out unless the board and the Engine's line confirm it.
import type { GradedMove } from '@chess-coach/shared/analysis';
import { moveLabel, otherSide, outcomeOf, SIDE_NAMES, turnOf, type Side } from '@chess-coach/shared/chess';
import { describeFact, describeOutcome, lineOutcome, moveFacts, readLine, worthSaying, type LineOutcome, type MoveFact, type PieceAt } from '@chess-coach/shared/coach/explain';
import type { Score } from '@chess-coach/shared/engine';
import { numberedMoves } from '@chess-coach/shared/engine-lines';
import { winningChances } from '@chess-coach/shared/grader';
import type { SecondChanceAnswer } from '@chess-coach/shared/protocol';
import { threatOutcome, type LinePoint, type ScoredLine, type SoundPoint } from '@chess-coach/shared/second-chance-why';
import { nullMoveFen } from '@chess-coach/shared/threat';

export interface Reasons {
  /** What happens on the board. Empty when neither the board nor the line shows anything worth saying. */
  why: string[];
  /** How the position changed, by the Engine's score; empty when a mate says it all. */
  now: string;
  /** How many plies of the line, from the move itself, it takes to see it. */
  plies: number;
}

/** A line longer than this is for stepping through, not for reading in a sentence. */
const READABLE_PLIES = 7;

/** What a move threatens or wins, as opposed to what it merely is (a check, a developing move). */
const POINT: readonly MoveFact['kind'][] = ['double-attack', 'skewer', 'attacks'];
const GOOD: readonly MoveFact['kind'][] = ['promotes', 'takes', ...POINT, 'pinned-attackers'];

const sentence = (s: string) => `${s}.`.replaceAll('\'', '’');
const capital = (s: string) => `${s[0]!.toUpperCase()}${s.slice(1)}`;
const named = (p: PieceAt) => `${SIDE_NAMES[p.side]}'s ${p.role} on ${p.square}`;

/** A fact as the rest of a sentence that starts with the move to `to`. */
function say(f: MoveFact, to: string): string {
  if (f.kind === 'skewer') return `checks the king with ${named(f.behind)} behind it`;
  // "Two pieces at once" isn't how a chess player counts a pawn: just name them.
  if (f.kind === 'double-attack' && f.targets.some((t) => t.role === 'pawn')) return describeFact(f).replace(/ \w+ pieces at once:/, '');
  if (f.kind !== 'attacks') return describeFact(f);
  return f.targets.map(({ piece, attacker, defended, guard }) => {
    const target = `${SIDE_NAMES[piece.side]}'s ${defended || guard ? '' : 'undefended '}${piece.role} on ${piece.square}`;
    return attacker.square === to ? `attacks ${target}` : `opens an attack by ${named(attacker)} on ${target}`;
  }).join(' and ');
}

function facts(fen: string, uci: string, line: readonly string[], kinds: readonly MoveFact['kind'][]): string {
  // A capture that is taken back ends in what the other side does, so nothing can follow it.
  const traded = (f: MoveFact) => Number(f.kind === 'takes' && !!f.trade);
  return moveFacts(fen, uci, line).filter((f) => kinds.includes(f.kind)).sort((a, b) => traded(a) - traded(b)).map((f) => say(f, uci.slice(2, 4))).join(' and ');
}

/** What the mistake itself did: a piece it left to be taken, or a square it stopped guarding. */
function cause(m: GradedMove, replies: readonly string[]): string | undefined {
  const found = moveFacts(m.fenBefore, m.uci, replies);
  const f = found.find((x) => x.kind === 'leaves' && x.unguarded) ?? found.find((x) => x.kind === 'leaves') ?? found.find((x) => x.kind === 'stops-guarding');
  if (f?.kind === 'stops-guarding') return `${m.san} stops guarding ${f.square}, where ${SIDE_NAMES[f.next.side]}'s ${f.next.role} goes next`;
  if (f?.kind !== 'leaves') return undefined;
  const { piece, attacker, defended, guard } = f.loose;
  // The piece that takes it in the line, which needn't be the cheapest one that could.
  const role = readLine(m.fenAfter, replies).find((p) => p.capturedAt === piece.square)?.role ?? attacker.role;
  const taker = `${SIDE_NAMES[attacker.side]}'s ${role} can take it`;
  if (f.unguarded) return `${m.san} stops guarding the ${piece.role} on ${piece.square}, so ${taker}`;
  if (f.moved) return `${m.san} puts the ${piece.role} where ${taker}`;
  return f.wasLoose ? `The ${piece.role} on ${piece.square} was already under attack, and ${taker}` : `${m.san} leaves the ${piece.role} on ${piece.square} to ${SIDE_NAMES[attacker.side]}'s ${role}${defended || guard ? '' : ', and nothing defends it'}`;
}

/** What the Engine's line wins or loses for the side that moves, when that is worth saying. */
function outcome(fen: string, uci: string, line: readonly string[], score: Score): LineOutcome | undefined {
  const o = lineOutcome(turnOf(fen), readLine(fen, [uci, ...line]), score);
  if (!worthSaying(o, fen, score)) return undefined;
  return o.mate ? { ...o, mate: { by: o.mate.by, in: o.mate.in } } : o;
}

/** The part of `line` that shows `o`: all of it, or a long one up to where the biggest piece it names is taken. */
function shown(o: LineOutcome, fen: string, line: readonly string[]): readonly string[] {
  if (line.length <= READABLE_PLIES || o.mate) return line;
  const [taken, by] = o.gain < 0 ? [o.losses, otherSide(o.side)] : [o.gains, o.side];
  const piece = (['queen', 'rook', 'bishop', 'knight', 'pawn'] as const).find((r) => taken.includes(r));
  const at = readLine(fen, line).findIndex((p) => p.captured === piece && p.side === by);
  return at < 0 ? line : line.slice(0, at + 1);
}

/** "White loses a rook (5… Qe5+ 6. Ne2 Qxa1)." `all` is the Engine's line as far as the count goes. */
function result(o: LineOutcome, fen: string, all: readonly string[]): string {
  const words = capital(describeOutcome(o, false)).replace(' gives up ', ' loses ');
  const line = shown(o, fen, all);
  const moves = numberedMoves(fen, line).map((m) => m.label);
  if (line.length > READABLE_PLIES) return sentence(`${words}, starting with ${moves[0]}`);
  return sentence(line.length > 1 ? `${words} (${moves.join(' ')})` : words);
}

/** "Nxc4, which wins a bishop": a threat in `fen`, where the side to move would have to pass. */
function threatens(fen: string, threat: ScoredLine, would = false): string | undefined {
  const o = threatOutcome(fen, threat);
  const [move] = readLine(nullMoveFen(fen) ?? fen, threat.pv);
  if (!o || !move) return undefined;
  if (o.mate) return o.mate.in === 1 ? `checkmate with ${move.san.replace('#', '')}` : `mate in ${o.mate.in}, starting with ${move.san}`;
  if (o.promotions?.length && move.promotion) return `${move.san}, a new ${move.promotion}`;
  const what = describeOutcome(o, false).replace(`${SIDE_NAMES[o.side]} `, '');
  return `${move.san}, which ${would ? `would ${what.replace(/^wins/, 'win').replace(/^promotes/, 'promote').replace(/ and promotes/, ' and promote')}` : what}`;
}

/** "Black plays Nb6, threatening Nxc4, which wins a bishop", for the move of `line` that makes the threat. */
function threatSentence(fen: string, line: readonly string[], point: LinePoint): string | undefined {
  const { threat } = point;
  const plies = readLine(fen, line);
  const move = threat && plies[threat.at];
  const what = move && threatens(move.fenAfter, threat);
  if (!what) return undefined;
  const before = threat.at ? `After ${numberedMoves(fen, line.slice(0, threat.at)).map((m) => m.label).join(' ')}, ` : '';
  return sentence(`${before}${SIDE_NAMES[move.side]} plays ${move.san}, threatening ${what}`);
}

/** Material that goes a few moves on, for `side`, and the move that takes it. */
function laterSentence(fen: string, line: readonly string[], { wins }: LinePoint, side: Side): string | undefined {
  const plies = readLine(fen, line);
  if (!wins || plies.length < wins.to) return undefined;
  const o = lineOutcome(side, plies.slice(wins.from));
  const taken = o.gain < 0 ? o.losses : o.gains;
  const by = o.gain < 0 ? otherSide(side) : side;
  const at = plies.findIndex((p, i) => i >= wins.from && i < wins.to && p.side === by && (p.captured === taken[0] || !!p.promotion));
  const move = plies[at];
  if (!move) return undefined;
  const words = capital(describeOutcome(o, false)).replace(' gives up ', ' loses ');
  return sentence(`In the Engine's line, ${words}${at ? ` ${by === side ? 'with' : 'after'} ${moveLabel(plies[at - 1]!.fenAfter, move.san)}` : ''}`);
}

/** How much of a line to show when nothing is said about it: about five plies, never stopping before a piece is taken back. */
function toARest(fen: string, line: readonly string[]): number {
  const plies = readLine(fen, line);
  let end = Math.min(5, plies.length);
  while (end < Math.min(plies.length, 9) && (plies[end]!.captured || plies[end - 1]!.san.endsWith('+'))) end++;
  return end;
}

/** Nothing but checks while the Engine calls it even: a draw that can't be avoided. */
function endlessChecks(replies: readonly { san: string }[], score: Score): boolean {
  const checks = replies.filter((_, i) => i % 2 === 0).slice(0, 3);
  return score.cp === 0 && checks.length === 3 && checks.every((r) => r.san.endsWith('+'));
}

type Standing = 'winning' | 'better' | 'level' | 'worse' | 'losing';

/** Winning chances from -1 to 1: about a pawn up is better, about three is winning. */
function standing(chances: number): Standing {
  const size = Math.abs(chances);
  if (size < 0.18) return 'level';
  return chances > 0 ? (size < 0.5 ? 'better' : 'winning') : size < 0.5 ? 'worse' : 'losing';
}

function change(side: Side, before: number, after: number): string {
  const [from, to] = [standing(before), standing(after)];
  const name = SIDE_NAMES[side];
  if (from !== to) return `${name} went from ${from} to ${to}.`;
  if (to === 'level') return `The game is still about level, but a small edge went from ${name} to ${SIDE_NAMES[otherSide(side)]}.`;
  return after > 0 ? `${name} is still ${to}, but by much less.` : `${name} was ${from} already, and this makes it worse.`;
}

/**
 * Why a Mistake or a Blunder is one. `replies` is the Engine's line after it, and `chance` what
 * could be won in the position: a move can fail because of what it misses, not what it loses.
 */
export function whyWrong(m: GradedMove, replies: readonly string[], chance: SecondChanceAnswer['chance'] = null, further: LinePoint = {}): Reasons {
  const after = winningChances(m.playedScore);
  const them = SIDE_NAMES[otherSide(m.side)];
  const now = change(m.side, Math.min(1, after + m.winLoss), after);
  const end = outcomeOf(m.fenAfter);
  if (end && !end.winner) return { why: [end.reason === 'stalemate' ? `${m.san} is stalemate: ${them} has no legal move, so the game is a draw.` : `The game is a draw after ${m.san}.`], now, plies: 1 };

  const line = readLine(m.fenAfter, replies);
  const [reply] = line;
  if (!reply) return { why: [], now, plies: 1 };
  if (reply.san.endsWith('#')) return { why: [`${them} can give checkmate with ${reply.san}.`], now: '', plies: 2 };
  const lost = outcome(m.fenBefore, m.uci, replies, m.playedScore);
  if (lost?.mate) return { why: [result(lost, m.fenAfter, replies)], now: '', plies: replies.length + 1 };
  if (endlessChecks(line, m.playedScore)) return { why: [`${them} can keep giving check, and the game ends in a draw.`], now, plies: 6 };

  // What the reply does on the board, and what the mistake did to allow it.
  const point = facts(m.fenAfter, reply.uci, replies.slice(1), POINT);
  const reason = point ? `${them} plays ${reply.san}, which ${facts(m.fenAfter, reply.uci, replies.slice(1), ['takes', ...POINT])}` : cause(m, replies);
  if (lost && lost.gain < 0) return { why: [...(reason ? [sentence(reason)] : []), result(lost, m.fenAfter, replies.slice(0, Math.max(1, lost.line.length - 1)))], now, plies: Math.max(2, lost.line.length) };
  const rest = Math.max(toARest(m.fenBefore, [m.uci, ...replies]), further.wins ? further.wins.to + 1 : 0);
  // Nothing goes at once: what the reply threatens, and what goes a few moves on.
  const later = laterSentence(m.fenAfter, replies, further, m.side);
  const missed = chance ? `${m.san} misses a ${chance === 'mate' ? 'forced mate' : 'chance to win something'}.` : undefined;
  if (missed && !later && after > -0.18) return { why: [missed], now, plies: rest };
  const threat = point ? undefined : threatSentence(m.fenAfter, replies, further);
  const why = [reason && sentence(reason), threat, later].filter((s) => s !== undefined);
  return { why: why.length || !missed ? why : [missed], now, plies: rest };
}

/** What a sound move that takes nothing is for: a threat it stops, one it makes, and what it wins later. */
function whatElse(fen: string, san: string, line: readonly string[], side: Side, further: SoundPoint): string[] {
  const stopped = further.stops && threatens(fen, further.stops, true);
  const [move] = readLine(fen, line);
  const made = move && further.threat && threatens(move.fenAfter, further.threat);
  const later = laterSentence(fen, line, further, side);
  return [
    ...(stopped ? [sentence(`${san} stops ${SIDE_NAMES[otherSide(side)]}'s threat of ${stopped}`)] : []),
    ...(made ? [sentence(`${stopped ? 'It also' : san} threatens ${made}`)] : []),
    ...(later ? [later] : []),
  ];
}

/** What a sound move does. `line` is the Engine's line after it, and `score` the Engine's score of it for its side. */
export function whyRight(fen: string, uci: string, line: readonly string[], score: Score, further: SoundPoint = {}): Reasons {
  const [move] = readLine(fen, [uci]);
  if (!move) return { why: [], now: '', plies: 1 };
  if (move.san.endsWith('#')) return { why: [`${move.san} is checkmate.`], now: '', plies: 1 };
  const won = outcome(fen, uci, line, score);
  if (won?.mate && won.gain > 0) return { why: [result(won, fen, [uci, ...line])], now: '', plies: line.length + 1 };
  const does = facts(fen, uci, line, GOOD);
  const why = does ? [sentence(`${move.san} ${does}`)] : [];
  // What it gives up on the way to an equal game is in the line, not the reason to play it.
  const tell = won && won.gain > 0 && (!does || won.line.length > 1);
  if (tell) why.push(result(won, fen, [uci, ...line].slice(0, won.line.length)));
  if (!tell) why.push(...whatElse(fen, move.san, [uci, ...line], move.side, does ? { ...further, threat: undefined } : further).slice(0, 2 - why.length));
  const to = standing(winningChances(score));
  const name = SIDE_NAMES[move.side];
  const now = to === 'level' ? 'The game stays level.' : to === 'winning' || to === 'better' ? `${name} is still ${to}.` : `${name} is still ${to}, but loses no more ground.`;
  return { why, now, plies: tell ? won.line.length : Math.max(toARest(fen, [uci, ...line]), further.wins?.to ?? 0) };
}
