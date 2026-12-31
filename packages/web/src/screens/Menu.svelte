<script lang="ts">
  // The main menu: a Continue card that follows the Player (an Engine Game in progress, the game they have just won, else
  // the one they lost this evening, today's step of a plan they keep, a position from their own games worth another try, a game once the day's positions are
  // done, or their next Lesson; a game left for half a day comes after the position), then everything there is to do, each row saying what waits there, and a prompt to
  // import games while the Player has none (with a sample Review to try first). The Board, Settings
  // and the Player Profile are in the header.
  import { untrack } from 'svelte';
  import { INITIAL_FEN, SIDE_NAMES } from '@chess-coach/shared/chess';
  import { decisions, type Decision } from '@chess-coach/shared/content/lessons';
  import Piece from '../components/Piece.svelte';
  import Diagram from '../score/Diagram.svelte';
  import Icon from '../score/Icon.svelte';
  import { store } from '../lib/storage.ts';
  import { decisionsMade, suggestNext } from '@chess-coach/shared/content/course';
  import { openingFamily } from '@chess-coach/shared/openings';
  import { opponentName } from '@chess-coach/shared/opponent';
  import type { GameSummary, NewGames, SecondChance, SecondChances } from '@chess-coach/shared/protocol';
  import { PER_DAY } from '@chess-coach/shared/second-chance';
  import LossNotice from '../components/LossNotice.svelte';
  import PlayOnPhone from '../components/PlayOnPhone.svelte';
  import NewerVersion from '../components/NewerVersion.svelte';
  import ShareUsage from '../components/ShareUsage.svelte';
  import { ApiError, api } from '../lib/api.svelte.ts';
  import { Line } from '../lib/game.svelte.ts';
  import { gameInProgress, type GameInProgress } from '../lib/game-in-progress.ts';
  import { currentGame, type Saved } from '../lib/game-slot.ts';
  import { offersGame } from '../lib/next-game.ts';
  import { opponentToOffer } from '../lib/opponent.ts';
  import { engineStatus } from '../lib/engine/engine.svelte.ts';
  import { gameAt, outcome } from '../lib/game-words.ts';
  import { keptApp } from '../lib/keep-app.svelte.ts';
  import { newGames } from '../lib/new-games.svelte.ts';
  import { playOnLink } from '../lib/play-on.ts';
  import { chanceLink, MAKE_PLAN, startLink } from '../lib/starts.ts';
  import { nextChance, sync } from '../lib/kept-chances.svelte.ts';
  import { keptGames } from '../lib/kept-games.ts';
  import { lessonCatalogue, loadLesson } from '../lib/content.ts';
  import { lessonProgress, lessonStatus } from '../lib/lesson-progress.svelte.ts';
  import { profile } from '../lib/profile.svelte.ts';
  import { router } from '../lib/router.svelte.ts';
  import { SETTLED } from '@chess-coach/shared/player-picture';
  import { PRACTISE, WORK } from '@chess-coach/shared/work';
  import { keptPlan } from '../lib/plan.svelte.ts';
  import { keptWork } from '../lib/work.svelte.ts';
  import { choiceOf, rememberChoice, wordsOf } from '../lib/folds.ts';

  /**
   * Which games the Player has: none, only the sample game (which isn't theirs), or games of their
   * own; from the desktop, else from the list this device kept; null while unknown.
   */
  let games = $state<'none' | 'sample' | 'own' | null>(null);

  let gamesRead = $state(false);

  let latest = $state<GameSummary>();
  let total = $state(0);
  let readable = $state(0);

  function whichGames(list: { games: GameSummary[]; total: number }): 'none' | 'sample' | 'own' {
    latest = list.games[0];
    total = list.total;
    if (list.total === 0) return 'none';
    // There is only ever one sample game, so a second game is the Player's own.
    return list.total === 1 && list.games[0]?.source === 'sample' ? 'sample' : 'own';
  }

  async function checkForGames(): Promise<void> {
    await readGames();
    gamesRead = true;
  }

  async function readGames(): Promise<void> {
    if (api.state === 'online') {
      try {
        games = whichGames(await api.request('games.list', { limit: 1 }));
        return;
      } catch {
        // fall back to the list this device kept
      }
    }
    const kept = await keptGames();
    readable = kept?.readable.length ?? 0;
    games = kept ? whichGames(kept) : null;
  }

  $effect(() => {
    void api.changes;
    void api.state;
    void newGames.arrived;
    void checkForGames();
  });

  /** Games that came in from the linked account by themselves, until they have a Review. */
  const fresh = $derived(newGames.now);
  $effect(() => {
    void api.changes;
    if (api.state === 'online' || api.state === 'offline') void newGames.refresh().then(() => newGames.look());
  });

  const news = $derived(fresh.count ? `${fresh.count.toLocaleString()} new ${fresh.count === 1 ? 'game' : 'games'}` : '');

  const offline = $derived(api.state === 'offline');
  // The installed worker controls this page only after caching all the assets in this build.
  const cached = $derived(offline && (Boolean(navigator.serviceWorker?.controller) || keptApp.whole));
  /** Importing needs the desktop: offline, the import links are greyed out instead of leading to a screen where nothing works. */
  const importLink = $derived(
    offline ? { role: 'link', 'aria-disabled': 'true' as const } : { href: '#/games/import' },
  );

  /** The Engine Game this device has in progress, if any. */
  let inProgress = $state<GameInProgress | null>(null);
  $effect(() => {
    void gameInProgress().then((g) => (inProgress = g));
    void currentGame().then((g) => (lastHere = g ?? null));
  });
  /** The last Engine Game on this device; undefined until it has been read. */
  let lastHere = $state.raw<Saved | null>();

  /** A position where the Player went wrong, ready to try again: their own game comes before a Lesson. */
  let found = $state.raw<SecondChance | null>(null);
  /** The first answer about a position is in: until then the card offers nothing, so it never changes under the Player's finger. */
  let looked = $state(false);
  let chances = $state.raw<SecondChances>();
  /** Games have just arrived, and the desktop hasn't said yet what it makes of them. */
  let stale = $state(false);
  /**
   * What the card offers, from when it first offers something: the game the Player has just lost or won, the step of their plan
   * that is next, a position, a game for today, or a Lesson or a game in progress. It stays what it was: what is found later waits in its row. Only a position
   * that is gone makes room.
   */
  let card = $state<'loss' | 'win' | 'plan' | 'position' | 'game' | 'other'>();
  const settled = $derived(card === 'game' || card === 'other');
  $effect(() => {
    void api.changes;
    void api.playerPicture;
    if (api.state === 'online') void api.request('play.looking', {}).catch(() => undefined);
  });
  keptWork.follow();
  const planHeard = keptPlan.follow();
  /** What an evening mostly comes to, and what stood here last: the line under what they work on has their room from the start, or it would move the rows below from under a finger when it comes. */
  const AN_EVENING = 'In 2 of today’s 4 games you lost a piece you left hanging, among them a queen for a pawn. In your 100 games before today, you lost such a piece in 25.';
  const lastEvening = wordsOf('evening');
  $effect(() => {
    if (!keptWork.now) return;
    const { says = '', at, usual = '' } = keptWork.now.day ?? {};
    rememberChoice('evening', [says, at && `${at.text}${at.after}`, usual].filter(Boolean).join(' '));
  });
  /** The step of their plan that is next. */
  const nextStep = $derived.by(() => {
    const next = keptPlan.shown?.next[0];
    // With none left the way to them ends on an empty page.
    return next?.start.kind === 'chances' && looked && !found ? undefined : next;
  });
  /** The same until they have done one today: then the card is what it always was. */
  const step = $derived(keptPlan.shown?.today ? undefined : nextStep);
  /**
   * One game a day comes before the plan. With the plan first, 9 of 10 simulated evenings began with a press past it, for the game
   * just played. With every new game first, whoever loses three a day would never come to the plan.
   */
  const planFirst = $derived(Boolean(step && chances?.today.tried));
  const lost = $derived((!card && !planFirst) || card === 'loss' ? newGames.now.lost : null);
  /** It stays the one shown, also when the desktop finds a costlier mistake or the game gets its Review on another device. */
  let led = $state.raw<NewGames['lost']>(null);
  const loss = $derived(card === 'loss' ? led : lost?.chance || lost?.resigned ? lost : null);
  /** The game they lost is one they resigned and weren't losing: they can play it on. */
  const resigned = $derived(loss?.resigned);
  /** The game they won, until they have opened its Review: whoever has just won wants to see that game, not a mistake first. A loss before it waits. */
  let ledWin = $state.raw<NewGames['won']>();
  const won = $derived(loss ? undefined : card === 'win' ? ledWin : card || planFirst ? undefined : newGames.now.won);
  /** As a line beside another card it was passed over: whoever opens the menu presses the big button. */
  const planned = $derived(!loss && !won && (!card || card === 'plan') ? step
    // Where it would be the next Lesson, which was another one than the plan had in the line below.
    : card === 'other' ? nextStep : undefined);
  const chance = $derived(card === 'other' ? null : found);
  // Neither wait may keep a Player from starting: a slow answer, or games that take long to look through.
  let slow = $state(false);
  let long = $state(false);
  $effect(() => {
    const timers = [setTimeout(() => (slow = true), 1500), setTimeout(() => (long = true), 20_000)];
    return () => timers.forEach(clearTimeout);
  });
  /** Enough second chances for a day without a game: the card offers one before more positions or the next Lesson. */
  const wantsGame = $derived(loss || won || planned ? false : settled ? card === 'game' : Boolean(looked && games && chances && lastHere !== undefined && offersGame(chances, latest, lastHere ?? undefined)));
  /** The position the card may show. */
  const offered = $derived(loss ? loss.chance : won || wantsGame || (planned && planned.start.kind !== 'chances') ? null : chance);
  /** The Engine Game the card offers: one the Player is in the middle of, or an older one when no position is due. */
  const playing = $derived(inProgress && (!inProgress.old || (looked && !newGames.waiting && !planned && !offered && !resigned && !won)) ? inProgress : null);
  /** The site the Player's games come from by themselves. */
  const site = $derived(profile.profile?.ratingSource && (profile.profile.ratingSource.site === 'lichess' ? 'Lichess' : 'chess.com'));
  /** Their first games are on the way: asking them to import some would be asking for the same thing. */
  const coming = $derived(games === 'none' && Boolean(site) && newGames.looking);
  /** Until the first answer about a position is in, and for a Player who has practised today, which games they have. */
  const undecided = $derived(!playing && (newGames.waiting && !coming && !planFirst ? newGames.waiting === 'site' || !lost : !slow && (!looked || (api.state === 'online' && (keptWork.now === undefined || (!card && !planHeard()))) || (games === null && Boolean(chances?.today.tried)))));
  const contentShown = router.loadsLater();
  $effect(() => {
    if (gamesRead && !undecided) contentShown();
  });
  let arrived = newGames.arrived;
  $effect(() => {
    void api.changes;
    void sync.count;
    // The desktop looks through the games that just arrived. What it finds joins the menu as it
    // goes, but never replaces the position the Player is about to tap.
    let keep = newGames.arrived !== arrived;
    if (keep) stale = true;
    arrived = newGames.arrived;
    if (api.state !== 'online' && api.state !== 'offline') return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let left = false;
    const ask = async () => {
      // A game tried or reviewed since the menu was last open is no longer news.
      const [r] = await Promise.all([nextChance({}).catch(() => undefined), untrack(() => newGames.now.count) ? newGames.refresh() : undefined]);
      if (left) return;
      found = (keep ? found : null) ?? r?.chance ?? null;
      looked = true;
      stale = false;
      chances = r ?? chances;
      keep = true;
      if (r?.scan.running && !left) timer = setTimeout(ask, 2000);
    };
    void ask();
    return () => {
      left = true;
      clearTimeout(timer);
    };
  });
  const shownFen = $derived.by(() => {
    if (won) return won.fen;
    const from = resigned ?? offered;
    return from && new Line(from.startFen, from.moves).fen;
  });

  /** The card keeps its place for a position from the Player's games while the first of them come in and are looked through. */
  const searching = $derived.by(() => {
    if (undecided) return false;
    if (newGames.waiting && lost && !playing) return true;
    if (offline || playing || planned || offered || resigned || won || settled || long) return false;
    const scan = chances?.scan;
    return coming || stale || Boolean(scan && scan.done < Math.min(scan.total, 10));
  });
  /** The game the card is about. A resigned one it plays on, which is no way to its Review. */
  const shownGame = $derived(playing || resigned ? undefined : (won ?? loss ?? (searching ? lost : null))?.id ?? offered?.gameId);
  /** The new games below the card, without that one. */
  const others = $derived(fresh.games.filter((g) => g.id !== shownGame));
  const playNext = $derived(wantsGame && !playing && !undecided && !searching);
  // Somebody who comes back from another app has nothing under their finger: the card is chosen anew.
  $effect(() => {
    if (newGames.waiting) card = undefined;
    else if (card === 'loss' || card === 'win' || settled || undecided || searching) return;
    else if (loss) [led, card] = [loss, 'loss'];
    else if (won) [ledWin, card] = [won, 'win'];
    else if (planned && !playing) card = 'plan';
    else if (offered) card = 'position';
    else if (lastHere === undefined) return;
    else if (playNext) card = 'game';
    else if (playing || (nextLesson && games !== null)) card = 'other';
  });
  /** The positions left to try today. */
  const today = $derived(chances?.left ?? 0);
  /** The first few games are still being looked through, so the day's number isn't known yet. */
  const counting = $derived(Boolean(chances?.scan.running && chances.today.tried + today < PER_DAY));
  let known = $state(0);
  $effect(() => {
    if (chances && !counting) known = today;
  });
  /** The number the menu goes by. While new games are looked through it is the last one known, or its line would come and go. */
  const promised = $derived(counting ? known : today);
  let opponent = $state<number>();
  $effect(() => {
    if (playNext) void opponentToOffer().then((o) => (opponent = o));
  });
  const waiting = $derived.by(() => {
    const empty = 'Your mistakes come back here.';
    if (!chances || (!chances.scan.total && !today)) return empty;
    // It names its own end: who sees no end to them feels behind.
    if (promised) return `${offered && !playing ? `This one${promised > 1 ? ` and ${promised - 1} more` : ''}` : `${promised} from your games`}, then done for today.`;
    if (counting) return empty;
    if (offered && !playing) return 'Done for today. This one is extra.';
    if (chances.fresh || chances.due) return playNext ? 'There are more, if you like.' : 'Done for today.';
    return playNext ? 'New ones come from the games you play.' : 'Nothing left for today.';
  });

  let trying = $state(false);
  let sampleError = $state('');

  /** Imports the sample game (once: a second try finds it) and opens its Review. */
  async function trySample(): Promise<void> {
    trying = true;
    sampleError = '';
    try {
      const { game } = await api.request('games.importSample', {});
      router.go(`review/${game.id}?view=score`);
    } catch (err) {
      sampleError = err instanceof ApiError ? err.message : 'The sample game could not be imported.';
    } finally {
      trying = false;
    }
  }

  const progress = lessonProgress();
  const nextLesson = $derived(suggestNext(lessonCatalogue, progress.list, profile.level, { rating: profile.lichessRating, ...progress.known }));
  /**
   * The Coach counts in the Player's own games what they ask or believe about their play. Players found that box only by
   * chance, halfway down the Player Profile. With fewer games there is nothing to count.
   */
  const asks = $derived(api.coachReady && games === 'own' && total >= SETTLED);
  /** Until that is known, as it was last time, so that the row doesn't come in and move those below it from under the finger. */
  const askedLast = choiceOf('menu-ask', ['yes', 'no'], 'no') === 'yes';
  const asksKnown = $derived(offline || (api.state === 'online' && games !== null));
  $effect(() => {
    if (asksKnown && !offline) rememberChoice('menu-ask', asks ? 'yes' : 'no');
  });
  /** Whether a won game of theirs got away, to win after all: the Play screen has it. */
  let gotAway = $state(choiceOf('menu-got-away', ['yes', 'no'], 'no') === 'yes');
  $effect(() => {
    void api.playerPicture;
    if (api.state !== 'online') return;
    void api.request('play.letGo', {}).then((found) => {
      gotAway = found.games.length > 0;
      // The form for a game then has it from its first visit on.
      void store.set('letGo', found);
      rememberChoice('menu-got-away', gotAway ? 'yes' : 'no');
    }, () => undefined);
  });
  /** While they follow a plan, no other Lesson is next: two that differed left them to wonder which. One they are in the middle of still is. */
  const lessonToName = $derived(keptPlan.shown?.next.length && nextLesson?.why !== 'unfinished' ? null : nextLesson);
  /** Everything there is to do, under the names the header uses. Second chances always has its row, which says how many there are and where they end: a row that came and went would move the rest. */
  const choices = $derived(([
    { href: '#/second-chances', title: 'Second chances', role: 'queen', text: waiting, works: Boolean(offline && (chances?.scan.total || today)) },
    { href: '#/profile?ask=1', title: 'Ask about your play', role: 'pawn', text: keptPlan.wanted ? 'Your games can tell. Or get a plan.' : keptWork.shown ? 'An idea about your play? See if it’s true.' : 'What costs you most? Your games can tell.', works: false },
    { href: '#/lessons', title: 'Lessons', role: 'rook', works: cached,
      text: lessonToName && (playing || planned || offered || resigned || won || playNext) ? `Next: ${lessonToName.lesson.name}.` : 'Themes, openings and endgames.' },
    { href: '#/puzzles', title: 'Puzzles', role: 'knight', text: 'Find the move in a real game.', works: cached },
    { href: '#/engine-game', title: 'Play a game', role: 'king', works: cached || engineStatus.ready,
      text: inProgress && !playing && !undecided ? `Your game waits at move ${inProgress.moveNumber}.` : gotAway ? 'Or win one that got away.' : 'At your level, or like somebody you know.' },
    { href: '#/games', title: 'Your games', role: 'bishop', works: false,
      text: games === 'own' ? `${total.toLocaleString()} ${total === 1 ? 'game' : 'games'} so far.` : 'From Lichess, chess.com or a PGN.' },
  ] as const).filter((c) => (c.href !== '#/engine-game' || !playNext) && (c.href !== '#/profile?ask=1' || (asksKnown ? asks : askedLast))));
  let decision = $state.raw<Decision>();

  // Show the actual position they're about to reach, oriented for that part of the Lesson.
  // A late response for an earlier suggestion mustn't replace the current diagram.
  $effect(() => {
    const id = planned?.start.kind === 'lesson' ? planned.start.id : nextLesson?.lesson.id;
    decision = undefined;
    if (!id || inProgress) return;
    const step = progress.list.find(p => p.lessonId === id)?.step ?? 0;
    let stale = false;
    void Promise.all([loadLesson(id), store.get<number>(`lesson:${id}`)]).then(([lesson, local]) => {
      if (stale || !lesson) return;
      const moves = decisions(lesson);
      decision = moves[decisionsMade(Math.max(step, local ?? 0), moves.length)];
    }).catch(() => {
      // Even if the preview didn't load, keep the link and title usable.
    });
    return () => { stale = true; };
  });
</script>

<!-- While the card waits: as tall as its button will be, which takes two lines in large text. -->
{#snippet buttonsRoom()}<span class="button room" aria-hidden="true">Choose your move <Icon name="arrow" /></span>{/snippet}

{#snippet game(g: GameSummary)}
  <a href={`#/review/${g.id}?view=score`}>
    <div>
      <strong>{g.opponent}</strong>
      <span class="muted">{outcome(g)}{g.opening ? ` · ${openingFamily(g.opening)}` : ''}</span>
      <!-- Not how many of its moves are worth another try: beside the day's five, half of the readers couldn't tell whether they were the same. -->
    </div>
    {g.hasReview ? 'Open Review' : 'Review'} <Icon name="arrow" />
  </a>
{/snippet}

<section class="screen menu">
  {#if offline}
    <p class="status" role="note">Your desktop can’t be reached.
      {#if cached}The board, Engine, Lessons and Puzzles are saved on this device.
      {:else}Only what’s already loaded works here. Reconnect to load more and keep this tab open.{/if}
    </p>
  {/if}
  <nav aria-label="Main menu">
    {#if undecided}
      <div class="next hold" aria-hidden="true">
        <h2 style:color="transparent">Second chance</h2><span class="measure">&nbsp;</span>
        <div class="art"><Diagram fen={undefined} side="white" /></div>
        <p class="name"></p>
        {@render buttonsRoom()}
      </div>
    {:else if searching}
      <section class="next hold" aria-labelledby="continue-heading">
        <h2 id="continue-heading">Second chance</h2>
        <span class="measure">{lost ? 'Looking through the game' : chances?.scan.total ? `${chances.scan.done} of ${chances.scan.total} games` : coming ? `From ${site}` : ''}</span>
        <div class="art" aria-hidden="true"><Diagram fen={undefined} side="white" /></div>
        <p class="name">{lost ? `You lost to ${lost.opponent}` : coming ? 'Bringing in your games' : 'Looking through your games'}</p>
        {@render buttonsRoom()}
      </section>
    {:else if planned && !playing}
      {@const { start, name } = planned}
      {@const { past, next } = keptPlan.shown!}
      {@const position = start.kind === 'chances' ? offered : undefined}
      {@const part = start.kind === 'lesson' ? decision : undefined}
      {@const begun = start.kind === 'lesson' && progress.list.some((p) => p.lessonId === start.id && !p.completed && p.step > 0) ? lessonCatalogue.find((l) => l.id === start.id) : undefined}
      <section class="next" aria-labelledby="continue-heading">
        <h2 id="continue-heading">Your plan</h2>
        <a class="measure" href="#/profile">Step {past.length + 1} of {past.length + next.length}{#if begun}<span class="far">{` · ${lessonStatus(progress.list, begun.id, begun.decisions)}`}</span>{/if}</a>
        <div class="art"><Diagram fen={(position && shownFen) ?? (part?.node.fen ?? INITIAL_FEN)} side={position?.playerSide ?? part?.part.side ?? 'white'} /></div>
        <p class="name">{name}</p>
        <a class="button" href={position ? chanceLink(position.position) : startLink(start).href}>{position ? 'Choose your move' : begun ? 'Continue the Lesson' : 'Begin'} <Icon name="arrow" /></a>
      </section>
    {:else if playing || resigned || won || offered || playNext || nextLesson}
      {@const resume = nextLesson?.why === 'unfinished'}
      {@const side = playing?.playerSide ?? resigned?.playerSide ?? won?.playerSide ?? offered?.playerSide ?? (playNext ? 'white' : (decision?.part.side ?? nextLesson!.lesson.side))}
      {@const lesson = nextLesson?.lesson}
      <section class="next" aria-labelledby="continue-heading">
        <h2 id="continue-heading">{playing || (resume && !resigned && !won && !offered && !playNext) ? 'Continue' : won ? 'Your newest game' : resigned ? { winning: 'You were winning', better: 'You stood better', level: 'It was level' }[resigned.stood] : offered ? 'Second chance' : playNext ? 'Your next game' : 'Your next Lesson'}</h2>
        {#if !playing && offered}
          <span class="measure">{SIDE_NAMES[side]} to play{loss ? ` · move ${Math.ceil(offered.ply / 2)}` : ''}</span>
        {:else if playNext}
          <span class="measure">{opponent ? opponentName(opponent, profile.scale)?.replace(/^[au]/, (first) => first.toUpperCase()) : ''}</span>
        {:else if !playing && !resigned && !won && lesson}
          <span class="measure">{SIDE_NAMES[side]} <span>to play</span> · {nextLesson?.why === 'yours' ? 'from your games' : `${lesson.decisions} ${lesson.decisions === 1 ? 'decision' : 'decisions'}`}</span>
        {/if}
        <div class="art">
          <Diagram fen={playing?.fen ?? shownFen ?? (playNext ? INITIAL_FEN : decision?.node.fen)} {side} />
        </div>
        {#if playing}
          <p class="name game">Your Engine Game: move {playing.moveNumber}, you play {SIDE_NAMES[playing.playerSide]}.</p>
          <a class="button" href="#/engine-game">Continue your game <Icon name="arrow" /></a>
        {:else if resigned}
          <p class="name" class:long={loss!.opponent.length > 12}>You resigned against {loss!.opponent}</p>
          <a class="button" href={playOnLink(resigned, resigned.playerSide, 'resigned')}>Play on from there <Icon name="arrow" /></a>
        {:else if won}
          <p class="name" class:long={won.opponent.length > 12}>You beat {won.opponent}</p>
          <a class="button" href={gameAt({ gameId: won.id, ply: 0 })}>See how you won <Icon name="arrow" /></a>
        {:else if offered}
          <p class="name" class:long={offered.opponent.length > 12 || !!offered.standsFor}>{offered.lesson ? 'Missed in a Lesson' : offered.standsFor ? 'From somebody else’s game' : `${loss ? 'You lost to' : 'Your game against'} ${offered.opponent}`}</p>
          <!-- Where the row below promises more after this one, the way on leads to them, and otherwise to the game's story. -->
          <a class="button" href={chanceLink(offered.position, loss && promised <= 1 ? offered.gameId : undefined)}>Choose your move <Icon name="arrow" /></a>
        {:else if playNext}
          <p class="name">Done for today</p>
          <a class="button" href="#/engine-game">Play a game <Icon name="arrow" /></a>
        {:else if lesson}
          <p class="name">{lesson.name}</p>
          <a class="button" href={`#/lesson/${lesson.id}`}>{resume ? 'Continue the Lesson' : 'Start the Lesson'} <Icon name="arrow" /></a>
        {/if}
      </section>
    {/if}
    <div class="activities">
      <h1>Main menu</h1>
      {#if keptPlan.shown && (!planned || playing)}
        {@const { past, next: [step, ...later] } = keptPlan.shown}
        <!-- The card has something that comes first. -->
        <div class="agreed">
          {#if step}
            <a class="does" href={startLink(step.start).href}>
              <span><strong>{step.name}</strong> <span class="muted">Next in your plan: step {past.length + 1} of {past.length + 1 + later.length}</span></span>
              <Icon name="right" size={19} />
            </a>
            <a class="more" href="#/profile">All steps</a>
          {:else}
            <a class="does" href={api.coachReady ? MAKE_PLAN : '#/profile'}>
              <span><strong>Your plan is done</strong> {#if api.coachReady}<span class="muted">Have the Coach make the next one.</span>{/if}</span>
              <Icon name="right" size={19} />
            </a>
          {/if}
        </div>
      {/if}
      {#if keptWork.shown}
        {@const { topic, day, bullet, changed = '' } = keptWork.shown}
        {@const practise = PRACTISE[topic] && startLink(PRACTISE[topic])}
        <!-- Whoever presses what they work on expects to practise it. What only can be kept in mind leads to how it goes. -->
        <div class="agreed">
          <a class="does" href={practise?.href ?? '#/profile'} aria-label="You are working on: {WORK[topic]} {changed} {practise?.text ?? ''}">
            <span><strong>{WORK[topic]}</strong> {#if changed}<span class="muted">{changed}</span>{/if}</span>
            <Icon name="right" size={19} />
          </a>
          {#if practise}<a class="more" href="#/profile" aria-label="Progress: How you play">Progress</a>{/if}
          {#if topic === 'taken'}
            <p class="muted" data-room={AN_EVENING} data-last={lastEvening}><span>
              {#if keptWork.now && !offline}
                {#if day}{day.says} {#if day.at}<a href={gameAt(day.at)}>{day.at.text}</a>{day.at.after}{/if} {day.usual ?? ''}
                {:else}You are working on this. After your next {bullet ? 'non-bullet ' : ''}games against other people it says here how it went.{/if}
              {/if}
            </span></p>
          {/if}
        </div>
      {/if}
      <ul>
        {#each choices as c (c.href)}
          <li>
            <!-- The row counts the position on the card, so it begins with it. -->
            <a class="main" href={c.href === '#/second-chances' && offered && !playing ? chanceLink(offered.position) : c.href}>
              <span class="piece"><Piece role={c.role} /></span>
              <div>
                <h2>{c.title}</h2>
                {#if !offline || (c.works && c.href === '#/second-chances')}
                  <span class="muted" class:one-line={c.text.startsWith('Next: ')}>{c.text}</span>
                {:else if c.href === '#/games' && readable}
                  <span class="muted works">{readable} {readable === 1 ? 'Review' : 'Reviews'} available offline</span>
                {:else}
                  <span class="muted" class:works={c.works}>{c.works ? 'Works without your desktop' : c.href === '#/games' || c.href === '#/second-chances' ? 'Needs your desktop' : 'May need your desktop to load'}</span>
                {/if}
              </div>
              <Icon name="right" size={19} />
            </a>
            {#if c.href === '#/games' && games === 'own' && !site}
              <a class="more" {...importLink}>Import games</a>
            {/if}
          </li>
        {/each}
      </ul>

      {#if coming}
        {#if !searching}
          <section class="latest" aria-labelledby="coming-heading">
            <h2 id="coming-heading">New games</h2>
            <p class="muted">Bringing them in from {site}…</p>
          </section>
        {/if}
      {:else if games === 'none' || games === 'sample'}
        <section class="import" aria-labelledby="import-heading">
          <h2 id="import-heading">Import your games</h2>
          <p class="muted">{site ? `Nothing new from ${site} yet. Bring in your older games, or paste a PGN.` : 'Bring in a game from Lichess or chess.com, or paste its PGN.'}</p>
          {#if offline}<p>Needs your desktop</p>{/if}
          <div class="buttons">
            <a class="button secondary" {...importLink}>Import your games</a>
            <button type="button" class="secondary" onclick={trySample} disabled={offline || trying}>{trying ? 'Opening the sample…' : 'Try a sample Review'}</button>
          </div>
        </section>
      {:else if fresh.count}
        {#if others.length}
          <section class="latest" aria-labelledby="new-games">
            <h2 id="new-games">{others.length < fresh.games.length ? 'Also new' : fresh.count > fresh.games.length ? 'New games' : news}</h2>
            {#each others as g (g.id)}{@render game(g)}{/each}
            {#if fresh.count > fresh.games.length}<a class="all" href="#/games">All your games</a>{/if}
          </section>
        {/if}
      {:else if games === 'own' && latest}
        <section class="latest">
          <h2>Latest game</h2>
          <!-- Whoever has just played one took the one from two days ago for it. -->
          {#if newGames.waiting === 'site' && site}<p class="muted">Asking {site} for new ones…</p>{:else}{@render game(latest)}{/if}
        </section>
      {/if}
      <!-- Always here, as the line below it, so a screen reader hears the games arrive or that one may be missing. -->
      <p class="muted late" role="status">
        {#if newGames.late && !offline}chess.com can take half an hour to show a game you just finished. You can <a href="#/games/paste">paste it</a> meanwhile.{/if}
      </p>
      <p class="visually-hidden" role="status">{news}</p>
      {#if sampleError}<p class="error" role="alert">{sampleError}</p>{/if}
      <LossNotice />
      <PlayOnPhone />
      <NewerVersion />
      <ShareUsage />
    </div>
  </nav>
</section>

<style>
  .menu { --gutter: clamp(18px, 4vw, 58px); padding: clamp(18px, 4dvh, 44px) 20px; max-width: 1140px; }
  .status { padding-bottom: 1rem; }
  nav { display: grid; grid-template-columns: minmax(0, clamp(380px, 100dvh - 264px, 548px)) minmax(330px, 1fr); gap: var(--gutter); }
  .activities:only-child { grid-column: 1 / -1; width: min(100%, 600px); margin: auto; }
  h1, h2, p, ul { margin: 0; }
  h1, h2 { font-size: var(--type-23); letter-spacing: var(--space-tighter); font-weight: var(--weight-heavy); }
  a:where(:not(.button)) { text-decoration: none; color: var(--text); }
  a:not(.button):hover { color: var(--accent); }
  .next { position: relative; align-self: start; display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: center; }
  .next h2, h1 { display: flex; align-items: center; border-bottom: 2px solid var(--text); min-height: 46px; font-size: var(--type-20); }
  .next h2 { grid-area: 1 / 1 / 2 / -1; }
  .measure { grid-area: 1 / 2; justify-self: end; color: var(--muted); text-transform: uppercase; font: 500 var(--type-11) var(--mono); letter-spacing: var(--space-wide); }
  /* Above the button, which covers the whole card: under it a press on “Step 2 of 6” began the step. */
  a.measure { position: relative; z-index: 1; text-decoration: underline; text-underline-offset: 3px; }
  a.measure::after { content: ''; position: absolute; inset: -14px -10px; }
  .art { grid-area: 2 / 1 / 3 / -1; margin: 16px 0 14px; }
  .name { overflow-wrap: anywhere; font-size: var(--type-title); font-weight: var(--weight-heavy); line-height: 1.08; padding-right: 10px; letter-spacing: var(--space-tighter); text-wrap: balance; }
  .name.game { font-size: var(--type-20); line-height: 1.2; }
  .button, button { display: flex; align-items: center; justify-content: center; text-align: center; gap: 9px; min-height: 44px; padding: 6px 14px; font-weight: var(--weight-bold); line-height: 1.15; }
  .next .button::before { content: ''; position: absolute; inset: 0; }
  .button.room { visibility: hidden; }
  .button:hover { opacity: .87; }
  .secondary:hover { border-color: var(--text); }
  [aria-disabled=true] { opacity: .55; pointer-events: none; }
  ul { list-style: none; padding: 0; }
  li { display: flex; border-bottom: 1px solid var(--line); align-items: center; }
  .main, .latest a { display: flex; flex: 1; gap: 14px; align-items: center; min-height: 88px; padding: 12px 0; }
  .agreed { display: flex; flex-wrap: wrap; align-items: center; border-bottom: 1px solid var(--line); }
  .does { display: flex; flex: 1; min-width: 0; align-items: center; gap: 12px; min-height: var(--tap); padding: 9px 0; font-size: var(--type-15); line-height: 1.3; }
  .does > span { flex: 1; }
  .agreed p { flex-basis: 100%; display: grid; margin: 0 0 7px; font-size: var(--type-14); line-height: 1.35; }
  .agreed p > *, .agreed p::before, .agreed p::after { grid-area: 1 / 1; }
  .agreed p::before { content: attr(data-room); visibility: hidden; }
  .agreed p::after { content: attr(data-last); visibility: hidden; }
  .agreed p > * { z-index: 1; }
  .agreed p a { padding: 6px 0; color: var(--accent); text-underline-offset: .15em; }
  .does > span > * { display: block; text-wrap: balance; }
  .piece { width: 45px; height: 45px; flex: none; }
  .main div, .latest div { display: flex; flex-direction: column; gap: 4px; flex: 1; }
  .main .muted, .import p, .latest .muted { font-size: var(--type-16); line-height: 1.3; font-weight: var(--weight-text); letter-spacing: var(--space-text); }
  .main .one-line { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .main, .main div { min-width: 0; }
  .main .works { color: var(--text); }
  .more { min-height: 44px; padding-left: 12px; margin-left: 12px; border-left: 1px solid var(--line); color: var(--accent); font-weight: var(--weight-strong); font-size: var(--type-14); display: flex; align-items: center; }
  .more:hover, .latest a:hover { text-decoration: underline; }
  .import, .latest { display: grid; gap: 8px; padding: 20px 0; margin-top: 40px; border-top: 2px solid var(--text); }
  .latest a { min-height: 64px; gap: 6px; padding-top: 6px; font-weight: var(--weight-strong); }
  .latest div { overflow-wrap: anywhere; }
  .latest { grid-template-columns: minmax(0, 1fr); }
  .latest div { min-width: 0; }
  .latest .muted { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .latest a + a { border-top: 1px solid var(--line); }
  .late { font-size: var(--type-15); line-height: 1.4; }
  .late a { color: var(--accent); font-weight: var(--weight-strong); }
  .latest a.all { min-height: var(--tap); padding: 0; color: var(--accent); }
  .buttons { display: flex; gap: 8px; padding-top: 6px; }
  .buttons > * { flex: 1; padding-inline: 4px; }

  @media (max-width: 760px) {
    .menu { margin: 0 auto; padding: 0 4.1vw; max-width: 600px; }
    .status { padding-top: 12px; }
    nav { display: block; }
    .next { padding-block: 19px; border-bottom: 2px solid var(--text); grid-template-columns: 43% 1fr; grid-template-rows: auto auto 1fr auto; column-gap: clamp(12px,4.8vw,22px); }
    .art { grid-area: 1 / 1 / 5 / 2; margin: 0; }
    .next h2 { grid-area: 1 / 2; font: 500 var(--type-12) var(--mono); text-transform: uppercase; letter-spacing: var(--space-wide); min-height: 0; color: var(--muted); border: 0; }
    .name { grid-area: 2 / 2; padding: 0; font-weight: var(--weight-heavy); line-height: 1.03; margin-top: 7px; }
    .name.game { grid-row: 2 / 4; font-size: var(--type-18); }
    /* A username has no place to break: smaller, it mostly fits on its line. */
    .name.long { font-size: var(--type-18); }
    .measure { grid-area: 3 / 2; align-self: start; justify-self: start; text-transform: none; font: 500 var(--type-14) Inter, sans-serif; letter-spacing: var(--space-text); margin-top: 6px; }
    .measure span { display: none; }
    .measure .far { display: inline; }
    .next .button { grid-area: 4 / 2; padding: 5px 6px; margin-top: 14px; font-size: var(--type-15); }
    /* Always tall enough for a name over three lines, and while it waits for the button: the rows below stay where they are. */
    .next::before { content: ''; grid-area: 2 / 2 / 4 / 3; width: 0; height: calc(3.09 * var(--type-title) + 7px + 6px + 1.22 * var(--type-14)); }
    h1 { position: absolute; width: 1px; height: 1px; min-height: 0; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
    h2 { font-size: var(--type-20); }
    .main { min-height: 76px; gap: 12px; }
    li:has(.more) .main { gap: 9px; }
    .more { margin-left: 5px; padding-left: 9px; }
    .piece { width: 38px; height: 38px; }
    .main .muted { font-size: var(--type-14); }
    .import p, .latest .muted { font-size: var(--type-15); }
    .import, .latest { margin: 0; border: 0; }
    .buttons > * { font-size: var(--type-15); }
  }
  /* “Continue the Lesson” in one line on an iPhone SE. */
  @media (max-width: 389px) { .next .button { padding-inline: 4px; } .next .button :global(svg) { display: none; } }
  @media (max-width: 355px) {
    .does { padding: 4px 0; font-size: var(--type-14); line-height: 1.25; }
    .agreed .more { width: auto; }
    .agreed p { font-size: var(--type-13); }
    .agreed:has(p) .does { padding-block: 0; }
    .name, .name.game { font-size: var(--type-18); }
    .name.long { font-size: var(--type-16); }
    .measure { font-size: var(--type-12); }
    .next .button, .buttons > * { font-size: var(--type-14); }
    .next .button :global(svg) { display: none; }
    .more { margin-left: 4px; padding-left: 8px; font-size: var(--type-13); width: 64px; }
  }
  @media (max-width: 760px) and (max-height: 670px) {
    .next, .import { padding-block: 12px; }
    /* All five in sight, also below what the Player works on. */
    .main { min-height: 54px; padding-block: 3px; }
    .agreed p { margin-bottom: 3px; }
    .agreed:has(p) + ul .main { min-height: 45px; padding-block: 0; }
    .agreed:has(p) + ul .main div { gap: 0; }
  }
</style>
