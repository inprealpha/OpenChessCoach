import { describe, expect, it } from 'vitest';
import { gradeMove, isSoundGrade } from '@chess-coach/shared/grader';
import type { GradedMove } from '@chess-coach/shared/analysis';
import { otherSide, playLine, playUci, turnOf } from '@chess-coach/shared/chess';
import type { Score } from '@chess-coach/shared/engine';
import { savedPoints } from '@chess-coach/shared/second-chance-why';
import { golden } from '../../shared/test/golden.ts';
import { whatIsLeft } from '../src/lib/wrong-try.ts';
import { explainMove } from '../src/score/explain-move.ts';
import { comesLater, namesChance, ownMove, whatItAllows, saysOfTaking, whatWasExpected, whyNotTaken, whyRight, whyWrong, wouldStand } from '../src/score/reasons.ts';
import { withoutLines } from '@chess-coach/shared/kept-back';

// Positions, moves, lines and scores from real games, as the Engine gave them.
function played(fen: string, uci: string, playedScore: Score, best: Score): GradedMove {
  const move = playUci(fen, uci)!;
  return { ...move, ply: 1, side: turnOf(fen), candidates: [], playedScore, ...gradeMove({ best, played: playedScore, isTopMove: false, givesMate: false, ending: undefined }) };
}

it('says what a check wins, not that it is a check', () => {
  const m = played('rnb1kb1r/ppp1pppp/8/3q4/8/8/PPPP1PPP/R1BQKBNR w KQkq - 0 5', 'b2b3', { cp: -400 }, { cp: 20 });
  expect(whyWrong(m, ['d5e5', 'g1e2', 'e5a1'])).toEqual({
    why: ['Black plays Qe5+, which attacks two pieces at once: White’s king on e1 and White’s rook on a1.', 'White loses a rook (5… Qe5+ 6. Ne2 Qxa1).'],
    cost: 'White loses a rook (5… Qe5+ 6. Ne2 Qxa1).',
    now: 'White went from level to losing.',
    plies: 4,
  });
});

// "Threatening to take the queen" was read as a queen that simply moves away.
describe('a piece that can’t get away', () => {
  const replyTo = (fen: string, uci: string, replies: string[], threat?: { pv: string[]; score: Score }) =>
    whyWrong(played(fen, uci, { cp: -200 }, { cp: 350 }), replies, null, threat ? { threat: { at: 0, ...threat } } : {}).why[0];

  it('is trapped where every square it can go to loses it', () => {
    const fen = 'rn3rk1/p3ppbp/2p2np1/1p3b2/3qpP2/1BN5/PPPBQ1PP/2KR2NR b - - 1 11';
    const threat = { pv: ['e3d4', 'b4c3', 'h2h3', 'f6d5', 'd4g7', 'g8g7'], score: { cp: 406 } };
    expect(replyTo(fen, 'b5b4', ['d2e3', 'd4e3', 'e2e3', 'b4c3', 'b2c3'], threat)).toBe('White plays Be3, which traps Black’s queen on d4.');
    // Without the pawn on f4 it can go to e5.
    const open = fen.replace('3qpP2', '3qp3');
    expect(replyTo(open, 'b5b4', ['d2e3', 'd4e3', 'e2e3', 'b4c3', 'b2c3'], threat)).toBe('White plays Be3, threatening to take the queen with Bxd4.');
  });

  it('is told by what the threat wins where that isn’t a queen left standing', () => {
    const threat = { pv: ['d1d6', 'f6d6', 'c5d6', 'e8e6', 'c4d4', 'b7b5', 'd4b2', 'e6d6', 'g1f1', 'g7g6', 'b2g7', 'a8e8', 'g7f7', 'e8e7', 'f7g8'], score: { cp: 480} };
    expect(replyTo('r6r/pp1k1ppp/2pb1q2/2P5/8/5P1P/PpP1QP2/1R1R2K1 b - - 0 17', 'h8e8', ['e2c4', 'e8e6', 'c4g4', 'a8d8', 'd1d6', 'd7c8', 'c2c4', 'd8d6', 'c5d6', 'h7h5', 'g4h5', 'e6d6', 'h5g4', 'd6e6', 'h3h4', 'a7a5', 'g1f1'], threat)).toBe('White plays Qc4, threatening Rxd6+, which wins a queen for a rook.');
  });

  it('is pinned to its king by the piece that moved', () => {
    const fen = 'r1bqkbnr/pp1p1ppp/2n5/4p3/2P2P2/2Q5/PP2P1PP/RNB1KBNR b KQkq f3 0 5';
    expect(whyRight(fen, 'f8b4', ['f4e5', 'd7d6', 'e5d6', 'b4c3', 'b1c3'], { cp: 482 }).why[0]).toBe('Bb4 pins White’s queen on c3.');
  });

  it('was pinned before, where a pawn or another piece attacks it', () => {
    const wins = ['h2h4', 'd8d1', 'h1h2', 'e5d3', 'h4g5'];
    expect(replyTo('5rk1/8/4pp2/4n1n1/8/5NR1/5PPP/7K b - - 1 31', 'f8d8', wins)).toBe('White plays h4, which attacks Black’s pinned knight on g5.');
  });
});

const queen = '8/8/8/1P5Q/K3rb2/3k4/8/8 w - - 1 54';

// "…pins to its own king and takes the pawn" read as if the rook took it.
it('says a pin last, so that nothing after it reads as done by the piece that pins', () => {
  const fen = '3k3r/1p1bb1pp/4p3/8/p1pN4/3R4/3K1PPP/1R6 w - - 0 24';
  expect(whyRight(fen, 'd4e6', ['d8c8', 'd3c3', 'b7b5'], { cp: 100 }).why[0]).toBe('Nxe6+ takes Black’s pawn on e6 and can’t be taken by Black’s bishop on d7, which White’s rook on d3 pins to its own king.');
});

// "After Rf4+, you went from better to level" was read as their own move, and they hadn't played it.
it('says where a move nobody played would leave them', () => {
  expect(wouldStand(played(queen, 'a4a3', { cp: -20 }, { cp: 272 }))).toBe('White would only be level.');
  expect(wouldStand(played(queen, 'a4a3', { cp: -800 }, { cp: 272 }))).toBe('White would be losing.');
});

it('gives no reason when the line shows none, and still says what the move cost', () => {
  expect(whyWrong(played(queen, 'a4a3', { cp: -20 }, { cp: 272 }), [])).toMatchObject({ why: [], now: 'White went from better to level.' });
});

it('does not call a pawn a piece', () => {
  const m = played('r1b1k1nr/ppp3pp/2np4/2q5/4P3/2N1BN2/PP3PPP/R4RK1 b - - 1 11', 'c6d4', { cp: 150 }, { cp: 500 });
  expect(whyWrong(m, ['e3d4', 'c5h5', 'd4g7']).why[0]).toBe('White plays Bxd4, which takes Black’s knight on d4 and attacks Black’s queen on c5 and Black’s pawn on g7.');
});

it('names a draw by stalemate', () => {
  const m = played('7k/8/5K2/8/8/8/8/6Q1 w - - 0 1', 'g1g6', { cp: 0 }, { mate: 1 });
  expect(whyWrong(m, [])).toMatchObject({ why: ['Qg6 is stalemate: Black has no legal move, so the game is a draw.', 'Before a move that isn’t check, make sure Black still has a move.'], now: 'White went from winning to level.' });
});

it('names a draw by repetition, whoever repeats, and before the mate that was there', () => {
  const m = played('7k/8/5K2/8/8/8/8/6Q1 w - - 0 1', 'g1h1', { cp: 0 }, { mate: 6 });
  const best = { uci: 'g1g7', san: 'Qg7#', score: { mate: 6 }, pv: ['g1g7'] };
  const fails = (repeats: string) => explainMove([{ ...m, candidates: [best], repeats }], 1)?.fails;
  expect(fails('g1h1')).toBe('Qh1+ repeats the position a third time, which is a draw.');
  expect(fails('h8g8')).toBe('Qh1+ lets Black repeat the position a third time with Kg8, which is a draw.');
  // The same for a stalemate.
  const s = played('7k/8/5K2/8/8/8/8/6Q1 w - - 0 1', 'g1g6', { cp: 0 }, { mate: 6 });
  const says = (reader: 'white' | 'black') => explainMove([{ ...s, candidates: [best] }], 1, undefined, reader)?.fails;
  expect(says('white')).toBe('Qg6 is stalemate: Black has no legal move, so the game is a draw. Before a move that isn’t check, make sure Black still has a move.');
  // The opponent's slip is no lesson for the Player: "make sure you still have a move" was said to somebody who had just been let off.
  expect(says('black')).toBe('Qg6 is stalemate: Black has no legal move, so the game is a draw.');
});

it('says that checks save the game only when the Engine calls it even, and never that they go on for ever', () => {
  const checks = ['f4d6', 'a3b3', 'e4b4', 'b3a2', 'b4a4', 'a2b1', 'a4b4', 'b1a1', 'b4a4'];
  const draw = 'Black can chase the king with checks, starting with Bd6+, and gets at least a draw.';
  expect(whyWrong(played(queen, 'a4a3', { cp: 0 }, { cp: 272 }), checks).why).toEqual([draw]);
  expect(whyWrong(played(queen, 'a4a3', { cp: -60 }, { cp: 272 }), checks).why).toEqual([]);
  expect(whyWrong(played(queen, 'a4a3', { cp: 0 }, { cp: 272 }), checks.slice(0, 3)).why).toEqual([]);
});

it('never says a side got worse off when it is level', () => {
  const m = played('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', 'g2g4', { cp: -45 }, { cp: 45 });
  expect(whyWrong(m, ['d7d5']).now).toBe('The game is still about level, but a small edge went from White to Black.');
});

it('does not make a win let go sound like a gain', () => {
  const m = played('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', 'g2g4', { cp: 90 }, { cp: 400 });
  expect(whyWrong(m, ['d7d5']).now).toBe('White is still better, but no longer winning.');
});

it('says what a good move does, and only what it gains', () => {
  expect(whyRight('8/1kp5/1p1p1R2/8/3BP1K1/6R1/1P4N1/5q2 b - - 10 40', 'f1d1', ['g4g5', 'd1d4'], { cp: -200 })).toEqual({
    why: ['Qd1+ attacks two pieces at once: White’s king on g4 and White’s bishop on d4.', 'Black wins a bishop (40… Qd1+ 41. Kg5 Qxd4).'],
    now: 'Black is still worse, but loses no more ground.',
    plies: 3,
  });
  expect(whyRight('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', 'e2e4', ['e7e5'], { cp: 30 })).toEqual({ why: [], now: 'The game stays level.', plies: 2 });
  expect(whyRight('2k5/2r4Q/pp1p3p/2P1p2n/4P3/2PP2P1/P2B3q/2KR1R2 w - - 3 31', 'h7g8', ['c8b7', 'g8d5'], { mate: 8 }).why).toEqual(['Qg8+ starts a forced checkmate.']);
  expect(whyRight('6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1', 'a1a8', [], { mate: 1 })).toEqual({ why: ['Ra8# is checkmate.'], now: '', plies: 1 });
});

it('leaves an even trade alone, and says a chance was missed when one was', () => {
  const m = played('4r1k1/1bprbppn/p6p/2p1B3/2P5/1P2RN2/P2N1PPP/3R2K1 b - - 4 19', 'e7g5', { cp: 30 }, { cp: 211 });
  const line = ['f3g5', 'h6g5', 'e5c3', 'e8e3', 'f2e3', 'g5g4', 'd1e1'];
  // Nxg5 is taken back: no piece is lost, and the line doesn't stop between the captures.
  expect(whyWrong(m, line)).toEqual({ why: [], now: 'Black went from better to level.', plies: 6 });
  expect(whyWrong(m, line, 'material').why).toEqual(['Bg5 misses a chance to win something.']);
  expect(whyWrong(m, line, 'mate').why).toEqual(['Bg5 misses a forced mate.']);
});

it('says what the missed chance was, where the better move may be named', () => {
  const why = (fen: string, uci: string, reply: string, pv: string[], score: { cp: number } | { mate: number }, answer: 'named' | 'shown' = 'named') => {
    const m = played(fen, uci, { cp: 0 }, score);
    const best = playLine(fen, pv)[0]!;
    return whyWrong({ ...m, candidates: [{ uci: best.uci, san: best.san, pv, score }] }, [reply], 'mate' in score ? 'mate' : 'material', {}, answer).why;
  };
  expect(why('6k1/5ppp/8/8/3n4/8/5PPP/3R2K1 w - - 0 1', 'h2h3', 'd4e6', ['d1d4', 'h7h6', 'h2h3'], { cp: 900 })).toEqual(['h3 misses Rxd4, which wins a knight.']);
  expect(why('6k1/5ppp/8/8/8/n7/5PPP/3R2K1 w - - 0 1', 'h2h3', 'h7h6', ['d1d8'], { mate: 1 })).toEqual(['h3 misses checkmate with Rd8.']);
  // Won a few moves on, after quiet ones.
  expect(why('r1b1k2r/2p2pp1/p3qn1p/npb5/4P3/3B1N1P/PPPPQ1P1/RNB1K2R b KQkq - 2 13', 'c5a7', 'e4e5', ['f6h5', 'f3d4', 'e6e5', 'd4f3', 'e5e7', 'e1d1', 'h5g3', 'e2e1', 'g3h1', 'e1h1', 'e8g8', 'h1e1', 'a5c4'], { cp: 233 })).toEqual(["Ba7 misses Nh5, which in the Engine’s line wins a rook for a knight a few moves on."]);
  // The screen has just said what the best move gives.
  expect(why('6k1/5ppp/8/8/3n4/8/5PPP/3R2K1 w - - 0 1', 'h2h3', 'd4e6', ['d1d4', 'h7h6', 'h2h3'], { cp: 900 }, 'shown')).toEqual(['h3 misses that chance.']);
  expect(why('6k1/5ppp/8/8/8/n7/5PPP/3R2K1 w - - 0 1', 'h2h3', 'h7h6', ['d1d8'], { mate: 1 }, 'shown')).toEqual(['h3 misses that mate.']);
});

it('says who takes back after a capture, so a trade never reads as a piece won', () => {
  const rooks = whyRight('r3r1k1/bp3ppp/p5n1/3n1N2/PP6/5N1P/3B1PP1/R3R1K1 b - - 0 23', 'e8e1', ['a1e1', 'a8d8', 'h3h4', 'f7f6'], { cp: 0 });
  expect(rooks.why).toEqual(['Rxe1+ takes White’s rook on e1, and White’s rook on a1 takes back the rook: an even trade.']);
  // What else the capture does comes first, so it isn't read as what the other side's capture does.
  const m = played('r1b2rk1/pp3ppp/3p1n2/2pNq3/2B5/5QP1/PPP2P1P/R4RK1 b - - 2 16', 'c8g4', { cp: -300 }, { cp: 0 });
  expect(whyWrong(m, ['d5f6', 'e5f6', 'f3g4', 'f6b2', 'a1b1']).why[0]).toBe('White plays Nxf6+, which attacks Black’s undefended bishop on g4 and takes Black’s knight on f6, and Black’s queen on e5 takes back the knight.');
});

it('names the two pieces of a fork, and leaves out the pawns beside a piece', () => {
  const fork = played('rn1qk2r/pppb1ppp/4p3/3p4/3Pn3/2P2N2/P1P2PPP/R1BQKB1R w KQkq - 0 8', 'a1b1', { cp: -200 }, { cp: 0 });
  expect(whyWrong(fork, ['e4c3', 'd1d3', 'c3b1', 'c2c4', 'c7c5', 'd3b1']).why[0]).toBe('Black plays Nxc3, which takes White’s pawn on c3 and attacks two pieces at once: White’s rook on b1 and White’s queen on d1.');
  const pawns = played('5r2/ppkn3p/2p1Qr1B/4pn2/2Bq4/3P4/PPP2PPP/R3K2R w KQ - 0 17', 'h6e3', { cp: -900 }, { cp: 0 });
  expect(whyWrong(pawns, ['f5e3', 'a1d1', 'e3c2', 'e1d2', 'f6e6']).why).toEqual(['White loses a bishop (17… Nxe3).']);
});

it('says what a piece is given up for, unless the count says it', () => {
  const fen = 'r3r2k/p5p1/1p4pp/1P2N3/1B3PP1/4PR1P/P4K2/2n5 b - - 1 30';
  expect(whyRight(fen, 'e8e5', ['f4e5', 'c1d3', 'f2e2', 'd3b4', 'f3f7', 'b4a2'], { cp: 60 }).why).toEqual(['If White takes the rook, Nd3+ attacks two pieces at once: White’s king on f2 and White’s bishop on b4.']);
  // Taken back on the same square, it is only a trade on offer.
  expect(whyRight(fen, 'e8e5', ['f4e5', 'a8e8', 'f3f7'], { cp: 60 }).why.join()).not.toMatch(/^If /);
});

it('says when the move that failed is the best line’s next move', () => {
  const m = played('rn1q1b1r/1bp1k1p1/p2pp2p/7Q/Np1Pn3/3BB3/PPP2PPP/R3K2R w KQ - 2 13', 'h5h4', { cp: -100 }, { cp: 100 });
  expect(comesLater(m, ['d3e4', 'b7e4', 'h5h4', 'e7d7', 'h4e4'])).toBe('In the best line, Qh4+ comes a move later.');
  expect(comesLater(m, ['d3e4', 'b7e4', 'h5g4', 'e7d7'])).toBeUndefined();
});

it('says what the mistake stopped guarding, and lets a mate speak for itself', () => {
  const loose = played('6k1/5ppp/8/8/8/3n4/1B1Q1PPP/6K1 w - - 0 1', 'd2e3', { cp: -100 }, { cp: 800 });
  expect(whyWrong(loose, ['d3b2']).why[0]).toBe('Qe3 stops guarding the bishop on b2, so Black’s knight can take it.');
  // The king takes it in the line, although the rook could too.
  const pawn = played('8/RP6/2k5/6p1/prp5/7P/5PPK/8 w - - 1 45', 'a7a5', { cp: -400 }, { cp: 500 });
  expect(whyWrong(pawn, ['c6b7']).why[0]).toBe('Ra5 stops guarding the pawn on b7, so Black’s king can take it.');
  const mated = played('6k1/8/8/8/8/6q1/8/R6K w - - 0 1', 'a1a2', { mate: -1 }, { cp: -500 });
  expect(whyWrong(mated, ['g3e1'])).toMatchObject({ why: [expect.stringMatching(/checkmate|mates/)], now: '' });
});

it('says what a quiet reply threatens', () => {
  const m = played('r1bqkb1r/ppp2ppp/5n2/3PN3/2Bn4/8/PPPP1PPP/RNBQK2R b KQkq - 0 6', 'f6d5', { cp: -164 }, { cp: 10 });
  const line = ['c2c3', 'd4c6', 'e5c6', 'b7c6', 'e1g1'];
  const threat = { at: 0, pv: ['c3d4', 'f8d6', 'c4d5'], score: { cp: 430 } };
  expect(whyWrong(m, line).why).toEqual([]);
  expect(whyWrong(m, line, null, { threat }).why).toEqual(['White plays c3, which costs Black a move to save the knight on d4.']);
  // A better move that won something says more than a threat the Player can still answer.
  expect(whyWrong({ ...m, playedScore: { cp: 20 } }, line, 'material', { threat }).why).toEqual(['Nxd5 misses a chance to win something.']);
});

it('says that a piece is won only where the line wins it, and otherwise what the threat costs', () => {
  const reply = (fen: string, uci: string, line: string, pv: string) => whyWrong(played(fen, uci, { cp: 50 }, { cp: 540 }), line.split(' '), null, { threat: { at: 0, pv: pv.split(' '), score: { cp: 296 } } }).why;
  const bishop = '4k3/pp4p1/5p1p/8/8/8/3B1PPP/4K3 w - - 0 1';
  // 1… g5 2. Bg3: the bishop steps back, and nothing goes.
  expect(reply(bishop, 'd2f4', 'g7g5 f4g3 h6h5 h2h3 e8f7 e1d2', 'g5f4')).toEqual(['Black plays g5, which costs White a move to save the bishop on f4.']);
  // 49… Kf7 50. Rh6 Kg7 51. Rxh5 Bxh5: the rook moves, and goes all the same.
  const rook = '8/8/4kpR1/3p1p1p/1K1P1P1P/6P1/4b3/8 w - - 7 49';
  expect(reply(rook, 'b4c5', 'e6f7 g6h6 f7g7 h6h5 e2h5 c5d5 h5f7 d5c6 g7f8', 'f7g6 c5d6 g6f7')).toEqual(['Black plays Kf7, threatening Kxg6, which wins a rook.']);
});

it('doesn’t call a queen won that is only attacked', () => {
  const m = played('4k3/8/2n5/8/8/1Q6/P6P/4K3 w - - 0 1', 'h2h3', { cp: 300 }, { cp: 600 });
  const line = ['c6d4', 'b3b4', 'd4c2'];
  expect(whyWrong(m, line, null, { threat: { at: 0, pv: ['d4b3', 'a2b3'], score: { cp: 0 } } }).why.join(' ')).not.toMatch(/wins a queen/);
});

it('says what a threat after a forced exchange is, with the moves to it', () => {
  const m = played('r1b2rk1/pp2npp1/nbp1p1q1/6Pp/4PB1P/1NPB2N1/PP1Q4/2KR3R b - - 3 16', 'a6c5', { cp: -202 }, { cp: -36 });
  const threat = { at: 2, pv: ['d3g6', 'f7g6', 'c3c4'], score: { cp: 452 } };
  expect(whyWrong(m, ['b3c5', 'b6c5', 'e4e5', 'e7f5'], null, { threat }).why).toEqual(['After 17. Nxc5 Bxc5, White plays e5, threatening to take the queen with Bxg6.']);
});

it('says what goes a few moves on, as the Engine\'s line, and shows the line that far', () => {
  const m = played('r4rk1/pp4pp/n1p5/4bP1n/2b5/P1N2PP1/1P2N1BP/R1B1R1K1 b - - 0 18', 'f8f5', { cp: -201 }, { cp: -36 });
  const line = ['g3g4', 'f5f8', 'g4h5', 'a6c5', 'c1e3', 'c5d3', 'e1d1', 'd3b2', 'd1d7'];
  const { why, plies } = whyWrong(m, line, null, { wins: { from: 2, to: 3 } });
  expect(why).toEqual(['White plays g4, which attacks two pieces at once: Black’s rook on f5 and Black’s knight on h5.', 'If both sides play well, Black loses a knight after 20. gxh5.']);
  expect(plies).toBeGreaterThanOrEqual(4);
});

it('says which threat a sound move stops, and which one it makes', () => {
  const stops = { pv: ['d4b5'], score: { cp: 511 } };
  expect(whyRight('r1r3k1/5ppp/4p3/1RN5/3n1P2/8/6PP/2R3K1 w - - 1 28', 'b5b2', ['h7h5'], { cp: -107 }, { stops }).why)
    .toEqual(['Rb2 stops Black’s threat of Nxb5, which would win a rook.']);
  const threat = { at: 0, pv: ['g6g7'], score: { mate: 1 } };
  expect(whyRight('r6k/pppR2b1/4Q3/8/2P2P2/nP6/P4qPP/2K4R w - - 1 26', 'e6g6', ['f2b2'], { cp: 156 }, { stops: { pv: ['f2c2'], score: { mate: 1 } }, threat }).why)
    .toEqual(['Qg6 stops Black’s threat of checkmate with Qc2.', 'It also threatens checkmate with Qxg7.']);
});

it('says nothing of what a piece threatened that the move takes', () => {
  const stops = { pv: ['h5f7'], score: { mate: 1 } };
  expect(whyRight('r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 4 4', 'f6h5', ['g1f3'], { cp: 900 }, { stops }).why.join(' '))
    .toBe('Nxh5 takes White’s queen on h5, and nothing can take back.');
});

it('points at "that chance" only where one has been named', () => {
  expect(namesChance(['Bxf3 takes the rook on f3, and wins a rook.'])).toBe(true);
  expect(namesChance(['Rd8 is checkmate.'])).toBe(true);
  expect(namesChance(['You are still better.'])).toBe(false);
});

it('doesn’t say "worse" of somebody who was winning: the percentages beside it are still about even', () => {
  // 34. Ne7+, by somebody rated 1160: 74 to 54%.
  const m = played('8/r7/2pp2k1/p2Np1r1/PpB1P3/1P1P2Pp/7P/5RK1 w - - 0 34', 'd5e7', { cp: -94 }, { cp: 397 });
  expect(whyWrong(m, ['a7e7', 'f1f8']).now).toBe('White is no longer winning.');
});

it('calls a threat stopped only where the move is gone', () => {
  // 10… h6 11. exd6 is still there, and now a trade: Black takes the knight on g5.
  const stops = { pv: ['e5d6', 'g8f6'], score: { cp: 400 } };
  expect(whyRight('r1bqk1nr/pppp1ppp/1b1n4/4P1N1/3P4/2P5/PP4PP/RNBQ1RK1 b kq - 0 10', 'h7h6', ['d1g4', 'h6g5', 'c1g5'], { cp: 2 }, { stops }).why)
    .toEqual(['h6 attacks White’s knight on g5.', 'h6 means that White’s exd6 would no longer win a knight.']);
});

/** One graded move of a Review, with the Engine's line that answers it as the next position's best. */
function reviewed(fen: string, uci: string, after: number, replies: string[], best: { pv: string[]; cp: number }) {
  const [move, reply] = playLine(fen, [uci, replies[0]!]);
  const side = turnOf(fen);
  const line = (pv: string[], cp: number, from: string) => [{ uci: pv[0]!, san: playUci(from, pv[0]!)!.san, pv, score: { cp } }];
  const m: GradedMove = {
    ...move!, ply: 1, side, candidates: line(best.pv, best.cp, fen), playedScore: { cp: after },
    ...gradeMove({ best: { cp: best.cp }, played: { cp: after }, isTopMove: false, givesMate: false, ending: undefined }),
  };
  return [m, { ...reply!, ply: 2, side: otherSide(side), candidates: line(replies, -after, m.fenAfter), playedScore: { cp: -after }, winLoss: 0, grade: 'Best' }] satisfies GradedMove[];
}

// 25. Bg3 leaves the knight on c3; 25. Ne4 deals with …Nxf2+.
const knight = reviewed('r5k1/1p2ppbp/2p3p1/8/6n1/PBN5/2P2B1P/3R3K w - - 5 25', 'f2g3', -355, ['g7c3', 'd1d7', 'c3f6', 'g3f4', 'a8a3', 'd7b7'],
  { pv: ['c3e4', 'g4f2', 'e4f2', 'e7e6', 'd1d7', 'a8a3', 'f2e4'], cp: 51 });

it('counts a piece given up on the way to the one that goes later', () => {
  // 13. Bxf7+ Qxf7 14. Ng6 Ng4 15. Nxh8: the bishop is part of the price.
  expect(whyRight('r3kb1r/3bqpp1/2p2n1p/pp2p3/2B1P2N/2N3Q1/PPP2PPP/2KR3R w kq b6 0 13', 'c4f7', ['e7f7', 'h4g6', 'f6g4', 'g6h8', 'f7f2', 'g3d3', 'f2e3', 'd3e3', 'g4e3', 'd1d3', 'e3g2'], { cp: 140 }, { wins: { from: 4, to: 6 } }).why.at(-1)).toBe('If both sides play well, White wins a rook for a bishop with 15. Nxh8.');
});

it('says why a piece that could be taken back is lost', () => {
  // 34. Rxf5 Kxf5 is no trade: the a-pawn runs.
  const rook = reviewed('5r2/8/6k1/1R5p/P7/2P5/6PK/8 b - - 0 33', 'f8f5', -682, ['b5f5', 'h5h4', 'h2h3', 'g6h6', 'h3h4', 'h6g6'], { pv: ['f8f4', 'a4a5', 'f4h4', 'h2g1', 'h4c4'], cp: -315 });
  expect(explainMove(rook, 1)!.fails).toBe('Black loses a rook (34. Rxf5). Taking back is no better.');
  // Past the reply it names the square, and goes with the moves that show it.
  const gxf4 = played('r1bk3r/ppp1n1b1/4p2p/4n1p1/5p2/5NPP/PPP2P1B/RN2KB1R w KQ - 0 14', 'g3f4', { cp: -500 }, { cp: 0 });
  const fork = whyWrong(gxf4, ['e5f3', 'e1e2', 'f3h2', 'f1g2', 'g5f4', 'b1c3']).why.join(' ');
  expect(fork).toMatch(/ \(14… Nxf3\+ 15\. Ke2 Nxh2\)\. Taking back on h2 is no better\.$/);
  expect(withoutLines(fork)).not.toContain('Taking back');
  // 16… Qxd2 17. bxc4: only Black could take back there.
  const queens = played('r4rk1/pp4p1/2n1pn1p/q2p4/N1pP4/4P1P1/PP1Q1PBP/R3R1K1 w - - 1 16', 'b2b3', { cp: -900 }, { cp: 180 });
  expect(whyWrong(queens, 'a5d2 b3c4 b7b6 c4d5 e6d5 e1c1 c6a5 a2a3 g8h8 c1c7 a5c4 a1b1'.split(' ')).why.join(' ')).toMatch(/^The queen on d2 was already under attack.* loses a queen[^.(]*\.$/);
});

it('names what a threat takes for certain, not what else goes in the line', () => {
  // 7… Qe7 8. Be2 Nxh1: the threat is Qxe5+, and what goes after it is up to White.
  const threat = { at: 0, pv: ['e7e5', 'f1e2', 'f2h1', 'd2d4', 'e5g3', 'f3g3', 'h1g3', 'e2d3', 'g3h5'], score: { cp: 590 } };
  expect(whyRight('rnbqk2r/pppp1ppp/1b6/4N3/1P5P/2P2Q2/P2P1nP1/RNB1KB1R b KQkq - 1 7', 'd8e7', ['d2d4', 'f2h1', 'f1c4', 'h8f8'], { cp: 384 }, { threat }).why.at(-1)).toBe('Qe7 threatens Qxe5+, which would win a knight.');
});

it('explains a mistake in a Review from the saved lines, and says more with the desktop\'s searches', () => {
  // The pawn on a3 goes later in the line, but it isn't what the move costs.
  expect(explainMove(knight, 1)).toEqual({ fails: 'White loses a knight (25… Bxc3).', works: 'Ne4 takes the knight out of reach of Black’s bishop.' });
  const stops = { pv: ['g4f2', 'h1g1', 'f2d1', 'c3d1', 'g7d4', 'g1h1'], score: { cp: 652 } };
  expect(explainMove(knight, 1, { game: {}, best: { stops } })!.works).toBe('Ne4 means that Black’s Nxf2+ would no longer come out a rook ahead.');
  // A sound move needs no reason.
  expect(explainMove(knight, 2)).toBeUndefined();
});

it('says what the mistake itself did to a piece', () => {
  // Mistakes from Lichess games in November 2026.
  const hanging = reviewed('r1bq1rk1/pp3pp1/7p/2b1p2Q/2PpPn2/8/PP3PPP/RNBR2K1 w - - 2 15', 'g2g3', -879, ['f4h5', 'b1c3', 'c8g4', 'd1d3', 'h5f6', 'c3a4'], { pv: ['c1f4', 'f8e8', 'f4c1'], cp: -179 });
  const landed = reviewed('r2q1rk1/pp2ppbp/2n3p1/2pn2P1/2N2P2/2P4P/PP1B1P2/R2QKB1R b KQ - 0 12', 'd5f4', -302, ['d2f4', 'b7b5', 'd1d8', 'f8d8', 'f1g2', 'a8c8'], { pv: ['b7b5', 'c4e5', 'g7e5'], cp: 125 });
  const guarded = reviewed('r1bqkbnr/pp1npppp/2p5/3P4/3P1B2/8/PP2PPPP/RN1QKBNR b KQkq - 0 4', 'b7b5', -308, ['d5c6', 'd7f6', 'c6c7', 'd8d7', 'b1c3', 'a7a6'], { pv: ['c6d5', 'b1c3', 'e7e6'], cp: -76 });
  expect(explainMove(hanging, 1)!.fails).toContain('was already under attack');
  expect(explainMove(landed, 1)!.fails).toContain('puts the knight where');
  expect(explainMove(guarded, 1)!.fails).toContain('stops guarding the pawn');
});

it('never tells the same gain or loss twice', () => {
  // 11. Be3 misses the queen on e4: that Nxe4 takes it has been said.
  const queen = reviewed('4kbnr/p1pb1p1p/3p2p1/4p1N1/4q3/2P5/PP3PPP/RNBQK2R w KQk - 0 11', 'c1e3', 231, ['e4g2', 'd1f3', 'g2f3', 'g5f3'], { pv: ['g5e4', 'f7f5', 'e4g3', 'f5f4', 'g3e2'], cp: 790 });
  expect(explainMove(queen, 1)).toEqual({ fails: 'Be3 misses Nxe4, which wins a queen.', works: '' });
  // 14. Nd2 misses the bishop on b5: what is left to say is how.
  const bishop = reviewed('4kbnr/B1p2p1p/3p2p1/1b2p1N1/8/2P5/PP3P1q/RN1QKR2 w Qk - 1 14', 'b1d2', 214, ['b5f1', 'd1a4', 'e8e7', 'a4b3', 'f1c4', 'b3c4'], { pv: ['d1b3', 'f8e7', 'b3b5', 'e8f8', 'g5f3', 'h2h3'], cp: 492 });
  const missed = explainMove(bishop, 1)!;
  expect(missed.works).not.toMatch(/wins a bishop/);
  // 25. Bg3 loses the knight to Bxc3: the better move stops that, and what it costs has been said.
  const threat = explainMove(knight, 1, { game: {}, best: { stops: { pv: ['g7c3', 'd1d7'], score: { cp: 400 } } } })!;
  expect(threat).toEqual({ fails: 'White loses a knight (25… Bxc3).', works: 'Ne4 stops Black’s threat of Bxc3.' });
});

it('names the queen a mistake loses, not the bishop that goes after it', () => {
  const queenGoes = reviewed('r2b1rk1/3p1ppp/3P4/1PPb2q1/p2pN3/P2B2P1/4QP1P/R4RK1 b - - 1 23', 'g5h5', -726, ['e4f6', 'd8f6', 'e2h5', 'd5e4', 'd3e4', 'g7g6'],
    { pv: ['g5e5'], cp: -256 });
  expect(explainMove(queenGoes, 1)!.fails).toMatch(/Black loses a queen for a knight\.$/);
});

it('counts a rook given up on the way to what the line wins', () => {
  // 22… Rxc4 23. Rxc4 Ne5 24. Rfc1 Bxc4 25. Rxc4 Nxc4 26. Bxf6 Bxf6 27. Ng4 Bg7 28. dxe6 fxe6 29. Qxc4: a rook for a knight in all.
  const fen = '2r2rk1/3n1pbp/p2ppnp1/qb1P2B1/2B1P3/P5NP/4QPPN/2R2RK1 b - - 2 22';
  const line = ['c1c4', 'd7e5', 'f1c1', 'b5c4', 'c1c4', 'e5c4', 'g5f6', 'g7f6', 'h2g4', 'f6g7', 'd5e6', 'f7e6', 'e2c4', 'a5e1', 'g1h2'];
  expect(whyRight(fen, 'c8c4', line, { cp: 278 }, { wins: { from: 4, to: 9 } }).why).toEqual(['If both sides play well, Black wins a rook for a knight with 24… Bxc4.']);
});

it('claims no pawn where the other side has enough for it', () => {
  expect(whyRight('r1bqk1nr/pp2b1pp/2np1p2/2p1p3/3PP2P/2P2N2/PP1B1PP1/RN1QKB1R b KQkq - 1 7', 'c5d4', ['c3d4', 'e5d4', 'f1b5', 'c8g4', 'd1b3', 'g4f3', 'g2f3', 'f6f5', 'b1a3', 'f5e4'], { cp: -69 }).why.join(' ')).not.toContain('wins a pawn');
});

it('says how a capture that is taken back at a loss wins a pawn in the end', () => {
  // 17… Nxc3 18. Qxc3 Qxh4: the queen can take the knight, and the knight on h4 goes for it.
  const fen = 'r1b3k1/p1pp1pp1/1p1b1q1p/4r3/nP1Q3N/N1PBP3/P4PPP/2KR3R b - - 5 17';
  expect(whyRight(fen, 'a4c3', ['d4c3', 'f6h4', 'a3c4', 'e5e8', 'c4d6', 'c7d6', 'g2g3', 'h4e7'], { cp: 154 }).why).toEqual(['Nxc3 wins a pawn (17… Nxc3 18. Qxc3 Qxh4).']);
});

it('says nothing when nothing shows why a move fails', () => {
  const pawns = reviewed('8/8/5k2/7p/6PP/5K2/8/8 w - - 0 48', 'g4h5', 0, ['f6g7', 'f3e4', 'g7h6', 'e4e3'], { pv: ['g4g5', 'f6f5', 'f3e2', 'f5e6'], cp: 605 });
  expect(explainMove(pawns, 1)).toEqual({ fails: '', works: '' });
});

it('does not prefer a move for taking what the move played took as well', () => {
  const bishop = reviewed('r2qkb1r/pp3p1p/2np1pp1/2p5/2P4P/P4b2/1PQPPPP1/R1B1KB1R w KQkq - 0 9', 'e2f3', -152, ['f8g7', 'd2d3', 'c6d4', 'c2a4'],
    { pv: ['g2f3', 'f8g7', 'f1g2', 'e8g8', 'f3f4', 'c6d4', 'c2d3'], cp: -17 });
  expect(explainMove(bishop, 1)).toEqual({ fails: '', works: '' });
});

it('says that a mate too long to follow was missed, and its first move', () => {
  // 25. Qe3, from a Lichess game: 25. Bc3+ mates in 4. A move that still mates, or a shorter mate, isn't this.
  const [m] = reviewed('r1b1Q3/5pkp/p2p2p1/1p1P4/q1p5/5N1P/P2BKPP1/R7 w - - 0 25', 'e8e3', 429, ['c8b7', 'e2f1'], { pv: ['d2c3', 'f7f6', 'c3f6', 'g7h6', 'e8e3', 'h6h5', 'e3g5'], cp: 900 });
  const missed = (mate: number, playedScore: Score = { cp: 429 }) => explainMove([{ ...m!, playedScore, candidates: [{ ...m!.candidates[0]!, score: { mate } }] }], 1);
  expect(missed(4)).toEqual({ fails: 'Qe3 misses a forced checkmate that starts with Bc3+.', works: '' });
  expect(missed(4, { mate: 9 })?.fails).toBe('');
});

it('does not call an offered trade a threat', () => {
  // 14. Re1 Nxe4 15. Bxe4 Bb7: the bishops face each other, and White can take first.
  const m = played('1r1q1rk1/p1p2ppp/bp2pn2/n7/3PN3/1PP1B1P1/P4PBP/R2Q1RK1 w - - 1 14', 'f1e1', { cp: -20 }, { cp: 90 });
  const threat = { at: 2, pv: ['b7e4', 'd1c2', 'd8d5'], score: { cp: 300 } };
  expect(whyWrong(m, ['f6e4', 'g2e4', 'a6b7', 'd1c2'], null, { threat }).why).toEqual([]);
});

describe('what a Mistake allows, for Live Coaching', () => {
  // Mistakes from Lichess games: the Engine's moves in the position, the best one with its line.
  const mistake = (fen: string, uci: string, playedScore: Score, candidates: [san: string, uci: string, cp: number, pv?: string[]][]): GradedMove => ({
    ...played(fen, uci, playedScore, { cp: candidates[0]![2] }),
    candidates: candidates.map(([san, move, cp, pv = [move]]) => ({ san, uci: move, score: { cp }, pv })),
  });

  it('says what the reply threatens', () => {
    const m = mistake('r2qk2r/ppp2ppp/5n2/4p3/1PBP4/4PQ2/1P3PPP/3R1RK1 b kq - 0 14', 'e5d4', { cp: -195 }, [['e4', 'e5e4', -53, ['e5e4', 'f3f5']]]);
    const threat = { at: 0, pv: ['d4d8', 'a8d8', 'c4b5', 'c7c6', 'b5c6', 'b7c6', 'f3c6', 'd8d7'], score: { cp: 497 } };
    expect(whatItAllows(m, ['d1d4', 'd8c8', 'd4e4', 'e8f8'], { threat })).toBe('White plays Rxd4, threatening to take the queen with Rxd8+.');
  });

  it('says nothing of a chance the move missed, or of a piece that goes only much later', () => {
    const missed = mistake('r3k2r/ppp1qpbp/6p1/8/5Nn1/2n1PRP1/1B1N3P/R2Q2K1 w kq - 0 18', 'd1c1', { cp: -290 }, [['Bxc3', 'b2c3', 87, ['b2c3', 'g7c3', 'f4d5', 'e7d7', 'd5c3']]]);
    const quiet = ['e7b4', 'g1h1', 'c3e2', 'c1c7'];
    expect(whatItAllows(missed, quiet, {})).toBeUndefined();

    const later = mistake('r2qk2r/ppp3pp/4p3/3pPb2/1b1Bn3/1P6/P1P2PPP/RN1QKB1R w KQkq - 4 11', 'b1c3', { cp: -456 }, [['c3', 'c2c3', -90, ['c2c3', 'b4a5']]]);
    const line = ['e8g8', 'f2f3', 'e4c3', 'd1d2', 'c3b5', 'd2b4', 'd8h4', 'g2g3', 'b5d4', 'e1c1', 'h4g5', 'c1b1'];
    expect(whyWrong(later, line, null, { wins: { from: 8, to: 9 } }).why).toEqual(['If both sides play well, White loses a bishop after 15… Nxd4.']);
    expect(whatItAllows(later, line, { wins: { from: 8, to: 9 } })).toBeUndefined();
    expect(whatIsLeft(later, line, {})).toBe('Black’s best reply is 11… O-O. White went from worse to losing.');
  });

  it('where it allows nothing: the missed chance without the move that takes it, or else the reply, and where that leaves them', () => {
    const rook = reviewed('6k1/5ppp/8/8/3r4/8/5PPP/3R2K1 w - - 0 1', 'h2h3', 0, ['h7h6', 'd1d4'], { pv: ['d1d4', 'h7h6'], cp: 900 })[0]!;
    expect(whatIsLeft(rook, ['h7h6', 'd1d4'], {})).toBe('h3 misses a chance to win a rook. White went from winning to level.');
    // Without the moves of a Second chance's answer, only the kind of chance is known.
    expect(whyWrong({ ...rook, candidates: [] }, ['h7h6', 'd1d4'], 'material').why).toEqual(['h3 misses a chance to win something.']);
    const mates = (mate: number, pv: string[]) => ({ ...rook, candidates: [{ san: playUci(rook.fenBefore, pv[0]!)!.san, uci: pv[0]!, pv, score: { mate } }] });
    expect(whatIsLeft(mates(3, ['d1d4', 'h7h6']), ['h7h6'], {})).toBe('h3 misses a mate in 3. White went from winning to level.');
    // Too long to follow: what is won on the way is the reason.
    expect(whatIsLeft(mates(9, ['d1d4', 'h7h6']), ['h7h6'], {})).toBe('h3 misses a chance to win a rook. White went from winning to level.');
    expect(whatIsLeft(mates(9, ['d1c1', 'h7h6']), ['h7h6'], {})).toBe('Black’s best reply is 1… h6. White went from winning to level.');
  });

  it('gives a mate as the reason only when it is short enough to follow', () => {
    const m = (mate: number) => played('3r2k1/5ppp/8/8/3R4/8/5PPP/6K1 w - - 0 1', 'h2h3', { mate: -mate }, { cp: 0 });
    expect(whyWrong(m(3), ['d8d4']).why).toEqual(['Black mates in 3.']);
    expect(whyWrong(m(8), ['d8d4', 'g1h2']).why).toEqual(['The rook on d4 was already under attack, and Black’s rook can take it.', 'White loses a rook.']);
    expect(whyWrong(m(8), ['h7h6', 'g1h2']).why).toEqual([]);
  });

  it('leaves the line out where it plays a sound move the Player could still choose', () => {
    // 14. gxf4 loses a bishop to a fork, and Ke2, played a move later in the line, was sound at once.
    const fork = (more: [string, string, number][]) => whatItAllows(mistake('r1bk3r/ppp1n1b1/4p2p/4n1p1/5p2/5NPP/PPP2P1B/RN2KB1R w KQ - 0 14', 'g3f4', { cp: -500 }, [['Nxe5', 'f3e5', 0], ...more]), ['e5f3', 'e1e2', 'f3h2', 'f1g2', 'g5f4', 'b1c3'], {});
    expect(fork([])).toContain('(14… Nxf3+ 15. Ke2 Nxh2)');
    expect(fork([['Ke2', 'e1e2', -10]])).not.toContain('Ke2');
    // 4. Bc4 leaves a bishop to be taken: the sentence says it all.
    const fen = 'rnbqkbnr/ppp2ppp/8/3p4/3pP3/5N2/PPP2PPP/RNBQKB1R w KQkq - 0 4';
    const line = ['d5c4', 'f3d4', 'b8c6', 'd4c6', 'd8d1', 'e1d1', 'b7c6'];
    const words = 'Bc4 puts the bishop where Black’s pawn can take it. White loses a bishop for a pawn';
    const best: [string, string, number, string[]] = ['exd5', 'e4d5', 33, ['e4d5', 'd8d5']];
    expect(whatItAllows(mistake(fen, 'f1c4', { cp: -387 }, [best]), line, {})).toBe(`${words}.`);
    // To a Player who found the reply themselves, only what it costs.
    expect(whatItAllows(mistake(fen, 'f1c4', { cp: -387 }, [best]), line, {}, true)).toBe('White loses a bishop for a pawn.');
  });

  it('says nothing where the reason itself names a sound move the Player could still choose', () => {
    // The Player’s own Qe5 was sound, and Black’s Qe5+ has its name.
    const fen = 'rnb1kb1r/ppp1pppp/8/3q3Q/8/8/PPPP1PPP/R1B1KBNR w KQkq - 0 5';
    const line = ['d5e5', 'f1e2', 'e5a1'];
    expect(whatItAllows(mistake(fen, 'b2b3', { cp: -500 }, [['Qxd5', 'h5d5', 0]]), line, {})).toMatch(/^Black plays Qe5\+/);
    expect(whatItAllows(mistake(fen, 'b2b3', { cp: -500 }, [['Qe5', 'h5e5', 0]]), line, {})).toBeUndefined();
  });

  it('says whose move it is where the opponent’s answer has the same name', () => {
    const words = 'Nxd5 stops guarding the pawn on e4, so Black’s knight can take it.';
    expect(ownMove('Nxd5', ['Nxd5', 'Nxe4'], words)).toBe(`Your own move ${words}`);
    expect(ownMove('Nxd5', ['h6', 'Nxd5+'], words)).toBe(`Your own move ${words}`);
    expect(ownMove('Nxd5', ['h6', 'Nxe4'], words)).toBe(words);
    expect(ownMove('Nxd5', [undefined, 'Nxd5'], 'White loses a pawn.')).toBe('White loses a pawn.');
  });

  it('leaves nothing but the change to say where the Player took a piece that isn’t lost for good', () => {
    const m = played('r1bq1rk1/ppp2ppp/2n5/8/1bBPp3/P4N2/1P3PPP/R1BQ1RK1 w - - 0 11', 'c4f7', { cp: -150 }, { cp: 0 });
    const found = whyWrong(m, ['f8f7', 'f3g5', 'b4d6', 'g5f7', 'g8f7']);
    expect(found.why).toEqual(['Bxf7+ puts the bishop where Black’s rook can take it.']);
    expect(found.cost).toBe('');
  });

  it('says what the Player expected the opponent to answer, next to what the Engine answers', () => {
    expect(whatWasExpected({ san: 'Nxa6', grade: 'Best' }, 'Nxa6', 'Black')).toBe('You found Black’s best answer.');
    expect(whatWasExpected({ san: 'bxa6', grade: 'Good' }, 'Nxa6', 'Black')).toBe('bxa6 is a good answer for Black too.');
    // An Inaccuracy can be to walk into mate at once, where another move holds out.
    expect(whatWasExpected({ san: 'gxh5', grade: 'Mistake' }, 'Rxh5', 'Black')).toBe('You found what Black takes. Rxh5 takes it better than gxh5.');
    for (const grade of ['Inaccuracy', 'Blunder'] as const) expect(whatWasExpected({ san: 'dxe4', grade }, 'Nxa6', 'Black')).toBe('Black has better than dxe4: Nxa6.');
  });

  it('names no sound move, on every Mistake and Blunder of the golden games', () => {
    let said = 0;
    for (const g of golden.games) {
      for (const [i, m] of g.moves.entries()) {
        const line = g.moves[i + 1]?.candidates[0]?.pv;
        if ((m.grade !== 'Mistake' && m.grade !== 'Blunder') || !line) continue;
        const text = [...[false, true].flatMap((found) => whatItAllows(m, line, savedPoints(m, line).game, found) ?? []), whatIsLeft(m, line, savedPoints(m, line).game).replace(`${m.san} `, '')].join(' ').trim();
        said++;
        const best = m.candidates[0]!;
        for (const c of m.candidates) {
          if (c.uci === m.uci || (c !== best && !isSoundGrade(gradeMove({ best: best.score, played: c.score, isTopMove: false, givesMate: false, ending: undefined }).grade))) continue;
          expect(text.replace(/ on [a-h][1-8]/g, '').split(/[^\w-]+/), `${g.site} ply ${m.ply}`).not.toContain(c.san.replace(/[+#]$/, ''));
        }
      }
    }
    expect(said).toBeGreaterThan(5);
  });
});

describe('why a piece that the better move leaves can’t just be taken', () => {
  const said = (fen: string, uci: string, playedScore: Score, best: Score, replies: string[]) => whyNotTaken({ move: played(fen, uci, playedScore, best), replies, further: {} });

  it('says the mate that taking it allows', () => {
    // After 10… Qxh4, the bishop on b4 stands where a pawn takes it.
    expect(said('r3k2r/ppp3pp/2n1p1b1/3p1p2/1b1PnB1q/2PBP2P/PP1N1P2/R2QK2R w KQkq - 0 11', 'c3b4', { mate: -1 }, { cp: -300 }, ['h4f2'])).toBe('If White’s pawn takes Black’s bishop on b4, Black can give checkmate with Qxf2#.');
  });

  it('says what the other side loses in all, with the moves that show it', () => {
    // 6… Bxd1 7. Kxd1: the queen goes for the two pieces.
    expect(said('rn1qkb1r/ppp2ppp/3p1n2/4P3/4P3/2P2b2/PP3PPP/RNBQKB1R w KQkq - 0 6', 'e5f6', { cp: -450 }, { cp: 30 }, ['f3d1', 'e1d1', 'b8d7', 'c1e3'])).toBe('If White’s pawn takes Black’s knight on f6, White loses a queen for a bishop and a knight (6… Bxd1 7. Kxd1).');
  });

  it('is left out where the Coach has just said it, in moves or in words', () => {
    // 11… Nxd4 leaves the knight on f6 to a pawn, and 12. exf6 Nxf3+ takes the queen.
    const answer = { move: played('r2q1rk1/ppp2ppp/1b1p1n2/4P1B1/2Bn4/5Q2/PP3PPP/RN2R1K1 w - - 0 12', 'e5f6', { cp: -700 }, { cp: -100 }), replies: ['d4f3', 'g2f3'], further: {} };
    expect(whyNotTaken(answer)).toContain('White loses a queen');
    expect(saysOfTaking('Nxd4 was better: your knight also attacks White\'s queen. If White takes on f6 now, you take the queen.', answer)).toBe(true);
    expect(saysOfTaking('Nxd4 was better. If the pawn takes on f6 now, you take the queen.', answer)).toBe(true);
    expect(saysOfTaking('Nxd4 was better: after exf6, Nxf3+ takes the queen.', answer)).toBe(true);
    // About this knight, but not what happens when it is taken, and about another piece.
    expect(saysOfTaking('After Bxd4, White\'s e5 pawn takes your knight on f6. Nxd4 was better: it takes the same pawn.', answer)).toBe(false);
    expect(saysOfTaking('Nxd4 was better: if White takes your knight on d4, you take back.', answer)).toBe(false);
  });

  it('says nothing where all it shows is a pawn', () => {
    expect(said('r2qk1nr/ppp2ppp/1b1p4/n2P4/1P2P3/3B1b2/P4PPP/RNBQK2R w KQkq - 0 10', 'b4a5', { cp: -500 }, { cp: -100 }, ['b6a5', 'c1d2'])).toBeUndefined();
  });
});
