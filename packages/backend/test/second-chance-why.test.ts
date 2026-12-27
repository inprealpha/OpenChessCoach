import { expect, it } from 'vitest';
import { readLine } from '@chess-coach/shared/coach/explain';
import { whyFails, whyWorks, winsLater } from '@chess-coach/shared/second-chance-why';
import { createNodeEngine } from '../src/engine/node-engine.ts';
import { EngineService } from '../src/engine/service.ts';

// Mistakes from real games (Lichess, July 2014), at the depth whose lines the comments describe.
const engine = new EngineService(() => createNodeEngine(1), { depth: 14, multiPv: 5 });
const analyse = (fen: string, multiPv?: number) => engine.analyse(fen, multiPv);

async function look(fen: string, uci: string) {
  const { move, replies } = await engine.grade(fen, uci);
  const best = move.candidates[0]!;
  return { best, reply: replies[0]!, fails: await whyFails(analyse, fen, uci, replies[0]!, best), works: await whyWorks(analyse, fen, best) };
}

it('finds what a quiet reply threatens', async () => {
  // 7… h5 8. h3: the queen on g4 is attacked.
  const { reply, fails } = await look('rnb1kbnr/pppp1p1p/8/4P1p1/3P1pq1/3B1N2/PPP3PP/RNBQ1RK1 b kq - 4 7', 'h7h5');
  expect(reply.san).toBe('h3');
  expect(fails.threat).toMatchObject({ at: 0, pv: expect.arrayContaining(['h3g4']) });
});

it('looks past a forced exchange for the move that threatens something', async () => {
  // 16… Nc5 17. Nxc5 Bxc5 18. e5 opens the bishop's line to the queen on g6.
  const { fails } = await look('r1b2rk1/pp2npp1/nbp1p1q1/6Pp/4PB1P/1NPB2N1/PP1Q4/2KR3R b - - 3 16', 'a6c5');
  expect(fails.threat).toMatchObject({ at: 2 });
  expect(fails.threat!.pv[0]).toBe('d3g6');
});

it('leaves out a threat the best move allows as well', async () => {
  const fen = 'r1b2rk1/1p2Qp2/6q1/p7/P7/1B6/1PP3PP/R4RK1 w - - 0 25';
  const { reply, fails } = await look(fen, 'c2c4');
  expect(reply.san).toBe('Bh3');
  // Bh3 threatens mate on g2 after 25. Rf6 just the same.
  expect(await whyFails(analyse, fen, 'c2c4', reply, { pv: [], score: { cp: 0 } })).toMatchObject({ threat: { at: 0 } });
  expect(fails.threat).toBeUndefined();
});

it('leaves out a threat the move that failed makes as well', async () => {
  // The rook gives check, and the queen mates on g7 next wherever the king goes.
  const fen = '6k1/5p1p/5B1Q/8/8/8/5PPP/2r1K3 w - - 0 30';
  const line = { pv: ['e1e2'], score: { cp: 100 } };
  expect(await whyWorks(analyse, fen, line)).toMatchObject({ threat: { at: 0, pv: ['h6g7'] } });
  const [failed] = readLine(fen, ['e1d2']);
  expect((await whyWorks(analyse, fen, line, failed!.fenAfter)).threat).toBeUndefined();
});

it('finds what a sound move stops, but not when it only gives a check first', async () => {
  const rook = await look('r1r3k1/5ppp/4p3/1RN5/3n1P2/8/6PP/2R3K1 w - - 1 28', 'b5b7');
  expect(rook.best.san).toBe('Rb2');
  expect(rook.works.stops!.pv[0]).toBe('d4b5');
  // The bishop on c4 is as loose after 12. Qh5+ Kf8 as it was before.
  const bishop = await look('r1bqk1nr/1p4bp/pn1p1p2/2pPp1p1/2B1P3/2N2QBN/PPP2PPP/R3K2R w KQkq - 2 12', 'c4b3');
  expect(bishop.best.san).toBe('Qh5+');
  expect(bishop.works.stops).toBeUndefined();
});

it('leaves out a threat that the move which failed stops as well', async () => {
  // Both queen moves get the queen off the file, and both knight moves guard the knight on e5.
  for (const [fen, uci, best] of [
    ['3r1rk1/pp2q1pp/2p1pp2/4Pb2/2B1p3/2P5/PP3PPP/RN1Q1RK1 w - - 2 15', 'd1b3', 'Qe2'],
    ['r2qkb1r/pp2pppp/2p2nb1/3Pn3/3Qp3/1BN3N1/PPP2PPP/R1B1K2R b KQkq - 1 9', 'f6d7', 'Ned7'],
  ] as const) {
    const { best: line, works } = await look(fen, uci);
    expect(line.san).toBe(best);
    expect(works.stops).toBeDefined();
    const [failed] = readLine(fen, [uci]);
    expect((await whyWorks(analyse, fen, line, failed!.fenAfter)).stops).toBeUndefined();
  }
});

it('tells of mate at once also where the move that failed stops it: the position is about that', async () => {
  // The queen on h4 mates on h7. 13… h5 blocks it, and so does 13… Bf2+, which loses the bishop.
  const fen = 'r1b2rk1/pp5p/nqp1p1p1/2bp2N1/5P1Q/P1N5/1PPP2PP/R1B1K2R b KQ - 4 13';
  const { best } = await look(fen, 'c5f2');
  expect(best.san).toBe('h5');
  const [failed] = readLine(fen, ['c5f2']);
  expect((await whyWorks(analyse, fen, best, failed!.fenAfter)).stops!.pv[0]).toBe('h4h7');
});

it('calls no threat what the other side can trade off or take first', async () => {
  // Qf4+ faces the queen on d2, which can take it.
  const queens = await look('8/8/5q1k/6pp/K7/8/3Q4/8 w - - 0 62', 'd2c3');
  expect(queens.works.stops).toBeUndefined();
  // 14… Nxg3 looks at the rook on f1, but 15. Qxg3 takes the knight.
  const knight = await look('1k1r1b1r/ppp1qp1p/6p1/7n/3pPB2/1B1P3Q/PPP2PPP/R4RK1 w - - 2 14', 'f4g3');
  expect(knight.reply.san).toBe('Nxg3');
  expect(knight.fails.threat).toBeUndefined();
});

it('calls a threat stopped only when what it goes for stays', async () => {
  // 34… cxb4 35. Rd1 still wins the knight, though Black has pawns for it.
  const { best, works } = await look('r7/pp3pk1/6p1/2pBp2p/1P1pP3/P2P4/2Pn2K1/6R1 b - - 1 34', 'a8h8');
  expect(best.san).toBe('cxb4');
  expect(works.stops).toBeUndefined();
});

it('says no threat for a piece that has just been taken back', async () => {
  // 17. Bxb6 axb6: the bishop that would take the rook on d8 is gone.
  const { reply, fails } = await look('3r1rk1/p4pbp/1n4p1/4p3/6b1/4BN2/PPP1BPPP/R3R1K1 b - - 1 16', 'f7f5');
  expect(reply.san).toBe('Bxb6');
  expect(fails.threat?.at).not.toBe(0);
});

it('says material goes later only when it stays gone', () => {
  // 18… Rxf5 19. g4 Rff8 20. gxh5: the knight doesn't come back.
  const fen = 'r5k1/pp4pp/n1p5/4br1n/2b5/P1N2PP1/1P2N1BP/R1B1R1K1 w - - 0 19';
  const line = ['g3g4', 'f5f8', 'g4h5', 'a6c5', 'c1e3', 'c5d3', 'e1d1', 'd3b2', 'd1d7'];
  expect(readLine(fen, line)).toHaveLength(line.length);
  expect(winsLater(fen, { pv: line, score: { cp: 201 } })).toEqual({ from: 2, to: 3 });
  // The line stops too soon to tell, or the Engine doesn't think anything was won.
  expect(winsLater(fen, { pv: line.slice(0, 4), score: { cp: 201 } })).toBeUndefined();
  expect(winsLater(fen, { pv: line, score: { cp: -300 } })).toBeUndefined();
});

it('counts what a line wins from before the move it answers, so taking back wins nothing', () => {
  // 6… Bxf3 7. Qxf3: a bishop for a knight, not a bishop lost.
  const fen = 'rn1qk1nr/ppp3pp/3p1p2/2b1p3/2B1P1b1/2NP1N2/PPP2PPP/R1BQ1RK1 b kq - 2 6';
  const [bxf3] = readLine(fen, ['g4f3']);
  const line = { pv: ['d1f3', 'b8c6', 'f3h5', 'g7g6', 'h5g4', 'c6d4'], score: { cp: 220 } };
  expect(winsLater(bxf3!.fenAfter, line, { fen, san: bxf3!.san })).toBeUndefined();
});
