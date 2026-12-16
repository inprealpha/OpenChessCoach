import { expect, it } from 'vitest';
import { exercise, openings } from '../src/reply/positions.ts';
import {
  dismiss, expose, offer, priorHint, probeTarget, readRecord, recordStep, returns, startRecord, suggestHint,
  type Answer, type Hint, type Practice, type Preference,
} from '../src/reply/practice.ts';

const day = 86_400_000;
type Response = 'miss' | 'right' | 'assisted' | 'unsure' | 'incomplete' | 'skip';

function answer(id: string, now: number, response: Response): Answer {
  const q = exercise(id);
  const mate = q.first.result === 'mate';
  const predicted = response === 'unsure' ? 'unsure' : mate === (response === 'right') ? 'yes' : 'no';
  const attempt = predicted === 'unsure' || response === 'incomplete' ? undefined : probeTarget(q, predicted);
  return { at: now + 12_000, after: response === 'assisted', predicted, attempt };
}

// Each visit starts at the same time of day. Each board takes two minutes.
// Miss ordinary boards and accept the offered hint. Only the delayed answers vary.
function month(perDay: number, check: Response = 'miss', preference: Preference = 'auto', skipAlternate = false) {
  let p: Practice = { ...startRecord(), preference };
  const ids: string[] = [], ordinary: Hint[] = [], checked: Hint[] = [];
  let streak = 0;
  for (let i = 0; i < Math.min(30 * perDay, openings.size); i++) {
    const now = Math.floor(i / perDay) * day + (i % perDay) * 120_000;
    const { id, followUp } = offer(p, now, () => 0.37)!;
    const same = (key: string) => openings.get(key)?.task === openings.get(id)!.task;
    streak = same(ids.at(-1) ?? '') ? streak + 1 : 1;
    expect(streak).toBeLessThanOrEqual(6);
    ids.push(id);
    if (followUp) {
      const earlier = p.entries.findLast(e => same(e.id))!;
      expect(earlier.followUp).toBeUndefined();
      expect(now - earlier.answer!.hintedAt!).toBeGreaterThanOrEqual(2 * day);
      checked.push(earlier.answer!.hint!);
    }
    p = expose(p, id, now, followUp);
    if ((skipAlternate && i % 2) || (followUp && check === 'skip')) continue;
    const a = answer(id, now, followUp ? check : 'miss');
    p = recordStep(p, id, a);
    expect(priorHint(p, a.at)).toBe(followUp ? checked.at(-1) : undefined);
    const hint = suggestHint(p, a.at);
    if (preference !== 'auto') expect(hint).toBe(preference);
    if (!followUp) ordinary.push(hint);
    p = recordStep(p, id, { ...a, hint, hintedAt: now + 38_000, practice: 'found' });
    p = readRecord(JSON.parse(JSON.stringify(p)))!;
  }
  expect(new Set(ids).size).toBe(ids.length);
  return { ids, ordinary, checked, recent: returns(p, 30 * day) };
}

it('can leave two full days for a check at one, two or three boards per visit', () => {
  for (const n of [1, 2, 3]) expect(month(n).checked.length).toBeGreaterThan(0);
  expect(month(1, 'miss', 'auto', true).checked.length).toBeGreaterThan(0);
});

it('changes later help after an unaided miss without changing which boards appear', () => {
  const missed = month(1);
  const right = month(1, 'right');
  expect(missed.ids).toEqual(right.ids);
  expect(missed.ordinary).not.toEqual(right.ordinary);
  expect(missed.checked).toContain('turn');
  expect(right.checked).not.toContain('turn');
  expect(missed.recent.point.shown + missed.recent.turn.shown).toBe(0);
  expect(right.recent.point.shown).toBeGreaterThan(0);
});

it('leaves ordinary help alone without an independent answer and honours either preference', () => {
  for (const kind of ['skip', 'assisted', 'unsure', 'incomplete'] as const) {
    const { ordinary, recent } = month(1, kind);
    expect(ordinary).not.toContain('turn');
    expect(recent.point.tried + recent.turn.tried).toBe(0);
  }
  for (const preference of ['point', 'turn'] as const) {
    expect(new Set(month(1, 'miss', preference).checked)).toEqual(new Set([preference]));
  }
});

it('uses only the same idea and drops the suggestion on removal, expiry or a clock reversal', () => {
  let p = startRecord();
  const hints: Hint[] = [];
  for (const d of [0, 3, 6, 7]) {
    const now = d * day;
    const { id, followUp } = offer(p, now, () => 0.37)!;
    const a = answer(id, now, 'miss');
    p = recordStep(expose(p, id, now, followUp), id, a);
    const hint = suggestHint(p, a.at);
    hints.push(hint);
    if (d < 7) p = recordStep(p, id, { ...a, hint, hintedAt: now + 38_000 });
  }
  expect(hints).toEqual(['point', 'turn', 'point', 'turn']);
  for (const e of p.entries.slice(0, 2)) {
    expect(suggestHint(dismiss(p, e.id), 8 * day)).toBe('point');
  }
  expect(suggestHint(p, 26 * day)).toBe('point');
  p.entries[2]!.answer!.hintedAt = 9 * day;
  expect(suggestHint(p, 8 * day)).toBe('point');
  expect(suggestHint(p, 10 * day)).toBe('point');
});
