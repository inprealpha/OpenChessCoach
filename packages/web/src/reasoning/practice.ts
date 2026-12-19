// Only practice positions have IDs. Nothing on this side of the boundary needs
// a game, a Coach reply, a Player Profile or the Player's own words.
import { legalMoves, piecesOf } from '@chess-coach/shared/chess';
import { PRACTICE_QUESTIONS, type PracticeQuestion } from '@chess-coach/shared/coach/types';
import { assess, card, idsFor, type Card } from './positions.ts';

export interface Visit {
  id: string;
  day: number;
  /** A move in UCI, "none" or "help". Absent if interrupted. */
  answer?: string;
  /** A completion after reopening the position, never an unseen first try. */
  resumed?: string;
}

export interface Practice {
  question: PracticeQuestion;
  since: number;
  visits: Visit[];
}

// Calendar days, not precise timestamps. A change to daylight saving time
// should never push a return scheduled for tomorrow into the following day.
export function today(date = new Date()): number {
  return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86_400_000;
}

/** Refresh an open screen at local midnight. Check the clock once a minute
 * too, in case the time or time zone changes without a focus event. */
export function onDayChange(refresh: () => void) {
  let day = today();
  let timer: ReturnType<typeof setTimeout>;
  function check() {
    const now = new Date();
    const current = today(now);
    const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    timer = setTimeout(check, Math.min(60_000, midnight.getTime() - now.getTime()));
    if (current !== day) {
      day = current;
      refresh();
    }
  }
  check();
  return () => clearTimeout(timer);
}

export function dateOf(day: number): string {
  return new Date(day * 86_400_000).toLocaleDateString('en-GB', {
    day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC',
  });
}

function unvisited(record: Practice, ids: string[]) {
  return ids.filter(id => !record.visits.some(entry => entry.id === id));
}

/** The next date can be more than a day away if the clock went back.
 * Only opening both reserved positions exhausts the pair. */
export function nextReturn(record: Practice) {
  const held = idsFor(record.question, 'reserve');
  const ids = unvisited(record, held);
  if (!ids.length) return;
  const opened = record.visits.filter(v => held.includes(v.id));
  return { ids, day: Math.max(record.since, ...opened.map(v => v.day)) + 1 };
}

/** No answer, prediction or offer from the Coach affects the probability
 * that there is a move on the next board. */
export function due(record: Practice, day: number): string[] {
  const next = nextReturn(record);
  return next && day >= next.day ? next.ids : [];
}

/** A return can be interrupted without turning it into a fresh test again. */
export function unfinished(record: Practice) {
  const reserve = idsFor(record.question, 'reserve');
  return record.visits.findLast(v => !v.answer && !v.resumed && reserve.includes(v.id));
}

export function nextBoard(record: Practice, later = false, random = Math.random): Card | undefined {
  const first = unvisited(record, idsFor(record.question, 'practice'));
  const pool = later ? due(record, today()) : first.length ? first : unvisited(record, idsFor(record.question, 'bank'));
  if (pool.length) return card(pool[Math.floor(random() * pool.length)]!);
  return undefined;
}

export function openBoard(record: Practice, board: Card, day: number): Practice {
  if (board.question !== record.question || record.visits.some(v => v.id === board.id)) return record;
  return { ...record, visits: [...record.visits, { id: board.id, day }] };
}

function validAnswer(c: Card, answer: unknown): answer is string {
  if (answer === 'none' || answer === 'help') return true;
  if (typeof answer !== 'string' || !/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(answer)) return false;
  if (answer.slice(0, 2) === answer.slice(2, 4)) return false;
  const from = piecesOf(c.fen).find(p => p.square === answer.slice(0, 2));
  // The board asks for a promotion piece only for legal promotions. A
  // rejected pawn destination, like any other attempt, has four characters.
  return from?.color === c.side && (answer.length === 4 || legalMoves(c.fen).includes(answer));
}

/** The first committed answer is final, even if a variation later finds the move. */
export function answerBoard(record: Practice, board: Card, answer: string, resume = false): Practice {
  const visit = resume ? record.visits.find(v => v.id === board.id) : record.visits.at(-1);
  if (!visit || visit.id !== board.id || visit.answer || visit.resumed || !validAnswer(board, answer)) return record;
  const completed = resume ? { ...visit, resumed: answer } : { ...visit, answer };
  return { ...record, visits: record.visits.map(v => v === visit ? completed : v) };
}

/** Reconstruct the outcome on the board. A correct rejection never becomes a demonstration. */
export function describeVisit(visit: Visit): string {
  if (visit.resumed) return 'Resumed · ' + outcome(visit.id, visit.resumed);
  return visit.answer ? outcome(visit.id, visit.answer) : 'Opened without an answer';
}

function outcome(id: string, answer: string) {
  if (answer === 'help') return 'Asked for help';
  const attempt = assess(card(id), answer);
  switch (attempt.result) {
    case 'demonstrated': return 'Found ' + attempt.move!.san;
    case 'none': return 'Correctly ruled it out';
    case 'missed': return 'Said none, but a move worked';
    case 'illegal': return 'Tried ' + answer.slice(0, 2) + ' to ' + answer.slice(2) + ' · illegal';
    case 'different': return 'Tried ' + attempt.move!.san + ' · different idea';
  }
}

function fields(value: unknown, names: string[]): boolean {
  return !!value && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype &&
    Object.keys(value).every(field => names.includes(field));
}

const validDay = (day: number) => Number.isInteger(day) && day >= 0 && day < 100_000_000;

/** Reject an unreadable or enlarged record before it can be displayed or saved again. */
export function readRecord(data: unknown): Practice | undefined {
  if (!fields(data, ['question', 'since', 'visits'])) return;
  const p = data as Practice;
  if (!PRACTICE_QUESTIONS.includes(p.question) || !validDay(p.since) || !Array.isArray(p.visits)) return;
  const ids = new Set([...idsFor(p.question, 'practice'), ...idsFor(p.question, 'bank'), ...idsFor(p.question, 'reserve')]);
  if (p.visits.length > ids.size || Object.keys(p.visits).length !== p.visits.length) return;
  for (const visit of p.visits) {
    if (!fields(visit, ['id', 'day', 'answer', 'resumed']) || !ids.delete(visit.id) || !validDay(visit.day)) return;
    if (visit.answer !== undefined && !validAnswer(card(visit.id), visit.answer)) return;
    if (visit.resumed !== undefined && (visit.answer !== undefined || !validAnswer(card(visit.id), visit.resumed))) return;
  }
  return p;
}
