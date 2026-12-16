import { describe, expect, it } from 'vitest';
import { exercise, firstPosition, openings } from '../src/reply/positions.ts';
import {
  counts, dismiss, expose, firstResult, offer, priorHint, probeTarget, readRecord, recordStep, returns, startRecord, suggestHint,
  type Answer, type Hint, type Practice,
} from '../src/reply/practice.ts';

const day = 86_400_000;
const attempts = [...openings.values()].filter(o => o.task === 'line').map(o => o.id);
function success(id: string, at: number, hint?: Hint): Answer {
  const q = exercise(id);
  const predicted = q.first.result === 'mate' ? 'yes' : 'no';
  return { predicted, at, attempt: probeTarget(q, predicted), after: false, hint, hintedAt: hint ? at : undefined };
}
function tryOn(p: Practice, id: string, a: Answer) {
  return recordStep(expose(p, id, a.at), id, a);
}

describe('What the board establishes', () => {
  const one = attempts[0]!;
  const next = attempts[1]!;
  const base = tryOn(startRecord(), one, { ...success(one, day, 'point'), attempt: 'a3e7' });
  it('books the first answer, not a replay, correction, guess or assisted win', () => {
    const a = success(firstPosition, day);
    const assisted = { ...a, after: true };
    expect(firstResult(firstPosition, assisted).forecast).toBe('assisted');
    expect(firstResult(firstPosition, { ...a, attempt: 'd8d2' }).demonstrated).toBe(false);
    const practice = tryOn(startRecord(), firstPosition, { ...a, predicted: 'no', attempt: 'b1b2' });
    const retry = tryOn(practice, firstPosition, a);
    expect(counts(retry)).toMatchObject({ answers: 1, saw: 0, mates: 1, demonstrated: 0 });
    const removed = dismiss(retry, firstPosition);
    expect(counts(removed).answers).toBe(0);
    expect(removed.entries).toEqual([{ id: firstPosition }]);
    expect(offer(removed, day)?.id).not.toBe(firstPosition);
    expect(offer(startRecord(), day)?.id).toBe(firstPosition);
  });

  it('keeps misses, false alarms and requests for help separate', () => {
    const safe = [...openings.keys()].find(id => exercise(id).first.result !== 'mate')!;
    const a = success(safe, day);
    const mixed = tryOn(tryOn(startRecord(), safe, { ...a, predicted: 'yes' }),
      firstPosition, { ...success(firstPosition, day), predicted: 'unsure' });
    expect(counts(mixed)).toEqual({ answers: 2, mates: 0, saw: 0, noMate: 1, safe: 0, helped: 1, demonstrated: 0 });
  });

  it('offers a delayed check on the same task without filtering by verdict', () => {
    expect(offer(base, 3 * day - 1)?.followUp).toBe(false);
    const ids = new Set(Array.from({ length: 200 }, (_, i) => offer(base, 3 * day, () => i / 200)!.id));
    expect(ids).toEqual(new Set(attempts.slice(1)));
    expect(new Set([...ids].map(id => exercise(id).first.result === 'mate'))).toEqual(new Set([true, false]));
    expect(offer(base, 3 * day)?.followUp).toBe(true);
    expect(offer(base, 23 * day)?.followUp).toBe(false);
    const full = attempts.slice(1).reduce((p, id) => expose(p, id, 0), startRecord());
    const last = tryOn(expose(full, firstPosition, 0), one, base.entries[0]!.answer!);
    const fallback = offer(last, 3 * day)!;
    expect(fallback.followUp).toBe(false);
    expect(attempts).not.toContain(fallback.id);
    const spent = [...openings.keys()].reduce((p, id) => expose(p, id, day), startRecord());
    expect(offer(spent, 3 * day)).toBeUndefined();
  });

  it('does not credit near repeats, unanswered probes, a different task, incomplete proof or interventions', () => {
    const a = success(next, 3 * day);
    expect(returns(tryOn(base, next, a), 4 * day).point).toEqual({ offered: 1, tried: 1, shown: 1 });
    for (const changes of [{ at: 3 * day - 1 }, { at: 0 }, { after: true }, { attempt: undefined }, { predicted: 'unsure' as const }]) {
      expect(returns(tryOn(base, next, { ...a, ...changes }), 4 * day).point.tried).toBe(0);
    }
    expect(returns(tryOn(base, next, { ...a, attempt: 'a3e7' }), 4 * day).point).toEqual({ offered: 1, tried: 1, shown: 0 });
    const interrupted = tryOn(expose(base, attempts[2]!, 2 * day), next, a);
    expect(returns(interrupted, 4 * day).point.tried).toBe(0);
    const different = tryOn(base, firstPosition, success(firstPosition, 3 * day));
    expect(returns(different, 4 * day).point.tried).toBe(0);
    expect(returns(dismiss(tryOn(base, next, a), one), 4 * day).point.tried).toBe(0);
  });

  it('offers help for the current demonstration, defers to an explicit choice and never declares a winner', () => {
    const right = tryOn(base, next, success(next, 3 * day));
    const missed = tryOn(base, next, { ...success(next, 3 * day), attempt: 'a3e7' });
    expect(suggestHint(right, 3 * day)).toBe('turn');
    expect(suggestHint(missed, 3 * day)).toBe('turn');
    expect(suggestHint(dismiss(missed, one), 3 * day)).toBe('point');
    const other = tryOn(startRecord(), one, { ...base.entries[0]!.answer!, hint: 'turn' });
    expect(suggestHint(tryOn(other, next, missed.entries[1]!.answer!), 3 * day)).toBe('point');
    expect(suggestHint({ ...missed, preference: 'turn' }, 3 * day)).toBe('turn');
    expect(suggestHint({ ...right, preference: 'point' }, 3 * day)).toBe('point');
    expect(suggestHint(base, 3 * day)).toBe('turn');
    expect(suggestHint(base, 24 * day)).toBe('point');
  });

  it('measures the delay from showing the hint to opening the next board, including non-responses', () => {
    const late = tryOn(startRecord(), one, { ...base.entries[0]!.answer!, hintedAt: 3 * day });
    expect(offer(late, 3 * day)?.followUp).toBe(false);
    const early = expose(late, next, 4 * day);
    expect(returns(recordStep(early, next, success(next, 5 * day)), 5 * day).point.offered).toBe(0);
    const due = expose(late, next, 5 * day);
    expect(returns(due, 5 * day).point).toEqual({ offered: 1, tried: 0, shown: 0 });
    expect(returns(recordStep(due, next, success(next, 6 * day)), 6 * day).point.shown).toBe(1);
    expect(returns(dismiss(due, next), 6 * day).point.offered).toBe(0);
    expect(returns(recordStep(due, next, success(next, day)), 6 * day).point.shown).toBe(0);
  });

  it('keeps an idea across another topic without turning old alternating practice into follow-ups', () => {
    const both = tryOn(base, firstPosition, { ...success(firstPosition, 2 * day, 'turn'), attempt: 'b1b2' });
    const now = 4 * day;
    const selected = offer(both, now)!;
    expect(selected.followUp).toBe(true);
    expect(attempts).toContain(selected.id); // both are due, start with the older one
    const answer = { ...success(selected.id, now), attempt: 'a3e7' };
    const adjacent = readRecord(tryOn(base, selected.id, success(selected.id, now)))!;
    expect(returns(adjacent, now).point.shown).toBe(1);
    const old = tryOn(both, selected.id, answer);
    expect(returns(readRecord(old)!, now).point.offered).toBe(0);
    expect(priorHint(old, now)).toBeUndefined();
    const opened = expose(both, selected.id, now, selected.followUp);
    expect(returns(opened, now).point).toEqual({ offered: 1, tried: 0, shown: 0 });
    const answered = readRecord(recordStep(opened, selected.id, answer))!;
    expect(returns(answered, now).point).toEqual({ offered: 1, tried: 1, shown: 0 });
    expect(priorHint(answered, now)).toBe('point');
    expect(suggestHint(answered, now)).toBe('turn');
    expect(suggestHint({ ...answered, preference: 'point' }, now)).toBe('point');
    expect(priorHint(dismiss(answered, firstPosition), now)).toBe('point');
    expect(priorHint(dismiss(answered, one), now)).toBeUndefined();
    expect(returns(dismiss(answered, selected.id), now).point.offered).toBe(0);

    const other = offer(answered, now)!;
    expect(other.followUp).toBe(true);
    expect(attempts).not.toContain(other.id);
    const skipped = expose(answered, other.id, now, other.followUp);
    expect(returns(skipped, now).turn).toEqual({ offered: 1, tried: 0, shown: 0 });
    expect(offer(skipped, 7 * day)?.followUp).toBe(false);
    expect(offer(dismiss(skipped, other.id), 7 * day)?.followUp).toBe(false);
  });

  it('neither chains checks nor creates new evidence by removing an answer', () => {
    const interrupted = expose(base, firstPosition, 2 * day);
    const check = expose(interrupted, next, 3 * day, true);
    const missed = recordStep(check, next, { ...success(next, 3 * day, 'turn'), attempt: 'a3e7' });
    expect(returns(missed, 3 * day).point.tried).toBe(1);
    for (const record of [check, missed, dismiss(missed, one), dismiss(missed, next)]) {
      expect(offer(record, 5 * day)?.followUp).toBe(false);
    }
    expect(returns(dismiss(missed, one), 5 * day).point.offered).toBe(0);
    expect(returns(dismiss(missed, next), 5 * day).point.offered).toBe(0);
  });

  it('expires an invitation after 21 days and ignores out-of-order dates', () => {
    const quiet = expose(base, firstPosition, 2 * day);
    expect(offer(quiet, 22 * day)?.followUp).toBe(true);
    expect(offer(quiet, 22 * day + 1)?.followUp).toBe(false);
    for (const when of [day - 1, 3 * day + 1]) {
      const crossed = expose(base, firstPosition, when);
      expect(offer(crossed, 3 * day)?.followUp).toBe(false);
      expect(returns(expose(crossed, next, 3 * day, true), 3 * day).point.offered).toBe(0);
    }
    const beforeOpening = recordStep(expose(startRecord(), one, 2 * day), one, base.entries[0]!.answer!);
    expect(offer(beforeOpening, 3 * day)?.followUp).toBe(false);
    const check = recordStep(expose(quiet, next, 3 * day, true), next, success(next, 4 * day));
    expect(priorHint(check, 3 * day)).toBeUndefined();
    expect(priorHint(check, 24 * day + 1)).toBeUndefined();
    expect(returns(check, 24 * day + 1).point.offered).toBe(0);
  });

  it('allows a full two days after the hint even for daily visits, and keeps rapid play moving', () => {
    for (const spacing of [60_000, day]) {
      let p = startRecord();
      const checks = new Set<string>();
      const tasks: string[] = [];
      for (let i = 0; i < openings.size; i++) {
        const now = i * spacing;
        const { id, followUp } = offer(p, now, () => 0)!;
        const task = openings.get(id)!.task;
        expect(tasks.slice(-2)).not.toEqual([task, task]);
        if (spacing < day) expect(task).not.toBe(tasks.at(-1));
        if (followUp) {
          const source = p.entries.findLast(e => openings.get(e.id)!.task === task)!;
          expect(now - source.answer!.hintedAt!).toBeGreaterThanOrEqual(2 * day);
          expect(source.followUp).toBeUndefined();
          expect(checks.has(source.id)).toBe(false);
          checks.add(source.id);
        }
        const opened = expose(p, id, now, followUp);
        p = recordStep(opened, id, { ...success(id, now + 1000, 'point'), hintedAt: now + 2000, attempt: 'a3e7' });
        expect(priorHint(p, now + 2000)).toBe(followUp ? 'point' : undefined);
        tasks.push(task);
      }
      expect(offer(p, openings.size * spacing)).toBeUndefined();
      if (spacing === day) expect(new Set([...checks].map(id => openings.get(id)!.task))).toEqual(new Set(['line', 'defence']));
      else expect(checks.size).toBe(0);
    }
  });

  it('never traps a returning Player on one task after a miss', () => {
    for (const answer of ['right', 'wrong'] as const) {
      let p = startRecord();
      const tasks: string[] = [];
      for (let i = 1; i <= 24; i++) {
        const now = i * 3 * day;
        const { id, followUp } = offer(p, now)!;
        const task = openings.get(id)!.task;
        expect(tasks.slice(-2)).not.toEqual([task, task]);
        if (answer === 'right') expect(followUp).toBe(false);
        else expect(followUp).toBe(i % 2 === 0);
        const a = success(id, now, 'turn');
        p = tryOn(p, id, answer === 'right' ? a : { ...a, attempt: 'a3e7' });
        tasks.push(task);
      }
    }
  });

  it('will not interpret bad, duplicated, unknown or out-of-version evidence', () => {
    expect(readRecord(base)).toEqual(base);
    for (const value of [null, 3, {}, { ...base, note: 'extra' }, { ...base, entries: [null] }, { ...base, preference: 'other' },
      { ...base, entries: [{ id: 'unknown' }] }, { ...base, entries: [...base.entries, ...base.entries] },
      { ...base, entries: [{ id: one, followUp: true }] }, { ...base, entries: [{ id: one, opened: day, followUp: 1 }] },
      ...[{ predicted: 'won' }, { note: 'unrelated' }, { hintedAt: undefined }, { hint: 'forged' }, { at: NaN }, { attempt: '<b>' }, { practice: true }]
        .map(changes => ({ ...base, entries: [{ id: one, opened: day, answer: { ...base.entries[0]!.answer, ...changes } }] })),
    ]) expect(readRecord(value)).toBeUndefined();
  });
});
