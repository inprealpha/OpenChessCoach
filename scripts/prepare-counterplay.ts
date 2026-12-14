// Rebuild with node scripts/prepare-counterplay.ts. Pass --check for a full
// independent comparison (several minutes). The fast CI test replays the file.
// Only the four public Lichess examples (CC0) and their legal variations enter it.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { legalMoves, playLine, playUci } from '@chess-coach/shared/chess';
import {
  checkCounterplay, checkRepair, counterplayExample, counterplayLine, counterplaySession, type CounterplayExample,
} from '@chess-coach/shared/counterplay';
import { checkedCounterplayFeedback } from '@chess-coach/shared/counterplay-feedback';
import { CHECK_NODES } from '@chess-coach/shared/counterplay-search';
import type { Analysis, Engine } from '@chess-coach/shared/engine';
import { createNodeEngine } from '../packages/backend/src/engine/node-engine.ts';
import type { PreparedReadings } from '../packages/web/src/book/prepared.ts';
import { stockfishBuild } from './stockfish-build.ts';

type CardReadings = PreparedReadings['cards'][CounterplayExample];
const output = new URL('../packages/web/src/book/prepared.json', import.meta.url);
const digest = () => stockfishBuild(new URL('../packages/backend/package.json', import.meta.url)).digest;

async function prepare(name: CounterplayExample, engine: Engine): Promise<CardReadings> {
  const card = counterplayExample(name);
  const { startFen, moves } = card;
  const positions: CardReadings['positions'] = [];
  const completed = new Map<string, Analysis>();

  // Record only requests made by the actual grader. Keep restricted and
  // unrestricted searches separate even when both return the same move.
  const session = counterplaySession(async (fen, options) => {
    const { history, searchMoves } = options;
    assert(options.nodes === CHECK_NODES && options.multiPv === 1 && options.clearHash && options.reproducible);
    assert(!options.depth && !options.movetime && (!searchMoves || searchMoves.length === 1));
    assert(history && history.startFen === startFen);
    assert.deepEqual(history.moves.slice(0, moves.length), moves);
    const suffix = history.moves.slice(moves.length);
    const key = JSON.stringify([fen, suffix, searchMoves]);
    const known = completed.get(key);
    if (known) return known;
    const path = playLine(card.fen, suffix);
    assert.deepEqual(path.map(m => m.uci), suffix);
    assert.equal(path.at(-1)?.fenAfter ?? card.fen, fen);

    const analysis = await engine.analyse(fen, options);
    assert.equal(analysis.fen, fen);
    const top = analysis.lines[0];
    const move = top?.pv[0];
    assert(top && move && top.depth > 0 && Number.isFinite(top.score.cp ?? top.score.mate) && top.score.mate !== 0);
    assert.equal(playUci(fen, move)?.uci, move);
    if (searchMoves) assert.equal(move, searchMoves[0]);
    let position = positions.find(([path, board]) => board === fen && path.join(' ') === suffix.join(' '));
    if (!position) positions.push(position = [suffix, fen, []]);
    position[2].push([!!searchMoves, move, top.score, top.depth]);
    completed.set(key, analysis);
    return analysis;
  });

  for (const q of legalMoves(card.fen)) {
    const line = counterplayLine(card, q);
    if (!line) continue;
    const replies: string[] = [];
    for (const r of legalMoves(line.plan.fenAfter)) {
      if ((await checkCounterplay(card, q, r, session)).status === 'accepted') replies.push(r);
    }
    if (!replies.length) continue;
    const repairs: string[] = [];
    for (const move of legalMoves(line.opponent.fenAfter)) {
      if ((await checkRepair(card, q, move, session)).status === 'accepted') repairs.push(move);
    }
    for (const r of replies) {
      for (const move of repairs) await checkedCounterplayFeedback(card, q, r, move, session);
    }
  }
  console.log(name, completed.size, 'Stockfish searches');
  return { startFen, moves, positions };
}

if (process.argv.length > 2 && process.argv[2] !== '--check') throw new Error('Expected only --check or no arguments.');
const fingerprint = digest();
const engine = await createNodeEngine(1);
const readings: PreparedReadings = {
  digest: fingerprint,
  nodes: CHECK_NODES,
  cards: {
    castle: await prepare('castle', engine),
    guard: await prepare('guard', engine),
    bishop: await prepare('bishop', engine),
    knight: await prepare('knight', engine),
  },
};
assert.equal(digest(), fingerprint, 'Engine changed during preparation');
const json = JSON.stringify(readings);
console.log('Readings SHA-256', createHash('sha256').update(json).digest('hex'));
if (process.argv[2] === '--check') {
  assert.equal(JSON.stringify(JSON.parse(readFileSync(output, 'utf8'))), json, 'Regenerate the built-in example readings.');
} else {
  // Keep adjacent positions on separate lines so a changed reading is visible in a diff.
  writeFileSync(output, json.replaceAll('],[[', '],\n[[') + '\n');
}
