import { describe, expect, it } from 'vitest';
import { INITIAL_FEN, playLine, playUci, turnOf } from '@chess-coach/shared/chess';
import type { PracticeAnswer, PracticeMove } from '@chess-coach/shared/protocol';
import { compare, decision, preview, replays, type Replay } from '../src/lib/second-look.ts';

// Grade inputs are separate from the rule-checked facts. Deliberately use
// different grades for the same line to test the words, not Engine strength.
function move(fen: string, uci: string, line: string[] = []): PracticeMove {
  const m = playUci(fen, uci);
  if (!m) throw new Error(uci);
  return { ...m, side: turnOf(fen), ply: 1, grade: 'Good', playedScore: { cp: 0 }, winLoss: 0, candidates: [], line: [uci, ...line] };
}

function attempt(fen: string, one: string, next: string, two: string): PracticeAnswer {
  const first = move(fen, one, [next]);
  const reply = move(first.fenAfter, next);
  return {
    first, reply, revised: move(fen, two), played: [one, next], situation: 'other', disagreement: false,
    record: { considered: 1, changed: 1, improved: 0, worsened: 0, uncertain: 0, later: 0, laterSound: 0 },
  };
}

const position = (ucis: string) => playLine(INITIAL_FEN, ucis.split(' ')).at(-1)!.fenAfter;
const italian = position('e2e4 e7e5 g1f3 b8c6 f1c4 f8c5 c2c3 g8f6 d2d4 e5d4');

describe('Second look', () => {
  it('can use a stronger reply than the one tried, without assigning a grade to the hypothetical reply', () => {
    const answer = attempt(italian, 'd1d4', 'a7a6', 'c3d4');
    answer.reply!.candidates.push({ uci: 'c5d4', san: 'Bxd4', score: { cp: 700 }, pv: ['c5d4'] });
    const fact = compare(answer, [])!;
    expect(fact.note).toContain('Bxd4 takes your queen');
    expect(fact.note).toContain('same move takes your pawn');
    expect(fact.lines.map((l) => l.label)).toEqual(['Qxd4 Bxd4', 'cxd4 Bxd4']);
    for (const replay of fact.lines) {
      expect(replay.grade).toBeUndefined();
      expect(preview(italian, [], replay).at(-1)?.san).toBe('Bxd4');
    }
    expect(replays(answer).map((r) => r.id)).toEqual(['first', 'reply', 'change', 'counter', 'game']);
  });

  it('names the capture before a reply that is possible in both lines', () => {
    const other = 'r1bq1rk1/ppp2ppp/2n5/8/1bBPp3/P4N2/1P3PPP/R1BQ1RK1 w - - 0 11';
    const fact = compare(attempt(other, 'h2h3', 'e4f3', 'a3b4'), [])!;
    expect(fact.note).toContain('With axb4 you take the bishop on b4 first.');
  });

  it('explains the alternative to a trade without calling the missing recapture a threat', () => {
    const fen = 'r1bq2k1/ppp2rp1/2np1n1p/2b1p1B1/4P3/2NP1N2/PPP2PPP/R2Q1RK1 w - - 0 9';
    const note = compare(attempt(fen, 'g5f6', 'd8f6', 'd3d4'), [])?.note;
    expect(note).toContain('Qxf6 takes your bishop back on f6');
    expect(note).toContain('attacks both the bishop on c5 and the pawn on e5');
  });

  it('does not offer a move that became illegal, and keeps actual checkmate distinct', () => {
    const fen = position('e2e4 e7e5 f1c4 b8c6 d1h5');
    const answer = attempt(fen, 'a7a6', 'h5f7', 'g7g6');
    expect(compare(answer, [])?.note).toContain('can no longer play');
    expect(compare(answer, [])?.lines[1]?.moves).toEqual(['g7g6']);
    const check = attempt(fen, 'a7a6', 'h5f7', 'd8e7');
    expect(compare(check, [])?.note).toContain('no longer mates');
    expect(decision({ ...check, revised: null })).toBe('Qxf7# is checkmate.');
  });

  it('replays the same notation from a different square if a second piece can play it', () => {
    const fen = 'r6r/5N2/1N6/8/6k1/8/8/1K6 w - - 0 1';
    const fact = compare(attempt(fen, 'b6a8', 'h8e8', 'f7h8'), [])!;
    expect(fact.note).toContain('Re8 from h8. After Nxh8, Re8 comes from a8.');
    expect(fact.lines.map((l) => l.moves)).toEqual([['b6a8', 'h8e8'], ['f7h8', 'a8e8']]);
  });

  it('puts mate ahead of a material comparison when the change allows it', () => {
    const fen = 'r1br2k1/ppp1Nppp/2n5/8/4PQ2/8/PPq2PPP/3R1RK1 b - - 5 16';
    const fact = compare(attempt(fen, 'g8f8', 'd1d8', 'c6e7'), [])!;
    expect(fact.note).toContain('checkmate with Rxd8#');
    expect(fact.lines.map((l) => l.label)).toEqual(['Kf8 Rxd8+', 'Nxe7 Rxd8#']);
  });

  it('shows the mate avoided by the change, even when the new line loses a bishop', () => {
    const fen = position('e2e4 e7e5 g1f3 d7d6 f1c4 c8g4 b1c3 g7g6 f3e5');
    const answer = attempt(fen, 'g4d1', 'c4f7', 'd6e5');
    answer.first.playedScore = { mate: -2 };
    answer.first.line.push('e8e7', 'c3d5');
    answer.revised!.line.push('d1g4');
    expect(compare(answer, [])?.note).toContain('Bxf7+ Ke7 Nd5#. After dxe5, Black can answer Bxf7+ with Kxf7.');
  });

  it('names both mates accurately even when only one captures a pawn', () => {
    const fen = '3qkb2/p2ppp2/6N1/8/2B5/5Q2/8/4K3 b - - 0 1';
    const fact = compare(attempt(fen, 'a7a6', 'f3f7', 'f7g6'), [])!;
    expect(fact.note).toBe('White can give checkmate after either move.');
    expect(fact.lines.map((l) => l.label)).toEqual(['a6 Qxf7#', 'fxg6 Qf7#']);
  });

  it('a change between two good moves counts as neither an improvement nor a loss', () => {
    const answer = attempt(italian, 'd1d4', 'c5d4', 'c3d4');
    expect(decision(answer)).toBe('Both moves earned Best or Good.');
    answer.first.grade = 'Best';
    expect(decision(answer)).toBe('Both moves earned Best or Good.');
    answer.revised!.grade = 'Blunder';
    expect(decision(answer)).toBe('Your first move graded higher.');
    expect(decision({ ...answer, disagreement: true })).toContain('disagree');
    expect(decision({ ...answer, reply: null, revised: null })).toBe('You played Qxd4.');
  });

  it('cuts an Engine line at the third occurrence, even when the displayed line starts much later', () => {
    const round = ['g1f3', 'g8f6', 'f3g1', 'f6g8'];
    const history = playLine(INITIAL_FEN, [...round, ...round.slice(0, 3)]);
    const replay: Replay = { id: 'engine', label: 'Engine', moves: ['f6g8'], then: ['e2e4'] };
    expect(preview(INITIAL_FEN, history, replay)).toHaveLength(1);
  });
});
