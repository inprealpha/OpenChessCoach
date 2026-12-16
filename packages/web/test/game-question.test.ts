import { describe, expect, it } from 'vitest';
import { INITIAL_FEN, playLine, turnOf, type PlayedMove } from '@chess-coach/shared/chess';
import { PRACTICE_QUESTIONS } from '@chess-coach/shared/coach/types';
import { parseSinglePgn } from '@chess-coach/shared/pgn';
import { SAMPLE_GAME_PGN } from '@chess-coach/shared/sample-game';
import { assess, matchInGame } from '../src/reasoning/positions.ts';

function game(fen: string, ucis: readonly string[]) {
  const line = playLine(fen, ucis);
  expect(line).toHaveLength(ucis.length);
  return line.map((m, i) => ({ ...m, ply: i + 1, side: turnOf(m.fenBefore), candidates: [{ uci: m.uci }] }));
}

const sample = parseSinglePgn(SAMPLE_GAME_PGN);
const moves = game(sample.startFen, sample.moves);
const bishop = moves[20]!.fenBefore;
const san = (m: PlayedMove) => m.san;

describe('Finding a kept question in a finished game', () => {
  it('ranks examples from the reply position, while the replay keeps the actual moves', () => {
    const line = game('7k/8/8/8/1b6/2N5/1P6/3QK3 b - - 0 1', ['b4c3', 'd1d2', 'c3d2']);
    line[1]!.candidates = [{ uci: 'b2c3' }];
    const stay = matchInGame(line, 'black', 'stay', 0)!.initial;
    expect(stay.witnesses.map(san)).toEqual(['bxc3', 'Qd2']);
    expect(stay.played.map(san)).toEqual(['Qd2', 'Bxd2+']);
    expect(assess(stay, 'd1d2').correct).toBe(true);
    line[1]!.candidates = [];
    expect(matchInGame(line, 'black', 'stay', 1)!.initial.witnesses.map(san)).toEqual(['Qd2', 'bxc3']);
  });

  it('prefers the selected Player move, then the earliest match regardless of its answer', () => {
    const here = matchInGame(moves, 'white', 'take', 21)!;
    expect(here.ply).toBe(21);
    expect(here.initial).toBe(here.choice.prompts[3]);
    expect(here.choice.suggested).toBeUndefined();
    expect(here.choice.prompts.map(p => p.question)).toEqual(PRACTICE_QUESTIONS);
    expect(here.initial.last.san).toBe('Rxf7');
    expect(here.initial.played.map(san)).toEqual(['Bg5', 'Qd5']);
    expect(assess(here.initial, 'none').correct).toBe(true);

    for (const cursor of [0, 1, 10, 22, moves.length + 1]) {
      const first = matchInGame(moves, 'white', 'take', cursor)!;
      expect(first.ply).toBe(9);
      expect(first.initial.last.san).toBe('exd4');
      expect(first.initial.witnesses.map(san)).toEqual(['Qxd4', 'cxd4', 'Nxd4']);
    }
    expect(matchInGame(moves, 'black', 'take', 21)?.ply).toBe(10);
  });

  it('looks for checks given by the Player and sets up the opponent to answer', () => {
    const black = matchInGame(moves, 'black', 'stay', 21)!;
    expect(black.ply).toBe(12);
    expect(black.initial.side).toBe('white');
    expect(black.initial.last.san).toBe('Bb4+');
    expect(matchInGame(moves, 'black', 'other', 21)).toBeUndefined();
    expect(matchInGame(moves, 'white', 'other', 12)?.initial.witnesses.map(san)).toEqual(['Rxf7']);
    expect(matchInGame(moves, 'white', 'exceptKing', 12)?.initial.witnesses.map(san)).toEqual(['Rxf7', 'Kh8']);
  });

  it('uses the recorded reply even if the top candidate was different or the game stopped there', () => {
    const actual = game(bishop, ['c4f7', 'f8f7']);
    actual[1]!.candidates = [{ uci: 'g8h8' }];
    const match = matchInGame(actual, 'white', 'take', 1)!;
    expect(match.initial.last.san).toBe('Rxf7');
    expect(match.initial.played).toEqual([]);
    expect(match.initial.last).not.toHaveProperty('candidates');
    for (const reply of ['g8h8', 'g8f7']) {
      const other = game(bishop, ['c4f7', reply]);
      other[1]!.candidates = [{ uci: 'f8f7' }];
      expect(matchInGame(other, 'white', 'take', 1)).toBeUndefined();
      expect(matchInGame(other, 'white', 'stay', 1)?.choice.prompts.map(p => p.question))
        .toEqual(['other', 'exceptKing', 'stay']);
    }
    const last = actual.slice(0, 1);
    expect(matchInGame(last, 'white', 'take', 1)).toBeUndefined();
    expect(matchInGame(last, 'white', 'stay', 1)?.initial.played).toEqual([]);
  });

  it('allows Black to start and distinguishes the captured square from the landing square en passant', () => {
    const line = game('k7/2pp4/8/4P3/4K3/8/8/8 b - - 0 31', ['d7d5', 'e5d6']);
    const other = matchInGame(line, 'black', 'other', 1)!.initial;
    expect(other.text).toContain('pawn on d5');
    expect(assess(other, 'e5d6').correct).toBe(true);
    const take = matchInGame(line, 'black', 'take', 1)!.initial;
    expect(take.side).toBe('black');
    expect(take.text).toContain('pawn on d6');
    expect(take.witnesses.map(san)).toEqual(['cxd6']);
    expect(matchInGame(line, 'white', 'take', 2)).toBeUndefined();
  });

  it('recognises a castling check without offering a king capture', () => {
    const line = game('5k2/8/8/8/8/8/8/4K2R w K - 0 13', ['e1g1']);
    const match = matchInGame(line, 'white', 'stay', 1)!;
    expect(match.initial.last.san).toBe('O-O+');
    expect(match.choice.prompts.map(p => p.question)).toEqual(['stay']);
    expect(matchInGame(line, 'white', 'exceptKing', 1)).toBeUndefined();
  });

  it('skips terminal checks and captures, including a third occurrence at the cursor', () => {
    const mate = game(INITIAL_FEN, ['f2f3', 'e7e5', 'g2g4', 'd8h4']);
    expect(matchInGame(mate, 'black', 'stay', 4)).toBeUndefined();
    const scholar = game('r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 3 3', ['g8f6', 'h5f7']);
    expect(matchInGame(scholar, 'black', 'take', 1)).toBeUndefined();
    const stalemate = game('7k/r7/4Q1K1/8/8/8/8/8 b - - 0 1', ['a7f7', 'e6f7']);
    expect(matchInGame(stalemate, 'black', 'take', 1)).toBeUndefined();
    const drawn = game('7k/8/8/8/8/4b3/3N4/K7 w - - 0 1', ['a1b1', 'e3d2']);
    expect(matchInGame(drawn, 'white', 'take', 1)).toBeUndefined();
    const rook = '6k1/8/8/8/8/8/8/4R2K w - -';
    expect(matchInGame(game(rook + ' 99 1', ['e1g1']), 'white', 'stay', 1)).toBeUndefined();
    const repeat = ['g8h7', 'g1f1', 'h7g8', 'f1g1'];
    const line = game(rook + ' 0 1', ['e1g1', ...repeat, ...repeat]);
    expect(matchInGame(line, 'white', 'stay', 5)?.ply).toBe(5);
    expect(matchInGame(line, 'white', 'stay', 9)?.ply).toBe(1);
  });

  it('continues after an unclaimed repetition and stops at five occurrences', () => {
    const cycle = ['g1f3', 'g8f6', 'f3g1', 'f6g8'];
    const check = ['e2e4', 'e7e5', 'f1c4', 'g8f6', 'c4f7', 'e8f7'];
    for (const times of [2, 3, 4]) {
      const line = game(INITIAL_FEN, [...Array.from({ length: times }, () => cycle).flat(), ...check]);
      const ply = line.length - 1;
      for (const cursor of [0, ply]) {
        expect(matchInGame(line, 'white', 'stay', cursor)?.ply).toBe(times === 4 ? undefined : ply);
      }
    }
  });

  it('passes over a fifty-move claim but stops at the automatic seventy-five-move draw', () => {
    const start = '6k1/8/8/8/8/8/P7/4R2K w - -';
    const next = ['e1g1', 'g8h7', 'a2a3', 'h7h8', 'g1g8'];
    for (const clock of [99, 100, 147, 148, 149, 150]) {
      const line = game(start + ' ' + clock + ' 1', next);
      // The first check reaches a claim. A pawn move resets the clock
      // only if the game is still in progress two plies later.
      expect(matchInGame(line, 'white', 'stay', 1)?.ply).toBe(clock >= 148 ? undefined : 5);
    }
  });

  it('counts the starting board even if its en passant square could never be used', () => {
    const repeat = ['h2g1', 'a2a3', 'g1h2', 'a3a2'];
    const line = game('7K/8/8/8/4P3/8/R6k/8 b - e3 0 1', [...repeat, ...repeat]);
    expect(matchInGame(line, 'white', 'stay', 8)?.ply).toBe(4);
  });

  it('rejects inconsistent move records anywhere on the path to a question', () => {
    expect(matchInGame([], 'white', 'take', 0)).toBeUndefined();
    for (const [i, changes] of [
      [0, { fenBefore: 'broken' }], [3, { uci: 'a8a1' }], [14, { side: 'black' }],
      [20, { fenBefore: INITIAL_FEN }], [21, { ply: 23 }], [21, { side: 'white' }],
      [21, { san: 'Kh8' }], [21, { fenAfter: INITIAL_FEN }], [21, { uci: 'g8h8' }],
    ] as const) {
      const broken = moves.map((m, index) => index === i ? { ...m, ...changes } : m);
      expect(matchInGame(broken, 'white', 'take', 21)).toBeUndefined();
    }
  });

  it('finds a final checking promotion after 298 quiet plies without reading any Engine lines', () => {
    const white = ['a1', 'b1', 'c1', 'c2', 'b2', 'a2'];
    const black = ['a8', 'b8', 'c8', 'd8', 'd7', 'c7', 'b7', 'a7'];
    const step = (path: string[], i: number) => path[i % path.length]! + path[(i + 1) % path.length]!;
    const ucis: string[] = [];
    for (let n = 0; n < 6; n++) {
      for (let i = 0; i < 24; i++) ucis.push(step(white, i), step(black, i));
      if (n < 5) ucis.push(`h${2 + n}h${3 + n}`, `g${7 - n}g${6 - n}`);
    }
    ucis.push('h7h8r');
    const line = game('k7/6p1/8/8/8/8/7P/K7 w - - 0 1', ucis);
    for (const m of line) Object.defineProperty(m, 'candidates', { get() { throw new Error('Used an Engine line'); } });
    const match = matchInGame(line, 'white', 'stay', 0)!;
    expect(match.ply).toBe(299);
    expect(match.initial.last.san).toBe('h8=R+');
    expect(match.initial.played).toEqual([]);
  });
});
