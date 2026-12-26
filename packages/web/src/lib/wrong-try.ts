// What is said after a wrong move in a Second chance, while the Player may still try again. Where the
// reasons of a Review end at "In the Engine's line …" or at the reply's name, this says what the reply
// takes and where that leaves the Player, or nothing at all: the arrow and the row of moves show the
// reply already. Measured on Maia-3's wrong moves: docs/research/wrong-tries.md.
import { otherSide, SIDE_NAMES } from '@chess-coach/shared/chess';
import { describeOutcome, lineOutcome, readLine, type LinePly } from '@chess-coach/shared/coach/explain';
import type { GradedMove } from '@chess-coach/shared/analysis';
import { negateScore, standing, winningChances } from '@chess-coach/shared/grader';
import type { AnsweredMove, SecondChanceAnswer } from '@chess-coach/shared/protocol';
import { chanceIn, pawnIn, worthAPawn, type LinePoint } from '@chess-coach/shared/second-chance-why';
import { bestReply, namesSound, whyWrong, type Reasons } from '../score/reasons.ts';
import { atRest, behind, costs, down, ROLES } from '@chess-coach/shared/material-down';

const BAD: readonly string[] = ['worse', 'losing'];

export function whyTryFails(m: GradedMove, { replies, chance, pawn, further, open }: Pick<SecondChanceAnswer, 'replies' | 'chance' | 'pawn' | 'further' | 'open'>): Reasons {
  const { wins, ...soon } = further;
  const said = whyWrong(m, replies, chance, soon);
  // A mate let go says more than what the reply threatens or a loss further on: only a piece or a game lost at once comes first.
  // A move with its better moves is a Blunder in a game, which `whatItMisses` speaks for.
  if (chance === 'mate' && !m.candidates.length && said.now && said.cost === undefined && !/\bdraw\b/.test(said.why[0] ?? '')) return { ...said, why: [`${m.san} misses a forced mate.`] };
  const plies = readLine(m.fenAfter, replies);
  const later = pieceLost(m, plies, wins);
  if (said.why.length && !(later && said.why[0]!.startsWith(`${m.san} misses `))) {
    // The reply goes for the very piece that is lost: it is more than a threat.
    if (later?.square && said.why.length === 1 && / attacks /.test(said.why[0]!) && said.why[0]!.includes(` on ${later.square}`)) return { ...said, why: [...said.why, later.words.replace(` on ${later.square}`, '')] };
    return said.cost === '' && later ? { ...said, cost: later.words } : said;
  }
  if (later) return { ...said, why: [later.words], plies: Math.max(said.plies, later.at + 2) };

  const name = SIDE_NAMES[m.side];
  const [reply] = plies;
  const rest = atRest(m.fenAfter, replies);
  const short = down(m.side, m.fenAfter, replies, 1);
  const lost = rest === undefined ? 0 : behind(m.side, rest) - behind(m.side, m.fenBefore);
  const standsAt = [standing(Math.min(1, winningChances(m.playedScore) + m.winLoss)), standing(winningChances(m.playedScore))] as const;
  // Far less than that by the score: the captures aren't over where the line comes to rest, or something makes up for them.
  const borneOut = rest !== undefined && (m.playedScore.cp === undefined || behind(m.side, rest) + m.playedScore.cp / 100 <= 1.5);
  const now = short && borneOut && lost > 0 && standsAt[0] !== standsAt[1] && BAD.includes(standsAt[1]) ? `${name} went from ${standsAt[0]} to ${standsAt[1]}, ${short}.` : said.now;
  /** Said whether or not the Player found the reply. */
  const always = (words: string): Reasons => ({ ...said, why: [words], cost: words, now });
  // A pawn that the score doesn't miss: it comes back, or something else makes up for it.
  const best = m.candidates[0]?.score.cp;
  const missed = lost !== 1 || best === undefined || m.playedScore.cp === undefined || best - m.playedScore.cp >= 100;
  if (!missed && reply?.captured !== 'pawn') return said;
  const gone = lost === 1 && worthAPawn(m.fenBefore, otherSide(m.side), negateScore(m.playedScore));
  if (reply?.captured) {
    if (short && !lost && reply.captured !== 'pawn' && BAD.includes(standsAt[1])) return always(`After the trade, ${name} is ${short}.`);
    // The Player's own next move may be the one to find.
    const at = plies.findIndex((p, i) => i % 2 === 1 && p.capturedAt === reply.to && (i === 1 || p.captured === reply.role));
    const taken = at > 0 && (open === undefined || open > at);
    const takes = `${SIDE_NAMES[reply.side]}’s ${reply.role} takes the ${reply.captured} on ${reply.capturedAt}${taken ? `, and ${name} takes back${at > 1 ? ' later' : ''}` : ''}.`;
    if (lost > 0) return { ...said, why: [takes], cost: missed && gone && now === said.now ? `${name} loses a pawn.` : '', now: missed ? now : said.now };
    if (!pawn) return { ...said, why: [takes], cost: '', now };
  }
  if (pawn && lost >= 0) return always(`${m.san} misses a chance to win a pawn.`);
  return { ...said, now };
}

/** What one of three moves to judge loses, with no search: its line was picked because something is gone when it comes to rest (data-prep/three-moves.ts). */
export function whatItLoses({ move, replies }: AnsweredMove): string {
  const { why, now } = whyTryFails(move, { replies, chance: null, further: {} });
  return [...why, ...(!why.length || / down\b/.test(now) ? [now] : [])].join(' ');
}

/** What is said of one of three moves that the Player marked and that is no Mistake: they may well have seen the pawn it costs. */
export const markedForNothing = ({ move, replies }: AnsweredMove): string =>
  `You marked it${costs(move.side, move.fenBefore, move.fenAfter, replies) ? '. It can cost a pawn, but that is' : ', but it is'} no Mistake.`;

/**
 * The words in a game and in a Lesson where `whatItAllows` and `whatItMisses` have none: what `whyTryFails` says, or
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
  if (plies.slice(0, at).some((p) => p.to === square)) return at === 2 ? { words: `${SIDE_NAMES[plies[0]!.side]} plays ${plies[0]!.san}, and ${outcome}.`, at } : undefined;
  const words = outcome.replace(` a ${role}`, ` the ${role} on ${square}`);
  return { words: `${words[0]!.toUpperCase()}${words.slice(1)}${at > 2 ? ' a few moves on' : ''}.`, at, square };
}
