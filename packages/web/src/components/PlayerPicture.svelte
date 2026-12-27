<script lang="ts" module>
  import { CoachThread } from '../lib/coach.svelte.ts';

  /** Kept while the app is open: back from a game that an answer names, the answer is still there. */
  const coach = new CoachThread();
</script>

<script lang="ts">
  // Who the Player is as a chess player, from their own games: first the one thing to work on, then the other
  // strengths and weaknesses, and the positions they keep going wrong in and those they got over. The desktop
  // counts it afresh on every visit; nothing here is kept.
  import { LAST_OF, LAST_ONES, TRAITS } from '@chess-coach/shared/traits';
  import { ideaSays, LISTED_IDEAS, repeatSays, standsOut, withoutBullet, workOn, type PlayerPicture, type RepeatState, type Seen, type Trait } from '@chess-coach/shared/player-picture';
  import { clockSays } from '@chess-coach/shared/move-times';
  import { INITIAL_FEN } from '@chess-coach/shared/chess';
  import { api } from '../lib/api.svelte.ts';
  import { gameAt } from '../lib/game-words.ts';
  import { foldOpen, rememberFold } from '../lib/folds.ts';
  import { router } from '../lib/router.svelte.ts';
  import CoachPanel from './CoachPanel.svelte';

  let picture = $state.raw<PlayerPicture | null>(null);
  let failed = $state(false);

  $effect(() => {
    void api.playerPicture;
    if (api.state !== 'online') return;
    void api.request('play.picture', {}).then((p) => { picture = p; failed = false; }, () => { failed = true; });
  });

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
  const work = $derived(picture && workOn(picture));
  const rest = $derived(picture?.traits.filter((t) => t !== work?.trait) ?? []);
  const sides = $derived(SIDES.map(({ title, verdict, state }) => ({
    title,
    traits: rest.filter((t) => standsOut(t) === verdict).sort((a, b) => Number(!a.change) - Number(!b.change)),
    repeats: picture?.repeats.filter((r) => r.state === state).slice(0, SHOWN) ?? [],
  })).filter((s) => s.traits.length + s.repeats.length));
  const clock = $derived(picture ? clockSays(picture.clock) : []);
  const open = $derived(rest.filter((t) => OPEN[standsOut(t)]));
  /** Whose numbers people want to read even where they are like everybody's. The others are named, or left out where nothing is settled: strangers stopped at a list of all of them. */
  const full = (t: Trait) => (t.topic === 'time' && clock.length > 0) || (t.verdict !== 'few' && ['taken', 'won-games', 'time'].includes(t.topic));
  const counted = $derived(open.filter(full));
  const named = $derived((['no', 'few'] as const).flatMap((verdict) => {
    const of = open.filter((t) => t.verdict === verdict && !full(t));
    return of.length ? [{ says: OPEN[verdict]!, names: of.map((t) => TRAITS[t.topic]).join(', ') }] : [];
  }));
  /** The other ideas come up too seldom to say anything. The Coach has them. */
  const forks = $derived(picture?.ideas.find((i) => i.idea === 'knight-fork'));
  const day = (at: string) => new Date(at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
  const again = (position: string) => `#/second-chances?position=${encodeURIComponent(position)}`;

  /** Also what an empty box asks. Above it stands what to work on, where there is something. */
  const suggested = $derived(work?.trait ? 'How do I work on that?' : 'What should I work on?');
  const ask = async (typed: string) => {
    const question = typed || suggested;
    await coach.ask({ job: 'about-player', fen: INITIAL_FEN, recentMoves: [], question }, question);
  };
</script>

{#snippet lines(t: Trait)}
  {#if t.change}<p class="muted">{t.change.says}</p>{/if}
  {#each t.topic === 'time' ? [...t.because, ...clock] : t.because as line (line)}<p class="muted">{line}</p>{/each}
  {@render lastOnes(t.mostly ? LAST_OF[t.mostly] : LAST_ONES[t.topic] ?? 'Last', t.last)}
{/snippet}

<!-- `unnamed`: without the move, which would give away what Second chances is about to ask. -->
{#snippet lastOnes(label: string, last: Seen[], unnamed = false)}
  {#if last.length}
    <p class="last"><span class="muted">{label}:</span>{#each last as g (g.gameId)}<a href={gameAt(g)}>{day(g.playedAt)}{unnamed ? '' : `, ${g.move}`}</a>{/each}</p>
  {/if}
{/snippet}

{#snippet trait(t: Trait)}
  {@const label = t.change ? `${t.change.better ? 'better' : 'worse'} than before` : OPEN[t.verdict]}
  <li>
    <h4>{TRAITS[t.topic]} {#if label}<span class="muted">{label}</span>{/if}</h4>
    {@render lines(t)}
    {#if t.verdict === 'more' && t.again}<a href={again(t.again)}>Play one of these again</a>{/if}
  </li>
{/snippet}

<section aria-label="How you play">
  <h2>How you play</h2>
  {#if !picture}
    <p class="muted">{failed ? 'Your desktop couldn’t work this out. Open the Player Profile again to retry.' : 'Counting…'}</p>
  {:else}
    <p class="muted">
      {#if picture.looking && picture.looking.done < picture.looking.total}
        <span role="status">Your desktop has looked through {picture.looking.done} of {picture.looking.total} games. This follows along.</span>
      {:else}
        {picture.games ? `From your last ${picture.games === 1 ? 'game' : `${picture.games} games`}. ${withoutBullet(picture.clock)}` : 'This fills in from games you play against other people.'}
        {#if picture.looking}<span role="status">Your desktop is now checking the positions that came back.</span>{/if}
      {/if}
    </p>
    {#if work}
      <div class="work">
        <h3>What to work on</h3>
        <p class="says">{work.says}</p>
        {#if work.why}<p class="muted">{work.why}</p>{/if}
        {#if work.trait}{@render lines(work.trait)}{#if work.trait.again}<a href={again(work.trait.again)}>Play one of these again</a>{/if}{/if}
      </div>
    {/if}
    {#if picture.games && api.coach.provider !== 'off'}<CoachPanel thread={coach} onwhy={ask} placeholder={suggested} aboutPlayer standalone />{/if}
    {#each sides as { title, traits, repeats } (title)}
      <h3>{title}</h3>
      <ul>
        {#each traits as t (t.topic)}{@render trait(t)}{/each}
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
    {#if picture.games}
      <details open={foldOpen('also-counted', false)} ontoggle={(e) => rememberFold('also-counted', e.currentTarget.open)}>
        <summary><strong>Also counted</strong><span class="muted">{[...counted.map((t) => TRAITS[t.topic]), ...(forks ? [LISTED_IDEAS['knight-fork']] : [])].join(', ')}</span></summary>
        <ul>
          {#each counted as t (t.topic)}{@render trait(t)}{/each}
          {#if forks}
            <li>
              <h4>{LISTED_IDEAS['knight-fork']}</h4>
              <p class="muted">{ideaSays(forks)}</p>
              {@render lastOnes('Last missed', forks.last)}
              {#if forks.again}<a href={again(forks.again)}>Play one you missed</a>{/if}
            </li>
          {/if}
          {#each named as { says, names } (says)}
            <li>
              <h4>{says[0]!.toUpperCase() + says.slice(1)}</h4>
              <p class="muted">{names}</p>
            </li>
          {/each}
        </ul>
      </details>
    {/if}
  {/if}
</section>

<style>
  section > :global(.coach) { margin-top: 10px; padding: 0 0 10px; border-top: 0; border-bottom: 1px solid var(--line); }
  /* The page scrolls here, not the conversation. */
  section > :global(.coach :is(.log-wrap, .log)) { flex: none; max-height: none; min-height: auto; }
  h3 { margin: 18px 0 0; font: 500 var(--type-12) var(--mono); color: var(--muted); letter-spacing: var(--space-wide); text-transform: uppercase; }
  h4 { margin: 0; font-size: var(--type-16); letter-spacing: var(--space-text); }
  h4 span { margin-left: 4px; font-weight: var(--weight-text); }
  .says { margin-top: 8px; font-size: var(--type-18); font-weight: var(--weight-strong); line-height: 1.3; letter-spacing: var(--space-text); text-wrap: balance; }
  ul { margin: 0; padding: 0; list-style: none; }
  li { padding: 10px 0; border-bottom: 1px solid var(--line); }
  p { margin: 4px 0 0; }
  h2 + p { margin-top: 10px; }
  .muted { font-size: var(--type-14); line-height: 1.4; }
  a { display: inline-flex; align-items: center; min-height: var(--tap); margin-bottom: -10px; font-size: var(--type-14); font-weight: var(--weight-strong); color: var(--accent); text-decoration: none; }
  .last { display: flex; flex-wrap: wrap; align-items: center; column-gap: 14px; margin: -6px 0 -10px; }
  .last a { margin-bottom: 0; }
  a:hover { text-decoration: underline; }
  /* Open, each has its own line. */
  details[open] summary .muted { display: none; }
  summary { display: grid; gap: 4px; padding: 10px 24px 10px 0; position: relative; border-bottom: 1px solid var(--line); cursor: pointer; }
  summary strong { font-size: var(--type-16); letter-spacing: var(--space-text); }
  summary::after { content: ''; position: absolute; top: 16px; right: 4px; width: 8px; height: 8px; border: solid var(--muted); border-width: 0 1.5px 1.5px 0; transform: rotate(45deg); }
  details[open] summary::after { top: 20px; transform: rotate(-135deg); }
  details[open] summary { border-bottom: 0; }
</style>
