// Run with Node 24 from the OpenChessCoach repo root. Add --count for the full knight test.
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
const load = path => import(pathToFileURL(resolve('packages', path)));
const { counterplayExample, counterplayLine, checkCounterplay, checkRepair } = await load('shared/src/counterplay.ts');
const { legalMoves, playUci, uciToSan } = await load('shared/src/chess.ts');
const { gradeMove } = await load('shared/src/grader.ts');
const { createNodeEngine } = await load('backend/src/engine/node-engine.ts');
const engine = await createNodeEngine(1);
const analyse = (fen, opts) => engine.analyse(fen, opts);
const knight = counterplayExample('knight');
const guard = counterplayExample('guard');
const castle = counterplayExample('castle');
const fen = '6k1/pb1q2p1/5p1p/2P5/3p4/P5P1/1BP2P1P/3Q2K1 b - - 0 25';
const mate = { startFen: fen, fen, moves: [], side: 'white', ply: 2, plan: 'd1f1',
  played: 'd7c6', stop: 'd7c6', gameReply: 'c6h1', keep: 'b7c6', reply: 'c6h1', repair: 'f2f3' };
for (const [card, q, r, subject] of [
  [knight, 'd6d5', 'd5c4', 'first'],
  [knight, 'c6d4', 'd6d5', 'reply'],
  [guard, 'c4b5', 'b5c6', 'plan'],
  [mate, 'd7c6', 'd4d3', 'reply'],
  [castle, 'd7d5', 'b4c3', 'reply'],
]) {
  const { opponent, plan } = counterplayLine(card, q);
  const result = await checkCounterplay(card, q, r, analyse);
  const [at, extra, test] = subject === 'first' ? [card.fen, [], q]
    : subject === 'plan' ? [opponent.fenAfter, [q], card.plan] : [plan.fenAfter, [q, card.plan], r];
  const history = { startFen: card.startFen, moves: [...card.moves, ...extra] };
  const opts = { nodes: 150000, multiPv: 1, clearHash: true, history };
  const best = (await analyse(at, opts)).lines[0];
  const played = (await analyse(at, { ...opts, searchMoves: [test] })).lines[0];
  const { grade } = gradeMove({ best: best.score, played: played.score,
    isTopMove: best.pv[0] === test, givesMate: uciToSan(at, test).endsWith('#') });
  console.log(opponent.san, plan.san, uciToSan(plan.fenAfter, r), result.status, subject, grade,
    'best', uciToSan(at, best.pv[0]), best.score, 'played', played.score, result.feedback);
  if (subject === 'plan') console.log('Original plan as repair', (await checkRepair(card,q,card.plan,analyse)).status);
}
if (process.argv.includes('--count')) {
  const moves = legalMoves(knight.fen);
  let legal = 0;
  const accepted = [];
  for (const q of moves) {
    const line = counterplayLine(knight, q);
    if (!line || !playUci(line.plan.fenAfter,'d8g5')) continue;
    legal++;
    if ((await checkCounterplay(knight, q, 'd8g5', analyse)).status === 'accepted') accepted.push(line.opponent.san);
  }
  console.log('Legal first moves', moves.length, 'Qxg5 legal', legal, 'credited', accepted.length, accepted.join(' '));
}
