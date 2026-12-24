// Golden tests of Winning Chances on real Lichess positions: the percentage the Player reads is what
// players of their rating score from there (ADR 0032).
import { describe, expect, it } from 'vitest';
import { INITIAL_FEN, turnOf } from '../src/chess.ts';
import { matePhrase, winningChancesFor } from '../src/winning-chances.ts';
import type { Score } from '../src/engine.ts';
import type { Side } from '../src/chess.ts';
import { game, golden } from './golden.ts';

const move = (id: string, ply: number) => {
  const m = game(id).moves[ply - 1];
  if (!m) throw new Error(`No ply ${ply} in ${id}`);
  return m;
};

/** As a Player of 1200 reads it. */
const read = (score: Score, pov: Side, side: Side = pov, before?: Score) => winningChancesFor(score, pov, side, { rating: 1200, before });

describe('Winning Chances', () => {
  it('reads an even position as close to 50% for either side', () => {
    // The start position: the Engine's best line is +0.38 for White.
    const m = move('i425hmuv', 1);
    expect(m.fenBefore).toBe(INITIAL_FEN);
    const best = m.candidates[0]?.score ?? { cp: NaN };
    expect(best).toEqual({ cp: 38 });
    const white = read(best, 'white');
    expect(white.side).toBe('white');
    expect(white.percent).toBeCloseTo(51.82, 2);
    expect(white.text).toBe('White’s winning chances: 52%');
    expect(white.short).toBe('52%');
    expect(white.evaluation).toBe('+0.38');
    expect(white.mate).toBeUndefined();
    const black = read(best, 'white', 'black');
    expect(black.percent).toBeCloseTo(48.18, 2);
    expect(black.text).toBe('Black’s winning chances: 48%');
    // The evaluation is always from White's point of view, as most chess sites show it (#32).
    expect(black.evaluation).toBe('+0.38');
  });

  it('reads a winning position for the side that is winning', () => {
    // 15. Bb3 in iinnkv77: White to move, best line +2.45.
    const m = move('iinnkv77', 29);
    const best = m.candidates[0]?.score ?? { cp: NaN };
    expect(best).toEqual({ cp: 245 });
    expect(read(best, m.side).text).toBe('White’s winning chances: 62%');
    expect(read(best, m.side, 'black').text).toBe('Black’s winning chances: 38%');
  });

  it('reads the key moments of the seeded Italian Game before and after the Player’s move', () => {
    // 11. Bxf7+ (Mistake): the position was 49% for White, the move left 45%.
    const m = move('i425hmuv', 21);
    expect(m.san).toBe('Bxf7+');
    expect(read(m.candidates[0]?.score ?? { cp: NaN }, m.side).text).toBe('White’s winning chances: 49%');
    expect(read(m.playedScore, m.side, m.side, m.candidates[0]?.score).text).toBe('White’s winning chances: 45%');
  });

  it('reads a forced mate for the side to move as a mate, not a percentage', () => {
    // 29. Qxg6 in wab4h6cl: White to move mates in 3.
    const m = move('wab4h6cl', 57);
    const best = m.candidates[0]?.score ?? { cp: NaN };
    expect(best).toEqual({ mate: 3 });
    const white = read(best, 'white');
    expect(white.mate).toEqual({ winner: 'white', moves: 3 });
    expect(white.text).toBe('White mates in 3');
    expect(white.short).toBe('White mates in 3');
    expect(white.evaluation).toBe('M3');
    expect(white.percent).toBeGreaterThan(90);
    const black = read(best, 'white', 'black');
    expect(black.text).toBe('White mates in 3');
    expect(black.evaluation).toBe('M3');
    expect(black.percent).toBeLessThan(10);
  });

  it('reads a forced mate against the side to move as the opponent’s mate', () => {
    // 28… hxg6 in wab4h6cl: Black to move, and White mates in 5 whatever Black plays.
    const m = move('wab4h6cl', 56);
    expect(turnOf(m.fenBefore)).toBe('black');
    const best = m.candidates[0]?.score ?? { cp: NaN };
    expect(best).toEqual({ mate: -5 });
    const black = read(best, 'black');
    expect(black.mate).toEqual({ winner: 'white', moves: 5 });
    expect(black.text).toBe('White mates in 5');
    // White mates: positive from White's point of view, though the Winning Chances are Black's.
    expect(black.evaluation).toBe('M5');
  });

  it('names Black when Black mates', () => {
    // Fool's mate: after 1. f3 e5 2. g4, Black mates in 1 with Qh4#.
    expect(turnOf('rnbqkbnr/pppp1ppp/8/4p3/6P1/5P2/PPPPP2P/RNBQKBNR b KQkq g3 0 2')).toBe('black');
    expect(read({ mate: 1 }, 'black').text).toBe('Black mates in 1');
    expect(read({ mate: 1 }, 'black', 'white').text).toBe('Black mates in 1');
    expect(matePhrase({ winner: 'black', moves: 1 })).toBe('Black mates in 1');
  });

  it('reads a position that is already checkmate as a win', () => {
    expect(read({ mate: 0 }, 'black').text).toBe('White has checkmated');
    // From White's point of view: White mated is -M0, Black mated M0, for either side's Winning Chances.
    expect(read({ mate: 0 }, 'black', 'white').evaluation).toBe('M0');
    expect(read({ mate: 0 }, 'white', 'black').evaluation).toBe('-M0');
    expect(read({ mate: 0 }, 'black').percent).toBeLessThan(3);
    // The same checkmate read for the winner, as a bar with White at the bottom does.
    const white = read({ mate: 0 }, 'black', 'white');
    expect(white.text).toBe('White has checkmated');
    expect(white.mate).toEqual({ winner: 'white', moves: 0 });
    expect(white.percent).toBeGreaterThan(97);
  });
});

describe('Winning Chances are what players of the rating score', () => {
  const percent = (cp: number, rating: number, before?: number) =>
    winningChancesFor({ cp }, 'white', 'white', { rating, before: before === undefined ? undefined : { cp: before } }).percent;

  it('gives a weaker player more from a lost position, and less from a won one', () => {
    // Lichess's own formula says 14% for five pawns behind, at every level.
    expect([800, 1200, 1600, 2000].map((r) => Math.round(percent(-500, r)))).toEqual([31, 28, 24, 21]);
    expect([800, 1200, 1600, 2000].map((r) => Math.round(percent(500, r)))).toEqual([69, 72, 76, 79]);
  });

  it('counts the position before the last move too, because the opponent can miss the reply', () => {
    // A piece hung in a level game: players of 1200 still score 39 from there, and 33 once it has been taken.
    expect(Math.round(percent(-370, 1200, 0))).toBe(39);
    expect(Math.round(percent(-370, 1200))).toBe(33);
  });

  it('stops where the measurement does: 400 to 2400, and fifteen pawns', () => {
    expect(percent(-300, 100)).toBe(percent(-300, 400));
    expect(percent(-300, 2900)).toBe(percent(-300, 2400));
    expect(percent(-3000, 1200)).toBe(percent(-1500, 1200));
  });

  it('never rise with a mistake, and always fall with a Blunder', () => {
    for (const g of golden.games) {
      for (const m of g.moves) {
        const best = m.candidates[0]!.score;
        const drop = read(best, m.side).percent - read(m.playedScore, m.side, m.side, best).percent;
        if (m.winLoss > 0) expect(drop, `${g.site} ply ${m.ply}`).toBeGreaterThan(0);
        if (m.grade === 'Blunder') expect(drop, `${g.site} ply ${m.ply}`).toBeGreaterThan(5);
      }
    }
  });
});
