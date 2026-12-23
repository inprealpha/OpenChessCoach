// Golden tests of the explainability layer on real Lichess positions: each fact the Coach is given
// must be true on the board and confirmed by the line, because the Coach repeats it (ADR 0002).
// The lines are the Lichess puzzles' own solutions, so no Engine runs here.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { playSan, playUci } from '../src/chess.ts';
import { buildBrief, explained } from '../src/coach/brief.ts';
import { describeFact, describeOutcome, landsOpen, lineOutcome, loosePieces, moveFacts, readLine, worthSaying, type MoveFact } from '../src/coach/explain.ts';
import { golden } from './golden.ts';

interface Puzzle {
  id: string;
  fen: string;
  moves: string[];
  themes: string[];
}

const puzzles: Puzzle[] = ['theme-puzzles.json', 'puzzles.json'].flatMap(
  (f) => (JSON.parse(readFileSync(new URL(`../../../data/${f}`, import.meta.url), 'utf8')) as { puzzles: Puzzle[] }).puzzles,
);

function puzzle(id: string): Puzzle {
  const p = puzzles.find((x) => x.id === id);
  if (!p) throw new Error(`No puzzle ${id}`);
  return p;
}

/** The position after the puzzle's first move (the real game's blunder), where the solution starts. */
function afterBlunder(p: Puzzle): string {
  return (playUci(p.fen, p.moves[0] as string) as { fenAfter: string }).fenAfter;
}

/** UCI moves for SAN moves played one after another from `fen`. */
function ucis(fen: string, sans: string[]): string[] {
  const out: string[] = [];
  let current = fen;
  for (const san of sans) {
    const played = playSan(current, san);
    if (!played) throw new Error(`${san} is illegal in ${current}`);
    out.push(played.uci);
    current = played.fenAfter;
  }
  return out;
}

const kinds = (facts: MoveFact[]) => facts.map((f) => f.kind);

describe('reading an Engine line', () => {
  it('names what each move takes, en passant and promotions included', () => {
    const fen = 'k7/4P3/8/3pP3/8/8/8/K7 w - d6 0 1';
    const [ep, promo] = readLine(fen, ['e5d6', 'a8b8', 'e7e8q']).filter((p) => p.side === 'white');
    // The pawn taken en passant stood on d5, not on d6 where the taker lands.
    expect(ep).toMatchObject({ san: 'exd6', captured: 'pawn', capturedAt: 'd5' });
    expect(promo).toMatchObject({ san: 'e8=Q+', promotion: 'queen' });
  });

  it('stops at the first illegal move', () => {
    expect(readLine('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', ['e2e4', 'e2e4'])).toHaveLength(1);
  });
});

describe('what a line leads to', () => {
  it('counts the move and the forcing sequence after it, up to the first quiet move', () => {
    // 1. e4 e5 2. Nf3 Nc6 3. Bc4 Nd4 4. Nxe5 Qg5 5. Bxf7+ Kd8 6. Ng4 Nh6 7. Nxh6: the quiet Qg5 ends
    // the count, so what the Engine's line guesses five moves on is not counted.
    const fen = 'r1bqkbnr/pppp1ppp/8/4p3/2BnP3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4';
    const line = ucis(fen, ['Nxe5', 'Qg5', 'Bxf7+', 'Kd8', 'Ng4', 'Nh6', 'Nxh6']);
    expect(describeOutcome(lineOutcome('white', readLine(fen, line)))).toBe('White wins a pawn');
  });

  it('leaves out an exchange the line stops in the middle of', () => {
    // 1. e4 e5 2. Nf3 d6 3. Nxe5: the pawn on d6 takes back, though the line stops before it does.
    const fen = 'rnbqkbnr/ppp2ppp/3p4/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 0 3';
    expect(describeOutcome(lineOutcome('white', readLine(fen, ucis(fen, ['Nxe5']))))).toBe('material stays level');
    expect(describeOutcome(lineOutcome('white', readLine(fen, ucis(fen, ['Nxe5', 'dxe5', 'Nc3']))))).toBe('White gives up a knight for a pawn (Nxe5 dxe5)');
  });

  it('cancels equal trades and words an uneven one from the side asked about', () => {
    // Puzzle aSgS1: after Qa6, Rxc1+ Ke2 Rxh1 Qxa7: Black takes a bishop and a rook for a pawn.
    const p = puzzle('aSgS1');
    const line = ucis(p.fen, ['Qa6', 'Rxc1+', 'Ke2', 'Rxh1', 'Qxa7']);
    expect(describeOutcome(lineOutcome('white', readLine(p.fen, line)))).toBe('White gives up a rook and a bishop for a pawn (Qa6 Rxc1+ Ke2 Rxh1 Qxa7)');
    expect(describeOutcome(lineOutcome('black', readLine(p.fen, line)))).toBe('Black wins a rook and a bishop for a pawn (Qa6 Rxc1+ Ke2 Rxh1 Qxa7)');
  });

  it('cancels matching pieces before trading one minor piece for another', () => {
    // Both queens and a bishop on each side come off. The extra piece Black takes is the knight.
    const fen = 'r1bqkb1r/pppn1ppp/5n2/3p2B1/3P4/2N5/PP2PPPP/R2QKBNR w KQkq - 0 6';
    const moves = ucis(fen, ['Nxd5', 'Nxd5', 'Bxd8', 'Bb4+', 'Qd2', 'Bxd2+', 'Kxd2', 'Kxd8']);
    const plies = readLine(fen, moves);
    const white = lineOutcome('white', plies);
    const black = lineOutcome('black', plies);
    expect(white).toMatchObject({ gains: ['pawn'], losses: ['knight'], gain: -2 });
    expect(black).toMatchObject({ gains: ['knight'], losses: ['pawn'], gain: 2 });
    expect(describeOutcome(white)).toBe('White gives up a knight for a pawn (Nxd5 Nxd5 Bxd8 Bb4+ Qd2 Bxd2+ Kxd2 Kxd8)');
  });

  it('names a back-rank mate by the king’s own pawns, and a mate the score shows beyond the line', () => {
    // Puzzle K1mbr: Rxb8 allows Qc8+ Rxc8 Rxc8#.
    const p = puzzle('K1mbr');
    const outcome = lineOutcome('black', readLine(p.fen, p.moves));
    expect(outcome.line).toEqual(['Rxb8', 'Qc8+', 'Rxc8', 'Rxc8#']);
    expect(outcome.mate).toEqual({
      by: 'white',
      in: 2,
      // Black's only reply was to take the queen, so the mating position is the only one.
      boxedBy: [
        { side: 'black', role: 'pawn', square: 'f7' },
        { side: 'black', role: 'pawn', square: 'g7' },
        { side: 'black', role: 'pawn', square: 'h7' },
      ],
      giver: { side: 'white', role: 'rook', square: 'c8' },
      // The rook mates from a distance: nothing next to the king needs protecting.
      guardedBy: [],
    });
    expect(describeOutcome(outcome)).toBe("White mates in 2 (Rxb8 Qc8+ Rxc8 Rxc8#); at the end, Black's own pawns on f7, g7 and h7 block its king in");
    // Puzzle Hzxlt: after Bxf7+ the king has two moves, so where it ends up is not said.
    const choice = puzzle('Hzxlt');
    const mated = lineOutcome('white', readLine(afterBlunder(choice), choice.moves.slice(1)));
    expect(mated.mate).toEqual({ by: 'white', in: 2 });
    expect(describeOutcome(mated)).toBe(`White mates in 2 (${mated.line.join(' ')})`);
    expect(describeOutcome(lineOutcome('white', [], { mate: 3 }))).toBe('White mates in 3');
    expect(describeOutcome(lineOutcome('white', [], { mate: -2 }))).toBe('Black mates in 2');
    // A mate in one is one event: the move itself, or the very next move.
    expect(describeOutcome(lineOutcome('white', [], { mate: -1 }))).toBe("Black's next move is checkmate");
    expect(describeOutcome(lineOutcome('black', [], { mate: 1 }))).toBe('it is checkmate');
  });

  it('reads the actual checkers, including a stationary rook in a discovered or double mate', () => {
    const fen = '7k/5B2/5K1N/8/8/8/8/7R w - - 0 1';
    const mate = lineOutcome('white', readLine(fen, ['h6g8'])).mate;
    expect(mate).toMatchObject({
      giver: { role: 'rook', square: 'h1' },
      guardedBy: [],
      discovery: { cleared: 'h6', guardedBy: [{ role: 'bishop', square: 'f7' }] },
    });
    const facts = explained(fen, 'h6g8', [], { mate: 1 });
    expect(facts.does).toContain("Moving off h6 opens the line for White's rook on h1 to give check");
    expect(facts.result).toContain("The knight on g8 is protected by White's bishop on f7");
    expect(facts.result).not.toContain('knight giving mate');

    const twice = '7k/5B2/5K1B/8/8/8/8/7R w - - 0 1';
    const double = lineOutcome('white', readLine(twice, ['h6g7']));
    expect(double.mate).toMatchObject({ giver: { role: 'rook', square: 'h1' }, also: { role: 'bishop', square: 'g7' } });
    expect(describeOutcome(double)).toContain("White's rook on h1 and White's bishop on g7 give double check");
    const ordinary = lineOutcome('white', readLine('7k/8/5K2/8/8/8/8/6Q1 w - - 0 1', ['g1g7']));
    expect(ordinary.mate).toMatchObject({ giver: { role: 'queen', square: 'g7' }, guardedBy: [{ role: 'king', square: 'f6' }] });
    expect(ordinary.mate).not.toHaveProperty('discovery');
  });

  it('names the stalemate after a queen promotion and checks the actual king squares', () => {
    const fen = '8/2P5/8/8/3r4/8/2K5/k7 w - - 1 6';
    const result = explained(fen, 'c7c8q', ['d4c4', 'c8c4'], { cp: 0 }).result;
    expect(result).toBe('the line ends in stalemate (c8=Q Rc4+ Qxc4). Black has no legal move and is not in check');
    expect(explained(fen, 'c7c8r', ['d4c4', 'c8c4'], { cp: 920 }).result).not.toMatch(/stalemate/);
    const kingOnB3 = '8/2P5/8/8/3r4/1K6/8/k7 w - - 1 6';
    expect(lineOutcome('white', readLine(kingOnB3, ['c7c8q', 'd4c4', 'c8c4'])).stalemate).toBeUndefined();
  });

  it('leaves out what a brief withholds: the moves, where a mate ends, and what the next move does', () => {
    // Puzzle K1mbr: Rxb8 allows Qc8+ Rxc8 Rxc8#.
    const p = puzzle('K1mbr');
    const [rxb8, qc8, ...rest] = p.moves as [string, string, ...string[]];
    const facts = (withheld = {}) => explained(p.fen, rxb8, [qc8, ...rest], { mate: -2 }, withheld).result;
    expect(facts()).toBe("White mates in 2 (Rxb8 Qc8+ Rxc8 Rxc8#); at the end, Black's own pawns on f7, g7 and h7 block its king in");
    // A Hint names no move.
    expect(facts({ moves: true })).toBe("White mates in 2; at the end, Black's own pawns on f7, g7 and h7 block its king in");
    // A Lesson turn that keeps the answer back doesn't say where a mate ends either.
    expect(facts({ moves: true, mateDetails: true })).toBe('White mates in 2');
    // Nor, after a reply, what the Player's next move in the line does: here, take the queen.
    const after = (playUci(p.fen, rxb8) as { fenAfter: string }).fenAfter;
    expect(explained(after, qc8, rest).does).toBe("gives check; puts the queen on c8, where Black's rook on b8 can take it");
    expect(explained(after, qc8, rest, undefined, { nextMove: true }).does).toBe('gives check');
  });
});

describe('pieces that can be taken', () => {
  it('counts a piece attacked by a cheaper one, or not defended, and only legal captures', () => {
    // Puzzle twkjj after Qf4+ Kb1: Black's queen on f4 hangs to the knight on e2, and White's bishop on c4 to the queen.
    const p = puzzle('twkjj');
    const loose = loosePieces(afterBlunder(p)).map((l) => `${l.piece.role}@${l.piece.square}<${l.attacker.role}@${l.attacker.square}`);
    expect(loose).toContain('queen@f4<knight@e2');
  });

  it('ignores a capture a pin makes illegal', () => {
    // Puzzle 5faJv after Qxe5 Nf3+: the pawn on g2 attacks f3 but is pinned to the king by the rook on g8.
    const p = puzzle('5faJv');
    const fen = (playUci(p.fen, p.moves[0] as string) as { fenAfter: string }).fenAfter;
    const afterCheck = (playUci(fen, p.moves[1] as string) as { fenAfter: string }).fenAfter;
    expect(loosePieces(afterCheck).some((l) => l.piece.square === 'f3' && l.attacker.square === 'g2')).toBe(false);
  });
});

describe('what a move does', () => {
  it.each([
    ['k7/8/8/3pP3/4K3/8/8/8 w - d6 0 1', 'e5d6', 'black', 'd5', 'd6'],
    ['8/8/8/4k3/3Pp3/8/8/K7 b - d3 0 1', 'e4d3', 'white', 'd4', 'd3'],
  ])('taking a checker en passant names its square and the landing square (%s)', (fen, move, side, square, landing) => {
    const piece = { side, role: 'pawn', square };
    expect(moveFacts(fen, move, [])).toEqual([
      { kind: 'answers-check', how: 'takes', checker: piece },
      { kind: 'takes', piece, enPassantTo: landing },
    ]);
    const does = explained(fen, move, []).does;
    expect(does).toContain('answers the check');
    expect(does).toContain(`pawn on ${square} en passant, landing on ${landing}`);
    expect(does?.match(/pawn on/g)).toHaveLength(1);
    expect(does).not.toContain(`pawn on ${landing}`);
  });

  it('the same move onto an occupied square takes the pawn there', () => {
    expect(explained('k7/8/3p4/4P3/4K3/8/8/8 w - - 0 1', 'e5d6', []).does).toBe("takes Black's pawn on d6");
  });

  it('keeps a guard of the square distinct from a legal recapture', () => {
    const fen = 'r1bq1rk1/bpp2ppp/p1np1n2/4p3/4P3/1BPP1N2/PP1N1PPP/R1BQR1K1 b - - 3 9';
    // The king guards f2, but the bishop on a7 covers it too. On this board the king cannot take the knight back.
    const [move, ...rest] = ucis(fen, ['Ng4', 'a3', 'Nxf2']);
    expect(moveFacts(fen, move!, rest).map(describeFact)).toContain(
      "now Black's knight on g4 attacks White's pawn on f2. White's king on g1 guards f2 but could not take back after that capture",
    );
    expect(playSan(readLine(fen, [move!, ...rest]).at(-1)!.fenAfter, 'Kxf2')).toBeUndefined();

    const pin = '3qr1k1/8/8/p7/1N2P3/8/8/4K3 w - - 0 1';
    const [knight, takes] = ucis(pin, ['Nd5', 'Qxd5']);
    expect(moveFacts(pin, knight!, [takes!]).map(describeFact)).toContain(
      "moves the attacked knight to d5, where Black's queen on d8 can take it. White's pawn on e4 guards d5 but could not take back after that capture",
    );
  });

  it('identifies the pawn before promotion and its new role after it', () => {
    const fen = '8/1k6/8/P7/8/8/6Kp/8 b - - 1 49';
    const [move, takes] = ucis(fen, ['h1=Q+', 'Kxh1']);
    const facts = moveFacts(fen, move!, [takes!]).map(describeFact);
    expect(facts).toContain('promotes to a queen');
    expect(facts).toContain("puts the queen on h1, where White's king on g2 can take it and nothing defends it");
  });

  it('a blunder that leaves a piece to be taken, when the line takes it, says the moved piece was its guard', () => {
    // Puzzle aSgS1: Qa6 steps off the c-file and leaves the bishop on c1, which the queen guarded, to the rook on c8.
    const p = puzzle('aSgS1');
    const facts = moveFacts(p.fen, p.moves[0] as string, p.moves.slice(1));
    expect(facts).toContainEqual({
      kind: 'leaves',
      loose: { piece: { side: 'white', role: 'bishop', square: 'c1' }, attacker: { side: 'black', role: 'rook', square: 'c8' }, defended: false },
      moved: false,
      wasLoose: false,
      unguarded: true,
    });
    expect(facts.map(describeFact)).toContain("stops guarding White's bishop on c1, leaving it where Black's rook on c8 can take it and nothing defends it");
  });

  it('a move made in check answers the check first, and blocking with a piece from home is not development (#32)', () => {
    // 1. e4 e5 2. Nf3 Nc6 3. d4 exd4 4. Nxd4 Nxd4 5. Qxd4 b6 6. Bc4 Bb7 7. Qe5+: Black can block with
    // the queen, the knight or the bishop. Be7 is the Blunder because the bishop on f8 was the only
    // guard of g7: the Engine's line (depth 14) takes it at once.
    const fen = 'r2qkbnr/pbpp1ppp/1p6/4Q3/2B1P3/8/PPP2PPP/RNB1K2R b KQkq - 3 7';
    const checker = { side: 'white', role: 'queen', square: 'e5' };
    const be7 = moveFacts(fen, 'f8e7', ['e5g7', 'e7b4', 'c2c3', 'd8e7', 'c3b4', 'e8c8', 'g7h8', 'g8f6']);
    expect(be7.map(describeFact)).toEqual([
      "blocks the check from White's queen on e5",
      "stops guarding Black's pawn on g7, leaving it where White's queen on e5 can take it and nothing defends it",
    ]);
    expect(moveFacts(fen, 'g8e7', ['b1c3', 'f7f6'])).toEqual([{ kind: 'answers-check', how: 'blocks', checker }]);
    // Taking the checker (1. e4 f5 2. Qh5+ g6 3. Qxg6+ hxg6), and stepping the king out of a rook's check.
    expect(moveFacts('rnbqkbnr/ppppp2p/6Q1/5p2/4P3/8/PPPP1PPP/RNB1KBNR b KQkq - 0 3', 'h7g6', [])).toContainEqual({ kind: 'answers-check', how: 'takes', checker: { side: 'white', role: 'queen', square: 'g6' } });
    expect(moveFacts('4k3/8/8/8/8/8/4R3/4K3 b - - 0 1', 'e8d7', [])).toContainEqual({ kind: 'answers-check', how: 'king', checker: { side: 'white', role: 'rook', square: 'e2' } });
    // A double check from a rook and a knight names both checkers.
    const double = moveFacts('4k3/8/3N4/8/8/8/4R3/4K3 b - - 0 1', 'e8f8', []);
    expect(double.map(describeFact)).toContain("moves the king out of the double check from White's rook on e2 and White's knight on d6");
  });

  it('a knight check that also attacks the queen is a double attack on the king and the queen', () => {
    // Puzzle 3VaHO: after Qxc6, Ne7+ forks the king on g8 and the queen on c6.
    const p = puzzle('3VaHO');
    const fen = afterBlunder(p);
    const facts = moveFacts(fen, p.moves[1] as string, p.moves.slice(2));
    expect(facts).toContainEqual({
      kind: 'double-attack',
      by: { side: 'white', role: 'knight', square: 'e7' },
      targets: [{ side: 'black', role: 'king', square: 'g8' }, { side: 'black', role: 'queen', square: 'c6' }],
    });
  });

  it('a check the pinned pawn can’t take back', () => {
    // Puzzle 5faJv: after Qxe5, Nf3+ can't be taken by the pawn on g2, pinned by the rook on g8.
    const p = puzzle('5faJv');
    const facts = moveFacts(afterBlunder(p), p.moves[1] as string, p.moves.slice(2));
    expect(facts).toContainEqual({ kind: 'pinned-attackers', pins: [{ piece: { side: 'white', role: 'pawn', square: 'g2' }, by: { side: 'black', role: 'rook', square: 'g8' } }] });
    expect(facts.map(describeFact)).toContain("can't be taken by White's pawn on g2, which Black's rook on g8 pins to its own king");
  });

  it('taking the pinner would leave the king in check from a rook', () => {
    // After Bc4+, Bxc4 takes the bishop pinning it, but the rook on e1 still gives check.
    expect(moveFacts('1k6/8/4K3/3B4/8/8/4b3/4r3 b - - 0 1', 'e2c4', [])).toMatchObject([
      { kind: 'check', discovery: { checker: { role: 'rook', square: 'e1' }, cleared: 'e2' } },
    ]);
  });

  it('only the rook behind the knight pins it, even with a second rook checking along the same file', () => {
    const facts = moveFacts('k3r3/8/4b3/8/4K3/4N3/8/4r3 b - - 0 1', 'e6c4', []);
    expect(facts).toContainEqual({ kind: 'pinned-attackers', pins: [{ piece: { side: 'white', role: 'knight', square: 'e3' }, by: { side: 'black', role: 'rook', square: 'e1' } }] });
  });

  it('a check along a line with a piece behind the king is a skewer, and the king move that allowed it stops guarding the square', () => {
    // Puzzle rRQ5u: Kg6 lets Rg8+ skewer the king on g6 and the rook on g3.
    const p = puzzle('rRQ5u');
    expect(moveFacts(p.fen, p.moves[0] as string, p.moves.slice(1))).toContainEqual({
      kind: 'stops-guarding',
      square: 'g8',
      next: { side: 'white', role: 'rook', square: 'g8' },
    });
    expect(moveFacts(afterBlunder(p), p.moves[1] as string, p.moves.slice(2))).toContainEqual({
      kind: 'skewer',
      king: { side: 'black', role: 'king', square: 'g6' },
      behind: { side: 'black', role: 'rook', square: 'g3' },
    });
  });

  it('a king walk that boxes in its own bishop, and only a king walk', () => {
    // 1. e4 e5 2. Ke2: the bishop on f1 has nowhere to go; 2. Be2 boxes in the queen for a while, which is normal.
    const fen = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2';
    const ke2 = moveFacts(fen, 'e1e2', []);
    expect(ke2).toContainEqual({ kind: 'blocks', pieces: [{ side: 'white', role: 'bishop', square: 'f1' }] });
    expect(kinds(ke2)).toContain('gives-up-castling');
    expect(kinds(moveFacts(fen, 'f1e2', []))).not.toContain('blocks');
  });

  it('a forced reply is the only legal move', () => {
    // Puzzle qLLWy: after Nc6+, Ka8 is Black's only move.
    const p = puzzle('qLLWy');
    const fen = (playUci(afterBlunder(p), p.moves[1] as string) as { fenAfter: string }).fenAfter;
    expect(kinds(moveFacts(fen, p.moves[2] as string, p.moves.slice(3)))).toContain('only-move');
  });

  it('says nothing tactical about quiet, sound moves in real games', () => {
    // Every Best or Good move in the golden games that takes nothing, gives no check and leaves
    // nothing to be taken, with the Engine's line after it: no attack, double attack, skewer or
    // loose piece is claimed.
    const tactical = new Set(['attacks', 'double-attack', 'skewer', 'leaves', 'pinned-attackers', 'stops-guarding']);
    let checked = 0;
    const claimed: string[] = [];
    for (const g of golden.games) {
      g.moves.forEach((m, i) => {
        const next = g.moves[i + 1];
        if (!next || /[x+#]/.test(m.san) || !['Best', 'Good'].includes(m.grade)) return;
        if (loosePieces(m.fenBefore).length || loosePieces(m.fenAfter).length) return;
        const line = next.candidates[0]?.pv ?? [];
        // A quiet position stays quiet only while the line does: no capture in its first two moves.
        if (readLine(m.fenAfter, line.slice(0, 2)).some((p) => p.captured)) return;
        checked++;
        const facts = moveFacts(m.fenBefore, m.uci, line).filter((f) => tactical.has(f.kind));
        if (facts.length) claimed.push(`${g.site} ${m.ply}. ${m.san}: ${facts.map(describeFact).join('; ')}`);
      });
    }
    expect(checked).toBeGreaterThan(80);
    expect(claimed, claimed.slice(0, 5).join('\n')).toEqual([]);
  });

  it('every fact names pieces that stand where it says, on real game positions', () => {
    // An invariant over every graded move: a fact never names an empty or wrong square.
    let facts = 0;
    for (const g of golden.games) {
      g.moves.forEach((m, i) => {
        const line = g.moves[i + 1]?.candidates[0]?.pv ?? [];
        for (const f of moveFacts(m.fenBefore, m.uci, line)) {
          facts++;
          const board = boardOf(m.fenAfter);
          const check = (p: { side: string; role: string; square: string }) => expect(board.get(p.square), `${g.site} ${m.ply}. ${m.san}: ${describeFact(f)}`).toBe(`${p.side} ${p.role}`);
          if (f.kind === 'leaves') [f.loose.piece, f.loose.attacker].forEach(check);
          if (f.kind === 'attacks') f.targets.flatMap((t) => [t.piece, t.attacker]).forEach(check);
          if (f.kind === 'double-attack') [f.by, ...f.targets].forEach(check);
          if (f.kind === 'skewer') [f.king, f.behind].forEach(check);
          if (f.kind === 'pinned-attackers') f.pins.flatMap((p) => [p.piece, p.by]).forEach(check);
          if (f.kind === 'blocks') f.pieces.forEach(check);
          if (f.kind === 'takes' && f.trade?.back) check(f.trade.back.by);
          // A checker or captured piece stood there before the move.
          if (f.kind === 'answers-check' || f.kind === 'takes') {
            const p = f.kind === 'takes' ? f.piece : f.checker;
            expect(boardOf(m.fenBefore).get(p.square), `${g.site} ${m.ply}. ${m.san}`).toBe(`${p.side} ${p.role}`);
          }
        }
      });
    }
    expect(facts).toBeGreaterThan(200);
  });
});

// What made the Coach give wrong reasons (Lichess games of October 2026, lines from the app's own
// Engine): a trade told as a loss, a move blamed for what was already so, and a better move called
// safe where it can be taken.
describe('facts that name the wrong cause, on real positions', () => {
  const said = (fen: string, sans: string[], beside = {}) => {
    const [uci, ...line] = ucis(fen, sans);
    return explained(fen, uci as string, line, undefined, {}, beside).does;
  };

  it('says who takes back and what, and calls it an even trade only when the whole count is even', () => {
    // The bishop on d5 is traded for the bishop on e6.
    const bishops = '2kr1r2/ppp4p/2npb1q1/3B2p1/2P3P1/PPB1P2P/4QP2/R4RK1 b - - 2 20';
    expect(said(bishops, ['Bxd5', 'cxd5', 'Ne7', 'Rad1', 'Qf7'])).toBe("takes White's bishop on d5, and White's pawn on c4 takes back the bishop: an even trade");
    // The knight is taken back, but the check after it wins the pawn on e4: a count that isn't even.
    const pawnUp = 'rnbqk1nr/ppp2ppp/3b4/3pN3/4PP2/8/PPPP2PP/RNBQKB1R b KQkq - 0 4';
    expect(said(pawnUp, ['Bxe5', 'fxe5', 'Qh4+', 'g3', 'Qxe4+'])).toBe("takes White's knight on e5, and White's pawn on f4 takes back the bishop");
    // A queen for a bishop is no trade to call even.
    const queen = 'r2qkb1r/pp1n1ppp/2p1p3/3n4/8/Q7/PPB2PPP/R1B1K1NR b KQkq - 1 11';
    expect(said(queen, ['Bxa3', 'bxa3', 'Qf6', 'Rb1'])).toContain("takes White's queen on a3, and White's pawn on b2 takes back the bishop");
    expect(said(queen, ['Bxa3', 'bxa3', 'Qf6', 'Rb1'])).not.toContain('even');
    // Taken back a move later, after a trade of bishops in between.
    const between = '2kr3r/pp4pp/1qpbpnb1/3pNp1n/P2P4/2P1P2P/1P1NBPPB/R1Q2RK1 w - - 3 14';
    const line = ['Nxg6', 'Bxh2+', 'Kxh2', 'hxg6', 'a5', 'Qc7+'];
    expect(said(between, line)).toBe("takes Black's bishop on g6, as part of an even trade");
    // A line that stops before the capture is answered proves nothing.
    expect(said(bishops, ['Bxd5'])).toBe("takes White's bishop on d5");
  });

  it('counts a reply from the capture it answers', () => {
    const fen = '2kr3r/pp4pp/1qpbpnb1/3pNp1n/P2P4/2P1P2P/1P1NBPPB/R1Q2RK1 w - - 3 14';
    const [nxg6 = '', ...rest] = ucis(fen, ['Nxg6', 'Bxh2+', 'Kxh2', 'hxg6', 'a5', 'Qc7+']);
    const after = (playUci(fen, nxg6) as { fenAfter: string }).fenAfter;
    const previous = { fen, uci: nxg6 };
    // On its own the reply looks like it wins a knight; White has just taken a bishop.
    expect(explained(after, rest[0] as string, rest.slice(1), undefined, {}, { previous }).does).toBe("takes White's bishop on h2, and White's king on g1 takes back the bishop: an even trade; gives check");
    expect(explained(after, rest[0] as string, rest.slice(1)).does).not.toContain('even');
    const [hxg6 = '', ...on] = ucis(after, ['hxg6', 'Bxd6', 'Rxd6', 'a5', 'Qc7']);
    expect(explained(after, hxg6, on, undefined, {}, { previous }).does).toBe("takes back White's knight on g6, which had just taken a bishop there, as part of an even trade");
    // What the Player plays next stays back when the Lesson's move does.
    expect(explained(after, rest[0] as string, rest.slice(1), undefined, { nextMove: true }, { previous }).does).toBe("takes White's bishop on h2; gives check");
  });

  it('says a move did nothing about a piece that could be taken before it, not that it left it unguarded', () => {
    const fen = '2rr2k1/p4ppp/4p3/1p1pR3/3Pn2N/1P6/P2q1PPP/R3Q1K1 w - - 6 25';
    expect(said(fen, ['Qf1', 'Qxd4', 'Nf3'])).toBe("does nothing about Black's queen on d2, which could already take White's pawn on d4 with nothing defending it");
    // Against a cheaper attacker a guard wouldn't help, so a missing one isn't named.
    const cheaper = 'r1r2k2/p2n1ppQ/qp2pb2/3p2N1/2pP3P/PNP1P3/1P3PP1/2KR3R w - - 1 20';
    expect(said(cheaper, ['f4', 'cxb3'])).toBe("does nothing about Black's pawn on c4, which could already take White's knight on b3");
    // The move took the guard away: that is the cause, and it is said.
    const p = puzzle('aSgS1');
    expect(said(p.fen, ['Qa6', 'Rxc1+'])).toContain("stops guarding White's bishop on c1, leaving it where");
  });

  it('leaves out a piece the better move leaves to be taken too', () => {
    // dxe4 is there after 4. f4 and after the better 4. d4: it isn't what went wrong.
    const fen = 'rnbqk1nr/ppp2ppp/3b4/3pN3/4P3/8/PPPP1PPP/RNBQKB1R w KQkq - 1 4';
    const played = ucis(fen, ['f4', 'Bxe5', 'fxe5', 'Qh4+', 'g3', 'Qxe4+']);
    const better = ucis(fen, ['d4', 'dxe4', 'Bc4', 'Bxe5', 'Qh5']);
    const brief = buildBrief({
      ask: {
        job: 'review-moment', fen, recentMoves: [], playerSide: 'white',
        move: { uci: 'f2f4', san: 'f4', grade: 'Mistake', playedScore: { cp: -150 } },
        candidates: [{ uci: 'd2d4', san: 'd4', score: { cp: 30 }, pv: better }],
        replies: [{ uci: played[1] as string, san: 'Bxe5', score: { cp: 150 }, pv: played.slice(1) }],
      },
      profile: { level: 'beginner', rating: 900, goals: [], notes: [] },
    });
    expect(brief.move?.does ?? '').not.toContain('e4');
    expect(brief.candidates[0]?.does).not.toContain('take');
    expect(said(fen, ['f4', 'dxe4'])).toContain("could already take White's pawn on e4");
  });

  it('a reply attacks a piece without saying it lost a guard it never had', () => {
    const fen = 'r2q1rk1/ppp1ppbp/2n3p1/8/2BPnB1P/4PN2/PP3PP1/R2Q1RK1 b - - 0 11';
    const [re8 = '', qb3 = '', ...rest] = ucis(fen, ['Re8', 'Qb3', 'Rf8', 'Qxb7']);
    const after = (playUci(fen, re8) as { fenAfter: string }).fenAfter;
    expect(explained(after, qb3, rest).does).toBe("now White's queen on b3 attacks Black's pawn on b7, which nothing defends");
    expect(explained(after, qb3, rest, undefined, {}, { previous: { fen, uci: re8 } }).does).toBe("now White's queen on b3 attacks Black's pawn on b7");
  });

  it('says a recommended move can be taken where it lands, though the line declines it', () => {
    const fen = 'rnbqk2r/3p1pp1/2p5/1pP1n2p/p3P3/1BN5/PPP2PPP/R1BQ1RK1 w kq - 0 11';
    const bd5 = ['Bd5', 'Ba6', 'Re1', 'Qh4', 'Qd4'];
    expect(said(fen, bd5, { recommended: true })).toBe("lands on d5, where Black's pawn on c6 can take it");
    expect(said(fen, bd5)).toBeUndefined();
    // A quiet square no piece can take on says nothing.
    expect(landsOpen(fen, 'b3a2')).toBeUndefined();
  });
});

describe('facts the adversarial reviews broke, on real positions', () => {
  // Each row: a position, a move and the line after it, the facts that must be there and the ones that must not.
  it.each([
    // Puzzle uY6qd: the rook on g1 moves away; the later capture on g1 takes the other rook.
    ['r4r1k/2p3pp/p7/P3P2n/1B2Q3/7q/1P3b1P/RN4RK w - - 0 28', ['Bxf8', 'Ng3+', 'Rxg3', 'Qf1+', 'Rg1', 'Qxg1#'], [], ['leaves']],
    // Puzzle M5aMk: the queen takes the bishop, so the pinned pawn that can't is beside the point.
    ['r1b1q1nr/ppp2Np1/1b1p1k1p/nP6/4P3/2P2Q2/P2P1PPP/RNB1K2R b KQ - 3 11', ['Bf5', 'Qxf5+', 'Ke7', 'Nxh8'], ['leaves'], ['pinned-attackers']],
    // A defender pinned to its king can't take back: Nd5 lands where only the pinned e4 pawn guards it.
    ['3qr1k1/8/8/p7/1N2P3/8/8/4K3 w - - 0 1', ['Nd5', 'Qxd5'], ['leaves'], []],
    // Nf6+ is taken at once; the queen falls to the queen behind the bishop, not to the knight.
    ['r4rk1/1b1q1ppp/p3p3/2p5/4NP2/3BnP2/PP4PP/R2Q1RK1 w - - 2 16', ['Nf6+', 'gxf6', 'Bxh7+', 'Kxh7', 'Qxd7'], [], ['double-attack']],
    // The king takes the checking rook, so nothing behind it is skewered.
    ['2R5/1p6/5rqp/p2kp1p1/Pp1n4/3P2Q1/5RPP/7K w - - 0 40', ['Rc5+', 'Kxc5', 'Qxe5+', 'Kc6'], [], ['skewer']],
    // A real skewer: Rg3+ and the rook takes on g7.
    ['7r/3Bn1pp/Q7/P3ppk1/4q3/2PR4/1P4PP/5R1K w - - 5 25', ['Rg3+', 'Kh4', 'Rxg7'], ['skewer'], []],
    // The queen still guards e2: Bxe2 Qxe2 is a trade, not a square the castling gave up.
    ['r3k1nr/ppp2ppp/2n5/3qp3/8/2BP1b2/PPP1BPPP/R2QK2R w KQkq - 0 9', ['O-O', 'Bxe2', 'Qxe2'], [], ['stops-guarding']],
    // Qxe4 leaves f2 to the queen's mate.
    ['r1b2rk1/ppp3pp/2p5/4p3/3Pn2q/2P2Q2/PP1N2PP/R1B3KR w - - 0 12', ['Qxe4', 'Qf2#'], ['stops-guarding'], []],
  ] as const)('%s %s', (fen, sans, present, absent) => {
    const [uci, ...line] = ucis(fen, [...sans]);
    const got = kinds(moveFacts(fen, uci as string, line));
    for (const k of present) expect(got, `${sans[0]} should say ${k}`).toContain(k);
    for (const k of absent) expect(got, `${sans[0]} should not say ${k}`).not.toContain(k);
  });

  it.each([
    ['8/1k6/8/P7/8/5K2/7p/8 w - - 0 49', 'white', 'f3f4', 'h2h1q', 'Black', 'Kf4 h1=Q'],
    ['8/7P/5k2/8/p7/8/1K6/8 b - - 0 49', 'black', 'f6f5', 'h7h8q', 'White', 'Kf5 h8=Q'],
  ] as const)('names the side promoting without inventing a capture after %s', (fen, side, move, reply, by, line) => {
    const outcome = lineOutcome(side, readLine(fen, [move, reply]));
    expect(outcome).toMatchObject({ gains: [], losses: [], gain: -8 });
    const result = `${by} promotes a pawn to a queen`;
    expect(explained(fen, move, [reply], { cp: -652 }).result).toBe(`${result} (${line})`);
    expect(explained(fen, move, [reply], { cp: -652 }, { moves: true }).result).toBe(result);
  });

  it.each([
    ['q', 'queen', 13], ['r', 'rook', 9], ['b', 'bishop', 7], ['n', 'knight', 7],
  ] as const)('counts the rook taken separately from promotion to a %s', (suffix, role, gain) => {
    const line = readLine('r7/1P6/8/7k/8/8/8/4K3 w - - 0 1', [`b7a8${suffix}`]);
    const white = lineOutcome('white', line);
    expect(white).toMatchObject({ gains: ['rook'], losses: [], gain });
    expect(describeOutcome(white)).toBe(`White wins a rook and promotes a pawn to a ${role}`);
    expect(describeOutcome(lineOutcome('black', line))).toBe(`Black loses a rook and White promotes a pawn to a ${role}`);
  });

  it('follows a promoted piece until it is taken, even after it moves', () => {
    const fen = '7k/P7/8/8/8/8/1K6/4r3 w - - 0 1';
    const line = readLine(fen, ucis(fen, ['a8=Q+', 'Kh7', 'Qe4+', 'Rxe4']));
    expect(describeOutcome(lineOutcome('white', line))).toBe('White loses a pawn (a8=Q+ Kh7 Qe4+ Rxe4)');
  });

  it('counts a promotion as material, so a new queen taken straight back is no gain', () => {
    // g8=Q Bxg8 Rxg8: the pawn became a queen and was taken, then the rook took the bishop.
    const fen = '5R2/6P1/8/7n/k2K4/8/b7/8 w - - 9 55';
    // Stopping before the recapture is not evidence that the new queen survives.
    expect(describeOutcome(lineOutcome('white', readLine(fen, ucis(fen, ['g8=Q', 'Bxg8']))))).toBe('material stays level');
    expect(describeOutcome(lineOutcome('white', readLine(fen, ucis(fen, ['g8=Q', 'Bxg8', 'Rxg8']))))).toBe('White wins a bishop for a pawn (g8=Q Bxg8 Rxg8)');
    // A quiet first move ends the count: a promotion further on is not counted at all.
    const before = '1R6/6P1/5n2/8/k2K4/8/b7/8 w - - 7 54';
    expect(describeOutcome(lineOutcome('white', readLine(before, ucis(before, ['Rf8', 'Nh5', 'g8=Q', 'Bxg8', 'Rxg8']))))).toBe('material stays level');
  });

  it('leaves a win unsaid when the piece that won it is lost a few moves later', () => {
    // Nc2+ Kd2 Nxa1 wins the rook, but the Engine's line traps the knight: Nxb3+ Bxb3 seven moves on.
    const fen = 'r4k1r/3n1ppp/p2Np3/8/1n1P4/4P3/1P3PPP/R3KB1R b KQ - 1 19';
    const line = ucis(fen, ['Nc2+', 'Kd2', 'Nxa1', 'Bc4', 'Ke7', 'Ne4', 'Rhc8', 'b3', 'Nxb3+', 'Bxb3', 'Rab8', 'Rb1']);
    const outcome = lineOutcome('black', readLine(fen, line));
    expect(describeOutcome(outcome)).toBe('Black wins a rook (Nc2+ Kd2 Nxa1)');
    expect(outcome.settled).toBe(false);
    expect(worthSaying(outcome, fen, { cp: 380 })).toBe(false);
    // The fork itself is still said: the knight checks the king and attacks the rook.
    expect(kinds(moveFacts(fen, line[0] as string, line.slice(1)))).toContain('double-attack');
  });

  it('keeps a count that later, even trades in the line leave as it was', () => {
    // Puzzle twkjj: Kb1 Qxc4 loses the bishop; the line's trades on c3 and e1 further on cancel out.
    const fen = 'rn2r1k1/ppp2ppp/8/3P4/1bB2qb1/2N5/PPQ1N1PP/2K1R2R w - - 2 14';
    const line = ucis(fen, ['Kb1', 'Qxc4', 'b3', 'Qc5', 'a3', 'Na6', 'Ng3', 'Qxc3', 'Qxc3', 'Rxe1+', 'Rxe1', 'Bxc3']);
    const outcome = lineOutcome('white', readLine(fen, line));
    expect(describeOutcome(outcome)).toBe('White loses a bishop (Kb1 Qxc4)');
    expect(outcome.settled).toBe(true);
  });

  it('keeps a loss that the moves after it only make worse', () => {
    // 23… Qh5 allows Nf6+, which opens the bishop on the queen. The line then takes a bishop too.
    const fen = 'r2b1rk1/3p1ppp/3P4/1PPb2q1/p2pN3/P2B2P1/4QP1P/R4RK1 b - - 1 23';
    const outcome = lineOutcome('black', readLine(fen, ucis(fen, ['Qh5', 'Nf6+', 'Bxf6', 'Qxh5', 'Be4', 'Bxe4', 'g6'])));
    expect(describeOutcome(outcome)).toBe('Black gives up a queen for a knight (Qh5 Nf6+ Bxf6 Qxh5)');
    expect(outcome.settled).toBe(true);
  });

  it('says a loss the Engine’s score agrees with, though the score grows slower than the material', () => {
    // Bf2 lets Bxh2+ Kxh2 Qxe6: White loses the queen, and the Engine scores it -5.37.
    const fen = '2r4r/ppk3pp/1q1bQp2/8/3pP3/4B3/PPP3PP/R4RK1 w - - 0 19';
    const outcome = lineOutcome('white', readLine(fen, ucis(fen, ['Bf2', 'Bxh2+', 'Kxh2', 'Qxe6', 'Bxd4', 'Qd6+', 'e5', 'Qxd4'])));
    expect(describeOutcome(outcome)).toBe('White loses a queen (Bf2 Bxh2+ Kxh2 Qxe6 Bxd4 Qd6+ e5 Qxd4)');
    expect(worthSaying(outcome, fen, { cp: -537 })).toBe(true);
    // The same count with a score that says the opposite is left unsaid.
    expect(worthSaying(outcome, fen, { cp: 300 })).toBe(false);
  });

  it('names a mated king’s own pieces only when they take its squares away', () => {
    // Qxg2#: the queen on g2 covers f2 and h2 itself, so the pawns there block nothing.
    const fen = 'r2r1k2/pb3ppQ/1p2pb2/3q4/3N4/4B3/PPB2PPP/R3R1K1 b - - 0 17';
    const outcome = lineOutcome('black', readLine(fen, ucis(fen, ['Qxg2#'])));
    expect(outcome.mate?.boxedBy).toEqual([]);
    expect(describeOutcome(outcome)).not.toContain('block');
  });
});

/** "e4" → "white pawn" for every occupied square of `fen`. */
function boardOf(fen: string): Map<string, string> {
  const names: Record<string, string> = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };
  const out = new Map<string, string>();
  fen.split(' ')[0]?.split('/').forEach((row, r) => {
    let file = 0;
    for (const ch of row) {
      if (/\d/.test(ch)) file += Number(ch);
      else {
        out.set(`${'abcdefgh'[file]}${8 - r}`, `${ch === ch.toUpperCase() ? 'white' : 'black'} ${names[ch.toLowerCase()]}`);
        file++;
      }
    }
  });
  return out;
}
