// Public Lichess position (CC0). Run the saved-game path with the desktop Engine
// and check every offered choice in Learn, including the counterexample.
import { describe, expect, it } from 'vitest';
import { createNodeEngine } from '../../backend/src/engine/node-engine.ts';
import { EngineService } from '../../backend/src/engine/service.ts';
import type { GradedMove } from '../src/analysis.ts';
import { legalMoves, outcomeOfLine, playLine, playUci, turnOf } from '../src/chess.ts';
import {
  checkSameMove, sameMoveCandidates, sameMoveDeclined, sameMoveExample, sameMoveRefusal, sameMoveTests,
  type SameMoveSearch,
} from '../src/same-move.ts';

const desktop = new EngineService(() => createNodeEngine(1), { depth: 10, multiPv: 5 });
const lesson = sameMoveExample();
const start = lesson.actual.start.startFen;
const t = 'h7h6';
const s = 'a7f2';
const fork = [s, 'e1f2', 'f6e4'];

describe('a choice in a real game', () => {
  it('finds a reply missed by both ordinary lines, using the actual Review and at most nine searches', async () => {
    const review = await desktop.gradeGame(['a2a4', t, 'g5h4'], start);
    const original = structuredClone(review);
    const choices = sameMoveCandidates(review, 'black');
    const calls: string[] = [];
    const pair = await checkSameMove(choices, fen => {
      calls.push(fen);
      return desktop.analyse(fen);
    });
    expect(review).toEqual(original);
    expect(pair).toMatchObject({
      ply: 2, side: 'black', played: t, answer: s,
      actual: { start: lesson.actual.start, preferred: s, other: t },
      alternative: { start: lesson.alternative.start, preferred: t, other: s },
      witness: { branch: 'alternative', shared: fork, square: 'e4', resource: lesson.witness!.resource },
    });
    expect(calls.length).toBeLessThanOrEqual(9);
    expect(new Set(calls).size).toBe(calls.length);
    expect(pair!.actual.line.slice(0, 2).map(m => m.san)).toEqual(['h6', 'Bxf6']);
    expect(pair!.alternative.line.slice(0, 2).map(m => m.san)).toEqual(['Bxf2+', 'Kxf2']);
    const actual = playLine(pair!.actual.opponent.fenAfter, fork);
    const other = playLine(pair!.alternative.opponent.fenAfter, fork);
    expect(actual.map(m => m.san)).toEqual(['Bxf2+', 'Kxf2', 'Nxe4+']);
    expect(other.map(m => m.san)).toEqual(actual.map(m => m.san));
    expect(legalMoves(actual[2]!.fenAfter).some(u => u.slice(2, 4) === 'e4')).toBe(false);
    expect(playUci(other[2]!.fenAfter, 'd2e4')).toEqual(pair!.witness!.resource);
    expect(pair!.witness!.parallel?.[0]?.fenBefore).toBe(actual[2]!.fenAfter);
    expect(pair!.witness!.parallel?.at(-1)?.san).toBe('Nxg5');
  });

  it('checks all five decisions, the two different defenders and both ways to decline the bishop', async () => {
    const [queen, pawn, exception] = sameMoveTests();
    expect([queen, pawn, exception].map(b => b?.opponent.san)).toEqual(['Qe2', 'a3', 'b5']);
    const boards = [lesson.actual, lesson.alternative, queen!, pawn!, exception!];
    for (const b of boards) {
      expect(b.opponent).toEqual(playUci(start, b.opponent.uci));
      expect(playLine(b.opponent.fenAfter, b.line.map(m => m.uci))).toEqual(b.line);
      const preferred = await desktop.grade(b.opponent.fenAfter, b.preferred);
      const other = await desktop.grade(b.opponent.fenAfter, b.other);
      expect(['Best', 'Good']).toContain(preferred.move.grade);
      expect(other.move.winLoss).toBeGreaterThanOrEqual(0.1);
    }
    // The two choices are a comparison. The Engine also accepts another move.
    expect((await desktop.grade(queen!.opponent.fenAfter, 'd8e7')).move.grade).toBe('Good');
    expect(queen!.line.at(-1)?.san).toBe('Qxe4');
    expect(pawn!.line.at(-1)?.san).toBe('Nxg5');
    const escape = lesson.witness!.parallel!;
    expect(playLine(lesson.actual.opponent.fenAfter, [...fork, 'f2g1', 'e4g5']).slice(3)).toEqual(escape);
    for (const line of [lesson.alternative.line, queen!.line, escape, pawn!.line]) {
      const last = line.at(-1)!;
      expect(['Best', 'Good']).toContain((await desktop.grade(last.fenBefore, last.uci)).move.grade);
    }
    for (const line of [exception!.line, sameMoveRefusal()]) {
      const decline = sameMoveDeclined(line === exception!.line ? 'e1e2' : 'e1f1');
      expect(decline.map(m => m.uci)).toEqual(line.slice(0, 3).map(m => m.uci));
      expect((await desktop.grade(decline[2]!.fenBefore, decline[2]!.uci)).move.grade).toBe('Best');
      expect(playLine(exception!.opponent.fenAfter, line.map(m => m.uci))).toEqual(line);
      expect(line.map(m => m.san)).toEqual(['Bxf2+', line === exception!.line ? 'Ke2' : 'Kf1', 'Bg3', 'bxc6']);
      for (const i of [1, 3]) {
        const m = line[i]!;
        expect(['Best', 'Good']).toContain((await desktop.grade(m.fenBefore, m.uci)).move.grade);
      }
    }
  });
});

// Script only the scores. All tests below still use real legal positions.
function review(fen = start, moves = ['a2a4', t, 'g5h4'], alternate = 'b1d2', answer = s): GradedMove[] {
  const path = playLine(fen, moves);
  expect(path).toHaveLength(moves.length);
  return path.map((m, i) => {
    const decision = i === moves.length - 2;
    const top = decision ? answer : i === moves.length - 3 ? alternate : m.uci;
    const pv = i === moves.length - 3 ? [alternate, moves[i + 1]!] : [top];
    return {
      ...m, ply: i + 1, side: turnOf(m.fenBefore), grade: decision ? 'Mistake' : 'Best',
      winLoss: decision ? 0.25 : 0, playedScore: { cp: decision ? 40 : 0 },
      candidates: [{ uci: top, san: playUci(m.fenBefore, top)!.san, pv, score: { cp: decision ? 180 : -40 } }],
    };
  });
}

describe('local discovery', () => {
  it('uses the preceding opponent line and only a missed opportunity of the requested side', () => {
    const graded = review();
    expect(sameMoveCandidates(graded, 'black')).toHaveLength(1);
    expect(sameMoveCandidates(graded, 'white')).toEqual([]);
    expect(sameMoveCandidates(graded.slice(0, 2), 'black')).toEqual([]);
    for (const change of [
      (r: GradedMove[]) => { r[0]!.candidates[0]!.pv = ['b1d2', 'a6a5']; },
      (r: GradedMove[]) => { r[0]!.candidates[0]!.pv = ['a2a4', t]; },
      (r: GradedMove[]) => { r[0]!.candidates[0]!.score = { mate: 2 }; },
      (r: GradedMove[]) => { r[1]!.grade = 'Good'; },
      (r: GradedMove[]) => { r[1]!.playedScore = { cp: 130 }; },
      (r: GradedMove[]) => { r[2]!.candidates[0]!.score = { cp: -160 }; },
      (r: GradedMove[]) => { r[1]!.fenAfter = start; },
      (r: GradedMove[]) => { r[2]!.ply = 5; },
    ]) {
      const edited = structuredClone(graded);
      change(edited);
      expect(sameMoveCandidates(edited, 'black')).toEqual([]);
    }
  });

  it('distinguishes checks and en passant even when both UCI moves are legal', () => {
    const ep = '4k3/8/8/8/4p3/8/3P4/4K3 w - - 0 1';
    const moves = ['d2d4', 'e4d3', 'e1d1'];
    expect(playLine(ep, ['d2d3', 'e4d3'])[1]?.san).toBe('exd3');
    expect(sameMoveCandidates(review(ep, moves, 'd2d3', 'e8d7'), 'black')).toEqual([]);
    const check = '4k3/8/8/8/8/8/r7/4K3 w - - 0 1';
    expect(playLine(check, ['e1d1', 'a2d2'])[1]?.san).toBe('Rd2+');
    expect(playLine(check, ['e1f1', 'a2d2'])[1]?.san).toBe('Rd2');
    expect(sameMoveCandidates(review(check, ['e1d1', 'a2d2', 'd1c1'], 'e1f1', 'e8d7'), 'black')).toEqual([]);
  });

  it('retains both histories and stops before the fifty-move rule or a third occurrence', () => {
    expect(sameMoveCandidates(review(start.replace('1 10', '99 10')), 'black')).toEqual([]);
    const fen = lesson.alternative.opponent.fenAfter;
    const back = ['c6b8', 'd2b1', 'b8c6'];
    const real = ['a2a4', t, 'g5h4'];
    const first = sameMoveCandidates(review(fen, [...back, ...real]), 'black');
    expect(first[0]?.alternative.moves).toHaveLength(4);
    const twice = [...back, 'b1d2', ...back];
    expect(outcomeOfLine(fen, playLine(fen, [...twice, 'b1d2']))?.reason).toBe('repetition');
    expect(sameMoveCandidates(review(fen, [...twice, ...real]), 'black')).toEqual([]);
  });
});

type Lines = Array<[string, number]>;
function scripted(replace: Partial<Record<number, Lines>> = {}) {
  const calls: string[] = [];
  const script: Lines[] = [
    [[t, 40]], [['e1f2', 330]], [['g5f6', -40]], [['e1e2', -175]],
    [['f6e4', 315]], [[t, -300]], [['f2g1 e4g5', -320]],
    [['d2e4', 510], ['f2g1', -200]], [['f7f6', -440]],
  ];
  const search: SameMoveSearch = async fen => {
    const i = calls.length;
    calls.push(fen);
    const lines = (replace[i] ?? script[i]!).map(([moves, cp]) => ({ pv: moves.split(' '), score: { cp }, depth: 10 }));
    return { fen, depth: 10, lines };
  };
  return { search, calls };
}

describe('bounded verification', () => {
  const leads = sameMoveCandidates(review(), 'black');

  it('does not trust the root or a stored best move in place of searching every child', async () => {
    const good = scripted();
    expect((await checkSameMove(leads, good.search))?.witness?.resource.san).toBe('Nxe4');
    expect(good.calls).toHaveLength(9);
    for (const edit of [
      { 0: [[t, 40], [s, 20]] as Lines },
      { 0: [['e8g8', 140], [t, 20]] as Lines },
      { 1: [['e1f2', -10]] as Lines },
      { 2: [['g5f6', 200]] as Lines },
      { 3: [['e1e2', -100]] as Lines },
      { 3: [] as Lines },
    ]) {
      expect(await checkSameMove(leads, scripted(edit).search)).toBeUndefined();
    }
  });

  it('keeps the reversal without a claim when the final move is uncertain or another piece can also take', async () => {
    for (const edits of [
      { 7: [['d2e4', 510], ['f2g1', 480]] as Lines },
      { 8: [['f7f6', 250]] as Lines },
    ]) {
      const result = await checkSameMove(leads, scripted(edits).search);
      expect(result).toBeDefined();
      expect(result?.witness).toBeUndefined();
    }
    const queen = sameMoveCandidates(review(start, ['d1e2', t, 'g5h4']), 'black');
    const pair = await checkSameMove(queen, scripted({ 3: [['e1d1', -175]] }).search);
    expect(pair).toBeDefined();
    expect(pair?.witness).toBeUndefined();
  });

  it('tries the played move too, including a capture straight away in the actual game', async () => {
    const fen = 'rn2kbnr/ppp1pppp/8/8/5qb1/2N2N2/PPPPBPPP/R1BQK2R w KQkq - 6 6';
    const game = review(fen, ['g2g3', 'g4f3', 'g3f4'], 'h2h3', 'f4f5');
    game[2]!.candidates.push({ uci: 'e2f3', san: 'Bxf3', pv: ['e2f3'], score: { cp: -220 } });
    const check = scripted({
      0: [['g4f3', 40]], 1: [['h3g4', 330]], 2: [['e2f3 f4e5', -40]], 3: [['d2d4', -175]], 4: [['f3h1', 65]],
    });
    const pair = await checkSameMove(sameMoveCandidates(game, 'black'), check.search);
    expect(check.calls).toHaveLength(5);
    expect(pair?.witness).toMatchObject({ branch: 'actual', shared: ['g4f3'], resource: { san: 'gxf4' } });
    expect(pair?.witness?.parallel?.map(m => m.san)).toEqual(['Bxf3', 'Qe5+']);
  });

  it('can find a capture for the Player after a shared opponent reply', async () => {
    const fen = 'rn1qkbnr/pp2pppp/8/2pp1b2/3P1P2/4P3/PPP3PP/RNBQKBNR w KQkq - 1 4';
    const game = review(fen, ['g1f3', 'f5e4', 'd4c5'], 'g2g4', 'e7e6');
    const check = scripted({
      0: [['f5e4', 40]], 1: [['g4f5', 330]], 2: [['g1f3', -40]], 3: [['c2c4', -175]],
      4: [['e4h1', 359], ['h7h5', 224]], 5: [['e4f3 f1b5', -64]], 6: [['g1e2', -345]],
    });
    const pair = await checkSameMove(sameMoveCandidates(game, 'black'), check.search);
    expect(check.calls).toHaveLength(7);
    expect(pair?.witness).toMatchObject({ branch: 'alternative', shared: ['f5e4', 'd4c5'], resource: { san: 'Bxh1' } });
    expect(pair?.witness?.parallel?.map(m => m.san)).toEqual(['Bxf3', 'Bb5+']);
  });

  it('does not compare scores from a search containing an illegal move or a draw', async () => {
    const nearDraw = sameMoveCandidates(review(start.replace('1 10', '98 10')), 'black');
    expect(nearDraw).toHaveLength(1);
    for (const fallback of ['a7a1', 'a7b8']) {
      const check = scripted({ 0: [[t, 40], [fallback, 35]] });
      expect(await checkSameMove(nearDraw, check.search)).toBeUndefined();
      expect(check.calls).toHaveLength(1);
    }
  });

  it('never spends an unbounded number of searches, accepts stale results or hides a transport failure', async () => {
    const many = Array.from({ length: 20 }, () => leads[0]!);
    let calls = 0;
    expect(await checkSameMove(many, async () => {
      calls++;
      return { fen: start, depth: 10, lines: [{ pv: [t], score: { cp: 40 }, depth: 10 }] };
    })).toBeUndefined();
    expect(calls).toBeLessThanOrEqual(9);
    await expect(checkSameMove(leads, async () => { throw new Error('disconnected'); })).rejects.toThrow('disconnected');
    expect(await checkSameMove([], () => { throw new Error('not needed'); })).toBeUndefined();
  });
});
