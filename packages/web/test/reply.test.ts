import { createHash } from 'node:crypto';
import { describe, it, expect } from 'vitest';
import {
  INITIAL_FEN, isCheck, legalMoves, outcomeOfLine, playLine, positionKey, playUci, turnOf,
} from '@chess-coach/shared/chess';
import { exercise, firstPosition, makeExercise, openings, trialMove, witness } from '../src/reply/positions.ts';
import { change, challenge, compare, explain, move, rescueLine, reviewSquare } from '../src/reply/story.ts';

describe('The reply has a proof, including the control positions', () => {
  it('replays 72 distinct public games and all legal replies on both branches', () => {
    const positions = new Set<string>();
    const branches = { mate: 0, blocked: 0, escape: 0 };
    const controls = [0, 0, 0];
    const initial = { mate: 0, noMate: 0 };
    expect(openings.size).toBe(72);
    for (const [id, row] of openings) {
      expect(createHash('sha256').update(row.moves).digest('hex').slice(0, 16)).toBe(id);
      expect(['lichess', 'mitchell']).toContain(row.source);
      const q = exercise(id);
      const before = q.start.fenAfter;
      positions.add(positionKey(before));
      expect(turnOf(before)).toBe(q.side);
      const history = playLine(INITIAL_FEN, row.moves.split(' '));
      expect(history).toHaveLength(row.moves.split(' ').length);
      expect(history.at(-1)).toEqual(q.start);
      expect(outcomeOfLine(INITIAL_FEN, history)).toBeUndefined();
      initial[q.first.result === 'mate' ? 'mate' : 'noMate']++;
      const lines = [q.first, q.second];
      const danger = lines.filter(l => l.result === 'mate').length;
      controls[danger] = controls[danger]! + 1;
      expect(q.first.take.uci).toBe(row.consider);
      expect(row.task).toBe(lines.some(l => l.result === 'blocked') ? 'line' : 'defence');
      expect(new Set(legalMoves(before).filter(m => m.slice(2) === q.start.uci.slice(2)))).toEqual(new Set(lines.map(b => b.take.uci)));
      for (const line of lines) {
        branches[line.result]++;
        const other = line === q.first ? q.second : q.first;
        expect([move(line.take).from, move(other.take).from]).toContain(change(line, other));
        expect(isCheck(line.take.fenAfter)).toBe(false);
        const answers = legalMoves(line.take.fenAfter);
        const mates = answers.filter(uci => {
          const pos = playUci(line.take.fenAfter, uci)!.fenAfter;
          return isCheck(pos) && !legalMoves(pos).length;
        });
        expect(mates).toEqual(line.result === 'mate' ? [q.attack] : []);
        if (line.result === 'blocked') {
          expect(answers).not.toContain(q.attack);
          expect(witness(line)).toMatch(/^[a-h][1-8]$/);
        } else {
          expect(answers).toContain(q.attack);
          expect(legalMoves(line.check.fenAfter)).toEqual(line.result === 'escape' ? [witness(line)] : []);
          if (line.result === 'mate') {
            const cue = explain(q, line, undefined, true);
            expect(cue.title).toMatch(/\b[a-h][1-8]\b/);
            expect(cue.title).not.toContain(other.take.san);
          }
          expect(trialMove(line.check)).not.toMatch(/[+#]/);
          expect(move(line.check)).toEqual({ from: q.attack.slice(0, 2), to: q.attack.slice(2) });
        }
        for (const message of [challenge(q, line, false), challenge(q, line, true), explain(q, line), compare(q)]) {
          expect(message.title + ' ' + message.more).not.toMatch(/undefined|null|NaN/);
        }
      }
      if (q.alternative) {
        expect(danger).toBe(2);
        for (const reply of legalMoves(q.alternative.fenAfter)) {
          const fen = playUci(q.alternative.fenAfter, reply)!.fenAfter;
          expect(isCheck(fen) && !legalMoves(fen).length).toBe(false);
        }
      }
    }
    expect(positions.size).toBe(72);
    expect(initial).toEqual({ mate: 36, noMate: 36 });
    expect(branches).toEqual({ mate: 60, blocked: 36, escape: 48 });
    expect(controls).toEqual([18, 48, 6]);
  });

  it('tests the proposed square without playing an impossible move', () => {
    const q = exercise(firstPosition);
    const a = { at: 1, after: false, predicted: 'no' as const };
    expect(q.first.result).toBe('mate');
    expect(explain(q, q.first, { ...a, attempt: 'b1b2' }).title).toContain('pawn is still on b2');
    expect(explain(q, q.first, { ...a, attempt: 'b1a1' }).title).toContain('rook on d1 covers a1');
    expect(explain(q, q.first).title).toContain('Rd1#');
    expect(witness(q.second)).toBe('b1b2');
    expect(compare(q).title).toContain('gives your king b2');
    expect(explain(q, q.second).more).toContain('only Kb2');
    expect(explain(q, q.second, { ...a, attempt: 'b1a1' }).title).toContain('a1');
    expect(explain(q, q.second, { ...a, attempt: 'mate' }).title).toContain('Kb2');
    expect(explain(q, q.second, { ...a, attempt: 'b1b2' }).title).toContain('Now b2 is free');
    // On this other board d8 is cleared for a rook capture, not a king flight.
    expect(compare(exercise('657251760985b8d6')).more).toContain('rook on c8');
  });

  it('can point out an arriving guard, a missing defender and a protected checking piece', () => {
    const change = exercise('52a22228df601c33');
    expect(explain(change, change.first).more).toContain('bishop on b2 protects g7');
    expect(compare(change).title).toContain('Kxg7');
    const arrival = exercise('47214523c8a0967a');
    expect(explain(arrival, arrival.first).more).toContain('knight on f6 can’t take on g7');
    const mate = exercise('0b9f114f3634ff01');
    expect(explain(mate, mate.first).more).toContain('knight on h4 protects it');
  });

  it('connects the changed square to the actual attack without giving away the other capture', () => {
    const opened = exercise('3177a163cc01d46f');
    expect(explain(opened, opened.first).more).toBe('Nxe1 clears f3, so the rook on f5 can reach f1.');
    const left = exercise('1ece67d475b74345');
    expect(explain(left, left.first).more).toBe('Your rook left c1. It can no longer take the rook on f1.');
    const trapped = exercise('7892e5449607d123');
    expect(reviewSquare(trapped.first, trapped.second)).toBe('a3');
    const guard = exercise('0b9f114f3634ff01');
    expect(reviewSquare(guard.first, guard.second)).toBe('h4');
    expect(explain(trapped, trapped.first, { predicted: 'no', attempt: 'mate' }, true)).toEqual({
      title: 'The queen on a3 covers b2. The bishop on a2 covers b1.',
      more: 'Your own pieces fill c2, d1 and d2.',
    });
    expect(explain(trapped, trapped.first, { predicted: 'no', attempt: 'c1b1' }, true).title).toContain('bishop on a2 covers b1');
    const sample = exercise(firstPosition);
    expect(explain(sample, sample.first, { predicted: 'no', attempt: 'b1b2' }, true).title).toContain('pawn is still on b2');
  });

  it('explains both defences or a move before the recapture on every control board', () => {
    let neither = 0, both = 0;
    for (const id of openings.keys()) {
      const q = exercise(id);
      const result = compare(q);
      if (q.alternative) {
        const rescue = rescueLine(q, q.alternative);
        expect(result.more).toContain(rescue.more);
        expect(rescue.more).not.toMatch(/Your king|Choose a piece|undefined/);
        both++;
      } else if (q.first.result !== 'mate' && q.second.result !== 'mate') {
        for (const b of [q.first, q.second]) {
          expect(result.more).toContain(b.take.san);
          if (b.result === 'blocked') expect(result.more).toContain(b.blocker);
          if (b.result === 'escape') {
            expect(result.more).toContain(b.answer.uci.slice(0, 2));
            expect(result.more).toContain(b.answer.san);
          }
        }
        neither++;
      }
    }
    expect([neither, both]).toEqual([18, 6]);
    expect(compare(exercise('7892e5449607d123')).more).toContain('After Qa3+, the king can take the queen with Kxa3.');
    expect(compare(exercise('fe8aa27556f5b584')).more).toContain('Black must answer the check first.');
    expect(compare(exercise('af1f294b9098e8a5')).more).toContain('Qd1 gives no check.');
    expect(compare(exercise('0b9f114f3634ff01')).more).toContain('queen on g3 blocks');
  });

  it('cannot claim that an arbitrary legal move is the mate, or that either recapture always works', () => {
    const row = openings.get(firstPosition)!;
    expect(() => makeExercise({ ...row, threat: 'd8d2' })).toThrow(/mate/);
    expect(() => makeExercise({ ...row, moves: row.moves + ' a1a8' })).toThrow();
    expect(() => makeExercise({ ...row, consider: 'b2b3' })).toThrow();
    const both = openings.get('0b9f114f3634ff01')!;
    expect(() => makeExercise({ ...both, alternative: undefined })).toThrow(/alternative/);
    expect(() => makeExercise({ ...both, alternative: both.consider })).toThrow(/alternative/);
  });
});
