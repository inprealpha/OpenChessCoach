import type { CheckedLine } from '@chess-coach/shared/coach/engine-tool';
import type { ShownBoard } from '@chess-coach/shared/coach/types';
import type { RequestBody, RequestType, ResponseBody, ServerEvent } from '@chess-coach/shared/protocol';
import type { AtLogin } from '../at-login.ts';
import type { Clock } from '../clock.ts';
import type { Db } from '../db.ts';
import type { Pairing, Device } from '../pairing.ts';
import type { CoachService } from '../coach/service.ts';
import type { EngineService } from '../engine/service.ts';
import type { EngineConfig } from '../server.ts';
import type { NewPositions } from '../new-positions.ts';
import type { PupilPosition } from '../pupil-moves.ts';
import type { TemptingMovesService } from '../tempting-moves/service.ts';
import type { TunnelManager } from '../tunnel.ts';
import type { NewestVersion } from '../newest.ts';
import type { Usage } from '../usage.ts';
import { coachHandlers } from './coach.ts';
import { engineHandlers } from './engine.ts';
import { gameHandlers } from './games.ts';
import { lessonHandlers } from './lessons.ts';
import { chanceHandlers } from './chances.ts';
import { movePointHandlers } from './move-points.ts';
import { profileHandlers } from './profile.ts';
import { playHandlers } from './play.ts';
import { systemHandlers } from './system.ts';
import { usageHandlers } from './usage.ts';

export interface AppContext {
  db: Db;
  clock: Clock;
  pairing: Pairing;
  coach: CoachService;
  /** The desktop's Engine, for Reviews, Lesson turns and every Coach brief. */
  desktopEngine: EngineService;
  verify: boolean;
  /** Verify runs may put several simulated providers behind the same router. */
  fakeCoach?: import('../coach/fake.ts').FakeCoach;
  version: string;
  engine: EngineConfig;
  readonly lanUrl: string;
  localUrl: string;
  tunnel: TunnelManager;
  usage: Usage;
  newest: NewestVersion;
  fetch: typeof fetch;
  broadcast: (event: ServerEvent) => void;
  /** Closes connections whose token is no longer valid. */
  revalidate: () => void;
  /** Aborted when the app closes, for work that outlives its request, such as a Review. */
  stopping: AbortSignal;
  /** The moves a Player would reach for, from Maia-3 or the verify-mode fake. */
  temptingMoves: TemptingMovesService;
  /** Other people's positions, for Safe moves. */
  newPositions: NewPositions;
  /** Where the pupil shows what it was taught. */
  pupilPositions: readonly PupilPosition[];
  log: (line: string) => void;
  /** Ends the app, when it runs without a terminal to end it in. */
  stop?: () => void;
  /** Starts the app when its owner logs in, where the installers put it. */
  atLogin?: AtLogin;
}

export interface RequestContext {
  app: AppContext;
  device: Device;
  signal: AbortSignal;
  /** Cancel only a Coach question belonging to this connection. */
  cancelCoach?: (requestId: string) => boolean;
  /**
   * Whether the connection is still open. False as soon as its close arrives, which can be before
   * `signal` aborts: once closing, the app has told the Player the request failed.
   */
  connected: () => boolean;
  /** Streams a chunk of Coach text for this request, or with `status` what the Coach is doing meanwhile. */
  delta: (text: string, status?: string, checked?: CheckedLine[], board?: ShownBoard) => void;
  /** Reports how far the desktop has got with this request; a total of 0 means it isn't known yet. */
  progress: (done: number, total: number) => void;
  /** Replaces this connection's token, after a pairing reset. */
  setToken: (token: string) => void;
}

export type Handler<K extends RequestType> = (req: RequestBody<K>, ctx: RequestContext) => Promise<ResponseBody<K>>;
export type HandlerMap<K extends RequestType = RequestType> = { [P in K]: Handler<P> };

export const handlers: HandlerMap = {
  ...systemHandlers,
  ...profileHandlers,
  ...playHandlers,
  ...gameHandlers,
  ...chanceHandlers,
  ...movePointHandlers,
  ...lessonHandlers,
  ...coachHandlers,
  ...engineHandlers,
  ...usageHandlers,
};
