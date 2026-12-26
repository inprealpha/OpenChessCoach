// A Lesson's Coach arrows show no move for the Player but the one on the board: another, even the
// Engine's top choice, may be the answer to the Lesson's next decision.
import { describe, expect, it } from 'vitest';
import { playUci } from '@chess-coach/shared/chess';
import type { Arrow } from '@chess-coach/shared/coach/types';
import { bestLineArrow, coachArrows, drawOrder, hides, legendOf, lessonArrows, lessonHighlights, punishingArrow, threatArrows } from '../src/lib/arrows.ts';

const arrow = (uci: string, brush: Arrow['brush']): Arrow => ({ from: uci.slice(0, 2), to: uci.slice(2, 4), brush });

describe('a Lesson’s Coach arrows', () => {
  // 1. e4 e5, and White plays 2. d4 where the Engine's top choice is 2. Nf3.
  const fen = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq e6 0 2';
  const after = playUci(fen, 'd2d4')!.fenAfter;

  it('keep the move played and the opponent’s replies, and drop another move for the Player', () => {
    const arrows = [arrow('g1f3', 'green'), arrow('d2d4', 'blue'), arrow('e5d4', 'yellow'), arrow('f1c4', 'blue')];
    expect(lessonArrows(arrows, after, 'd2d4', 'white')).toEqual([arrow('d2d4', 'blue'), arrow('e5d4', 'yellow')]);
  });

  it('work for a Player who plays Black, and for a promotion', () => {
    const black = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';
    const played = playUci(black, 'e7e5')!.fenAfter;
    expect(lessonArrows([arrow('d7d5', 'green'), arrow('e7e5', 'green'), arrow('g1f3', 'yellow')], played, 'e7e5', 'black')).toEqual([
      arrow('e7e5', 'green'),
      arrow('g1f3', 'yellow'),
    ]);
    const promoting = '8/4P3/8/8/8/8/k7/4K3 w - - 0 1';
    expect(lessonArrows([arrow('e7e8', 'green')], playUci(promoting, 'e7e8q')!.fenAfter, 'e7e8q', 'white')).toEqual([arrow('e7e8', 'green')]);
  });
});

describe('a Lesson’s Coach highlights', () => {
  it('keep the move played and drop every square a move of the Player’s could go to', () => {
    // 1. e4 e5 2. d4: Nf3, Bc4 and dxe5 are all moves White could make next.
    const fen = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq e6 0 2';
    const after = playUci(fen, 'd2d4')!.fenAfter;
    expect(lessonHighlights(['d4', 'd2', 'f3', 'c4', 'e5', 'f7'], after, 'd2d4', 'white')).toEqual(['d4', 'd2', 'f7']);
  });

  it('cannot mark the mating square before the Player moves', () => {
    // King and queen against king: Qg7# or Qd8#. The king's square and a far corner may stay.
    const fen = '6k1/8/5QK1/8/8/8/8/8 w - - 0 1';
    expect(lessonHighlights(['g7', 'd8', 'g8', 'b1'], fen, undefined, 'white')).toEqual(['g8', 'b1']);
  });

  it('after a move that isn’t the Lesson’s, drop every square the Player could go to when trying again', () => {
    // The Lesson's move is Nxe5; the Player played Ng5 instead and tries again from the position before it.
    const node = '4k3/8/8/4p3/8/5N2/8/4K3 w - - 0 1';
    const after = playUci(node, 'f3g5')!.fenAfter;
    expect(lessonHighlights(['e5', 'g5', 'f3', 'a8'], after, 'f3g5', 'white', node)).toEqual(['g5', 'f3', 'a8']);
  });

  it('keep only the move’s own squares after a check, when the Player’s next move can’t be known', () => {
    const after = playUci('6k1/8/5QK1/8/8/8/8/8 w - - 0 1', 'f6f7')!.fenAfter;
    expect(lessonHighlights(['f7', 'f6', 'h8', 'a1'], after, 'f6f7', 'white')).toEqual(['f7', 'f6']);
  });
});

describe('one arrow colour per meaning', () => {
  it('draws the Coach’s arrow on the move played in ink, whatever its brush, and the rest by brush', () => {
    const drawn = coachArrows([arrow('c4f7', 'red'), arrow('a3b4', 'green'), arrow('f3g5', 'blue'), arrow('d8h4', 'yellow'), arrow('e5d4', 'red')], 'c4f7');
    expect(drawn.map((a) => a.kind)).toEqual(['played', 'best', 'alt', 'reply', 'wrong']);
    expect(drawn[1]?.label).toBe('Arrow a3 to b4 (best)');
  });

  it('draws a brush it doesn’t know, from an older desktop, as another move rather than failing', () => {
    expect(coachArrows([arrow('a3b4', 'orange' as Arrow['brush'])])[0]?.kind).toBe('alt');
  });

  it('draws the move played last, so no other arrow hides it', () => {
    const drawn = drawOrder(coachArrows([arrow('c4f7', 'red'), arrow('a3b4', 'green')], 'c4f7'));
    expect(drawn.map((a) => a.kind)).toEqual(['best', 'played']);
  });

  it('lists in the legend only the colours on the board, the move played first', () => {
    expect(legendOf([...threatArrows({ side: 'black', uci: 'd5e4', san: 'dxe4' }), ...coachArrows([arrow('e2e4', 'blue')], 'e2e4')])).toEqual(['played', 'threat']);
    expect(legendOf([])).toEqual([]);
  });

  it('marks the reply to a Blunder as a reply, which may threaten nothing', () => {
    const [a] = punishingArrow('d8h4', 'Qh4#', 'black');
    expect(a).toEqual({ from: 'd8', to: 'h4', kind: 'reply', label: 'Reply: Black answers Qh4# (d8 to h4)' });
    expect(punishingArrow(undefined, undefined, 'black')).toEqual([]);
  });
});

describe('the Board’s Engine’s-best arrow', () => {
  const start = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

  it('draws the best line’s first move in green, named with its move number', () => {
    const analysis = { fen: start, lines: [{ pv: ['e2e4', 'e7e5'], score: { cp: 38 }, depth: 10 }, { pv: ['d2d4'], score: { cp: 30 }, depth: 10 }] };
    expect(bestLineArrow(start, analysis)).toEqual([{ from: 'e2', to: 'e4', kind: 'best', label: 'Engine’s best: 1. e4' }]);
    const afterE4 = playUci(start, 'e2e4')!.fenAfter;
    expect(bestLineArrow(afterE4, { fen: afterE4, lines: [{ pv: ['e7e6'], score: { cp: -37 }, depth: 10 }] })[0]?.label).toBe('Engine’s best: 1… e6');
  });

  it('draws castling as the king’s move and a promotion from its pawn’s square', () => {
    const castle = 'r3k2r/pppq1ppp/2npbn2/4p3/2B1P3/2NP1N2/PPPQ1PPP/R3K2R w KQkq - 0 8';
    expect(bestLineArrow(castle, { fen: castle, lines: [{ pv: ['e1g1'], score: { cp: 30 }, depth: 10 }] })).toEqual([{ from: 'e1', to: 'g1', kind: 'best', label: 'Engine’s best: 8. O-O' }]);
    const promote = 'k7/4P3/8/8/8/8/8/7K w - - 0 1';
    expect(bestLineArrow(promote, { fen: promote, lines: [{ pv: ['e7e8q'], score: { mate: 3 }, depth: 10 }] })).toEqual([{ from: 'e7', to: 'e8', kind: 'best', label: 'Engine’s best: 1. e8=Q+' }]);
  });

  it('draws nothing for another position’s analysis, or before there is a line', () => {
    const afterE4 = playUci(start, 'e2e4')!.fenAfter;
    expect(bestLineArrow(afterE4, { fen: start, lines: [{ pv: ['e2e4'], score: { cp: 38 }, depth: 10 }] })).toEqual([]);
    expect(bestLineArrow(start, null)).toEqual([]);
    expect(bestLineArrow(start, { fen: start, lines: [] })).toEqual([]);
  });
});

it('finds the arrow that another one runs over, along the same line', () => {
  const over = (a: string, b: string) => hides({ from: a.slice(0, 2), to: a.slice(2, 4) }, { from: b.slice(0, 2), to: b.slice(2, 4) });
  expect(over('d1d7', 'd1d2')).toBe(true);
  expect(over('a1h8', 'c3e5')).toBe(true);
  expect(over('d2d7', 'd7d2')).toBe(true);
  // The longer one keeps the middle, and so do two that only meet, go different ways or stand side by side.
  expect(over('d1d2', 'd1d7')).toBe(false);
  expect(over('d1d4', 'd4d7')).toBe(false);
  expect(over('d4d7', 'd4d1')).toBe(false);
  expect(over('d1d7', 'e1e2')).toBe(false);
  expect(over('d1d7', 'd1d7')).toBe(false);
});
