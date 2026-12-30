// The Engine as the Coach's tool: its answers say what a brief says, and the move
// guard accepts what they gave the Coach and nothing it made up. Each rule is proven against a
// deliberately broken input, on real games graded by Stockfish (the golden fixtures).
import { describe, expect, it } from 'vitest';
import type { Candidate, GradedMove } from '../src/analysis.ts';
import { legalMoves } from '../src/chess.ts';
import { buildBrief, type Brief } from '../src/coach/brief.ts';
import {
  answerMoves,
  asFarAs,
  engineAnswer,
  firstLook,
  firstLooks,
  howMany,
  MAX_QUESTION_PLIES,
  moveInWords,
  placeQuestion,
  QuestionError,
  type EngineAnswer,
} from '../src/coach/engine-tool.ts';
import { guardReply } from '../src/coach/guard.ts';
import type { CoachRawReply } from '../src/coach/types.ts';
import { game } from './golden.ts';

const profile = { level: 'casual' as const, rating: null, lichessRating: 1200 };
const g = game('fzjtms6a');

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
    const back = { uci: 'c7d6', san: 'cxd6', pv: ['c7d6'], score: { cp: 0 } };
    const after = engineAnswer(placeQuestion(fen, { line: ['d5+', 'exd6'] }), [back], undefined, 1);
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
    expect(placed).toMatchObject({ line: [m.san, next.san], fen: after.fenBefore, last: { fen: next.fenBefore, uci: next.uci, san: next.san } });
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
  const reply = (r: Partial<CoachRawReply>): CoachRawReply => ({ text: 'x', arrows: [], highlights: [], ...r });
  // The Coach asks about the position two moves into the game's line, and about the move in the brief's own position.
  const deepAnswer: EngineAnswer = engineAnswer(placeQuestion(m.fenBefore, { line: [m.san, next.san] }), deep.candidates, undefined, 2);
  const rootAnswer = engineAnswer(placeQuestion(m.fenBefore, { move: asked.san }), m.candidates, { move: asked, replies }, 1);
  // A move only the deep answer has: the Engine's best move there, which the brief can't contain.
  const deepBest = deep.candidates.map((c) => c.uci).find((uci) => !brief.candidates.some((c) => c.uci === uci) && !brief.replies?.some((r) => r.uci === uci)) ?? '';

  it('draws a move only the Engine’s answer has, and only in the position on the board', () => {
    expect(deepBest).not.toBe('');
    const out = guardReply(brief, reply({ arrows: [{ uci: deepBest, brush: 'blue' }] }), answerMoves(deepAnswer));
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
    const out = guardReply(brief, reply({ arrows: [{ uci: madeUp, brush: 'red' }] }), answered);
    expect(out.arrows).toEqual([]);
    expect(out.stripped).toContain(`arrow ${madeUp} is not in the Engine's output`);
  });

  it('accepts nothing from an answer whose move isn’t legal where it says it is played', () => {
    expect(guardReply(brief, reply({ arrows: [{ uci: 'a1a8', brush: 'red' }] }), [{ fen: m.fenBefore, uci: 'a1a8' }]).arrows).toEqual([]);
  });
});

describe('the first look', () => {
  const start = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
  it.each([
    ['What if I play e4, they answer e5 and then I go Nf3?', { line: ['e4', 'e5'], move: 'Nf3' }],
    ['If I play Nf3, what is my opponent most likely to play?', { line: ['Nf3'] }],
    // Two moves side by side are not a line, and a square is not a move.
    ['Is Nf3 or Nf6 better here?', { line: ['Nf3'] }],
    ['Can my knight reach e5?', undefined],
    ['Should I play the French?', undefined],
    // The line stops where it stops being legal.
    ['What if Nf3 Nc6 Qh5?', { line: ['Nf3'], move: 'Nc6' }],
  ])('reads "%s"', (question, look) => {
    expect(firstLook(start, question, undefined, 'white')).toEqual(look);
  });

  it('starts from the move the question is about when the moves only fit after it', () => {
    expect(firstLook(start, 'What if they go Nf6 and I play Nc3?', 'e2e4', 'white')).toEqual({ line: ['e4', 'Nf6'], move: 'Nc3' });
    expect(firstLook(start, 'Why is e4 good?', 'e2e4', 'white')).toBeUndefined();
    expect(firstLook(start, 'Why not d4?', 'e2e4', 'white')).toEqual({ line: ['d4'] });
  });

  it('reads a question typed in small letters, and "bxf7" as the pawn\'s move or else the bishop\'s', () => {
    expect(firstLook(start, 'what if i play nf3 and they go nc6', undefined, 'white')).toEqual({ line: ['Nf3'], move: 'Nc6' });
    expect(firstLook('4k3/5p2/8/8/2B5/8/8/4K3 w - - 0 1', 'but bxf7+ wins a pawn?', undefined, 'white')).toEqual({ line: ['Bxf7+'] });
    expect(firstLook('4k3/8/8/8/2n5/1P6/4B3/4K3 w - - 0 1', 'why not bxc4', undefined, 'white')).toEqual({ line: ['bxc4'] });
  });

  it('leaves a move either side could play to the Coach', () => {
    // Both knights can go to d4: White's in place of the move asked about, Black's in answer to it.
    const fen = '4k3/8/2n5/8/8/5N2/4P3/4K3 w - - 0 1';
    expect(firstLook(fen, 'Why not Nd4?', 'e2e3', 'black')).toBeUndefined();
    expect(firstLook(fen, 'Why not Nd4?', 'e2e3', 'white')).toEqual({ line: ['Nd4'] });
    // Said to be the opponent's, it is their answer to the move.
    expect(firstLook(fen, 'I played e3 because he wants to play Nd4', 'e2e3', 'white')).not.toEqual({ line: ['Nd4'] });
  });
});

describe('a move meant in words', () => {
  // White's knight on c5 attacks the bishop on e6, and Black took on e5 instead of moving it.
  const fen = 'r2q1rk1/ppb3pp/2n1b3/2NpNp2/3P1B2/7P/PP3PP1/R2Q1RK1 b - - 6 18';
  const candidates = [['f8e8', 'Re8'], ['c7e5', 'Bxe5'], ['e6c8', 'Bc8'], ['d8f6', 'Qf6'], ['c6e5', 'Nxe5']].map(([uci, san]) => ({ uci: uci!, san: san!, score: { cp: -140 }, pv: [uci!] }));
  const move = { uci: 'c6e5', san: 'Nxe5', grade: 'Blunder' as const, playedScore: { cp: -437 } };
  const meant = (question: string, playerSide: 'white' | 'black' = 'black') => moveInWords({ fen, question, move, playerSide, candidates });

  it.each([
    ['what if my queen comes out instead?', 'Qf6'],
    ['couldn’t I just take the knight?', 'Bxe5'],
    ['Why not take the horse with my bishop?', 'Bxe5'],
    ['CAN I MOVE THE ROOK', 'Re8'],
    ['why can’t I just move the bishop away?', 'Bc8'],
    ['why cant i take the pawn with my bishop', undefined],
    ['couldn’t my bishop take his knight', 'Bxe5'],
    ['cant i just trade knights', 'Bxe5'],
    // The opponent's move is meant, not the best one with the piece that he takes.
    ['cant he just take my bishop now??', undefined],
    ['what if he takes my rook', undefined],
    ['couldn’t I move the queen instead of taking the knight', 'Qf6'],
    ['should i have taken with the bishop', 'Bxe5'],
    ['what about pushing a pawn', undefined],
    ['what if they grab the knight with their pawn', undefined],
    ['if he moved his knight why can’t I take the knight', 'Bxe5'],
    // It isn't among the Engine's moves, or no piece is named, or they ask why their own move was wrong.
    ['should my king step aside?', undefined],
    ['what about something quieter?', undefined],
    ['why was my knight move so bad?', undefined],
  ])('%s: %s', (question, san) => {
    expect(meant(question)).toBe(san);
  });

  it('knows castling, and "my castle" as no castling', () => {
    const castles = { fen: 'r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1', playerSide: 'white' as const, candidates: [['a1a8', 'Rxa8+'], ['e1g1', 'O-O'], ['e1c1', 'O-O-O']].map(([uci, san]) => ({ uci: uci!, san: san!, score: { cp: 0 }, pv: [uci!] })) };
    expect(moveInWords({ ...castles, question: 'should i have castled instead' })).toBe('O-O');
    expect(moveInWords({ ...castles, question: 'should i have moved my castle' })).toBeUndefined();
  });

  it('is the piece of whoever is to move', () => {
    expect(meant('what if my queen comes out instead?', 'white')).toBeUndefined();
  });

  it('is looked at in place of the better move, after what the played move allows', () => {
    const ask = { job: 'why' as const, fen, recentMoves: [], playerSide: 'black' as const, move, candidates, replies: [{ uci: 'c5e6', san: 'Nxe6', score: { cp: 437 }, pv: ['c5e6'] }] };
    expect(firstLooks({ ...ask, question: 'what if my queen comes out instead?' })).toEqual([{ line: ['Nxe5'], move: 'Nxe6' }, { move: 'Qf6' }]);
    expect(firstLooks({ ...ask, question: 'why was that bad?' })).toEqual([{ line: ['Nxe5'], move: 'Nxe6' }, { line: ['Re8'] }]);
  });
});

it('calls a move what most people play only when over half do, and says nothing of one that few do', () => {
  expect([0.9, 0.51, 0.5, 0.3, 0.29, 0.1].map(howMany)).toEqual(['most people here', 'most people here', 'many people here', 'many people here', undefined, undefined]);
});

it('shows a checked line only as far as the answer above it goes', () => {
  const lines = [{ text: '22. Kb1 cxd5 23. exd5 Nf6', moves: ['a', 'b', 'c', 'd'] }, { text: '22. Kb1 cxd5 23. Rxd5', moves: ['a', 'b', 'e'] }, { text: '12… Qd1+ 13. Bxd1 Rxd1#', moves: ['f', 'g', 'h'] }];
  const texts = (answer: string) => asFarAs(answer, lines).map((l) => `${l.text} | ${l.moves.join('')}`);
  // A check's sign may be left out.
  expect(texts('Kb1 leaves the knight there. Qd1 was better: after Bxd1, Rxd1 is mate.')).toEqual(['22. Kb1 cxd5 | ab', '12… Qd1+ 13. Bxd1 Rxd1# | fgh']);
  expect(texts('After Rxd5 or exd5, White is fine.')).toEqual(['22. Kb1 cxd5 23. exd5 | abc', '22. Kb1 cxd5 23. Rxd5 | abe', '12… Qd1+ 13. Bxd1 | fg']);
});
