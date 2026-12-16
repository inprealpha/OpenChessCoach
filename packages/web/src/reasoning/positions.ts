// Lichess contributors, rated standard games, January 2013 (CC0). The path and
// next two plies are historical. Only the rules decide what would answer a question.
import type { GradedMove } from '@chess-coach/shared/analysis';
import {
  INITIAL_FEN, illegalReason, kingStepAttacker, legalMoves, outcomeOfLine, piecesOf,
  playLine, playUci, positionKey, recordedGameStatus, turnOf, type PlayedMove, type Side,
} from '@chess-coach/shared/chess';
import { practiceOptions } from '@chess-coach/shared/coach/engine-tool';
import { readLine, type LinePly } from '@chess-coach/shared/coach/explain';
import { PRACTICE_QUESTIONS, type CoachReply, type PracticeQuestion } from '@chess-coach/shared/coach/types';
import { readPosition } from '@chess-coach/shared/setup';
import { obstruction } from '../lib/obstruction.ts';
import data from './data.json' with { type: 'json' };

export type SetName = keyof typeof data;

export interface Prompt {
  question: PracticeQuestion;
  claim: string;
  text: string;
  fen: string;
  side: Side;
  last: PlayedMove;
  witnesses: PlayedMove[];
  /** An explicit alternative to the game. A final recorded move also has no continuation. */
  alternative?: true;
  /** What actually followed, empty on a branch the game didn't take. */
  played: PlayedMove[];
  why: string;
  /** The specific illegal move, if any, explained by the position's text. */
  explains?: string;
}

export interface Card extends Prompt {
  id: string;
  set: SetName;
  /** Disambiguate identical move labels only in completed record entries. */
  cue?: string;
}

export interface Assessment {
  result: 'demonstrated' | 'none' | 'missed' | 'illegal' | 'different';
  correct: boolean;
  detail: string;
  move?: PlayedMove;
}

export function label(question: PracticeQuestion): string {
  return {
    other: 'Could another piece take?',
    exceptKing: 'Did the king have to take?',
    stay: 'Could the king stay put?',
    take: 'Could I take back at once?',
  }[question];
}

export function idsFor(question: PracticeQuestion, set: SetName): string[] {
  return data[set][question].map(row => row.id);
}

// The record, consent screen and board share these 24 fixed positions.
// Keep only the checked position and its two moves, never a Player's answer.
const checked = new Map<string, Card>();

export function card(id: string): Card {
  const ready = checked.get(id);
  if (ready) return ready;
  for (const set of Object.keys(data) as SetName[]) {
    for (const question of PRACTICE_QUESTIONS) {
      const row: { moves: string; played: string; why: string; explains?: string; cue?: string } | undefined =
        data[set][question].find(r => r.id === id);
      if (!row) continue;
      const path = row.moves.split(' ');
      const history = playLine(INITIAL_FEN, path);
      const last = history.at(-1);
      if (!last || history.length !== path.length) throw new Error('Invalid practice game');
      const played = playLine(last.fenAfter, row.played.split(' '));
      if (played.length !== 2) throw new Error('Invalid practice continuation');
      const piece = row.cue && piecesOf(last.fenAfter).find(p => p.square === row.cue);
      const cue = piece ? piece.role[0]!.toUpperCase() + piece.role.slice(1) + ' on ' + piece.square : undefined;
      const board = { id, set, ...prompt(question, last, played), why: row.why, explains: row.explains, cue };
      checked.set(id, board);
      return board;
    }
  }
  throw new Error('Unknown practice position');
}

type ReviewedMove = Pick<GradedMove, 'ply' | 'uci' | 'fenBefore' | 'fenAfter'> & {
  side?: Side;
  candidates: readonly { uci: string }[];
};

export interface Choice {
  prompts: Prompt[];
  suggested?: Prompt;
}

export interface Match {
  /** The Player's one-based ply. A recapture question starts one move later. */
  ply: number;
  choice: Choice;
  initial: Prompt;
}

type GameMove = PlayedMove & Pick<GradedMove, 'ply' | 'side'> & Partial<Pick<ReviewedMove, 'candidates'>>;

/** Match the question the Player kept to the current move, then the earliest
 * applicable move of theirs. Only the moves on the scoresheet belong here. */
export function matchInGame(moves: readonly GameMove[], side: Side, question: PracticeQuestion, cursor: number): Match | undefined {
  const start = moves[0]?.fenBefore;
  if (!start) return;
  let startKey: string;
  try {
    if (recordedGameStatus(start, 1) === 'ended') return;
    // Match outcomeOfLine even if the starting FEN has an unusable en passant square.
    startKey = positionKey(readPosition(start).startFen);
  } catch {
    return;
  }

  // Check the game once, including repetitions, before looking at any offers.
  // A final move can be replayed even when its position can't be practised.
  const line: PlayedMove[] = [];
  const seen = new Map([[startKey, 1]]);
  const skipped = new Set<number>();
  let fen = start;
  for (const m of moves) {
    if (!m || m.ply !== line.length + 1 || m.fenBefore !== fen || m.side !== turnOf(fen) || typeof m.uci !== 'string') return;
    const move = playUci(fen, m.uci);
    if (!move || move.fenAfter !== m.fenAfter || move.san !== m.san) return;
    line.push(move);
    fen = move.fenAfter;
    const key = positionKey(fen);
    const count = (seen.get(key) ?? 0) + 1;
    const status = recordedGameStatus(fen, count);
    if (status !== 'live') skipped.add(m.ply);
    if (status === 'ended') break;
    seen.set(key, count);
  }

  function at(ply: number): Match | undefined {
    const move = line[ply - 1];
    if (!move || skipped.has(ply) || turnOf(move.fenBefore) !== side) return;
    const reply = skipped.has(ply + 1) ? undefined : line[ply];
    // Skip quiet positions cheaply. The same rule checks as Review decide
    // whether a question applies, including when no legal move answers it.
    if (question === 'take' ? !reply?.san.includes('x') : !move.san.endsWith('+')) return;
    const prompts = promptsFor(line, ply, move, reply, moves[ply]?.candidates, question);
    const initial = prompts.find(p => p.question === question);
    if (initial) return { ply, choice: { prompts }, initial };
  }

  const current = at(cursor);
  if (current) return current;
  for (let ply = 1; ply <= line.length; ply++) {
    if (ply === cursor) continue;
    const first = at(ply);
    if (first) return first;
  }
}

/** The desktop supplies a key, never a board. Match it against the current
 * game again. If the saved Review and the Why answer differ on the reply,
 * keep the exact capture in the offer. Dismissing it restores the saved line. */
export function questionsFor(moves: readonly ReviewedMove[], ply: number, offer?: Pick<CoachReply, 'practiceQuestion' | 'practiceReplyUci'>): Choice {
  const prompts = fromReview(moves, ply);
  const key = offer?.practiceQuestion;
  if (key !== 'take') return { prompts, suggested: prompts.find(p => p.question === key) };
  if (typeof offer?.practiceReplyUci !== 'string') return { prompts };
  const withReply = fromReview(moves, ply, offer.practiceReplyUci);
  const suggested = withReply.find(p => p.question === key);
  return suggested ? { prompts: withReply, suggested } : { prompts };
}

/** One-based reviewed ply. A fresh Why answer can list a different first reply
 * from the saved Review, or give a reply even after its final recorded move. */
export function fromReview(moves: readonly ReviewedMove[], ply: number, listedReply?: string): Prompt[] {
  const m = moves[ply - 1];
  if (!m || m.ply !== ply || (m.side && m.side !== turnOf(m.fenBefore))) return [];
  if (ply > 1 && moves[ply - 2]?.fenAfter !== m.fenBefore) return [];
  if (outcomeOfLine(moves[0]!.fenBefore, moves.slice(0, ply))) return [];
  const move = playUci(m.fenBefore, m.uci);
  if (!move || move.fenAfter !== m.fenAfter) return [];
  const following = moves[ply];
  const nextMove = following?.ply === ply + 1 && following.fenBefore === move.fenAfter &&
    (!following.side || following.side === turnOf(move.fenAfter)) ? following : undefined;
  // A direct question tests the game. Only a specific Why answer may
  // substitute a different capture, even when the Review lists one first.
  const candidates = nextMove?.candidates;
  const first = listedReply ?? nextMove?.uci;
  const legal = first ? playUci(move.fenAfter, first) : undefined;
  const reply = listedReply !== undefined || legal?.fenAfter === nextMove?.fenAfter ? legal : undefined;
  return promptsFor(moves, ply, move, reply, candidates);
}

function promptsFor(
  moves: readonly Pick<PlayedMove, 'uci' | 'fenBefore' | 'fenAfter'>[], ply: number,
  move: PlayedMove, reply: PlayedMove | undefined, candidates?: ReviewedMove['candidates'], required?: PracticeQuestion,
): Prompt[] {
  const options = practiceOptions({ fen: move.fenBefore, move, replies: reply ? [reply] : [] });
  if (required && !options.some(o => o.question === required)) return [];
  return options.map(({ question }) => {
    const afterReply = question === 'take';
    const last = afterReply && reply ? reply : move;
    const next = afterReply ? ply + 1 : ply;
    const recorded = moves[next - 1]?.uci === last.uci && moves[next - 1]?.fenBefore === last.fenBefore &&
      moves[next - 1]?.fenAfter === last.fenAfter;
    const played = recorded ? playLine(last.fenAfter, moves.slice(next, next + 2).map(m => m.uci)) : [];
    const result = prompt(question, last, played, candidates);
    if (!recorded) result.alternative = true;
    return result;
  });
}

function targetOf(last: PlayedMove): string {
  const square = last.uci.slice(2, 4);
  const piece = piecesOf(last.fenAfter).find(p => p.square === square)!;
  return `the ${piece.role} on ${square}`;
}

function prompt(
  question: PracticeQuestion, last: PlayedMove, played: PlayedMove[], candidates: ReviewedMove['candidates'] = [],
): Prompt {
  const fen = last.fenAfter;
  const target = targetOf(last);
  const legal = legalMoves(fen).flatMap(uci => readLine(fen, [uci]));
  // En passant takes the pawn on a different square from the one the taker lands on.
  const takes = (m: LinePly) => m.capturedAt === last.uci.slice(2, 4);
  const kingTake = legal.find(m => m.role === 'king' && takes(m));
  const answers = legal.filter(m => {
    switch (question) {
      case 'other': return m.role !== 'king' && takes(m);
      case 'exceptKing': return m !== kingTake;
      case 'stay': return m.role !== 'king';
      case 'take': return takes(m);
    }
  });
  // A legal block can cost a queen. Show the first non-king reply already
  // listed in this Review, but let the board decide every valid answer.
  if (question === 'stay' && answers.length > 1) {
    for (const candidate of candidates) {
      const i = answers.findIndex(m => m.uci === candidate.uci);
      if (i < 0) continue;
      if (i > 0) answers.unshift(...answers.splice(i, 1));
      break;
    }
  }
  const witnesses = answers.map(({ uci, san, fenAfter }) => ({ uci, san, fenBefore: fen, fenAfter }));
  const example = answers[0];
  let claim: string, text: string, why: string;
  switch (question) {
    case 'other': {
      claim = 'Only the king could take.';
      text = `Can a piece besides the king take ${target}?`;
      const alternative = legal.find(m => m !== kingTake);
      why = example
        ? `The ${example.role} on ${example.from} can take ${target}${example.to !== example.capturedAt ? ' en passant' : ''}.`
        : `Only the king can take ${target}.${alternative ? ` ${alternative.san} also answers the check.` : ''}`;
      break;
    }
    case 'exceptKing':
      claim = `${kingTake!.san} was the only legal move.`;
      text = `Is there a legal reply besides ${kingTake!.san}?`;
      // A king retreat may be legal and still leave a free capture
      // unused. Contrast only the capture actually made in this game.
      if (example && !answers[1] && !takes(example) && played[0]?.uci === kingTake!.uci) {
        why = `${example.san} gets out of check. In the game, ${kingTake!.san} also took ${target}.`;
        break;
      }
      why = answers[1] ? `${example!.san} and ${answers[1].san} both answer the check.`
        : example ? `${example.san} also answers the check.` : `${kingTake!.san} is the only legal reply.`;
      break;
    case 'stay':
      claim = 'The king had to move.';
      text = 'Can you answer the check without moving the king?';
      why = example ? `The ${example.role} on ${example.from} can answer the check with ${example.san}.` : 'Every legal reply moves the king.';
      break;
    case 'take':
      // The name of the capture can give away a different question here.
      claim = 'I could take back at once.';
      text = `Can you take ${target} right away?`;
      if (example) {
        why = `The ${example.role} on ${example.from} can take ${target} immediately.`;
      } else {
        why = `No legal move takes ${target} this turn.`;
        const to = last.uci.slice(2, 4);
        for (const piece of piecesOf(fen)) {
          if (piece.color !== turnOf(fen)) continue;
          const blocker = obstruction(fen, piece.square + to);
          if (!blocker) continue;
          why += ` The ${blocker.role} on ${blocker.square} blocks the ${piece.role} on ${piece.square}.`;
          break;
        }
      }
      break;
  }
  return { question, claim, text, fen, side: turnOf(fen), last, witnesses, played, why };
}

function illegal({ fen, side }: Prompt, uci: string): string {
  const from = uci.slice(0, 2), to = uci.slice(2, 4);
  const pieces = piecesOf(fen);
  const piece = pieces.find(p => p.square === from && p.color === side);
  if (!piece || !/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(uci)) return 'That isn’t a legal move.';
  if (piece.role === 'pawn' && legalMoves(fen).some(m => m.startsWith(from + to) && m.length === 5)) {
    return `Choose a piece for the pawn to become on ${to}.`;
  }
  const own = pieces.find(p => p.square === to && p.color === side);
  if (own) return `A ${own.role} of the same colour already occupies ${to}.`;
  const guard = piece.role === 'king' && kingStepAttacker(fen, to);
  if (guard) return `The ${guard.role} on ${guard.square} guards ${to}.`;
  if (illegalReason(fen, from, to)) return `Moving the ${piece.role} from ${from} to ${to} would leave the king in check.`;
  return `The ${piece.role} on ${from} can’t move to ${to}.`;
}

/** An attempt is a UCI move or an explicit 'none'. An illegal attempt never advances the board. */
export function assess(p: Prompt, answer: string): Assessment {
  if (answer === 'none') {
    const example = p.witnesses[0];
    return example
      ? { result: 'missed', correct: false, detail: `${example.san} is one way.` }
      : { result: 'none', correct: true, detail: 'No legal move does that.' };
  }
  const move = playUci(p.fen, answer);
  if (!move) return { result: 'illegal', correct: false, detail: illegal(p, answer) };
  const { san } = move;
  if (p.witnesses.some(w => w.uci === move.uci)) {
    const detail = {
      other: `${san} shows another piece can take.`,
      exceptKing: `${san} gives another way out of check.`,
      stay: `${san} keeps the king in place.`,
      take: `${san} takes back at once.`,
    }[p.question];
    return { result: 'demonstrated', correct: true, detail, move };
  }
  let detail = `${san} is legal and leaves ${targetOf(p.last)} in place.`;
  if (p.question === 'other' && move.uci.slice(2, 4) === p.last.uci.slice(2, 4)) detail = `${san} is legal, but the king made that capture.`;
  if (p.question === 'exceptKing') detail = `${san} is legal. The question asks for a different reply.`;
  if (p.question === 'stay') detail = `${san} is legal, but the king moved.`;
  return { result: 'different', correct: false, detail, move };
}
