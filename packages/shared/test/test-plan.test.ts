import { describe, expect, it, vi } from 'vitest';
import { INITIAL_FEN, playLine, playUci } from '../src/chess.ts';
import type { Analysis } from '../src/engine.ts';
import { isBadGrade } from '../src/grader.ts';
import { checkChoice, continuation, MAX_PLAN, testPlan } from '../src/test-plan.ts';
import { golden } from './golden.ts';

const fromStart = { startFen: INITIAL_FEN, moves: [] };
const position = (startFen: string) => ({ startFen, moves: [] });
function choices(fen: string, ...lines: [string, number][]): Analysis {
  return { fen, depth: 10, lines: lines.map(([uci, cp]) => ({ depth: 10, pv: [uci], score: { cp } })) };
}

describe('a plan for both sides', () => {
  it('challenges a second reply and stops there, even with a bad first move', async () => {
    const raid = position('r1bqkb1r/pppn1ppp/5n2/3p2B1/3P4/2N5/PP2PPPP/R2QKBNR w KQkq - 0 6');
    const line = ['c3d5', 'f6d5', 'g5d8', 'e8d8', 'e2e4'];
    const steps = playLine(raid.startFen, line);
    const scores = [
      choices(raid.startFen, ['e2e3', 20], ['c3d5', -300]),
      choices(steps[0]!.fenAfter, ['f6d5', 300]),
      choices(steps[1]!.fenAfter, ['e2e3', -280], ['g5d8', -300]),
      choices(steps[2]!.fenAfter, ['f8b4', 300], ['e8d8', -450]),
    ];
    const search = vi.fn(async (fen: string) => scores.find((a) => a.fen === fen)!);
    const result = await testPlan(raid, line, search);
    expect(result.checked.map((m) => m.grade)).toEqual(['Blunder', 'Best', 'Good', 'Blunder']);
    expect(result.challenge).toMatchObject({ kind: 'reply', index: 3, best: { san: 'Bb4+' } });
    expect(search).toHaveBeenCalledTimes(4);
  });

  it('accepts a different sound answer and does not search the end again', async () => {
    const start = choices(INITIAL_FEN, ['e2e4', 20]);
    const after = choices(playUci(INITIAL_FEN, 'e2e4')!.fenAfter, ['e7e5', 2], ['c7c5', -10]);
    const search = vi.fn(async (fen: string) => fen === INITIAL_FEN ? start : after);
    const result = await testPlan(fromStart, ['e2e4', 'c7c5'], search);
    expect(result.challenge).toBeUndefined();
    expect(result.checked[1]?.grade).toBe('Good');
    expect(search).toHaveBeenCalledTimes(2);
  });

  it('reuses the next search for an unlisted move, then extends an open plan', async () => {
    const search = vi.fn(async (fen: string) => fen === INITIAL_FEN ? choices(fen, ['e2e4', 20]) : choices(fen, ['d7d5', 50]));
    const result = await testPlan(fromStart, ['b2b4'], search);
    expect(result.challenge).toMatchObject({ kind: 'further', index: 1, best: { san: 'd5' } });
    expect(search).toHaveBeenCalledTimes(2);
    const at = { ...fromStart, moves: result.checked };
    const choice = await checkChoice(at, result.challenge!.before, 'd7d5', search);
    expect(choice.grade).toBe('Best');
    expect(search).toHaveBeenCalledTimes(2);
    await expect(checkChoice(fromStart, result.challenge!.before, 'e2e4', search)).rejects.toThrow('position changed');
  });

  it('offers a repair at the first big slip when the reply was already strong', async () => {
    const search = async (fen: string) => fen === INITIAL_FEN
      ? choices(fen, ['e2e4', 40], ['f2f3', -200])
      : choices(fen, ['e7e5', 200]);
    const result = await testPlan(fromStart, ['f2f3', 'e7e5'], search);
    expect(result.challenge).toMatchObject({ kind: 'repair', index: 0, best: { san: 'e4' } });
  });

  it('fails closed on an illegal, empty, overlong or already finished plan before any search', async () => {
    const search = vi.fn(async () => choices(INITIAL_FEN));
    const shuffle = ['g1f3', 'g8f6', 'f3g1', 'f6g8'];
    const moves = playLine(INITIAL_FEN, [...shuffle, ...shuffle.slice(0, 3)]);
    for (const line of [[], ['e2e4', 'e7e4'], [...shuffle, ...shuffle]]) await expect(testPlan(fromStart, line, search)).rejects.toThrow();
    await expect(testPlan({ ...fromStart, moves }, ['f6g8', 'e2e4'], search)).rejects.toThrow('already over');
    expect(search).not.toHaveBeenCalled();
  });

  it('rescores an apparent winning line that would repeat the position for a third time', async () => {
    const shuffle = ['g1f3', 'g8f6', 'f3g1', 'f6g8'];
    const moves = playLine(INITIAL_FEN, [...shuffle, ...shuffle.slice(0, 2)]);
    const start = { ...fromStart, moves };
    const search = async (fen: string) => fen === moves.at(-1)!.fenAfter
      ? choices(fen, ['f3g1', 20])
      : choices(fen, ['f6g8', 500], ['d7d5', 200]);
    const open = await testPlan(start, ['f3g1'], search);
    expect(open.challenge?.best.san).toBe('d5');
    const ended = await testPlan(start, ['f3g1', 'f6g8'], search);
    expect(ended.checked[1]?.playedScore).toEqual({ cp: 0 });
    expect(ended.challenge?.kind).toBe('reply');
    expect(continuation(start, ['f3g1', 'f6g8', 'e2e4'])).toHaveLength(2);
    expect(continuation(fromStart, ['e2e4', 'e7e4'])).toHaveLength(1);
    expect(continuation(fromStart, [...shuffle, ...shuffle])).toHaveLength(MAX_PLAN);
  });

  it('never asks for a reply after mate or a draw', async () => {
    for (const [fen, move] of [
      ['7k/5Q2/6K1/8/8/8/8/8 w - - 0 1', 'f7g7'],
      ['4k3/8/8/8/8/8/8/R3K3 w Q - 99 51', 'a1a2'],
    ] as const) {
      const search = vi.fn(async () => choices(fen, [move, 0]));
      const test = await testPlan(position(fen), [move], search);
      expect(test.challenge).toBeUndefined();
      expect(search).toHaveBeenCalledTimes(1);
    }
  });

  it('agrees with saved grades on both sides of all eight games and stays inside the search budget', async () => {
    let plans = 0;
    for (const { moves } of golden.games) {
      for (let i = 0; i < moves.length - 1; i += 3) {
        const line = moves.slice(i, Math.min(i + MAX_PLAN, moves.length - 1));
        const calls = new Set<string>();
        const search = async (fen: string) => {
          expect(calls.has(fen)).toBe(false);
          calls.add(fen);
          const { candidates } = moves.find((m) => m.fenBefore === fen)!;
          return { fen, depth: 10, lines: candidates.map(({ pv, score }) => ({ pv, score, depth: 10 })) };
        };
        const result = await testPlan({ ...fromStart, moves: moves.slice(0, i) }, line.map((m) => m.uci), search);
        const weak = line.findIndex((m, j) => j % 2 === 1 && isBadGrade(m.grade));
        const limit = weak < 0 ? line.length : weak + 1;
        expect(result.checked.map((m) => m.grade)).toEqual(line.slice(0, limit).map((m) => m.grade));
        if (weak >= 0) expect(result.challenge).toMatchObject({ kind: 'reply', index: weak });
        expect(calls.size).toBeLessThanOrEqual(limit + 1);
        plans++;
      }
    }
    expect(plans).toBeGreaterThan(120);
  });
});
