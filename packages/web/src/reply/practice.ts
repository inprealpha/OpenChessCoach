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

export function expose(record: Practice, id: string, at: number): Practice {
  if (!openings.has(id) || record.entries.some(e => e.id === id)) return record;
  return { ...record, entries: [...record.entries, { id, opened: at }] };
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

/** Give an unfinished idea ONE fresh test 2–21 days after it was taught.
 * A successful first forecast with a demonstrated reason doesn't need one.
 * Never chain tests on the same task or dig an old miss out after it was retired. */
function revisit(entries: Entry[], i: number, now: number) {
  const last = entries[i];
  if (!last?.answer || topic(last.id) === topic(entries[i - 1]?.id ?? '')) return false;
  const a = last.answer;
  if (!a.hint || a.hintedAt === undefined || a.hintedAt < a.at) return false;
  const elapsed = now - a.hintedAt;
  return elapsed >= delay && elapsed <= recent && !firstResult(last.id, a).demonstrated;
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
  entries.forEach(({ id, opened, answer }, i) => {
    const prev = entries[i - 1];
    if (opened === undefined || opened > now || now - opened > recent || !prev?.answer?.hint ||
        topic(prev.id) !== topic(id) || !revisit(entries, i - 1, opened)) return;
    const row = summary[prev.answer.hint];
    row.offered++;
    if (!answer || answer.after || answer.predicted === 'unsure' || !answer.attempt ||
        answer.at < opened || answer.at > now) return;
    row.tried++;
    if (firstResult(id, answer).demonstrated) row.shown++;
  });
  return summary;
}

/** A result may be connected to the previous visit only after the
 * demonstration is over. Never suggest the answer during a prediction. */
export function priorHint(record: Practice): Hint | undefined {
  const n = record.entries.length;
  const last = record.entries[n - 1], prior = record.entries[n - 2];
  if (!prior || !last?.answer || last.opened === undefined || last.answer.at < last.opened ||
      topic(prior.id) !== topic(last.id) || !revisit(record.entries, n - 2, last.opened)) return;
  return prior.answer?.hint;
}

/** Prefer an explicit choice. Mark the changed square after a missed move.
 * Once the Player can demonstrate the answer, try changing sides. Rotate when
 * we have little to go on. A few successes cannot identify a better teacher. */
export function suggestHint(record: Practice, now: number): Hint {
  if (record.preference !== 'auto') return record.preference;
  const current = record.entries.at(-1);
  if (current?.answer && !current.answer.hint) {
    if (firstResult(current.id, current.answer).demonstrated) return 'turn';
    // If the idea still needs work, try the other way once. A single
    // follow-up changes this one suggestion, never the saved preference.
    const tried = priorHint(record);
    if (tried) return tried === 'point' ? 'turn' : 'point';
    if (current.answer.attempt) return 'point';
  }
  const prev = record.entries.findLast(e => e.answer?.hint && e.answer.hintedAt !== undefined &&
    e.answer.hintedAt <= now && now - e.answer.hintedAt <= recent);
  return prev?.answer?.hint === 'point' ? 'turn' : 'point';
}

/** Alternate tasks except for a spaced follow-up. Each pool includes both
 * mate and nonmate examples. The first answer never selects the next verdict. */
export function offer(record: Practice, now: number, random = Math.random) {
  const spent = new Set(record.entries.map(e => e.id));
  const remaining = [...openings.values()].filter(o => !spent.has(o.id));
  if (!remaining.length) return undefined;
  if (!spent.size) return { id: firstPosition, followUp: false };
  const last = record.entries.at(-1)!;
  const check = revisit(record.entries, spent.size - 1, now);
  const candidates = remaining.filter(o => (o.task === topic(last.id)) === check);
  const pool = candidates.length ? candidates : remaining;
  return { id: pool[Math.floor(random() * pool.length)]!.id, followUp: check && !!candidates.length };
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
    if (!fields(entry, ['id', 'opened', 'answer']) || (entry.opened !== undefined && !time(entry.opened))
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
