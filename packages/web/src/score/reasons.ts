// Why a move fails or works, in a sentence or two and with no Coach call: what the reply does, what
// the Engine's line wins, and how the position changed. These are the facts the Coach is given,
// said to the Player: each is left out unless the board and the Engine's line confirm it.
import { LONGEST_MATE } from '@chess-coach/shared/own-move';
import type { GradedMove } from '@chess-coach/shared/analysis';
import { isLegalUci, legalMoves, moveLabel, otherSide, outcomeOf, playUci, SIDE_NAMES, turnOf, type Side } from '@chess-coach/shared/chess';
import { describeFact, describeOutcome, guardsOf, held, lineOutcome, missedWin, materialOver, moveFacts, pinnedBy, readLine, VALUE, worth, worthSaying, type LineOutcome, type LinePly, type MoveFact, type PieceAt } from '@chess-coach/shared/coach/explain';
import type { Score } from '@chess-coach/shared/engine';
import { numberedMoves } from '@chess-coach/shared/engine-lines';
import { isSoundGrade, standing, winningChances, type MoveGrade } from '@chess-coach/shared/grader';
import type { FailedAnswer, SecondChanceAnswer } from '@chess-coach/shared/protocol';
import { chanceIn, threatOutcome, winsLater, winsPawn, worthAPawn, type LinePoint, type ScoredLine, type SoundPoint } from '@chess-coach/shared/second-chance-why';
import { namedIn, withoutLines } from '@chess-coach/shared/kept-back';
import { soundOptions } from '@chess-coach/shared/key-moments';
import { nullMoveFen } from '@chess-coach/shared/threat';
import { behind, quiet, type GoesAnyway } from '@chess-coach/shared/material-down';
import { leaveAMove } from '../lib/ending.ts';
import { gainsTime, prevents, type Failed } from './prevents.ts';

export interface Reasons {
  /** What happens on the board. Empty when neither the board nor the line shows anything worth saying. */
  why: string[];
  /** What a move that fails costs, for a Player who found the reply themselves: `why` without the part they just showed, so it can be empty. */
  cost?: string;
  /** How the position changed, by the Engine's score; empty when a mate says it all. */
  now: string;
  /** How many plies of the line, from the move itself, it takes to see it. */
  plies: number;
}

/** How soon the line must take a piece for it to be called trapped, in plies. */
const HELD_PLIES = 8;

/** A line longer than this is for stepping through, not for reading in a sentence. */
const READABLE_PLIES = 7;


/** What a move threatens or wins, as opposed to what it merely is (a check, a developing move). */
const POINT: readonly MoveFact['kind'][] = ['double-attack', 'skewer', 'attacks'];
const GOOD: readonly MoveFact['kind'][] = ['promotes', 'takes', ...POINT, 'pinned-attackers'];

const biggest = (roles: readonly PieceAt['role'][]) => [...roles].sort((a, b) => VALUE[b] - VALUE[a])[0];
const sentence = (s: string) => `${s}.`.replaceAll('\'', '’');
const capital = (s: string) => `${s[0]!.toUpperCase()}${s.slice(1)}`;
const named = (p: PieceAt) => `${SIDE_NAMES[p.side]}'s ${p.role} on ${p.square}`;

/**
 * "traps White's queen on g3" or "pins" it: more than an attack, which everybody answers by moving the piece away. For a
 * piece that `line`, whose first move goes for it, goes on to take, there or where it went.
 */
function trapsOrPins([move, ...rest]: readonly LinePly[], piece: PieceAt): string | undefined {
  const how = move && piece.side !== move.side ? held(move.fenAfter, piece.square) : undefined;
  if (!how) return undefined;
  let at = piece.square;
  for (const p of rest.slice(0, HELD_PLIES)) {
    if (p.capturedAt === at) return how === 'trapped' ? `traps ${named(piece)}` : pins(move!, piece.square) ? `pins ${named(piece)}` : `attacks ${named(piece).replace(`${piece.role} on`, `pinned ${piece.role} on`)}`;
    if (p.from === at) at = p.to;
  }
  return undefined;
}

/** Whether the moved piece itself pins the one on `square` to its king: it can also attack one that was pinned before. */
function pins(move: LinePly, square: string): boolean {
  const pinned = pinnedBy(move.fenAfter, move.to);
  return pinned?.piece.square === square && pinned.behind.role === 'king';
}

/** A fact as the rest of a sentence that starts with the first move of `line`. */
function say(f: MoveFact, line: readonly LinePly[]): string {
  if (f.kind === 'skewer') return `checks the king with ${named(f.behind)} behind it`;
  // "Two pieces at once" isn't how a chess player counts a pawn: just name them.
  if (f.kind === 'double-attack' && f.targets.some((t) => t.role === 'pawn')) return describeFact(f).replace(/ \w+ pieces at once:/, '');
  // The rest of the trade isn't on this square: what it comes to can be more than even, and the line beside it shows it.
  if (f.kind === 'takes') return describeFact(f).replace(', as part of an even trade', '');
  if (f.kind !== 'attacks') return describeFact(f);
  return f.targets.map(({ piece, attacker, defended, guard }) => {
    const target = `${SIDE_NAMES[piece.side]}'s ${defended || guard ? '' : 'undefended '}${piece.role} on ${piece.square}`;
    return attacker.square === line[0]?.to ? trapsOrPins(line, piece) ?? `attacks ${target}` : `opens an attack by ${named(attacker)} on ${target}`;
  }).join(' and ');
}

function facts(fen: string, uci: string, line: readonly string[], kinds: readonly MoveFact['kind'][]): string {
  // A capture that is taken back ends in what the other side does, and a pin in what the pinning piece
  // does, so nothing can follow them: it would read as that piece's doing.
  const last = (f: MoveFact) => Number(f.kind === 'pinned-attackers' || (f.kind === 'takes' && !!f.trade));
  const found = moveFacts(fen, uci, line).filter((f) => kinds.includes(f.kind));
  const plies = readLine(fen, [uci, ...line]);
  return found.map((f) => sharpest(f, found, plies, plies[0]?.captured)).filter((f) => f !== undefined).sort((a, b) => last(a) - last(b)).map((f) => say(f, plies)).join(' and ');
}

const attacked = (f: MoveFact): readonly PieceAt[] => (f.kind === 'attacks' ? f.targets.map((t) => t.piece) : f.kind === 'double-attack' ? f.targets : []);

/**
 * An attack without the pawns, where anything bigger is attacked or `taken`, and of several pieces attacked one by
 * one only the one that goes first: a list hides the one that matters.
 */
function sharpest(f: MoveFact, all: readonly MoveFact[], line: readonly LinePly[], taken: PieceAt['role'] = 'pawn'): MoveFact | undefined {
  const bigger = (p: PieceAt) => p.role !== 'pawn';
  if (!attacked(f).some(bigger)) return attacked(f).length && (taken !== 'pawn' || all.some((o) => attacked(o).some(bigger))) ? undefined : f;
  if (f.kind === 'double-attack') return { ...f, targets: f.targets.filter(bigger).length > 1 ? f.targets.filter(bigger) : f.targets };
  if (f.kind !== 'attacks') return f;
  const goes = ({ piece }: (typeof f.targets)[number]) => line.findIndex((p) => p.capturedAt === piece.square);
  return { ...f, targets: f.targets.filter((t) => bigger(t.piece)).sort((x, y) => goes(x) - goes(y)).slice(0, 1) };
}

/** What the mistake itself did: a piece it left to be taken, or a square it stopped guarding. */
function cause(m: GradedMove, replies: readonly string[], lost: readonly string[] = []): string | undefined {
  const found = moveFacts(m.fenBefore, m.uci, replies);
  const f = found.find((x) => x.kind === 'leaves' && x.unguarded) ?? found.find((x) => x.kind === 'leaves') ?? found.find((x) => x.kind === 'stops-guarding');
  if (f?.kind === 'stops-guarding') return `${m.san} stops guarding ${f.square}, where ${SIDE_NAMES[f.next.side]}'s ${f.next.role} goes next`;
  if (f?.kind !== 'leaves') return undefined;
  const { piece, attacker, defended, guard } = f.loose;
  // The piece that takes it in the line, which needn't be the cheapest one that could; not one that
  // can only take it later, once something else has moved out of its way.
  const line = readLine(m.fenAfter, replies);
  const at = line.findIndex((p) => p.capturedAt === piece.square);
  // Taken later, and not what the line comes to: it isn't why the move fails.
  if (at && !lost.includes(piece.role)) return undefined;
  const take = line[at];
  const role = take && isLegalUci(m.fenAfter, take.uci) ? take.role : attacker.role;
  const taker = `${SIDE_NAMES[attacker.side]}'s ${role} can take it`;
  if (f.unguarded) return `${m.san} stops guarding the ${piece.role} on ${piece.square}, so ${taker}`;
  if (f.moved) return `${m.san} puts the ${piece.role} where ${taker}`;
  if (f.wasLoose) return `The ${piece.role} on ${piece.square} was already under attack, and ${taker}`;
  return `${m.san} leaves the ${piece.role} on ${piece.square} to ${SIDE_NAMES[attacker.side]}'s ${role}${defended || guard ? '' : ', and nothing defends it'}`;
}

/** "Taking back allows checkmate with Rxd1.": where the piece that took something can be taken, and each way to do it is mated at once. */
function backIsMate(take: LinePly | undefined, next: LinePly | undefined): string | undefined {
  if (!take?.captured || next?.capturedAt === take.to) return undefined;
  const backs = legalMoves(take.fenAfter).filter((u) => u.slice(2, 4) === take.to);
  const mates = backs.map((u) => {
    const { fenAfter } = readLine(take.fenAfter, [u])[0]!;
    return legalMoves(fenAfter).map((v) => readLine(fenAfter, [v])[0]!.san).find((san) => san.endsWith('#'));
  });
  if (!mates.length || mates.includes(undefined)) return undefined;
  return `Taking back allows checkmate${new Set(mates).size === 1 ? ` with ${mates[0]!.replace('#', '')}` : ''}.`;
}

/** What a line leads to for `side`: a mate short enough to follow, or the material that goes on the way to a longer one. */
function leadsTo(side: Side, plies: readonly LinePly[], score: Score): LineOutcome {
  const o = lineOutcome(side, plies, score);
  if (!o.mate || o.mate.in <= LONGEST_MATE) return o;
  return lineOutcome(side, plies.at(-1)?.san.endsWith('#') ? plies.slice(0, -1) : plies);
}

/**
 * " Taking back is no better.": the last piece that goes in `o` could be taken back for as much, though the line that `plies`
 * play doesn't: on the board it looks like a trade. Past the reply, the square says which capture is meant.
 */
function noBetterBack(o: LineOutcome, plies: readonly LinePly[]): string {
  const at = plies.slice(0, o.line.length).findLastIndex((p) => p.captured);
  const [take, next] = at < 0 ? [] : plies.slice(at);
  if (!take?.captured || take.side === o.side || !next || next.capturedAt === take.to || VALUE[take.captured] - VALUE[take.role] >= 2) return '';
  if (!guardsOf(take.fenAfter, take.to, next.side).length || guardsOf(take.fenAfter, take.to, take.side).length) return '';
  return ` Taking back ${at > 1 ? `on ${take.to} ` : ''}is no better.`;
}

/** What the Engine's line wins or loses for the side that moves, when that is worth saying. */
function outcome(fen: string, uci: string, line: readonly string[], score: Score): LineOutcome | undefined {
  const o = leadsTo(turnOf(fen), readLine(fen, [uci, ...line]), score);
  if (!worthSaying(o, fen, score)) return undefined;
  return o.mate ? { ...o, mate: { by: o.mate.by, in: o.mate.in } } : o;
}

/** A new queen alone, where all else in the count goes the other way: "White wins a pawn and Black promotes a pawn to a queen" reads as if White came out ahead. */
function newQueenFirst(o: LineOutcome): LineOutcome {
  return o.promotions?.length === 1 && (worth(o.gains) - worth(o.losses)) * o.gain < 0 ? { ...o, gains: [], losses: [] } : o;
}

/**
 * An outcome in as few words as are sure: the biggest piece that goes, without what else goes with it
 * where the other side can defend another way. What is paid for it is always said.
 */
function mainly(o: LineOutcome): LineOutcome {
  const all = o.gain < 0 ? o.losses : o.gains;
  const top = biggest(all);
  const paid = worth(o.gain < 0 ? o.gains : o.losses);
  if (o.promotions?.length) return newQueenFirst(o);
  if (!top || all.length < 2 || o.mate || VALUE[top] - paid < 2) return o;
  return { ...o, ...(o.gain < 0 ? { losses: [top] } : { gains: [top] }) };
}

/** The part of `line` that shows `o`: all of it, or a long one up to where the biggest piece it names is taken. */
function shown(o: LineOutcome, fen: string, line: readonly string[]): readonly string[] {
  if (line.length <= READABLE_PLIES || o.mate) return line;
  const [taken, by] = o.gain < 0 ? [o.losses, otherSide(o.side)] : [o.gains, o.side];
  const piece = (['queen', 'rook', 'bishop', 'knight', 'pawn'] as const).find((r) => taken.includes(r));
  const at = readLine(fen, line).findIndex((p) => p.captured === piece && p.side === by);
  return at < 0 ? line : line.slice(0, at + 1);
}

/** "White loses a rook (5… Qe5+ 6. Ne2 Qxa1)." `all` is the Engine's line as far as the count goes; a single move is left out where the sentence before has `told` it. */
function result(o: LineOutcome, fen: string, all: readonly string[], told = true): string {
  const words = capital(describeOutcome(newQueenFirst(o), false)).replace(' gives up ', ' loses ');
  const line = shown(o, fen, all);
  const moves = numberedMoves(fen, line).map((m) => m.label);
  if (line.length > READABLE_PLIES) return sentence(`${words}, starting with ${moves[0]}`);
  return sentence(line.length > 1 || !told ? `${words} (${moves.join(' ')})` : words);
}

/** "Nxc4, which wins a bishop", or "to take the queen with Nxc4": a threat in `fen`, where the side to move would have to pass. */
function threatens(fen: string, threat: ScoredLine, would = false): string | undefined {
  const o = threatOutcome(fen, threat);
  const passed = nullMoveFen(fen);
  const [move] = readLine(passed ?? fen, threat.pv);
  // Two like pieces facing each other: the other side can take first, so it is a trade on offer, not a threat.
  if (!o || !move || (move.captured === move.role && isLegalUci(fen, `${move.to}${move.from}`))) return undefined;
  if (o.mate && o.mate.in > LONGEST_MATE) return undefined;
  if (o.mate) return o.mate.in === 1 ? `checkmate with ${move.san.replace('#', '')}` : `mate in ${o.mate.in}, starting with ${move.san}`;
  const what = winning(o, passed ?? fen, threat.pv);
  // Everybody moves a queen that is attacked: "wins a queen for a knight" was read as if she were lost.
  if (!would && what.startsWith('wins a queen') && move.captured === 'queen') return `to take the queen with ${move.san}`;
  return `${move.san}, which ${would ? `would ${plain(what)}` : what}`;
}

/** "win a knight" for "wins a knight". */
const plain = (what: string) => what.replace(/\b(win|take|promote|come)s\b/g, '$1');

/** "wins a knight", or for a capture whose exchange nets something else, "takes the queen and comes out a rook ahead". */
function winning(o: LineOutcome, fen: string, line: readonly string[]): string {
  const net = describeOutcome(mainly(o), false).replace(`${SIDE_NAMES[o.side]} `, '');
  const [take, back] = readLine(fen, line);
  if (!take?.captured || take.promotion || o.promotions?.length) return net;
  const swap = back?.capturedAt === take.to ? take.role : undefined;
  // What the first exchange comes to is what the count comes to: say the pieces the Player will see go.
  if (Math.abs(VALUE[take.captured] - (swap ? VALUE[swap] : 0) - o.gain) < 2) return `wins a ${take.captured}${swap ? ` for a ${swap}` : ''}`;
  // What the move itself takes is the surest of what goes.
  if (o.gains.includes(take.captured)) return swap || take.captured === 'pawn' || o.losses.length ? net : `wins a ${take.captured}`;
  return `takes the ${take.captured} and comes out ${o.losses.length ? 'ahead' : `${net.replace(/^wins /, '')} ahead`}`;
}

/** What a threat costs where the piece gets away. "Gains time" made eight of eight readers think of the clock. */
const costsAMove = (p: PieceAt) => `costs ${SIDE_NAMES[p.side]} a move to save the ${p.role} on ${p.square}`;

/**
 * What the threat that the first move of a line makes comes to in that line: "threatening Nxc4, which wins a bishop", or
 * with `verb` "threatens Nxc4 …". Everybody moves a bishop that is attacked, so "wins" is said only where the line
 * wins it: with the piece away, that it cost a move is all there is, and a threat that is met some other way "would win".
 */
function threatIn([move, ...rest]: readonly LinePly[], threat: ScoredLine | undefined, verb: 'threatening' | 'threatens'): string | undefined {
  const what = move && threat && threatens(move.fenAfter, threat);
  if (!what) return undefined;
  // As far as the line shows it, up to where nothing is still to be taken back.
  const end = rest.findIndex((p, i) => i >= HELD_PLIES - 1 && !p.captured && !rest[i + 1]?.captured);
  const after = end < 0 ? rest : rest.slice(0, end + 1);
  const still = quiet(after);
  if (!what.includes(', which ') || after.length < 2 || !still.length) return `${verb} ${what}`;
  const side = otherSide(move.side);
  const loses = still.some((p) => behind(side, p.fenAfter) - behind(side, move.fenAfter) >= 2);
  const [take] = readLine(nullMoveFen(move.fenAfter)!, threat.pv);
  const piece = take?.captured && take.captured !== 'pawn' ? { side, role: take.captured, square: take.capturedAt! } : undefined;
  let at = piece?.square;
  const goes = after.find((p) => {
    if (p.from === at) at = p.to;
    return p.side === move.side && p.capturedAt === at;
  });
  if (!loses && piece && goes?.capturedAt !== piece.square) return costsAMove(piece);
  return `${verb} ${loses && (goes || !piece) ? what : threatens(move.fenAfter, threat, true)}`;
}

/** "Black plays Nb6, threatening Nxc4, which wins a bishop", for the move of `line` that makes the threat. */
function threatSentence(fen: string, line: readonly string[], point: LinePoint): string | undefined {
  const { threat } = point;
  const plies = readLine(fen, line);
  const move = threat && plies[threat.at];
  const what = move && threatIn(plies.slice(threat.at), threat, 'threatening');
  if (!what) return undefined;
  // A threat to take the queen sounds like one she can walk away from.
  const at = what.startsWith('threatening to take the queen') ? threat.pv[0]!.slice(2, 4) : undefined;
  const stuck = at && trapsOrPins(plies.slice(threat.at), { side: otherSide(move.side), role: 'queen', square: at });
  const before = threat.at ? `After ${numberedMoves(fen, line.slice(0, threat.at)).map((m, i) => m.label + inPassing(plies[i]!)).join(' ')}, ` : '';
  return sentence(`${before}${SIDE_NAMES[move.side]} plays ${move.san}${inPassing(move)}${stuck ? `, which ${stuck}` : what.startsWith('costs') ? `, which ${what}` : `, ${what}`}`);
}

/** Which move of the line takes what it wins. */
function takenAt(plies: readonly LinePly[], wins: { from: number; to: number }, o: LineOutcome): number {
  const [taken, by] = o.gain < 0 ? [mainly(o).losses, otherSide(o.side)] : [mainly(o).gains, o.side];
  return plies.findIndex((p, i) => i >= wins.from && i < wins.to && p.side === by && ((!!p.captured && p.captured === taken[0]) || !!p.promotion));
}

/**
 * What `o`, the exchange at `wins` of a line, comes to with what goes before it and after it, where that is less:
 * by more than two pawns, or because another piece was given up for the one it names.
 */
function inAll(o: LineOutcome, plies: readonly LinePly[], wins: { from: number; to: number }, played: readonly LinePly[] = []): LineOutcome {
  if (o.promotions?.length) return o;
  const [taken, paid] = o.gain < 0 ? (['losses', 'gains'] as const) : (['gains', 'losses'] as const);
  const last = plies.findLastIndex((p, i) => i >= wins.to - 1 && !p.captured && !plies[i + 1]?.captured);
  const sums = [wins.to, last + 1].map((end) => materialOver(o.side, [...played, ...plies.slice(0, end)])).filter((x) => x.gain * o.gain > 0);
  return [o, ...sums].reduce((a, b) => {
    const less = Math.abs(a.gain) - Math.abs(b.gain);
    return less > 2 || (less > 0 && b[paid].some((r) => r !== 'pawn') && b[taken].includes(o[taken][0]!)) ? b : a;
  });
}

/**
 * How a sentence begins that tells what comes a few moves on. "In the Engine’s line" stopped seven of eight simulated beginners,
 * and "a few moves later" was read as what had happened in the game.
 */
export const LATER = 'If both sides play well, ';

/** Material that goes a few moves on, for `side`, and the move that takes it. `played` is the move the line answers, if it answers one. */
function laterSentence(fen: string, line: readonly string[], { wins }: LinePoint, side: Side, played: readonly LinePly[] = []): string | undefined {
  const plies = readLine(fen, line);
  if (!wins || plies.length < wins.to) return undefined;
  const o = lineOutcome(side, plies.slice(wins.from));
  const at = takenAt(plies, wins, o);
  const move = plies[at];
  if (!move) return undefined;
  const words = capital(describeOutcome(mainly(inAll(o, plies, wins, played)), false)).replace(' gives up ', ' loses ');
  return sentence(`${LATER}${words}${at ? ` ${o.gain >= 0 ? 'with' : 'after'} ${moveLabel(plies[at - 1]!.fenAfter, move.san)}` : ''}`);
}

/** How much of a line to show when nothing is said about it: about five plies, never stopping before a piece is taken back. */
function toARest(fen: string, line: readonly string[]): number {
  const plies = readLine(fen, line);
  let end = Math.min(5, plies.length);
  while (end < Math.min(plies.length, 9) && (plies[end]!.captured || plies[end - 1]!.san.endsWith('+'))) end++;
  return end;
}

/** Check after check while the Engine calls it even. That they never end isn't known: often a quiet move holds the draw in the end. */
function savedByChecks(replies: readonly LinePly[], score: Score): boolean {
  const checks = replies.filter((_, i) => i % 2 === 0).slice(0, 3);
  return score.cp === 0 && checks.every((r) => r.san.endsWith('+')) && checks.length === 3;
}

function change(side: Side, before: number, after: number): string {
  const [from, to] = [standing(before), standing(after)];
  const name = SIDE_NAMES[side];
  // "From winning to better" sounds like a gain.
  if (from === 'winning' && to === 'better') return `${name} is still better, but no longer winning.`;
  // "From winning to worse" stood beside 45 to 55%: those numbers are of what people make of it, and these words the Engine's.
  if (from === 'winning' && to === 'worse') return `${name} is no longer winning.`;
  if (from !== to) return `${name} went from ${from} to ${to}.`;
  if (to === 'level') return `The game is still about level, but a small edge went from ${name} to ${SIDE_NAMES[otherSide(side)]}.`;
  return after > 0 ? `${name} is still ${to}, but by much less.` : `${name} was ${from} already, and this makes it worse.`;
}

/** Where a move that the Player didn't play would leave them: "White went from better to level" was read as their own move. */
export function wouldStand({ side, playedScore }: GradedMove): string {
  const to = standing(winningChances(playedScore));
  return `${SIDE_NAMES[side]} would ${to === 'level' || to === 'better' ? 'only ' : ''}be ${to}.`;
}

/** Whether `uci` takes something too, and stays as far ahead as `won`, give or take a pawn: then what `won` counts is not what the other move is better for. */
function winsAsMuch(fen: string, { uci, replies }: Failed, won: LineOutcome): boolean {
  const [move] = readLine(fen, [uci]);
  if (!move?.captured) return false;
  const still = quiet(readLine(move.fenAfter, replies));
  return still.length > 0 && still.every((p) => won.gain - (behind(move.side, fen) - behind(move.side, p.fenAfter)) < 2);
}

/** What the best move `m` passed up wins, at once or a few moves on (`later`), in the words of `whyRight`. */
function passedUp(m: GradedMove): { won: LineOutcome; first: LinePly; later?: true } | undefined {
  const best = m.candidates[0];
  if (!best) return undefined;
  const plies = readLine(m.fenBefore, best.pv);
  const won = leadsTo(m.side, plies, best.score);
  if (missedWin(won, m.fenBefore, best.score)) return { won, first: plies[0]! };
  const wins = winsLater(m.fenBefore, best);
  // More goes later on: that doesn't undo what goes at once, "a queen for two bishops" and then a knight.
  if (won.gain > 0 && wins && wins.from >= won.line.length && worthSaying({ ...won, settled: true }, m.fenBefore, best.score)) return { won: inAll(won, plies, { from: 0, to: won.line.length }), first: plies[0]! };
  const later = wins && lineOutcome(m.side, plies.slice(wins.from));
  if (!later || later.gain <= 0) return undefined;
  // Taken with the move itself, and not taken back: it isn't "a few moves on".
  const now = !!plies[0]!.captured && later.gains.includes(plies[0]!.captured) && plies[1]?.capturedAt !== plies[0]!.to;
  return { won: inAll(later, plies, wins), first: plies[0]!, ...(now ? {} : { later: true as const }) };
}

/**
 * What `m` missed: "a chance to win a knight" while the better move stays back, "Nxe2+, which wins a
 * queen" where it is `named`. Undefined for a mate too long to follow with nothing won on the way.
 * A Second chance's `m` comes without the better moves, so only the kind of chance is known.
 */
function whatItMissed(m: GradedMove, replies: readonly string[], chance: 'mate' | 'material', answer: 'hidden' | 'named' | 'shown'): string | undefined {
  const passed = passedUp(m);
  if (passed && !passed.won.mate && winsAsMuch(m.fenBefore, { uci: m.uci, replies }, passed.won)) return undefined;
  if (answer === 'shown') return chance === 'mate' ? 'that mate' : 'that chance';
  if (!m.candidates.length) return chance === 'mate' ? 'a forced mate' : 'a chance to win something';
  if (!passed) return undefined;
  const { won, later } = passed;
  const san = m.candidates[0]!.san;
  if (won.mate) {
    if (answer === 'hidden') return won.mate.in === 1 ? 'a checkmate' : `a mate in ${won.mate.in}`;
    return won.mate.in === 1 ? `checkmate with ${san.replace('#', '')}` : `mate in ${won.mate.in}, starting with ${san}`;
  }
  // Taken back at once, it is won only by what comes next: "wins a knight" was read as false without those moves.
  const [first, back] = readLine(m.fenBefore, m.candidates[0]!.pv);
  const comes = answer === 'named' && !later && !won.losses.length && !!first?.captured && VALUE[first.captured] <= VALUE[first.role] && back?.capturedAt === first.to;
  const wins = describeOutcome(mainly(won), comes).replace(`${SIDE_NAMES[m.side]} `, '');
  if (answer === 'hidden') return `a chance to ${plain(wins)}${later ? ' a few moves on' : ''}`;
  // Further on, the other side can choose another way: it is the Engine's line that wins it.
  return `${san}, which ${later ? `in the Engine's line ${wins} a few moves on` : wins}`;
}

/** What the best move wins that `m`, a sound one, doesn't: "Nxe2+, which wins a queen". */
export const winsMore = (m: GradedMove, replies: readonly string[]) => whatItMissed(m, replies, 'material', 'named');

/**
 * Why a Mistake or a Blunder is one. `replies` is the Engine's line after it, and `chance` what
 * could be won in the position: a move can fail because of what it misses, not what it loses. What the
 * chance was stays back until the answer is out: then the better move is `named` with what it gives,
 * or was just `shown` above.
 */
export function whyWrong(m: GradedMove, replies: readonly string[], chance: SecondChanceAnswer['chance'] = null, further: LinePoint = {}, answer: 'hidden' | 'named' | 'shown' = 'hidden'): Reasons {
  const after = winningChances(m.playedScore);
  const them = SIDE_NAMES[otherSide(m.side)];
  const now = change(m.side, Math.min(1, after + m.winLoss), after);
  const end = outcomeOf(m.fenAfter);
  if (m.repeats) {
    const answer = m.repeats === m.uci ? undefined : playUci(m.fenAfter, m.repeats)?.san;
    return { why: [`${m.san} ${answer ? `lets ${them} repeat` : 'repeats'} the position a third time${answer ? ` with ${answer}` : ''}, which is a draw.`], now, plies: answer ? 2 : 1 };
  }
  if (end && !end.winner) return { why: end.reason === 'stalemate' ? [`${m.san} is stalemate: ${them} has no legal move, so the game is a draw.`, leaveAMove(otherSide(m.side))] : [`The game is a draw after ${m.san}.`], now, plies: 1 };

  const line = readLine(m.fenAfter, replies);
  const [reply] = line;
  if (!reply) return { why: [], now, plies: 1 };
  if (reply.san.endsWith('#')) return { why: [`${them} can give checkmate with ${reply.san}.`], now: '', plies: 2 };
  const lost = outcome(m.fenBefore, m.uci, replies, m.playedScore);
  if (lost?.mate) {
    // Once the answer is out: what the move stopped guarding is why there is a mate.
    const allowed = answer === 'hidden' ? undefined : cause(m, replies);
    return { why: [...(allowed?.startsWith(`${m.san} stops guarding `) ? [sentence(allowed)] : []), result(lost, m.fenAfter, replies)], now: '', plies: replies.length + 1 };
  }
  if (savedByChecks(line, m.playedScore)) return { why: [`${them} can chase the king with checks, starting with ${reply.san}, and gets at least a draw.`], now, plies: 6 };

  // What the reply does on the board, and what the mistake did to allow it.
  const mated = backIsMate(reply, line[1]);
  const point = facts(m.fenAfter, reply.uci, replies.slice(1), POINT);
  const because = point && (answer === 'hidden' || !reply.captured) ? undefined : cause(m, replies, lost?.losses);
  // Once the answer is out: that the move left the piece is more than what the reply takes and attacks.
  const caused = point && !because?.startsWith(`${m.san} stops guarding the `) ? undefined : because;
  const reason = point && !caused ? `${them} plays ${reply.san}, which ${facts(m.fenAfter, reply.uci, replies.slice(1), ['takes', ...POINT])}` : caused;
  if (lost && lost.gain < 0) {
    // The reason named the piece and what takes it: the moves would only say it again.
    const [piece, more] = lost.losses.filter((r) => r !== 'pawn');
    const told = !!caused && !!piece && !more && !/ stops guarding [a-h][1-8],/.test(caused) && caused.includes(`he ${piece} `);
    const cost = `${result(lost, m.fenAfter, replies.slice(0, told ? 1 : Math.max(1, lost.line.length - 1)), !!reason)}${mated ? '' : noBetterBack(lost, readLine(m.fenBefore, [m.uci, ...replies]))}`;
    return { why: [...(reason ? [sentence(reason)] : []), cost, ...(mated ? [mated] : [])], cost, now, plies: Math.max(2, lost.line.length) };
  }
  const rest = Math.max(toARest(m.fenBefore, [m.uci, ...replies]), further.wins ? further.wins.to + 1 : 0);
  // Nothing goes at once: what the reply threatens, and what goes a few moves on.
  const later = laterSentence(m.fenAfter, replies, further, m.side, readLine(m.fenBefore, [m.uci]));
  const passed = chance ? whatItMissed(m, replies, chance, answer) : undefined;
  const missed = passed ? sentence(`${m.san} misses ${passed}`) : undefined;
  // A piece or a mate that was there to be taken at once is what a Player can see: it comes before what the reply prepares.
  if (missed && !later && (after > -0.18 || (answer !== 'hidden' && !reply.captured && missedAtOnce(m)))) return { why: [missed], now, plies: rest };
  // A threat that comes only after more moves is too far to follow where something plainer is known.
  const threat = point || (because && further.threat?.at) ? undefined : threatSentence(m.fenAfter, replies, further);
  const more = [threat, later].filter((s) => s !== undefined);
  // Why it isn't taken back says more than what else the reply attacks.
  const takes = caused ?? `${them} plays ${reply.san}, which ${facts(m.fenAfter, reply.uci, replies.slice(1), ['takes'])}`;
  const why = mated && !more.length ? [sentence(takes), mated] : [...(reason ? [sentence(reason)] : []), ...more];
  // Whoever took the piece themselves needn't hear that it could be taken.
  const cost = reason?.startsWith(`${m.san} puts the `) ? { cost: more.join(' ') } : {};
  return { why: why.length || !missed ? why : [missed], ...cost, now, plies: rest };
}

/** Whether the best move `m` passed up takes a piece with the move itself, or mates soon. */
function missedAtOnce(m: GradedMove): boolean {
  const passed = passedUp(m);
  return !!passed && !passed.later && (!!passed.won.mate || (passed.won.gain > 2 && !!passed.first.captured));
}

/** What `m` missed, which another way to take the same piece did not. */
export function chanceMissed(m: GradedMove): SecondChanceAnswer['chance'] {
  return m.san.includes('x') && m.candidates[0]?.uci.slice(2, 4) === m.uci.slice(2, 4) ? null : chanceIn(m);
}

const onlyMisses = (m: GradedMove, said: string) => said.startsWith(`${m.san} misses a `);

/** Said of a capture that lands beside the pawn it takes: without the words nobody finds the pawn on that square. */
export const inPassing = (p: LinePly): string => (p.captured && p.capturedAt !== p.to ? ' en passant' : '');

/** The reply to look at, when nothing shows why a move fails. */
export function bestReply(m: GradedMove, replies: readonly string[]): string | undefined {
  const [reply] = readLine(m.fenAfter, replies);
  return reply && `${SIDE_NAMES[reply.side]}’s best reply is ${moveLabel(m.fenAfter, reply.san)}${inPassing(reply)}.`;
}

/** Live Coaching tells of material only when it goes by the reply's next move: later than that, the Player can't see it coming. */
const SOON = 2;

/**
 * What a Mistake or a Blunder allows, for Live Coaching: undefined when the board and the line show
 * nothing worth saying, or only a chance it missed. The Player may take the move back, so a sound
 * move they could play in its place is never named, not even inside the line. Once they
 * `found` the reply themselves, only what it costs is said, where that is known.
 */
export function whatItAllows(m: GradedMove, replies: readonly string[], further: LinePoint, found = false): string | undefined {
  const { wins, ...rest } = further;
  const plies = readLine(m.fenAfter, replies);
  const soon = wins && plies.length >= wins.to && takenAt(plies, wins, lineOutcome(m.side, plies.slice(wins.from))) <= SOON;
  const best = m.candidates[0];
  if (!best) return undefined;
  const { why: all, cost } = whyWrong(m, replies, chanceMissed(m), soon ? further : rest);
  const why = found && cost ? [cost] : all;
  const names = namesSound(m);
  const said = why
    .filter((s) => !onlyMisses(m, s))
    .map((s) => (names(s) ? withoutLines(s) : s));
  return said.length && !said.some(names) ? said.join(' ') : undefined;
}

/** Whether words name a sound move the Player could still play in place of `m`. */
export function namesSound(m: GradedMove): (words: string) => boolean {
  const sound = soundOptions(m).map((c) => c.san);
  return (words) => namedIn(words, sound) !== undefined;
}

/**
 * "If Black's bishop takes White's rook on a1, White mates in 2 (…).": why a piece that the better move leaves to be
 * taken can't be. In one sentence, as it stands beside why that move is better; undefined where nothing shows it.
 */
export function whyNotTaken({ move, replies, further }: FailedAnswer): string | undefined {
  const [take] = readLine(move.fenBefore, [move.uci]);
  const [first] = readLine(move.fenAfter, replies);
  if (!take?.captured || !first) return undefined;
  const lost = outcome(move.fenBefore, move.uci, replies, move.playedScore);
  const does = facts(move.fenAfter, first.uci, replies.slice(1), ['takes', ...POINT]);
  const then = first.san.endsWith('#') ? `${SIDE_NAMES[first.side]} can give checkmate with ${first.san}.`
    : lost && (lost.mate || lost.gain < 0) ? result(mainly(lost), move.fenAfter, lost.mate ? replies : replies.slice(0, Math.max(1, lost.line.length - 1)), false)
    : threatSentence(move.fenAfter, replies, further) ?? (goesForPiece(does) && sentence(`${SIDE_NAMES[first.side]} plays ${first.san}, which ${does}`));
  return then ? `If ${sentence(`${SIDE_NAMES[take.side]}'s ${take.role} takes ${named({ side: first.side, role: take.captured, square: take.to })}`).slice(0, -1)}, ${then}` : undefined;
}

/** What the Player played as the opponent's best answer, next to what the Engine answers: `best`, and `them` by name. */
export function whatWasExpected({ san, grade }: { san: string; grade: MoveGrade }, best: string | undefined, them: string): string {
  // Asked "what can they take?", somebody who names the piece and takes it with another one saw what was asked.
  const [on, by] = [san, best].map((s) => /x([a-h][1-8])/.exec(s ?? '')?.[1]);
  if (san !== best && !isSoundGrade(grade) && on && on === by) return `You found what ${them} takes. ${best} takes it better than ${san}.`;
  return san === best ? `You found ${them}’s best answer.` : isSoundGrade(grade) ? `${san} is a good answer for ${them} too.` : `${them} has better than ${san}: ${best}.`;
}

/** Both sides can have a move of the same name, such as Nxd5: `words` about the Player's `san` then say whose it is, next to the `answers` named before them. */
export function ownMove(san: string, answers: readonly (string | undefined)[], words: string): string {
  const bare = (s: string) => s.replace(/[+#]/g, '');
  return answers.some((a) => a && bare(a) === bare(san)) && words.startsWith(`${san} `) ? `Your own move ${words}` : words;
}

/** Whether `why` tells of something won, which "that chance" can then point at. "You are still better" was all a Player had read. */
export const namesChance = (why: readonly string[]) => why.some((s) => /\b(?:wins?|mate|checkmate)\b/.test(s));

/** That `san` stops the threat, or, where the same move is still there and only wins nothing any more, that. */
function stopsThreat(san: string, after: string | undefined, theirs: string, threat: ScoredLine, stopped: string): string {
  const [, named, wins] = /^(\S+), which would (?:take the \S+ and )?(.+)$/.exec(stopped) ?? [];
  const still = named && after && playUci(after, threat.pv[0]!)?.san;
  const bare = (move: string) => move.replace(/[+#]$/, '');
  return still && bare(still) === bare(named) ? `${san} means that ${theirs} ${named} would no longer ${wins}` : `${san} stops ${theirs} threat of ${stopped}`;
}

/** What a sound move that takes nothing is for: a threat it stops, one it makes, and what it wins later. */
function whatElse(fen: string, san: string, line: readonly string[], side: Side, further: SoundPoint): string[] {
  const [move] = readLine(fen, line);
  // Of a piece that is taken nobody needs to hear what it threatened.
  const taken = further.stops?.pv[0]?.slice(0, 2) === line[0]?.slice(2, 4);
  const stopped = further.stops && !taken && threatens(fen, further.stops, true);
  const made = threatIn(readLine(fen, line), further.threat, 'threatens');
  // Won with the move itself, it has been said.
  const later = further.wins?.from ? laterSentence(fen, line, further, side) : undefined;
  return [
    ...(stopped ? [sentence(stopsThreat(san, move?.fenAfter, `${SIDE_NAMES[otherSide(side)]}'s`, further.stops!, stopped))] : []),
    ...(made ? [sentence(`${stopped ? 'It also' : san} ${made}`)] : []),
    ...(later ? [later] : []),
  ];
}

/** "Bxa3 wins a pawn.", or with the later move of the line that takes it. */
function pawnSentence(fen: string, line: readonly string[], score: Score): string | undefined {
  const plies = readLine(fen, line);
  const at = winsPawn(fen, line, score);
  const take = plies[at];
  if (!take) return undefined;
  const wins = behind(take.side, fen) > 0 ? 'wins back a pawn' : 'wins a pawn';
  if (at) return sentence(`${SIDE_NAMES[take.side]} ${wins} with ${moveLabel(plies[at - 1]!.fenAfter, take.san)}`);
  // Taken back first: the line shows how it is won all the same.
  const back = plies[1]?.capturedAt === take.to;
  const end = plies.findIndex((p, i) => i > 1 && !p.captured && !plies[i + 1]?.captured);
  const shows = back && end > 1 ? ` (${numberedMoves(fen, line.slice(0, Math.min(end, READABLE_PLIES))).map((m) => m.label).join(' ')})` : '';
  return sentence(`${take.san} ${wins}${shows}`);
}

/** "In the best line, Qh4+ comes a move later.": then the move that failed was no bad idea, only too early. For once the answer is out. */
export function comesLater({ fenBefore, uci }: Pick<GradedMove, 'fenBefore' | 'uci'>, best: readonly string[]): string | undefined {
  const [move] = readLine(fenBefore, [uci]);
  const next = readLine(fenBefore, best)[2];
  return move && next?.uci === uci && next.role === move.role && next.captured === move.captured ? `In the best line, ${next.san} comes a move later.` : undefined;
}

/**
 * "The rook is lost after Kf5 too, but not with check.": said after `why` where all that shows is a piece that goes, and
 * the best move doesn't keep it either. `best` names that move, or is "the best move" while it stays back. And why that
 * one is better all the same: "The knight is lost after Bc5 too" left somebody asking what Bc5 was good for.
 */
export function goesToo({ side, playedScore, winLoss }: Pick<GradedMove, 'side' | 'playedScore' | 'winLoss'>, goes: GoesAnyway | undefined, best: string, why: readonly string[]): string | undefined {
  const said = why.join(' ');
  if (!goes || /threatening|costs \w+ a move|checkmate| mates? in |If both sides play well, |promotes/.test(said)) return undefined;
  const counted = / loses /.test(said);
  // What the reply attacks besides says more than the piece it takes.
  if (!counted && / (?:attacks|traps|pins) /.test(said)) return undefined;
  const names = counted ? ` loses an? ${goes.role}\\b` : `\\b${goes.role} (?:on [a-h][1-8]|where)\\b`;
  if (!new RegExp(names).test(said)) return undefined;
  const after = winningChances(playedScore);
  const stays = standing(Math.min(1, after + winLoss));
  const all = goes.check ? ', but not with check'
    : stays === standing(after) || stays === 'worse' || stays === 'losing' ? ''
    : stays === 'level' ? ', but the game stays about level' : `, but ${SIDE_NAMES[side]} is still ${stays} there`;
  return `The ${goes.role} is lost after ${best} too${all}.`;
}

/** `does`, what the best move does, without a piece it keeps from being won when that piece goes later all the same (`goesToo`). */
export function withoutKept(does: readonly string[], goes: GoesAnyway | undefined): string[] {
  const kept = goes ? does.find((s) => new RegExp(` would no longer .*\\b${goes.role}\\b`).test(s)) : undefined;
  // What came after it began with "It also".
  return does.filter((s) => s !== kept).map((s) => (kept ? s.replace(/^It also /, `${kept.split(' ')[0]} `) : s));
}

/** Whether `said`, the words above, already tell what happens after that capture: by its moves, or as "If White takes on f6". */
export function saysOfTaking(said: string, { move, replies }: FailedAnswer): boolean {
  const beats = replies[0] && playUci(move.fenAfter, replies[0])?.san;
  return !!beats && said.includes(move.san) && said.includes(beats)
    || new RegExp(`\\b[Ii]f (?:\\w+ takes the |[^.,]*\\btakes? [^.,]*\\b${move.uci.slice(2, 4)}\\b)`).test(said);
}

/** Whether what a move `does` takes or attacks more than pawns: a pawn is not worth a piece. */
const goesForPiece = (does: string) => / (?!pawn)\w+ on [a-h][1-8]/.test(does.replace(/, and .*/, ''));

/** "If White takes the rook, Nd3+ attacks two pieces at once: …": what a piece is given up for, by the move after it is taken. */
function givenFor([move, back, next, ...rest]: readonly LinePly[]): string | undefined {
  if (!move || !next || back?.capturedAt !== move.to || next.capturedAt === move.to || VALUE[move.promotion ?? move.role] - (move.captured ? VALUE[move.captured] : 0) < 2) return undefined;
  const does = facts(back.fenAfter, next.uci, rest.map((p) => p.uci), GOOD);
  return goesForPiece(does) ? sentence(`If ${SIDE_NAMES[back.side]} takes the ${move.promotion ?? move.role}, ${next.san} ${does}`) : undefined;
}

/** What a sound move does. `line` is the Engine's line after it, `score` the Engine's score of it for its side, and `failed` the move it is compared with. */
export function whyRight(fen: string, uci: string, line: readonly string[], score: Score, points: SoundPoint = {}, failed?: Failed): Reasons {
  const [move] = readLine(fen, [uci]);
  if (!move) return { why: [], now: '', plies: 1 };
  if (move.san.endsWith('#')) return { why: [`${move.san} is checkmate.`], now: '', plies: 1 };
  const won = outcome(fen, uci, line, score);
  const asMuch = (o: LineOutcome) => !!failed && winsAsMuch(fen, failed, o);
  const { wins, ...others } = points;
  const plies = readLine(fen, [uci, ...line]);
  const further: SoundPoint = wins && asMuch(inAll(lineOutcome(move.side, plies.slice(wins.from)), plies, wins)) ? others : points;
  if (won?.mate && won.gain > 0) return { why: [result(won, fen, [uci, ...line])], now: '', plies: line.length + 1 };
  // Taking what the move played took as well is no reason to prefer it.
  const same = !!move.captured && failed?.uci.slice(2, 4) === move.to;
  // Nor is one that is taken back at a loss: what it is for comes later in the line.
  const [back] = readLine(move.fenAfter, line);
  const gives = !!move.captured && back?.capturedAt === move.to && VALUE[move.promotion ?? move.role] - VALUE[move.captured] > 1;
  const does = facts(fen, uci, line, same || gives ? GOOD.filter((k) => k !== 'takes') : GOOD);
  // Nothing can take it back, and the score says that it is won: the other side can still win as much elsewhere.
  const keeps = move.captured === 'pawn' ? worthAPawn(fen, move.side, score) : !!won && won.gain > 0;
  const free = !!move.captured && keeps && !(won && won.gain > 0 && won.line.length > 1) && !same && !gives && back?.capturedAt !== move.to && !legalMoves(move.fenAfter).some((u) => u.slice(2, 4) === move.to);
  const why = does ? [sentence(`${move.san} ${does}${free && !/ and /.test(does) ? ', and nothing can take back' : ''}`)] : [];
  // What it gives up on the way to an equal game is in the line, not the reason to play it.
  const sooner = !!won && asMuch(won);
  const tell = won && won.gain > 0 && !same && !sooner && (!does || won.line.length > 1);
  if (tell) why.push(result(won, fen, [uci, ...line].slice(0, won.line.length)));
  if (!tell) why.push(...whatElse(fen, move.san, [uci, ...line], move.side, does ? { ...further, threat: undefined } : further).slice(0, 2 - why.length));
  // Too long to follow, but there.
  if (!why.length && (score.mate ?? 0) > LONGEST_MATE) why.push(`${move.san} starts a forced checkmate.`);
  // A piece that goes further on says more than the pawn.
  const pawn = tell || same || sooner || free || (further.wins && why.length > 1) || score.mate ? undefined : pawnSentence(fen, [uci, ...line], score);
  if (pawn?.startsWith(move.san) && (!why.length || /^\S+ takes [^,]* pawn on [a-h][1-8]\b/.test(why[0]!))) why.splice(0, 1, pawn);
  const given = !tell && why.length < 2 && !why.some((s) => s === pawn || s.startsWith(LATER)) ? givenFor(plies) : undefined;
  if (given) why.push(given);
  // It wins nothing itself: what it does about the reply to the other move.
  const instead = !why.length ? prevents(fen, [uci, ...line], failed) : undefined;
  const time = why.length < 2 && !score.mate && !tell ? gainsTime(fen, [uci, ...line]) : undefined;
  if (instead) why.push(sentence(`${move.san} ${instead}${!time && move.san.endsWith('+') && !instead.startsWith('moves ') ? ', with check' : ''}`));
  if (time) why.push(`${why.length ? 'The check' : `${move.san} is check, which`} leaves time to save ${time}.`);
  if (pawn && !why.length) why.push(pawn);
  const to = standing(winningChances(score));
  const name = SIDE_NAMES[move.side];
  const now = to === 'level' ? 'The game stays level.' : to === 'winning' || to === 'better' ? `${name} is still ${to}.` : `${name} is still ${to}, but loses no more ground.`;
  return { why, now, plies: tell ? won.line.length : Math.max(toARest(fen, [uci, ...line]), further.wins?.to ?? 0) };
}
