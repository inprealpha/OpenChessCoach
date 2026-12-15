import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { cpus, availableParallelism } from 'node:os';
import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import assert from 'node:assert/strict';
import { prepare } from './variants.mjs';

const warm = Number(process.env.WARM ?? 30), n = Number(process.env.N ?? 200);
for (const k of [warm,n]) assert(Number.isInteger(k) && k > 0 && k % 10 === 0);
const sha = file => createHash('sha256').update(readFileSync(file)).digest('hex');
const files = prepare();
const variants = ['earliest','king','strict','kingScreen','strictScreen'];
const lock = JSON.parse(readFileSync('package-lock.json'));
const deps = {};
for (const dep of ['chessops','playwright','vite','vitest']) {
  const key = 'node_modules/' + dep;
  const version = JSON.parse(readFileSync(key + '/package.json')).version;
  assert.equal(lock.packages[key].version, version, dep);
  deps[dep] = version;
}
const meta = { pin:process.argv[2], lock:sha('package-lock.json'), variants,
  sourceHashes:files.map(sha), node:process.version, cpu:cpus()[0].model,
  affinity:availableParallelism(), deps, warm, n };
assert.equal(meta.affinity, 1);
assert.equal(meta.sourceHashes[0], '79e8fe73a1657d7a2a6a53c71ab5aec5453508b502cb2fe061639c90a4342aef');
execFileSync(process.execPath, [
  'node_modules/vitest/vitest.mjs', 'run', 'packages/web/test',
  '--maxWorkers=1', '--no-file-parallelism', '--reporter=json', '--outputFile=tests.json'
], {encoding:'utf8', env:{ ...process.env,NO_COLOR:'1' }});
const suite = JSON.parse(readFileSync('tests.json','utf8'));
assert(suite.success);
assert.equal(suite.testResults.length, 10);
assert.equal(suite.numPassedTests, suite.numTotalTests);
meta.unitTests = { files: suite.testResults.length, passed:suite.numPassedTests };
console.error('Unit tests', meta.unitTests);
const { run } = await import('./bench.mjs');
console.error('Measuring Node', process.version, warm, n);
const node = run(warm, n);
const { build } = await import('vite');
const built = await build({
  configFile:false, logLevel:'error',
  build:{ target:'es2022', write:false, minify:true,
    lib:{ entry:'bench.mjs', name:'Bench', formats:['iife'] } }
});
const output = (Array.isArray(built) ? built[0] : built).output;
assert.equal(output.length, 1);
const { chromium } = await import('playwright');
const browser = await chromium.launch({headless:true,args:['--disable-background-networking','--disable-component-update']});
let chrome;
try {
  meta.chromium = browser.version();
  const ctx = await browser.newContext({offline:true,serviceWorkers:'block'});
  const requests = [];
  await ctx.route('**/*', route => { requests.push(route.request().url()); return route.abort(); });
  const page = await ctx.newPage();
  assert.equal(page.url(), 'about:blank');
  await page.addScriptTag({content:output[0].code});
  console.error('Measuring Chromium',meta.chromium,warm,n);
  chrome = await page.evaluate(([w,n]) => Bench.run(w,n), [warm,n]);
  assert.deepEqual(requests, []);
  assert.deepEqual(node.info,chrome.info);
  assert.deepEqual(node.orders,chrome.orders);
  assert.equal(node.compared,chrome.compared);
  await ctx.close();
} finally {
  await browser.close();
}
meta.guardsPerRuntime = node.compared;
meta.observedCallsPerRuntime = n*variants.length*node.info.length;
function quantile(a, p) {
  return a.slice().sort((x,y) => x-y)[Math.ceil(a.length*p) - 1] / 1000;
}
function summarize(run) {
  return Object.fromEntries(run.info.map(({name},i) => {
    const timings = run.samples[i];
    const rows = timings.map((arr,j) => {
      assert.equal(arr.length,n);
      const paired = arr.map((x,k) => x-timings[0][k]);
      return [variants[j],{p50:quantile(arr,.5), p95:quantile(arr,.95),
        pairedMedian:quantile(paired,.5), pairedP95:quantile(paired,.95)}];
    });
    return [name,Object.fromEntries(rows)];
  }));
}
const result = { meta, cases:node.info, ms:{node:summarize(node),chromium:summarize(chrome)} };
if (process.env.RAW === '1') {
  const samples = { unit:'us', order:'case,variant,round', orders:node.orders, node:node.samples, chromium:chrome.samples };
  result.samplesGzipBase64 = gzipSync(JSON.stringify(samples),{level:9}).toString('base64');
}
console.log(format(result));
function format(result) {
  return JSON.stringify(result)
    .replaceAll('},{"name":','},\n{"name":')
    .replaceAll('},"cases":[','},\n"cases":[\n')
    .replaceAll('],"ms":{','],\n"ms":{\n')
    .replaceAll('}},"','}},\n"')
    .replaceAll('}}},"','}}},\n"')
    .replaceAll('}}}},"','}}}},\n"');
}
