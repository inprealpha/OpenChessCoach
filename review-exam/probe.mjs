// Offline. Read a Paper checkout with its lockfile dependencies installed.
// Emit only chess moves and aggregates. Do not export game headers or player records.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const root = process.argv[2];
if (!root) throw new Error('Usage: node probe.mjs PAPER_CHECKOUT');
const load = path => import(pathToFileURL(resolve(root, 'packages', path)).href);
const { createNodeEngine } = await load('backend/src/engine/node-engine.ts');
const { EngineService } = await load('backend/src/engine/service.ts');
const { EngineTool } = await load('backend/src/coach/engine-tool.ts');
const { checkedRepliesFor } = await load('backend/src/reviews.ts');
const { gradeGame } = await load('shared/src/analysis.ts');
const { parseSinglePgn } = await load('shared/src/pgn.ts');
const { pickKeyMoments } = await load('shared/src/key-moments.ts');
const { compareReply, replyQuestion } = await load('shared/src/reply-comparison.ts');
const { options, checkedPair } = await load('web/src/score/score.ts');
const { playUci, moveLabel, INITIAL_FEN, playSan } = await load('shared/src/chess.ts');
const { isSoundGrade } = await load('shared/src/grader.ts');

const examples = [
  'f3 e5 g4 Qh4#',
  'e4 e5 Qh5 Nc6 Bc4 Nf6 Qxf7#',
  'e4 e5 Nf3 Nc6 Bc4 Nd4 Nxe5 Qg5 Nxf7 Qxg2 Rf1 Qxe4+ Be2 Nf3#',
  'e4 e5 Nf3 d6 d4 Bg4 dxe5 Bxf3 Qxf3 dxe5 Bc4 Nf6 Qb3 Qe7 Nc3 c6 Bg5 b5 Nxb5 cxb5 Bxb5+ Nbd7 O-O-O Rd8 Rxd7 Rxd7 Rd1 Qe6 Bxd7+ Nxd7 Qb8+ Nxb8 Rd8#',
  'e4 e5 Nf3 d6 Bc4 Bg4 Nc3 g6 Nxe5 Bxd1 Bxf7+ Ke7 Nd5#',
  'e4 e5 Nf3 Nc6 Bc4 Bc5 b4 Bxb4 c3 Ba5 d4 exd4 O-O d3 Qb3 Qf6 e5 Qg6 Re1 Nge7 Ba3 b5 Qxb5 Rb8 Qa4 Bb6 Nbd2 Bb7 Ne4 Qf5 Bxd3 Qh5 Nf6+ gxf6 exf6 Rg8 Rad1 Qxf3 Rxe7+ Nxe7 Qxd7+ Kxd7 Bf5+ Ke8 Bd7+ Kf8 Bxe7#',
  'e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 d5 exd5 Nxd5 Nxf7 Kxf7 Qf3+ Ke6 Nc3 Ncb4 a3 Nxc2+ Kd1 Nxa1 Nxd5',
  'Nf3 Nf6 c4 g6 Nc3 Bg7 d4 O-O Bf4 d5 Qb3 dxc4 Qxc4 c6 e4 Nbd7 Rd1 Nb6 Qc5 Bg4 Bg5 Na4 Qa3 Nxc3 bxc3 Nxe4 Bxe7 Qb6 Bc4 Nxc3 Bc5 Rfe8+ Kf1 Be6 Bxb6 Bxc4+ Kg1 Ne2+ Kf1 Nxd4+ Kg1 Ne2+ Kf1 Nc3+ Kg1 axb6 Qb4 Ra4 Qxb6 Nxd1 h3 Rxa2 Kh2 Nxf2 Re1 Rxe1 Qd8+ Bf8 Nxe1 Bd5 Nf3 Ne4 Qb8 b5 h4 h5 Ne5 Kg7 Kg1 Bc5+ Kf1 Ng3+ Ke1 Bb4+ Kd1 Bb3+ Kc1 Ne2+ Kb1 Nc3+ Kc1 Rc2#',
];
const games = examples.map((line, i) => {
  let fen = INITIAL_FEN;
  const moves = line.split(' ').map(san => {
    const move = playSan(fen, san);
    assert.ok(move, 'Illegal example move ' + san);
    fen = move.fenAfter;
    return move.uci;
  });
  return { id: 'E' + (i + 1), moves, startFen: INITIAL_FEN };
});
const file = resolve(root, 'packages/shared/test/fixtures/lichess-games.pgn');
const records = readFileSync(file, 'utf8').replaceAll('\r', '').trim().split(/\n\n(?=\[Event )/);
for (const [i, pgn] of records.entries()) {
  const { moves, startFen } = parseSinglePgn(pgn);
  games.push({ id: 'F' + (i + 1), moves, startFen });
}
assert.equal(new Set(games.map(g => g.startFen + g.moves.join(' '))).size, games.length);

const settings = { depth: 10, multiPv: 5 };
const sf = await createNodeEngine(1);
const searches = { initialGrading: 0, checks: 0, regrades: 0 };
let phase = 'initialGrading';
// Only calls reaching Stockfish count. EngineService can reuse a cached analysis.
const measured = {
  analyse(...args) {
    searches[phase]++;
    return sf.analyse(...args);
  },
};
const service = new EngineService(async () => measured, settings);
const count = (record, name) => { record[name] = (record[name] ?? 0) + 1; };
const totals = {
  games: games.length, plies: 0, moments: 0, scriptedChecks: 0, refused: 0, pairs: 0,
  legalPairs: 0, attackQuestions: 0, reversed: 0, continuation: {}, savedGrade: {}, checkGrade: {},
};
const belowGood = [];
for (const game of games) {
  phase = 'initialGrading';
  const moves = await gradeGame(measured, game.moves, settings, game.startFen);
  assert.equal(moves.length, game.moves.length);
  totals.plies += moves.length;
  const moments = ['white', 'black'].flatMap(s => pickKeyMoments(moves, s));
  totals.moments += moments.length;
  for (const m of moments) {
    const tool = new EngineTool(service, m.fenBefore);
    const choices = options({ moves, moments }, m, m.side);
    const selected = choices.filter(o => o.played || o.best);
    assert.equal(selected.length, 2);
    for (const candidate of selected) {
      const [first, , follow] = candidate.moves;
      totals.scriptedChecks++;
      phase = 'checks';
      const check = await tool.ask({ line: [first.san] });
      if (check.refused) totals.refused++;
      const saved = checkedRepliesFor(m, tool.calls);
      const pair = checkedPair({ ...m, checkedReplies: saved }, first, choices);
      if (!pair) continue;
      totals.pairs++;
      const [left, right] = pair.map(p => playUci(first.fenAfter, p.uci));
      assert.ok(left && right && left.uci !== right.uci);
      totals.legalPairs++;
      if (replyQuestion(first, pair)) totals.attackQuestions++;
      const prefix = [...moves.slice(0, m.ply - 1), first];
      const comparison = follow && compareReply(game.startFen, prefix, left, follow, right.uci);
      count(totals.continuation, comparison?.kind ?? (follow ? 'unavailable' : 'noThirdPly'));
      if (comparison?.kind === 'same') {
        const answer = playUci(right.fenAfter, comparison.answer.uci);
        assert.ok(answer);
        const reverse = compareReply(game.startFen, prefix, right, answer, left.uci);
        assert.equal(reverse?.kind, 'same');
        assert.equal(reverse.answer.uci, follow.uci);
        assert.equal(reverse.answer.fenAfter, follow.fenAfter);
        totals.reversed++;
      }
      phase = 'regrades';
      const a = (await service.grade(first.fenAfter, left.uci)).move;
      const b = (await service.grade(first.fenAfter, right.uci)).move;
      count(totals.savedGrade, a.grade);
      count(totals.checkGrade, b.grade);
      if (!isSoundGrade(a.grade) || !isSoundGrade(b.grade)) {
        const show = move => ({ san: move.san, grade: move.grade, score: move.playedScore });
        belowGood.push({
          game: game.id, moment: moveLabel(m.fenBefore, m.san), followed: first.san,
          replyingSide: a.side, saved: show(a), checked: show(b),
        });
      }
    }
  }
}
console.log(JSON.stringify({ settings, totals, searches, belowGood }, null, 2));
