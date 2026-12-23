// The moves, squares and pieces a Player names in their own words, read off the board.
import { describe, expect, it } from 'vitest';
import { uciToSan } from '../src/chess.ts';
import { boardFacts, movesInWords } from '../src/coach/players-words.ts';

const named = (fen: string, words: string, played?: string) => movesInWords(fen, words, played).map((uci) => uciToSan(fen, uci));

// White's rook on b3 can mate on the back rank, or the king can take the rook on d3.
const backRank = '6k1/p4ppp/4p3/8/4K3/PR1r2P1/5r1P/8 w - - 0 32';
// Black's rook on c3 stands free for the bishop on f6.
const looseRook = 'r4k2/1p3p2/1R3B2/2p5/P3Pp2/1PrP1K2/8/8 w - - 3 38';
const london = 'rnbqkb1r/ppp1pppp/5n2/3p4/3P1B2/8/PPP1PPPP/RN1QKBNR w KQkq - 2 3';

describe('the moves a Player’s words name', () => {
  it('are read from SAN however it is typed', () => {
    expect(named(backRank, 'why cant i just play rb8 now? its check')).toEqual(['Rb8+']);
    expect(named(backRank, 'Rb8+!')).toEqual(['Rb8+']);
    expect(named('r1bqkb1r/pppp1ppp/2n2n2/4p3/2B1P3/2N2N2/PPPP1PPP/R1BQK2R b KQkq - 5 4', 'is 0-0 or nxe4 bad')).toEqual(['Nxe4']);
  });

  it('are read from plain words', () => {
    expect(named(looseRook, 'why doesnt bishop just take the rook on c3, its not guarded?')).toEqual(['Bxc3']);
    expect(named(looseRook, 'can’t I take the rook with my bishop')).toEqual(['Bxc3']);
    expect(named(london, 'c7 is hanging, so bishop takes c7 wins a pawn')).toEqual(['Bxc7']);
    expect(named('rnbqkbnr/ppp1pppp/8/8/2pP4/8/PP2PPPP/RNBQKBNR w KQkq - 0 3', 'why not take the c4 pawn back with queen a4 right away?')).toEqual(['Qa4+']);
    expect(named('rnbqkbnr/pppp1ppp/4p3/8/3PP3/8/PPP2PPP/RNBQKBNR b KQkq - 0 2', 'why cant i just play d5')).toEqual(['d5']);
  });

  it('leave out the move played, what the other side could take and what is no legal move', () => {
    expect(named(backRank, 'kxd3 is free', 'e4d3')).toEqual([]);
    expect(named(looseRook, 'black takes my bishop')).toEqual([]);
    expect(named(london, 'why cant I take the queen on d8? the knight on f6 guards d5')).toEqual([]);
    expect(named(london, 'my bishop on f4 looks at c7 and h2')).toEqual([]);
  });

  it('name none when “take the pawn” could be several', () => {
    expect(named('4k3/8/8/2p1p3/3P4/8/8/4K3 w - - 0 1', 'why not take the pawn')).toEqual([]);
    expect(named('4k3/8/8/2p1p3/3P4/8/8/4K3 w - - 0 1', 'why not take the pawn on e5')).toEqual(['dxe5']);
  });
});

describe('what the board shows about a Player’s words', () => {
  it('starts with the piece that moved, then each square and piece named, and says what the move changed', () => {
    const facts = boardFacts(london, 'e2e3', 'e3 protects my bishop on f4 and c7 is hanging');
    expect(facts[0]).toBe('the pawn now on e3 attacks nothing of Black\'s, guards the pawn on d4 and the bishop on f4, is attacked by nothing and guarded by the pawn on f2 and the bishop on f4; the move does not give check');
    expect(facts).toContainEqual('f4: White\'s bishop, attacked by nothing, guarded by the pawn on e3 (before the move: White\'s bishop, attacked by nothing, guarded by nothing)');
    expect(facts).toContainEqual('c7: Black\'s pawn, attacked by the bishop on f4, guarded by the queen on d8');
  });

  it('says where the king can go, and which guards are pinned', () => {
    const mate = boardFacts('5k2/8/3R1K2/8/8/8/8/8 w - - 13 91', 'd6d7', 'the king has no squares left, its mate');
    expect(mate[0]).toContain('does not give check');
    expect(mate.find((f) => f.startsWith('f8'))).toContain('it can go to e8 and g8');
    const pinned = boardFacts('4k3/4r3/8/3P4/8/8/4R3/4K3 w - - 0 1', 'd5d6', 'does the rook on e7 guard d7');
    expect(pinned.find((f) => f.startsWith('d7'))).toContain('Black covers it with the rook on e7 (pinned to its king) and the king on e8');
  });
});
