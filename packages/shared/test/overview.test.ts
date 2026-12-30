// A Review overview's facts, from a real game, and where its text names the game's moves.
import { describe, expect, it } from 'vitest';
import type { GradedMove } from '../src/analysis.ts';
import { playUci } from '../src/chess.ts';
import { pickKeyMoments } from '../src/key-moments.ts';
import { gameFacts, lostTwice, namedMoves, overviewSegments, whatWonIt } from '../src/overview.ts';
import type { OverviewMove } from '../src/protocol.ts';
import { game } from './golden.ts';

// The seed's game 1: 9… d5 (Black, only move), 11. Bxf7+ and 12. Bg5 (Mistakes), 18. d5 (Inaccuracy).
const D5_BLACK: OverviewMove = { ply: 18, side: 'black', san: 'd5', grade: 'Best', label: '9… d5' };
const BXF7: OverviewMove = { ply: 21, side: 'white', san: 'Bxf7+', grade: 'Mistake', label: '11. Bxf7+' };
const BG5: OverviewMove = { ply: 23, side: 'white', san: 'Bg5', grade: 'Mistake', label: '12. Bg5' };
const D5_WHITE: OverviewMove = { ply: 35, side: 'white', san: 'd5', grade: 'Inaccuracy', label: '18. d5' };
const MOVES = [D5_BLACK, BXF7, BG5, D5_WHITE];

const linked = (text: string, moves = MOVES) => overviewSegments(text, moves).flatMap((s) => (s.move ? [`${s.text}=${s.move.ply}`] : []));

describe('the moves an overview’s text names', () => {
  it('finds each move by its number and SAN, written as a scoresheet writes it or close to it', () => {
    expect(linked('It turned on 11. Bxf7+ and 12.Bg5, after 9… d5 and 9...d5 and 9. ...d5.')).toEqual([
      '11. Bxf7+=21',
      '12.Bg5=23',
      '9… d5=18',
      '9...d5=18',
      '9. ...d5=18',
    ]);
  });

  it('keeps every word of the text, in order, around the moves', () => {
    const text = 'Then 11. Bxf7+ lost the thread, and 18. d5 gave more away.';
    expect(overviewSegments(text, MOVES).map((s) => s.text).join('')).toBe(text);
  });

  it('finds a move written without its check sign, and never a longer move that starts the same', () => {
    expect(linked('After 11. Bxf7 the attack faded.')).toEqual(['11. Bxf7=21']);
    expect(linked('11. Bxf7+e was never played; 12. Bg5xh6 neither.')).toEqual([]);
  });

  it('never takes a move for the other side’s move with the same number', () => {
    // 9. d5 would be White's ninth move: the game's d5 on move 9 is Black's.
    expect(linked('Not 9. d5, and not 18… d5.')).toEqual([]);
  });

  it('never links a SAN alone: it may be a better move the game didn’t play, or the same SAN at another move', () => {
    expect(linked('Bg5 was the second Mistake.')).toEqual([]);
    // 11. Bxf7+ had axb4 as its better move; the game played 14. axb4 later.
    const axb4: OverviewMove = { ply: 27, side: 'white', san: 'axb4', grade: 'Best', label: '14. axb4' };
    expect(linked('At 11. Bxf7+, axb4 would have held; 14. axb4 came too late.', [BXF7, axb4])).toEqual(['11. Bxf7+=21', '14. axb4=27']);
  });

  it('never takes long castling for short castling, or the other way round', () => {
    const short: OverviewMove = { ply: 15, side: 'white', san: 'O-O', grade: 'Best', label: '8. O-O' };
    const long: OverviewMove = { ply: 16, side: 'black', san: 'O-O-O', grade: 'Mistake', label: '8… O-O-O' };
    expect(linked('After 8. O-O-O the king was safe.', [short])).toEqual([]);
    expect(linked('8. O-O, then 8… O-O-O walked into it.', [short, long])).toEqual(['8. O-O=15', '8… O-O-O=16']);
  });

  it('counts the moves of a game set up from a position by that position’s own move numbers', () => {
    const kd3: OverviewMove = { ply: 1, side: 'black', san: 'Kd3', grade: 'Mistake', label: '40… Kd3' };
    expect(linked('It went wrong with 40… Kd3.', [kd3])).toEqual(['40… Kd3=1']);
  });
});

describe('the overview’s facts', () => {
  const g = game('i425hmuv');
  const moments = pickKeyMoments(g.moves, 'white');
  const facts = gameFacts({ opening: g.opening, result: '0-1', playerSide: 'white' }, g.moves, moments, 1400);

  it('lists the key moments and the other moves that stood out once each, in game order', () => {
    expect(facts.moves.map((m) => `${m.label} ${m.grade}${m.only ? ' only' : ''}`)).toEqual(['9… d5 Best only', '11. Bxf7+ Mistake', '12. Bg5 Mistake']);
  });

  it('says how the Player stood before and after each move, whoever made it', () => {
    expect(facts.moves.map((m) => m.stood)).toEqual([{ before: 'level', after: 'level' }, { before: 'level', after: 'worse' }, { before: 'worse', after: 'losing' }]);
    // The same two moves, for a Player who had Black.
    const black = gameFacts({ opening: g.opening, result: '0-1', playerSide: 'black' }, g.moves, [], 1400);
    expect(black.moves.filter((m) => m.side === 'white').map((m) => m.stood)).toEqual([{ before: 'level', after: 'better' }, { before: 'better', after: 'winning' }]);
  });

  it('names the move that settled a game lost through Inaccuracies alone', () => {
    // The Player, with White, drifts from level to losing without one Mistake.
    const scores = [0, 0, -80, -80, -170, -170, -330, -330, -340];
    const drifted = scores.map((cp, i) => {
      const m = g.moves[i]!, sign = m.side === 'white' ? 1 : -1, before = { cp: sign * (scores[i - 1] ?? 0) };
      return { ...m, grade: before.cp > sign * cp ? 'Inaccuracy' as const : 'Good' as const, playedScore: { cp: sign * cp }, candidates: [{ ...m.candidates[0]!, score: before }] };
    });
    const { moves } = gameFacts({ opening: '', result: '0-1', playerSide: 'white' }, drifted, [], 1400);
    expect(moves.map((m) => [m.ply, m.grade, m.stood])).toEqual([[7, 'Inaccuracy', { before: 'worse', after: 'worse' }]]);
    // The last of several decides nothing by itself.
    expect(moves[0]!.decided).toBeUndefined();
  });

  it('says losing or winning only where the number beside the move does, and marks the move that decided the game', () => {
    // The number after the Blunder is 34%: the opponent may still miss it. From the next move on it is under 30.
    const told = (side: 'white' | 'black', result: string) => gameFacts({ opening: '', result, playerSide: side }, withScores([0, 0, -80, -80, -310, -350, -400, -400, -400], { 5: 'Blunder' }), [], 1400);
    expect(told('white', '0-1').moves.map((m) => [m.ply, m.stood, m.decided])).toEqual([[5, { before: 'worse', after: 'worse' }, true]]);
    expect(told('white', '0-1').end).toBe('losing');
    expect(told('black', '0-1').moves.map((m) => m.stood)).toEqual([{ before: 'better', after: 'better' }]);
    expect(told('black', '0-1').end).toBe('winning');
  });

  /** The first moves of the game with White's scores after them, in hundredths of a pawn. */
  const withScores = (scores: readonly number[], grades: Record<number, GradedMove['grade']> = {}) => scores.map((cp, i) => {
    const m = g.moves[i]!, sign = m.side === 'white' ? 1 : -1;
    return { ...m, grade: grades[i + 1] ?? 'Good' as const, playedScore: { cp: sign * cp }, candidates: [{ ...m.candidates[0]!, score: { cp: sign * (scores[i - 1] ?? 0) } }] };
  });

  it('tells no change of standing where the number only crosses the line by a hair', () => {
    // Losing after ply 5, and 22 hundredths better before ply 7 without a better move by anybody.
    const moves = withScores([0, 0, -80, -80, -450, -288, -520], { 5: 'Blunder', 7: 'Mistake' });
    expect(gameFacts({ opening: '', result: '0-1', playerSide: 'white' }, moves, [moves[4]!, moves[6]!], 1400).moves.map((m) => m.stood))
      .toEqual([{ before: 'worse', after: 'losing' }, { before: 'losing', after: 'losing' }]);
  });

  it('never says that a sound move settled the game: it names the slip before it', () => {
    // The number crosses the line on the opponent's good move, after the Player's Inaccuracy.
    const moves = withScores([0, 0, -80, -80, -170, -170, -289, -306, -330], { 7: 'Inaccuracy', 8: 'Best' });
    const told = gameFacts({ opening: '', result: '0-1', playerSide: 'white' }, moves, [], 1400);
    expect(told.moves.map((m) => [m.ply, m.stood])).toEqual([[7, { before: 'worse', after: 'worse' }]]);
    expect(told.end).toBe('worse');
  });

  it('names what won the game: the opponent’s last big mistake that put the Player ahead for good, and the answer to it', () => {
    // Black, the opponent, gives White the game at ply 4, White gives it back at 5, and Black at 6 for good.
    const moves = withScores([0, 0, 0, 400, 20, 420, 430, 420, 440], { 4: 'Blunder', 5: 'Blunder', 6: 'Blunder' });
    const won = whatWonIt({ pgn: '' }, { moves, playerSide: 'white', result: '1-0' });
    expect([won?.slip.ply, won?.answer.ply]).toEqual([6, 7]);
    // Not to somebody who lost, or was behind; and where the clock did it, no move did.
    expect(whatWonIt({ pgn: '' }, { moves, playerSide: 'white', result: '0-1' })).toBeUndefined();
    expect(whatWonIt({ pgn: '' }, { moves, playerSide: 'black', result: '0-1' })).toBeUndefined();
    expect(whatWonIt({ pgn: '[Termination "Owner won on time"]' }, { moves, playerSide: 'white', result: '1-0' })).toBeUndefined();
    // Won long before: no one move did it.
    expect(whatWonIt({ pgn: '' }, { moves: withScores([0, 0, 0, 260, 20, 270, 900, 1500, 1500, 2500, 2500], { 4: 'Inaccuracy', 6: 'Inaccuracy', 10: 'Mistake' }), playerSide: 'white', result: '1-0' })).toBeUndefined();
    // Nothing big: the lead came bit by bit. And a chance that wasn't taken well isn't praised.
    expect(whatWonIt({ pgn: '' }, { moves: withScores([0, 0, 0, 400, 20, 420, 430], { 6: 'Inaccuracy' }), playerSide: 'white', result: '1-0' })).toBeUndefined();
    expect(whatWonIt({ pgn: '' }, { moves: withScores([0, 0, 0, 400, 20, 420, 330], { 6: 'Blunder', 7: 'Inaccuracy' }), playerSide: 'white', result: '1-0' })).toBeUndefined();
  });

  it('names how a game was lost twice: the move that lost it, the one that gave it back, and the one that lost it again', () => {
    const lost = (scores: number[], grades: Parameters<typeof withScores>[1], result: '0-1' | '1-0' = '0-1') => {
      const it = lostTwice({ moves: withScores(scores, grades), playerSide: 'white', result });
      return it && [it.lost.ply, it.back.ply, it.again.ply];
    };
    const twice = [0, 0, -400, 0, -420, -400, -410];
    const bad = { 3: 'Blunder', 4: 'Blunder', 5: 'Mistake' } as const;
    expect(lost(twice, bad)).toEqual([3, 4, 5]);
    // The last time, where it went to and fro.
    expect(lost([0, 0, -400, 0, -420, 0, -400, -400], { ...bad, 6: 'Blunder', 7: 'Blunder' })).toEqual([5, 6, 7]);
    // Won after all; still losing when it was handed back; and lost again bit by bit.
    expect(lost(twice, bad, '1-0')).toBeUndefined();
    expect(lost([0, 0, -400, -200, -420, -400], bad)).toBeUndefined();
    expect(lost(twice, { ...bad, 5: 'Inaccuracy' })).toBeUndefined();
    expect(lost([0, 0, -400, -410, -420], { 3: 'Blunder' })).toBeUndefined();
  });

  it('says how the Player stood when the game stopped, and leaves mate to the result', () => {
    expect(facts.end).toBe('losing');
    const mate = playUci('rnbqkbnr/pppp1ppp/8/4p3/6P1/5P2/PPPPP2P/RNBQKBNR b KQkq - 0 2', 'd8h4')!;
    const mated = gameFacts({ opening: '', result: '0-1', playerSide: 'white' }, [{ ...g.moves[1]!, ...mate }], [], 1400);
    expect(mated.end).toBeUndefined();
  });

  it('keeps the moves the text names with their number, and no other', () => {
    expect(namedMoves(facts, 'It turned on 11. Bxf7+.').map((m) => m.label)).toEqual(['11. Bxf7+']);
    // A better move isn't one of the game's moves: there is no place in the game to link it to.
    expect(namedMoves(facts, 'axb4 held.').map((m) => m.label)).toEqual([]);
  });

  it('never takes a key moment’s better move for the same move played later', () => {
    // The Player plays 14. axb4 later, as a Mistake: the same move as 11. Bxf7+'s better one.
    const axb4 = { ply: 27, side: 'white' as const, uci: 'a3b4', san: 'axb4', label: '14. axb4', grade: 'Mistake' as const, only: false };
    const withAxb4 = { ...facts, moves: [...facts.moves, axb4] };
    expect(namedMoves(withAxb4, 'At 11. Bxf7+, axb4 would have held.').map((m) => m.label)).toEqual(['11. Bxf7+']);
    // Named with its number, it is that move.
    expect(namedMoves(withAxb4, 'Then 14. axb4 lost more.').map((m) => m.label)).toEqual(['14. axb4']);
  });
});
