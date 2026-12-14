import { describe, expect, it } from 'vitest';
import { INITIAL_FEN, playLine, playUci } from '@chess-coach/shared/chess';
import { continuation, moveCaption, recaptureQuestion, replyCaption, reviewCaption, reviewTrade, scoreTurns } from '../src/lib/review-score.ts';

describe('the Review scoresheet', () => {
  const moves = playLine(INITIAL_FEN, ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'g8f6', 'd2d3', 'f8c5', 'c2c3']);

  it('centres the selected turn and keeps both ends in range', () => {
    expect(scoreTurns(moves, 1, 3).map((t) => t.number)).toEqual([1, 2, 3]);
    expect(scoreTurns(moves, 6, 3).map((t) => t.number)).toEqual([2, 3, 4]);
    expect(scoreTurns(moves, 9, 3).map((t) => t.number)).toEqual([3, 4, 5]);
    expect(scoreTurns(moves, 9, 5).at(-1)).toEqual({ number: 5, white: 9, black: undefined });
    expect(scoreTurns([], 2, 3)).toEqual([]);
  });

  it('puts the first move of a Black-to-play study in the Black row', () => {
    const end = playLine('8/8/8/8/8/4k3/8/R3K3 b - - 0 40', ['e3d3', 'a1a3', 'd3c4', 'e1d2']);
    expect(scoreTurns(end, 1, 5)).toEqual([
      { number: 40, white: undefined, black: 1 }, { number: 41, white: 2, black: 3 }, { number: 42, white: 4, black: undefined },
    ]);
  });
});

describe('the next step in a saved line', () => {
  const pv = ['e2e4', 'c7c5', 'g1f3'];
  const source = { fenBefore: INITIAL_FEN, candidates: [{ uci: pv[0]!, pv }] };

  it('uses only the rest of the selected line, in the right position', () => {
    const line = playLine(INITIAL_FEN, pv);
    expect(continuation(source, [], line.slice(0, 1))).toEqual(line.slice(1));
    expect(continuation(source, [], line.slice(0, 2))).toEqual(line.slice(2));
    expect(continuation(source, [], line)).toEqual([]);
    expect(continuation(source, [], [])).toEqual([]);
    expect(continuation(source, [], playLine(INITIAL_FEN, ['e2e4', 'e7e5']))).toEqual([]);
    expect(continuation({ ...source, fenBefore: line[1]!.fenBefore }, [], line.slice(0, 1))).toEqual([]);
  });

  it('stops at an illegal move or a draw, including repetition before the fork', () => {
    const played = playLine(INITIAL_FEN, [pv[0]!]);
    expect(continuation({ ...source, candidates: [{ uci: pv[0]!, pv: ['e2e4', 'g1f3'] }] }, [], played)).toEqual([]);
    const cycle = ['g1f3', 'g8f6', 'f3g1', 'f6g8'];
    const history = playLine(INITIAL_FEN, [...cycle, ...cycle]);
    const last = history.at(-1)!;
    expect(continuation({ fenBefore: last.fenBefore, candidates: [{ uci: last.uci, pv: [last.uci, ...pv] }] },
      history.slice(0, -1), [last])).toEqual([]);
  });

  it('names a recapture only when that is what the saved continuation shows', () => {
    const [best, reply, answer] = playLine('r1bq1rk1/ppp2ppp/2n5/8/1bBPp3/P4N2/1P3PPP/R1BQ1RK1 w - - 0 11',
      ['a3b4', 'e4f3', 'd1f3']);
    expect(reviewCaption(best!, reply, answer)).toBe('Take the bishop. If …exf3, play Qxf3.');
    expect(replyCaption(reply!, answer)).toBe('Black can take the knight on f3. White can take back with Qxf3.');
    expect(recaptureQuestion(reply!, answer)).toBe('Which piece could White use to take back?');
    expect(recaptureQuestion(reply!)).toBeUndefined();
    expect(recaptureQuestion(reply!, { ...answer!, fenBefore: best!.fenBefore })).toBeUndefined();
    const other = playUci(reply!.fenAfter, 'g2g3')!;
    expect(recaptureQuestion(reply!, other)).toBeUndefined();
    expect(reviewCaption(best!, reply, other)).toBe('White can take the bishop on b4.');
    expect(reviewCaption(best!, reply)).toBe(moveCaption(best!));
    expect(replyCaption(reply!, other)).toBe(moveCaption(reply!));
  });

  it('expands the same trade, keeping the game separate from the saved line', () => {
    const fen = 'r1bq1rk1/ppp2ppp/2n5/8/1bBPp3/P4N2/1P3PPP/R1BQ1RK1 w - - 0 11';
    const [played, response] = playLine(fen, ['c4f7', 'f8f7']);
    const [best, reply, answer] = playLine(fen, ['a3b4', 'e4f3', 'd1f3']);
    expect(reviewTrade(played!, response, best!, reply, answer)).toEqual({
      played: 'After the check, the rook takes your bishop. The e4 pawn still attacks your knight on f3.',
      better: 'Take the bishop on b4 first. If Black takes the knight with …exf3, Qxf3 takes back.',
    });
    expect(reviewTrade(played!, response, best!, reply, answer, false)).toEqual({
      played: 'After the check, the rook takes White’s bishop. The e4 pawn still attacks White’s knight on f3.',
      better: 'White can take the bishop on b4 first. If Black takes the knight with …exf3, Qxf3 takes back.',
    });
    const [move, lost] = playLine(fen, ['f3g5', 'd8g5']);
    expect(reviewTrade(move!, lost, best!, reply, answer)?.played).toBe('The queen takes your knight.');
    expect(reviewTrade(move!, response, best!, reply, answer)).toBeUndefined();
    expect(reviewTrade(played!, response, best!, reply)).toBeUndefined();
    expect(reviewTrade(played!, response, best!, reply, playUci(reply!.fenAfter, 'g2g3')!)).toBeUndefined();
    expect(reviewTrade(played!, response, best!, response, answer)).toBeUndefined();
    expect(reviewTrade(played!, response, best!, reply, response)).toBeUndefined();
    expect(reviewTrade(played!, undefined, best!, reply, answer)).toBeUndefined();
  });

  it('treats recaptures on one square as one exchange', () => {
    const fen = '5r1k/8/5n2/3p3p/2P1P1P1/8/8/K2R4 w - - 0 1';
    const [played, response] = playLine(fen, ['g4h5', 'f6h5']);
    const [best, reply, answer] = playLine(fen, ['c4d5', 'f6d5', 'd1d5']);
    expect(reviewTrade(played!, response, best!, reply, answer)).toEqual({
      played: 'The knight takes your pawn.',
      better: 'Take the pawn on d5 first. If …Nxd5, Rxd5 takes the knight.',
    });
  });

  it('labels the actual captured piece and square, including en passant', () => {
    const taking = playLine(INITIAL_FEN, ['e2e4', 'd7d5', 'e4d5']);
    expect(moveCaption(taking.at(-1)!)).toBe('White can take the pawn on d5.');
    const ep = playLine(INITIAL_FEN, ['e2e4', 'a7a6', 'e4e5', 'd7d5', 'e5d6']);
    expect(moveCaption(ep.at(-1)!)).toBe('White can take the pawn on d5 en passant.');
    expect(moveCaption(playUci('7k/P7/8/8/8/8/8/K7 w - - 0 1', 'a7a8n')!)).toBe('White can promote to a knight on a8.');
  });
});
