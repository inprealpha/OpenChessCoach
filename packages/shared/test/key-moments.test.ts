// Golden tests of the key-moment and standout-move pickers on real Lichess games.
import { describe, expect, it } from 'vitest';
import { betterOptions, isDecided, leftOut, noMoments, MAX_KEY_MOMENTS, MAX_STANDOUTS, pickKeyMoments, pickStandouts } from '../src/key-moments.ts';
import { GRADE_THRESHOLDS, isBadGrade, MOVE_GRADES, winningChances } from '../src/grader.ts';
import { game, golden } from './golden.ts';

const picked = (id: string, side: 'white' | 'black') => pickKeyMoments(game(id).moves, side).map((m) => `${m.ply}:${m.san}:${m.grade}`);

describe('key moments', () => {
  it('recommends only unplayed Best or Good moves in Engine order and keeps evaluations from White’s side', () => {
    const moves = game('ydbin4d9').moves;
    // Black's 16… Nf6 has a Best, a Good, two Inaccuracies and a Mistake.
    expect(betterOptions(moves[31]!)).toEqual([
      { uci: 'f8e7', san: 'Be7', score: '+0.54' },
      { uci: 'f8d6', san: 'Bd6', score: '+0.60' },
    ]);
    // Five sound candidates. Even if the played move is one of them, show at most three others.
    const nd5 = moves[15]!;
    expect(betterOptions({ ...nd5, uci: 'e7e6' }).map((o) => o.san)).toEqual(['Qc7', 'Bxd3', 'a6']);
    expect(betterOptions({ ...nd5, candidates: [] })).toEqual([]);
  });

  it('picks the Player’s Mistakes and Blunders in game order, and no Inaccuracy', () => {
    expect(picked('i425hmuv', 'white')).toEqual(['21:Bxf7+:Mistake', '23:Bg5:Mistake']);
    expect(picked('xd9vkd47', 'white')).toEqual(['25:f3:Blunder', '41:Qxe3:Blunder']);
    expect(picked('ydbin4d9', 'black')).toEqual(['28:O-O-O:Mistake', '32:Nf6:Blunder']);
  });

  it('says why the Player’s other Mistakes and Blunders are none, and nothing where there are no others', () => {
    const { moves } = game('ydbin4d9');
    const all = pickKeyMoments(moves, 'black');
    expect(leftOut(moves, 'black', all)).toBe(undefined);
    expect(leftOut(moves, 'black', all.slice(1))).toBe('Your other Mistake cost less.');
    expect(leftOut(moves, 'black', [])).toBe('Your 2 Mistakes and Blunders cost less.');
    const over = moves.map((m) => ({ ...m, candidates: m.candidates.map((c) => ({ ...c, score: { cp: -2000 } })) }));
    expect(leftOut(over, 'black', all.slice(0, 1))).toBe('Your other Blunder came when you were already far behind.');
  });

  it('calls a game clean only where its end counted no Mistake and no Blunder, taken back or not', () => {
    const { moves } = game('ydbin4d9');
    const clean = moves.map((m) => ({ ...m, grade: 'Good' as const }));
    expect(noMoments(clean, 'black', true)).toBe('A clean game: no mistake or blunder from you.');
    expect(noMoments(clean, 'black', false)).toBe('You made no mistake or blunder, so there is no key moment to walk through.');
    expect(noMoments(clean.slice(0, 6), 'black', false)).toBe('A short game, with no key moment to walk through.');
    expect(noMoments(clean, 'black', true, 1)).toBe('No key moment to walk through. You took your Blunder back.');
    const ahead = moves.map((m) => ({ ...m, playedScore: { cp: 1500 }, candidates: m.candidates.map((c) => ({ ...c, score: { cp: 2000 } })) }));
    expect(noMoments(ahead, 'black', true, 2)).toBe('No key moment to walk through. You took your 2 Blunders back. Your 2 Mistakes and Blunders came when you were already far ahead.');
  });

  it('picks none in a game with nothing worse than an Inaccuracy', () => {
    const side = (id: string, side: 'white' | 'black') => game(id).moves.filter((m) => m.side === side).map((m) => m.grade);
    expect(side('c1n2u39k', 'white')).toContain('Inaccuracy');
    expect(picked('c1n2u39k', 'white')).toEqual([]);
    expect(side('i425hmuv', 'black')).toContain('Inaccuracy');
    expect(picked('i425hmuv', 'black')).toEqual([]);
  });

  it('never picks more than five, never the opponent’s moves, never a decided position', () => {
    for (const g of golden.games) {
      for (const side of ['white', 'black'] as const) {
        const moments = pickKeyMoments(g.moves, side);
        expect(moments.length).toBeLessThanOrEqual(MAX_KEY_MOMENTS);
        for (const m of moments) {
          expect(m.side).toBe(side);
          expect(isBadGrade(m.grade)).toBe(true);
          expect(isDecided(m)).toBe(false);
        }
        expect(moments.map((m) => m.ply)).toEqual([...moments.map((m) => m.ply)].sort((a, b) => a - b));
      }
    }
  });

  it('ranks by winning chance lost when there are more than five candidates', () => {
    // Every one of this side's moves with a Mistake's cost, whichever they were: more than any real game here has.
    const moves = game('i425hmuv').moves.filter((m) => m.side === 'white' && !isDecided(m)).slice(0, 8).map((m, i) => ({ ...m, grade: 'Mistake' as const, winLoss: 0.1 + ((i * 3) % 8) / 100 }));
    const chosen = pickKeyMoments(moves, 'white');
    expect(chosen).toHaveLength(MAX_KEY_MOMENTS);
    const threshold = Math.min(...chosen.map((m) => m.winLoss));
    for (const m of moves) if (!chosen.includes(m)) expect(m.winLoss).toBeLessThan(threshold);
  });
});

const standouts = (id: string, except: number[] = []) =>
  pickStandouts(game(id).moves, new Set(except)).map((s) => `${s.move.ply}:${s.move.san}:${s.move.grade}${s.only ? ':only' : ''}`);

describe('standout moves', () => {
  it('picks both sides’ Mistakes and Blunders and the only good moves, in game order', () => {
    expect(standouts('i425hmuv')).toEqual(['18:d5:Best:only', '21:Bxf7+:Mistake', '23:Bg5:Mistake']);
    expect(standouts('xd9vkd47')).toEqual(['16:Qd7:Mistake', '25:f3:Blunder', '30:Bxe4:Blunder', '41:Qxe3:Blunder', '42:Qxg2+:Best:only']);
    expect(standouts('ydbin4d9')).toEqual(['23:Bxf4:Best:only', '28:O-O-O:Mistake', '31:Rae1:Blunder', '32:Nf6:Blunder', '33:Ne5:Best:only', '35:Nxf7:Best:only']);
  });

  it('leaves out the key moments it is told to, which a Review lists already', () => {
    expect(standouts('i425hmuv', [21, 23])).toEqual(['18:d5:Best:only']);
  });

  it('never calls a recapture an only move, however much worse the other moves are', () => {
    // 11… Rxf7 takes back the bishop that took on f7: the Engine's best by far, and the natural move.
    const g = game('i425hmuv');
    const rxf7 = g.moves[21];
    const [best, next] = rxf7?.candidates ?? [];
    expect(rxf7).toMatchObject({ ply: 22, san: 'Rxf7', grade: 'Best', uci: best?.uci });
    expect(winningChances(best!.score) - winningChances(next!.score)).toBeGreaterThanOrEqual(GRADE_THRESHOLDS.Mistake);
    expect(pickStandouts(g.moves).map((s) => s.move.ply)).not.toContain(22);
  });

  it('holds to the Engine’s facts on every golden game: no new Move Grade, at most eight, never a decided position', () => {
    // There is no Brilliant: an only move is graded Best, the top of the Move Grades.
    expect(MOVE_GRADES[0]).toBe('Best');
    for (const g of golden.games) {
      const picked = pickStandouts(g.moves);
      expect(picked.length).toBeLessThanOrEqual(MAX_STANDOUTS);
      expect(picked.map((s) => s.move.ply)).toEqual(picked.map((s) => s.move.ply).sort((a, b) => a - b));
      for (const { move, only } of picked) {
        expect(isDecided(move)).toBe(false);
        if (!only) expect(isBadGrade(move.grade)).toBe(true);
        else {
          const [best, next] = move.candidates;
          expect(move.grade).toBe('Best');
          expect(move.uci).toBe(best?.uci);
          expect(winningChances(best!.score) - winningChances(next!.score)).toBeGreaterThanOrEqual(GRADE_THRESHOLDS.Mistake);
        }
      }
      // With room for them all, every Mistake and Blunder of an undecided game is there.
      const errors = g.moves.filter((m) => isBadGrade(m.grade) && !isDecided(m));
      if (picked.length < MAX_STANDOUTS) for (const m of errors) expect(picked.map((s) => s.move)).toContain(m);
    }
  });
});
