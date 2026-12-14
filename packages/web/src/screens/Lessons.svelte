<script lang="ts">
  // The Lessons (ADR 0012): the Player's next Lesson first, then the four tracks, each by level in
  // the course order, with each Lesson's progress from the Player Profile. Nothing is locked: the
  // next Lesson only says where to go next. With about sixty Lessons, links at the top jump to a track.
  import { SIDE_NAMES } from '@chess-coach/shared/chess';
  import { decisionsMade, LEVEL_NAMES, suggestNext, TRACK_NAMES, type CatalogueItem, type Suggestion } from '@chess-coach/shared/content/course';
  import { bandFor, BANDS, COURSE_LEVELS, TRACKS, type Track } from '@chess-coach/shared/content/lessons';
  import StudyIcon from '../components/StudyIcon.svelte';
  import { lessonCatalogue } from '../lib/content.ts';
  import { lessonProgress, lessonStatus } from '../lib/lesson-progress.svelte.ts';
  import { profile } from '../lib/profile.svelte.ts';
  import { router } from '../lib/router.svelte.ts';

  const progress = lessonProgress();
  /** The Player's band: their level, or the band of their linked rating (ADR 0012). */
  const band = $derived(bandFor(profile.player.level, profile.player.rating));
  const suggestion = $derived(suggestNext(lessonCatalogue, progress.list, profile.player));
  /** A Player who chose a higher level but whose linked rating is under 1400: the beginner Lessons come first for them. */
  const ratedBeginner = $derived(band === 'beginner' && profile.player.level !== 'beginner' && profile.player.rating !== null);
  const SITE_NAME = { lichess: 'Lichess', chesscom: 'chess.com' };
  const ratedOn = $derived(profile.profile?.ratingSource ? SITE_NAME[profile.profile.ratingSource.site] : 'the site you linked');

  const tracks = TRACKS.map((track) => {
    const items = lessonCatalogue.filter((l) => l.track === track);
    return {
      track,
      ...TRACK_NAMES[track],
      items,
      levels: COURSE_LEVELS.map((lv) => ({ level: lv, items: items.filter((l) => l.level === lv) })).filter((g) => g.items.length),
    };
  });

  const status = (l: CatalogueItem) => lessonStatus(progress.list, l.id, l.decisions);
  const completeIn = (items: CatalogueItem[]) => items.filter((l) => progress.list.some((p) => p.lessonId === l.id && p.completed)).length;

  /**
   * "Opening code C54 · as White · 7 decisions": an opening's code and colour, then how many choices
   * the Lesson asks for, unless the Player has started it and the status says "2 of 7 decisions".
   */
  function about(l: CatalogueItem): string {
    const opening = l.kind === 'opening' ? [l.eco && `Opening code ${l.eco}`, `as ${SIDE_NAMES[l.side]}`].filter(Boolean) : [];
    const started = progress.list.some((p) => p.lessonId === l.id && !p.completed);
    return [...opening, ...(started ? [] : [`${l.decisions} decisions`])].join(' · ');
  }

  /** One line on why this Lesson comes next. */
  function because(s: Suggestion): string {
    const { lesson: l } = s;
    if (s.why === 'unfinished') {
      const p = progress.list.find((x) => x.lessonId === l.id);
      return `You started this Lesson and have made ${decisionsMade(p?.step ?? 0, l.decisions)} of its ${l.decisions} decisions.`;
    }
    if (s.why === 'first') return band !== 'beginner' && l.level !== 'beginner' ? 'Start here. At your level you can skip the beginner Lessons.' : 'Start here.';
    if (s.why === 'ready') return 'You have done the Lessons it builds on.';
    return 'It comes next in the order of the Lessons.';
  }

  /** Brings a track's heading into view and gives it the focus, so the keyboard carries on from there. */
  function jump(track: Track): void {
    const heading = document.getElementById(`track-${track}`);
    heading?.scrollIntoView({ block: 'start' });
    heading?.focus({ preventScroll: true });
  }

  // A link with a track (`#/lessons?track=endgames`) opens at that track.
  $effect(() => {
    const track = router.route.query.track;
    if (track && (TRACKS as readonly string[]).includes(track)) jump(track as Track);
  });
</script>

<section class="screen">
  <h1>Lessons</h1>
  <p class="muted intro">Choose any Lesson. The Engine grades your moves and the Coach explains each choice.</p>

  <div class="top">
    <section class="card next" aria-labelledby="next-heading">
      <h2 id="next-heading">Your next Lesson</h2>
      {#if suggestion}
        {@const s = suggestion.lesson}
        <h3>{s.name}</h3>
        <p class="muted small">{TRACK_NAMES[s.track].name} · {LEVEL_NAMES[s.level]}{s.kind === 'opening' ? ` · ${about(s)}` : ''}</p>
        {#if s.goal}<p>{s.goal}</p>{/if}
        <p class="why">{because(suggestion)}</p>
        {#if ratedBeginner && s.level === 'beginner' && suggestion.why !== 'unfinished'}
          <p class="small">Your rating on {ratedOn} is {BANDS.beginner.label}, so the beginner Lessons come first.</p>
        {/if}
        <a class="button" href={`#/lesson/${s.id}`}>{suggestion.why === 'unfinished' ? 'Resume' : 'Start'} {s.name}<StudyIcon name="arrow" size={19} /></a>
      {:else}
        <p>You have done every Lesson. Go over any of them again, or practise with <a href="#/puzzles">Puzzles</a>.</p>
      {/if}
    </section>

    <nav class="card jump" aria-label="Tracks">
      <ul>
        {#each tracks as t (t.track)}
          <li>
            <a href={`#/lessons?track=${t.track}`} onclick={(e) => { e.preventDefault(); jump(t.track); }}>
              <strong>{t.name}</strong>
              <span class="muted small">{t.items.length ? `${completeIn(t.items)} of ${t.items.length} complete` : 'No Lessons yet'}</span>
              <StudyIcon name="right" size={20} />
            </a>
          </li>
        {/each}
      </ul>
    </nav>
  </div>

  {#each tracks as t (t.track)}
    <section class="track" aria-labelledby={`track-${t.track}`}>
      <div class="track-intro">
        <h2 id={`track-${t.track}`} tabindex="-1">{t.name}</h2>
        <p class="muted">{t.text}</p>
      </div>
      <div>
        {#each t.levels as g (g.level)}
          <h3>{LEVEL_NAMES[g.level]}</h3>
          <ul class="card list" aria-label={`${t.name}, ${LEVEL_NAMES[g.level]}`}>
            {#each g.items as l (l.id)}
              {@const st = status(l)}
              <li>
                <a class="item" href={`#/lesson/${l.id}`} aria-label={`${l.name}: ${st}`}>
                  <strong>{l.name}</strong>
                  {#if l.goal}<span class="goal">{l.goal}</span>{/if}
                  <span class="foot">
                    <span class="muted small">{about(l)}</span>
                    <span class="progress" class:complete={st === 'Complete'} class:started={st !== 'Complete' && st !== 'Not started'} data-lesson={l.id}>{st}</span>
                  </span>
                </a>
              </li>
            {/each}
          </ul>
        {:else}
          <p class="muted">No Lessons in this track yet.</p>
        {/each}
      </div>
    </section>
  {/each}
</section>

<style>
  .intro { max-width: 44rem; margin-top: -0.4rem; }
  .small { font-size: 0.875rem; }
  h2 { margin: 0 0 0.3rem; }
  h3 { font-size: 1rem; margin: 1.5rem 0 0.5rem; }
  h3:first-child { margin-top: 0; }

  /* The next Lesson, then the tracks: beside it on a wide screen, under it otherwise. */
  .top { display: grid; gap: 1.25rem; margin-block: 1.5rem 2rem; }
  @media (min-width: 900px) { .top { grid-template-columns: minmax(0, 1.6fr) minmax(18rem, 1fr); } }
  .next {
    display: flex; flex-direction: column; align-items: flex-start; gap: 0.5rem;
    padding: clamp(1.25rem, 3vw, 2rem);
    background: var(--felt); border: none; color: white;
  }
  .next h2 { font-size: 0.775rem; letter-spacing: 0.1em; text-transform: uppercase; color: var(--cream); margin: 0; }
  .next h3 { font: bold clamp(1.8rem, 3.3vw, 2.5rem)/1.1 var(--title); letter-spacing: -0.02em; margin: 0; }
  .next p { margin: 0; }
  .next .muted { color: #cfe4d9; }
  .next .why { font-size: 0.9rem; }
  .next a { color: var(--cream); --focus: var(--cream); }
  .next .button {
    gap: 0.65rem; background: var(--cream); color: var(--rail); border-radius: var(--control); margin-top: 0.65rem;
    padding: 0.65rem 1rem; text-decoration: none; font-weight: 700;
  }
  .next .button:hover { background: #fff2dc; }

  ul { list-style: none; margin: 0; padding: 0; }
  .jump { padding: 0.3rem 1.25rem; }
  .jump ul { height: 100%; display: grid; grid-template-rows: repeat(4, 1fr); }
  li + li { border-top: var(--hair) solid var(--line); }
  .jump a {
    display: grid; grid-template-columns: 1fr auto; align-content: center; gap: 0.1rem 0.6rem;
    height: 100%; padding-block: 0.85rem; color: var(--text); text-decoration: none; min-height: var(--tap);
  }
  .jump a :global(svg) { grid-column: 2; grid-row: 1 / 3; align-self: center; color: var(--accent); }
  .jump a:hover strong, .item:hover strong { text-decoration: underline; text-decoration-thickness: 1px; color: var(--accent); }

  .track { padding-top: 1.75rem; margin-top: 2rem; border-top: 1px solid var(--line); display: grid; align-items: start; gap: 1.25rem; }
  @media (min-width: 800px) {
    .track { grid-template-columns: minmax(0, 1fr) minmax(0, 2.1fr); gap: 2.5rem; }
    .track-intro { position: sticky; top: 1rem; }
  }
  .track h2 { font: bold 2rem/1.1 var(--title); letter-spacing: -0.02em; scroll-margin-top: 1rem; }
  .track h2:focus-visible { outline: 2px solid var(--accent); outline-offset: 3px; border-radius: 4px; }
  .track h2:focus:not(:focus-visible) { outline: none; }
  .track p { margin: 0; }
  .list { padding: 0 1.25rem; }
  .item { display: grid; gap: 0.25rem; padding-block: 1.1rem; text-decoration: none; color: var(--text); }
  .item strong { font-size: 1.075rem; }
  .goal { font-size: 0.95rem; }
  .foot { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: baseline; gap: 0 0.6rem; padding-top: 0.2rem; }
  .progress { font-size: 0.85rem; font-weight: 600; color: var(--muted); }
  .progress.started, .progress.complete { color: var(--accent); }
  .progress.complete::before { content: '✓ '; }
  @media (max-width: 899px) {
    .jump ul { grid-template-columns: 1fr 1fr; grid-template-rows: 1fr 1fr; column-gap: 1.25rem; }
    .jump li:nth-child(2) { border-top: none; }
  }
  @media (max-width: 600px) {
    .top { margin-block: 1rem 1.25rem; gap: 1rem; }
    .next { gap: 0.4rem; }
    .next h3 { font-size: 1.65rem; }
    .jump { padding-inline: 1rem; }
    .jump ul { grid-template-columns: 1fr; grid-template-rows: auto; }
    .jump li:nth-child(2) { border-top: var(--hair) solid var(--line); }
    .jump a { padding-block: 0.6rem; }
    .track { margin-top: 1.5rem; padding-top: 1.5rem; }
    .track h2 { font-size: 1.65rem; }
    .list { padding-inline: 1rem; }
  }
</style>
