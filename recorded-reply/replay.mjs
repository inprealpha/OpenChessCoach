import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const [dir, before, after, depthText, archiveSHA256] = process.argv.slice(2);
const depth = Number(depthText);
assert([10,14].includes(depth));
const load = (rev, path) => import(pathToFileURL(resolve(dir, rev, 'packages', path)));
const old = await load(before, 'web/src/reasoning/positions.ts');
const fixed = await load(after, 'web/src/reasoning/positions.ts');
const { INITIAL_FEN, playLine, legalMoves, turnOf, outcomeOf } = await load(after, 'shared/src/chess.ts');
const { gradeFromAnalyses, candidatesFrom } = await load(after, 'shared/src/analysis.ts');
const { createNodeEngine } = await load(after, 'backend/src/engine/node-engine.ts');
const version = name => JSON.parse(readFileSync(resolve(dir, after, 'node_modules', name, 'package.json'))).version;
assert.equal(version('chessops'), '0.15.1');
assert.equal(version('stockfish'), '18.0.8');
const panel = readFileSync(resolve(dir, 'panel.json'));
const panelSHA256 = createHash('sha256').update(panel).digest('hex');
assert.equal(panelSHA256, '98cc26780d37e9cccf2c590fb114ff697bf766e1cb554bc1483fd1294317fbb1');
const { games, skippedNonstandard, rows } = JSON.parse(panel);
const ranking = createHash('sha256');
const paired = [];

const states = () => ({absent:0, no:0, yes:0});
const reasons = () => ({nonCapture:0, kingCapture:0, terminalCapture:0});
const empty = () => ({
  positions:0, transition:{absent:states(),no:states(),yes:states()},
  oldShown:0, oldRecorded:0, newShown:0, newRecorded:0, disappeared:0, appeared:0,
  sameCapture:0, otherCapture:0, otherSquare:0, changedWitnessSet:0, opposite:0,
  oldYesNewNo:0, oldNoNewYes:0,
  disappearedRecordedReply:reasons(), appearedPreviouslyRankedReply:reasons(),
  namedAlternatives:0, namedRecorded:0, checkedLegalMoves:0, checkedNone:0,
  changedRanking:0
});
const totals = {all:empty(), bothAvailable:empty(), fallback:empty()};
const take = choice => choice.prompts.find(p => p.question === 'take');
const codes = p => p.witnesses.map(m => m.uci).sort();
const state = p => !p ? 'absent' : p.witnesses.length ? 'yes' : 'no';
const key = p => p?.last.uci;

function verify(app, p, expected, row) {
  const independent = row.options[expected];
  const actual = row.moves[row.ply];
  assert.equal(!!p, !!independent, 'eligibility');
  if (!p) return;
  assert.equal(key(p), expected);
  assert.equal(p.last.fenBefore, row.fen);
  assert.equal(p.last.fenAfter, independent.fen);
  assert.equal(p.fen, independent.fen);
  assert.equal(p.side, turnOf(independent.fen));
  assert.deepEqual(p.played.map(m => m.uci), expected === actual ? row.moves.slice(row.ply+1) : []);
  if (app === fixed) assert.equal(p.alternative, expected === actual ? undefined : true);
  assert.deepEqual(codes(p), independent.answers);
  assert.deepEqual(legalMoves(p.fen).sort(), independent.legal);
  assert.equal(app.assess(p, 'none').correct, independent.answers.length === 0);
  for (const m of independent.legal)
    assert.equal(app.assess(p, m).correct, independent.answers.includes(m));
}

function reason(fen, reply) {
  const [move] = playLine(fen, [reply]);
  if (!move.san.includes('x')) return 'nonCapture';
  if (move.san.startsWith('K')) return 'kingCapture';
  assert(outcomeOf(move.fenAfter));
  return 'terminalCapture';
}

function record(s, a, b, offered, actual, first, reordered, row) {
  s.positions++;
  s.transition[state(a)][state(b)]++;
  s.changedRanking += +reordered;
  if (a) {
    s.oldShown++;
    if (key(a) === actual) s.oldRecorded++;
  }
  if (b) {
    s.newShown++;
    if (key(b) === actual) s.newRecorded++;
  }
  if (a && !b) {
    s.disappeared++;
    s.disappearedRecordedReply[reason(row.fen, actual)]++;
  }
  if (!a && b) {
    s.appeared++;
    s.appearedPreviouslyRankedReply[reason(row.fen, first)]++;
  }
  if (a && b) {
    if (key(a) === key(b)) s.sameCapture++;
    else {
      s.otherCapture++;
      if (key(a).slice(2,4) !== key(b).slice(2,4)) s.otherSquare++;
      if (codes(a).join() !== codes(b).join()) s.changedWitnessSet++;
      if (state(a) !== state(b)) {
        s.opposite++;
        if (state(a) === 'yes') s.oldYesNewNo++;
        else s.oldNoNewYes++;
      }
    }
  }
  if (offered) {
    if (offered.alternative) s.namedAlternatives++;
    else s.namedRecorded++;
  }
  for (const p of [a,b]) if (p) {
    s.checkedNone++;
    s.checkedLegalMoves += row.options[key(p)].legal.length;
  }
}

const engine = await createNodeEngine(1);
try {
  for (const row of rows) {
    const { ply, moves, fen, group } = row;
    const actual = moves[ply];
    const game = playLine(INITIAL_FEN, moves).map((m, i) =>
      ({ ...m, ply:i+1, side:turnOf(m.fenBefore), candidates:[] }));
    assert.deepEqual(game.map(m => m.uci), moves);
    assert.equal(game[ply].fenBefore, fen);
    assert.deepEqual(legalMoves(fen).sort(), row.allowed);
    const analysis = await engine.analyse(fen, {depth, multiPv:5});
    assert(analysis.depth >= depth);
    const raw = candidatesFrom(analysis);
    assert(raw.length && raw.length <= 5 && raw.every(m => row.allowed.includes(m.uci)));
    // Only the candidate ordering is used. Supplying a listed move avoids an
    // unnecessary post-reply search. The recorded game itself stays unchanged.
    const ranked = gradeFromAnalyses(ply+1, raw[0].uci, analysis, undefined,
      { startFen:INITIAL_FEN, moves:game.slice(0,ply) }).candidates;
    const reordered = ranked.some((m,i) => m.uci !== raw[i].uci);
    game[ply].candidates = ranked;
    const first = ranked[0].uci;
    ranking.update(ranked.map(m => m.uci).join(' ')+'\n');
    const a = take(old.questionsFor(game, ply));
    const b = take(fixed.questionsFor(game, ply));
    verify(old, a, first, row);
    verify(fixed, b, actual, row);

    // The specific alternative is still available only on an explicit offer.
    const offer = fixed.questionsFor(game, ply, {practiceQuestion:'take', practiceReplyUci:first});
    assert.deepEqual(offer.suggested, a ? {...a,...(first === actual ? {} : {alternative:true})} : undefined);
    assert.deepEqual(take(offer), offer.suggested ?? b);
    game[ply].candidates = [];
    assert.deepEqual(take(fixed.questionsFor(game, ply)), b);
    // Same order at both depths. Keep per-position comparisons only in RAM.
    const relation = a && b ? (key(a) === key(b) ? 'recorded' : 'switched')
      : a ? 'disappeared' : b ? 'appeared' : 'neither';
    paired.push({group, first, relation, old:state(a), fixed:state(b),
      changed:!!(a && b && codes(a).join() !== codes(b).join())});
    for (const groupStats of [totals.all, totals[group]])
      record(groupStats, a, b, offer.suggested, actual, first, reordered, row);
    if (totals.all.positions % 100 === 0) console.error('depth', depth, 'positions checked', totals.all.positions);
  }
} finally {
  engine.dispose();
}
for (const t of Object.values(totals)) {
  assert.equal(t.newRecorded, t.newShown);
  assert.equal(t.oldRecorded, t.sameCapture);
  assert.equal(t.oldShown, t.sameCapture + t.otherCapture + t.disappeared);
  assert.equal(t.newShown, t.sameCapture + t.otherCapture + t.appeared);
  assert.equal(t.oldShown - t.oldRecorded, t.namedAlternatives);
  assert.equal(t.oldNoNewYes + t.oldYesNewNo, t.opposite);
}
assert.equal(totals.fallback.opposite, 0);
writeFileSync(resolve(dir, 'cases-'+depth+'.json'), JSON.stringify(paired));
console.log(JSON.stringify({
  before, after, archiveSHA256, panelSHA256,
  engine:{stockfish:version('stockfish'), depth, multiPv:5, threads:1,
          rankingSHA256:ranking.digest('hex')},
  chessops:version('chessops'), chess:'1.11.2', games, skippedNonstandard,
  noEligiblePosition:games-rows.length, ...totals
}, null, 2));
