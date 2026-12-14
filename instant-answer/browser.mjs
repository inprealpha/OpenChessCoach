// Run as node browser.mjs CHECKOUT BOOK.json.gz chromium|webkit [1|2] [mode,mode] [output.json.gz].
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { join, resolve } from 'node:path';
import { readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync, gzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { engineProfile } from './profile.mjs';

const [path, fixture, name, count = '1', use = 'book,cold,no-clear', destination] = process.argv.slice(2);
const root = resolve(path);
const fromCheckout = createRequire(join(root,'package.json'));
const { rolldown } = fromCheckout('rolldown');
const browserType = fromCheckout('playwright')[name];
const bundle = await rolldown({
  input:fileURLToPath(new URL('./experiment.mjs',import.meta.url)),
  platform:'browser',
  plugins:[{ name:'checkout', resolveId(id) {
    if (id.startsWith('checkout/')) return join(root,id.slice(9));
  } }],
});
const { output } = await bundle.generate({format:'iife',minify:true});
await bundle.close();
const code=output[0].code;
const digest = engineProfile(root);
const encoded = readFileSync(fixture);
const book = JSON.parse(gunzipSync(encoded));
assert.equal(digest,book.digest);
const modes = use.split(',');
const trials = [
  ['castle'], ['guard'], ['bishop'], ['knight'],
  ['guard','c1e3','e3c5','d7d6'], ['knight','c6a5','d8g5'],
  ['guard','d3d4','d4c5','e5d4'],
  ['castle','b7b5','b5c4'], ['guard','b2b4','b4c5'], ['knight','c8g4','g4d1'],
];
// Serve only the page bundle and the four stock assets, on a temporary loopback port.
const assets = [];
const server = createServer((req,res) => {
  res.setHeader('Cross-Origin-Opener-Policy','same-origin');
  res.setHeader('Cross-Origin-Embedder-Policy','require-corp');
  const url = req.url.split('?')[0];
  if (url === '/') {
    res.setHeader('Content-Type','text/html; charset=utf-8');
    return res.end('<!doctype html><meta charset=utf-8><script src="/test.js"></script>');
  }
  if (url === '/readings.json') {
    res.setHeader('Content-Type','application/json');
    res.setHeader('Content-Encoding','gzip');
    return res.end(encoded);
  }
  if (url === '/test.js') {
    res.setHeader('Content-Type','text/javascript; charset=utf-8');
    return res.end(code);
  }
  if (/^\/engine\/stockfish-18-lite(-single)?\.(js|wasm)$/.test(url)) {
    assets.push(url.slice(8));
    res.setHeader('Content-Type',url.endsWith('.js')?'text/javascript':'application/wasm');
    return res.end(readFileSync(join(root,'node_modules/stockfish/bin',url.slice(8))));
  }
  res.statusCode=404;
  res.end();
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
let browser;
try {
  browser=await browserType.launch({headless:true});
  const page=await browser.newPage();
  let workers=0;
  page.on('worker',()=>workers++);
  page.on('pageerror',err=>console.error(err.message));
  await page.goto('http://127.0.0.1:'+server.address().port);
  const config={digest,trials,threads:Number(count),modes,depth:9};
  const result=await page.evaluate(async args=>{
    const start=performance.now();
    const book=await (await fetch('/readings.json')).json();
    const loadMs=+(performance.now()-start).toFixed(3);
    return { loadMs, ...await globalThis.compare({...args,book}) };
  },config);
  if (modes.length === 1 && modes[0] === 'book') assert.equal(workers + assets.length,0);
  assert(result.isolated);
  const report={name,version:browser.version(),threads:Number(count),digest,trials,assets,workers,...result};
  writeFileSync(destination ?? name+'-'+count+'.json.gz',gzipSync(JSON.stringify(report)));
  for (const { mode,starts,records } of result.output) {
    console.log(name, count, mode, 'starts', starts.length, 'searches', records.reduce((n,c)=>n+c.calls.length,0),
      'proof milliseconds',records.map(r=>r.firstMs).join(' '));
  }
  if (result.coverage) console.log({ workers, assets, loadMs:result.loadMs, timed:result.coverage.timed });
} finally {
  await browser?.close();
  server.close();
  server.closeAllConnections();
}
