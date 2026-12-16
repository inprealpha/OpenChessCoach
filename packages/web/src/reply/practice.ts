// This is a record of choices, not a skill score. There is only one first
// attempt per position. A retry cannot turn it into independent evidence.
import { exercise, firstPosition, openings, witness, type Exercise } from './positions.ts';

export type Prediction = 'yes' | 'no' | 'unsure';
export type Hint = 'point' | 'turn';
export type Preference = 'auto' | Hint;
export type Result = 'found' | 'missed' | 'shown';
export interface Answer {
  at: number;
  predicted: Prediction;
  after: boolean;         // asked to see the position after the capture
  attempt?: string;       // a proposed move, square or "mate", never a free-text note
  hintedAt?: number;
  hint?: Hint;            // only once the second board was actually offered
  practice?: Result;      // same-board practice, always assisted
}

export interface Entry {
  id: string;
  opened?: number;        // absent after dismissal
  followUp?: true;        // this board was selected for a delayed check
  answer?: Answer;        // an exposure stays spent if abandoned or removed
}
export interface Practice {
  preference: Preference;
  entries: Entry[];
}
export function startRecord(): Practice {
  return { preference: 'auto', entries: [] };
}

const day = 86_400_000;
const delay = 2 * day;
const recent = 21 * day;

export function probeTarget(q: Exercise, prediction: Prediction): string {
  if (prediction === 'yes') return q.attack;
  return witness(q.first);
}

export function firstResult(id: string, answer: Answer) {
  const q = exercise(id);
  const mate = q.first.result === 'mate';
  const forecast = answer.after || answer.predicted === 'unsure' ? 'assisted'
    : mate === (answer.predicted === 'yes') ? 'right' : 'wrong';
  return {
    mate, forecast,
    demonstrated: forecast === 'right' && answer.attempt === probeTarget(q, answer.predicted),
  };
}

const topic = (id: string) => openings.get(id)?.task;

export function expose(record: Practice, id: string, at: number, followUp = false): Practice {
  if (!openings.has(id) || record.entries.some(e => e.id === id)) return record;
  const entry: Entry = { id, opened: at };
  if (followUp) entry.followUp = true;
  return { ...record, entries: [...record.entries, entry] };
}

/** Save a further step of the current attempt, never a new prediction on a retry. */
export function recordStep(record: Practice, id: string, answer: Answer): Practice {
  const last = record.entries.at(-1);
  if (last?.id !== id || last.opened === undefined) return record;
  const saved = last.answer;
  if (saved && (saved.at !== answer.at || saved.predicted !== answer.predicted || saved.after !== answer.after
    || (saved.attempt && saved.attempt !== answer.attempt) || saved.practice
    || (saved.hint && (answer.hint !== saved.hint || answer.hintedAt !== saved.hintedAt)))) return record;
  return { ...record, entries: [...record.entries.slice(0, -1), { ...last, answer: { ...answer } }] };
}

export function dismiss(record: Practice, id: string): Practice {
  return { ...record, entries: record.entries.map(e => e.id === id ? { id } : e) };
}

export function counts(record: Practice) {
  const totals = { saw: 0, mates: 0, safe: 0, noMate: 0, helped: 0, demonstrated: 0, answers: 0 };
  for (const { id, answer } of record.entries) {
    if (!answer) continue;
    totals.answers++;
    const r = firstResult(id, answer);
    if (r.forecast === 'assisted') {
      totals.helped++;
      continue;
    }
    if (r.mate) {
      totals.mates++;
      if (r.forecast === 'right') totals.saw++;
    } else {
      totals.noMate++;
      if (r.forecast === 'right') totals.safe++;
    }
    if (r.demonstrated) totals.demonstrated++;
  }
  return totals;
}

function recentHint(entry: Entry, now: number) {
  const a = entry.answer;
  if (!a?.hint || a.hintedAt === undefined || entry.opened === undefined ||
      a.at < entry.opened || a.hintedAt < a.at) return;
  const elapsed = now - a.hintedAt;
  if (elapsed >= 0 && elapsed <= recent) return { hint: a.hint, elapsed, hintedAt: a.hintedAt };
}

/** Don't infer spacing or carry a suggestion across a clock reversal. */
function inOrder(entries: Entry[], start: number, now: number, end = entries.length) {
  let previous = 0;
  for (let j = start; j < end; j++) {
    const { opened, answer } = entries[j]!;
    for (const at of [opened, answer?.at, answer?.hintedAt]) {
      if (at === undefined) continue;
      if (at < previous || at > now) return false;
      previous = at;
    }
  }
  return true;
}

/** Only the most recent exposure to a task can be revisited. A skipped,
 * removed or already repeated board retires the idea just as a success does. */
function pending(entries: Entry[], i: number, now: number, end = entries.length) {
  const entry = entries[i];
  if (!entry?.answer || entry.followUp || topic(entry.id) === topic(entries[i - 1]?.id ?? '')) return;
  const help = recentHint(entry, now);
  if (!help || !inOrder(entries, i, now, end)) return;
  if (!firstResult(entry.id, entry.answer).demonstrated) return help;
}

function testedHint(entries: Entry[], i: number, now: number) {
  const entry = entries[i];
  if (entry?.opened === undefined || entry.opened > now || now - entry.opened > recent) return;
  const prior = entries.findLastIndex((e, j) => j < i && topic(e.id) === topic(entry.id));
  // Earlier versions only offered adjacent checks. Never relabel an old
  // alternation as a test, even if its dates happen to fit.
  if (!entry.followUp && prior !== i - 1) return;
  const help = pending(entries, prior, entry.opened, i);
  if (help && help.elapsed >= delay) return help.hint;
}

/** The original answer can be removed while this question is open. */
export function isFollowUp(record: Practice, now: number) {
  return !!testedHint(record.entries, record.entries.length - 1, now);
}

/** An offer can stand without an unaided answer. The record and the next
 * suggestion must agree about which checks have one. */
function checkResult(entries: Entry[], i: number, now: number) {
  const hint = testedHint(entries, i, now);
  if (!hint) return;
  const { id, opened, answer } = entries[i]!;
  const demonstrated = answer?.attempt && !answer.after && answer.predicted !== 'unsure' &&
    opened !== undefined && answer.at >= opened && answer.at <= now
    ? firstResult(id, answer).demonstrated : undefined;
  return { hint, demonstrated };
}

/** These are observed answers, not an experiment comparing teaching effects.
 * Count opportunities too. A non-return, an exposed board, an uncertain answer
 * and a wrong answer convey different things. Use exposure time for spacing. */
export function returns(record: Practice, now: number) {
  const summary = {
    point: { offered: 0, tried: 0, shown: 0 },
    turn: { offered: 0, tried: 0, shown: 0 },
  };
  const entries = record.entries;
  entries.forEach((_, i) => {
    const check = checkResult(entries, i, now);
    if (!check) return;
    const row = summary[check.hint];
    row.offered++;
    if (check.demonstrated === undefined) return;
    row.tried++;
    if (check.demonstrated) row.shown++;
  });
  return summary;
}

/** A result may be connected to an earlier visit only after the
 * demonstration is over. Never suggest the answer during a prediction. */
export function priorHint(record: Practice, now: number): Hint | undefined {
  const n = record.entries.length;
  const last = record.entries[n - 1];
  if (!last?.answer || last.opened === undefined || last.answer.at < last.opened || last.answer.at > now) return;
  return testedHint(record.entries, n - 1, now);
}

const alternate = (hint: Hint): Hint => hint === 'point' ? 'turn' : 'point';

/** Start with a marked square. Revisit only the latest unaided check of
 * this idea. Removing either answer undoes its influence immediately. */
function afterMiss(entries: Entry[], now: number): Hint {
  const task = topic(entries.at(-1)!.id);
  for (let i = entries.length - 2; i >= 0; i--) {
    if (topic(entries[i]!.id) !== task) continue;
    const check = checkResult(entries, i, now);
    if (check?.demonstrated === undefined) continue;
    if (!inOrder(entries, i, now)) break;
    return check.demonstrated ? check.hint : alternate(check.hint);
  }
  return 'point';
}

/** Suggestions never set a preference or rank the two ways of helping. */
export function suggestHint(record: Practice, now: number): Hint {
  if (record.preference !== 'auto') return record.preference;
  const current = record.entries.at(-1);
  if (current?.answer && !current.answer.hint) {
    const result = firstResult(current.id, current.answer);
    if (result.demonstrated) return 'turn';
    const tried = priorHint(record, now);
    if (tried) return alternate(tried);
    if (current.answer.attempt) return result.forecast === 'assisted' ? 'point' : afterMiss(record.entries, now);
  }
  const prev = record.entries.findLast(e => recentHint(e, now));
  return prev?.answer?.hint === 'point' ? 'turn' : 'point';
}

/** Check the older of the two tasks first. Each pool includes both
 * mate and nonmate examples. The first answer never selects the next verdict. */
export function offer(record: Practice, now: number, random = Math.random) {
  const spent = new Set(record.entries.map(e => e.id));
  const remaining = [...openings.values()].filter(o => !spent.has(o.id));
  if (!remaining.length) return undefined;
  if (!spent.size) return { id: firstPosition, followUp: false };
  const entries = record.entries;
  const last = entries.length - 1;
  const task = topic(entries[last]!.id);
  const same = remaining.filter(o => o.task === task);
  const other = remaining.filter(o => o.task !== task);
  const choose = (pool: typeof remaining, followUp: boolean) =>
    ({ id: pool[Math.floor(random() * pool.length)]!.id, followUp });
  const prior = entries.findLastIndex(e => topic(e.id) !== task);
  const earlier = pending(entries, prior, now);
  if (other.length && earlier && earlier.elapsed >= delay) return choose(other, true);
  const latest = pending(entries, last, now);
  if (same.length && latest && latest.elapsed >= delay) return choose(same, true);

  // Give the other idea time to reach 48 hours, even on visits of several
  // boards. Keep alternating during a burst. Don't run one pool more than
  // three boards ahead of the other just to make room for a check.
  if (same.length && earlier && earlier.elapsed >= day / 2 && same.length + 3 > other.length &&
      !entries[last]!.followUp && (entries[last]!.answer?.hint || (earlier.elapsed >= day && prior === last - 1))) {
    return choose(same, false);
  }
  return choose(other.length ? other : same, false);
}

function fields(obj: unknown, names: string[]): boolean {
  return !!obj && typeof obj === 'object' && !Array.isArray(obj) && Object.keys(obj).every(k => names.includes(k));
}

function time(t: unknown) {
  return typeof t === 'number' && Number.isSafeInteger(t) && t >= 0 && t <= 8640000000000000;
}

export function readRecord(data: unknown): Practice | undefined {
  if (!fields(data, ['preference', 'entries'])) return;
  const p = data as Practice;
  if (!['auto', 'point', 'turn'].includes(p.preference) || !Array.isArray(p.entries) || p.entries.length > openings.size) return;
  const seen = new Set<string>();
  for (const entry of p.entries) {
    if (!fields(entry, ['id', 'opened', 'answer', 'followUp']) || (entry.opened !== undefined && !time(entry.opened))
      || (entry.followUp !== undefined && (entry.followUp !== true || entry.opened === undefined))
      || !openings.has(entry.id) || seen.has(entry.id)) return;
    seen.add(entry.id);
    const a = entry.answer;
    if (a === undefined) continue;
    if (!fields(a, ['at', 'after', 'predicted', 'attempt', 'hint', 'hintedAt', 'practice'])
      || entry.opened === undefined || !time(a.at) || typeof a.after !== 'boolean'
      || (a.hint === undefined ? a.hintedAt !== undefined : !time(a.hintedAt))
      || !['yes', 'no', 'unsure'].includes(a.predicted)
      || (a.attempt !== undefined && (typeof a.attempt !== 'string' || !/^(?:mate|[a-h][1-8](?:[a-h][1-8][qrbn]?)?)$/.test(a.attempt)))
      || (a.hint !== undefined && a.hint !== 'point' && a.hint !== 'turn')
      || (a.practice !== undefined && (!a.hint || !['missed', 'found', 'shown'].includes(a.practice)))) return;
  }
  return p;
}
