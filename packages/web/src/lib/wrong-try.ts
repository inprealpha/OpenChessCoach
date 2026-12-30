// What is said after a wrong move in a Second chance, while the Player may still try again. Where the
// reasons of a Review end at "If both sides play well, …" or at the reply's name, this says what the reply
// takes and where that leaves the Player, or nothing at all: the arrow and the row of moves show the
// reply already. Measured on Maia-3's wrong moves: docs/research/wrong-tries.md.
import { legalMoves, otherSide, SIDE_NAMES } from '@chess-coach/shared/chess';
import { describeOutcome, lineOutcome, loosePieces, readLine, VALUE, type LinePly } from '@chess-coach/shared/coach/explain';
import type { GradedMove } from '@chess-coach/shared/analysis';
import { negateScore, standing, winningChances } from '@chess-coach/shared/grader';
import type { AnsweredMove, SecondChanceAnswer } from '@chess-coach/shared/protocol';
import { chanceIn, pawnIn, worthAPawn, type LinePoint } from '@chess-coach/shared/second-chance-why';
import { bestReply, inPassing, namesSound, whyWrong, type Reasons } from '../score/reasons.ts';
import { atRest, behind, costs, down, materialLost, ROLES } from '@chess-coach/shared/material-down';

const BAD: readonly string[] = ['worse', 'losing'];

export function whyTryFails(m: GradedMove, { replies, chance, pawn, further, open }: Pick<SecondChanceAnswer, 'replies' | 'chance' | 'pawn' | 'further' | 'open'>): Reasons {
  const { wins, ...soon } = further;
  const said = whyWrong(m, replies, chance, soon);
  // A mate let go says more than what the reply threatens or a loss further on: only a piece or a game lost at once comes first.
  // A move with its better moves is a Blunder in a game: which mate it was is known.
  if (chance === 'mate' && !m.candidates.length && said.now && said.cost === undefined && !/\bdraw\b/.test(said.why[0] ?? '')) return { ...said, why: [`${m.san} misses a forced mate.`] };
  const plies = readLine(m.fenAfter, replies);
  const later = pieceLost(m, plies, wins);
  if (said.why.length && !(later && said.why[0]!.startsWith(`${m.san} misses `))) {
    // The reply goes for the very piece that is lost: it is more than a threat.
    if (later?.square && said.why.length === 1 && / (?:attacks|traps|pins) /.test(said.why[0]!) && said.why[0]!.includes(` on ${later.square}`)) return { ...said, why: [...said.why, later.words.replace(` on ${later.square}`, '')] };
    return said;
  }
  if (later) return { ...said, why: [later.words], plies: Math.max(said.plies, later.at + 2) };

  const name = SIDE_NAMES[m.side];
  const [reply] = plies;
  const rest = atRest(m.fenAfter, replies);
  const short = rest && down(m.side, rest, 1);
  const lost = rest === undefined ? 0 : behind(m.side, rest) - behind(m.side, m.fenBefore);
  const standsAt = [standing(Math.min(1, winningChances(m.playedScore) + m.winLoss)), standing(winningChances(m.playedScore))] as const;
  // Far less than that by the score: the captures aren't over where the line comes to rest, or something makes up for them.
  const borneOut = rest !== undefined && (m.playedScore.cp === undefined || behind(m.side, rest) + m.playedScore.cp / 100 <= 1.5);
  /** Said whether or not the Player found the reply. */
  const always = (words: string): Reasons => ({ ...said, why: [words], cost: words });
  // A pawn that the score doesn't miss: it comes back, or something else makes up for it.
  const best = m.candidates[0]?.score.cp;
  const missed = lost !== 1 || best === undefined || m.playedScore.cp === undefined || best - m.playedScore.cp >= 100;
  if (!missed && reply?.captured !== 'pawn') return said;
  const gone = lost === 1 && worthAPawn(m.fenBefore, otherSide(m.side), negateScore(m.playedScore));
  // Behind on the board and by the score: what went is why the move fails.
  const material = short && borneOut && missed && standsAt[0] !== standsAt[1] && BAD.includes(standsAt[1]) ? materialLost(m.side, m.fenBefore, m.fenAfter, replies) : undefined;
  const loses = material && (material !== 'a pawn' || gone) ? `${name} loses ${material}.` : undefined;
  if (reply?.captured) {
    if (short && !lost && reply.captured !== 'pawn' && BAD.includes(standsAt[1])) return always(`After the trade, ${name} is ${short === down(m.side, m.fenBefore, 1) ? 'still ' : ''}${short}.`);
    // The Player's own next move may be the one to find.
    const at = plies.findIndex((p, i) => i % 2 === 1 && p.capturedAt === reply.to);
    const taken = at > 0 && (open === undefined || open > at);
    const cost = lost > 0 ? loses ?? (missed && gone ? `${name} loses a pawn.` : '') : '';
    // Taken back at once and still a loss: what makes it one is what goes next.
    const next = cost && at === 1 ? plies.findIndex((p, i) => i > 1 && p.captured && p.side === reply.side && plies[i + 1]?.capturedAt !== p.to) : -1;
    const then = next < 0 || next > 4 ? undefined : plies[next]!.capturedAt === reply.to ? 'takes again' : `then takes the ${plies[next]!.captured} on ${plies[next]!.capturedAt}`;
    const back = !taken || (cost && at > 1) ? '' : then ? `, ${name} takes back, and ${SIDE_NAMES[reply.side]} ${then}` : `, and ${name} takes back${at > 1 ? ' later' : ''}`;
    const takes = `${SIDE_NAMES[reply.side]}’s ${reply.role} takes the ${reply.captured} on ${reply.capturedAt}${inPassing(reply)}${back}.`;
    if (lost > 0) return { ...said, why: loses ? [takes, loses] : [takes], cost };
    if (!pawn) return { ...said, why: [takes], cost: '' };
  }
  if (loses) return always(loses);
  if (pawn && lost >= 0) return always(`${m.san} misses a chance to win a pawn.`);
  return said;
}

/** What is said of one of three moves that the Player marked and that is no Mistake: they may well have seen the pawn it costs. */
export const markedForNothing = ({ move, replies }: AnsweredMove): string =>
  `You marked it${costs(move.side, move.fenBefore, move.fenAfter, replies) ? '. It can cost a pawn later, but that is' : ', but it is'} no Mistake.`;

/** Whether one of these for the other is an even trade. */
const even = (a: LinePly['role'], b: LinePly['role']) => Math.abs(VALUE[a] - VALUE[b]) < 1;

/**
 * Why nothing goes after one of three moves that is no Mistake, from the board alone: nothing can be taken, it is a trade, or
 * what can be taken is guarded. Undefined where something looks free all the same: only the Engine knows better there.
 */
export function whyNothingGoes({ move, replies }: AnsweredMove): string | undefined {
  const { side, fenBefore, fenAfter } = move;
  const [own] = readLine(fenBefore, [move.uci]);
  if (!own || costs(side, fenBefore, fenAfter, replies)) return undefined;
  const [me, them] = [SIDE_NAMES[side], SIDE_NAMES[otherSide(side)]];
  const loose = loosePieces(fenAfter).filter((l) => l.piece.side === side);
  // What the move took is taken back.
  const swap = own.captured && readLine(fenAfter, replies)[0]?.capturedAt === own.to;
  if (loose.some((l) => !swap || l.piece.square !== own.to)) return undefined;
  if (swap) return !own.promotion && even(own.role, own.captured!) ? `It’s an even trade: ${own.role} for ${own.captured}.` : undefined;
  const takes = legalMoves(fenAfter).flatMap((uci) => readLine(fenAfter, [uci])).filter((p) => p.captured);
  if (!takes.length) return `${them} can’t take anything after it.`;
  if (!takes.every((take) => canTakeBack(take))) return undefined;
  // The piece they were asked about, then the biggest trade on offer: that a guarded pawn can be taken by a piece worries nobody.
  const feared = takes.filter((p) => p.capturedAt === own.to || (p.captured !== 'pawn' && even(p.role, p.captured!)));
  const [take] = feared.sort((a, b) => Number(b.capturedAt === own.to) - Number(a.capturedAt === own.to) || VALUE[b.captured!] - VALUE[a.captured!] || VALUE[a.role] - VALUE[b.role]);
  return take ? `${them}’s ${take.role} can take the ${take.captured} on ${take.capturedAt}, but ${me} can take back.` : `Everything ${them} can take is guarded.`;
}

/** Whether what `take` took can be taken back, without another piece or the game going for it. */
function canTakeBack(take: LinePly): boolean {
  return legalMoves(take.fenAfter).filter((uci) => uci.slice(2, 4) === take.to).some((uci) => {
    const [back] = readLine(take.fenAfter, [uci]);
    return !!back && !loosePieces(back.fenAfter).some((l) => l.piece.side === back.side && l.piece.role !== 'pawn')
      && !legalMoves(back.fenAfter).some((next) => readLine(back.fenAfter, [next])[0]!.san.endsWith('#'));
  });
}

/**
 * The words in a game and in a Lesson where `whatItAllows` has none: what `whyTryFails` says, or
 * else the reply, and where that leaves the Player. No Coach is asked: with no reason on the board it
 * filled the gap with a quiz.
 */
export function whatIsLeft(m: GradedMove, replies: readonly string[], further: LinePoint): string {
  const chance = chanceIn(m);
  const { why, now } = whyTryFails(m, { replies: [...replies], chance, further, ...(!chance && pawnIn(m) ? { pawn: true } : {}) });
  const said = why.join(' ');
  return [said && !namesSound(m)(said) ? said : bestReply(m, replies), now].filter(Boolean).join(' ');
}

/** "Black loses the knight on e2 a few moves on.": only a piece the Player sees where it is taken. */
function pieceLost(m: GradedMove, plies: readonly LinePly[], wins: LinePoint['wins']): { words: string; at: number; square?: string } | undefined {
  if (!wins || plies.length < wins.to) return undefined;
  const o = lineOutcome(m.side, plies.slice(wins.from));
  const queen = plies.findIndex((p, i) => i >= wins.from && i < wins.to && p.side !== m.side && p.promotion);
  if (queen > 0 && !o.losses.length && !o.gains.length) return { words: `${SIDE_NAMES[plies[queen]!.side]}’s ${plies[queen]!.from[0]}-pawn becomes a ${plies[queen]!.promotion} a few moves on.`, at: queen };
  const role = ROLES.find((r) => o.losses.includes(r));
  if (!role || o.losses.filter((r) => r === role).length > 1 || o.gain >= 0) return undefined;
  const at = plies.findIndex((p, i) => i >= wins.from && i < wins.to && p.side !== m.side && p.captured === role);
  const square = plies[at]?.capturedAt;
  if (!square) return undefined;
  const outcome = describeOutcome(o, false).replace(' gives up ', ' loses ');
  // Put there only after the try: named by the reply that wins it, if that is the move before.
  if (plies.slice(0, at).some((p) => p.to === square)) return at === 2 ? { words: `${SIDE_NAMES[plies[0]!.side]} plays ${plies[0]!.san}${inPassing(plies[0]!)}, and ${outcome}.`, at } : undefined;
  const words = outcome.replace(` a ${role}`, ` the ${role} on ${square}`);
  return { words: `${words[0]!.toUpperCase()}${words.slice(1)}${at > 2 ? ' a few moves on' : ''}.`, at, square };
}
