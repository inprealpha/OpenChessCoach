// Adds to three moves to judge what follows when the Player takes back what the reply took, where the
// Engine's line doesn't: a Player who saw their piece guarded needs to hear why that is no help. Run it
// after data-prep/three-moves.ts, which picks the moves.
//
// Usage: node data-prep/taking-back.ts
import { readFileSync, writeFileSync } from 'node:fs';
import { playUci } from '@chess-coach/shared/chess';
import { guardsOf, readLine } from '@chess-coach/shared/coach/explain';
import type { Score } from '@chess-coach/shared/engine';
import { winningChances } from '@chess-coach/shared/grader';
import { inLanes } from '@chess-coach/shared/lanes';
import { losesSomething } from '@chess-coach/shared/second-chance';
import { NewPositions, type NewPosition } from '../packages/backend/src/new-positions.ts';
import { EnginePool } from '../packages/backend/src/engine/pool.ts';
import { DESKTOP_ENGINE } from '../packages/backend/src/engine/service.ts';

/** As much as a reason shows of it: a mate in five at the most. */
const PLIES = 9;

const file = new URL('../data/new-positions.json', import.meta.url);
const { positions, ...about } = JSON.parse(readFileSync(file, 'utf8')) as { positions: NewPosition[] };
const list = new NewPositions(positions);
const engine = await EnginePool.start(Number(process.env.LANES ?? 4));
let added = 0;
await inLanes(positions.filter((p) => p.three), engine.lanes, async (p) => {
  const answered = list.get(p.position)!.three!;
  for (const [i, m] of p.three!.entries()) {
    delete m.back;
    const { move, replies } = answered[i]!;
    const [reply, next] = readLine(move.fenAfter, replies);
    if (!losesSomething(answered[i]!) || !reply?.captured || next?.capturedAt === reply.to) continue;
    // The best way to take back for the Player: the least for the other side.
    let best: { line: string; score: Score } | undefined;
    for (const { square } of guardsOf(reply.fenAfter, reply.to, move.side)) {
      const take = playUci(reply.fenAfter, square + reply.to) ?? playUci(reply.fenAfter, `${square}${reply.to}q`);
      const line = take && (await engine.analyse(take.fenAfter, { ...DESKTOP_ENGINE, multiPv: 1 })).lines[0];
      if (line && (!best || winningChances(line.score) < winningChances(best.score))) best = { line: [take.uci, ...line.pv.slice(0, PLIES)].join(' '), score: line.score };
    }
    if (best) {
      m.back = best.line;
      added++;
    }
  }
});
engine.dispose();
writeFileSync(file, `${JSON.stringify(about).slice(0, -1)},"positions":[\n${positions.map((p) => JSON.stringify(p)).join(',\n')}\n]}\n`);
console.log('Losing moves with a line after taking back:', added);
