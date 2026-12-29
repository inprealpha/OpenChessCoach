import { INITIAL_FEN } from '@chess-coach/shared/chess';
import { asksReplyInPlay } from '@chess-coach/shared/second-chance';
import { goodAnswers } from '../looks.ts';
import { gameSoFar, opponentInfo, opponentMove } from '../opponent.ts';
import { lastGameRead, readAhead } from '../player-level.ts';
import type { HandlerMap } from './index.ts';

export const engineHandlers: HandlerMap<'engine.analyse' | 'engine.grade' | 'engine.threat' | 'opponent.info' | 'opponent.move' | 'opponent.heard'> = {
  'engine.analyse': async (req, { app, signal }) => app.desktopEngine.analyse(String(req.fen), undefined, signal),
  'engine.grade': async ({ fen, uci, ply, ahead, game }, { app, signal }) =>
    app.desktopEngine.grade(String(fen), String(uci), Number.isInteger(ply) && (ply as number) > 0 ? (ply as number) : 1, signal, ahead === true ? 'nobody' : 'player',
      game && gameSoFar(game.startFen, game.moves)),
  'engine.threat': async (req, { app, signal }) => ({ threat: (await app.desktopEngine.threat(String(req.fen), signal)) ?? null }),
  'opponent.info': async (_req, { app }) => {
    await lastGameRead(app);
    return { ...opponentInfo(app.temptingMoves, app.db), asksReply: asksReplyInPlay(goodAnswers(app.db)) };
  },
  'opponent.move': async (req, { app, signal }) => ({ move: await opponentMove(app.temptingMoves, req, signal) }),
  'opponent.heard': async (req, { app }) => {
    await readAhead(app, gameSoFar(INITIAL_FEN, req.moves).moves);
    return {};
  },
};
