// What the Player's games since a day show, held against those before it: for the Coach, which is told so of its own
// advice (told.ts), and for the piece of work on the main menu (work.ts).
import { luckApart, luckInLeft, SELDOM, type LeftOver, type PlayTopic } from '@chess-coach/shared/traits';
import type { AppContext } from './handlers/index.ts';
import { speedOf } from './game-record.ts';
import { clocksIn, gaveUp, LOOK_GAMES, lostOnTime, ownRows, scoreOf, type OwnGame } from './player-picture.ts';
import { hasOf, quickLooks, type MistakeKind, type QuickLook } from './quick-look.ts';

/** From fewer earlier games than this, how often something went wrong before says nothing. */
const ENOUGH_BEFORE = 20;

/** Of the games it looks through. A game that the Engine can't get through is never looked at, and mustn't keep the others waiting. */
const MOST = 0.9;

/** In how many games it happened since. */
export interface Count {
  wrong: number;
  /** The games it could be seen in. */
  of: number;
  /** In how many of 100 games it happened before; null after too few. */
  before: number | null;
  /** Null where luck may explain the difference. */
  clearly: 'fewer' | 'more' | null;
}

/**
 * For the one thing they work on, luck may say so more often than where the Coach asks about every kind of mistake: looked at
 * after every third game up to the 80th, 4 people in 100 would read a change that luck made (docs/research/play-questions.md).
 */
const SELDOM_FOR_ONE = 0.01;
/** Before so many games nobody expects a change. */
export const ENOUGH_TO_SAY = 10;

/** How many times something was left to be taken in ten games, as beside players 200 points higher. */
export interface Times {
  inTen: number;
  /** In ten games before, had they been as long. */
  before: number;
  clearly: Count['clearly'];
}

interface Game { row: OwnGame; look: QuickLook | undefined }
/** Whether it went wrong in a game; undefined where that game can't say. */
type Did = (game: Game) => boolean | undefined;
/** What the quick look calls it, for what it can see in a single move. */
export const WENT_WRONG: Partial<Record<PlayTopic, MistakeKind>> = { taken: 'left a piece', 'opening-moves': 'in the first ten moves', free: 'missed a free piece', mates: 'missed a mate' };
const seen = (topic: PlayTopic): Did => ({ look }) => look && hasOf(WENT_WRONG[topic]!, look);
const DID: Record<PlayTopic, Did> = {
  taken: seen('taken'),
  'opening-moves': seen('opening-moves'),
  free: seen('free'),
  mates: seen('mates'),
  time: ({ row }) => lostOnTime(row),
  // Of the games looked through, as only their last position says whether it was too early.
  resigning: ({ row, look }) => (look?.ended === undefined ? undefined : gaveUp(row, look.ended).gaveUp === 'own'),
  'won-games': ({ row, look }) => (look?.hadWon ? scoreOf(row) < 1 : undefined),
};

/** Whether it went wrong in this one game; undefined where the game can't say. */
export const wentWrongIn = (topic: PlayTopic, row: OwnGame, look: QuickLook | undefined) => DID[topic]({ row, look });

/** "31 at 5+0, 2 at 3+2". */
export function controlsOf(games: readonly OwnGame[]): string {
  const played = new Map<string, number>();
  for (const { control } of games.map(clocksIn)) {
    const says = control && `${control.base / 60}+${control.increment}`;
    if (says) played.set(says, (played.get(says) ?? 0) + 1);
  }
  return [...played].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([says, n]) => `${n} at ${says}`).join(', ');
}

export class Since {
  /** Games since then, of every speed. */
  readonly games: number;
  /** Of those that are counted, the ones the Engine has looked through. */
  readonly looked: number;
  /** The Engine is still busy with them. Counted meanwhile, the number changed two or three times while somebody looked at it. */
  readonly pending: boolean;
  /** Bullet has far more of every mistake, so an evening of it would look like a change. */
  readonly withoutBullet: boolean;
  /** At which time controls, the most played first, such as "31 at 5+0, 2 at 3+2": whether they took the advice to try another one shows nowhere else. */
  readonly controls: string;
  private readonly now: Game[];
  private readonly then: Game[];

  constructor(at: string, mine: readonly OwnGame[], looks: ReadonlyMap<number, QuickLook>) {
    const since = mine.filter((g) => Date.parse(g.played_at) > Date.parse(at));
    const bullet = since.length > 0 && since.every((g) => speedOf(g) === 'bullet');
    const like = (of: readonly OwnGame[]) => of.filter((g) => (speedOf(g) === 'bullet') === bullet).map((row) => ({ row, look: looks.get(row.id) }));
    [this.now, this.then] = [like(since), like(mine.slice(since.length))];
    this.games = since.length;
    this.controls = controlsOf(since);
    this.looked = this.now.filter((g) => g.look).length;
    this.pending = this.looked < MOST * Math.min(this.now.length, LOOK_GAMES);
    this.withoutBullet = this.now.length < since.length;
  }

  count(topic: PlayTopic): Count {
    const known = (of: readonly Game[]) => of.flatMap((g) => DID[topic](g) ?? []);
    const [now, then] = [known(this.now), known(this.then)];
    const [wrong, was] = [now.filter(Boolean).length, then.filter(Boolean).length];
    if (then.length < ENOUGH_BEFORE) return { wrong, of: now.length, before: null, clearly: null };
    const clearly = !now.length || luckApart([wrong, now.length], [was, then.length]) >= SELDOM ? null : wrong / now.length < was / then.length ? 'fewer' : 'more';
    return { wrong, of: now.length, before: Math.round((100 * was) / then.length), clearly };
  }

  /** How often they left something, for whoever works on that; null after too few games, now or before. */
  left(): Times | null {
    const known = (of: readonly Game[]) => of.flatMap((g) => g.look?.left ?? []);
    const over = (of: readonly LeftOver[]): LeftOver => ({ times: of.reduce((n, l) => n + l.times, 0), moves: of.reduce((n, l) => n + l.moves, 0) });
    const [games, earlier] = [known(this.now), known(this.then)];
    const [now, then] = [over(games), over(earlier)];
    if (games.length < ENOUGH_TO_SAY || earlier.length < ENOUGH_BEFORE || !then.moves) return null;
    const usual = (then.times / then.moves) * now.moves;
    const inTen = (times: number) => Math.round((10 * times) / games.length);
    return { inTen: inTen(now.times), before: inTen(usual), clearly: luckInLeft(now, then) >= SELDOM_FOR_ONE ? null : now.times < usual ? 'fewer' : 'more' };
  }
}

export const sinceThen = (app: AppContext, at: string): Since => new Since(at, ownRows(app.db), quickLooks(app));
