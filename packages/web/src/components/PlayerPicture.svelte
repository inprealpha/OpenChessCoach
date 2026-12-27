<script lang="ts">
  // Who the Player is as a chess player, from their own games: strengths and weaknesses, the
  // positions they keep going wrong in and those they got over, and the ideas they find. The desktop
  // counts it afresh on every visit; nothing here is kept.
  import { TRAITS } from '@chess-coach/shared/traits';
  import { ideaSays, LISTED_IDEAS, repeatSays, type ListedIdea, type PlayerPicture, type RepeatState, type Trait } from '@chess-coach/shared/player-picture';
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
  const REPEATS: { state: RepeatState; title: string }[] = [
    { state: 'again', title: 'You keep going wrong here' },
    { state: 'over', title: 'You got over these' },
  ];
  const groups = $derived.by(() => {
    if (!picture) return [];
    const of = (...verdicts: Trait['verdict'][]) => picture!.traits.filter((t) => verdicts.includes(t.verdict));
    return [
      { title: 'Good at', traits: of('less') },
      { title: 'Weak at', traits: of('more') },
    ].filter((g) => g.traits.length);
  });
  const changed = $derived([true, false].flatMap((better) => {
    const traits = picture?.traits.filter((t) => t.change?.better === better) ?? [];
    return traits.length ? [{ title: better ? 'Better than before' : 'Worse than before', traits }] : [];
  }));
  const ordinary = $derived(picture?.traits.filter((t) => t.verdict === 'no') ?? []);
  const open = $derived(picture?.traits.filter((t) => t.verdict === 'unsure' || t.verdict === 'few') ?? []);
  const again = (position: string) => `#/second-chances?position=${encodeURIComponent(position)}`;
  /** The last chances for an idea, as many as fit in a line on a phone. */
  const DOTS = 12;

  const coach = new CoachThread();
  /** Also what an empty box asks. */
  const ASK = 'What should I work on?';
  const ask = async (question: string) => { await coach.ask({ job: 'about-player', fen: INITIAL_FEN, recentMoves: [], question: question || ASK }, question || ASK); };
</script>

{#snippet trait(t: Trait)}
  <li>
    <h4>{TRAITS[t.topic]}</h4>
    {#each t.because as line (line)}<p class="muted">{line}</p>{/each}
    {#if t.again && t.verdict === 'more'}<a href={again(t.again)}>Play one of these again</a>{/if}
  </li>
{/snippet}

<section aria-label="How you play">
  <h2>How you play</h2>
  {#if !picture}
    <p class="muted">{failed ? 'Your desktop couldn’t work this out. Open the Player Profile again to retry.' : 'Counting…'}</p>
  {:else}
    <p class="muted">
      {#if picture.games}From your last {picture.games === 1 ? 'game' : `${picture.games} games`}.{:else if !picture.looking}This fills in from games you play against other people.{/if}
      {#if picture.looking}<span role="status">{picture.looking.done < picture.looking.total ? `Your desktop has looked through ${picture.looking.done} of ${picture.looking.total} games. This follows along.` : 'Your desktop is now checking the positions that came back.'}</span>{/if}
    </p>
    {#if picture.games && api.coach.provider !== 'off'}<CoachPanel thread={coach} onwhy={ask} placeholder={ASK} aboutPlayer standalone />{/if}
    {#each changed as g (g.title)}
      <h3>{g.title}</h3>
      <ul>{#each g.traits as t (t.topic)}<li><h4>{TRAITS[t.topic]}</h4><p class="muted">{t.change?.says}</p></li>{/each}</ul>
    {/each}
    {#each groups as g (g.title)}
      <h3>{g.title}</h3>
      <ul>{#each g.traits as t (t.topic)}{@render trait(t)}{/each}</ul>
    {/each}
    {#each REPEATS as { state, title } (state)}
      {@const found = picture.repeats.filter((r) => r.state === state).slice(0, SHOWN)}
      {#if found.length}
        <h3>{title}</h3>
        <ul>
          {#each found as r (r.position)}
            <li>
              <h4>{r.opening}</h4>
              <p class="muted">{repeatSays(r)}</p>
              {#if r.tryIt && state === 'again'}<a href={again(r.position)}>Try it again</a>{/if}
            </li>
          {/each}
        </ul>
      {/if}
    {/each}
    {#if picture.ideas.length}
      <h3>Chances you had</h3>
      <ul>
        {#each picture.ideas as i (i.idea)}
          <li>
            <div class="idea">
              <h4>{LISTED_IDEAS[i.idea as ListedIdea]}</h4>
              <span class="dots" aria-hidden="true">{#each i.chances.slice(-DOTS) as c, n (n)}<i class={c}></i>{/each}</span>
            </div>
            <p class="muted">{ideaSays(i)}</p>
            {#if i.again}<a href={again(i.again)}>Play one you missed</a>{/if}
          </li>
        {/each}
      </ul>
      <p class="muted key"><i class="took"></i> found <i class="missed"></i> missed, the newest on the right</p>
    {/if}
    {#each [{ title: 'The same as other players', traits: ordinary }, { title: 'Too early to say', traits: open }] as g (g.title)}
      {#if g.traits.length && picture.games}
        <details>
          <summary><strong>{g.title}</strong><span class="muted">{g.traits.map((t) => TRAITS[t.topic]).join(', ')}</span></summary>
          <ul>{#each g.traits as t (t.topic)}{@render trait(t)}{/each}</ul>
        </details>
      {/if}
    {/each}
  {/if}
</section>

<style>
  section > :global(.coach) { margin-top: 10px; padding: 0 0 10px; border-top: 0; border-bottom: 1px solid var(--line); }
  /* The page scrolls here, not the conversation. */
  section > :global(.coach :is(.log-wrap, .log)) { flex: none; max-height: none; min-height: auto; }
  h3 { margin: 18px 0 0; font: 500 var(--type-12) var(--mono); color: var(--muted); letter-spacing: var(--space-wide); text-transform: uppercase; }
  h4 { margin: 0; font-size: var(--type-16); letter-spacing: var(--space-text); }
  ul { margin: 0; padding: 0; list-style: none; }
  li { padding: 10px 0; border-bottom: 1px solid var(--line); }
  p { margin: 4px 0 0; }
  h2 + p { margin-top: 10px; }
  .muted { font-size: var(--type-14); line-height: 1.4; }
  a { display: inline-flex; align-items: center; min-height: var(--tap); margin-bottom: -10px; font-size: var(--type-14); font-weight: var(--weight-strong); color: var(--accent); text-decoration: none; }
  a:hover { text-decoration: underline; }
  .idea { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
  .dots { display: flex; gap: 5px; }
  i { display: inline-block; width: 10px; height: 10px; border: 1.5px solid var(--text); border-radius: 50%; }
  i.took { background: var(--text); }
  /* Open, each has its own line. */
  details[open] summary .muted { display: none; }
  .key { display: flex; align-items: center; flex-wrap: wrap; gap: 0 6px; margin-top: 8px; font-size: var(--type-13); }
  summary { display: grid; gap: 4px; padding: 10px 24px 10px 0; position: relative; border-bottom: 1px solid var(--line); cursor: pointer; }
  summary strong { font-size: var(--type-16); letter-spacing: var(--space-text); }
  summary::after { content: ''; position: absolute; top: 16px; right: 4px; width: 8px; height: 8px; border: solid var(--muted); border-width: 0 1.5px 1.5px 0; transform: rotate(45deg); }
  details[open] summary::after { top: 20px; transform: rotate(-135deg); }
  details[open] summary { border-bottom: 0; }
</style>
