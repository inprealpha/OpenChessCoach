// Run with Node 22.18+ from an OpenChessCoach checkout with npm ci already done.
// Supply the checkout as the first argument if running from another directory.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { gunzipSync } from 'node:zlib';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const root = pathToFileURL(resolve(process.argv[2] || '.') + '/');
const src = new URL('packages/shared/src/', root);
const prior = new URL('./before.ts', import.meta.url);
// Release adaptation. Let the prepared-data loader read the archived bytes
// without editing the checkout or duplicating the compressed readings.
const prepared = new URL('packages/web/src/book/prepared.json', root);
const archived = process.argv[3] === '--archived'
  ? gunzipSync(readFileSync(new URL('../instant-answer/readings.json.gz', import.meta.url))) : null;
const hash = data => createHash('sha256').update(data).digest('hex');
const source = Object.fromEntries(['counterplay','counterplay-feedback','counterplay-contrast','counterplay-review',
  'counterplay-search','grader','chess','coach/explain'].map(name => [name, hash(readFileSync(new URL(name + '.ts', src)))]));
source.before = hash(readFileSync(prior));

// Change just the feedback logic, keeping the grading rules and all support
// code identical. The historical file's relative imports resolve in shared.
registerHooks({ load(url, context, next) {
  if (archived && url === prepared.href) return { format: 'json', shortCircuit: true, source: archived };
  return next(url, context);
}, resolve(specifier, context, next) {
  if (context.parentURL === prior.href) return next(specifier, { ...context, parentURL: new URL('counterplay-feedback.ts', src).href });
  return next(specifier, context);
} });
const before = await import(prior.href);
const after = await import(new URL('counterplay-feedback.ts', src));
const { legalMoves, piecesOf, playLine } = await import(new URL('chess.ts', src));
const { checkCounterplay, checkRepair, counterplayExample, counterplayLine } = await import(new URL('counterplay.ts', src));
const { preparedExample } = await import(new URL('packages/web/src/book/prepared.ts', root));
const data = JSON.parse(archived ?? readFileSync(prepared, 'utf8'));
const games = JSON.parse(readFileSync(new URL('packages/shared/test/fixtures/graded-games.json', root), 'utf8'));
globalThis.__COUNTERPLAY_ENGINE__ = data.digest;
const unexpected = () => { throw new Error('Unexpected Engine request'); };
const details = [], results = [], gaps = [];

for (const name of Object.keys(data.cards)) {
  const card = counterplayExample(name);
  const session = preparedExample(name, unexpected);
  const stats = {
    name, proofs: 0, acceptedProofs: 0, uncertain: 0, repairs: 0, acceptedRepairs: 0, comparisons: 0,
    instantBefore: 0, checkedOnlyBefore: 0, added: 0, unexplained: 0,
  };
  for (const q of legalMoves(card.fen)) {
    const line = counterplayLine(card, q);
    if (!line) continue;
    const replies = [];
    for (const r of legalMoves(line.plan.fenAfter)) {
      const proof = await checkCounterplay(card, q, r, session);
      stats.proofs++;
      if (proof.status === 'uncertain') stats.uncertain++;
      if (proof.status === 'accepted') replies.push(r);
    }
    if (!replies.length) continue;
    stats.acceptedProofs += replies.length;
    for (const y of legalMoves(line.opponent.fenAfter)) {
      stats.repairs++;
      if ((await checkRepair(card, q, y, session)).status !== 'accepted') continue;
      stats.acceptedRepairs++;
      for (const r of replies) {
        stats.comparisons++;
        const args = [card, q, r, y];
        const original = before.counterplayFeedback(...args);
        const current = after.counterplayFeedback(...args);
        if (original) {
          assert.deepEqual(current, original);
          stats.instantBefore++;
          continue;
        }
        const checked = await before.checkedCounterplayFeedback(...args, session);
        if (checked) {
          assert.equal(current, undefined);
          assert.deepEqual(await after.checkedCounterplayFeedback(...args, session), checked);
          stats.checkedOnlyBefore++;
          continue;
        }
        // Even the optional checked path must use no additional searches.
        assert.deepEqual(await after.checkedCounterplayFeedback(...args, unexpected), current);
        const [first, plan, reply] = playLine(card.fen, [q, card.plan, r]);
        const [change] = playLine(first.fenAfter, [y]);
        if (current) {
          stats.added++;
          const actor = (fen, square) => piecesOf(fen).find(piece => piece.square === square && piece.color === card.side);
          const a = actor(plan.fenAfter, current.planSquare);
          const b = actor(change.fenAfter, current.repairSquare);
          assert(a && b && a.role === b.role);
          assert.deepEqual(current.continuation, []);
        } else stats.unexplained++;
        details.push({ name, q, r, y, line: [first.san, plan.san, reply.san], repair: change.san, current: current || null });
        gaps.push(args);
      }
    }
  }
  assert.equal(stats.comparisons, stats.instantBefore + stats.checkedOnlyBefore + stats.added + stats.unexplained);
  results.push(stats);
}
const totals = Object.fromEntries(Object.keys(results[0]).slice(1).map(k => [k, results.reduce((sum, row) => sum + row[k], 0)]));
const grouped = entries => new Set(entries.map(({name, q, r}) => [name, q, r].join(' '))).size;
const proofsWithGaps = { before: grouped(details), after: grouped(details.filter(entry => !entry.current)) };

// An independent specificity check. Pretend each non-top game move is the
// plan and the recorded top choice is the repair. Try both the opponent's
// actual move and the recorded top reply, counting duplicates just once.
// These are ungraded controls, never Player recommendations.
const controls = { games: games.games.length, positions: 0, comparisons: 0, before: 0, added: [] };
for (const { moves } of games.games) {
  for (let i = 1; i + 1 < moves.length; i++) {
    const setup = moves[i-1], plan = moves[i], response = moves[i+1];
    const choice = plan.candidates[0]?.uci;
    if (!choice || choice === plan.uci) continue;
    controls.positions++;
    const card = { startFen: moves[0].fenBefore, moves: moves.slice(0, i-1).map(m => m.uci),
      fen: setup.fenBefore, ply: i+1, side: plan.side, plan: plan.uci };
    for (const r of new Set([response.uci, response.candidates[0]?.uci].filter(Boolean))) {
      const args = [card, setup.uci, r, choice];
      controls.comparisons++;
      const old = before.counterplayFeedback(...args);
      const current = after.counterplayFeedback(...args);
      if (old) {
        assert.deepEqual(current, old);
        controls.before++;
      } else if (current) controls.added.push({ ply: i+1, r, choice, current });
    }
  }
}

// Timings include validating the history, on the original gaps only.
// Alternate order on every pass. No timing is a product performance gate.
const durations = { before: { wall: [], cpu: [] }, after: { wall: [], cpu: [] } };
for (let pass = 0; pass < 12; pass++) for (const args of gaps) {
  for (const name of pass % 2 ? ['before', 'after'] : ['after', 'before']) {
    const fn = name === 'before' ? before : after;
    const cpuStart = process.cpuUsage();
    const start = performance.now();
    fn.counterplayFeedback(...args);
    durations[name].wall.push(performance.now() - start);
    const cpu = process.cpuUsage(cpuStart);
    durations[name].cpu.push((cpu.user + cpu.system) / 1000);
  }
}
const timing = {};
for (const [name, values] of Object.entries(durations)) {
  timing[name] = {};
  for (const [clock, samples] of Object.entries(values)) {
    samples.sort((a,b) => a-b);
    const quantile = p => Number(samples[Math.max(0, Math.ceil(samples.length * p)-1)]?.toFixed(3) ?? 0);
    timing[name][clock] = { unit: 'ms', samples: samples.length, median: quantile(0.5), p95: quantile(0.95), max: quantile(1) };
  }
}
const report = {
  node: process.version, source, engineDigest: data.digest, nodes: data.nodes, readingsSha256: hash(JSON.stringify(data)),
  savedReadings: Object.values(data.cards).flatMap(c => c.positions).reduce((n, pos) => n + pos[2].length, 0),
  results, totals, proofsWithGaps, details, controls, timing,
};
console.log(JSON.stringify(report, null, 2));
