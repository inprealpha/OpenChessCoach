// The newest game from the Player's linked account, fetched and graded by this device alone while the
// desktop can't be reached: most open the app on their phone minutes after a loss, and the desktop
// sleeps. The desktop imports and grades the same game once it is back, and its grades are the record.
import { gradeFromAnalyses, gradeGame, type GradedMove } from '@chess-coach/shared/analysis';
import type { KnownMistake } from '@chess-coach/shared/chance-answer';
import { legalMoves, positionKey } from '@chess-coach/shared/chess';
import type { Engine } from '@chess-coach/shared/engine';
import { isBadGrade } from '@chess-coach/shared/grader';
import { isDecided, momentOf, pickKeyMoments } from '@chess-coach/shared/key-moments';
import { headerDate, sideOf } from '@chess-coach/shared/pgn';
import type { GameDetail, KeptChance, KeptChances, NewGames, Review } from '@chess-coach/shared/protocol';
import { PER_DAY, suspects, worth } from '@chess-coach/shared/second-chance';
import { repliesTo } from '@chess-coach/shared/second-chance-why';
import { fetchGamesSince, type SiteGame } from '@chess-coach/shared/sites';
import { api } from './api.svelte.ts';
import { analyse, quickLook } from './engine/engine.svelte.ts';
import { keepReview, keptReviews } from './kept-review.ts';
import { profile } from './profile.svelte.ts';
import { GAME_HERE, KEPT_CHANCES, store } from './storage.ts';

const DAY = 24 * 60 * 60_000;
/** The least time between two looks at the site. */
const LOOK_EVERY = 30_000;

interface GameHere {
  game: GameDetail;
  /** As the site orders games: the desktop has it once it has asked the site up to here. */
  time: number;
  /** The Player's Mistakes and Blunders, the costliest first; `sure` once no other can come before them. */
  mistakes: KnownMistake[];
  sure: boolean;
}

/** Ids of games this device fetched itself: far below those of other people's positions and Lessons, which are negative too. */
const idFor = (time: number) => -1_000_000_000 - Math.round(time / 1000);
export const isHere = (gameId: number): boolean => gameId < -1_000_000_000;

/** What a site sends to a browser may not ask who asks: a header of our own would be refused before the request is made. */
const plainFetch: typeof fetch = (url, init) => fetch(url, { ...init, headers: { accept: '*/*' } });

/** How far the grading for the Review has got. */
export const gradingHere = $state({ done: 0, total: 0 });

const read = () => store.get<GameHere>(GAME_HERE);

let lookedAt = -Infinity;
let grading: { id: number; review: Promise<Review> } | undefined;

/**
 * Asks the linked site for a game that ended since the desktop last did, and looks through it. `changed`
 * is called with every step: the game is here, and then its first mistake is.
 */
export async function lookHere(changed: () => Promise<void>): Promise<void> {
  const account = profile.profile?.ratingSource;
  const { through } = (await store.get<KeptChances>(KEPT_CHANCES)) ?? {};
  if (!account || !through) return;
  let here = await read();
  if (Date.now() - lookedAt > LOOK_EVERY && navigator.onLine) {
    lookedAt = Date.now();
    let newest: SiteGame | undefined;
    await fetchGamesSince({ fetch: plainFetch }, account.site, account.username, Math.max(through + 1, Date.now() - DAY), (games) => {
      newest = games.findLast((g) => g.finished && sideOf(g.game.headers, account.username)) ?? newest;
    }).catch(() => undefined);
    // A site can hand out an answer from before the game that is here already.
    if (newest && newest.time > (here?.time ?? 0)) {
      here = { game: detail(newest, account.username), time: newest.time, mistakes: [], sure: false };
      await store.set(GAME_HERE, here);
    }
  }
  if (!here) return;
  await changed();
  if (!here.sure) {
    for await (const mistakes of findMistakes(here.game)) {
      here = { ...here, mistakes };
      await store.set(GAME_HERE, here);
      await changed();
    }
    here = { ...here, sure: true };
    await store.set(GAME_HERE, here);
    await changed();
  }
  // Graded while the Player tries the first position, so the Review is there after it.
  void reviewHere(here.game.id).catch(() => undefined);
}

function detail({ site, sourceId, game, time }: SiteGame, username: string): GameDetail {
  const { White = 'White', Black = 'Black', Opening = '' } = game.headers;
  const playerSide = sideOf(game.headers, username)!;
  return {
    id: idFor(time), source: site, sourceId, white: White, black: Black, playerSide, opponent: playerSide === 'white' ? Black : White,
    result: game.result, opening: Opening === '?' ? '' : Opening, date: headerDate(game.headers) ?? null, hasReview: false, pgn: '', moves: game.moves, startFen: game.startFen,
  };
}

/** Only `analyse` is needed to grade a game. */
const asEngine = (search: Engine['analyse']) => ({ analyse: search }) as Engine;

/** As the desktop does it: a quick look says where to search properly, and the biggest loss is searched first. Gives all it has found each time. */
async function* findMistakes({ moves, startFen, playerSide }: GameDetail): AsyncGenerator<KnownMistake[]> {
  const swept = await gradeGame(asEngine((fen) => quickLook(fen)), moves, { multiPv: 1, depth: 0 }, startFen);
  const found: KnownMistake[] = [];
  for (const m of suspects(swept, playerSide).sort((a, b) => b.winLoss - a.winLoss)) {
    if (legalMoves(m.fenBefore).length < 2) continue;
    const before = await analyse(m.fenBefore);
    const after = await analyse(m.fenAfter);
    const move = gradeFromAnalyses(m.ply, m.uci, before, after, { startFen, moves: swept.slice(0, m.ply - 1) });
    if (!isBadGrade(move.grade) || isDecided(move)) continue;
    found.push({ ...move, replies: move.repeats ? repliesTo([move], 1) : after.lines[0]?.pv ?? [] });
    yield found.toSorted((a, b) => b.winLoss - a.winLoss);
  }
}

/** The Review of the game this device fetched, with the browser's grades and without the Coach. */
export async function reviewHere(id: number): Promise<{ game: GameDetail; review: Review } | undefined> {
  const kept = (await keptReviews()).find((r) => r.game.id === id);
  if (kept) return kept;
  const here = await read();
  if (here?.game.id !== id) return undefined;
  if (grading?.id !== id) {
    const review = gradeAll(here.game);
    grading = { id, review };
    review.catch(() => (grading = undefined));
  }
  return { game: here.game, review: await grading.review };
}

async function gradeAll(game: GameDetail): Promise<Review> {
  Object.assign(gradingHere, { done: 0, total: 0 });
  // One position at a time, so what the Player asks for meanwhile waits for one search at most.
  const moves: GradedMove[] = await gradeGame(asEngine((fen) => analyse(fen)), game.moves, api.engine, game.startFen, (done, total) => Object.assign(gradingHere, { done, total }));
  const review: Review = {
    gameId: game.id, playerSide: game.playerSide, result: game.result, createdAt: new Date().toISOString(), counted: false, overview: null,
    moments: pickKeyMoments(moves, game.playerSide).map(momentOf), moves,
  };
  await keepReview(game, review);
  return review;
}

/** Its positions, as the desktop would send them: at most a day's share. */
export async function chancesHere(): Promise<{ positions: KeptChance[]; sure: boolean } | undefined> {
  const here = await read();
  if (!here) return undefined;
  const { game, mistakes, sure } = here;
  return {
    sure,
    positions: mistakes.slice(0, PER_DAY).map((m) => ({
      chance: {
        position: positionKey(m.fenBefore), gameId: game.id, ply: m.ply, playerSide: game.playerSide, startFen: game.startFen, moves: game.moves.slice(0, m.ply - 1),
        opponent: game.opponent, opening: game.opening, games: 1, tried: 0, asksReply: true,
      },
      mistakes: [m], tries: [], worth: worth(m.winLoss, null), gamesSince: 0,
    })),
  };
}

/** What the main menu says of it. `tried`: the positions the Player has begun with. */
export async function newHere(tried: readonly string[]): Promise<NewGames> {
  const none: NewGames = { count: 0, games: [], lost: null };
  const here = await read();
  if (!here || here.time < Date.now() - DAY) return none;
  const { pgn: _pgn, moves: _moves, startFen: _startFen, ...game } = here.game;
  const positions = (await chancesHere())!.positions.filter((p) => !tried.includes(p.chance.position));
  const begun = positions.length < Math.min(PER_DAY, here.mistakes.length);
  const lost = game.result === (game.playerSide === 'white' ? '0-1' : '1-0') && !begun && (positions.length || !here.sure);
  return {
    count: 1,
    games: [{ ...game, moments: here.sure ? positions.length : null }],
    lost: lost ? { id: game.id, opponent: game.opponent, chance: positions[0]?.chance ?? null } : null,
  };
}

/** The desktop has asked the site up to `through`: from then on the game comes from there. */
export async function handOver(through: number | undefined): Promise<void> {
  const here = await read();
  if (here && through !== undefined && here.time <= through) await store.set(GAME_HERE, undefined);
}
