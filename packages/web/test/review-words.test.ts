import { expect, it } from 'vitest';
import type { GradedMove } from '@chess-coach/shared/analysis';
import { INITIAL_FEN, playLine, playSan, playUci, turnOf, positionKey } from '@chess-coach/shared/chess';
import { boardNote, comparePrompt, openingNote, recaptureMate, shortMate, tradeNote } from '../src/lib/review-words.ts';
import { replyNote } from '../src/score/trial-note.ts';
import notes from '../src/lib/opening-notes.json' with { type: 'json' };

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
    expect(text.length).toBeLessThanOrEqual(72);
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
  expect(openingNote(spanish, 5)).toMatch(/Ruy Lopez.*knight.*e5/);
  expect(openingNote(other, 5)).toMatch(/Italian Game.*bishop/i);
  expect(openingNote(line(italian), 5)).toMatch(/Italian Game.*knight.*e5/i);
  expect(openingNote(line('g1f3 b8c6 e2e4 e7e5 f1b5'), 5)).toBe(openingNote(spanish, 5));
  expect(openingNote(line('g1f3 g8f6 f3g1 f6g8 g1f3'), 5)).toBeUndefined();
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

function reviewPair(): GradedMove[] {
  const [bg5, qd5] = line(italian + ' c4f7 f8f7 c1g5 d8d5').slice(-2);
  const option = (uci: string, cp: number, rest: string) => ({
    uci, score: { cp }, pv: [uci, ...rest.split(' ')],
    san: playUci(uci === 'f3g5' ? bg5!.fenBefore : qd5!.fenBefore, uci)!.san,
  });
  return [
    { ...bg5!, side: 'white', ply: 1, grade: 'Mistake', winLoss: .29, playedScore: { cp: -388 }, candidates: [option('f3g5', -179, 'b4d6 g5f7')] },
    { ...qd5!, side: 'black', ply: 2, grade: 'Best', winLoss: 0, playedScore: { cp: 459 },
      candidates: [option('d8d5', 459, 'f3e5'), option('b4e7', 406, 'g5e7 f7e7')] },
  ];
}

it('proves the block and the trade without presenting it as the reply Black played', () => {
  const moves = reviewPair();
  const note = tradeNote(moves, 1)!;
  expect(moves[1]!.san).toBe('Qd5');
  expect(note.short).toContain('Bg5 was a mistake. …Be7 blocks');
  expect(note.played).toContain('Black can play …Be7');
  expect(note.played).toContain('Bxe7 Rxe7');
  expect(note.better).toContain('Ng5 moves the knight away from the pawn on e4 and attacks the rook on f7');
  expect(boardNote(moves, 1)).toBeUndefined();
  expect(boardNote(moves, 2)).toContain('queen');
  expect(comparePrompt(moves[0]!)).toContain('Ng5 instead of Bg5');
});

it('skips a missing position, short, weak or malformed reply and unconfirmed counterattack', () => {
  const moves = reviewPair();
  expect(tradeNote(moves.slice(0, 1), 1)).toBeUndefined();
  const reply = moves[1]!.candidates[1]!;
  reply.score = { cp: -200 };
  expect(tradeNote(moves, 1)).toBeUndefined();
  reply.score = { cp: 406 };
  reply.pv.pop();
  expect(tradeNote(moves, 1)).toBeUndefined();
  reply.pv.push('f7e5');
  expect(tradeNote(moves, 1)).toBeUndefined();
  reply.pv[2] = 'f7e7';
  moves[0]!.candidates[0]!.pv.pop();
  expect(tradeNote(moves, 1)).toBeUndefined();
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
