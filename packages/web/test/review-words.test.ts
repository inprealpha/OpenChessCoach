import { expect, it } from 'vitest';
import type { GradedMove } from '@chess-coach/shared/analysis';
import { INITIAL_FEN, playLine, playSan, playUci, turnOf, positionKey } from '@chess-coach/shared/chess';
import { boardNote, openingNote, openingPlan, planToPlay, recaptureMate, shortMate } from '../src/lib/review-words.ts';
import { replyNote } from '../src/score/trial-note.ts';
import notes from '../src/lib/opening-notes.json' with { type: 'json' };
import plans from '../src/lib/opening-plans.json' with { type: 'json' };

const line = (moves: string) => playLine(INITIAL_FEN, moves.split(' '));
const italian = 'e2e4 e7e5 f1c4 b8c6 g1f3 f8c5 c2c3 g8f6 d2d4 e5d4 c3d4 c5b4 b1c3 f6e4 e1g1 e8g8 c3e4 d7d5 a2a3 d5e4';

it('reaches each note on the correct board, without repeating a grade or a recommendation', () => {
  const seen = new Set<string>();
  for (const { moves, text } of notes) {
    const history = line(moves);
    const m = history.at(-1)!;
    expect(history).toHaveLength(moves.split(' ').length);
    const id = positionKey(m.fenBefore) + m.uci;
    expect(seen.has(id)).toBe(false);
    seen.add(id);
    expect(openingNote(history, history.length)).toBe(text);
    expect(text.length).toBeLessThanOrEqual(125);
    expect(text).not.toMatch(/graded|best move|engine/i);
  }
  const game = line(italian);
  for (let n = 1; n <= game.length; n++) {
    expect(openingNote(game.slice(0, n), n)).toBeTruthy();
    expect(openingNote(game, n)).toBe(openingNote(game.slice(0, n), n));
  }
});

it('names the opening when it appears, preserving the last move through a transposition', () => {
  const start = 'e2e4 e7e5 g1f3 b8c6';
  const spanish = line(start + ' f1b5');
  const other = line(start + ' f1c4');
  expect(openingNote(spanish, 4)).toEqual(openingNote(other, 4));
  expect(openingNote(spanish, 4)).not.toMatch(/Ruy|Italian/);
  expect(openingNote(spanish, 5)).toMatch(/Ruy Lopez.*long, slow fight.*knight/);
  expect(openingNote(other, 5)).toMatch(/Italian Game.*bishop/i);
  expect(openingNote(line(italian), 5)).toMatch(/Italian Game.*knight.*e5/i);
  // The kind of game, not only what the move touches, however the moves came.
  expect(openingNote(line('d2d4 g8f6 g1f3 d7d5 c1f4'), 5)).toMatch(/London System.*calm setup.*The plan: /);
  expect(openingNote(line('g1f3 b8c6 e2e4 e7e5 f1b5'), 5)).toBe(openingNote(spanish, 5));
  expect(openingNote(line('g1f3 g8f6 f3g1 f6g8 g1f3'), 5)).toBeUndefined();
});

it('adds what strong players often do next with the Player’s side, once the opening has settled', () => {
  const seen = new Set<string>();
  for (const { moves, side, steps, text } of plans) {
    expect(seen.has(side + moves)).toBe(false);
    seen.add(side + moves);
    const history = line(moves);
    expect(notes.map((n) => n.moves)).toContain(moves);
    expect(openingPlan(history, history.length, side as 'white' | 'black')).toBe(text);
    expect(text).toMatch(side === 'white' ? /^As White, strong players often / : /^As Black, strong players often /);
    expect(text.length).toBeLessThanOrEqual(110);
    // They do it often. Whether it wins more wasn't found.
    expect(text).not.toMatch(/best|wins|better|always|should/i);
    for (const step of steps) expect(text).toContain(step.slice(-2));
  }
  const closed = line('e2e4 c7c5 b1c3 b8c6 g1f3');
  expect(openingPlan(closed, 3, 'white')).toMatch(/f-pawn to f4/);
  expect(openingPlan(closed, 3, 'black')).toMatch(/e6/);
  expect(openingPlan(closed, 4, 'white')).toBeUndefined();
  const good = closed.map((m) => ({ ...m, grade: 'Good', candidates: [] }) as unknown as GradedMove);
  expect(boardNote(good, 3, 'white')).toBe(`${openingNote(closed, 3)} ${openingPlan(closed, 3, 'white')}`);
  expect(boardNote(good, 3)).toBe(openingNote(closed, 3));
});

it('gives no plan at a note the game went on from, nor for a step already made', () => {
  const exchange = line('e2e4 c7c6 d2d4 d7d5 e4d5 c6d5');
  expect(openingPlan(exchange, 3, 'white')).toBeUndefined();
  expect(openingPlan(exchange, 4, 'black')).toBeUndefined();
  expect(openingPlan(exchange, 5, 'white')).toMatch(/c3.*d3.*d2/);
  // The same Advance Caro-Kann with c3 on the board already.
  expect(openingPlan(line('e2e4 c7c6 c2c3 d7d5 e4e5 a7a6 d2d4'), 7, 'white')).toBeUndefined();
  expect(openingPlan(line('c2c4 c7c5'), 2, 'white')).toBeUndefined();
});

it('gives the plan of the opening a game became, from the first turn after ten moves of both sides, with the moves that begin it', () => {
  const advance = line('e2e4 c7c6 d2d4 d7d5 e4e5 c8f5 g1f3 e7e6 f1e2 h7h6 e1g1 b8d7 b1d2 a7a6 a2a3 a6a5');
  expect(planToPlay(advance.slice(0, 10), 'white')).toEqual({ text: expect.stringMatching(/c3, so that d4 has a pawn behind it/), now: ['c2c3'] });
  expect(planToPlay(advance.slice(0, 11), 'black')).toEqual({ text: expect.stringMatching(/e7, and from there to f5/), now: ['g8e7'] });
  expect(planToPlay(advance.slice(0, 14), 'white')).toBeDefined();
  for (const length of [0, 8, 9, 11, 16]) expect(planToPlay(advance.slice(0, length), 'white')).toBeUndefined();
  // Already played since the note.
  expect(planToPlay(line('e2e4 c7c6 d2d4 d7d5 e4e5 c8f5 c2c3 e7e6 f1e2 h7h6'), 'white')).toBeUndefined();
  // d4 was played and traded: the plan's pawn is gone.
  expect(planToPlay(line('e2e4 e7e5 g1f3 d7d6 d2d4 e5d4 f3d4 g8f6 c1g5 f8e7'), 'white')).toBeUndefined();
});

it('declines artificial starts and checks the captured piece, even if the final board is identical', () => {
  const game = line(italian);
  const original = game.at(-1)!;
  const changed = playUci(original.fenBefore.replace('1bBPN', '1bBPP'), original.uci)!;
  expect(changed.fenBefore).not.toBe(original.fenBefore);
  expect(changed.fenAfter).toBe(original.fenAfter);
  expect(openingNote([...game.slice(0, -1), changed], game.length)).toBeUndefined();
  expect(openingNote(game.slice(1), 4)).toBeUndefined();
});

it('answers the last question of the Italian Game and withholds the claim if a pawn has moved', () => {
  function last(pawns: string) {
    const m = playUci(`3r2k1/ppp2rpp/4b3/2Bq4/4p3/1P6/5${pawns}/3Q1RK1 b - - 0 24`, 'd5d1')!;
    return [{ ...m, side: 'black', ply: 1, grade: 'Best', winLoss: 0, playedScore: { cp: 857 }, candidates: [] }] satisfies GradedMove[];
  }
  const history = last('PPP');
  expect(boardNote(history, 1)).toBe('If White takes back with Rxd1, Black has checkmate with Rxd1#.');
  const reply = recaptureMate(history, 1)!;
  expect([reply.take.uci, reply.mate.uci]).toEqual(['f1d1', 'd8d1']);
  expect(recaptureMate(last('PP1'), 1)).toBeUndefined();
});

it('explains how even the only legal move allows mate, without needing the next game move', () => {
  const move = playSan('1k3r2/ppp1n2p/3p4/4p2p/PP2P3/2PP3B/4n1PP/4Rr1K w - - 1 23', 'Rxf1')!;
  const m: GradedMove = {
    ...move, side: 'white', ply: 1, grade: 'Best', winLoss: 0, playedScore: { mate: -1 },
    candidates: [{ uci: move.uci, san: move.san, score: { mate: -1 }, pv: [move.uci, 'f8f1'] }],
  };
  const note = 'Rxf1 is the only legal move. Black has checkmate with Rxf1#.';
  expect(boardNote([m], 1)).toBe(note);
  expect(boardNote([{ ...m, candidates: [] }], 1)).toBe(note);

  // The same score and Engine line do not prove mate once h2 is free.
  const escape = playSan(move.fenBefore.replace('4n1PP', '4n1P1'), 'Rxf1')!;
  expect(playUci(escape.fenAfter, 'f8f1')?.san).toBe('Rxf1+');
  expect(boardNote([{ ...m, ...escape }], 1)).toBeUndefined();
});

it('uses the verified Engine reply among multiple mates and does not call a choice forced', () => {
  const move = playSan('2k1r2r/ppp3Rp/3b1n2/3p3q/8/3P1K2/PPPQ1PP1/RN6 w - - 6 19', 'g4')!;
  expect(playUci(move.fenAfter, 'h5h1')?.san).toBe('Qh1#');
  expect(boardNote([{
    ...move, side: 'white', ply: 1, grade: 'Best', winLoss: 0, playedScore: { mate: -1 },
    candidates: [{ uci: move.uci, san: move.san, score: { mate: -1 }, pv: [move.uci, 'h5h3'] }],
  }], 1)).toBe('Black has checkmate with Qh3#.');
});

it('does not demand a reply to a final check in a threefold repetition', () => {
  const moves: GradedMove[] = [];
  let fen = 'r2r3k/p6q/2p5/2p5/3pQ3/1B2P3/PP4PP/6K1 w - - 0 31';
  for (const san of 'Qe5+ Qg7 Qh5+ Qh7 Qe5+ Qg7 Qh5+ Qh7 Qe5+'.split(' ')) {
    const m = playSan(fen, san)!;
    moves.push({ ...m, side: turnOf(fen), ply: moves.length + 1, grade: 'Best', winLoss: 0, playedScore: { cp: 0 }, candidates: [] });
    fen = m.fenAfter;
  }
  expect(boardNote(moves, 5)).toMatch(/blocked/);
  expect(boardNote(moves, moves.length)).toBeUndefined();
});

it('says what a capture took and whether it is taken back, and counts no gain for taking back', () => {
  const graded = (moves: string, pvs: Record<number, string> = {}) => line(moves).map((m, i) => ({
    ...m, side: turnOf(m.fenBefore), ply: i + 1, grade: 'Best', winLoss: 0, playedScore: { cp: 0 },
    candidates: pvs[i + 1] ? [{ uci: pvs[i + 1]!.slice(0, 4), san: '', score: { cp: 0 }, pv: pvs[i + 1]!.split(' ') }] : [],
  } satisfies GradedMove));
  const swap = 'e2e4 d7d5 e4d5 d8d5';
  const trade = 'exd5 takes Black’s pawn on d5, and Black’s queen on d8 takes back the pawn: an even trade.';
  expect(boardNote(graded(swap, { 3: 'e4d5 d8d5 b1c3' }), 3)).toBe(trade);
  // Without a line of its own, the best line at the next move says the same.
  expect(boardNote(graded(swap, { 4: 'd8d5 b1c3' }), 3)).toBe(trade);
  // The line from here counts White's queen and not Black's, which has just gone.
  expect(boardNote(graded('e2e4 d7d6 d2d4 e7e5 d4e5 d6e5 d1d8 e8d8', { 8: 'e8d8 g1f3' }), 8)).toBe('Kxd8 takes the queen that took Black’s queen.');
  // The same when the other side took on another square.
  const rook = playLine('r2q1rk1/pp4pp/8/4p3/8/2PR1Q2/PP3PPP/RN4K1 b - - 0 20', ['f8f3', 'd3d8']).map((m, i) => ({
    ...m, side: turnOf(m.fenBefore), ply: i + 1, grade: 'Best', winLoss: 0, playedScore: { cp: 139 },
    candidates: i ? [{ uci: 'd3d8', san: 'Rxd8+', score: { cp: 139 }, pv: ['d3d8', 'a8d8', 'g2f3', 'd8d1'] }] : [],
  } satisfies GradedMove));
  expect(boardNote(rook, 2)).toBe('Rxd8+ takes Black’s queen on d8, and Black’s rook on a8 can take back the rook.');
  // The Engine would take back, and in the game White took the pawn on e5.
  const left = graded('e2e4 d7d5 e4d5 d8d5 b1c3', { 3: 'e4d5 g8f6 d2d4', 4: 'd8d5 b1c3' });
  expect(boardNote(graded('e2e4 e7e5 g1f3 d7d5 e4d5 e5e4', { 5: 'e4d5 d8d5 b1c3' }), 5)).toBe(trade.replace('takes back', 'can take back'));
  expect(boardNote(left, 3)).not.toMatch(/takes back/);
});

it('recognises a forced reply and mate from either side of the check', () => {
  const moves = line('e2e4 e7e5 g1f3 d7d6 f1c4 c8g4 b1c3 g7g6 f3e5 g4d1 c4f7');
  const before: GradedMove = { ...moves[9]!, ply: 10, side: 'black', grade: 'Blunder', playedScore: { mate: -2 }, winLoss: 1, candidates: [] };
  const check: GradedMove = { ...moves[10]!, ply: 11, side: 'white', grade: 'Best', playedScore: { mate: 2 }, winLoss: 0, candidates: [] };
  const finish = 'Only Ke7 answers Bxf7+. Then Nd5# is checkmate.';
  expect(shortMate(moves, 10, before, 'c4f7')).toBe(finish);
  expect(shortMate(moves, 10, before, 'f7f6')).toBeUndefined();
  expect(shortMate(moves, 11, check)).toBe(finish);
  const other = line(italian + ' c4f7');
  expect(shortMate(other, 21, { ...check, ...other[20]! })).toBeUndefined();
});

it('does not steer the Player towards a recapture just because it is legal', () => {
  const moves = line(italian);
  const trade = line(italian + ' a3b4 e4f3 d1f3');
  expect(replyNote(moves[10]!, moves[11])).toBe('White took your pawn. Look for a check before taking back.');
  expect(replyNote(trade[20]!, trade[21])).toBe('White took your bishop. Can you take the knight on f3 instead?');
  expect(replyNote(trade[21]!, trade[22])).toBe('Black took your knight. What can take the pawn on f3?');
  expect(replyNote(trade[21]!, moves[11])).toBe('Black took your knight on f3. Is it safe to take back?');
});

it('says of the Player’s sound move what it loses, before what else it does', () => {
  const fen = '1k6/5pNp/n5r1/8/8/4B3/P4P1P/2R1K1R1 w - - 1 26';
  const move = playUci(fen, 'g7h5')!;
  const m = { ...move, ply: 1, side: 'white', grade: 'Good', winLoss: 0.03, playedScore: { cp: 616 }, candidates: [
    { uci: 'g1g6', san: 'Rxg6', score: { cp: 659 }, pv: 'g1g6 h7g6 g7e8 a6b4 c1b1 b8c8'.split(' ') },
    { uci: 'g7h5', san: 'Nh5', score: { cp: 616 }, pv: 'g7h5 g6g1 e1e2 a6b4 a2a3 g1c1 e3c1'.split(' ') },
  ] } as unknown as GradedMove;
  expect(boardNote([m], 1, 'white')).toBe('Nh5 loses a rook. You are still far ahead.');
  expect(boardNote([m], 1, 'black') ?? '').not.toContain('loses');
});

it('says that a sound move lost a piece where the reply that was played took it, whatever the next search prefers', () => {
  const pv = (moves: string) => moves.split(' ');
  const fenBefore = '8/p2rkppp/8/8/5N2/4b1B1/PPbN2PP/3RK2R w K - 4 25';
  const [rc1, bxd2] = playLine(fenBefore, ['d1c1', 'e3d2']);
  const history = [
    { ...rc1, ply: 1, side: 'white', grade: 'Good', playedScore: { cp: 491 }, candidates: [
      { uci: 'e1e2', san: 'Ke2', score: { cp: 599 }, pv: pv('e1e2 e3f4 g3f4 e7f8 d1c1 c2d3 e2f2') },
      { uci: 'd1c1', san: 'Rc1', score: { cp: 491 }, pv: pv('d1c1 e3d2 e1e2 c2f5 c1c5 f5g4 e2f2') },
    ] },
    { ...bxd2, ply: 2, side: 'black', grade: 'Good', playedScore: { cp: -494 }, candidates: [{ uci: 'c2a4', san: 'Ba4', score: { cp: -463 }, pv: pv('c2a4 c1c4 e3d2 e1f2 e7f8 c4a4') }] },
  ] as unknown as GradedMove[];
  expect(boardNote(history, 1, 'white')).toBe('Rc1 loses a knight. You are still far ahead.');
  // Another reply was played: then the search of the position stands.
  const [, other] = playLine(fenBefore, ['d1c1', 'c2a4']);
  expect(boardNote([history[0]!, { ...history[1]!, ...other }], 1, 'white')).not.toMatch(/loses/);
});

it('doesn’t say that a piece was lost where the Player can simply take back', () => {
  const pv = (moves: string) => moves.split(' ');
  // The queen on d2 was gone before Ke2, and the king takes the knight: Black has won a queen for a knight, whatever White plays.
  const [ke2, nxd2] = playLine('r2qkb1r/1p4pp/p3pnp1/3p4/5BP1/2NP1n1P/PPPQ1P2/R3KB1R w KQkq - 2 14', ['e1e2', 'f3d2']);
  const history = [
    { ...ke2, ply: 1, side: 'white', grade: 'Good', playedScore: { cp: -515 }, candidates: [
      { uci: 'e1d1', san: 'Kd1', score: { cp: -495 }, pv: pv('e1d1 f3d2 f4d2 f8c5 f1g2 c5f2 h1f1') },
      { uci: 'e1e2', san: 'Ke2', score: { cp: -515 }, pv: pv('e1e2 f3d2 f1g2 d2f3 g2f3 f8d6 f4d6 d8d6') },
    ] },
    { ...nxd2, ply: 2, side: 'black', grade: 'Best', playedScore: { cp: 515 }, candidates: [{ uci: 'f3d2', san: 'Nxd2', score: { cp: 515 }, pv: pv('f3d2 f4d2 f8e7 f1g2 e8g8 h1e1') }] },
  ] as unknown as GradedMove[];
  expect(boardNote(history, 1, 'white') ?? '').not.toMatch(/loses/);
});
