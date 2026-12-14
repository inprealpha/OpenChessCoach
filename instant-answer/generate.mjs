// Run offline at release time. Write only complete, verified search readings.
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { engineProfile } from './profile.mjs';
import { source, submissions } from './positions.mjs';

const [checkout, out = 'readings.json.gz', option] = process.argv.slice(2);
const root = resolve(checkout);
const { createNodeEngine } = await source(root, 'backend/src/engine/node-engine.ts');
const { counterplaySession } = await source(root, 'shared/src/counterplay.ts');
const { CHECK_NODES } = await source(root, 'shared/src/counterplay-search.ts');
const { playUci, playLine } = await source(root, 'shared/src/chess.ts');
const book = { digest:engineProfile(root), nodes:CHECK_NODES, cards:{} };
const engine = await createNodeEngine(1);
const cache = new Map();
const cpu = process.cpuUsage();
function createSession(name, card) {
  const { startFen, moves } = card;
  const item = book.cards[name] ??= { startFen, moves, positions:[] };
  return counterplaySession(async (fen, o) => {
    assert(o.multiPv === 1 && o.nodes === CHECK_NODES && o.clearHash && o.reproducible);
    assert(!o.depth && !o.movetime && (!o.searchMoves || o.searchMoves.length === 1));
    const key = JSON.stringify([name,fen,o.history,o.searchMoves]);
    if (cache.has(key)) return cache.get(key);
    assert.equal(o.history.startFen, startFen);
    assert.deepEqual(o.history.moves.slice(0,moves.length), moves);
    const suffix = o.history.moves.slice(moves.length);
    const steps = playLine(card.fen, suffix);
    assert.deepEqual(steps.map(m => m.uci), suffix);
    assert.equal(steps.at(-1)?.fenAfter ?? card.fen, fen);
    const analysis = await engine.analyse(fen, o);
    assert.equal(analysis.fen,fen);
    const {pv, score, depth} = analysis.lines[0];
    assert(depth > 0 && Number.isFinite(score.cp ?? score.mate) && score.mate !== 0);
    assert.equal(playUci(fen,pv[0])?.uci,pv[0]);
    if (o.searchMoves) assert.equal(o.searchMoves[0],pv[0]);
    let position = item.positions.find(([path, board]) => board === fen && path.join(' ') === suffix.join(' '));
    if (!position) item.positions.push(position = [suffix,fen,[]]);
    position[2].push([!!o.searchMoves,pv[0],score,depth]);
    cache.set(key,analysis);
    return analysis;
  });
}
const results = await submissions(root, createSession, option === '--defaults');
assert.equal(book.digest,engineProfile(root));
const raw = JSON.stringify(book);
const compressed = gzipSync(raw,{level:9});
writeFileSync(out,compressed);
const {user,system} = process.cpuUsage(cpu);
console.log(JSON.stringify({ ...results, roots:cache.size, raw:raw.length, gzip:compressed.length, cpuMs:(user+system)/1000 },null,2));
