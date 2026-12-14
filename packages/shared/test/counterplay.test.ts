// Public Lichess games (CC0). Run the real single-thread Engine used in verify
// mode, then isolate threshold, malformed-output and game-ending cases.
import { describe, expect, it } from 'vitest';
import { createNodeEngine } from '../../backend/src/engine/node-engine.ts';
import { gradeFromAnalyses, gradeGame, type GradedMove } from '../src/analysis.ts';
import { INITIAL_FEN, legalMoves, otherSide, playLine, turnOf } from '../src/chess.ts';
import {
  checkCounterplay, checkRepair, counterplayExample, counterplayLine, counterplaySession, findCounterplay, type Counterplay,
} from '../src/counterplay.ts';
import { EngineCancelled, type AnalyseOptions, type Engine } from '../src/engine.ts';

const castle = counterplayExample();
const real: Engine['analyse'] = async (fen, options) => (await createNodeEngine(1)).analyse(fen, options);

describe('from a saved Review', () => {
  it('never recommends a historical first move that its own Review marks as a Mistake', async () => {
    const fen = 'r1bqkb1r/pppp1ppp/2n2n2/4p1N1/2B1P3/8/PPPP1PPP/RNBQK2R b KQkq - 5 4';
    const before = { fen, depth: 10, lines: [
      { depth: 10, pv: ['d7d5'], score: { cp: 8 } }, { depth: 10, pv: ['f8c5'], score: { cp: -131 } },
    ] };
    const bc5 = gradeFromAnalyses(1, 'f8c5', before, undefined);
    const nxf7 = gradeFromAnalyses(2, 'g5f7', {
      fen: bc5.fenAfter, depth: 10, lines: [{ depth: 10, pv: ['g5f7'], score: { cp: 108 } }],
    }, undefined);
    expect(bc5.grade).toBe('Mistake');
    expect(await findCounterplay([bc5, nxf7], 'white', unused)).toBeUndefined();
  });

  it('counts a legal recapture before spending a search on a seemingly loose bishop', async () => {
    // After ...Na6 O-O Nxc5 a pawn on b4 trades bishop for knight.
    for (const [rank, expected] of [['1P6', 0], ['8', 1]] as const) {
      const fen = `1n2k3/8/8/2B5/${rank}/8/8/4K2R b K - 0 12`;
      const rows: GradedMove[] = playLine(fen, ['b8c6', 'e1g1']).map((m, i) => ({
        ...m, ply: i + 1, side: turnOf(m.fenBefore), grade: 'Good', winLoss: 0, playedScore: { cp: 0 },
        candidates: [{ uci: i ? 'e1g1' : 'b8a6', san: i ? 'O-O' : 'Na6', score: { cp: 0 }, pv: [i ? 'e1g1' : 'b8a6'] }],
      }));
      let searches = 0;
      await findCounterplay(rows, 'white', async f => {
        searches++;
        return { fen: f, depth: 0, lines: [] };
      });
      expect(searches).toBe(expected);
    }
  });

  it('preserves the real continuation and checks both opponent moves, even the one from the game', async () => {
    const moves = [...castle.moves, castle.played, castle.plan, castle.gameReply!];
    const rows = await gradeGame(await createNodeEngine(1), moves, { depth: 10, multiPv: 5 });
    const copy = structuredClone(rows);
    const calls: AnalyseOptions[] = [];
    const session = counterplaySession((fen, options) => {
      calls.push(options);
      return real(fen, options);
    });
    const card = await findCounterplay(rows, castle.side, session);
    expect(rows).toEqual(copy);
    expect(card).toMatchObject({
      fen: castle.fen, startFen: INITIAL_FEN, moves: castle.moves, side: 'white', ply: 19,
      played: 'd7d6', plan: 'e1g1', gameReply: 'd6d5', keep: 'd7d6', stop: 'd7d5', reply: 'd5c4',
    });
    const roots = calls.filter(o => o.searchMoves && o.history?.moves.length === castle.moves.length);
    expect(roots.map(o => o.searchMoves)).toEqual([['d7d5'], ['d7d6']]);
    expect(calls.filter(o => o.nodes === 150_000)).toHaveLength(10);
    expect(calls.reduce((sum, o) => sum + o.nodes!, 0)).toBeLessThanOrEqual(1_692_000);
    expect(counterplayLine(card!, card!.keep)?.plan.san).toBe('O-O');
    expect(counterplayLine(card!, card!.stop)?.plan.san).toBe('O-O');
    // A different search budget or restriction once made a stored solution
    // fail on retry. Replay the exact searches used to generate this card.
    const count = calls.length;
    const found = card!;
    expect((await checkCounterplay(found, found.stop, found.reply, session)).status).toBe('accepted');
    expect((await checkRepair(found, found.stop, found.repair, session)).status).toBe('accepted');
    expect((await checkRepair(found, found.stop, found.plan, session)).status).toBe('rejected');
    expect((await checkRepair(found, found.keep, found.plan, session)).status).toBe('accepted');
    expect(calls).toHaveLength(count);
    copy[2]!.fenBefore = INITIAL_FEN;
    expect(await findCounterplay(copy, castle.side, unused)).toBeUndefined();
  });

  it('withholds the contrast when the original opponent move on the costly branch is itself too costly', async () => {
    const bishop = counterplayExample('bishop');
    // The Review fragment starts just before 25.Bg4 Rc8+ 26.Kb3.
    const moves = [bishop.played, bishop.plan, bishop.gameReply!];
    const review = await gradeGame(await createNodeEngine(1), moves, { depth: 10, multiPv: 5 }, bishop.fen);
    const actual = await findCounterplay(review, bishop.side, real);
    expect(actual).toMatchObject({ played: 'h5g4', stop: 'h5g4', reply: 'g4c8', gameReply: 'c3b3' });
    const result = await findCounterplay(review, bishop.side, async (fen, opts) => {
      const out = await real(fen, opts);
      if (opts.searchMoves?.[0] === bishop.played) out.lines[0]!.score = { cp: -600 };
      return out;
    });
    expect(result).toBeUndefined();
  });
});

describe('open moves with the real Engine', () => {
  it.each(['castle', 'guard', 'bishop', 'knight'] as const)('%s accepts the example and a replacement', async name => {
    const card = counterplayExample(name);
    const session = counterplaySession(real);
    expect(playLine(card.fen, [card.played, card.plan, card.gameReply!])).toHaveLength(3);
    expect((await checkCounterplay(card, card.stop, card.reply, session)).status).toBe('accepted');
    expect((await checkRepair(card, card.stop, card.repair, session)).status).toBe('accepted');
    expect((await checkRepair(card, card.keep, card.plan, session)).status).toBe('accepted');
    expect((await checkRepair(card, card.stop, card.plan, session)).reason).toBe('still-costly');
  });

  it('checks a different attack and repairs including a defensive pawn move', async () => {
    const guard = counterplayExample('guard');
    expect(await checkCounterplay(guard, 'c1e3', 'e3c5', real)).toMatchObject({
      status: 'accepted', feedback: 'The bishop on e3 takes the bishop on c5.',
    });
    expect((await checkRepair(guard, 'c1e3', 'd7d6', real)).status).toBe('accepted');
    expect((await checkRepair(castle, castle.stop, 'c4b3', real)).status).toBe('accepted');
    expect((await checkRepair(counterplayExample('bishop'), 'h5g4', 'e1e4', real)).status).toBe('accepted');
  });

  it('credits either capture after ...Na5 Ng5 but rejects the tempting queen after ...Bg4 Ng5', async () => {
    const card = counterplayExample('knight');
    const session = counterplaySession(real);
    for (const r of ['a5c4', 'd8g5']) {
      expect((await checkCounterplay(card, 'c6a5', r, session)).status).toBe('accepted');
    }
    expect(await checkCounterplay(card, 'c8g4', 'g4d1', session)).toMatchObject({ status: 'rejected', reason: 'reply' });
  });

  it('rejects first moves graded Mistake even when they cost fewer than 135 centipawns', async () => {
    for (const [name, q, r] of [
      ['castle', 'b7b5', 'b5c4'], ['guard', 'b2b4', 'b4c5'], ['knight', 'd6d5', 'd5c4'],
    ] as const) {
      expect((await checkCounterplay(counterplayExample(name), q, r, real)).reason).toBe('first');
    }
  });

  it('credits both Bxc6 lines when the plan is a Mistake costing less than 170 centipawns', async () => {
    const card = counterplayExample('guard');
    const session = counterplaySession(real);
    for (const [q, r] of [['c4b5', 'b5c6'], ['c4d5', 'd5c6']] as const) {
      const proof = await checkCounterplay(card, q, r, session);
      expect(proof.status).toBe('accepted');
      expect((await checkRepair(card, q, card.plan, session)).status).toBe('rejected');
      expect((await checkRepair(card, q, proof.repair!, session)).status).toBe('accepted');
    }
  });

  it('does not credit a Blunder simply because the original plan was even worse', async () => {
    const card = counterplayExample('knight');
    const session = counterplaySession(real);
    expect(await checkCounterplay(card, 'c6d4', 'd6d5', session)).toMatchObject({ status: 'rejected', reason: 'reply' });
    expect((await checkCounterplay(card, 'c6d4', 'd8g5', session)).status).toBe('accepted');
    const mate = position('d1f1', [], '6k1/pb1q2p1/5p1p/2P5/3p4/P5P1/1BP2P1P/3Q2K1 b - - 0 25');
    expect(await checkCounterplay(mate, 'd7c6', 'd4d3', real)).toMatchObject({
      status: 'rejected', reason: 'reply', feedback: expect.stringContaining('checkmate'),
    });
  });
});

const unused = () => { throw new Error('unexpected search'); };

// Script only the principal move and score. Require full legal history and
// canonical restricted moves on every call, including the learner's own line.
function script(...lines: [string, number][]) {
  const calls: AnalyseOptions[] = [];
  const analyse: Engine['analyse'] = async (fen, options) => {
    calls.push(options);
    expect(options).toMatchObject({ multiPv: 1, nodes: 150_000, clearHash: true });
    const { startFen, moves } = options.history!;
    const path = playLine(startFen, moves);
    expect(path.map(m => m.uci)).toEqual(moves);
    expect(path.at(-1)?.fenAfter ?? startFen).toBe(fen);
    if (options.searchMoves) expect(legalMoves(fen)).toContain(options.searchMoves[0]);
    const [uci, cp] = lines.shift()!;
    return { fen, depth: 12, lines: [{ pv: [uci], score: { cp }, depth: 12 }] };
  };
  return { calls, analyse };
}

describe('grading safeguards', () => {
  function proof(s: number, f: number, b: number, d: number) {
    const { analyse } = script(
      ['d7d6', s], ['d7d5', f], ['c4b3', b], ['d5c4', d], ['e1g1', -d], ['d5c4', d], ['c4b3', b],
    );
    return checkCounterplay(castle, castle.stop, castle.reply, analyse);
  }

  it('allows near-best replies, and abstains if parent and child disagree about the first move', async () => {
    expect((await proof(-450, -585, 585, 35)).status).toBe('accepted');
    expect((await proof(-450, -586, 585, 35)).status).toBe('uncertain');
    expect((await proof(-450, -585, 586, 35)).status).toBe('uncertain');
    expect((await proof(-450, -586, 586, 35)).reason).toBe('first');
    expect((await proof(0, -120, 100, 200)).status).toBe('uncertain');
    expect((await proof(0, -100, 120, 200)).status).toBe('uncertain');
    expect((await proof(0, 0, -181, 500)).reason).toBe('already-poor');
    expect((await proof(0, 0, 0, 108)).reason).toBe('reply');
    expect((await proof(0, 0, 0, 115)).status).toBe('accepted');
    expect((await proof(-150, -200, 270, -91)).reason).toBe('reply');
    expect((await proof(-150, -200, 270, -90)).status).toBe('accepted');
  });

  it('does not recommend an Inaccuracy even inside the centipawn margin', async () => {
    const knight = counterplayExample('knight');
    expect(legalMoves(counterplayLine(knight, 'c6d4')!.opponent.fenAfter)).toContain('c4d3');
    const repair = script(['f3d4', 77], ['c4d3', -12]);
    expect(await checkRepair(knight, 'c6d4', 'c4d3', repair.analyse)).toMatchObject({
      status: 'rejected', feedback: expect.stringContaining('Inaccuracy'),
    });
    const saturated = (cost: number) => script(['f3d4', 800], ['c4d3', 800 - cost]);
    expect((await checkRepair(knight, 'c6d4', 'c4d3', saturated(90).analyse)).status).toBe('accepted');
    expect((await checkRepair(knight, 'c6d4', 'c4d3', saturated(91).analyse)).status).toBe('rejected');
  });

  it('scores the submitted line, never an unsupported restriction, stale position or empty search', async () => {
    const { calls, analyse } = script(['d7d6', 0], ['d7d5', 0], ['c4d3', 0], ['b4c3', 500]);
    expect((await checkCounterplay(castle, 'd7d5', 'd5c4', analyse)).status).toBe('uncertain');
    expect(calls.map(c => c.searchMoves)).toEqual([undefined, ['d7d5'], undefined, ['d5c4']]);
    expect(calls[3]!.history?.moves).toEqual([...castle.moves, 'd7d5', 'e1g1']);
    const empty = async (fen: string) => ({ fen, depth: 0, lines: [] });
    expect((await checkRepair(castle, castle.stop, castle.repair, empty)).status).toBe('uncertain');
    const wrong = script(['d7d6', 0], ['d7d6', 0]);
    expect((await checkCounterplay(castle, 'd7d5', 'd5c4', wrong.analyse)).status).toBe('uncertain');
    expect(wrong.calls).toHaveLength(2);
    expect((await checkRepair({ ...castle, fen: INITIAL_FEN }, castle.stop, castle.repair, unused)).status).toBe('uncertain');
    await expect(checkRepair(castle, castle.stop, castle.repair, unused)).rejects.toThrow('unexpected search');
  });

  it('does not recommend the very move a conflicting search marked wrong', async () => {
    const first = script(['d7d5', 0], ['d7d5', -130], ['c4d3', 130]);
    expect((await checkCounterplay(castle, 'd7d5', 'd5c4', first.analyse)).status).toBe('uncertain');
    const line = script(['d7d6', 0], ['d7d5', 0], ['e1g1', 20], ['d5c4', 240]);
    expect((await checkCounterplay(castle, 'd7d5', 'd5c4', line.analyse)).status).toBe('uncertain');
    const fix = script(['c4d3', 30], ['c4d3', -150]);
    expect((await checkRepair(castle, 'd7d5', 'c4d3', fix.analyse)).status).toBe('uncertain');
  });

  it('abstains when the refuted plan still passes as a repair or the suggested replacement fails', async () => {
    const old = script(['d7d5', 0], ['d7d5', 0], ['c4d3', 4], ['d5c4', 230], ['e1g1', -45]);
    const session = counterplaySession(old.analyse);
    expect((await checkCounterplay(castle, 'd7d5', 'd5c4', session)).status).toBe('uncertain');
    expect((await checkRepair(castle, 'd7d5', 'e1g1', session)).status).toBe('accepted');
    expect(old.calls).toHaveLength(5);
    const fix = script(
      ['d7d5', 0], ['d7d5', 0], ['c4d3', 4], ['d5c4', 230], ['e1g1', -230], ['d5c4', 230], ['c4d3', -120],
    );
    expect((await checkCounterplay(castle, 'd7d5', 'd5c4', fix.analyse)).status).toBe('uncertain');
    expect(fix.calls).toHaveLength(7);
  });

  it('handles illegal moves locally and drops a result received after cancellation', async () => {
    expect(counterplayLine(castle, 'b4c3')).toBeUndefined();
    expect((await checkCounterplay(castle, 'b4c3', 'd5c4', unused)).reason).toBe('unavailable');
    expect((await checkCounterplay(castle, 'd7d5', 'd5c8', unused)).reason).toBe('illegal');
    expect((await checkRepair(castle, 'd7d5', 'e1h1', unused)).reason).toBe('illegal');
    const controller = new AbortController();
    const pending = checkRepair(castle, castle.stop, castle.repair, async (fen, opts) => {
      expect(opts.signal).toBe(controller.signal);
      controller.abort();
      return { fen, depth: 0, lines: [] };
    }, controller.signal);
    await expect(pending).rejects.toBeInstanceOf(EngineCancelled);
    await expect(findCounterplay([], 'black', unused, controller.signal)).rejects.toBeInstanceOf(EngineCancelled);
  });

  it('uses the actual notation when the learner changes what the plan captures', () => {
    const card = position('b8c6', [], '1n2k3/3p4/8/8/B7/8/8/4K3 w - - 0 14');
    expect(counterplayLine(card, 'a4b3')?.plan.san).toBe('Nc6');
    expect(counterplayLine(card, 'a4c6')?.plan.san).toBe('Nxc6');
  });
});

function position(plan: string, moves: string[] = [], startFen = INITIAL_FEN): Counterplay {
  const fen = playLine(startFen, moves).at(-1)?.fenAfter ?? startFen;
  return { ...castle, startFen, fen, moves, side: otherSide(turnOf(fen)), ply: moves.length + 2, plan };
}

describe('one session per exercise and Engine', () => {
  it('separates histories that reach the exact same FEN and never shares between workers', async () => {
    const a = position('e7e5', ['g1f3', 'g8f6', 'b1c3', 'b8c6']);
    const b = position('e7e5', ['b1c3', 'b8c6', 'g1f3', 'g8f6']);
    expect(a.fen).toBe(b.fen);
    const first = script(['d7d5', 0], ['d7d5', 0], ['e7e5', 200], ['d7d5', 0]);
    const session = counterplaySession(first.analyse);
    expect((await checkRepair(a, 'd2d4', 'd7d5', session)).status).toBe('accepted');
    expect((await checkRepair(b, 'd2d4', 'd7d5', session)).status).toBe('rejected');
    expect((await checkRepair(a, 'd2d4', 'd7d5', session)).status).toBe('accepted');
    expect(first.calls).toHaveLength(4);
    const other = counterplaySession(script(['e7e5', 200], ['d7d5', 0]).analyse);
    expect((await checkRepair(a, 'd2d4', 'd7d5', other)).status).toBe('rejected');
  });

  it('never caches a cancelled or stale response and checks cancellation on a hit', async () => {
    const stop = new AbortController();
    const worker = script(['c4b3', 300], ['c4b3', 300], ['c4d3', 0], ['c4b3', 0]);
    const session = counterplaySession(async (fen, opts) => {
      const out = await worker.analyse(fen, opts);
      if (worker.calls.length === 1) stop.abort();
      if (worker.calls.length === 2) out.fen = INITIAL_FEN;
      return out;
    });
    const run = (signal?: AbortSignal) => checkRepair(castle, castle.stop, 'c4b3', session, signal);
    await expect(run(stop.signal)).rejects.toBeInstanceOf(EngineCancelled);
    expect((await run()).status).toBe('uncertain');
    expect((await run()).status).toBe('accepted');
    await expect(run(stop.signal)).rejects.toBeInstanceOf(EngineCancelled);
    expect((await run()).status).toBe('accepted');
    expect(worker.calls).toHaveLength(4);
  });
});

describe('the line ends when the game ends', () => {
  it('stops on the third occurrence, fifty moves, stalemate, insufficient material and mate', async () => {
    const cycle = ['g1f3', 'g8f6', 'f3g1', 'f6g8'];
    for (const [card, q] of [
      [position('e2e4', [...cycle, ...cycle.slice(0, 3)]), 'f6g8'],
      [position('g8f6', [], INITIAL_FEN.replace('0 1', '98 1')), 'g1f3'],
      [position('a8a7', [], 'k7/3Q4/2K5/8/8/8/8/8 w - - 0 1'), 'd7c7'],
      [position('e1e2', [], '4k3/8/8/8/8/8/1b6/R3K3 b - - 0 1'), 'b2a1'],
      [position('d8h4', ['f2f3', 'e7e5']), 'g2g4'],
    ] as const) {
      expect(counterplayLine(card, q)).toBeUndefined();
      expect((await checkCounterplay(card, q, 'a2a3', unused)).reason).toBe('ended');
    }
  });

  it('scores terminal submissions directly with no search past mate or draw', async () => {
    const mate = position('g2g4', ['f2f3']);
    const proof = script(['e7e5', 0], ['e7e5', 0], ['e2e4', 0], ['g2g4', -950], ['e2e4', 0]);
    expect(await checkCounterplay(mate, 'e7e5', 'd8h4', proof.analyse)).toMatchObject({
      status: 'accepted', feedback: 'That reply gives checkmate.',
    });
    expect(proof.calls).toHaveLength(5);
    const repeat = position('f3g1', ['g1f3', 'g8f6', 'f3g1', 'f6g8', 'g1f3']);
    const escape = script(['g8f6', -100], ['g8f6', -100], ['e2e4', 175], ['f3g1', 0], ['f6g8', 0], ['e2e4', 175]);
    expect(await checkCounterplay(repeat, 'g8f6', 'f6g8', escape.analyse)).toMatchObject({
      status: 'accepted', feedback: expect.stringContaining('third time'),
    });
    expect(escape.calls).toHaveLength(6);
    const draw = position('e7e5', [], INITIAL_FEN.replace('0 1', '98 1'));
    // With a draw worth zero, going from +0.55 to zero is an Inaccuracy.
    for (const cp of [54, 55, 90, 91]) {
      const repair = script(['e7e5', cp]);
      expect((await checkRepair(draw, 'g1f3', 'g8f6', repair.analyse)).status).toBe(cp === 54 ? 'accepted' : 'rejected');
      expect(repair.calls).toHaveLength(1);
    }
  });
});
