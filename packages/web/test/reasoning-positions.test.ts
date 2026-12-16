import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  INITIAL_FEN, kingStepAttacker, legalMoves, moveLabel, outcomeOfLine, piecesOf, playLine, type PlayedMove,
} from '@chess-coach/shared/chess';
import { practiceOptions } from '@chess-coach/shared/coach/engine-tool';
import { PRACTICE_QUESTIONS } from '@chess-coach/shared/coach/types';
import { parseSinglePgn } from '@chess-coach/shared/pgn';
import { SAMPLE_GAME_PGN } from '@chess-coach/shared/sample-game';
import data from '../src/reasoning/data.json' with { type: 'json' };
import { assess, card, fromReview, idsFor, questionsFor, type SetName } from '../src/reasoning/positions.ts';
import { explain, replayText } from '../src/reasoning/answer.ts';

const hash = (s: string) => createHash('sha256').update(s).digest('hex');
const san = (m: PlayedMove) => m.san;
const uci = (m: PlayedMove) => m.uci;
const examples = {
  practice: { other: 'e5f7', exceptKing: 'e8d7', stay: 'f6f7', take: 'g5f7' },
  bank: { other: 'e4f2', exceptKing: 'h1g1', stay: 'g2g3', take: 'c6d4' },
  reserve: { other: 'e5f7', exceptKing: 'g8h8', stay: 'c8e6', take: 'e1e8' },
};

describe('Test my reasoning on another board', () => {
  it('replays all 24 historical paths and both following plies, with one positive and one negative per question', () => {
    const positions = new Set<string>();
    const sources: string[] = [];
    for (const set of Object.keys(data) as SetName[]) {
      for (const question of PRACTICE_QUESTIONS) {
        const ids = idsFor(question, set);
        expect(ids).toHaveLength(2);
        const pair = ids.map(card);
        const example = examples[set][question];
        expect(pair.flatMap(p => p.witnesses.map(uci))).toEqual([example]);
        expect(pair[0]!.side).toBe(pair[1]!.side);
        for (const c of pair) {
          const row = data[set][question].find(r => r.id === c.id)!;
          expect(hash(row.moves).slice(0, 16)).toBe(c.id);
          sources.push(row.moves + ' ' + row.played);
          const history = playLine(INITIAL_FEN, row.moves.split(' '));
          expect(history.map(uci).join(' ')).toBe(row.moves);
          expect(outcomeOfLine(INITIAL_FEN, history)).toBeUndefined();
          expect(c.last).toEqual(history.at(-1));
          expect(c.fen).toBe(c.last.fenAfter);
          positions.add(c.fen.split(' ')[0]!);
          expect(c.played).toEqual(playLine(c.fen, row.played.split(' ')));
          expect(c.played).toHaveLength(2);
          expect(replayText(c, c.last)).toBeUndefined();
          for (const step of c.played) {
            const note = replayText(c, step);
            expect(note?.heading).toContain(step.san);
            expect(note?.reason).toBeTruthy();
            expect(note?.reason).not.toContain('undefined');
          }
          expect(c.why).not.toMatch(/undefined|Best|Good|Blunder|Mistake/);
          const move = history.at(question === 'take' ? -2 : -1)!;
          const replies = question === 'take' ? [c.last] : [];
          const options = practiceOptions({ fen: move.fenBefore, move, replies });
          expect(options).toContainEqual({ question, count: c.witnesses.length });
          expect(assess(c, 'none').result).toBe(c.witnesses.length ? 'missed' : 'none');
          expect(assess(c, c.played[0]!.uci).correct).toBe(c.witnesses.length === 1);
          for (const attempt of legalMoves(c.fen)) {
            const result = assess(c, attempt);
            expect(result.result).toBe(attempt === example ? 'demonstrated' : 'different');
            expect(result.move?.uci).toBe(attempt);
          }
        }
      }
    }
    expect(positions.size).toBe(24);
    // Sorted prefixes including the next two plies as matched against the January 2013 Lichess archive.
    expect(hash(sources.sort().join('\n'))).toBe('ad81d95539443fc70c33b047929db076a7f117495f2619f5630df1b33a02f617');
  });

  it('separates the only capturer from a forced move, including on two boards that differ only on e5', () => {
    const knight = card('5632f01c88721ed5'), pawn = card('df6d09934997b2c8');
    expect(knight.fen.replace('4n3', '4p3')).toBe(pawn.fen);
    expect(assess(knight, 'e5f7').result).toBe('demonstrated');
    expect(assess(pawn, 'e5f7').result).toBe('illegal');
    for (const p of [knight, pawn]) {
      expect(assess(p, 'e8e7').result).toBe('different');
      expect(assess(p, 'e8f7').detail).toContain('king made that capture');
    }
    const [other] = fromReview(review(pawn.last.fenBefore, [pawn.last.uci]), 1);
    expect(other!.why).toContain('Ke7 also answers the check');
    expect(assess(card('ccb5a7d925313855'), 'none').correct).toBe(true);
  });

  it('distinguishes a legal escape from the capture that happened in the game', () => {
    const moves = ['e2e4', 'e7e5', 'f1c4', 'b8c6', 'c4f7'];
    const claims = (reply: string[]) => fromReview(review(INITIAL_FEN, [...moves, ...reply]), 5)
      .find(p => p.question === 'exceptKing')!;
    const played = claims(['e8f7']);
    expect(explain(played, 'none').reason).toBe('Ke7 gets out of check. In the game, Kxf7 also took the bishop on f7.');
    expect(explain(played, 'none').steps.map(s => s.move.san)).toEqual(['Ke7', 'Kxf7']);
    expect(explain(claims(['e8e7']), 'none').reason).not.toContain('took the bishop');
    expect(explain(claims([]), 'none').reason).not.toContain('In the game');
  });

  it('identifies otherwise identical move labels by a piece actually on each board', () => {
    for (const q of PRACTICE_QUESTIONS) {
      const cards = [...idsFor(q, 'practice'), ...idsFor(q, 'bank'), ...idsFor(q, 'reserve')].map(card);
      const labels = cards.map(({ last, cue }) => moveLabel(last.fenBefore, last.san) + (cue ?? ''));
      expect(new Set(labels).size).toBe(cards.length);
    }
    expect(card('5632f01c88721ed5').cue).toBe('Knight on e5');
    expect(card('df6d09934997b2c8').cue).toBe('Pawn on e5');
  });

  it('catches pins and attacked king steps, without playing an illegal attempt', () => {
    for (const [id, attempt, pinner] of [
      ['221800cd8da36210', 'e4f2', 'e7'], ['7dce23ef6be9f25e', 'c6d4', 'a4'],
      ['a38b9eddd7aafbb7', 'e5f7', 'e2'], ['8891c3e0d1f72719', 'e1e8', 'b1'],
    ] as const) {
      const p = card(id);
      expect(p.explains).toBe(attempt);
      expect(piecesOf(p.fen)).toContainEqual(expect.objectContaining({ role: 'queen', square: pinner }));
      expect(p.why).toContain(pinner);
      const result = assess(p, attempt);
      expect(result).toMatchObject({ result: 'illegal', correct: false, detail: expect.stringContaining('in check') });
      expect(result.move).toBeUndefined();
    }
    for (const [id, attempt, guard] of [['138fb4bfc307408a', 'h1g1', 'e2'], ['96c9386dd10e59e0', 'g8h8', 'd4']] as const) {
      const p = card(id);
      expect(p.explains).toBe(attempt);
      expect(kingStepAttacker(p.fen, attempt.slice(2))?.square).toBe(guard);
      expect(assess(p, attempt).detail).toContain(guard);
    }
  });

  it('accepts blocks, even on a board where the five king replies were unchanged', () => {
    for (const [yes, no, block] of [
      ['36c3c1feb848d946', '270e5629b7564977', 'g2g3'], ['cd83a901172f5120', '9541d512d8d00a84', 'c8e6'],
    ] as const) {
      const a = card(yes), b = card(no);
      expect(legalMoves(a.fen).filter(m => m !== block)).toEqual(legalMoves(b.fen));
      expect(assess(a, block).result).toBe('demonstrated');
      expect(assess(b, block).result).toBe('illegal');
      expect(assess(b, 'none').correct).toBe(true);
    }
  });
});

function review(fen: string, path: string[]) {
  return playLine(fen, path).map((m, i) => ({ ...m, ply: i + 1, candidates: [{ uci: m.uci }] }));
}

describe('Test my reasoning in the saved Review', () => {
  const game = parseSinglePgn(SAMPLE_GAME_PGN);
  const moves = review(game.startFen, game.moves);

  it('accepts every matching move, including ones absent from the list or the game', () => {
    const prompts = fromReview(moves, 21);
    expect(prompts.map(p => p.question)).toEqual(PRACTICE_QUESTIONS);
    expect(prompts.map(p => p.witnesses.map(san))).toEqual([['Rxf7'], ['Rxf7', 'Kh8'], ['Rxf7'], []]);
    expect(prompts[1]!.text).toContain('besides Kxf7');
    expect(prompts[1]!.why).toContain('Rxf7 and Kh8');
    expect(prompts[1]!.played.map(san)).toEqual(['Rxf7', 'Bg5']);
    expect(assess(prompts[1]!, 'g8h8').correct).toBe(true);
    expect(assess(prompts[0]!, 'g8h8').correct).toBe(false);
    expect(prompts[3]!.last.san).toBe('Rxf7');
    expect(prompts[3]!.played.map(san)).toEqual(['Bg5', 'Qd5']);
    const [take] = fromReview(moves, 9);
    expect(take!.witnesses.map(san)).toEqual(['Qxd4', 'cxd4', 'Nxd4']);
    expect(take!.played[0]!.san).toBe('cxd4');
    expect(assess(take!, 'd1d4').correct).toBe(true);
  });

  it('uses the played capture even if the Review lists a different one first', () => {
    const path = review(moves[8]!.fenBefore, ['d2d4', 'f6e4']);
    path[1]!.candidates = [{ uci: 'e5d4' }];
    const direct = questionsFor(path, 1).prompts[0]!;
    expect(direct.last.san).toBe('Nxe4');
    expect(direct.played).toEqual([]);
    expect(direct.alternative).toBeUndefined();
    expect(assess(direct, 'none').correct).toBe(true);
    const offer = questionsFor(path, 1, { practiceQuestion: 'take', practiceReplyUci: 'e5d4' });
    expect(offer.suggested?.last.san).toBe('exd4');
    expect(offer.suggested?.played).toEqual([]);
    expect(offer.suggested?.alternative).toBe(true);
    expect(assess(offer.suggested!, 'd1d4').correct).toBe(true);
    const quiet = review(moves[8]!.fenBefore, ['d2d4', 'c5b6']);
    quiet[1]!.candidates = path[1]!.candidates;
    expect(questionsFor(quiet, 1).prompts).toEqual([]);
    path[1]!.fenAfter = INITIAL_FEN;
    expect(questionsFor(path, 1).prompts).toEqual([]);
  });

  it('respects a specific reply even off the recorded line and after the final graded move', () => {
    const alternative = review(moves[20]!.fenBefore, ['c4f7', 'g8f7', 'f3g5']);
    expect(fromReview(alternative, 1).map(p => p.question)).not.toContain('take');
    for (const line of [alternative, alternative.slice(0, 1)]) {
      const take = fromReview(line, 1, 'f8f7').find(p => p.question === 'take')!;
      expect(take.last.san).toBe('Rxf7');
      expect(take.played).toEqual([]);
    }
    for (const reply of ['g8f7', 'g8h8', 'a8f7']) {
      expect(fromReview(moves, 21, reply).map(p => p.question)).not.toContain('take');
    }
  });

  it('binds the suggestion to the active move and keeps the direct choices if output is missing or stale', () => {
    const direct = questionsFor(moves, 21);
    expect(direct.suggested).toBeUndefined();
    const offer = questionsFor(moves, 21, { practiceQuestion: 'other' });
    expect(offer.suggested).toBe(offer.prompts[0]);
    expect(offer.prompts).toEqual(direct.prompts);
    for (const reply of [undefined, 'a8f7', 'g8f7', 'g8h8', 'g8f7q']) {
      expect(questionsFor(moves, 21, { practiceQuestion: 'take', practiceReplyUci: reply })).toEqual(direct);
    }
    expect(questionsFor(moves, 9, { practiceQuestion: 'other' }).suggested).toBeUndefined();
    const alternative = review(moves[20]!.fenBefore, ['c4f7', 'g8f7']);
    const take = questionsFor(alternative, 1, { practiceQuestion: 'take', practiceReplyUci: 'f8f7' });
    expect(take.suggested?.last.uci).toBe('f8f7');
    expect(take.suggested?.played).toEqual([]);
    expect(questionsFor(alternative, 1).prompts.map(p => p.question)).not.toContain('take');
    expect(questionsFor(moves, 1, { practiceQuestion: 'other' }).prompts).toEqual([]);
  });

  it('shows the exact reply demonstrated when the Player finds another legal way', () => {
    const [, exceptKing] = fromReview(moves, 21);
    const alternative = explain(exceptKing!, 'g8h8');
    expect(alternative.shown?.san).toBe('Kh8');
    expect(alternative.reason).toContain('Kh8 gives another way out of check');
    expect(alternative.steps.map(s => s.move.san)).toEqual(['Kh8', 'Rxf7', 'Bg5']);
    expect(alternative.steps.map(s => s.caption)).toEqual(['Your move', 'In the game', 'In the game']);
    expect(alternative.steps.map(s => s.short)).toEqual(['Yours', 'Game', 'Game']);
  });

  it('uses a listed way out of check without rejecting a legal block that loses the queen', () => {
    const check = review('7k/8/8/8/1b6/2N5/1P6/3QK3 b - - 0 1', ['b4c3', 'd1d2', 'c3d2']);
    // A king move can be first on the list. The pawn still answers the question.
    check[1]!.candidates = [{ uci: 'e1f1' }, { uci: 'b2c3' }, { uci: 'd1d2' }];
    const stay = fromReview(check, 1).find(p => p.question === 'stay')!;
    expect(stay.witnesses.map(san)).toEqual(['bxc3', 'Qd2']);
    expect(explain(stay, 'help').reason).toContain('bxc3');
    expect(explain(stay, 'none').steps.map(s => s.move.san)).toEqual(['bxc3', 'Qd2', 'Bxd2+']);
    expect(assess(stay, 'd1d2').correct).toBe(true);
    expect(explain(stay, 'd1d2').reason).toContain('Qd2 keeps the king in place');
  });

  it('leads with the named reply even when it was played, without volunteering a losing block', () => {
    const check = review('7k/8/8/8/1b6/2N5/1P6/3QK3 b - - 0 1', ['b4c3', 'b2c3', 'h8g8']);
    check[1]!.candidates = [{ uci: 'b2c3' }, { uci: 'd1d2' }];
    const stay = fromReview(check, 1).find(p => p.question === 'stay')!;
    for (const answer of ['help', 'none', 'b2c3']) {
      const feedback = explain(stay, answer);
      expect(feedback.reason).toContain('bxc3');
      expect(feedback.steps.map(s => s.move.san)).toEqual(['bxc3', 'Kg8']);
      expect(feedback.steps[0]?.caption).toBe('In the game');
    }
    // When the Player tries the block it belongs on the board, too.
    const tried = explain(stay, 'd1d2');
    expect(tried.shown?.san).toBe('Qd2');
    expect(tried.steps.map(s => s.move.san)).toEqual(['Qd2', 'bxc3', 'Kg8']);
    expect(tried.steps[0]?.caption).toBe('Your move');
  });

  it('explains the move on the board and checks the new position after a second check', () => {
    const line = review(INITIAL_FEN, ['d2d4', 'd7d5', 'b1c3', 'e7e6', 'c1f4', 'f8b4', 'e2e3', 'b4c3', 'd1d2', 'c3d2']);
    const stay = fromReview(line, 8).find(p => p.question === 'stay')!;
    const [block, took] = stay.played;
    const pawn = stay.witnesses.find(m => m.san === 'bxc3')!;
    expect(replayText(stay, block!)).toEqual({
      heading: 'Qd2 keeps the king in place.',
      reason: 'If Black plays Bxd2+, Kxd2 trades the queen for the bishop.',
    });
    expect(replayText(stay, took!)).toEqual({
      heading: 'Bxd2+ takes the queen on d2.',
      reason: 'White is in check. Only the king can move.',
    });
    expect(replayText(stay, pawn)).toEqual({
      heading: 'bxc3 takes the bishop on c3.',
      reason: 'The pawn from b2 answered the check. The king stayed on e1.',
    });
    expect(replayText(stay, stay.last)).toBeUndefined();

    // When the bishop on f4 can reach d2, the second check can be
    // answered without a king move. The pawn on e3 no longer blocks it.
    const open = review('6k1/8/8/8/1b3B2/2N5/1P6/3QK3 b - - 0 1', ['b4c3', 'd1d2', 'c3d2']);
    const other = fromReview(open, 1).find(p => p.question === 'stay')!;
    expect(replayText(other, other.played[1]!)?.reason).toBe('White can get out of check without moving the king.');
  });

  it('explains the new board after a correct move without asking for a second click', () => {
    const take = card('7a742a4bedfba8fd');
    const move = explain(take, 'g5f7').shown!;
    expect(replayText(take, move)).toEqual({
      heading: 'Nxf7 takes the rook on f7.',
      reason: 'After Rxf7, the knight could take straight back from g5.',
    });
    expect(replayText(take, move)).toEqual(replayText(take, take.played[0]!));
    for (const [id, why] of [
      ['36c3c1feb848d946', 'If Black plays Qxg3+, hxg3 trades the pawn for the queen.'],
      ['cd83a901172f5120', 'If White plays Qxe6+, Kxe6 trades the bishop for the queen.'],
    ] as const) {
      const block = card(id);
      expect(replayText(block, block.played[0]!)?.reason).toBe(why);
    }
  });

  it('stops giving move instructions at the end of a practice line, even on a check', () => {
    const end = (fen: string, moves: string[]) => {
      const p = fromReview(review(fen, moves), 1).find(option => option.question === 'stay')!;
      return replayText(p, p.played[1]!)?.reason;
    };
    expect(end('3r3k/8/8/8/1b6/2N1n3/1P2PP2/3QKR2 b - - 0 1', ['b4c3', 'd1d2', 'c3d2'])).toBe('Checkmate.');
    expect(end('6k1/8/8/8/8/8/8/K3R3 w - - 97 50', ['e1g1', 'g8h7', 'g1h1'])).toContain('fifty-move limit');
  });

  it('uses only legal examples on the exact reply board, even when the list is missing or stale', () => {
    const check = review('7k/8/8/2b5/8/8/2P5/3QK3 b - - 0 1', ['c5b4', 'c2c3']);
    const stay = () => fromReview(check, 1).find(p => p.question === 'stay')!.witnesses.map(san);
    expect(stay()).toEqual(['c3', 'Qd2']);
    check[1]!.candidates = [{ uci: 'c2c4' }, { uci: 'e1f1' }];
    expect(stay()).toEqual(['Qd2', 'c3']);
    check[1]!.candidates = [{ uci: 'c2c3' }];
    check[1]!.fenBefore = INITIAL_FEN;
    expect(stay()).toEqual(['Qd2', 'c3']);
    check.pop();
    expect(stay()).toEqual(['Qd2', 'c3']);
  });

  it('can illustrate an underpromotion without dropping the other answers to check', () => {
    const moves = review('7K/1P6/r7/8/8/8/8/6k1 b - - 0 1', ['a6a8', 'b7a8n']);
    const stay = fromReview(moves, 1).find(p => p.question === 'stay')!;
    expect(stay.witnesses.map(uci)).toEqual([
      'b7a8n', 'b7a8q', 'b7a8r', 'b7a8b', 'b7b8q', 'b7b8r', 'b7b8b', 'b7b8n',
    ]);
    expect(assess(stay, 'b7a8q').correct).toBe(true);
  });

  it('counts en passant on the captured square and accepts all four promotions', () => {
    const check = review('k7/2pp4/8/4P3/4K3/8/8/8 b - - 0 1', ['d7d5']);
    const prompts = fromReview(check, 1, 'e5d6');
    expect(prompts[0]!.text).toContain('pawn on d5');
    expect(assess(prompts[0]!, 'e5d6').correct).toBe(true);
    expect(prompts[3]!.text).toContain('pawn on d6');
    const [take] = fromReview(review('B6k/1P6/8/8/8/8/r7/7K w - - 0 1', ['h1g1']), 1, 'a2a8');
    expect(take!.witnesses.map(uci)).toEqual(['b7a8q', 'b7a8r', 'b7a8b', 'b7a8n']);
    expect(assess(take!, 'b7a8n').correct).toBe(true);
    expect(assess(take!, 'b7a8').detail).toContain('Choose a piece');
  });

  it('skips false premises, finished games and missing plies', () => {
    const uncovered = review('k7/8/8/N7/8/8/8/R6K w - - 0 1', ['a5b7']);
    expect(fromReview(uncovered, 1).map(p => p.question)).toEqual(['stay']);
    const repeated = review('6k1/8/8/8/8/8/8/4R2K w - - 0 1', ['e1g1', 'g8h7', 'g1f1', 'h7g8', 'f1g1', 'g8h7', 'g1f1', 'h7g8', 'f1g1']);
    expect(fromReview(repeated, 5).map(p => p.question)).toEqual(['stay']);
    expect(fromReview(repeated, 9)).toEqual([]);
    expect(fromReview(moves, 0)).toEqual([]);
    expect(fromReview(moves, 1)).toEqual([]);
    expect(fromReview(moves.map(m => m.ply === 21 ? { ...m, side: 'black' } : m), 21)).toEqual([]);
    expect(fromReview(moves.map(m => m.ply === 20 ? { ...m, fenAfter: INITIAL_FEN } : m), 21)).toEqual([]);
    expect(fromReview(moves.map(m => m.ply === 22 ? { ...m, fenBefore: INITIAL_FEN } : m), 21)
      .map(p => p.question)).not.toContain('take');
  });
});
