// The moves, squares and pieces a Player names in their own words, read off the board.
import { describe, expect, it } from 'vitest';
import { uciToSan } from '../src/chess.ts';
import { nullMoveFen } from '../src/threat.ts';
import { boardFacts, moveFeared, movesInWords, withoutTheirMoves } from '../src/coach/players-words.ts';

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

// White to move: Black's bishop on c8 reaches g4, and his knight on f6 reaches e4, g4 and d5.
const twoKnights = 'r1bqkb1r/ppp2ppp/2n2n2/3pp3/3P4/2N1PN2/PPP2PPP/R1BQKB1R w KQkq - 0 5';

describe('the opponent’s move a Player saw coming', () => {
  const feared = (words: string, fen = twoKnights, uci = 'h2h3') => {
    const move = moveFeared(fen, words, uci);
    return move && uciToSan(nullMoveFen(fen)!, move);
  };

  it('is read from the words that give it to the opponent', () => {
    expect(feared('I played h3 because he wants to pin my knight with Bg4')).toBe('Bg4');
    expect(feared('I didn’t want him to play Bg4 and pin me')).toBe('Bg4');
    expect(feared('to stop his bishop from coming to g4')).toBe('Bg4');
    expect(feared('I was afraid of black’s e5-e4 push')).toBe('e4');
    expect(feared('I could see that Bg4 was coming')).toBe('Bg4');
    expect(feared('he was going to take my pawn on d4')).toBe('exd4'); // The cheapest piece that can.
    expect(feared('he wants to take my knight')).toBeUndefined(); // Neither can be taken.
    expect(feared('he was threatening exd4')).toBe('exd4');
  });

  it('is never the Player’s own, an answer to the move, or one both sides could mean', () => {
    expect(feared('I want to play Bb5 next')).toBeUndefined();
    expect(feared('if he plays Bg4 I just take it')).toBeUndefined();
    expect(feared('I thought about Ne4 for a while')).toBeUndefined();
    expect(feared('he forgot his pawn, so Nxe5 wins it')).toBeUndefined();
    expect(feared('he forgot his pawn, so Ne4 wins it')).toBeUndefined(); // Either side's knight could go there.
    expect(feared('he has a lot of pressure on e4')).toBeUndefined(); // A square, not the pawn's push.
    // Both knights reach e4 and d5 in their turn: only words that give the move to the opponent decide.
    expect(feared('Nxd4 looked good')).toBeUndefined();
    expect(feared('he threatens Nxd4')).toBe('Nxd4');
  });

  it('is left out of the words, so that it isn’t read as the Player’s', () => {
    expect(withoutTheirMoves(twoKnights, 'he threatens Nxd4, but why not Nxe5?', 'h2h3')).toBe('he threatens , but why not Nxe5?');
    expect(withoutTheirMoves(twoKnights, 'why not Nxe5?', 'h2h3')).toBe('why not Nxe5?');
  });

  it('is nothing when the Player was in check', () => {
    expect(feared('he threatens Qxd1', '4k3/8/8/8/8/8/3q4/3QK3 w - - 0 1', 'd1d2')).toBeUndefined();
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
