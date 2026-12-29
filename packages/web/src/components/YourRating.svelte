<script lang="ts">
  // Whether the Player is getting better, by the rating of their own account over a year, beside how
  // far luck alone moves such a rating. A bad week is shown for what it usually is.
  import type { PlayerProfile } from '@chess-coach/shared/protocol';
  import { ratingName, SITE_NAME, type RatingStory } from '@chess-coach/shared/rating';
  import { api, isOffline } from '../lib/api.svelte.ts';

  let { account, rating }: { account: PlayerProfile['ratingSource']; rating: number | null } = $props();

  let stories = $state.raw<RatingStory[] | null>(null);
  let fetching = $state(false);
  let failed = $state(false);
  let chosen = $state<string>();
  const story = $derived(stories?.find((s) => ratingName(s) === chosen) ?? stories?.[0]);

  $effect(() => {
    void api.reconnects;
    void api.playerPicture;
    // Another account has other games.
    void account?.username;
    if (api.state !== 'online') return;
    void api.request('play.rating', {}).then((r) => { stories = r.stories; fetching = r.fetching; failed = false; }, (err) => { failed = !isOffline(err); });
  });

  // Since when, because "You're getting better" after three losses in a row read as if nobody had looked.
  const said = (of: RatingStory): string => ({
    up: `You’re ${of.sure ? '' : 'probably '}better than ${when(of)}.`,
    down: of.sure ? 'You’ve slipped.' : 'You’ve probably slipped a little.',
    same: 'No clear change.', early: 'Too early to say.',
  })[of.verdict];
  const month = (at: number) => new Date(at).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
  const day = (at: number) => new Date(at).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' });
  /** With the day where it began within a month: "better than in December" was said in December. */
  const lately = ({ since, line }: RatingStory) => (line.at(-1)?.[0] ?? since) - since < 31 * 24 * 60 * 60_000;
  const start = (of: RatingStory) => (lately(of) ? day(of.since) : month(of.since));
  const when = (of: RatingStory) => `${lately(of) ? 'on' : 'in'} ${start(of)}`;

  function because(of: RatingStory): string {
    const { verdict, now, then, games, needs, luck } = of;
    if (verdict === 'early' && games >= needs) return 'Your rating here hasn’t moved lately, so there is no telling yet how far luck alone moves it.';
    if (verdict === 'early') return `It takes at least ${needs} rated games at one time control to tell progress from luck. You have ${games} here.`;
    const many = `${games.toLocaleString()} games`;
    const moved = now === then ? `Still ${now} after ${many} since ${start(of)}` : `${now > then ? 'Up' : 'Down'} ${Math.abs(now - then)} in ${many}, from ${then} ${when(of)}`;
    return `${moved}. Nine times in ten, luck alone moves it ${luck} or less.${verdict === 'down' ? ' On average, about a third comes back in the next 100 games.' : ''}`;
  }

  // ---------- The line ----------
  const HEIGHT = 96;
  let width = $state(0);
  /** The day under the pointer. */
  let at = $state<number | null>(null);
  const chart = $derived.by(() => {
    if (!story || story.verdict === 'early' || !width) return null;
    const { line, then, luck } = story;
    const ratings = line.map(([, r]) => r);
    const [low, high] = [Math.min(then - luck, ...ratings) - 8, Math.max(then + luck, ...ratings) + 8];
    const [from, to] = [line[0]![0], line.at(-1)![0]];
    const x = (t: number) => ((t - from) / (to - from || 1)) * (width - 8) + 4;
    const y = (r: number) => ((high - r) / (high - low)) * HEIGHT;
    return { points: line.map(([t, r]) => ({ t, r, x: x(t), y: y(r) })), top: y(then + luck), bottom: y(then - luck) };
  });
  const under = $derived(chart && at !== null ? chart.points[at] : undefined);
  function point(event: PointerEvent): void {
    if (!chart) return;
    const x = event.clientX - (event.currentTarget as Element).getBoundingClientRect().left;
    at = chart.points.reduce((best, p, i) => (Math.abs(p.x - x) < Math.abs(chart.points[best]!.x - x) ? i : best), 0);
  }
</script>

<section aria-label="Your rating">
  <h2>Your rating</h2>
  {#if story && (account || story.verdict !== 'early')}
    <p class="now"><strong>{(under?.r ?? story.now).toLocaleString('en-GB', { useGrouping: false })}</strong> <span class="muted">{under ? day(under.t) : ratingName(story)}</span></p>
    <!-- A few months can say the opposite of the year they belong to, so nothing is said until it is in. -->
    {#if !fetching}
      {#if story.verdict !== 'early'}
        <!-- svelte-ignore a11y_no_static_element_interactions -->
        <div class="chart" bind:clientWidth={width} onpointermove={point} onpointerdown={point} onpointerleave={() => (at = null)}>
          {#if chart}
            <svg {width} height={HEIGHT} role="img" aria-label={`On ${ratingName(story)}, your rating went from ${story.then} ${when(story)} to ${story.now}. Nine times in ten, luck alone would leave it between ${story.then - story.luck} and ${story.then + story.luck}.`}>
              <rect x="0" y={chart.top} {width} height={chart.bottom - chart.top} />
              <polyline points={chart.points.map((p) => `${p.x},${p.y}`).join(' ')} />
              {#if under}<line x1={under.x} x2={under.x} y1="0" y2={HEIGHT} />{/if}
              {#each [under ?? chart.points.at(-1)!] as p (p.t)}<circle cx={p.x} cy={p.y} r="4.5" />{/each}
            </svg>
          {/if}
        </div>
        <p class="ends muted"><span>{start(story)}</span><span class="key">Grey: where luck alone would leave it</span></p>
      {/if}
      <p class="verdict" data-testid="rating-verdict"><strong>{said(story)}</strong></p>
      <p class="muted">{because(story)}</p>
      {#if story.fall}
        <p class="muted">You’re {story.fall.by} below your recent high, {story.fall.best} on {day(story.fall.at)}. {story.fall.by <= 1.2 * story.fall.half ? 'That is ordinary: in' : 'In'} any 100 games, half of all players fall {story.fall.half} or more, and one in ten falls {story.fall.tenth}.</p>
      {/if}
      {#if stories && stories.length > 1}
        <ul>
          {#each stories.filter((s) => s !== story) as s (ratingName(s))}
            <li><button type="button" onclick={() => { chosen = ratingName(s); at = null; }}>{ratingName(s)} {s.now}<span class="muted">{said(s)}</span></button></li>
          {/each}
        </ul>
      {/if}
    {/if}
  {:else if !account}
    <p class="muted">Link your Lichess or chess.com account above, and your rating there shows whether you’re getting better, or only having a good week. Games you play here don’t change it.</p>
  {:else if failed}
    <p class="muted">Your desktop couldn’t work this out. Open the Player Profile again to retry.</p>
  {:else}
    {#if rating}<p class="now"><strong>{rating}</strong> <span class="muted">{SITE_NAME[account.site]}</span></p>{/if}
    {#if !stories}<div class="room"></div>{/if}
    {#if stories && !fetching}<p class="muted">Your desktop has no rated games of yours yet. They arrive by themselves when you open the app.</p>{/if}
  {/if}
  {#if fetching}<p class="muted" role="status">Your desktop is fetching your games of the past year. This follows along.</p>{/if}
</section>

<style>
  p { margin: 8px 0 0; }
  .muted { font-size: var(--type-14); line-height: 1.4; }
  .now strong { font-size: var(--type-title); line-height: 1.1; letter-spacing: var(--space-tighter); font-variant-numeric: tabular-nums; }
  .chart { margin-top: 8px; height: 96px; touch-action: pan-y; }
  svg { display: block; }
  /* The line and what is said about it are a moment away: what stands below keeps its place. */
  .room { height: 232px; }
  rect { fill: color-mix(in srgb, var(--text) 9%, transparent); }
  polyline { fill: none; stroke: var(--text); stroke-width: 2; stroke-linejoin: round; }
  line { stroke: var(--muted); stroke-width: 1; }
  circle { fill: var(--accent); stroke: var(--bg); stroke-width: 2; }
  .ends { display: flex; justify-content: space-between; gap: 12px; margin-top: 4px; font-size: var(--type-13); }
  .key::before { content: ''; display: inline-block; width: 12px; height: 12px; margin-right: 6px; vertical-align: -1px; background: color-mix(in srgb, var(--text) 9%, transparent); }
  .verdict { margin-top: 12px; }
  .verdict strong { font-size: var(--type-18); letter-spacing: var(--space-tight); }
  .verdict + p { margin-top: 4px; }
  .now .muted { margin-left: 4px; }
  ul { margin: 10px 0 0; padding: 0; list-style: none; border-top: 1px solid var(--line); }
  li { border-bottom: 1px solid var(--line); }
  button { min-height: var(--tap); background: none; border: 0; border-radius: 0; padding: 0; color: var(--text); font-size: var(--type-16); }
  li button { display: flex; align-items: center; justify-content: space-between; gap: 12px; width: 100%; text-align: left; font-weight: var(--weight-strong); }
</style>
