import { walk } from './walk.mjs';
import { legalMoves } from 'checkout/packages/shared/src/chess.ts';
import { BrowserEngine } from 'checkout/packages/web/src/lib/engine/browser-engine.ts';
import { counterplayExample, counterplayLine, counterplaySession, checkCounterplay, checkRepair } from 'checkout/packages/shared/src/counterplay.ts';
import { checkedCounterplayFeedback } from 'checkout/packages/shared/src/counterplay-feedback.ts';
import { prepareExamples } from './example-session.ts';

// A single pass uses an entirely new session for every submission.
globalThis.compare = async ({ book, digest, modes, trials, threads, depth }) => {
  const ms = start => +(performance.now() - start).toFixed(2);
  const prepared = prepareExamples(counterplaySession, digest, book);
  const output = [];
  let worker;
  const startups = [];
  async function engine() {
    if (worker) return worker;
    const start = performance.now();
    for (const n of threads > 1 ? [threads,1] : [1]) {
      const w = new BrowserEngine({ threads:n, deterministic:false, startTimeoutMs:20000 });
      try {
        await w.whenReady();
        startups.push({ threads:n, ms:ms(start) });
        worker = w;
        return w;
      } catch (e) {
        w.dispose();
        if (n === 1) throw e;
      }
    }
  }
  function close() {
    worker?.dispose();
    worker = undefined;
  }
  try {
    for (const mode of modes) {
      const records = [];
      const previous = startups.length;
      for (const [name,a,b,c] of trials) {
        if (mode === 'cold') close();
        if (mode !== 'book' && mode !== 'partial') await engine();
        const card = counterplayExample(name);
        const q = a ?? card.stop;
        const r = b ?? card.reply;
        const calls = [];
        const live = async (fen, opts) => {
          let options = opts;
          if (mode === 'no-clear') options = { ...opts, clearHash:false };
          if (mode === 'clear-only') options = { ...opts, reproducible:false };
          if (mode === 'neither') options = { ...opts, clearHash:false, reproducible:false };
          const analysed = await (await engine()).analyse(fen, options);
          const top=analysed.lines[0];
          calls.push([opts.history.moves.slice(card.moves.length),opts.searchMoves?.[0] ?? null,top.pv[0],top.score,top.depth,top.pv]);
          return analysed;
        };
        const started = performance.now();
        const session = mode==='book' || mode==='partial' ? prepared(name,live) : counterplaySession(live);
        const proof = await checkCounterplay(card,q,r,session);
        const firstMs = ms(started);
        let repair = null, feedback = null;
        if (proof.status === 'accepted') {
          const y = c ?? (a ? proof.repair : card.repair);
          repair = await checkRepair(card,q,y,session);
          if (repair.status === 'accepted') feedback = await checkedCounterplayFeedback(card,q,r,y,session) ?? null;
        }
        const allMs = ms(started);
        records.push({ name,q,r,proof,repair,feedback,firstMs,allMs,calls });
        // Keep completed games apart while giving the next comparison a used hash.
        if (depth && mode !== 'cold' && mode !== 'book' && mode !== 'partial') {
          await worker.analyse(card.fen, { depth, multiPv:3 });
        }
      }
      output.push({ mode, starts:startups.slice(previous), records });
      close();
    }
  } finally {
    close();
  }
  const coverage = modes.includes('book') ? await localCoverage(prepared) : undefined;
  return { output, coverage, isolated:globalThis.crossOriginIsolated };
};

async function localCoverage(prepared) {
  const records = [];
  const timings = { proof:[], repair:[], comparison:[] };
  const record = (...entry) => records.push(JSON.stringify(entry)+'\n');
  function time(fn, key) {
    return async (...args) => {
      const started = performance.now();
      const result = await fn(...args);
      timings[key].push(performance.now()-started);
      return result;
    };
  }
  const cards = await walk({
    legalMoves, counterplayExample, counterplayLine,
    checkCounterplay:time(checkCounterplay,'proof'),
    checkRepair:time(checkRepair,'repair'),
    checkedCounterplayFeedback:time(checkedCounterplayFeedback,'comparison'),
  }, name => prepared(name, () => { throw new Error('uncovered ' + name); }), record);
  const data = new TextEncoder().encode(records.join(''));
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256',data));
  const resultsSha256 = Array.from(hash,b => b.toString(16).padStart(2,'0')).join('');
  const timed = {};
  for (const [key,durations] of Object.entries(timings)) {
    durations.sort((a,b)=>a-b);
    const ms = fraction => +durations[Math.ceil(fraction * durations.length)-1].toFixed(3);
    timed[key] = { count:durations.length, median:ms(.5), p95:ms(.95), max:ms(1) };
  }
  return { cards, resultsSha256, timed };
}
