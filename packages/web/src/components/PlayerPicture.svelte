<script lang="ts" module>
  import type { PlayerPicture } from '@chess-coach/shared/player-picture';
  import { CoachThread, type Entry } from '../lib/coach.svelte.ts';

  /** Kept while the app is open: back from a game that an answer names, the answer is still there. */
  const coach = new CoachThread();
  /** What stood here last. Somebody who came back to “Counting…” took it that nothing was ready yet, and left. */
  const before: { picture: PlayerPicture | null } = { picture: null };
</script>

<script lang="ts">
  // Who the Player is as a chess player, from their own games: the one thing to work on, the box for questions, and what
  // stands out. What is like other players or not settled only the Coach is told: strangers stopped at a list of it. The desktop
  // counts it afresh on every visit; nothing here is kept.
  import { tick, untrack } from 'svelte';
  import { LAST_ONES, LOOKED_GAMES, TRAITS } from '@chess-coach/shared/traits';
  import { oneEach, repeatSays, SETTLED, standsOut, workOn, type RepeatState, type Seen, type Trait } from '@chess-coach/shared/player-picture';
  import { ANOTHER, type Start } from '@chess-coach/shared/coach/types';
  import { ALONE } from '@chess-coach/shared/content/idea-puzzles';
  import { INITIAL_FEN } from '@chess-coach/shared/chess';
  import { HOW, PRACTISE } from '@chess-coach/shared/work';
  import { api, isOffline } from '../lib/api.svelte.ts';
  import { gameAt } from '../lib/game-words.ts';
  import { router } from '../lib/router.svelte.ts';
  import { landIfLost } from '../lib/screen-focus.ts';
  import { toBoard as pictureToBoard } from '../lib/picture/brought.ts';
  import { chanceLink, startLink } from '../lib/starts.ts';
  import { talkBoard, type PutBoard } from '../lib/talk-board.svelte.ts';
  import { keptPlan } from '../lib/plan.svelte.ts';
  import { keptWork } from '../lib/work.svelte.ts';
  import CoachPanel from './CoachPanel.svelte';
  import CoachRemembers from './CoachRemembers.svelte';
  import KeepWork from './KeepWork.svelte';
  import KeepPlan from './KeepPlan.svelte';
  import LostPieces from './LostPieces.svelte';
  import TalkBoard from './TalkBoard.svelte';

  /** Whether the board has a column of its own beside this one, and otherwise stands above the conversation. */
  let { boardBeside = false }: { boardBeside?: boolean } = $props();

  let picture = $state.raw(before.picture);
  let failed = $state(false);
  let section: HTMLElement | undefined = $state();
  let remembers = $state<CoachRemembers>();

  $effect(() => {
    void api.playerPicture;
    if (api.state !== 'online') return;
    void api.request('play.picture', {}).then((p) => { before.picture = picture = p; failed = false; }, (err) => { failed = !isOffline(err); });
  });

  $effect(() => {
    if (picture) void toBox();
  });

  /** The main menu leads to the box for questions, which stands below what to work on. Only once, and not on the way back. */
  let toAsk = router.route.query.ask === '1' && !router.returned;
  async function toBox(): Promise<void> {
    if (!toAsk) return;
    toAsk = false;
    await tick();
    section?.querySelector('.ideas')?.scrollIntoView({ block: 'start' });
    // On a phone the keyboard would cover what the box is for.
    if (!matchMedia('(pointer: coarse)').matches) section?.querySelector<HTMLInputElement>('.coach input')?.focus({ preventScroll: true });
  }

  /** Asked for with one press on a button elsewhere. Only once: the address loses it, so that a reload doesn't ask again. */
  $effect(() => {
    if (router.route.query.ask !== 'plan' || !picture || !canAsk()) return;
    const { returned } = router;
    router.replace('profile');
    if (!returned) void untrack(() => ask('Make me a plan for the next days.'));
  });

  keptWork.follow();
  const agreed = $derived(keptWork.now);

  // Back from one of the games leads to the place it was opened from.
  const contentShown = router.loadsLater();
  $effect(() => {
    if (picture || failed || api.state === 'offline') contentShown();
  });

  /** The Coach's last answer asks them to work on something. After any other answer the question above is the only one. */
  const askedBelow = $derived(Boolean(coach.entries.findLast((e) => e.from === 'coach' && !e.streaming)?.work));

  // What to work on, or the question whether they want to, may come in above the box while the Player types in it, reads
  // an answer or has scrolled past it. Safari before 27 doesn't hold the place then, so the page moves along with it.
  $effect.pre(() => {
    void [picture, agreed, askedBelow];
    // A board in its own column stays where it is by itself: moved along, it went from under a piece being played.
    if (boardBeside && untrack(() => talkBoard.shown)) return;
    const box = section?.querySelector('.coach');
    if (!box) return;
    const { top } = box.getBoundingClientRect();
    const scrolledTo = scrollY > 0 && top < innerHeight / 2;
    if (!scrolledTo && !box.contains(document.activeElement) && !untrack(() => coach.entries.length)) return;
    void tick().then(() => {
      if (!box.isConnected) return;
      const to = scrollY + box.getBoundingClientRect().top - top;
      // A short page can't scroll that far before it is made longer.
      const page = box.closest<HTMLElement>('.page');
      if (page && document.documentElement.scrollHeight < to + innerHeight) page.style.minHeight = `${to + innerHeight - scrollY - page.getBoundingClientRect().top}px`;
      scrollTo(0, to);
    });
  });

  /** More positions than this make a list nobody reads. */
  const SHOWN = 3;
  const SIDES: { title: string; verdict: Trait['verdict']; state: RepeatState }[] = [
    { title: 'What goes wrong', verdict: 'more', state: 'again' },
    { title: 'What goes well', verdict: 'less', state: 'over' },
  ];
  const work = $derived(picture ? workOn({ ...picture, agreed: agreed?.topic ?? null }) : null);
  const lostLately = $derived(work?.trait.topic === 'taken' ? picture?.lost : null);
  /** Until it is settled what to work on, not their pieces either: a test player read that they keep them well, and minutes later that this was what to work on. */
  const rest = $derived(picture?.traits.filter((t) => (work ? t !== work.trait : t.topic !== 'taken')) ?? []);
  const repeats = $derived(oneEach(picture?.repeats ?? []));
  const sides = $derived(SIDES.map(({ title, verdict, state }) => ({
    title,
    verdict,
    traits: rest.filter((t) => standsOut(t) === verdict).sort((a, b) => Number(!a.change) - Number(!b.change)),
    forks: picture?.forks?.verdict === verdict ? picture.forks : null,
    repeats: repeats.filter((r) => r.state === state).slice(0, SHOWN),
  })).filter((s) => s.traits.length + s.repeats.length || s.forks));
  const day = (at: string) => new Date(at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
  const versus = ({ better }: { better: boolean }) => `${better ? 'better' : 'worse'} than before`;
  const list = new Intl.ListFormat('en-GB');
  /** What goes well needs no numbers and nothing to practise: a paragraph of counts for each was the part of the page that players would have cut. */
  const wellSays = (traits: readonly Trait[]): string[] => [
    ['Better than most players of your strength', traits.filter((t) => !t.change?.better)] as const,
    ['Better than you were', traits.filter((t) => t.change?.better)] as const,
  ].flatMap(([how, of]) => (of.length ? [`${how}: ${list.format(of.map((t) => TRAITS[t.topic].replace(/^./, (c) => c.toLowerCase())))}.`] : []));

  /**
   * Also what an empty box asks. Above it stands what to work on, where there is something. Where nothing has changed the app
   * proposes no smaller job itself: 14 of 20 players had none that was the same in both halves of their games (docs/research/play-questions.md).
   */
  const suggested = $derived(agreed?.stuck ? 'What else could I work on?' : work ? HOW[work.trait.topic] : 'What should I work on?');
  const toBoard = async () => {
    await tick();
    document.querySelector('.talk-board')?.scrollIntoView({ block: boardBeside ? 'nearest' : 'start' });
  };
  /** The button goes once it is pressed. */
  const showAgain = async ({ position, arrows }: NonNullable<Entry['board']>) => { talkBoard.put(position, arrows); await toBoard(); await landIfLost(); };
  export async function closeBoard(): Promise<void> {
    talkBoard.close();
    await tick();
    section?.querySelector('h2')?.focus({ preventScroll: true });
  }
  /** The next move to find, on the same topic. The button goes once it is pressed. */
  export const another = async () => { await ask(ANOTHER, true); await landIfLost(); };
  export const canAsk = () => api.coachReady && !coach.busy;
  export const asking = () => coach.busy;
  /** Asked from the board (`onBoard`), the page stays there: the next position comes in its place. */
  const ask = async (typed: string, onBoard = false) => {
    const question = typed || suggested;
    const { onScreen } = talkBoard;
    const { fen } = talkBoard.line;
    let early: PutBoard | undefined;
    const answered = coach.ask({ job: 'about-player', fen: INITIAL_FEN, recentMoves: [], question, ...(onScreen ? { board: onScreen } : {}) }, question, (board) => { early = talkBoard.put(board); void toBoard(); });
    // The answer comes in below: two of three test players lost sight of it.
    const toAnswer = async () => {
      await tick();
      [...section?.querySelectorAll('.from-player') ?? []].at(-1)?.scrollIntoView({ block: 'start' });
    };
    if (!onBoard) await toAnswer();
    const reply = await answered;
    if (reply?.board) {
      if (talkBoard.complete(reply.board, reply.arrows, early)) await toBoard();
      return;
    }
    if (reply) talkBoard.draw(reply.arrows, fen);
    if (onBoard) await toAnswer();
  };
</script>

{#snippet lines(t: Trait)}
  {#if t.change}<p class="muted">{t.change.says}</p>{/if}
  <!-- Of what they work on, their own pieces say why, not numbers: 24 of 24 readers had to read "49% of all that your mistakes cost you" twice, and beside what players 200 points higher do most asked why to work on it, then. The Coach has them all. -->
  {#if lostLately && t === work?.trait}<p class="muted"><LostPieces lost={lostLately} /></p>
  {:else}{#each t === work?.trait && t.costs ? [t.costs] : t.because as line (line)}<p class="muted">{line}</p>{/each}{/if}
{/snippet}

<!-- The same words and place as the button under the Coach's answer. -->
{#snippet opens(start: Start)}
  {@const { text, href } = startLink(start)}
  <a {href}>{text}</a>
{/snippet}

{#snippet ways(t: Trait)}
  {#if !(lostLately && t === work?.trait)}{@render lastOnes(LAST_ONES[t.topic] ?? 'The last times', t.last)}{/if}
  {#if t.again}<a href={chanceLink(t.again)}>Try one like these again</a>{/if}
  {@const practise = PRACTISE[t.topic]}
  {#if practise}{@render opens(practise)}{/if}
{/snippet}

{#snippet lastOnes(label: string, last: Seen[])}
  {#if last.length}
    <p class="last"><span class="muted">{label}:</span>{#each last as g (g.gameId)}<a href={gameAt(g)}>{day(g.playedAt)}, {g.move}</a>{/each}</p>
  {/if}
{/snippet}

{#snippet trait(t: Trait)}
  <li>
    <h4>{TRAITS[t.topic]} {#if t.change}<span class="muted">{versus(t.change)}</span>{/if}</h4>
    {@render lines(t)}
    {@render ways(t)}
  </li>
{/snippet}

<section aria-label="How you play" bind:this={section}>
  <h2 tabindex="-1">How you play</h2>
  {#if !picture}
    <p class="muted">{failed ? 'Your desktop couldn’t work this out. Open the Player Profile again to retry.' : api.state === 'offline' ? 'This needs your desktop.' : 'Counting…'}</p>
  {:else}
    <!-- Not how many games it comes from, once there is something to work on: beside "your newest 20 games", eight of eight readers asked what the other 280 had shown. -->
    {#if picture.looking && picture.looking.done < picture.looking.total}
      <p class="muted" role="status">Your desktop has looked through {picture.looking.done} of your newest {picture.looking.total} games. This follows along{picture.looking.done < SETTLED && picture.looking.total > SETTLED ? `, and what to work on stands here after ${SETTLED}` : ''}.</p>
    {:else if !work}
      <p class="muted">{picture.games ? `From your last ${picture.games === 1 ? 'game' : `${picture.games} games`}. What to work on stands here after ${LOOKED_GAMES} games slower than bullet.` : 'This fills in from games you play against other people.'}</p>
    {/if}
    {#if work}
      <div class="work">
        <h3>{agreed ? 'You are working on' : 'What to work on'}</h3>
        <p class="says">{work.says}</p>
        {#if agreed}<p class="muted">{agreed.since}</p>{/if}
        {@render lines(work.trait)}
        <!-- Before the games: under them nobody saw it. -->
        {#if agreed || !askedBelow}<KeepWork topic={work.trait.topic} quiet />{/if}
        {@render ways(work.trait)}
      </div>
    {/if}
    <!-- Not while an answer below shows one. -->
    {#if keptPlan.shown && !coach.entries.some((e) => e.plan)}
      <h3>Your plan</h3>
      <KeepPlan />
    {/if}
    {#if picture.games && api.coach.provider !== 'off'}
      {#if !coach.entries.length}<p class="muted ideas">What do you think costs you most games? Say it, and see if it’s true. Or ask what kind of player you are, or to practise something on your own games.</p>{/if}
      {#if talkBoard.shown && !boardBeside}<TalkBoard board={talkBoard} onclose={closeBoard} onanother={canAsk() ? another : undefined} fetching={coach.busy} />{/if}
      <CoachPanel thread={coach} onwhy={ask} onboard={showAgain} onBoard={talkBoard.shown} placeholder={suggested} aboutPlayer standalone onpicture={pictureToBoard} onremembered={() => remembers?.show()} />
    {/if}
    {#if picture.best.length}
      <h3>Your best moves</h3>
      {@render lastOnes('Each was clearly the best move, and few players at your level find it', picture.best)}
    {/if}
    {#each sides as { title, verdict, traits, forks, repeats } (title)}
      <h3>{title}</h3>
      {#if verdict === 'less'}{#each wellSays(traits) as says (says)}<p class="well">{says}</p>{/each}{/if}
      <ul>
        {#if verdict === 'more'}{#each traits as t (t.topic)}{@render trait(t)}{/each}{/if}
        {#if forks}
          <li>
            <h4>Knight forks {#if forks.change}<span class="muted">{versus(forks.change)}</span>{/if}</h4>
            <p class="muted">{forks.says}</p>
            {#if forks.verdict === 'more'}{@render lastOnes('Last missed', forks.last)}{/if}
            {#if forks.verdict === 'more' && forks.again}<a href={chanceLink(forks.again)}>Play one you missed</a>{/if}
            {#if forks.verdict === 'more'}{@render opens({ kind: 'puzzles', ...ALONE['knight-fork'] })}{/if}
          </li>
        {/if}
        {#each repeats as r (r.positions[0])}
          <li>
            <h4>{r.opening}</h4>
            <p class="muted">{repeatSays(r)}</p>
            {#if r.state === 'again'}{#if r.tryIt}<a href={chanceLink(r.tryIt)}>Find the better move</a>{:else}{@render lastOnes('Last wrong', r.last)}{/if}{/if}
          </li>
        {/each}
      </ul>
    {/each}
  {/if}
</section>

<CoachRemembers bind:this={remembers} thread={coach} />

<style>
  section > :global(.coach) { margin-top: 10px; padding: 0 0 10px; border-top: 0; border-bottom: 1px solid var(--line); }
  /* The page scrolls here, not the conversation. */
  section > :global(.coach :is(.log-wrap, .log)) { flex: none; max-height: none; min-height: auto; }
  /* The row with Cancel stands above it, and goes with the answer. */
  .ideas { scroll-margin-top: 8px; }
  section :global(.from-player) { scroll-margin-top: calc(var(--tap) + 18px); }
  section > :global(.talk-board) { margin-top: 10px; }
  h3 { margin: 18px 0 0; font: 500 var(--type-12) var(--mono); color: var(--muted); letter-spacing: var(--space-wide); text-transform: uppercase; }
  h4 { margin: 0; font-size: var(--type-16); letter-spacing: var(--space-text); }
  h4 span { margin-left: 4px; font-weight: var(--weight-text); }
  .says { margin-top: 8px; font-size: var(--type-18); font-weight: var(--weight-strong); line-height: 1.3; letter-spacing: var(--space-text); text-wrap: balance; }
  ul { margin: 0; padding: 0; list-style: none; }
  li { padding: 10px 0; border-bottom: 1px solid var(--line); }
  p { margin: 4px 0 0; }
  h2 + p, .ideas { margin-top: 10px; }
  .well { margin-top: 8px; line-height: 1.4; }
  .muted { font-size: var(--type-14); line-height: 1.4; }
  :is(li, .work) > a { margin-right: 14px; }
  a { display: inline-flex; align-items: center; min-height: var(--tap); margin-bottom: -10px; font-size: var(--type-14); font-weight: var(--weight-strong); color: var(--accent); text-decoration: none; }
  .last { display: flex; flex-wrap: wrap; align-items: center; column-gap: 14px; margin: -6px 0 -10px; }
  h3 + .last { margin-top: 4px; }
  .last a { margin-bottom: 0; }
  a:hover { text-decoration: underline; }
</style>
