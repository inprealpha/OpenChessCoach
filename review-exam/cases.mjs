// Offline library-level checks. Requires the two OpenChessCoach checkouts and their npm dependencies.
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const [paperRoot, tableRoot] = process.argv.slice(2);
if (!paperRoot || !tableRoot) throw new Error('Usage: node cases.mjs PAPER_CHECKOUT TABLE_CHECKOUT');
const moduleIn = root => path => import(pathToFileURL(resolve(root, 'packages', path)).href);
const paper = moduleIn(paperRoot), table = moduleIn(tableRoot);
const { createNodeEngine } = await paper('backend/src/engine/node-engine.ts');
const { EngineService } = await paper('backend/src/engine/service.ts');
const { EngineTool } = await paper('backend/src/coach/engine-tool.ts');
const { checkedRepliesFor } = await paper('backend/src/reviews.ts');
const { parseSinglePgn } = await paper('shared/src/pgn.ts');
const { playSan, playLine, legalMoves, outcomeOfLine } = await paper('shared/src/chess.ts');
const { pickKeyMoments } = await paper('shared/src/key-moments.ts');
const { options, checkedPair, chances, value } = await paper('web/src/score/score.ts');
const { mateNote: paperMate } = await paper('web/src/lib/mate-note.ts');
const { mateNote: tableMate } = await table('web/src/lib/mate-note.ts');
const { scoreAfterPly: tableScore } = await table('shared/src/position-score.ts');
const { contrast } = await paper('web/src/score/caption.ts');
const { replyNote } = await paper('web/src/score/reply-note.ts');
const { whyFirst } = await paper('web/src/score/why-first.ts');
const { trade } = await paper('web/src/score/timing.ts');
const { reviewTrade, reviewCaption, continuation } = await table('web/src/lib/review-score.ts');
const engine = new EngineService(() => createNodeEngine(1), { depth: 10, multiPv: 5 });

// Each row supplies an initial position, actual moves, and optionally a legal but suspect capture.
const cases = [
  ['rook', '4R3/pp4pk/1pr3rp/8/1P3P2/P5Pq/3B3P/1Q2R1K1 w - - 6 31', '31.Kh1 h5', 'Rxh5+'],
  ['queen', 'rn2kb1r/ppp1qppp/5n2/4p3/2B1P3/1Q6/PPP2PPP/RNB1K2R w KQkq - 4 8', '8.Nd2 c6', 'Qxc6+'],
  ['recapture', 'r1bq1b1r/ppp3pp/4k3/3np3/2B5/P1N2Q2/1PnP1PPP/R1BK3R b - - 1 10', '10...Qh4 11.Bxd5+', 'Qxd5'],
  ['mate', '5r1k/7p/8/8/2B1p3/1b1N4/P3PP1P/5RKR w - - 0 1', '1.Bg8 Rxg8#'],
  ['disagreement', 'r3r1k1/pp3pbp/1qp1b1p1/2B5/2BP4/Q1n2N2/P4PPP/3R1K1R w - - 4 18', '18.Bxb6 Bxc4+'],
  ['exchange', 'rn1qkbnr/ppp2ppp/3p4/4p3/3PP1b1/5N2/PPP2PPP/RNBQKB1R w KQkq - 1 4', '4.Bf4 exf4'],
  ['mateCount', 'rn1qkbnr/ppp2p1p/3p2p1/4N3/2B1P1b1/2N5/PPPP1PPP/R1BQK2R b KQkq - 0 5', '5...Bxd1 6.Bxf7+ Ke7 7.Nd5#'],
];
const study = (fen, moves) => parseSinglePgn('[SetUp "1"]\n[FEN "' + fen + '"]\n\n' + moves + ' *');
const evidence = [];
for (const [name, fen, actual, test] of cases) {
  const input = study(fen, actual);
  const moves = await engine.gradeGame(input.moves, input.startFen);
  const first = moves[0], moments = pickKeyMoments(moves, first.side);
  assert.ok(moments.includes(first), name);
  const choices = options({ moves, moments }, first, first.side);
  const best = choices[0].moves[0];
  const [reply, answer] = continuation(first, [], [best]);
  const timing = whyFirst(moves, 1) ?? whyFirst(moves, 1, { reply: 'played' });
  const p = paperMate(moves, 1) ?? (timing && trade(timing)) ?? contrast(choices)
    ?? replyNote(choices, { startFen: input.startFen, moves: [] });
  const t = tableMate(moves, 1) ?? reviewTrade(first, moves[1], best, reply, answer);
  const row = {
    name, actual, grade: first.grade, side: first.side,
    savedBest: choices[0].moves.slice(0, 5).map(m => m.san),
    savedScore: first.candidates[0].score, paper: p ?? null,
    table: t ?? { short: reviewCaption(best, reply, answer) },
  };
  if (test) {
    const same = playSan(best.fenAfter, moves[1].san);
    assert.equal(same.uci, moves[1].uci);
    const tryMove = playSan(same.fenAfter, test);
    const { move, replies } = await engine.grade(tryMove.fenBefore, tryMove.uci);
    const better = move.candidates[0];
    row.tested = {
      line: [best.san, same.san, tryMove.san], grade: move.grade, score: move.playedScore,
      reply: replies[0].san, better: better.san, betterScore: better.score,
    };
    assert.equal(move.grade, 'Blunder');
    assert.equal(p, undefined, 'An unsupported capture note was returned');
  }
  if (name === 'mate' || name === 'mateCount') {
    for (const note of [p, t]) assert.match(note.played, /#/);
    assert.equal(p.played, t.played);
  }
  if (name === 'mateCount') {
    row.afterCheck = {
      paper: value(chances({ moves }, 2, 'white')), table: tableScore(moves, 2),
      replies: legalMoves(moves[1].fenAfter), finish: moves.slice(2).map(m => m.san),
    };
    assert.equal(row.afterCheck.paper, 'White M1');
    assert.equal(row.afterCheck.table.score.mate, 1);
    assert.deepEqual(row.afterCheck.replies, ['e8e7']);
  }
  if (name === 'exchange') {
    assert.match(t.better, /Qxf3/);
    assert.doesNotMatch(t.better, /traded/);
  }
  if (name === 'disagreement') {
    const tool = new EngineTool(engine, first.fenBefore);
    await tool.ask({ line: [best.san] });
    const checkedReplies = checkedRepliesFor(first, tool.calls);
    const pair = checkedPair({ ...first, checkedReplies }, best, choices);
    assert.equal(pair?.length, 2);
    row.replyGrades = [];
    for (const item of pair) {
      const { move } = await engine.grade(best.fenAfter, item.uci);
      row.replyGrades.push({ source: item.source, reply: item.label, side: move.side,
        grade: move.grade, score: move.playedScore });
    }
  }
  evidence.push(row);
}

// Record, rather than endorse, how the current rules handle continuing after a claimable draw.
const claims = [];
for (const [game, at] of [
  [parseSinglePgn('1.Nf3 Nf6 2.Ng1 Ng8 3.Nf3 Nf6 4.Ng1 Ng8 5.f3 e5 6.g4 Qh4# 0-1'), 8],
  [study('7k/7n/8/8/8/8/8/K3R3 w - - 98 60', '60.Re4 Nf6 61.Rh4+ Nh7 62.Rxh7+ Kxh7'), 2],
]) {
  const line = playLine(game.startFen, game.moves);
  const graded = await engine.gradeGame(game.moves, game.startFen);
  claims.push({
    initial: game.startFen, moves: game.sans, atPly: at,
    ruleResult: outcomeOfLine(game.startFen, line.slice(0, at))?.reason,
    parsed: line.length, graded: graded.length,
  });
}
console.log(JSON.stringify({ evidence, claims }, null, 2));
