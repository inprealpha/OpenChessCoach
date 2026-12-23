<script lang="ts">
  // Whether the Player is getting better, by the rating of their own account over a year, beside how
  // far luck alone moves such a rating (ADR 0025). A bad week is shown for what it usually is.
  import type { PlayerProfile } from '@chess-coach/shared/protocol';
  import type { RatingStory } from '@chess-coach/shared/rating';
  import { api } from '../lib/api.svelte.ts';

  let { account, rating }: { account: PlayerProfile['ratingSource']; rating: number | null } = $props();

  let stories = $state.raw<RatingStory[] | null>(null);
  let fetching = $state(false);
  let failed = $state(false);
  let chosen = $state<string>();
  const nameOf = ({ site, pool }: Pick<RatingStory, 'site' | 'pool'>) => `${SITE_NAME[site]} ${pool.replace('chess_', '').toLowerCase()}`;
  const story = $derived(stories?.find((s) => nameOf(s) === chosen) ?? stories?.[0]);

  $effect(() => {
    void api.reconnects;
    void api.playAnswers;
    // Another account has other games.
    void account?.username;
    if (api.state !== 'online') return;
    void api.request('play.rating', {}).then((r) => { stories = r.stories; fetching = r.fetching; failed = false; }, () => { failed = true; });
  });

  const SITE_NAME = { lichess: 'Lichess', chesscom: 'chess.com' };
  const said = ({ verdict, sure }: RatingStory): string => ({
    up: sure ? 'You’re getting better.' : 'You’re probably getting better.',
    down: sure ? 'You’ve slipped.' : 'You’ve probably slipped a little.',
    same: 'No clear change.', early: 'Too early to say.',
  })[verdict];
  /** What usually follows: a change this big holds some luck too, and that part goes again. */
  const NEXT = { up: ' Expect to give about a third of it back.', down: ' Players who slip this far usually win about a third of it back.', same: '', early: '' };
  const month = (at: number) => new Date(at).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
  const day = (at: number) => new Date(at).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' });

  function because({ verdict, sure, now, then, since, games, needs, luck, fall }: RatingStory): string {
    if (verdict === 'early') return `It takes ${needs} rated games at one time control to tell progress from luck. You have ${games} here.`;
    const moved = now === then ? 'The same as' : `${now > then ? 'Up' : 'Down'} ${Math.abs(now - then)} since`;
    return `${moved} ${month(since)}, over ${games.toLocaleString()} games. Luck alone stays within ${luck} nine times in ten, so this ${verdict === 'same' ? 'can be' : sure ? 'is more than' : 'is probably more than'} luck.${fall ? '' : NEXT[verdict]}`;
  }

  // ---------- The line ----------
  const HEIGHT = 120;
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

<section class="card" aria-label="Your rating">
  <h2>Your rating</h2>
  {#if story && (account || story.verdict !== 'early')}
    <p class="now"><strong>{(under?.r ?? story.now).toLocaleString('en-GB', { useGrouping: false })}</strong> <span class="muted">{under ? day(under.t) : nameOf(story)}</span></p>
    {#if story.verdict !== 'early'}
      <!-- svelte-ignore a11y_no_static_element_interactions -->
      <div class="chart" bind:clientWidth={width} onpointermove={point} onpointerdown={point} onpointerleave={() => (at = null)}>
        {#if chart}
          <svg {width} height={HEIGHT} role="img" aria-label={`On ${nameOf(story)}, your rating went from ${story.then} in ${month(story.since)} to ${story.now}. Luck alone would keep it between ${story.then - story.luck} and ${story.then + story.luck}.`}>
            <rect x="0" y={chart.top} {width} height={chart.bottom - chart.top} />
            <polyline points={chart.points.map((p) => `${p.x},${p.y}`).join(' ')} />
            {#if under}<line x1={under.x} x2={under.x} y1="0" y2={HEIGHT} />{/if}
            {#each [under ?? chart.points.at(-1)!] as p (p.t)}<circle cx={p.x} cy={p.y} r="4.5" />{/each}
          </svg>
        {/if}
      </div>
      <p class="ends muted"><span>{month(story.since)}</span><span class="key">Grey: what luck can do</span></p>
    {/if}
    <p class="verdict" data-testid="rating-verdict"><strong>{said(story)}</strong></p>
    <p class="muted">{because(story)}</p>
    {#if story.fall}
      <p class="muted">You’re {story.fall.by} below your best, of {day(story.fall.at)}. {story.fall.by <= 1.2 * story.fall.half ? 'That is an ordinary dip: somewhere' : 'Somewhere'} in any 100 games, half of all players fall {story.fall.half} or more from their best, and one in ten falls {story.fall.tenth}.</p>
    {/if}
    {#if stories && stories.length > 1}
      <ul>
        {#each stories.filter((s) => s !== story) as s (nameOf(s))}
          <li><button type="button" onclick={() => { chosen = nameOf(s); at = null; }}>{nameOf(s)} {s.now}<span class="muted">{said(s)}</span></button></li>
        {/each}
      </ul>
    {/if}
  {:else if !account}
    <p class="muted">Link your Lichess or chess.com account above, and your rating there shows whether you’re getting better, or only having a good week. Games you play here don’t change it.</p>
  {:else if failed}
    <p class="muted">Your desktop couldn’t work this out. Open the Player Profile again to retry.</p>
  {:else}
    {#if rating}<p class="now"><strong>{rating}</strong> <span class="muted">{SITE_NAME[account.site]}</span></p>{/if}
    {#if stories && !fetching}<p class="muted">Your desktop has no rated games of yours yet. They arrive by themselves when you open the app.</p>{/if}
  {/if}
  {#if fetching}<p class="muted" role="status">Your desktop is fetching your games of the past year. This follows along.</p>{/if}
</section>

<style>
  .card { min-width: 0; margin: 0; padding: 0; background: none; border: 0; border-radius: 0; overflow-wrap: anywhere; }
  h2 { font-size: 1.25rem; line-height: 1.2; font-weight: 680; letter-spacing: -.036em; margin: 0; padding: 0 0 10px; border-bottom: 1px solid var(--text); }
  p { margin: 8px 0 0; }
  .muted { font-size: .9rem; line-height: 1.4; }
  .now strong { font-size: 2rem; line-height: 1.1; letter-spacing: -.045em; font-variant-numeric: tabular-nums; }
  .chart { margin-top: 8px; height: 120px; touch-action: pan-y; }
  svg { display: block; }
  rect { fill: color-mix(in srgb, var(--text) 9%, transparent); }
  polyline { fill: none; stroke: var(--text); stroke-width: 2; stroke-linejoin: round; }
  line { stroke: var(--muted); stroke-width: 1; }
  circle { fill: var(--accent); stroke: var(--bg); stroke-width: 2; }
  .ends { display: flex; justify-content: space-between; gap: 12px; margin-top: 4px; font-size: .8125rem; }
  .key::before { content: ''; display: inline-block; width: 12px; height: 12px; margin-right: 6px; vertical-align: -1px; background: color-mix(in srgb, var(--text) 9%, transparent); }
  .verdict { margin-top: 12px; }
  .verdict strong { font-size: 1.15rem; letter-spacing: -.025em; }
  .verdict + p { margin-top: 4px; }
  .now .muted { margin-left: 4px; }
  ul { margin: 10px 0 0; padding: 0; list-style: none; border-top: 1px solid var(--line); }
  li { border-bottom: 1px solid var(--line); }
  button { min-height: var(--tap); background: none; border: 0; border-radius: 0; padding: 0; color: var(--text); font-size: 1rem; }
  li button { display: flex; align-items: center; justify-content: space-between; gap: 12px; width: 100%; text-align: left; font-weight: 570; }
</style>
