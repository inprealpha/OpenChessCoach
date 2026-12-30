// Second chances with or without the desktop. While the desktop is there, it chooses the
// positions and grades the moves. This device keeps the next positions with the Engine's answers, so
// the Player can go on without it, and sends the tries once it is back. The desktop grades them again
// and has the last word.
import type { Candidate, GradedMove } from '@chess-coach/shared/analysis';
import { alreadyGraded, answerTo, expecting, gradeTried, mistakeFor, NO_REASONS, reasonsFor } from '@chess-coach/shared/chance-answer';
import { playUci } from '@chess-coach/shared/chess';
import { isSoundGrade } from '@chess-coach/shared/grader';
import type { KeptChance, KeptChances, LoggedTry, Look, RequestBody, SecondChance, SecondChanceAnswer, SecondChances } from '@chess-coach/shared/protocol';
import { chooseToday, hasAnswerToFind, isFirst, isSameTry, judgedTry, misjudgedBefore, readingCounts, settle, takesWhatIsLeft } from '@chess-coach/shared/second-chance';
import { api, ApiError } from './api.svelte.ts';
import { chancesHere, handOver, isHere } from './game-here.svelte.ts';
import { desktopFirst } from './engine/desktop-first.ts';
import { analyse } from './engine/engine.svelte.ts';
import { CHANCE_TRIES, editWork, KEPT_CHANCES, store } from './storage.ts';

/** What the desktop sent, with how far its clock is ahead of this device's. */
interface Kept extends KeptChances {
  ahead: number;
}

/** A try made since: it isn't in what the desktop sent yet. */
interface HeldTry extends LoggedTry {
  position: string;
  look?: Look;
  /** Which of three moves the Player said are mistakes. */
  losing?: string[];
  /** Not a try: the answer was read in this game's Review. */
  read?: { gameId: number; ply: number };
  /** Whether the desktop has it. */
  sent: boolean;
  /** The desktop doesn't know the position yet: it comes from a game this device fetched first. */
  early?: true;
}

/** At most this often while the desktop reports one change after another, as when it looks through games. */
const REFRESH_MS = 15_000;
/** How long a try waits for the desktop to know its position. */
const EARLY_MS = 2 * 24 * 60 * 60_000;

/** Goes up when tries made away have reached the desktop, so a screen can ask it again. */
export const sync = $state({ count: 0 });

const held = async () => (await store.get<HeldTry[]>(CHANCE_TRIES)) ?? [];

/** The last change to the held tries, so that a read comes after it. */
let writing: Promise<unknown> = Promise.resolve();
function change(edit: (tries: HeldTry[]) => HeldTry[], fresh?: Kept): Promise<void> {
  const done = editWork([CHANCE_TRIES, KEPT_CHANCES], (get, set) => {
    set(CHANCE_TRIES, edit(get<HeldTry[]>(CHANCE_TRIES) ?? []));
    // Another tab may have heard from the desktop since.
    if (fresh && fresh.now >= (get<Kept>(KEPT_CHANCES)?.now ?? 0)) set(KEPT_CHANCES, fresh);
  });
  writing = done.catch(() => undefined);
  return done;
}

/** The positions this device keeps, each with the tries made since; null when it keeps none. */
async function read(): Promise<{ kept: Kept; positions: KeptChance[]; now: number } | null> {
  await writing;
  const kept = await store.get<Kept>(KEPT_CHANCES);
  if (!kept) return null;
  const since = await held();
  // The desktop's own look at the same game comes first.
  const here = (await chancesHere())?.positions.filter((h) => !kept.positions.some((k) => k.chance.position === h.chance.position)) ?? [];
  const positions = [...here, ...kept.positions].map((k) => ({
    ...k,
    tries: settle([...k.tries, ...since.filter((t) => t.position === k.chance.position && !k.tries.some((x) => isSameTry(x, t)))]),
  }));
  return { kept, positions, now: Date.now() + kept.ahead };
}

const away = (message: string) => new ApiError('offline', message);

/** The next second chance, from the desktop, or from this device while the desktop can't be reached or is missing tries made here. */
export async function nextChance(req: RequestBody<'chances.next'>): Promise<SecondChances> {
  const ofGameHere = req.gameId !== undefined && isHere(req.gameId);
  const waiting = !req.gameId && (await unsent()).length > 0 && (await read()) !== null;
  if (waiting) void syncChances();
  return desktopFirst(api.state === 'online' && !waiting && !ofGameHere, () => api.request('chances.next', req), async () => {
    const here = req.gameId && !ofGameHere ? null : await read();
    if (!here) throw away('Your games are on the desktop. Reconnect to practise your own positions.');
    const { kept, positions, now } = here;
    const { next, fresh, ...today } = chooseToday(
      positions.filter((k) => (ofGameHere ? k.chance.gameId === req.gameId : (k.chance.level !== undefined) === !!req.others)).map((k) => ({ ...k, position: k.chance.position, game: k.chance.gameId, ply: k.chance.ply, times: k.chance.games, inReach: true, held: k.chance.level === undefined && !!k.mistakes[0]?.held, mistake: () => k.mistakes[0]!, level: k.chance.level, lesson: k.chance.lesson, standsFor: k.chance.standsFor })),
      now,
      { more: req.more ?? req.others ?? false, inOrder: ofGameHere, ...(req.position ? { asked: req.position } : {}) },
    );
    return {
      ...today,
      chance: next ? { ...next.chance, tried: next.tries.filter((t) => t.first).length, ...(next.chance.three ? { misjudged: misjudgedBefore(next.chance.three, next.tries, now) } : {}) } : null,
      fresh: fresh.length,
      scan: { done: kept.games, total: kept.games, running: ofGameHere && !(await chancesHere())?.sure, failed: 0 },
      everTried: Math.max(kept.everTried ?? 0, positions.filter((k) => k.tries.some((t) => t.first)).length),
    };
  });
}

/** Has the searches behind an answer run while the Player thinks: a null move is the position's own answer. */
export function lookAhead(position: string, uci: string | null): void {
  void desktopFirst<unknown>(api.state === 'online', () => api.request('chances.ahead', { position, uci }), async () => {
    const known = uci && (await read())?.positions.find((k) => k.chance.position === position);
    if (known) await analyse(playUci(known.mistakes[0]!.fenBefore, uci)!.fenAfter);
  }).catch(() => undefined);
}

/**
 * Whether a move fails to an answer that the Player can look for. To be asked for it is to hear that the move
 * fails, so where neither the desktop nor this device can tell, nobody is asked. `takes`: the best answer takes what was left.
 */
export async function answerToFind(position: string, fen: string, uci: string): Promise<{ takes: boolean } | undefined> {
  const graded = await desktopFirst<{ move: GradedMove; replies: readonly Pick<Candidate, 'score' | 'pv'>[] } | undefined>(api.state === 'online', () => api.request('engine.grade', { fen, uci }), async () => {
    const known = (await read())?.positions.find((k) => k.chance.position === position);
    if (!known) return undefined;
    const mistake = mistakeFor(known.mistakes, uci);
    const after = await analyse(playUci(mistake.fenBefore, uci)!.fenAfter);
    return { ...(alreadyGraded(mistake, uci) ?? gradeTried(mistake, uci, after)), replies: after.lines };
  }).catch(() => undefined);
  if (!graded || isSoundGrade(graded.move.grade) || !hasAnswerToFind(graded.move.fenAfter, graded.replies)) return undefined;
  return { takes: takesWhatIsLeft(graded.move.fenAfter, graded.replies[0]!.pv[0]!) };
}

/** Grades a move in a second chance and logs the try, on the desktop or here; a null move shows the answer. */
export async function answerChance(position: string, uci: string | null, look?: Look): Promise<SecondChanceAnswer> {
  const here = await read();
  const known = here?.positions.find((k) => k.chance.position === position);
  const hold = (sound: boolean, first: boolean, sent: boolean) =>
    change((tries) => [...tries, { position, uci, at: here!.now, first, sound, shown: uci === null, ...(look ? { look } : {}), sent }]);
  return desktopFirst(api.state === 'online' && !(known && isHere(known.chance.gameId)), async () => {
    const answer = await api.request('chances.answer', { position, uci, ...(look ? { look } : {}) });
    // Held here too, so leaving the desktop a moment later doesn't bring the position back.
    if (known) await hold(answer.sound, isFirst(known.tries, here!.now), true);
    return answer;
  }, async (desktopSaid) => {
    if (!known) throw desktopSaid ?? away('Your desktop can’t be reached, and this device hasn’t kept this position. Try again once it’s back.');
    const mistake = mistakeFor(known.mistakes, uci);
    const tried = uci === null ? null : alreadyGraded(mistake, uci) ?? gradeTried(mistake, uci, await analyse(playUci(mistake.fenBefore, uci)!.fenAfter));
    // The answer counts without its reasons, so a search that fails only leaves them out.
    const search = (fen: string, multiPv?: number) => analyse(fen, undefined, multiPv);
    const why = await reasonsFor(search, mistake, tried).catch(() => NO_REASONS);
    const expected = tried && look && (await expecting(search, tried, look.reply).catch(() => undefined));
    const { answer, logged } = answerTo(mistake, tried && { ...tried, ...(expected ? { expected } : {}) }, known.tries, here!.now, why, mistake.explained);
    await hold(logged.sound, logged.first, false);
    return answer;
  });
}

/** Logs which of a position's three moves the Player said are mistakes. */
export async function judgeChance({ position, three }: SecondChance, losing: string[]): Promise<void> {
  const here = await read();
  const kept = here?.positions.some((k) => k.chance.position === position);
  const hold = async (sent: boolean) => {
    if (kept) await change((tries) => [...tries, { position, losing, ...judgedTry(three!, losing), at: here!.now, first: true, sent }]);
  };
  await desktopFirst(api.state === 'online', async () => {
    await api.request('chances.judged', { position, losing });
    await hold(true);
  }, () => hold(false));
}

/** The Player read in a Review what they should have played: it is no longer new to them today, away from the desktop too. */
export async function chanceSeen(gameId: number, ply: number, position: string): Promise<void> {
  const here = await read();
  const known = here?.positions.find((k) => k.chance.position === position);
  const hold = async (sent: boolean) => {
    if (!known || !readingCounts(known.tries, !!known.mistakes[0]?.held, here!.now)) return;
    await change((tries) => [...tries, { position, uci: null, at: here!.now, first: false, sound: false, shown: true, ...(isHere(gameId) ? {} : { read: { gameId, ply } }), sent }]);
  };
  await desktopFirst(api.state === 'online' && !isHere(gameId), async () => {
    await api.request('chances.seen', { gameId, ply });
    await hold(true);
  }, () => hold(false)).catch(() => undefined);
}

/** How many tries wait on this device for the desktop. */
export async function waitingTries(): Promise<number> {
  return (await unsent()).filter((t) => !t.read).length;
}

async function unsent(): Promise<HeldTry[]> {
  await writing;
  return (await held()).filter((t) => !t.sent && !t.early);
}

/** The positions tried here that the desktop hasn't heard of. */
export async function triedHere(): Promise<string[]> {
  await writing;
  return (await held()).filter((t) => !t.sent).map((t) => t.position);
}

let syncing: Promise<void> | undefined;

/** Sends the tries made away, oldest first, then keeps the desktop's positions as they are now. */
export function syncChances(): Promise<void> {
  syncing ??= (async () => {
    if (api.state !== 'online') return;
    await writing;
    let sent = 0;
    for (const t of await held()) {
      if (t.sent) continue;
      try {
        if (t.read) await api.request('chances.seen', { ...t.read, at: t.at });
        else if (t.losing) await api.request('chances.judged', { position: t.position, losing: t.losing, at: t.at });
        else await api.request('chances.answer', { position: t.position, uci: t.uci, at: t.at, ...(t.look ? { look: t.look } : {}) });
      } catch (err) {
        // The game is gone, or isn't the Player's any more. Anything else waits for the next time.
        if (!(err instanceof ApiError) || (err.code !== 'not-found' && err.code !== 'bad-request')) break;
        // Or the desktop hasn't brought in that game yet.
        if (err.code === 'not-found' && t.at > Date.now() - EARLY_MS) {
          await change((tries) => tries.map((x) => (x.at === t.at && x.position === t.position ? { ...x, early: true } : x)));
          continue;
        }
      }
      await change((tries) => tries.map((x) => (x.at === t.at && x.position === t.position ? { ...x, sent: true } : x)));
      sent++;
    }
    // What the desktop has now is in its answer; a try made while it answers isn't, and stays.
    const included = (await held()).filter((t) => t.sent).map((t) => t.at);
    const kept = await api.request('chances.keep', {});
    await change((tries) => tries.filter((t) => !included.includes(t.at)), { ...kept, ahead: kept.now - Date.now() });
    await handOver(kept.through);
    if (sent) sync.count++;
  })().catch(() => {
    // kept for the next time the desktop is back
  }).finally(() => (syncing = undefined));
  return syncing;
}

let refresh: ReturnType<typeof setTimeout> | undefined;
let refreshed = 0;
api.onChances = () => {
  refresh ??= setTimeout(() => {
    refresh = undefined;
    refreshed = Date.now();
    void syncChances();
  }, Math.max(1_000, refreshed + REFRESH_MS - Date.now()));
};
