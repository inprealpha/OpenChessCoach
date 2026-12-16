import assert from 'node:assert/strict';
import { test } from 'vitest';
import { legalMoves, playLine, playUci, turnOf } from '@chess-coach/shared/chess';
import type { GradedMove } from '@chess-coach/shared/analysis';
import { trials, answer, trade } from '../src/score/timing.ts';
import { whyFirst } from '../src/score/why-first.ts';

// Scores are inert test placeholders. Only the legal positions and line prefixes are inputs to the rule.
function row(fen: string, ply: number, uci: string, ...lines: string[]): GradedMove {
  const p = playUci(fen, uci);
  assert.ok(p, uci);
  const candidates = lines.map(line => {
    const pv = line.split(' ');
    const legal = playLine(fen, pv);
    assert.equal(legal.length, pv.length, line);
    return { uci: pv[0]!, san: legal[0]!.san, score: { cp: 0 }, pv };
  });
  return { ...p, ply, side: turnOf(fen), candidates, grade: 'Good', winLoss: 0, playedScore: { cp: 0 } };
}

function pair(fen: string, x: string, y: string, pv: string, ply = 1): GradedMove[] {
  const first = row(fen, ply, x, pv);
  return [first, row(first.fenAfter, ply + 1, y, y)];
}

function sample(): GradedMove[] {
  const first = row('r1bq1rk1/ppp2ppp/2n5/8/1bBPp3/P4N2/1P3PPP/R1BQ1RK1 w - - 0 11',
    21, 'c4f7', 'a3b4 e4f3 d1f3');
  const reply = row(first.fenAfter, 22, 'f8f7', 'f8f7 f3g5', 'g8f7 f3g5');
  const third = row(reply.fenAfter, 23, 'c1g5', 'f3g5', 'a3b4 e4f3 a1a3');
  return [first, reply, third];
}

test('#32 uses the second later candidate. The played prefix is separate and retaking the rook is legal.', () => {
  const rows = sample();
  const before = JSON.stringify(rows);
  const p = whyFirst(rows, 21);
  assert.ok(p);
  assert.equal(p.kind, 'new-capture');
  assert.equal(p.support, 'graded');
  assert.ok(p.replyBest && p.replyPlayed);
  assert.deepEqual(p.now.map(m => m.san), ['axb4', 'exf3', 'Qxf3']);
  assert.deepEqual(p.wait.map(m => m.san), ['Bxf7+', 'Rxf7']);
  assert.deepEqual(p.later.map(m => m.san), ['axb4', 'exf3', 'Qxf3', 'Rxf3']);
  assert.equal(p.wait[1].fenAfter, p.later[0]?.fenBefore);
  assert.equal(p.capture, p.later.at(-1));
  assert.deepEqual(p.target, { role: 'queen', square: 'f3', color: 'white' });
  assert.deepEqual(p.attacker, { role: 'rook', square: 'f7', color: 'black' });
  assert.deepEqual(p.retakes, ['g2f3']);
  assert.ok(!legalMoves(p.now.at(-1)!.fenAfter).some(u => u.slice(2,4) === 'f3'));
  assert.equal(JSON.stringify(rows), before);
});

test('No delayed engine prefix requires explicit conditional opt-in', () => {
  const rows = sample().slice(0,2);
  assert.equal(whyFirst(rows, 21), undefined);
  assert.equal(whyFirst(rows, 21, {allowConditional: true})?.support, 'conditional');
});

test('The stored reply line can corroborate a legal alternative without turning it into a game move', () => {
  const [first] = sample();
  const second = row(first!.fenAfter, 22, 'g8f7', 'f8f7 a3b4 e4f3 a1a3', 'g8f7 f3g5');
  const rows = [first!, second];
  const p = whyFirst(rows, 21);
  assert.ok(p && !p.replyPlayed && p.replyBest);
  assert.equal(p.support, 'reply-pv');
  assert.match(trade(p)!.played, /^If Black replies Rxf7,/);
  assert.equal(whyFirst(rows, 21, { reply:'played', allowConditional:true }), undefined);
});

test('A saved line that repeats the delayed recapture is not overruled', () => {
  const [a,b,c] = sample();
  assert.equal(whyFirst([a!,b!,row(c!.fenBefore,23,c!.uci,'f3g5','a3b4 e4f3 d1f3')],21),undefined);
});

test('The direct check now permits a knight capture after waiting', () => {
  const rows = pair('r2qkbnr/1b1p2pp/p1p1p3/4p3/2B2B2/2N5/PPP2PPP/R2QK2R w KQkq - 0 10',
    'f4e5','g8f6','d1h5',19);
  const p=whyFirst(rows,19);
  assert.equal(p?.support,'direct');
  assert.deepEqual(p?.later.map(m => m.san),['Qh5+','Nxh5']);
});

test('The e-pawn has left and no other piece can take the queen back', () => {
  const rows=pair('r1b2rk1/ppp3pp/2n5/2q1pp2/4P3/1P3N2/P1P1BPPP/R2Q1RK1 w - - 0 15',
    'e4f5','c8f5','d1d5 c5d5 e4d5',29);
  assert.equal(whyFirst(rows,29),undefined);
  const p=whyFirst(rows,29,{allowConditional:true});
  assert.equal(p?.kind,'no-recapture');
  assert.deepEqual(p?.now.map(m=>m.san),['Qd5+','Qxd5','exd5']);
  assert.deepEqual(p?.later.map(m=>m.san),['Qd5+','Qxd5']);
  assert.deepEqual(p?.retakes,[]);
});

test('Taking the queen would allow immediate mate', () => {
  const rows=pair('4r1k1/ppp2ppp/3p2q1/4r3/4P3/2P2QPb/PP1N1P1P/R3R1K1 w - - 2 18','d2c4','e5e4','f3f4');
  const line=playLine(rows[1]!.fenAfter,['f3f4','e4f4','e1e8']);
  assert.equal(line.at(-1)?.san,'Rxe8#');
  assert.equal(whyFirst(rows,1),undefined);
});

test('A pinned knight attacks h5 geometrically but cannot legally take there', () => {
  const rows=pair('5kn1/8/8/8/8/4p3/5P2/3QKR2 w - - 0 1','f2e3','g8f6','d1h5');
  const after = playUci(rows[1]!.fenAfter,'d1h5')!;
  assert.ok(!legalMoves(after.fenAfter).includes('f6h5'));
  assert.equal(whyFirst(rows,1),undefined);
});

test('Reject castling, en passant and promotion in the wait even where a tempting capture exists', () => {
  for (const [fen,x] of [
    ['4k1n1/8/8/8/8/8/8/3QK2R w K - 0 1','e1g1'],
    ['4k1n1/8/8/Pp6/8/8/8/3QK3 w - b6 0 2','a5b6'],
    ['4k1n1/P7/8/8/8/8/8/3QK3 w - - 0 1','a7a8n'],
  ] as const) {
    const rows=pair(fen,x,'g8f6','d1h5');
    assert.equal(playLine(rows[1]!.fenAfter,['d1h5','f6h5']).length,2);
    assert.equal(whyFirst(rows,1),undefined);
  }
});

test('Wrong ply, missing reply and inconsistent position do not create a lesson', () => {
  const rows=sample();
  assert.equal(whyFirst(rows,20),undefined);
  assert.equal(whyFirst(rows.slice(0,1),21),undefined);
  rows[1]!.fenBefore=rows[2]!.fenBefore;
  assert.equal(whyFirst(rows,21,{allowConditional:true}),undefined);
});

test('change just the rook reply, withhold the capture, and recompute the check on f3', () => {
  const proof = whyFirst(sample(), 21)!;
  const [first, later, other] = trials(proof, ['f8f7', 'g8f7', 'g8h8']);
  assert.ok(first && later && other);
  assert.deepEqual(first.path.map((m) => m.san), ['axb4', 'exf3', 'Qxf3']);
  assert.deepEqual(later.path.map((m) => m.san), ['Bxf7+', 'Rxf7', 'axb4', 'exf3', 'Qxf3']);
  assert.deepEqual(other.path.map((m) => m.san), ['Bxf7+', 'Kxf7', 'axb4', 'exf3', 'Qxf3+']);
  assert.equal(later.answer?.san, 'Rxf3');
  assert.ok(!first.answer && !other.answer);
  assert.match(answer(proof, first), /pawn on f7 blocks the rook on f8/);
  assert.match(answer(proof, later), /rook on f7.*queen on f3.*gxf3/);
  assert.equal(answer(proof, later, later.answer),
    'Black’s rook took White’s queen on f3. If White plays gxf3, it’s a queen for a rook.');
  assert.equal(answer({ ...proof, retakes: [] }, later, later.answer), 'Black’s rook took White’s queen on f3.');
  assert.match(answer(proof, other), /king on f7 blocks the rook on f8.*Qxf3\+ gives check/);
  const miss = playUci(later.position.fenAfter, 'd8d4')!;
  assert.match(answer(proof, later, miss), /played Qxd4.*Reset.*try taking on f3/);
  const queen = playUci(first.position.fenAfter, 'd8d4');
  const king = playUci(other.position.fenAfter, 'f7g8');
  assert.ok(queen && king);
  assert.match(answer(proof, first, queen), /Before Qxd4, no Black piece could take on f3.*pawn on f7 blocked/);
  assert.match(answer(proof, other, king), /Before Kg8, no Black piece could take on f3.*king on f7 blocked/);
  assert.match(trade(proof)!.short, /knight is under attack.*bishop first/);
  assert.match(trade(proof)!.played, /rook takes your bishop.*pawn on e4/);
  assert.match(trade(proof)!.better, /knight with 11… exf3, 12. Qxf3 takes back/);
  assert.match(trade(proof, false)!.played, /White’s bishop/);
  assert.doesNotMatch(JSON.stringify(trade(proof, false)), /\byou(r)?\b/i);
  assert.equal(trials(proof, ['f8f7', 'g8g7']).length, 2);
  assert.equal(trials(proof, ['g8h8'])[2]?.position.san, 'Qxf3');
});

test('an absent recapture asks the opposite question without playing the answer', () => {
  const rows = pair('r1b2rk1/ppp3pp/2n5/2q1pp2/4P3/1P3N2/P1P1BPPP/R2Q1RK1 w - - 0 15',
    'e4f5', 'c8f5', 'd1d5 c5d5 e4d5', 29);
  const p = whyFirst(rows, 29, { allowConditional: true })!;
  const [first, wait, other] = trials(p, ['c8f5']);
  assert.ok(first && wait && !other);
  assert.deepEqual(first.path.map((m) => m.san), ['Qd5+', 'Qxd5']);
  assert.equal(first.answer?.san, 'exd5');
  assert.match(first.question, /White take back on d5/);
  assert.match(answer(p, first), /White’s pawn on e4 can take the queen on d5/);
  assert.equal(answer(p, first, first.answer), 'White’s pawn took Black’s queen on d5.');
  assert.equal(wait.answer, undefined);
  assert.match(answer(p, wait), /No White piece can take on d5/);
  assert.equal(trade(p), undefined);
});

test('the order comparison cannot continue past a draw only on the later board', () => {
  const line = (clock: number) => pair(`r2qkbnr/1b1p2pp/p1p1p3/4p3/2B2B2/2N5/PPP2PPP/R2QK2R w KQkq - ${clock} 70`, 'f4g5', 'g8f6', 'd1h5');
  assert.ok(whyFirst(line(96), 1));
  assert.equal(whyFirst(line(97), 1), undefined);
});
