<script lang="ts">
  // Who the Player is as a chess player, from their own games: strengths and weaknesses, the
  // positions they keep going wrong in and those they got over, and the ideas they find. The desktop
  // counts it afresh on every visit; nothing here is kept.
  import { TRAITS } from '@chess-coach/shared/traits';
  import { ideaSays, LISTED_IDEAS, repeatSays, withoutBullet, type ListedIdea, type PlayerPicture, type RepeatState, type Trait } from '@chess-coach/shared/player-picture';
  import { clockSays } from '@chess-coach/shared/move-times';
  import { INITIAL_FEN } from '@chess-coach/shared/chess';
  import { api } from '../lib/api.svelte.ts';
  import { CoachThread } from '../lib/coach.svelte.ts';
  import CoachPanel from './CoachPanel.svelte';

  let picture = $state.raw<PlayerPicture | null>(null);
  let failed = $state(false);

  $effect(() => {
    void api.playerPicture;
    if (api.state !== 'online') return;
    void api.request('play.picture', {}).then((p) => { picture = p; failed = false; }, () => { failed = true; });
  });

  /** More positions than this make a list nobody reads. */
  const SHOWN = 4;
  const SIDES: { title: string; verdict: Trait['verdict']; state: RepeatState }[] = [
    { title: 'What goes well', verdict: 'less', state: 'over' },
    { title: 'What goes wrong', verdict: 'more', state: 'again' },
  ];
  /** Counted, but no strength and no weakness: the ideas too, as chances for them are too few to tell. */
  const OPEN: Partial<Record<Trait['verdict'], string>> = { no: 'like other players', unsure: 'no clear difference', few: 'too few games yet' };
  /** Somebody who got better at what others got better at too has no strength in it, and should hear of it all the same. */
  const verdictOf = ({ verdict, change }: Trait): Trait['verdict'] => (change && OPEN[verdict] ? (change.better ? 'less' : 'more') : verdict);
  const sides = $derived(SIDES.map(({ title, verdict, state }) => ({
    title,
    traits: picture?.traits.filter((t) => verdictOf(t) === verdict).sort((a, b) => Number(!a.change) - Number(!b.change)) ?? [],
    repeats: picture?.repeats.filter((r) => r.state === state).slice(0, SHOWN) ?? [],
  })).filter((s) => s.traits.length + s.repeats.length));
  const clock = $derived(picture ? clockSays(picture.clock) : []);
  const open = $derived(picture?.traits.filter((t) => OPEN[verdictOf(t)]) ?? []);
  /** Each with a line of its own that says nothing yet, they were most of a new Player's list. */
  const empty = (t: Trait) => verdictOf(t) === 'few' && !(t.topic === 'time' && clock.length);
  const [counted, later] = $derived([open.filter((t) => !empty(t)), open.filter(empty)]);
  const again = (position: string) => `#/second-chances?position=${encodeURIComponent(position)}`;

  const coach = new CoachThread();
  /** Also what an empty box asks. */
  const ASK = 'What should I work on?';
  const ask = async (question: string) => { await coach.ask({ job: 'about-player', fen: INITIAL_FEN, recentMoves: [], question: question || ASK }, question || ASK); };
</script>

{#snippet trait(t: Trait)}
  {@const label = t.change ? `${t.change.better ? 'better' : 'worse'} than before` : OPEN[t.verdict]}
  <li>
    <h4>{TRAITS[t.topic]} {#if label}<span class="muted">{label}</span>{/if}</h4>
    {#if t.change}<p class="muted">{t.change.says}</p>{/if}
    {#each t.topic === 'time' ? [...t.because, ...clock] : t.because as line (line)}<p class="muted">{line}</p>{/each}
    {#if t.again && t.verdict === 'more'}<a href={again(t.again)}>Play one of these again</a>{/if}
    {#if t.game && t.verdict === 'more'}<a href={`#/review/${t.game}?view=score&start=1`}>See the last one</a>{/if}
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
    {#if picture.games && api.coach.provider !== 'off'}<CoachPanel thread={coach} onwhy={ask} placeholder={ASK} aboutPlayer standalone />{/if}
    {#each sides as { title, traits, repeats } (title)}
      <h3>{title}</h3>
      <ul>
        {#each traits as t (t.topic)}{@render trait(t)}{/each}
        {#each repeats as r (r.position)}
          <li>
            <h4>{r.opening}</h4>
            <p class="muted">{repeatSays(r)}</p>
            {#if r.tryIt && r.state === 'again'}<a href={again(r.position)}>Try it again</a>{/if}
          </li>
        {/each}
      </ul>
    {/each}
    {#if picture.games}
      <details>
        <summary><strong>Also counted</strong><span class="muted">{[...counted.map((t) => TRAITS[t.topic]), ...picture.ideas.map((i) => LISTED_IDEAS[i.idea as ListedIdea])].join(', ')}</span></summary>
        <ul>
          {#each counted as t (t.topic)}{@render trait(t)}{/each}
          {#each picture.ideas as i (i.idea)}
            <li>
              <h4>{LISTED_IDEAS[i.idea as ListedIdea]}</h4>
              <p class="muted">{ideaSays(i)}</p>
              {#if i.again}<a href={again(i.again)}>Play one you missed</a>{/if}
            </li>
          {/each}
          {#if later.length}
            <li>
              <h4>Too few games yet</h4>
              <p class="muted">{later.map((t) => TRAITS[t.topic]).join(', ')}</p>
            </li>
          {/if}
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
  ul { margin: 0; padding: 0; list-style: none; }
  li { padding: 10px 0; border-bottom: 1px solid var(--line); }
  p { margin: 4px 0 0; }
  h2 + p { margin-top: 10px; }
  .muted { font-size: var(--type-14); line-height: 1.4; }
  a { display: inline-flex; align-items: center; min-height: var(--tap); margin-bottom: -10px; font-size: var(--type-14); font-weight: var(--weight-strong); color: var(--accent); text-decoration: none; }
  a:hover { text-decoration: underline; }
  /* Open, each has its own line. */
  details[open] summary .muted { display: none; }
  summary { display: grid; gap: 4px; padding: 10px 24px 10px 0; position: relative; border-bottom: 1px solid var(--line); cursor: pointer; }
  summary strong { font-size: var(--type-16); letter-spacing: var(--space-text); }
  summary::after { content: ''; position: absolute; top: 16px; right: 4px; width: 8px; height: 8px; border: solid var(--muted); border-width: 0 1.5px 1.5px 0; transform: rotate(45deg); }
  details[open] summary::after { top: 20px; transform: rotate(-135deg); }
  details[open] summary { border-bottom: 0; }
</style>
