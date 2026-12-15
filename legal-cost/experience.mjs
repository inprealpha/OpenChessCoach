// Optional implementation check. Give the exact reply list to both entry points.
// Histories stop at the check. Reattach the observed reply where there was one.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';

export async function testApp(project) {
  const use = (name, digest) => {
    const path = resolve(project, 'packages', name);
    assert.equal(createHash('sha256').update(readFileSync(path)).digest('hex'), digest);
    return import(pathToFileURL(path));
  };
  const { matchInGame, fromReview, assess } = await use('web/src/reasoning/positions.ts',
    '56e04e498d19b13919c263c0ebe5e1d74f52a9c6ab51eb11dfbba2f5c0584646');
  const { explain, replayText } = await use('web/src/reasoning/answer.ts',
    'c28bc61619894a45b7fa177c18028ae73114ec03a27934f85632cb0b22bb0761');
  const { INITIAL_FEN, playLine } = await use('shared/src/chess.ts',
    '442fc363bf496149ce4b803132c3e03220617e6def0e48c2e60fcd6fed546511');
  const totals = {boards:0, withReply:0, legal:0, qualifying:0, byAttempt:0, byRequest:0};
  const uci = m => m.uci;
  function verify(row, candidates, index) {
    const n = row.moves.length;
    const moves = playLine(INITIAL_FEN, row.actual ? [...row.moves,row.actual] : row.moves)
      .map((m, i) => ({...m,ply:i+1,side:i%2?'black':'white',candidates:i===n ? candidates : []}));
    assert.equal(moves.length, n+Number(Boolean(row.actual)));
    const original = JSON.stringify(moves);
    const saved = matchInGame(moves, moves[n-1].side, 'stay', 0);
    assert.equal(saved?.ply, n);
    const direct = fromReview(moves,n).find(p=>p.question==='stay');
    assert(direct);
    const chosen = row.witness[Math.max(0,index)];
    for (const p of [saved.initial, direct]) {
      assert.equal(p.witnesses[0].uci, chosen);
      assert.deepEqual(p.witnesses.map(uci).sort(), [...row.witness].sort());
      const history = row.actual ? [row.actual] : [];
      assert.deepEqual(p.played.map(uci), history);
      for (const answer of ['none','help']) {
        const view = explain(p, answer);
        const steps = view.steps.map(s=>s.move.uci);
        assert.deepEqual(steps, [...new Set([chosen,...history])]);
        assert(view.reason.includes('with '+p.witnesses[0].san+'.'));
        assert(view.marks.includes(chosen.slice(0,2)));
        assert(view.marks.includes(chosen.slice(2,4)));
        totals.byRequest++;
      }
      for (const move of row.allowed) {
        const result = assess(p, move);
        assert.equal(result.correct, row.witness.includes(move));
        const view = explain(p, move);
        const step = view.steps.find(s=>s.move.uci===move);
        assert(step);
        const replay = replayText(p,step.move);
        assert(replay?.reason && replay?.heading);
        assert(!/undefined|null/.test(replay.reason + replay.heading));
        if(result.correct) {
          assert.equal(view.shown.uci,move);
          assert.deepEqual(replayText(p,view.shown),replay);
        }
        if(row.actual) assert(view.steps.some(s=>s.move.uci===row.actual && s.caption==='In the game'));
        totals.byAttempt++;
      }
    }
    assert.equal(JSON.stringify(moves),original);
    totals.boards++;
    totals.withReply+=Number(Boolean(row.actual));
    totals.legal+=row.allowed.length;
    totals.qualifying+=row.witness.length;
  }
  return {verify,totals};
}
