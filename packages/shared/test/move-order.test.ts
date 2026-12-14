// Public Lichess games (CC0). Check the offline examples against Reviews made by the actual
// desktop Engine, then vary one condition at a time with scripted scores on legal boards.
import { describe, expect, it } from 'vitest';
import { createNodeEngine } from '../../backend/src/engine/node-engine.ts';
import { EngineService } from '../../backend/src/engine/service.ts';
import type { GradedMove } from '../src/analysis.ts';
import { legalMoves, outcomeOfLine, playLine, playUci, positionKey, turnOf } from '../src/chess.ts';
import type { Analysis } from '../src/engine.ts';
import { checkMoveOrder, isInterruption, moveOrderCandidates, moveOrderExample } from '../src/move-order.ts';

const engine = new EngineService(() => createNodeEngine(1), { depth: 10, multiPv: 5 });
const bishop = moveOrderExample();
const start = bishop.played[0].fenBefore;
const moves = bishop.played.map(m => m.uci);

describe('which move first, checked on the desktop Engine', () => {
  it.each(['bishop', 'mate'] as const)('reproduces the offline %s example from a Review of the actual line', async name => {
    const example = moveOrderExample(name);
    const review = await engine.gradeGame(example.played.map(m => m.uci), example.played[0].fenBefore);
    const before = structuredClone(review);
    const orders = moveOrderCandidates(review, example.side);
    const calls: string[] = [];
    const found = await checkMoveOrder(orders, fen => {
      calls.push(fen);
      return engine.analyse(fen);
    });
    expect(review).toEqual(before);
    expect(found).toBeDefined();
    // The offline copy keeps only each line's first move, the one a Player can try.
    expect({ ...found, replies: found?.replies.map(c => ({ ...c, pv: [c.uci] })) }).toEqual(example);
    expect(example.played[2].fenAfter).toBe(example.swapped[2].fenAfter);
    const { contrast, reply, swapped } = example;
    if (!('answer' in contrast)) throw new Error('Expected the same reply with a new answer');
    expect(contrast.laterReply.uci).toBe(reply.uci);
    expect(playUci(reply.fenAfter, contrast.answer.uci)).toBeUndefined();
    expect(playUci(contrast.laterReply.fenAfter, contrast.answer.uci)).toEqual(contrast.answer);
    if (name === 'bishop') {
      expect(calls).toEqual([swapped[0].fenAfter, reply.fenAfter, contrast.laterReply.fenAfter]);
      expect([reply.san, contrast.laterReply.san, contrast.answer.san]).toEqual(['Qxg5', 'Qxg5', 'Nxg5']);
    } else {
      expect(calls).toEqual([swapped[0].fenAfter, contrast.laterReply.fenAfter]);
      expect([reply.san, contrast.laterReply.san, contrast.answer.san]).toEqual(['Qxf7#', 'Qxf7+', 'Qxf7']);
      expect(legalMoves(reply.fenAfter)).toEqual([]);
      expect(legalMoves(contrast.laterReply.fenAfter)).toHaveLength(3);
    }
  });

  it('rejects the same black queen and knight moves when the knight can safely go first', async () => {
    const fen = 'rnbqk1nr/pp3ppp/2pb4/3p4/3P4/2NB1N2/PPP2PPP/R1BQK2R b KQkq - 3 6';
    const review = await engine.gradeGame(['d8e7', 'c1e3', 'g8f6'], fen);
    expect(review[0]?.candidates[0]?.uci).toBe('g8f6');
    expect(playLine(fen, ['g8f6', 'c1e3', 'd8e7'])[2]?.fenAfter).toBe(review[2]?.fenAfter);
    const orders = moveOrderCandidates(review, 'black');
    expect(orders).toEqual([]);
    expect(await checkMoveOrder(orders, () => { throw new Error('Nothing to search'); })).toBeUndefined();
  });
});

/** Mark both moves sound to isolate the rule tests from the Engine's judgment. */
function sample(fen = start, ucis = moves): GradedMove[] {
  const played = playLine(fen, ucis);
  expect(played).toHaveLength(ucis.length);
  return played.map((move, i) => ({
    ...move, ply: i + 1, side: turnOf(move.fenBefore), grade: 'Best', winLoss: 0, playedScore: { cp: 0 },
    candidates: [{ uci: move.uci, san: move.san, pv: [move.uci], score: { cp: 0 } }],
  }));
}

const queen = '2r4k/8/8/8/8/8/4P3/2Q4K w - - 0 1';
const queenMoves = ['c1d1', 'h8h7', 'e2e4'];
const capture = 'rn1qkbnr/ppp2ppp/3p4/4p3/4P3/2N2b2/PPPPBPPP/R1BQK2R w KQkq - 0 5';

describe('the two orders', () => {
  it('requires the Player’s own two sound moves and a legal swap with a changed defence', () => {
    expect(moveOrderCandidates(sample(), 'black')).toEqual([]);
    expect(moveOrderCandidates(sample(start, ['g1f3', 'f8g7', 'f3g5']), 'white')).toEqual([]); // no knight on f3 yet
    expect(moveOrderCandidates(sample(start, ['h2h3', 'f8g7', 'c1g5']), 'white')).toEqual([]); // Qxg5 works either way
    for (const i of [0, 2]) {
      const review = sample();
      review[i]!.grade = 'Inaccuracy';
      expect(moveOrderCandidates(review, 'white')).toEqual([]);
      review[i]!.grade = 'Good';
      review[i]!.playedScore = { cp: -51 };
      expect(moveOrderCandidates(review, 'white')).toEqual([]);
    }
  });

  it('checks en passant rights, while different move counters alone are harmless', () => {
    const [order] = moveOrderCandidates(sample(queen, queenMoves), 'white');
    expect(order?.interruptions[0]?.contrast).toEqual({ kind: 'moved', piece: 'queen', square: 'c1' });
    expect(order?.played[2].fenAfter).not.toBe(order?.swapped[2].fenAfter);
    const pawn = '2r4k/8/8/8/3p4/8/4P3/2Q4K w - - 0 1';
    const played = sample(pawn, queenMoves);
    const swapped = sample(pawn, [...queenMoves].reverse());
    expect(positionKey(played[2]!.fenAfter)).toMatch(/ e3$/);
    expect(positionKey(swapped[2]!.fenAfter)).toMatch(/ -$/);
    expect(moveOrderCandidates(played, 'white')).toEqual([]);
  });

  it('rejects a supposed new defender that could already recapture from its original square', () => {
    const fen = '6bk/8/8/6Q1/8/8/8/K2R4 w - - 0 1';
    const line = ['d1d2', 'h8h7', 'g5d5'];
    expect(playLine(fen, ['g5d5', 'g8d5', 'd1d5']).at(-1)?.san).toBe('Rxd5');
    expect(playLine(fen, [...line, 'g8d5', 'd2d5']).at(-1)?.san).toBe('Rxd5');
    expect(moveOrderCandidates(sample(fen, line), 'white')).toEqual([]);
  });

  it('keeps the game before the order and rules out even an intermediate third occurrence', () => {
    const fen = bishop.swapped[0].fenAfter;
    const back = ['g8f6', 'g5c1', 'f6g8'];
    const [order] = moveOrderCandidates(sample(fen, [...back, ...moves]), 'white');
    expect(order?.ply).toBe(4);
    expect(order?.history.moves).toHaveLength(3);
    const prefix = ['b8c6', 'b1c3', 'c6b8', 'c3b1', ...back];
    expect(outcomeOfLine(fen, playLine(fen, [...prefix, 'c1g5']))?.reason).toBe('repetition');
    expect(moveOrderCandidates(sample(fen, [...prefix, ...moves]), 'white')).toEqual([]);
  });

  it('finds the bishop that can escape, except when the swapped line crosses fifty moves first', () => {
    const line = ['e2f3', 'b8c6', 'c3d5'];
    const [order] = moveOrderCandidates(sample(capture, line), 'white');
    expect(order?.interruptions[0]?.contrast).toEqual({ kind: 'escaped', piece: 'bishop', square: 'f3' });
    expect(moveOrderCandidates(sample(capture.replace('0 5', '98 5'), line), 'white')).toEqual([]);
  });
});

function scripted(...answers: [string, number][][]) {
  const calls: string[] = [];
  async function analyse(fen: string): Promise<Analysis> {
    const lines = answers[calls.length];
    if (!lines) throw new Error('Unexpected search');
    calls.push(fen);
    return { fen, depth: 10, lines: lines.map(([move, cp]) => ({ depth: 10, score: { cp }, pv: [move] })) };
  }
  return { calls, analyse };
}

describe('the interruption', () => {
  const orders = moveOrderCandidates(sample(), 'white');

  it('rejects a strong early reply when the particular capture is harmless, even on a second search', async () => {
    const different = scripted([['f8e7', 350], ['d8g5', 10]]);
    expect(await checkMoveOrder(orders, different.analyse)).toBeUndefined();
    const recovered = scripted([['d8g5', 350]], [['g1f3', 0]]);
    expect(await checkMoveOrder(orders, recovered.analyse)).toBeUndefined();
    const stillHurts = scripted([['d8g5', 350]], [['g1f3', -300]], [['f3g5', -300]]);
    expect(await checkMoveOrder(orders, stillHurts.analyse)).toBeUndefined();
  });

  it('can show a checked capture even when the Engine also likes a different reply', async () => {
    const script = scripted([['f8e7', 350], ['d8g5', 300], ['f7f6', 0]], [['g1f3', -300]], [['f3g5', 500]]);
    const order = await checkMoveOrder(orders, script.analyse);
    if (!order) throw new Error('Missing order');
    expect(order.reply.san).toBe('Qxg5');
    expect(order.replies.map(c => isInterruption(order, c))).toEqual([true, true, false]);
  });

  it('bounds all attempts together, rejects a wrong board and lets the caller handle disconnection', async () => {
    const [order] = moveOrderCandidates(sample(queen, queenMoves), 'white');
    if (!order) throw new Error('Missing order');
    const failed = scripted([['c8c1', 300]], [['h1g2', 0]], [['c8c1', 300]], [['h1g2', 0]]);
    expect(await checkMoveOrder(Array(8).fill(order), failed.analyse)).toBeUndefined();
    expect(failed.calls).toHaveLength(4);
    const wrong = scripted([['d8g5', 350]]);
    expect(await checkMoveOrder(orders, () => wrong.analyse(start))).toBeUndefined();
    await expect(checkMoveOrder(orders, () => Promise.reject(new Error('offline')))).rejects.toThrow('offline');
  });
});
