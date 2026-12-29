<script lang="ts" module>
  import { CoachThread, type Entry } from '../lib/coach.svelte.ts';

  /** Kept while the app is open: back from a game that an answer names, the answer is still there. */
  const coach = new CoachThread();
</script>

<script lang="ts">
  // Who the Player is as a chess player, from their own games: first the one thing to work on, then the other
  // strengths and weaknesses, and the positions they keep going wrong in and those they got over. The desktop
  // counts it afresh on every visit; nothing here is kept.
  import { tick } from 'svelte';
  import { LAST_OF, LAST_ONES, LOOKED_GAMES, TRAITS } from '@chess-coach/shared/traits';
  import { repeatSays, standsOut, stillOpen, withoutBullet, workOn, type PlayerPicture, type RepeatState, type Seen, type Trait } from '@chess-coach/shared/player-picture';
  import { clockSays } from '@chess-coach/shared/move-times';
  import { WORK } from '@chess-coach/shared/work';
  import { IDEA_PUZZLES } from '@chess-coach/shared/content/idea-puzzles';
  import { INITIAL_FEN } from '@chess-coach/shared/chess';
  import { api, isOffline } from '../lib/api.svelte.ts';
  import { gameAt } from '../lib/game-words.ts';
  import { foldOpen, rememberFold } from '../lib/folds.ts';
  import { SAFE_MOVES } from '../lib/puzzle-sets.ts';
  import { router } from '../lib/router.svelte.ts';
  import { landIfLost } from '../lib/screen-focus.ts';
  import { talkBoard } from '../lib/talk-board.svelte.ts';
  import { startLink } from '../lib/starts.ts';
  import { keptWork } from '../lib/work.svelte.ts';
  import CoachPanel from './CoachPanel.svelte';
  import KeepWork from './KeepWork.svelte';
  import TalkBoard from './TalkBoard.svelte';

  /** Whether the board has a column of its own beside this one, and otherwise stands above the conversation. */
  let { boardBeside = false }: { boardBeside?: boolean } = $props();

  let picture = $state.raw<PlayerPicture | null>(null);
  let failed = $state(false);

  $effect(() => {
    void api.playerPicture;
    if (api.state !== 'online') return;
    void api.request('play.picture', {}).then((p) => { picture = p; failed = false; }, (err) => { failed = !isOffline(err); });
  });

  keptWork.follow();
  const agreed = $derived(keptWork.now);

  // Back from one of the games leads to the place it was opened from.
  const contentShown = router.loadsLater();
  $effect(() => {
    if (picture || failed || api.state === 'offline') contentShown();
  });

  /** More positions than this make a list nobody reads. */
  const SHOWN = 4;
  const SIDES: { title: string; verdict: Trait['verdict']; state: RepeatState }[] = [
    { title: 'What goes wrong', verdict: 'more', state: 'again' },
    { title: 'What goes well', verdict: 'less', state: 'over' },
  ];
  /** Counted, but no strength and no weakness. */
  const OPEN: Partial<Record<Trait['verdict'], string>> = { no: 'like other players', unsure: 'not settled', few: 'too few games yet' };
  const open = $derived(!!picture && stillOpen(picture.looking));
  const work = $derived(picture && !open ? workOn(picture) : null);
  /** What they said yes to is what the app would have them do: said once, as a test player read the same advice twice, one above the other. */
  const same = $derived(work?.trait && work.trait.topic === agreed?.topic ? work.trait : null);
  const rest = $derived(picture?.traits.filter((t) => t !== work?.trait) ?? []);
  const sides = $derived(SIDES.map(({ title, verdict, state }) => ({
    title,
    traits: rest.filter((t) => standsOut(t) === verdict).sort((a, b) => Number(!a.change) - Number(!b.change)),
    forks: picture?.forks?.verdict === verdict ? picture.forks : null,
    repeats: picture?.repeats.filter((r) => r.state === state).slice(0, SHOWN) ?? [],
  })).filter((s) => s.traits.length + s.repeats.length || s.forks));
  const clock = $derived(picture ? clockSays(picture.clock) : []);
  /** Those whose numbers people want to read even where they are like everybody's. Strangers stopped at a list of all of them; the Coach has the rest. */
  const counted = $derived(rest.filter((t) => OPEN[standsOut(t)] && ((t.topic === 'time' && clock.length > 0) || (t.verdict !== 'few' && ['taken', 'won-games', 'time'].includes(t.topic)))));
  const day = (at: string) => new Date(at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
  const versus = ({ better }: { better: boolean }) => `${better ? 'better' : 'worse'} than before`;
  const again = (position: string) => `#/second-chances?position=${encodeURIComponent(position)}`;

  /** Also what an empty box asks. Above it stands what to work on, where there is something. */
  const suggested = $derived(work?.trait ? 'How do I work on that?' : 'What should I work on?');
  const put = async ({ position, arrows }: NonNullable<Entry['board']>) => {
    talkBoard.put(position, arrows);
    await tick();
    document.querySelector('.talk-board')?.scrollIntoView({ block: boardBeside ? 'nearest' : 'start' });
  };
  /** The button goes once it is pressed. */
  const showAgain = async (board: NonNullable<Entry['board']>) => { await put(board); await landIfLost(); };
  const ask = async (typed: string) => {
    const question = typed || suggested;
    const { onScreen } = talkBoard;
    const { fen } = talkBoard.line;
    const reply = await coach.ask({ job: 'about-player', fen: INITIAL_FEN, recentMoves: [], question, ...(onScreen ? { board: onScreen } : {}) }, question);
    if (reply?.board) await put({ position: reply.board, arrows: reply.arrows });
    else if (reply) talkBoard.draw(reply.arrows, fen);
  };
</script>

{#snippet lines(t: Trait)}
  {#if t.change}<p class="muted">{t.change.says}</p>{/if}
  {#each t.topic === 'time' ? [...t.because, ...clock] : t.because as line (line)}<p class="muted">{line}</p>{/each}
  {@render lastOnes(t.mostly ? LAST_OF[t.mostly] : LAST_ONES[t.topic] ?? 'Last', t.last)}
  {#if t.again && (t.verdict === 'more' || t === work?.trait)}<a href={again(t.again)}>Play one of these again</a>{/if}
  {#if t.topic === 'mates' && t.verdict === 'more'}<a href="#/puzzles/mate-in-two">Practise with mate in two Puzzles</a>{/if}
  {#if t.topic === 'taken' && t.verdict === 'more'}<a href={`#/puzzles/${SAFE_MOVES.id}`}>Practise with Safe moves</a>{/if}
  {#if t.topic === 'free' && t.verdict === 'more'}<a href={`#/puzzles/${IDEA_PUZZLES['free-piece']}`}>Practise with free piece Puzzles</a>{/if}
{/snippet}

<!-- `unnamed`: without the move, which would give away what Second chances is about to ask. -->
{#snippet lastOnes(label: string, last: Seen[], unnamed = false)}
  {#if last.length}
    <p class="last"><span class="muted">{label}:</span>{#each last as g (g.gameId)}<a href={gameAt(g)}>{day(g.playedAt)}{unnamed ? '' : `, ${g.move}`}</a>{/each}</p>
  {/if}
{/snippet}

{#snippet trait(t: Trait)}
  {@const label = t.change ? versus(t.change) : OPEN[t.verdict]}
  <li>
    <h4>{TRAITS[t.topic]} {#if label}<span class="muted">{label}</span>{/if}</h4>
    {@render lines(t)}
  </li>
{/snippet}

<section aria-label="How you play">
  <h2 tabindex="-1">How you play</h2>
  {#if !picture}
    <p class="muted">{failed ? 'Your desktop couldn’t work this out. Open the Player Profile again to retry.' : api.state === 'offline' ? 'This needs your desktop.' : 'Counting…'}</p>
  {:else}
    <p class="muted">
      {#if picture.looking && picture.looking.done < picture.looking.total}
        <span role="status">Your desktop has looked through {picture.looking.done} of {picture.looking.total} games. This follows along{open ? ', and what to work on stands here at the end' : ''}.</span>
      {:else}
        {picture.games ? `From your last ${picture.games === 1 ? 'game' : `${picture.games} games`}. ${withoutBullet(picture.clock)}${work ? '' : ` What to work on stands here after ${LOOKED_GAMES} games slower than bullet.`}` : 'This fills in from games you play against other people.'}
        {#if picture.looking}<span role="status">Your desktop is now checking the positions that came back.</span>{/if}
      {/if}
    </p>
    {#if agreed}
      <div>
        <h3>You are working on</h3>
        <p class="says">{WORK[agreed.topic]}</p>
        <p class="muted">{agreed.since} {agreed.before ?? ''}</p>
        <div class="do">
          {#if agreed.start}{@const { text, href } = startLink(agreed.start)}<a {href}>{text}</a>{/if}
          <KeepWork topic={agreed.topic} quiet />
        </div>
        {#if same}{@render lines(same)}{/if}
      </div>
    {/if}
    {#if work && !same}
      <div class="work">
        <h3>What to work on</h3>
        <p class="says">{work.says}</p>
        {#if work.why}<p class="muted">{work.why}</p>{/if}
        {#if work.trait}{@render lines(work.trait)}{/if}
        {#if work.trait}<KeepWork topic={work.trait.topic} />{/if}
      </div>
    {/if}
    {#if picture.games && api.coach.provider !== 'off'}
      {#if !coach.entries.length}<p class="muted ideas">What do you think costs you most games? Say it, and see if it’s true. Or ask what kind of player you are, or whether trading queens when ahead suits you.</p>{/if}
      {#if talkBoard.shown && !boardBeside}<TalkBoard />{/if}
      <CoachPanel thread={coach} onwhy={ask} onboard={showAgain} onBoard={talkBoard.shown} placeholder={suggested} aboutPlayer standalone />
    {/if}
    {#each sides as { title, traits, forks, repeats } (title)}
      <h3>{title}</h3>
      <ul>
        {#each traits as t (t.topic)}{@render trait(t)}{/each}
        {#if forks}
          <li>
            <h4>Knight forks {#if forks.change}<span class="muted">{versus(forks.change)}</span>{/if}</h4>
            <p class="muted">{forks.says}</p>
            {@render lastOnes('Last missed', forks.last)}
            {#if forks.verdict === 'more' && forks.again}<a href={again(forks.again)}>Play one you missed</a>{/if}
            {#if forks.verdict === 'more'}<a href={`#/puzzles/${IDEA_PUZZLES['knight-fork']}`}>Practise with knight fork Puzzles</a>{/if}
          </li>
        {/if}
        {#each repeats as r (r.positions[0])}
          <li>
            <h4>{r.opening}</h4>
            <p class="muted">{repeatSays(r)}</p>
            {#if r.state === 'again'}{@render lastOnes('Last wrong', r.last)}{@render lastOnes('Got it right', r.right, !!r.tryIt)}{/if}
            {#if r.tryIt && r.state === 'again'}<a href={again(r.tryIt)}>Try it again</a>{/if}
          </li>
        {/each}
      </ul>
    {/each}
    {#if counted.length}
      <details open={foldOpen('also-counted', false)} ontoggle={(e) => rememberFold('also-counted', e.currentTarget.open)}>
        <summary><strong>Also counted</strong><span class="muted">{counted.map((t) => TRAITS[t.topic]).join(', ')}</span></summary>
        <ul>
          {#each counted as t (t.topic)}{@render trait(t)}{/each}
        </ul>
      </details>
    {/if}
  {/if}
</section>

<style>
  section > :global(.coach) { margin-top: 10px; padding: 0 0 10px; border-top: 0; border-bottom: 1px solid var(--line); }
  /* The page scrolls here, not the conversation. */
  section > :global(.coach :is(.log-wrap, .log)) { flex: none; max-height: none; min-height: auto; }
  section > :global(.talk-board) { margin-top: 10px; }
  h3 { margin: 18px 0 0; font: 500 var(--type-12) var(--mono); color: var(--muted); letter-spacing: var(--space-wide); text-transform: uppercase; }
  h4 { margin: 0; font-size: var(--type-16); letter-spacing: var(--space-text); }
  h4 span { margin-left: 4px; font-weight: var(--weight-text); }
  .says { margin-top: 8px; font-size: var(--type-18); font-weight: var(--weight-strong); line-height: 1.3; letter-spacing: var(--space-text); text-wrap: balance; }
  ul { margin: 0; padding: 0; list-style: none; }
  li { padding: 10px 0; border-bottom: 1px solid var(--line); }
  p { margin: 4px 0 0; }
  .do { display: flex; flex-wrap: wrap; align-items: center; column-gap: 18px; }
  .do a { margin: 0; }
  h2 + p, .ideas { margin-top: 10px; }
  .muted { font-size: var(--type-14); line-height: 1.4; }
  li > a + a { margin-left: 14px; }
  a { display: inline-flex; align-items: center; min-height: var(--tap); margin-bottom: -10px; font-size: var(--type-14); font-weight: var(--weight-strong); color: var(--accent); text-decoration: none; }
  .last { display: flex; flex-wrap: wrap; align-items: center; column-gap: 14px; margin: -6px 0 -10px; }
  .last a { margin-bottom: 0; }
  a:hover { text-decoration: underline; }
  /* Open, each has its own line. */
  details[open] summary .muted { display: none; }
  summary { display: grid; gap: 4px; padding: 10px 24px 10px 0; position: relative; border-bottom: 1px solid var(--line); cursor: pointer; }
  summary strong { font-size: var(--type-16); letter-spacing: var(--space-text); }
  summary::after { position: absolute; top: 20px; right: 4px; }
  details[open] summary { border-bottom: 0; }
</style>
