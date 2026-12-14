// Node 24, with dependencies already installed in the application checkout.
// Usage: node check.mjs /path/to/OpenChessCoach
// Reference app revision: c492a86edfe775454a7909daddbdea615b5893d3.
// Pure in-memory checks of the production functions, without opening a browser,
// a database, or a network connection. Only the app's bundled examples are used.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

if (process.argv.length !== 3) throw Error('Usage: node check.mjs /path/to/OpenChessCoach');
const file = path => resolve(process.argv[2], 'packages', path);
const load = path => import(pathToFileURL(file(path)).href);
const base = 'web/src/reasoning/';
const inputs = ['shared/src/chess.ts', 'shared/src/coach/types.ts',
  ...['positions.ts', 'practice.ts', 'data.json'].map(f => base + f)];
const sha256 = Object.fromEntries(inputs.map(f => [
  f, createHash('sha256').update(readFileSync(file(f))).digest('hex'),
]));
const { INITIAL_FEN, playLine, turnOf } = await load('shared/src/chess.ts');
const { PRACTICE_QUESTIONS } = await load('shared/src/coach/types.ts');
const { idsFor, assess, matchInGame } = await load(base + 'positions.ts');
const { today, due, nextBoard, openBoard, answerBoard, readRecord } = await load(base + 'practice.ts');
const { reserve } = JSON.parse(readFileSync(file(base + 'data.json'), 'utf8'));

// 'none' is correct exactly when no move demonstrates the requested idea.
// Predict ONLY this binary fact. In particular the predictor never names
// a move, so a correct prediction of existence is not a successful attempt.
const noneIsRight = prompt => assess(prompt, 'none').correct;
const orders = { checked: 0, oppositeCorrect: 0, alwaysNoneCorrect: 0, moveRequired: 0 };
const overlaps = { reviewLines: 0, matched: 0, identicalFen: 0, firstAnswersRecorded: 0 };
const ids = new Set();
const positions = new Set();
const day = today();

for (const question of PRACTICE_QUESTIONS) {
  const held = idsFor(question, 'reserve');
  assert.equal(held.length, 2);
  assert.deepEqual(reserve[question].map(row => row.id), held);
  for (const [i, row] of reserve[question].entries()) {
    // Enumerate both first draws explicitly, never sample an order.
    const pick = () => (i + 0.5) / held.length;
    const saved = { question, since: day - 2, visits: [] };
    const first = nextBoard(saved, true, pick);
    assert.equal(first.id, row.id);
    ids.add(first.id);
    positions.add(first.fen);

    // Experiment 1. Model an opening yesterday with 'Show me'. Today only
    // the other reserve is available. Guess before looking at that board.
    const opened = openBoard(saved, first, day - 1);
    const helped = answerBoard(opened, first, 'help');
    assert.equal(helped.visits[0].answer, 'help');
    const guessNone = !noneIsRight(first);
    assert.deepEqual(due(helped, day), [held[1 - i]]);
    const second = nextBoard(helped, true, () => 0);
    assert.equal(second.id, held[1 - i]);
    const actualNone = noneIsRight(second);
    orders.checked++;
    orders.oppositeCorrect += Number(guessNone === actualNone);
    orders.alwaysNoneCorrect += Number(actualNone);
    orders.moveRequired += Number(!actualNone);

    // Experiment 2, independent of experiment 1. Present the same history as
    // an eligible game's move list. Select the exact decision in Review.
    // Recapture prompts start one ply after the player's decision.
    const prefix = row.moves.split(' ');
    const full = prefix.concat(row.played.split(' '));
    const line = playLine(INITIAL_FEN, full).map((m, j) => ({
      ...m, ply: j + 1, side: turnOf(m.fenBefore),
    }));
    assert.equal(line.length, full.length);
    const cursor = prefix.length - Number(question === 'take');
    const match = matchInGame(line, line[cursor - 1].side, question, cursor);
    overlaps.reviewLines++;
    assert.equal(match?.ply, cursor);
    assert.equal(match.initial.question, question);
    overlaps.matched++;
    const response = match.initial.witnesses[0]?.uci ?? 'none';
    assert.equal(assess(match.initial, response).correct, true);

    // Review attempts are deliberately absent from this local record. Model
    // saving the question yesterday and force the corresponding draw today.
    // This constructs a possible overlap. It does not estimate its frequency.
    const record = { question, since: day - 1, visits: [] };
    const later = nextBoard(record, true, pick);
    assert.equal(later.fen, match.initial.fen);
    overlaps.identicalFen++;
    const answered = answerBoard(openBoard(record, later, day), later, response);
    assert.deepEqual(readRecord(answered)?.visits, [{ id: row.id, day, answer: response }]);
    overlaps.firstAnswersRecorded++;
  }
}

assert.equal(ids.size, 2 * PRACTICE_QUESTIONS.length);
assert.equal(positions.size, ids.size);
assert.equal(orders.oppositeCorrect, orders.checked);
assert.equal(orders.alwaysNoneCorrect, orders.moveRequired);
console.log(JSON.stringify({
  questions: PRACTICE_QUESTIONS.length, distinctReservedBoards: positions.size,
  orders, overlaps, sha256,
}, null, 2));
