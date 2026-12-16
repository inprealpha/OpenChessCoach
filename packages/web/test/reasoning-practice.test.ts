import { describe, expect, it } from 'vitest';
import { piecesOf, playUci } from '@chess-coach/shared/chess';
import { PRACTICE_QUESTIONS, type PracticeQuestion } from '@chess-coach/shared/coach/types';
import { explain } from '../src/reasoning/answer.ts';
import { card, idsFor } from '../src/reasoning/positions.ts';
import {
  answerBoard, dateOf, describeVisit, due, nextBoard, nextReturn, openBoard, readRecord, today, type Practice,
} from '../src/reasoning/practice.ts';

const record = (question: PracticeQuestion = 'other', since = today()): Practice => ({ question, since, visits: [] });
const knight = card('5632f01c88721ed5');
const pawn = card('df6d09934997b2c8');

describe('One question for another day', () => {
  it('uses local dates across the change of month, year and daylight saving time', () => {
    for (const [year, month, date] of [[2025, 11, 31], [2024, 1, 29], [2026, 2, 8], [2026, 10, 1]] as const) {
      expect(today(new Date(year, month, date + 1))).toBe(today(new Date(year, month, date, 23, 59, 59)) + 1);
    }
    expect(dateOf(today(new Date(2026, 0, 1)))).toBe('1 Jan 2026');
  });

  it('keeps unopened returns scheduled when the local date goes backwards', () => {
    const saved = today(new Date(2026, 10, 9));
    const initial = record('other', saved);
    const ids = idsFor('other', 'reserve');
    expect(nextReturn(initial)).toEqual({ ids, day: saved + 1 });
    expect(due(initial, saved - 1)).toEqual([]);
    const first = openBoard(initial, card(ids[0]!), saved + 3);
    expect(nextReturn(first)).toEqual({ ids: [ids[1]], day: saved + 4 });
    expect(due(first, saved + 2)).toEqual([]);
    expect(due(first, saved + 4)).toEqual([ids[1]]);
    expect(nextReturn(openBoard(first, card(ids[1]!), saved + 4))).toBeUndefined();
  });

  it.each(PRACTICE_QUESTIONS)('keeps two %s boards unseen until later, even after using every ordinary board', question => {
    const day = today();
    let p = record(question, day - 1);
    const opened = new Set<string>();
    for (const set of ['practice', 'practice', 'bank', 'bank'] as const) {
      const board = nextBoard(p, false, () => 0.999)!;
      expect(board.set).toBe(set);
      expect(board.question).toBe(question);
      expect(opened.has(board.id)).toBe(false);
      opened.add(board.id);
      p = openBoard(p, board, day - 1);
      expect(due(p, day - 1)).toEqual([]);
    }
    expect(nextBoard(p)).toBeUndefined();
    expect(due(p, day)).toEqual(idsFor(question, 'reserve'));
    const unseen = nextBoard(p, true, () => 0)!;
    expect(opened.has(unseen.id)).toBe(false);
    expect(unseen.set).toBe('reserve');
    p = openBoard(p, unseen, day);
    expect(describeVisit(p.visits.at(-1)!)).toBe('Opened without an answer');
    expect(nextBoard(p, true)).toBeUndefined();
    const tomorrow = due(p, day + 1);
    expect(tomorrow).toHaveLength(1);
    expect(tomorrow).not.toContain(unseen.id);
    const final = openBoard(p, card(tomorrow[0]!), day + 1);
    expect(due(final, day + 2)).toEqual([]);
    expect(readRecord(final)).toEqual(final);
  });

  it('spends an exposure even without an answer and never changes a first answer after help or play', () => {
    const day = today();
    const initial = record();
    expect(answerBoard(initial, knight, 'e5f7')).toBe(initial);
    const interrupted = openBoard(initial, knight, day);
    expect(openBoard(interrupted, knight, day)).toBe(interrupted);
    expect(initial.visits).toEqual([]);
    expect(nextBoard(interrupted)?.id).toBe(pawn.id);
    const second = openBoard(interrupted, pawn, day);
    expect(answerBoard(second, knight, 'e5f7')).toBe(second);
    const helped = answerBoard(second, pawn, 'help');
    expect(answerBoard(helped, pawn, 'none')).toBe(helped);
    expect(helped.visits.map(describeVisit)).toEqual(['Opened without an answer', 'Asked for help']);
    expect(openBoard(helped, card(idsFor('stay', 'practice')[0]!), day)).toBe(helped);
  });

  it('separates a move, saying none, an illegal attempt, a legal but different reply and asking for help', () => {
    const day = today();
    for (const [board, answer, description] of [
      [knight, 'e5f7', 'Found Nxf7'],
      [pawn, 'none', 'Correctly ruled it out'],
      [knight, 'none', 'Said none, but a move worked'],
      [pawn, 'e5f7', 'Tried e5 to f7 · illegal'],
      [knight, 'e8e7', 'Tried Ke7 · different idea'],
      [pawn, 'help', 'Asked for help'],
    ] as const) {
      const p = answerBoard(openBoard(record(), board, day), board, answer);
      expect(p).toEqual({ question: 'other', since: day, visits: [{ id: board.id, day, answer }] });
      expect(readRecord(p)!.visits.map(describeVisit)).toEqual([description]);
      expect(answerBoard(p, board, 'help')).toBe(p);
    }
  });

  it('rejects extra fields, wrong turns, malformed days, unknown or repeated boards and free text', () => {
    const valid = openBoard(record(), knight, today());
    const visit = valid.visits[0]!;
    for (const data of [
      null, {}, [], 'other', { ...valid, since: 'yesterday' }, { ...valid, since: Infinity },
      { ...valid, game: 1 }, { ...valid, weakness: 'anything' }, { ...valid, question: 'poem' },
      { ...valid, question: 'stay' }, { ...valid, visits: [visit, visit] },
      { ...valid, visits: Object.assign([visit], { words: 'private' }) },
      { ...valid, visits: [{ ...visit, day: -1 }] }, { ...valid, visits: [{ ...visit, id: 'unknown' }] },
      { ...valid, visits: [{ ...visit, result: 'wrong' }] }, { ...valid, visits: [{ ...visit, text: 'only' }] },
    ]) expect(readRecord(data)).toBeUndefined();
    for (const answer of ['e5e5', 'e5f7q', 'e5f7 ', 'f7e5', 'e8f7n', 'I thought the king had to take']) {
      expect(answerBoard(valid, knight, answer)).toBe(valid);
      expect(readRecord({ ...valid, visits: [{ ...visit, answer }] })).toBeUndefined();
    }
  });
});

describe('Showing the answer on a real position', () => {
  it('shows the pin without ever putting the illegal capture on the board', () => {
    const pinned = card('221800cd8da36210');
    const answer = explain(pinned, 'e4f2');
    expect(answer.heading).toBe('Only the king can take.');
    expect(answer.status).toBe('You tried e4 to f2');
    expect(answer.attempt).toBe('');
    expect(answer.reason).toContain('king on e1 to Black’s queen on e7');
    expect(answer.marks).toEqual(expect.arrayContaining(['e4', 'e1', 'e7', 'f2']));
    expect(answer.shown).toBeUndefined();
    expect(answer.steps.map(s => s.move.uci)).not.toContain('e4f2');
    expect(explain(pinned, 'e4a1').attempt).toContain('a1');
  });

  it('gives the same next board regardless of the first answer and validates every replay step', () => {
    for (const q of PRACTICE_QUESTIONS) {
      for (const set of ['practice', 'bank', 'reserve'] as const) {
        for (const id of idsFor(q, set)) {
          const board = card(id);
          const p = openBoard(record(q), board, today());
          for (const value of ['help', 'none', board.played[0]!.uci, ...(board.explains ? [board.explains] : [])]) {
            const answer = explain(board, value);
            expect(nextBoard(answerBoard(p, board, value), false, () => 0)?.id).toBe(nextBoard(p, false, () => 0)?.id);
            expect(answer.steps.length).toBeGreaterThanOrEqual(2);
            for (const { move } of answer.steps) expect(playUci(move.fenBefore, move.uci)).toEqual(move);
            if (answer.shown) {
              expect(board.witnesses.map(m => m.uci)).toContain(value);
              expect(piecesOf(board.fen).find(piece => piece.square === value.slice(0, 2))?.color).toBe(board.side);
            }
          }
        }
      }
    }
  });
});
