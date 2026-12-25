// ADR 0002: what the Coach says while the Player may still find the better move never gives it away,
// and what is true and gives nothing away goes through. Most sentences are real Coach answers
// (docs/research/kept-back-words.md).
import { describe, expect, it } from 'vitest';
import { INITIAL_FEN, playUci, turnOf } from '../src/chess.ts';
import { buildBrief, keptBack } from '../src/coach/brief.ts';
import { guardReply, LESSON_FALLBACK } from '../src/coach/guard.ts';
import type { CoachAsk } from '../src/coach/types.ts';

const profile = { level: 'casual' as const, rating: null, lichessRating: 1200 };

/** The Player plays `move` where the Lesson's was `better`. */
function ask(fen: string, move: string, reply: string, better: string): CoachAsk {
  const played = playUci(fen, move)!;
  const next = playUci(played.fenAfter, reply)!;
  return {
    job: 'lesson-turn', fen, recentMoves: [], playerSide: turnOf(fen),
    move: { uci: move, san: played.san, grade: 'Blunder', playedScore: { cp: -400 } },
    candidates: [{ uci: move, san: played.san, score: { cp: -400 }, pv: [move, reply] }],
    replies: [{ uci: reply, san: next.san, score: { cp: 400 }, pv: [reply] }] as unknown as NonNullable<CoachAsk['replies']>,
    lesson: { lessonId: 'x', opening: 'A Lesson', notes: '', popularity: [], isLessonMove: false, answer: better },
  };
}
const said = (a: CoachAsk, text: string) => guardReply(buildBrief({ ask: a, profile }), { text, arrows: [], highlights: [] }, [], keptBack(a));

const start = ask(INITIAL_FEN, 'g2g4', 'e7e5', 'e2e4');
const lesson = {
  pawnTakesKnight: ask('r1bqkb1r/ppp2ppp/2n5/3pp3/4N3/3B1N2/PPPP1PPP/R1BQK2R b KQkq - 1 6', 'h7h6', 'e4c3', 'd5e4'),
  bishopOut: ask('rnbqkbnr/ppp1pppp/8/3p4/3P4/8/PPP1PPPP/RNBQKBNR w KQkq - 0 2', 'e2e3', 'c7c5', 'c1f4'),
  rookTakesPawn: ask('8/3k1p1p/5Rp1/8/5P2/6PK/r6P/8 w - - 6 46', 'g3g4', 'h7h5', 'f6f7'),
  castle: ask('r1bqk2r/ppp2ppp/2n5/3n4/2BP4/5N2/PP1N1PPP/R2QK2R w KQkq - 0 10', 'd1c2', 'd5b6', 'e1g1'),
  queenTakesKnight: ask('r2q1rk1/pb1n1ppp/1p1p4/3Pp1N1/4P3/3B4/PP3PPP/R2Q1RK1 b - - 0 13', 'a7a5', 'g5f3', 'd8g5'),
  otherKnight: ask('r1bqk2r/pppp1ppp/2n2n2/8/2BPP3/5N2/PP1b1PPP/RN1QK2R w KQkq - 0 8', 'f3d2', 'c6d4', 'b1d2'),
  queenTakesBishop: ask('8/6k1/8/6p1/1Np2p2/2P2P2/3Bq2P/5RK1 b - - 3 47', 'g7h7', 'f1f2', 'e2d2'),
  queenTakesQueen: ask('r5k1/ppq3pp/2n1r3/8/5Q2/P1N5/1P4PP/5R1K w - - 0 26', 'f1g1', 'c7f4', 'f4c7'),
  queenTakesRook: ask('7r/4krQp/1b2pp2/8/2P5/3P2P1/7P/7K w - - 0 40', 'g7h6', 'h8d8', 'g7h8'),
  pawnTakesPawn: ask('r1bqk2r/pppp1ppp/2n2n2/2b5/2BpP3/2P2N2/PP3PPP/RNBQK2R w KQkq - 0 6', 'e1g1', 'f6e4', 'c3d4'),
  rookTakesEdgePawn: ask('4k3/5R1p/6p1/8/5P2/6PK/r6P/8 w - - 1 47', 'f7c7', 'h7h5', 'f7h7'),
  pawnE6: ask('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1', 'c7c5', 'b1c3', 'e7e6'),
  kingTakesQueen: ask('8/5k2/8/p7/5q2/1P2PKP1/8/8 w - - 0 50', 'f3e2', 'f4g3', 'f3f4'),
  knightTakesKnight: ask('6rk/r6n/p3p3/1p1p1pQN/3P1R2/P1P5/1P4PP/R5K1 b - - 0 31', 'h7f6', 'g5f6', 'h7g5'),
};

it.each(['live-coaching', 'second-chance'] as const)('after a move that fails (%s), words that give a sound move away are dropped, and the app says its own', (job) => {
  const fen = 'rnbqkbnr/ppp1pppp/8/3p4/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2';
  const blunder: CoachAsk = { ...ask(fen, 'f1a6', 'b8a6', 'e4d5'), job, lesson: undefined };
  blunder.candidates = [{ uci: 'e4d5', san: 'exd5', score: { cp: 40 }, pv: ['e4d5', 'd8d5'] }, ...blunder.candidates];
  expect(said(blunder, 'Black’s knight takes your bishop on a6 for free.')).toMatchObject({ text: 'Black’s knight takes your bishop on a6 for free.', stripped: [] });
  for (const text of ['The knight takes your bishop. exd5 was better.', 'You could have taken the pawn on d5.']) expect(said(blunder, text), text).toMatchObject({ text: '' });
});

describe('what gives the kept-back move away', () => {
  it.each([
    ['g4 leaves your king open. e4 was better, it takes the centre.'],
    ['That weakens your king. Push your king’s pawn two squares to e4 instead.'],
    ['Compared with that, e4 keeps your king safe.'],
    ['Try e2-e4.'],
    ['What if your e-pawn went to e4?'],
    ['Better was ♙e4.'],
  ])('in notation, as its squares or as a piece and a square: %s', (text) => {
    expect(said(start, text)).toMatchObject({ text: LESSON_FALLBACK, stripped: ['text gives e4 away, which the Player may still find'] });
  });

  it.each([
    [lesson.pawnTakesKnight, 'Your pawn move leaves out the d5 pawn. It stands diagonally next to White’s knight on e4 and can capture it.'],
    [lesson.bishopOut, 'It is a sound move, just not the one this Lesson teaches. This Lesson wants the bishop out to f4 before the e-pawn moves.'],
    [lesson.rookTakesPawn, 'Your rook on f6 is right beside the f7 pawn, and nothing guards that pawn. Which Black pawn can your rook take now with nothing to recapture?'],
    [lesson.castle, 'Qc2 is a sound move, but your king is still on e1, so castling is still waiting.'],
    [lesson.queenTakesKnight, 'It missed the chance to win the knight on g5, and White’s best answer moves that knight to safety.'],
    [lesson.queenTakesBishop, 'Your queen on e2 stands right beside White’s bishop on d2, with nothing between them, and that bishop was the piece you could have won.'],
    [lesson.queenTakesRook, 'Your queen on g7 could have taken the rook on h8, and nothing guards that rook.'],
    [lesson.otherKnight, 'Taking with the other knight, Nbd2, was better.'],
    [lesson.knightTakesKnight, 'What if your knight went to g5 instead?'],
    [lesson.knightTakesKnight, 'Besser wäre Sg5 gewesen.'],
  ])('by what it takes, in other words, or in another language', (a, text) => {
    expect(said(a, text).text, text).toBe(LESSON_FALLBACK);
  });
});

describe('what goes through', () => {
  it.each([
    [start, 'After g4, Black’s best reply is e5. What do you think that pawn prepares?'],
    [start, 'Your pawn on g4 leaves the squares around your king open.'],
    [lesson.pawnTakesKnight, 'White’s best answer is Nc3, and the knight on e4 gets away.'],
    [lesson.queenTakesKnight, 'a5 misses a chance to win a knight. Look again at every check, capture and threat you have.'],
    [lesson.otherKnight, 'The piece you’re asking about is the knight on f3. It took Black’s bishop on d2, which was giving check to your king on e1, so taking it was an answer to the check. Black’s knight on c6 can then take the d4 pawn with Nxd4.'],
    [lesson.knightTakesKnight, 'Nf6 puts the knight on a square nobody defends. White’s queen on g5 and knight on h5 both attack f6, so the knight is simply lost.'],
    [lesson.queenTakesQueen, 'Once it leaves, nothing defends the queen, and Black’s queen on c7 can take it along the open diagonal with Qxf4.'],
    [lesson.pawnTakesPawn, 'The bishop on c4 aims at f7, and the pawns on c3 and d4 strike at the centre, so that plan needs the e4 pawn to be safe.'],
    [lesson.rookTakesEdgePawn, 'Rc7 takes the rook off f7 to a square where its only target is the h7 pawn. Black answers h5.'],
    [lesson.pawnE6, 'Looking at the board, which part of White’s pawn chain do you think your pawn should aim at first?'],
    [lesson.kingTakesQueen, 'There are three ways out: move the king to safety, block the attacking line, or capture the attacking piece. What was my king protecting?'],
    [lesson.castle, 'Qc2 guards your bishop on c4. Black’s best answer is Nb6, which moves that knight off d5.'],
  ])('true words that name no kept-back move', (a, text) => {
    expect(said(a, text)).toMatchObject({ text, stripped: [] });
  });

  it('a move both sides can play, where the brief says the opponent plays it', () => {
    // Both sides have an Nxe4 square to land on: White's reply takes there, and Black's pawn could have.
    const a = ask('rnbqkb1r/pp3ppp/2p1pn2/3p4/3PP3/3B1N2/PPP2PPP/RNBQK2R b KQkq - 0 6', 'f6e4', 'd3e4', 'd5e4');
    const text = 'Your knight takes the pawn on e4, and White’s bishop takes back with Bxe4.';
    expect(said(a, text).text).toBe(text);
    expect(said(a, 'dxe4 was better.').text).toBe(LESSON_FALLBACK);
  });

  it('a sound move the Player asked about, which the brief then holds', () => {
    const a = { ...start, question: 'what about e4?', asked: [{ uci: 'e2e4', san: 'e4', score: { cp: 100 }, pv: ['e2e4'] }] };
    expect(said(a, 'e4 is a sound move here.').text).toBe('e4 is a sound move here.');
  });

  it('anything once the answer is out, and in every other job', () => {
    const found = { ...start, lesson: { ...start.lesson!, isLessonMove: true } };
    expect(keptBack(found)).toEqual([]);
    expect(keptBack({ ...start, job: 'why' })).toEqual([]);
    expect(said(found, 'e4 is the Lesson’s move.').text).toBe('e4 is the Lesson’s move.');
  });
});

it('the brief never holds the Lesson’s move sent for this check', () => {
  expect(JSON.stringify(buildBrief({ ask: lesson.bishopOut, profile }))).not.toMatch(/c1f4|Bf4|"answer"/);
});
