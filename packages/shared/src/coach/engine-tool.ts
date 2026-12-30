// The Engine as a tool the Coach may ask while it answers. The Coach names a position by
// a line of moves from its brief's position, and optionally one move there; the desktop's Engine
// answers with what a brief would say about them: Move Grades, lines and the explainability layer's
// facts, so the Coach still never works the chess out itself. This file turns the Engine's lines into that answer.
import type { Candidate } from '../analysis.ts';
import { legalMoves, moveLabel, outcomeOf, piecesOf, playSan, playUci, questionMove, SIDE_NAMES, sansIn, turnOf, type PlayedMove, type Side } from '../chess.ts';
import type { CoachJob } from '../protocol.ts';
import { GRADE_WORDS, negateScore } from '../grader.ts';
import { briefCandidates, explained, type BriefCandidate, type Facts } from './brief.ts';
import { readLine } from './explain.ts';
import { withoutTheirMoves } from './players-words.ts';
import type { CoachAsk } from './types.ts';

/**
 * The Coach jobs that may ask the Engine, on every model. In a Lesson turn it told the Player their own
 * next move more often and explained no better. When a game stops at a Blunder it was asked once in 45.
 */
export const ENGINE_TOOL_JOBS: readonly CoachJob[] = ['why', 'review-moment'];
/** How many questions one Coach answer may ask the Engine. A question past it is refused, and the Coach answers. */
export const MAX_ENGINE_QUESTIONS = 3;
/**
 * A Review's key moment asks fewer: every Review asks for each of
 * its moments, while a Why Question is the Player's own deeper study (#32).
 */
export const MAX_REVIEW_MOMENT_QUESTIONS = 2;

/** How many questions a Coach answer for `job` may ask the Engine. */
export function maxEngineQuestions(job: CoachJob): number {
  return job === 'review-moment' ? MAX_REVIEW_MOMENT_QUESTIONS : MAX_ENGINE_QUESTIONS;
}
/**
 * How many more calls the tool takes besides those, for questions it refuses (an illegal move, an
 * Engine that can't answer), which don't count as questions. Every call is a turn of the Coach's.
 */
export const MAX_REFUSED_QUESTIONS = 2;
/** The longest line a question may play from the brief's position, in plies. */
export const MAX_QUESTION_PLIES = 10;
const THE_POSITION = 'the brief’s position';
const ANSWER_CANDIDATES = 3;
const ANSWER_REPLIES = 2;

/** What the Coach asks: the position after `line` (SAN moves from the brief's `fen`), and optionally one `move` there. */
export interface EngineQuestion {
  line?: string[];
  move?: string;
  /** Search further than a brief does, for a position the usual depth leaves unexplained. */
  deeper?: boolean;
}

/** A question checked against the board: the position it names and the move, both legal. */
export interface PlacedQuestion {
  /** The line as the board plays it, in SAN. */
  line: string[];
  fen: string;
  move?: { uci: string; san: string };
  /** The line's moves as the board plays them. */
  played: PlayedMove[];
  /** The line's last move, and the position it is played in. */
  last?: { fen: string; uci: string; san: string };
}

/** Rules of the position, independent of how many moves the Engine ranked. */
interface BoardFacts {
  /** All legal moves, king moves, and (with a last move) captures of the piece that just moved. */
  legal?: { total: number; king: number; takeLast?: number; kingTakeLast?: number };
  /** The game is over in the position: then there are no candidates. */
  over?: string;
}

/** A move Maia-3 expects from players at the level of the side to move, which the Engine then graded. */
export type LikelyMove = BriefCandidate & {
  playedBy: HowMany;
};

/** How many people would choose a move, in words the Coach can repeat. */
type HowMany = 'most people here' | 'many people here';

/** The words for a share of people, from 0 to 1. A move that fewer than three in ten choose has none: nobody should expect it. */
export function howMany(share: number): HowMany | undefined {
  if (share > 0.5) return 'most people here';
  return share >= 0.3 ? 'many people here' : undefined;
}

/** The Engine's answer, worded like a brief so the Coach reads it the same way. */
export interface EngineAnswer extends BoardFacts {
  /** The position asked about, as moves from the brief's position. */
  after: string;
  fen: string;
  sideToMove: Side;
  /**
   * What the last move of the line does, as the brief says what the Player's move does: read off
   * the board, and along the Engine's best line after it for "result". A candidate's facts are
   * about that candidate only.
   */
  lastMove?: { san: string } & Facts;
  /** What each side has taken over the line, so the Coach never adds it up. */
  taken?: string;
  /** The Engine's best moves there, each graded against its best, with its line and facts. */
  candidates: BriefCandidate[];
  /** What people at this level often play there, most likely first, graded like the candidates. */
  likely?: LikelyMove[];
  /** The move asked about: its Move Grade against the Engine's best move there, its line, its facts and the Engine's replies to it. */
  move?: BriefCandidate & BoardFacts & { replies: BriefCandidate[] };
  /** How many more questions this answer may ask. */
  questionsLeft: number;
}

/** A move the Engine's answer contains, and the position it is played in. The guard checks Coach moves against these. */
export interface EngineMove {
  fen: string;
  uci: string;
}

export class QuestionError extends Error {}

/**
 * Checks a question against the board: every move of the line must be legal where it is played,
 * and so must the move. Throws a QuestionError the Coach can read and act on otherwise.
 */
export function placeQuestion(fen: string, question: EngineQuestion): PlacedQuestion {
  const line = question.line ?? [];
  if (!Array.isArray(line) || !line.every((m) => typeof m === 'string')) throw new QuestionError('line must be a list of SAN moves.');
  if (line.length > MAX_QUESTION_PLIES) throw new QuestionError(`A line can be at most ${MAX_QUESTION_PLIES} moves long.`);
  let current = fen;
  const played: string[] = [];
  const moves: PlayedMove[] = [];
  let last: PlacedQuestion['last'];
  for (const san of line) {
    const move = questionMove(current, san);
    if (!move) {
      const where = played.length ? `after ${played.join(' ')}` : 'in the brief’s position';
      throw new QuestionError(`${san} is not a legal move ${where}. Write the line in SAN, from the brief's fen.`);
    }
    last = { fen: current, uci: move.uci, san: move.san };
    played.push(move.san);
    moves.push(move);
    current = move.fenAfter;
  }
  const placed: PlacedQuestion = { line: played, fen: current, played: moves, ...(last ? { last } : {}) };
  if (question.move === undefined || question.move === '') return placed;
  if (typeof question.move !== 'string') throw new QuestionError('move must be one SAN move.');
  const move = questionMove(current, question.move);
  if (!move) {
    const where = played.length ? `after ${played.join(' ')}` : 'in the brief’s position';
    throw new QuestionError(`${question.move} is not a legal move ${where}.`);
  }
  return { ...placed, move: { uci: move.uci, san: move.san } };
}

/** Count the moves without adding any of them to the Engine's output for the move guard. */
function boardFacts(fen: string, lastUci?: string): BoardFacts {
  const over = outcomeOf(fen);
  if (over) return { over: over.reason === 'checkmate' && over.winner ? `${SIDE_NAMES[over.winner]} has given mate` : `the game is drawn (${over.reason})` };
  const moves = legalMoves(fen).flatMap((uci) => readLine(fen, [uci]));
  const legal = { total: moves.length, king: moves.filter((m) => m.role === 'king').length };
  if (!lastUci) return { legal };
  // Count where a piece was taken, including en passant, even if the taker lands elsewhere.
  const captures = moves.filter((m) => m.capturedAt === lastUci.slice(2, 4));
  return { legal: { ...legal, takeLast: captures.length, kingTakeLast: captures.filter((m) => m.role === 'king').length } };
}

const VALUE_ORDER = ['queen', 'rook', 'bishop', 'knight', 'pawn'];

/** What each side takes over a line. A pawn that promotes isn't taken. */
function takenOver(line: readonly PlayedMove[]): string {
  const taken: Record<Side, string[]> = { white: [], black: [] };
  for (const move of line) {
    const side = turnOf(move.fenBefore);
    const before = piecesOf(move.fenBefore).filter((p) => p.color !== side);
    const after = piecesOf(move.fenAfter).filter((p) => p.color !== side);
    if (after.length < before.length) {
      const gone = before.find((p) => !after.some((q) => q.square === p.square));
      if (gone) taken[side].push(gone.role);
    }
  }
  const says = (side: Side) => {
    const roles = taken[side].sort((a, b) => VALUE_ORDER.indexOf(a) - VALUE_ORDER.indexOf(b));
    return `${SIDE_NAMES[side]} has taken ${roles.length ? roles.map((r) => `a ${r}`).join(', ') : 'nothing'}`;
  };
  return `${says('white')}; ${says('black')}`;
}

/**
 * The answer to a placed question from the Engine's lines in its position (`candidates`, best
 * first) and, for a move, `asked`: the move as the desktop grades a move a Why Question names (a
 * candidate as it is, or scored by the search after it with the Engine's line there), and the
 * Engine's `replies` to it. Graded and explained exactly as the brief grades and explains its
 * candidates, an asked move and the replies.
 */
export function engineAnswer(
  placed: PlacedQuestion,
  candidates: readonly Candidate[],
  asked: { move: Candidate; replies: readonly Candidate[] } | undefined,
  questionsLeft: number,
  people: readonly { move: Candidate; playedBy: HowMany }[] = [],
): EngineAnswer {
  const { fen } = placed;
  const answer: EngineAnswer = {
    after: placed.line.length ? placed.line.join(' ') : THE_POSITION,
    fen,
    sideToMove: turnOf(fen),
    ...boardFacts(fen, placed.last?.uci),
    candidates: [],
    questionsLeft,
  };
  if (placed.last) {
    // Scored for the side that played it by the Engine's best line after it, as the brief scores the Player's move.
    const best = candidates[0];
    answer.lastMove = { san: placed.last.san, ...explained(placed.last.fen, placed.last.uci, best?.pv ?? [], best && negateScore(best.score)) };
  }
  if (placed.played.length) answer.taken = takenOver(placed.played);
  if (answer.over) return answer;
  const facts = (from: string) => (c: Candidate) => explained(from, c.uci, c.pv.slice(1), c.score);
  answer.candidates = briefCandidates(fen, candidates, ANSWER_CANDIDATES, facts(fen));
  if (people.length) {
    const graded = briefCandidates(fen, people.map((p) => p.move), people.length, facts(fen), candidates[0]);
    answer.likely = graded.flatMap((g) => people.filter((p) => p.move.uci === g.uci).map(({ playedBy }) => ({ ...g, playedBy })));
  }
  const [graded] = asked ? briefCandidates(fen, [asked.move], 1, facts(fen), candidates[0]) : [];
  const after = graded && playUci(fen, graded.uci);
  if (graded && after && asked) {
    const replies = briefCandidates(after.fenAfter, asked.replies, ANSWER_REPLIES, (r) => explained(after.fenAfter, r.uci, r.pv.slice(1)));
    answer.move = { ...graded, ...boardFacts(after.fenAfter, graded.uci), replies };
  }
  return answer;
}

/**
 * Every move an answer gives the Coach, with the position it is played in: the candidates, the
 * move asked about, the Engine's line after it and its replies. As in a brief, a candidate's
 * line is there to read, not to show.
 */
export function answerMoves(answer: EngineAnswer): EngineMove[] {
  const out: EngineMove[] = answer.candidates.map((c) => ({ fen: answer.fen, uci: c.uci }));
  // A likely move and the Engine's line after it, which shows how it is punished.
  for (const l of answer.likely ?? []) {
    let current = playUci(answer.fen, l.uci);
    if (current) out.push({ fen: answer.fen, uci: l.uci });
    for (const san of l.line.split(' ').filter(Boolean)) {
      const next = current && playSan(current.fenAfter, san);
      if (!current || !next) break;
      out.push({ fen: current.fenAfter, uci: next.uci });
      current = next;
    }
  }
  const after = answer.move && playUci(answer.fen, answer.move.uci);
  if (!answer.move || !after) return out;
  out.push({ fen: answer.fen, uci: after.uci });
  for (const r of answer.move.replies) out.push({ fen: after.fenAfter, uci: r.uci });
  let current = after.fenAfter;
  for (const san of answer.move.line.split(' ').filter(Boolean)) {
    const played = playSan(current, san);
    if (!played) break;
    out.push({ fen: current, uci: played.uci });
    current = played.fenAfter;
  }
  return out;
}

/** Words that set two moves side by side, so the second isn't an answer to the first. */
const INSTEAD = /\b(?:or|instead|rather|than|versus|vs|better|and not)\b/i;

/** The moves `question` names, played one after another from `fen` for as long as they are legal. */
function lineNamed(fen: string, question: string): string[] {
  const line: string[] = [];
  let current = fen;
  let rest = question;
  for (const san of sansIn(question, { pushes: true })) {
    const at = rest.replaceAll('0', 'O').toLowerCase().indexOf(san.toLowerCase());
    if (line.length && INSTEAD.test(rest.slice(0, at))) break;
    const move = questionMove(current, san);
    if (!move) break;
    line.push(move.san);
    current = move.fenAfter;
    rest = rest.slice(at + san.length);
  }
  return line.slice(0, MAX_QUESTION_PLIES);
}

/**
 * The first thing to ask the Engine for a Player's question, by plain code: the line of moves the
 * question names, from the brief's position or from after the move it is about. The Coach reads
 * the answer before it decides whether to ask more. Undefined when the question names
 * no move, only the move the brief already explains, or one either side could mean.
 */
export function firstLook(fen: string, question: string, moveUci?: string, playerSide?: Side): EngineQuestion | undefined {
  const played = moveUci ? playUci(fen, moveUci) : undefined;
  const from = lineNamed(fen, played && turnOf(fen) === playerSide ? withoutTheirMoves(fen, question, played.uci) : question);
  const after = played ? lineNamed(played.fenAfter, question) : [];
  // "Why not Nd4?" about the opponent's move can mean that move's place or the answer to it.
  if (after.length && after.length === from.length && turnOf(fen) !== playerSide) return undefined;
  const line = played && after.length > from.length ? [played.san, ...after] : from;
  if (!line.length || (line.length === 1 && line[0] === played?.san)) return undefined;
  return line.length === 1 ? { line } : { line: line.slice(0, -1), move: line.at(-1)! };
}

const PIECE = '(pawn|knight|horse|bishop|rook|queen|king)s?\\b';
/** Asks for another move, not why the one they played was wrong. */
const ANOTHER_MOVE = /\b(?:what if|what about|why not|how about|instead|can i|could|should|can ?not|can['’]?t|couldn['’]?t|shouldn['’]?t)\b/i;
const TAKE = '\\b(?:tak(?:e|es|en|ing)|grabs?|captures?|wins?|trad(?:e|es|ing)|swaps?|exchanges?)\\b';
const TAKES = new RegExp(`${TAKE}\\s+(?:(?:the|his|her|their|that|this|white['’]s|black['’]s)\\s+)?${PIECE}`, 'i');
/** "Can't he just take my bishop?": the opponent's move, so none of the Player's is meant. */
const THEY_TAKE = new RegExp(`\\b(?:he|she|they|opponent)\\b(?:(?!\\bi\\b)[^.,;?!])*${TAKE}`, 'i');
const MOVES = new RegExp(`\\b${PIECE}`, 'i');
/** What is to take it, where they say so: "with the bishop", "my bishop". */
const TAKER = new RegExp(`\\b(?:my|with(?:\\s+(?:my|the|a))?)\\s+${PIECE}`, 'i');
const roleIn = (name: string | undefined) => name?.toLowerCase().replace('horse', 'knight');

/**
 * The move that "couldn't I just move the bishop back?" is about, for somebody who doesn't write squares: the best of
 * the Engine's own moves with that piece, or that takes it. Undefined when none of them is.
 */
export function moveInWords({ fen, question = '', move, playerSide, candidates }: Pick<CoachAsk, 'fen' | 'question' | 'move' | 'playerSide' | 'candidates'>): string | undefined {
  if (turnOf(fen) !== playerSide || !ANOTHER_MOVE.test(question) || THEY_TAKE.test(question)) return undefined;
  const others = candidates.filter((c) => c.uci !== move?.uci);
  // "My castle" is a rook.
  if (/\bcastl/i.test(question.replace(/\b(?:my|the|his|her|their|that|other)\s+castles?\b/gi, ''))) return others.find((c) => c.san.startsWith('O-O'))?.san;
  const asked = question.replace(/\b(?:instead of|rather than)\b[^.,;?!]*/i, '');
  const taken = roleIn(TAKES.exec(asked)?.[1]);
  const takes = new RegExp(TAKE, 'i').test(asked);
  const mover = roleIn((taken ? TAKER.exec(asked.replace(TAKES, '')) : MOVES.exec(asked))?.[1]);
  // "Push the pawn" can be any of eight.
  if (!taken && mover === 'pawn' && !takes) return undefined;
  return (taken ?? mover) && others.find((c) => {
    const played = readLine(fen, [c.uci])[0];
    if (taken) return played?.captured === taken && (!mover || played.role === mover);
    // "Move the bishop away" isn't a capture.
    return played?.role === mover && !!played?.captured === takes;
  })?.san;
}

/**
 * What the app asks the Engine before the Coach answers a Why Question, so that the Coach seldom has
 * to ask, and the Player waits for one turn of it and not two: the line the question
 * names, or else what the best reply to the move leads to, and the move it means in words or the better one. A
 * follow-up is most often about what was said, so there only a named line.
 */
export function firstLooks({ fen, question, move, playerSide, candidates, replies }: CoachAsk, followUp = false): EngineQuestion[] {
  const named = question ? firstLook(fen, question, move?.uci, playerSide) : undefined;
  if (named || followUp) return named ? [named] : [];
  const [best] = candidates;
  const reply = replies?.[0];
  const meant = moveInWords({ fen, question, move, playerSide, candidates });
  return [
    ...(move && reply ? [{ line: [move.san], move: reply.san }] : []),
    // Without it an answer about the bishop had the queen's better move checked, and nothing else when the Coach was away.
    ...(meant ? [{ move: meant }] : best && best.uci !== move?.uci ? [{ line: [best.san] }] : []),
  ];
}

/** A line the Engine looked at for an answer, for the Player to read and to play through on the board. */
export interface CheckedLine {
  /** The line in SAN with its move numbers, such as "14. Ne2 Re8 15. Qxd6". */
  text: string;
  /** Its moves in UCI, from the position the question was asked in. */
  moves: string[];
}

/** The line of moves a question named, then the Engine's best move after it, so it shows what the line leads to. */
export function checkedLine(fen: string, question: EngineQuestion, answer: EngineAnswer): CheckedLine | undefined {
  const best = answer.move ? answer.move.replies[0] : answer.candidates[0];
  const sans = [...(question.line ?? []), ...(answer.move ? [answer.move.san] : []), ...(best ? [best.san] : [])];
  const text: string[] = [];
  const moves: string[] = [];
  let current = fen;
  for (const san of sans) {
    const move = playSan(current, san);
    if (!move) return undefined;
    text.push(!moves.length || turnOf(current) === 'white' ? moveLabel(current, move.san) : move.san);
    moves.push(move.uci);
    current = move.fenAfter;
  }
  return moves.length ? { text: text.join(' '), moves } : undefined;
}

/**
 * The checked lines as far as the answer above them goes: the first two moves of each, and on to the last one that the answer names.
 * The Engine's own next move read as a different answer from the Coach's.
 */
export function asFarAs(answer: string, lines: readonly CheckedLine[]): CheckedLine[] {
  const cut = lines.map((line) => cutTo(answer, line));
  return cut.filter((l, i) => cut.findIndex((o) => o.text === l.text) === i);
}

function cutTo(answer: string, { text, moves }: CheckedLine): CheckedLine {
  const parts = text.split(' ');
  // Where each move stands among the parts, which hold the move numbers too.
  const at = parts.flatMap((part, i) => (/^\d/.test(part) ? [] : [i]));
  const named = (part: string) => new RegExp(`(?<![\\w-])${part.replace(/[+#]$/, '')}(?![\\w=-])`).test(answer);
  const last = Math.max(1, at.findLastIndex((i) => named(parts[i]!)));
  return last >= moves.length ? { text, moves } : { text: parts.slice(0, at[last]! + 1).join(' '), moves: moves.slice(0, last + 1) };
}

/**
 * What an answer says, written by plain code: what the Player gets when the Coach runs out of time
 * after the Engine has already looked at their line.
 */
export function plainAnswer(answer: EngineAnswer): string {
  const start = answer.after === THE_POSITION ? 'Here' : `After ${answer.after}`;
  const says = (c: BriefCandidate) => (c.does ? `${c.san}. It ${c.does}` : c.san);
  if (answer.over) return `${start}, ${answer.over}.`;
  if (answer.move) {
    const reply = answer.move.replies[0];
    return `${start}, ${answer.move.san} is ${GRADE_WORDS[answer.move.grade]}.${reply ? ` The best reply is ${says(reply)}.` : ''}`;
  }
  const best = answer.candidates[0];
  return best ? `${start}, the best move is ${says(best)}.` : '';
}
