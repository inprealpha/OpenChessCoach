import { describe, expect, it } from 'vitest';
import { drawExplanation } from '@chess-coach/shared/analysis';
import { INITIAL_FEN, playSan } from '@chess-coach/shared/chess';
import { EngineService } from '../src/engine/service.ts';
import { createNodeEngine } from '../src/engine/node-engine.ts';
import { VERIFY_ENGINE } from '../src/verify/instance.ts';
import { client, instance, rows } from './helpers.ts';

const historyEnd = (sans: readonly string[]) => sans.reduce((fen, san) => playSan(fen, san)!.fenAfter, INITIAL_FEN);

describe('the draw rules in a recorded game', () => {
  it('explains a repeated move from its saved history after reopening, including the mating alternative', async () => {
    const app = await instance();
    const c = await client(app);
    const pgn = '[SetUp "1"]\n[FEN "4k3/8/5K2/8/8/8/3R4/8 w - - 0 90"]\n\n90. Rd6 Kf8 91. Rd5 Ke8 92. Rd6 Kf8 93. Rd5 Ke8 94. Rd6 1/2-1/2';
    const { game } = await c.request('games.importPgn', { pgn, playerSide: 'white' });
    await c.request('review.start', { gameId: game.id });
    const reopened = await client(app);
    const { review } = await reopened.request('review.get', { gameId: game.id });
    const moves = review!.moves;
    expect(moves[4]).toMatchObject({ san: 'Rd6', grade: 'Good', playedScore: { mate: 2 } });
    expect(moves[8]).toMatchObject({ san: 'Rd6', grade: 'Blunder', playedScore: { cp: 0 } });
    // Asked while the game is played, with the moves before, the desktop says what the Review says at the end.
    for (const [i, move] of moves.entries()) {
      const soFar = { startFen: moves[0]!.fenBefore, moves: moves.slice(0, i).map((m) => m.uci) };
      expect((await reopened.request('engine.grade', { fen: move.fenBefore, uci: move.uci, ply: i + 1, game: soFar })).move).toEqual(move);
    }
    await expect(reopened.request('engine.grade', { fen: INITIAL_FEN, uci: 'e2e4', game: { startFen: 'no position', moves: [] } })).rejects.toThrow('The position the game started from is not valid.');
    for (const i of [4, 8]) {
      const move = moves[i]!;
      const answer = await reopened.request('coach.ask', {
        job: 'why', fen: move.fenBefore, moveUci: move.uci, recentMoves: moves.slice(0, i).map((m) => m.san),
        gameId: game.id, playerSide: 'white', question: 'Why this Move Grade?',
      });
      const brief = app.coach.lastBrief!;
      expect(brief.move?.grade).toBe(move.grade);
      expect(brief.move?.san).toBe('Rd6');
      if (i === 4) {
        expect(brief.move?.draw).toBeUndefined();
        expect(brief.move?.evaluationAfter).toBe('M1');
      } else {
        expect(brief.move?.draw).toContain('Black can claim a draw by threefold repetition');
        expect(brief.move?.draw).toContain('94. Rd1 Kf8 95. Rd8#');
        expect(brief.move?.evaluationAfter).toBe('+0.00');
        expect(brief.move?.standing).toBe('the game is about level');
        expect(brief.replies).toBeUndefined();
        expect(answer.text).toContain('Black can claim a draw');
      }
    }
  });

  it('tells the Coach of a move that repeats a position a third time, also where no Review has it', async () => {
    const engine = new EngineService(() => createNodeEngine(), VERIFY_ENGINE);
    // White is a queen up, and 7. Ng5 brings the position after 3. Nxg5 up a third time.
    const recentMoves = 'e4 e5 Nf3 Qg5 Nxg5 Nf6 Nf3 Ng8 Ng5 Nf6 Nf3 Ng8'.split(' ');
    const about = { fen: historyEnd(recentMoves), recentMoves, playerSide: 'white' as const };
    const ask = await engine.factsFor({ ...about, job: 'try', moveUci: 'f3g5' });
    expect(ask.move).toMatchObject({ playedScore: { cp: 0 }, draw: expect.stringContaining('Black can claim a draw by threefold repetition') });
    expect(ask.replies).toEqual([]);
    // Named in a question about another move.
    expect((await engine.factsFor({ ...about, job: 'why', moveUci: 'a2a3', question: 'Why not Ng5?' })).asked).toMatchObject([{ san: 'Ng5', score: { cp: 0 } }]);
    // Without the moves before it nobody can know.
    expect((await engine.factsFor({ ...about, recentMoves: [], job: 'try', moveUci: 'f3g5' })).move!.draw).toBeUndefined();
  });

  it.each([0, 99, 100])('grades all eight plies, even after a claim at halfmove clock %s', async (half) => {
    const app = await instance();
    const c = await client(app);
    const pgn = `[SetUp "1"]\n[FEN "8/8/8/8/8/4k3/P1Q5/4K3 b - - ${half} 80"]\n\n80... Kd4 81. a4 Kd5 82. Qc4+ Kxc4 83. a5 Kb5 84. a6 1/2-1/2`;
    const { game } = await c.request('games.importPgn', { pgn, playerSide: 'white' });
    const review = await c.request('review.start', { gameId: game.id });
    expect(review.moves).toHaveLength(8);
    if (half > 0) expect(drawExplanation(review.moves, 1)).toContain('White can claim a draw under the 50-move rule. The game continued instead.');
    expect(drawExplanation(review.moves, 2)).toBeUndefined();
    expect(review.moves[3]).toMatchObject({ san: 'Qc4+', grade: 'Blunder' });
    expect((await c.request('review.get', { gameId: game.id })).review?.moves).toEqual(review.moves);
    expect(rows(app, 'SELECT ply FROM graded_moves WHERE game_id = ?', game.id)).toHaveLength(8);
  });

  it('continues after the third occurrence but refuses play after fivefold, 75 moves or mate', async () => {
    const engine = new EngineService(() => createNodeEngine(), VERIFY_ENGINE);
    const fourTrips = Array<string[]>(4).fill(['g1f3', 'g8f6', 'f3g1', 'f6g8']).flat();
    const moves = await engine.gradeGame(fourTrips, INITIAL_FEN);
    expect(moves).toHaveLength(16);
    expect(drawExplanation(moves, 8)).toContain('can claim a draw by threefold repetition');
    expect(drawExplanation(moves, 16)).toContain('automatically by fivefold repetition');
    await expect(engine.gradeGame([...fourTrips, 'e2e4'])).rejects.toThrow(/ended at ply 16/);
    const fen = '7k/8/5K2/8/8/8/8/6Q1 w - - 149 120';
    const draw = await engine.gradeGame(['g1d1'], fen);
    expect(drawExplanation(draw, 1)).toContain('automatically under the 75-move rule');
    await expect(engine.gradeGame(['g1d1', 'h8g8'], fen)).rejects.toThrow(/ended at ply 1/);
    const mate = await engine.gradeGame(['g1g7'], fen);
    expect(mate[0]).toMatchObject({ san: 'Qg7#', grade: 'Best', playedScore: { mate: 1 } });
    expect(drawExplanation(mate, 1)).toBeUndefined();
  });
});
