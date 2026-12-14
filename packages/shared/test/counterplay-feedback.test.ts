// Public Lichess positions (CC0), plus a small castling position. Exercise
// acceptance is the caller's responsibility. These tests check the comparison.
import { describe, expect, it } from 'vitest';
import { otherSide, playLine, turnOf } from '../src/chess.ts';
import { counterplayExample, counterplaySession, type Counterplay } from '../src/counterplay.ts';
import { checkedCounterplayFeedback, counterplayFeedback, pawnAttackContrast } from '../src/counterplay-feedback.ts';
import { EngineCancelled, type AnalyseOptions, type Engine } from '../src/engine.ts';

const castle = counterplayExample('castle');
const guard = counterplayExample('guard');
const knight = counterplayExample('knight');
const unused = () => { throw new Error('unexpected search'); };

function position(fen: string, plan: string): Counterplay {
  return { ...castle, fen, startFen: fen, moves: [], side: otherSide(turnOf(fen)), ply: 2, plan };
}

function readings(move: string, best: number, forced: number, restricted = move) {
  const calls: AnalyseOptions[] = [];
  const analyse: Engine['analyse'] = async (fen, options) => {
    calls.push(options);
    const { startFen, moves } = options.history!;
    expect(playLine(startFen, moves).at(-1)?.fenAfter).toBe(fen);
    const force = !!options.searchMoves;
    return { fen, depth: 14, lines: [{ depth: 14, pv: [force ? restricted : move], score: { cp: force ? forced : best } }] };
  };
  return { calls, source: counterplaySession(analyse) };
}

describe('the same piece on both boards', () => {
  it('only suggests a protected pawn when the same piece could be recaptured there', () => {
    const compare = (card: Counterplay) => pawnAttackContrast(card, 'b7b5', 'b5c4', 'c4b5');
    expect(compare(castle)).toEqual({ piece: 'bishop', guard: 'knight', from: 'f6' });
    expect(compare(position(castle.fen.replace('5n2', '8'), 'e1g1'))).toBeUndefined();
    // The bishop on g5 pins the knight to the king on e7. It cannot recapture on d5.
    expect(compare(position('rnb4r/ppppk1pp/5n2/6B1/1bB5/2N2N2/PPP2PPP/R3K2R b KQ - 0 9', 'e1g1'))).toBeUndefined();
    // A black pawn on a6 could take the bishop after Bxb5.
    expect(compare(position(castle.fen.replace('pppp2pp/5n2', '1ppp2pp/p4n2'), 'e1g1'))).toBeUndefined();
    expect(pawnAttackContrast(castle, 'b7b5', 'b4c3', 'c4b5')).toBeUndefined();
    expect(pawnAttackContrast(castle, 'b7b5', 'b5c4', 'c4b3')).toBeUndefined();
  });

  it('uses the actual submitted setup, reply and repair without searching', async () => {
    const card = position('r1b1kbnr/pppp1ppp/2n2q2/4p3/2BPP3/5N2/PPP2PPP/RNBQK2R b KQkq - 0 4', 'b1c3');
    expect(counterplayFeedback(card, 'e5d4', 'd4c3', 'e1g1')).toEqual({
      planSquare: 'c3', repairSquare: 'b1', continuation: [],
      caption: 'O-O leaves your knight on b1. It cannot be taken on the next move.',
    });
    expect(await checkedCounterplayFeedback(card, 'd7d5', 'd5c4', 'e4d5', unused)).toEqual({
      planSquare: 'c4', repairSquare: 'c4', continuation: [],
      caption: 'exd5 takes the pawn that captured your bishop in the first line.',
    });
  });

  it('compares the capture with the saved piece in the submitted line', () => {
    expect(counterplayFeedback(castle, 'd7d5', 'd5c4', 'c4d3')).toEqual({
      planSquare: 'c4', repairSquare: 'd3', continuation: [],
      caption: 'After O-O, dxc4 takes your bishop. After Bd3, no move takes it.',
    });
  });

  it('distinguishes identical rooks, including a rook moved by castling', () => {
    const c = counterplayExample('bishop');
    expect(counterplayFeedback(c, c.stop, c.reply, 'e8e4')).toMatchObject({ planSquare: 'c8', repairSquare: 'e4' });
    expect(counterplayFeedback(c, c.stop, c.reply, 'e1e4')).toMatchObject({ planSquare: 'c8', repairSquare: 'e8' });
    const rook = position('2b1k3/8/8/8/8/8/P7/4K2R b K - 0 10', 'h1h3');
    expect(counterplayFeedback(rook, 'c8g4', 'g4h3', 'e1g1')).toMatchObject({ planSquare: 'h3', repairSquare: 'f1' });
  });

  it('names a blocker preserved by a quiet move', () => {
    const card = position('r4rk1/pp2ppbp/1qnp1np1/8/3N2b1/1PN1P1P1/PBPQ1PBP/R4RK1 b - - 3 11', 'c3a4');
    expect(counterplayFeedback(card, 'b6a5', 'a5d2', 'h2h3')?.caption)
      .toBe('h3 leaves your knight on c3, blocking the queen on a5 from reaching d2.');
  });

  it('can show the same reply taking the same rook after a repair took a rook first', () => {
    const card = position('3r2k1/pp1B1p1p/n5p1/2p4q/3R4/2P1Q1P1/P1P2P1P/6K1 w - - 0 24', 'c5c4');
    expect(counterplayFeedback(card, 'e3e7', 'e7d8', 'c5d4')).toEqual({
      planSquare: 'd8', repairSquare: 'd8', continuation: ['e7d8'],
      caption: 'cxd4 takes a rook first. If they play Qxd8+, they take your rook in return.',
    });
  });

  it('checks all immediate mates, and finds a mating answer before suggesting a recapture', async () => {
    const mate = position('r1bqk1nr/pppp1ppp/3b4/8/2BpP3/8/PPPP1PPP/RNBQ1RK1 w kq - 2 6', 'g8f6');
    expect(counterplayFeedback(mate, 'd1h5', 'h5f7', 'g7g6')).toMatchObject({
      caption: 'g6 leaves no mate in one.', planSquare: 'e8', repairSquare: 'e8',
    });
    expect(counterplayFeedback(mate, 'd1h5', 'h5f7', 'a7a6')).toBeUndefined();
    const counter = position('r3r1k1/pp3ppp/2p3q1/2P5/4Nn2/P4B1b/1PP2PP1/R2Q1RK1 w - - 2 18', 'a8d8');
    expect(await checkedCounterplayFeedback(counter, 'd1d6', 'd6f4', 'f4g2', unused)).toEqual({
      planSquare: 'f4', repairSquare: 'g2', continuation: ['f3g2', 'g6g2'],
      caption: 'After Nxg2, if they play Bxg2, Qxg2# is checkmate.',
    });
  });

  it('can explain a common trade without a search and declines a trade without a clear contrast', async () => {
    const fact = counterplayFeedback(guard, 'c4d5', 'd5c6', 'd7d6');
    expect(fact).toMatchObject({ planSquare: 'e5', repairSquare: 'e5', continuation: [] });
    expect(await checkedCounterplayFeedback(guard, 'c4d5', 'd5c6', 'd7d6', unused)).toEqual(fact);
    expect(await checkedCounterplayFeedback(guard, 'c4b5', 'b5c6', 'c6d4', unused)).toBeUndefined();
    const two = position('rn1qr1k1/pp2bppp/2p2n2/3p1b2/3P4/1PN2N1P/P1P1BPP1/R1BQ1RK1 w - - 1 10', 'b8d7');
    expect(await checkedCounterplayFeedback(two, 'e2d3', 'd3f5', 'f5e4', unused)).toBeUndefined();
  });

  it('does not continue stale, illegal or ended histories', async () => {
    const { stop, reply, repair } = castle;
    expect(counterplayFeedback({ ...castle, moves: [] }, stop, reply, repair)).toBeUndefined();
    expect(counterplayFeedback(castle, stop, 'a7a8', repair)).toBeUndefined();
    expect(counterplayFeedback(castle, stop, reply, 'a7a8')).toBeUndefined();
    const draw = position('2b1k3/8/8/8/8/8/P7/4K2R b K - 98 10', 'h1h3');
    expect(await checkedCounterplayFeedback(draw, 'c8g4', 'g4h3', 'e1g1', unused)).toBeUndefined();
    // The same repair ends the game only when we remember the earlier visits.
    const startFen = '4k3/8/8/8/6b1/8/P6R/4K3 b - - 0 11';
    const moves = ['g4c8', 'h2h1', 'c8g4', 'h1h2', 'g4c8', 'h2h1'];
    const board = position(playLine(startFen, moves).at(-1)!.fenAfter, 'h1h3');
    expect(counterplayFeedback(board, 'c8g4', 'g4h3', 'h1h2')?.repairSquare).toBe('h2');
    const game = { ...board, startFen, moves, ply: moves.length + 2 };
    expect(await checkedCounterplayFeedback(game, 'c8g4', 'g4h3', 'h1h2', unused)).toBeUndefined();
  });
});

describe('a conditional continuation needs evidence', () => {
  it('searches the submitted repair and capture with full history, then confirms only that answer', async () => {
    const { calls, source } = readings('d6c5', 20, 15);
    const run = () => checkedCounterplayFeedback(guard, 'c1e3', 'e3c5', 'd7d6', source);
    expect(counterplayFeedback(guard, 'c1e3', 'e3c5', 'd7d6')).toBeUndefined();
    const feedback = await run();
    expect(feedback).toEqual({
      planSquare: 'c5', repairSquare: 'c5', continuation: ['e3c5', 'd6c5'],
      caption: 'After d6, if they play Bxc5, you can take the bishop with dxc5.',
    });
    expect(await run()).toEqual(feedback);
    expect(calls.map(c => c.searchMoves)).toEqual([undefined, ['d6c5']]);
    for (const options of calls) expect(options).toMatchObject({
      nodes: 150_000, multiPv: 1, clearHash: true, reproducible: true,
      history: { startFen: guard.startFen, moves: [...guard.moves, 'c1e3', 'd7d6', 'e3c5'] },
    });
  });

  it('can leave the queen available and promote with check instead of taking the knight back', async () => {
    const card = position('r2q1kn1/3bn2r/3Np2p/3pPp1B/3P4/pp3NQ1/P4P1P/R3K1R1 w Q - 0 23', 'd8a5');
    expect(counterplayFeedback(card, 'd6b7', 'b7a5', 'b3b2')).toBeUndefined();
    const { source } = readings('b2a1q', 683, 670);
    expect(await checkedCounterplayFeedback(card, 'd6b7', 'b7a5', 'b3b2', source)).toEqual({
      planSquare: 'a5', repairSquare: 'd8', continuation: ['b7d8', 'b2a1q'],
      caption: 'After b2, if they play Nxd8, you can play bxa1=Q+, taking the rook and promoting.',
    });
  });

  it('rejects a mismatched root, an Inaccuracy, a large absolute drop or an unrelated move', async () => {
    for (const { source } of [
      readings('d1f3', 66, 66, 'g2f3'), readings('g2f3', 66, -21),
      readings('d1f3', 900, 809), readings('a2a3', 40, 40),
    ]) {
      expect(await checkedCounterplayFeedback(knight, knight.stop, knight.reply, knight.repair, source)).toBeUndefined();
    }
  });

  it('cancels before a local verdict and during a search without offering a guess', async () => {
    const abort = new AbortController();
    const analyse: Engine['analyse'] = async (fen, options) => {
      expect(options.signal).toBe(abort.signal);
      abort.abort();
      return { fen, depth: 12, lines: [{ pv: ['a7b6'], score: { cp: -15 }, depth: 12 }] };
    };
    await expect(checkedCounterplayFeedback(guard, guard.stop, guard.reply, guard.repair, analyse, abort.signal))
      .rejects.toBeInstanceOf(EngineCancelled);
    await expect(checkedCounterplayFeedback(castle, castle.stop, castle.reply, castle.repair, unused, abort.signal))
      .rejects.toBeInstanceOf(EngineCancelled);
  });
});
