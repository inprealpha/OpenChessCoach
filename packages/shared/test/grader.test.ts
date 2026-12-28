// Golden tests of Move Grades on real Lichess positions.
import { describe, expect, it } from 'vitest';
import { gradeFromAnalyses } from '../src/analysis.ts';
import { INITIAL_FEN, playLine } from '../src/chess.ts';
import type { Analysis, Score } from '../src/engine.ts';
import { formatScore, gradeMove, onlyMissesAChance, scoreToCp, winningChances } from '../src/grader.ts';
import { game, golden } from './golden.ts';

describe('winning chances', () => {
  it('follows the Lichess curve', () => {
    expect(winningChances({ cp: 0 })).toBe(0);
    expect(winningChances({ cp: 100 })).toBeCloseTo(0.1821, 4);
    expect(winningChances({ cp: -300 })).toBeCloseTo(-0.5023, 4);
    // Capped at ±1000 centipawns, and mates count as more than any centipawn score.
    expect(winningChances({ cp: 5000 })).toBe(winningChances({ cp: 1000 }));
    expect(scoreToCp({ mate: 1 })).toBeGreaterThan(scoreToCp({ cp: 1000 }));
    expect(scoreToCp({ mate: -3 })).toBeLessThan(scoreToCp({ cp: -1000 }));
  });

  it('formats scores from the side to move', () => {
    expect(formatScore({ cp: 45 })).toBe('+0.45');
    expect(formatScore({ cp: -120 })).toBe('-1.20');
    expect(formatScore({ mate: 3 })).toBe('M3');
  });
});

describe('a move that only misses a chance', () => {
  it.each([
    ['back where they stood', { cp: 20 }, { cp: 0 }, true],
    ['better than before, though much more was there', { cp: 0 }, { cp: 300 }, true],
    ['clearly worse', { cp: 20 }, { cp: -60 }, false],
    ['losing already, and now mated', { mate: -9 }, { mate: -2 }, false],
  ] as const)('%s', (_, before, played, only) => {
    expect(onlyMissesAChance(before, played)).toBe(only);
  });
});

describe('Move Grade thresholds', () => {
  const best = { cp: 0 };
  it.each([
    [{ cp: 0 }, true, 'Best'],
    [{ cp: -40 }, false, 'Good'],
    [{ cp: -60 }, false, 'Inaccuracy'],
    [{ cp: -120 }, false, 'Mistake'],
    [{ cp: -200 }, false, 'Blunder'],
    [{ mate: -2 }, false, 'Blunder'],
  ] as const)('%o graded against an equal position is %s', (played, isTopMove, grade) => {
    expect(gradeMove({ best, played, isTopMove, givesMate: false, ending: undefined }).grade).toBe(grade);
  });
});

describe('a move that gives checkmate', () => {
  it('is Best, though the Engine lists another mate first', () => {
    expect(gradeMove({ best: { mate: 1 }, played: { mate: 1 }, isTopMove: false, givesMate: true, ending: undefined })).toEqual({ grade: 'Best', winLoss: 0 });
  });

  it('is Best when the Engine’s line mates in more moves, or it never listed the move', () => {
    // King and queen against king: Qg7# and Qd8# both mate at once; the Engine lists Qg7# alone.
    const fen = '6k1/8/5QK1/8/8/8/8/8 w - - 0 1';
    const before: Analysis = { fen, depth: 10, lines: [{ depth: 10, score: { mate: 1 }, pv: ['f6g7'] }] };
    expect(gradeFromAnalyses(1, 'f6g7', before, undefined).grade).toBe('Best');
    expect(gradeFromAnalyses(1, 'f6d8', before, undefined).grade).toBe('Best');
    expect(gradeMove({ best: { mate: 2 }, played: { mate: 1 }, isTopMove: false, givesMate: true, ending: undefined }).grade).toBe('Best');
  });

  it('is decided from the board, not from a mate in one the Engine reports after a quiet move', () => {
    // Qe7 gives no mate: Black's only move, Kh8, walks into Qh7#. The Engine after Qe7 reports
    // mate in one against Black, which flips to the mover's mate in one; it is still a mate in two.
    const fen = '6k1/8/5QK1/8/8/8/8/8 w - - 0 1';
    const before: Analysis = { fen, depth: 10, lines: [{ depth: 10, score: { mate: 1 }, pv: ['f6g7'] }] };
    const after: Analysis = { fen: '6k1/4Q3/6K1/8/8/8/8/8 b - - 1 1', depth: 10, lines: [{ depth: 10, score: { mate: -1 }, pv: ['g8h8', 'e7h7'] }] };
    expect(gradeFromAnalyses(1, 'f6e7', before, after).grade).toBe('Good');
    expect(gradeMove({ best: { mate: 1 }, played: { mate: 1 }, isTopMove: false, givesMate: false, ending: undefined }).grade).toBe('Good');
  });
});

describe('the material floor', () => {
  it('grades hanging a piece a queen down at least Mistake, though the winning chance barely moves', () => {
    // Ba6 a queen down: the best move keeps it at -9, Ba6 drops a bishop on top.
    const input = { best: { cp: -900 }, played: { cp: -1230 }, isTopMove: false, givesMate: false, ending: undefined };
    expect(gradeMove(input).winLoss).toBeLessThan(0.1);
    expect(gradeMove(input).grade).toBe('Mistake');
  });

  it('flags giving up three pawns of evaluation in a won position too', () => {
    expect(gradeMove({ best: { cp: 1500 }, played: { cp: 1150 }, isTopMove: false, givesMate: false, ending: undefined }).grade).toBe('Mistake');
  });

  it('gives a move the same grade whether or not the search saw a long mate before it', () => {
    // 26. Rxh7, ten pawns ahead: a Mistake at the end of the game, where the search saw a mate in 5, and Good in the Review.
    const grade = (best: Score, cp: number) => gradeMove({ best, played: { cp }, isTopMove: false, givesMate: false, ending: undefined }).grade;
    expect([{ mate: 4 }, { mate: 5 }, { mate: 10 }, { cp: 1200 }].map((best) => grade(best, 1000))).toEqual(['Good', 'Good', 'Good', 'Good']);
    expect(grade({ mate: 5 }, 650)).toBe('Mistake');
    expect(grade({ mate: 3 }, 1000)).toBe('Mistake');
  });

  it('leaves smaller losses in a decided position to the winning-chance formula', () => {
    expect(gradeMove({ best: { cp: -900 }, played: { cp: -1150 }, isTopMove: false, givesMate: false, ending: undefined }).grade).toBe('Good');
  });

  it('has nothing to say where only kings and pawns are left', () => {
    // 42. Kxa1, a new queen taken in a lost pawn ending: the Engine had -9.41 for leaving her there and -12.46 for this.
    const fen = '8/7p/7k/6p1/8/7P/1K4P1/q7 w - - 0 42';
    const lines = (at: string, uci: string, cp: number): Analysis => ({ fen: at, depth: 10, lines: [{ pv: [uci], score: { cp }, depth: 10 }] });
    expect(gradeFromAnalyses(83, 'b2a1', lines(fen, 'b2b3', -941), lines('8/7p/7k/6p1/8/7P/6P1/K7 b - - 0 42', 'h6h5', 1246)).grade).toBe('Good');
    // A win let go is one still.
    expect(gradeMove({ best: { cp: 700 }, played: { cp: 0 }, isTopMove: false, givesMate: false, ending: 'pawns' }).grade).toBe('Blunder');
  });

  it('never softens a worse grade', () => {
    expect(gradeMove({ best: { cp: 0 }, played: { cp: -400 }, isTopMove: false, givesMate: false, ending: undefined }).grade).toBe('Blunder');
  });
});

describe('a side that is mated whatever it plays', () => {
  it('gives no material away by being mated sooner', () => {
    // 100 a move of distance made mate in 7 instead of 10 look like 300 centipawns: a Mistake that cost nothing.
    const played = (mate: number) => gradeMove({ best: { mate: -10 }, played: { mate }, isTopMove: false, givesMate: false, ending: undefined }).grade;
    expect([-9, -7, -2].map(played)).toEqual(['Good', 'Good', 'Good']);
  });

  it('is not told "Good" for the move after which it is mated at once, where another one holds on', () => {
    // 28. h4 Good, Qh1#: the last lines of a beginner's lost game.
    const grade = (best: number) => gradeMove({ best: { mate: best }, played: { mate: -1 }, isTopMove: false, givesMate: false, ending: undefined }).grade;
    expect([-9, -2, -1].map(grade)).toEqual(['Inaccuracy', 'Inaccuracy', 'Good']);
  });

  it('still makes a Mistake by walking into a mate that wasn’t there', () => {
    expect(gradeMove({ best: { cp: -900 }, played: { mate: -3 }, isTopMove: false, givesMate: false, ending: undefined }).grade).toBe('Mistake');
  });
});

describe('a slower mate', () => {
  /** An analysis of a position from its lines' first moves and scores, as the Engine reported them. */
  const analysis = (fen: string, lines: [string, Score][]): Analysis => ({ fen, depth: 10, lines: lines.map(([uci, score]) => ({ pv: [uci], score, depth: 10 })) });
  // King and rook against king: Ra8 mates at once. The desktop's Stockfish at verify mode's depth
  // (10, five lines) reported these lines before the move and after it.
  const rook = analysis('7k/8/6K1/8/8/8/8/R7 w - - 0 1', [['a1a8', { mate: 1 }], ['a1b1', { mate: 2 }], ['a1c1', { mate: 2 }], ['a1a2', { mate: 2 }], ['a1a3', { mate: 2 }]]);

  it('is Good when the move still forces mate: nothing is given away (Lichess never faults a delayed mate)', () => {
    // 1. Kf6 still mates in 4 and 1. Kg5 in 6; mapped to centipawns they sit 300 and 500 below mate in 1.
    const kf6 = gradeFromAnalyses(1, 'g6f6', rook, analysis('7k/8/5K2/8/8/8/8/R7 b - - 1 1', [['h8g8', { mate: -4 }]]));
    const kg5 = gradeFromAnalyses(1, 'g6g5', rook, analysis('7k/8/8/6K1/8/8/8/R7 b - - 1 1', [['h8g7', { mate: -6 }]]));
    expect([kf6.grade, kf6.winLoss, kg5.grade, kg5.winLoss]).toEqual(['Good', 0, 'Good', 0]);
    expect(gradeMove({ best: { mate: 2 }, played: { mate: 5 }, isTopMove: false, givesMate: false, ending: undefined }).grade).toBe('Good');
  });

  it('keeps the material floor for a move that lets the mate go', () => {
    // King and queen: Qb8 mates at once; 1. Kg5 leaves White winning (+10.12) but with no mate in sight.
    const queen = analysis('7k/8/6K1/8/8/8/8/1Q6 w - - 0 1', [['b1b8', { mate: 1 }], ['b1a1', { mate: 2 }], ['b1c1', { mate: 2 }], ['b1h1', { mate: 2 }], ['b1d1', { mate: 2 }]]);
    const kg5 = gradeFromAnalyses(1, 'g6g5', queen, analysis('7k/8/8/6K1/8/8/8/1Q6 b - - 1 1', [['h8g7', { cp: -1012 }]]));
    expect([kg5.grade, kg5.winLoss]).toEqual(['Mistake', 0]);
    expect(gradeMove({ best: { mate: 3 }, played: { cp: 900 }, isTopMove: false, givesMate: false, ending: undefined }).grade).toBe('Mistake');
  });
});

describe('a queen or a rook against a lone king', () => {
  // The rook mate Lesson's 1. Ra4, at the desktop's depth: the Engine starts to see the end after
  // other moves (+5.72), not yet after this one (+4.03). Every one of them wins.
  const fen = '8/8/8/3k4/8/3K4/8/R7 w - - 4 3';
  const lines = (cp: number, uci: string) => [{ depth: 16, score: { cp }, pv: [uci] }];
  const grade = (uci: string, fenAfter: string, best: Score, cp: number) =>
    gradeFromAnalyses(1, uci, { fen, depth: 16, lines: [{ depth: 16, score: best, pv: ['a1d1'] }] }, { fen: fenAfter, depth: 16, lines: lines(-cp, 'd5e5') });

  it('is still won, so a slower way there is Good', () => {
    expect(grade('a1a4', '8/8/8/3k4/R7/3K4/8/8 b - - 5 3', { cp: 572 }, 403)).toMatchObject({ grade: 'Good', winLoss: 0 });
    expect(grade('a1a4', '8/8/8/3k4/R7/3K4/8/8 b - - 5 3', { cp: 1100 }, 403)).toMatchObject({ grade: 'Good', winLoss: 0 });
  });

  it('is graded as ever when the piece is lost, or a mate was in sight', () => {
    expect(grade('a1a5', '8/8/8/R2k4/8/3K4/8/8 b - - 5 3', { cp: 572 }, 0).grade).toBe('Blunder');
    expect(grade('a1a4', '8/8/8/3k4/R7/3K4/8/8 b - - 5 3', { mate: 3 }, 403).grade).not.toBe('Good');
  });
});

describe('golden games', () => {
  it(`were graded by ${golden.engine}`, () => {
    expect(golden.games).toHaveLength(8);
  });

  it('every stored Move Grade follows from its own Engine facts', () => {
    for (const g of golden.games) {
      for (const m of g.moves) {
        const lines = m.candidates.map((c) => ({ pv: c.pv, score: c.score, depth: 10 }));
        const after = { fen: m.fenAfter, depth: 10, lines: [{ pv: ['0000'], score: 'mate' in m.playedScore && m.playedScore.mate !== undefined ? { mate: -m.playedScore.mate } : { cp: -(m.playedScore as { cp: number }).cp }, depth: 10 }] };
        expect(gradeFromAnalyses(m.ply, m.uci, { fen: m.fenBefore, depth: 10, lines }, after).grade, `${g.site} ply ${m.ply}`).toBe(m.grade);
      }
    }
  });

  it('grades a sound fourth-best move Good, not as an error', () => {
    // 2. Bc4 in the Italian Game (i425hmuv): the Engine's fourth choice, and a perfectly good move.
    const m = game('i425hmuv').moves[2];
    expect(m?.san).toBe('Bc4');
    expect(m?.candidates.findIndex((c) => c.uci === m.uci)).toBe(3);
    expect(m?.grade).toBe('Good');
  });

  it('finds the known blunders', () => {
    const blunders = (id: string) => game(id).moves.filter((m) => m.grade === 'Blunder').map((m) => `${m.ply}:${m.san}`);
    expect(blunders('wvkkfh56')).toEqual(['13:Nd5', '31:Qe2']);
    expect(blunders('xd9vkd47')).toEqual(['25:f3', '30:Bxe4', '41:Qxe3']);
    expect(blunders('i425hmuv')).toEqual([]);
  });

  it('grades the opening book moves of the Italian Game Best or Good', () => {
    for (const m of game('i425hmuv').moves.slice(0, 8)) expect(['Best', 'Good'], `${m.ply}:${m.san}`).toContain(m.grade);
  });
});

describe('a move that ends the game in a draw', () => {
  /** The verify-mode Engine's lines (depth 10, 5 lines) on a bare position, which shows no repetition. */
  const analysis = (fen: string, lines: [string, Score][]): Analysis => ({ fen, depth: 10, lines: lines.map(([uci, score]) => ({ pv: [uci], score, depth: 10 })) });
  // 1. e4 e5 2. Qh5 Qg5 3. Qxg5, then both knights out and back twice: White is a queen up.
  const SHUFFLE = ['e2e4', 'e7e5', 'd1h5', 'd8g5', 'h5g5', 'b8c6', 'g1f3', 'c6b8', 'f3g1', 'b8c6', 'g1f3', 'c6b8'];
  const queenUp = analysis('rnb1kbnr/pppp1ppp/8/4p1Q1/4P3/5N2/PPPP1PPP/RNB1KB1R w KQkq - 7 7', [
    ['g5e5', { cp: 710 }],
    ['h2h4', { cp: 698 }],
    ['a2a4', { cp: 693 }],
    ['g5g3', { cp: 684 }],
    ['d2d4', { cp: 665 }],
  ]);
  const afterNg1 = analysis('rnb1kbnr/pppp1ppp/8/4p1Q1/4P3/8/PPPP1PPP/RNB1KBNR b KQkq - 8 7', [['h7h5', { cp: -640 }]]);

  it('scores the third occurrence of a position as a draw: a queen up, 7. Ng1 throws the win away', () => {
    const game = { startFen: INITIAL_FEN, moves: playLine(INITIAL_FEN, SHUFFLE) };
    const g = gradeFromAnalyses(13, 'f3g1', queenUp, afterNg1, game);
    expect(g.playedScore).toEqual({ cp: 0 });
    expect(g.grade).toBe('Blunder');
    // The bare positions alone can't tell: they read it as keeping the queen.
    expect(gradeFromAnalyses(13, 'f3g1', queenUp, afterNg1).grade).toBe('Good');
  });

  it('a queen up, 8. Nf3 lets Black repeat the position: it gives the win away, with the answer that does it', () => {
    // The position after 4… a6 came back with 6… Nc6, and does once more with 8… Nc6.
    const home = ['f3g1', 'c6b8'];
    const moves = playLine(INITIAL_FEN, [...SHUFFLE.slice(0, 7), 'a7a6', ...home, 'g1f3', 'b8c6', ...home]);
    const twice = { startFen: INITIAL_FEN, moves };
    const before = analysis(moves.at(-1)!.fenAfter, [['g1f3', { cp: 700 }], ['h2h4', { cp: 698 }]]);
    const g = gradeFromAnalyses(15, 'g1f3', before, undefined, twice);
    expect(g).toMatchObject({ grade: 'Blunder', playedScore: { cp: 0 }, repeats: 'b8c6' });
    expect(g.candidates.map((c) => [c.san, c.score.cp, c.pv])).toEqual([['h4', 698, ['h2h4']], ['Nf3', 0, ['g1f3', 'b8c6']]]);
    // Not listed, it takes the draw instead of the search after it.
    expect(gradeFromAnalyses(15, 'g1f3', { ...before, lines: before.lines.slice(1) }, analysis(g.fenAfter, [['h7h5', { cp: -640 }]]), twice)).toMatchObject({ grade: 'Blunder', repeats: 'b8c6' });
    // The first time round it costs nothing, and a side that loses anyway keeps its score.
    expect(gradeFromAnalyses(11, 'g1f3', before, undefined, { ...twice, moves: moves.slice(0, 10) })).not.toHaveProperty('repeats');
    expect(gradeFromAnalyses(15, 'g1f3', analysis(before.fen, [['g1f3', { cp: -300 }]]), undefined, twice).playedScore).toEqual({ cp: -300 });
  });

  it('a queen down, the draw that the Engine did not list is the best move', () => {
    const game = { startFen: INITIAL_FEN, moves: playLine(INITIAL_FEN, [...SHUFFLE, 'f3g1']) };
    const g = gradeFromAnalyses(14, 'h7h5', afterNg1, undefined, game);
    expect(g.candidates[0]).toMatchObject({ san: 'Nc6', score: { cp: 0 }, repeats: 'b8c6' });
    expect(g.grade).toBe('Blunder');
  });

  it('a queen down, the repetition is the best move there is', () => {
    const game = { startFen: INITIAL_FEN, moves: playLine(INITIAL_FEN, [...SHUFFLE, 'f3g1']) };
    const queenDown = analysis(afterNg1.fen, [
      ['h7h5', { cp: -640 }],
      ['g8f6', { cp: -642 }],
      ['a7a5', { cp: -648 }],
      ['b8c6', { cp: -651 }],
      ['b8a6', { cp: -656 }],
    ]);
    const g = gradeFromAnalyses(14, 'b8c6', queenDown, undefined, game);
    expect(g.grade).toBe('Best');
    expect(g.candidates.map((c) => [c.san, c.score])).toEqual([
      ['Nc6', { cp: 0 }],
      ['h5', { cp: -640 }],
      ['Nf6', { cp: -642 }],
      ['a5', { cp: -648 }],
      ['Na6', { cp: -656 }],
    ]);
  });

  it('scores a move that ends the game by the fifty-move rule as a draw too', () => {
    // 121. Qg7# mates; any other Queen move is the hundredth half-move without a capture or a pawn move.
    const fen = '7k/8/5K2/8/8/8/8/6Q1 w - - 99 120';
    const before = analysis(fen, [['g1g7', { mate: 1 }], ['g1d1', { cp: 0 }]]);
    const g = gradeFromAnalyses(1, 'g1d1', before, undefined, { startFen: fen, moves: [] });
    expect(g.playedScore).toEqual({ cp: 0 });
    expect(g.grade).toBe('Blunder');
  });
});
