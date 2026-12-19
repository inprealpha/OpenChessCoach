// The Engine as the Coach's tool (ADR 0010): its answers say what a brief says, and the move
// guard accepts what they gave the Coach and nothing it made up. Each rule is proven against a
// deliberately broken input, on real games graded by Stockfish (the golden fixtures).
import { describe, expect, it } from 'vitest';
import type { Candidate, GradedMove } from '../src/analysis.ts';
import { legalMoves } from '../src/chess.ts';
import { buildBrief, type Brief } from '../src/coach/brief.ts';
import {
  answerMoves,
  engineAnswer,
  MAX_QUESTION_PLIES,
  placeQuestion,
  practiceOptions,
  QuestionError,
  type EngineAnswer,
} from '../src/coach/engine-tool.ts';
import { guardReply } from '../src/coach/guard.ts';
import type { CoachRawReply } from '../src/coach/types.ts';
import { game } from './golden.ts';

const profile = { level: 'casual' as const, rating: null, goals: [], weaknesses: [], notes: [] };
const g = game('fzjtms6a');

describe('a practice question from a Review', () => {
  function counts(fen: string, move: string, ...replies: string[]) {
    const options = practiceOptions({ fen, move: { uci: move }, replies: replies.map((uci) => ({ uci })) });
    return Object.fromEntries(options.map(({ question, count }) => [question, count]));
  }

  it('separates the replies to 11.Bxf7+ from White’s immediate recaptures after the first listed Rxf7', () => {
    const fen = 'r1bq1rk1/ppp2ppp/2n5/8/1bBPp3/P4N2/1P3PPP/R1BQ1RK1 w - - 0 11';
    const check = { other: 1, exceptKing: 2, stay: 1 };
    expect(counts(fen, 'c4f7', 'f8f7', 'g8f7', 'g8h8')).toEqual({ ...check, take: 0 });
    // No recapture test when the first reply is a king capture, a quiet move or absent.
    expect(counts(fen, 'c4f7', 'g8f7', 'f8f7')).toEqual(check);
    expect(counts(fen, 'c4f7', 'g8h8', 'f8f7')).toEqual(check);
    expect(counts(fen, 'c4f7')).toEqual(check);
    expect(counts(fen, 'c4f7', 'a8f7')).toEqual(check); // Illegal, despite the destination.
    expect(counts(fen, 'c4c7')).toEqual({});
  });

  it('distinguishes the king as sole capturer from a forced king capture, even off the shortlist', () => {
    // Only e5 changes. The king can go to e7 in both games, even though the brief lists only Kxf7.
    const fen = 'r1bqkbnr/ppp2pp1/7p/4n3/2B1P3/8/PPP2PPP/RNBQK2R w KQkq - 0 7';
    expect(counts(fen, 'c4f7', 'e8f7')).toEqual({ other: 1, exceptKing: 2, stay: 1 });
    expect(counts(fen.replace('4n3', '4p3'), 'c4f7', 'e8f7')).toEqual({ other: 0, exceptKing: 1, stay: 0 });
    expect(counts('rnbqkb1r/pp1ppppp/1n6/2p1P3/2B5/5N2/PPPP1PPP/RNBQK2R w KQkq - 3 5', 'c4f7', 'e8f7'))
      .toEqual({ other: 0, exceptKing: 0, stay: 0 });
  });

  it('checks the actual checker, en passant, pins, promotions and the end of the game', () => {
    // Nb7+ uncovers the rook. Kxb7 is legal, but the knight isn't the checker.
    expect(counts('k7/8/8/N7/8/8/8/R6K w - - 0 1', 'a5b7', 'a8b7')).toEqual({ stay: 0 });
    expect(counts('k7/2pp4/8/4P3/4K3/8/8/8 b - - 0 1', 'd7d5', 'e5d6')).toEqual({ other: 1, exceptKing: 7, stay: 1, take: 1 });
    expect(counts('k3r3/3p4/2p5/4P3/4K3/8/8/8 b - - 0 1', 'd7d5', 'e5d6')).toEqual({ stay: 0 });
    expect(counts('B6k/1P6/8/8/8/8/r7/7K w - - 0 1', 'h1g1', 'a2a8')).toEqual({ take: 4 });
    expect(counts('7k/8/8/8/8/1n6/8/1R5K w - - 0 1', 'b1a1', 'b3a1')).toEqual({}); // Insufficient material.
    expect(counts('6k1/5ppp/8/8/8/8/8/3R2K1 w - - 0 1', 'd1d8')).toEqual({}); // Mate.
  });
});

/** A move of the golden game and the Engine's lines after it, as the desktop's Engine grades them. */
function moment(at: number): { m: GradedMove; replies: Candidate[]; asked: Candidate } {
  const m = g.moves[at];
  const replies = g.moves[at + 1]?.candidates;
  if (!m || !replies?.length) throw new Error('fixture too short');
  // As the desktop grades a move a Why Question names: scored by the search after it, with the Engine's line there.
  const asked = { uci: m.uci, san: m.san, score: m.playedScore, pv: [m.uci, ...(replies[0]?.pv ?? [])] };
  return { m, replies, asked };
}

/** The first move of the golden game the Engine didn't list as a candidate. */
function unlistedAt(): number {
  const at = g.moves.findIndex((m, i) => i > 4 && !m.candidates.some((c) => c.uci === m.uci) && g.moves[i + 1]?.candidates.length);
  if (at < 0) throw new Error('no unlisted move in the fixture');
  return at;
}

describe('the Engine tool’s answers', () => {
  it('grade and explain a position’s best moves exactly as the brief does', () => {
    const { m } = moment(12);
    const brief = buildBrief({ ask: { job: 'why', fen: m.fenBefore, recentMoves: [], candidates: m.candidates }, profile });
    const answer = engineAnswer(placeQuestion(m.fenBefore, {}), m.candidates, undefined, 2);
    expect(answer.candidates.length).toBe(3);
    expect(answer.candidates).toEqual(brief.candidates.slice(0, 3));
    expect(answer).toMatchObject({ after: 'the brief’s position', fen: m.fenBefore, questionsLeft: 2 });
    // No last move to take in the root position.
    expect(answer.legal).toEqual({ total: legalMoves(m.fenBefore).length, king: expect.any(Number) });
  });

  it('grade and explain a move the Engine didn’t list exactly as the brief grades a move the Player asks about', () => {
    const { m, replies, asked } = moment(unlistedAt());
    const brief = buildBrief({ ask: { job: 'why', fen: m.fenBefore, recentMoves: [], candidates: m.candidates, asked: [asked] }, profile });
    const inBrief = brief.candidates.find((c) => c.asked);
    const answer = engineAnswer(placeQuestion(m.fenBefore, { move: m.san }), m.candidates, { move: asked, replies }, 0);
    const { replies: answerReplies, legal, ...move } = answer.move ?? { replies: [] };
    expect(inBrief).toBeDefined();
    expect({ ...move, asked: true }).toEqual(inBrief);
    expect(legal?.total).toBe(legalMoves(m.fenAfter).length);
    // Its replies are the Engine's best replies to it, said as the brief says the replies to the move.
    expect(answerReplies.map((r) => r.uci)).toEqual(replies.slice(0, 2).map((r) => r.uci));
  });

  it('does not turn a capture in a later position into a quiet move here', () => {
    const fen = 'rn1q1rk1/1p2bppp/p2pbn2/4p3/4P3/1NN1BP2/PPPQ2PP/R3KB1R w KQ - 3 10';
    expect(placeQuestion(fen, { move: 'Nb5' }).move?.uci).toBe('c3b5');
    expect(() => placeQuestion(fen, { move: 'Nxb5' })).toThrow(/not a legal move/);
    expect(() => placeQuestion(fen, { line: ['Bxb5'] })).toThrow(/not a legal move/);
    const branch = placeQuestion(fen, { line: ['O-O-O', 'b5', 'Nxb5', 'axb5'], move: 'Bxb5' });
    expect(branch.move?.uci).toBe('f1b5');
  });

  it('counts captures in the position asked about and separately after the optional move', () => {
    // Kxd5 or exd6 en passant answers the check. Only the c7 pawn can take the pawn on d6.
    const fen = 'k7/2pp4/8/4P3/4K3/8/8/8 b - - 0 1';
    const placed = placeQuestion(fen, { line: ['d5+'], move: 'exd6' });
    const move = { uci: 'e5d6', san: 'exd6', pv: ['e5d6', 'c7d6'], score: { cp: 0 } };
    const answer = engineAnswer(placed, [move], { move, replies: [] }, 2);
    expect(answer.legal).toEqual({ total: 8, king: 7, takeLast: 2, kingTakeLast: 1 });
    expect(answer.move?.legal).toEqual({ total: 6, king: 3, takeLast: 1, kingTakeLast: 0 });
    const after = engineAnswer(placeQuestion(fen, { line: ['d5+', 'exd6'] }), [], undefined, 1);
    expect(after.legal).toEqual(answer.move?.legal);
    expect(after.lastMove?.does).toBe(answer.move?.does);
    expect(after.lastMove?.does).toContain('pawn on d5 en passant, landing on d6');
  });

  it('checks the pin on an en passant reply and counts another pawn that can legally take', () => {
    const fen = 'k3r3/3p4/2p5/4P3/4K3/8/8/8 b - - 0 1';
    const answer = engineAnswer(placeQuestion(fen, { line: ['d5+'] }), [], undefined, 2);
    expect(answer.legal).toEqual({ total: 6, king: 6, takeLast: 0, kingTakeLast: 0 });
    expect(answer.lastMove?.does).toContain("White's pawn on e5, which Black's rook on e8 pins to its own king");
    expect(() => placeQuestion(fen, { line: ['d5+'], move: 'exd6' })).toThrow(/not a legal move after d5/);
    const other = engineAnswer(placeQuestion(fen.replace('4P3', '2P1P3'), { line: ['d5+'] }), [], undefined, 2);
    expect(other.legal).toEqual({ total: 7, king: 6, takeLast: 1, kingTakeLast: 0 });
    expect(other.lastMove?.does).toBe('gives check');
  });

  it('does not blame a pin when en passant stays on the diagonal but fails to answer a discovered check', () => {
    const fen = 'k7/2rpK3/8/2P5/1b6/8/8/8 b - - 0 1';
    const answer = engineAnswer(placeQuestion(fen, { line: ['d5+'] }), [], undefined, 2);
    expect(answer.legal?.takeLast).toBe(0);
    expect(answer.lastMove?.does).toBe("gives check. Moving off d7 opens the line for Black's rook on c7 to give check");
    // Without the rook on c7, cxd6 is legal. The pawn still blocks the bishop on b4.
    expect(placeQuestion(fen.replace('2rpK3', '3pK3'), { line: ['d5'], move: 'cxd6' }).move?.uci).toBe('c5d6');
  });

  it('counts all four capture promotions even though they land on one square', () => {
    const placed = placeQuestion('7k/1P6/8/8/8/8/r7/7K b - - 0 1', { line: ['Ra8'] });
    expect(engineAnswer(placed, [], undefined, 2).legal).toEqual({ total: 11, king: 3, takeLast: 4, kingTakeLast: 0 });
  });

  it('answer about the position after a line of moves, played from the brief’s position', () => {
    const { m } = moment(12);
    const next = g.moves[13];
    const after = g.moves[14];
    if (!next || !after) throw new Error('fixture too short');
    const placed = placeQuestion(m.fenBefore, { line: [m.san, next.san] });
    expect(placed).toEqual({ line: [m.san, next.san], fen: after.fenBefore, last: { fen: next.fenBefore, uci: next.uci, san: next.san } });
    const answer = engineAnswer(placed, after.candidates, undefined, 1);
    expect(answer).toMatchObject({ after: `${m.san} ${next.san}`, sideToMove: after.side });
    expect(answer.candidates[0]?.uci).toBe(after.candidates[0]?.uci);
  });

  it('say what the last move of the line does, exactly as the brief says what the Player’s move does', () => {
    // A move of a real game with facts on it: the brief's move, and the same move as the end of a line.
    const at = g.moves.findIndex((m, i) => {
      const replies = g.moves[i + 1]?.candidates;
      if (!replies?.length) return false;
      const b = buildBrief({ ask: { job: 'why', fen: m.fenBefore, recentMoves: [], candidates: m.candidates, move: { uci: m.uci, san: m.san, grade: m.grade, playedScore: m.playedScore }, replies }, profile });
      return Boolean(b.move?.does);
    });
    const { m, replies } = moment(at);
    const brief = buildBrief({ ask: { job: 'why', fen: m.fenBefore, recentMoves: [], candidates: m.candidates, move: { uci: m.uci, san: m.san, grade: m.grade, playedScore: m.playedScore }, replies }, profile });
    const answer = engineAnswer(placeQuestion(m.fenBefore, { line: [m.san] }), replies, undefined, 2);
    expect(brief.move?.does).toBeTruthy();
    expect(answer.lastMove).toMatchObject({ san: m.san, does: brief.move?.does });
    // Without a line there is no last move to describe.
    expect(engineAnswer(placeQuestion(m.fenBefore, {}), m.candidates, undefined, 2).lastMove).toBeUndefined();
  });

  it('say when the game is over in the position, with no moves', () => {
    // Fool's mate: 1. f3 e5 2. g4 Qh4#.
    const start = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
    const placed = placeQuestion(start, { line: ['f3', 'e5', 'g4', 'Qh4#'] });
    expect(engineAnswer(placed, [], undefined, 0)).toMatchObject({ over: 'Black has given mate', candidates: [] });
    expect(engineAnswer(placed, [], undefined, 0).legal).toBeUndefined();
    expect(() => placeQuestion(start, { line: ['f3', 'e5', 'g4', 'Qh4#'], move: 'Kf2' })).toThrow(QuestionError);
  });

  it('refuse a line or a move that isn’t legal, saying where, and a line that is too long', () => {
    const { m } = moment(12);
    expect(() => placeQuestion(m.fenBefore, { line: ['Ke8'] })).toThrow(/Ke8 is not a legal move in the brief’s position/);
    expect(() => placeQuestion(m.fenBefore, { line: [m.san], move: m.san })).toThrow(new RegExp(`${m.san.replace('+', '\\+')} is not a legal move after ${m.san.replace('+', '\\+')}`));
    expect(() => placeQuestion(m.fenBefore, { line: Array(MAX_QUESTION_PLIES + 1).fill(m.san) as string[] })).toThrow(/at most/);
    expect(() => placeQuestion(m.fenBefore, { line: 'e4' as unknown as string[] })).toThrow(QuestionError);
  });
});

describe('the move guard with the Engine tool’s answers', () => {
  const at = unlistedAt();
  const { m, replies, asked } = moment(at);
  const next = g.moves[at + 1];
  const deep = g.moves[at + 2];
  if (!next || !deep?.candidates.length) throw new Error('fixture too short');
  const brief: Brief = buildBrief({
    ask: { job: 'why', fen: m.fenBefore, recentMoves: [], candidates: m.candidates, move: { uci: m.uci, san: m.san, grade: m.grade, playedScore: m.playedScore }, replies },
    profile,
  });
  const reply = (r: Partial<CoachRawReply>): CoachRawReply => ({ text: 'x', moves: [], arrows: [], highlights: [], note: null, ...r });
  // The Coach asks about the position two moves into the game's line, and about the move in the brief's own position.
  const deepAnswer: EngineAnswer = engineAnswer(placeQuestion(m.fenBefore, { line: [m.san, next.san] }), deep.candidates, undefined, 2);
  const rootAnswer = engineAnswer(placeQuestion(m.fenBefore, { move: asked.san }), m.candidates, { move: asked, replies }, 1);
  // A move only the deep answer has: the Engine's best move there, which the brief can't contain.
  const deepBest = deep.candidates.map((c) => c.uci).find((uci) => !brief.candidates.some((c) => c.uci === uci) && !brief.replies?.some((r) => r.uci === uci)) ?? '';

  it('keeps a move only the Engine’s answer has, and draws it only in the position on the board', () => {
    expect(deepBest).not.toBe('');
    expect(guardReply(brief, reply({ moves: [deepBest] })).moves).toEqual([]);
    const out = guardReply(brief, reply({ moves: [deepBest], arrows: [{ uci: deepBest, brush: 'blue' }] }), answerMoves(deepAnswer));
    expect(out.moves).toEqual([deepBest]);
    // Deeper in a line, the board doesn't show the position it is played in.
    expect(out.arrows).toEqual([]);
    // The move asked about in the brief's own position may be drawn.
    const drawn = guardReply(brief, reply({ arrows: [{ uci: asked.uci, brush: 'red' }] }), answerMoves(rootAnswer));
    expect(drawn.arrows).toEqual([{ from: asked.uci.slice(0, 2), to: asked.uci.slice(2, 4), brush: 'red' }]);
  });

  it('still strips a move the Coach made up, even one it played in its own question’s line', () => {
    // The Coach's line is its question, not the Engine's answer: its second move isn't in the answer.
    const answered = answerMoves(deepAnswer);
    expect(answered.some((a) => a.uci === next.uci && a.fen === next.fenBefore)).toBe(false);
    const madeUp = 'a1a8';
    const out = guardReply(brief, reply({ moves: [madeUp, next.uci], arrows: [{ uci: madeUp, brush: 'red' }] }), answered);
    expect(out.moves).not.toContain(madeUp);
    expect(out.arrows).toEqual([]);
    expect(out.stripped).toContain(`move ${madeUp} is not in the Engine's output`);
    expect(out.stripped).toContain(`arrow ${madeUp} is not in the Engine's output`);
  });

  it('accepts nothing from an answer whose move isn’t legal where it says it is played', () => {
    expect(guardReply(brief, reply({ moves: ['a1a8'] }), [{ fen: m.fenBefore, uci: 'a1a8' }]).moves).toEqual([]);
  });

  it('shows no move at all in a Hint, whatever an answer holds', () => {
    const hint = { ...brief, hideMoves: true };
    expect(guardReply(hint, reply({ moves: [asked.uci] }), answerMoves(rootAnswer)).moves).toEqual([]);
  });
});
