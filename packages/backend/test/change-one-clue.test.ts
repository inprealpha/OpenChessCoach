import { describe, expect, it } from 'vitest';
import { parseSquare } from 'chessops/util';
import { gradeFromAnalyses } from '@chess-coach/shared/analysis';
import { otherSide, outcomeOf, piecesOf, playLine, positionFromFen, turnOf } from '@chess-coach/shared/chess';
import { cluePairs } from '@chess-coach/shared/content/change-one-clue';
import { createNodeEngine } from '../src/engine/node-engine.ts';
import { VERIFY_ENGINE } from '../src/verify/instance.ts';

for (const [side, pair] of Object.entries(cluePairs)) {
  describe(`Change one clue as ${side}`, () => {
    it('moves only the attacking bishop, turning mate into a queen the king can take', () => {
      const [danger, safe] = pair;
      expect(danger.mate).toBe(true);
      expect(safe.mate).toBe(false);
      expect(safe.replay.slice(0, 2)).toEqual(danger.replay);
      const rest = pair.map(({ fen, bishop, setup, history, mate, replay, target, side }) => {
        expect(history).toHaveLength(setup.length);
        expect(turnOf(fen)).toBe(side);
        const pieces = piecesOf(fen);
        expect(pieces).toContainEqual({ color: otherSide(side), role: 'bishop', square: bishop });
        const moves = playLine(fen, replay);
        expect(moves).toHaveLength(replay.length);
        const after = moves[1]!.fenAfter;
        const position = positionFromFen(after);
        const defenders = position.kingAttackers(parseSquare(target)!, otherSide(side), position.board.occupied);
        expect(defenders.has(parseSquare(bishop)!)).toBe(mate);
        if (mate) expect(outcomeOf(after)).toEqual({ reason: 'checkmate', winner: otherSide(side) });
        else expect(moves[2]!.san).toBe('Kx' + target);
        return pieces.filter((p) => p.square !== bishop);
      });
      expect(rest[0]).toEqual(rest[1]);
    });

    it('checks the knight move and the mating reply with Stockfish', async () => {
      const engine = await createNodeEngine();
      for (const { fen, replay, mate, setup, knight, block } of pair) {
        const before = await engine.analyse(fen, VERIFY_ENGINE);
        const after = await engine.analyse(playLine(fen, replay)[0]!.fenAfter, VERIFY_ENGINE);
        const graded = gradeFromAnalyses(setup.length + 1, knight, before, after);
        expect(graded.grade).toBe(mate ? 'Blunder' : 'Best');
        if (mate) {
          expect(after.lines[0]!.pv[0]).toBe(replay[1]);
          const blocked = playLine(fen, [block, replay[1]!]);
          expect(blocked).toHaveLength(1);
          const defence = await engine.analyse(blocked[0]!.fenAfter, VERIFY_ENGINE);
          expect(['Best', 'Good']).toContain(gradeFromAnalyses(setup.length + 1, block, before, defence).grade);
        }
      }
    });
  });
}
