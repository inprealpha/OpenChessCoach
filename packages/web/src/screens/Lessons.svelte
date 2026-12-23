<script lang="ts">
  // The Lessons (ADR 0012): the Player's next Lesson first, then the four tracks, each by level in
  // the course order, with each Lesson's progress from the Player Profile. Nothing is locked: the
  // next Lesson only says where to go next. With about sixty Lessons, links at the top jump to a track.
  import { SIDE_NAMES } from '@chess-coach/shared/chess';
  import { decisionsMade, HABITS, LEVEL_NAMES, suggestNext, TRACK_NAMES, type CatalogueItem, type Suggestion } from '@chess-coach/shared/content/course';
  import { bandFor, BANDS, COURSE_LEVELS, TRACKS, type Track } from '@chess-coach/shared/content/lessons';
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
    if (band !== 'beginner' && HABITS.has(l.id)) return `${s.why === 'first' ? 'Start here. ' : ''}This is most of what sets stronger players apart.`;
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

  // Remember the exact card on this history entry. Back restores both the
  // router's scroll position and the next stop for the keyboard. A fresh
  // track link still starts at its heading.
  function rememberCard(event: MouseEvent): void {
    if (event.defaultPrevented || event.button || event.metaKey || event.altKey || event.shiftKey || event.ctrlKey) return;
    history.replaceState({ ...history.state, lessonCard: (event.currentTarget as HTMLAnchorElement).id }, '');
  }

  $effect(() => {
    const track = router.route.query.track;
    const id = history.state?.lessonCard;
    const card = typeof id === 'string' ? document.getElementById(id) : null;
    if (card?.matches('.item')) card.focus({ preventScroll: true });
    else if (track && (TRACKS as readonly string[]).includes(track)) jump(track as Track);
  });
</script>

<section class="screen lessons">
  <h1>Lessons</h1>
  <p class="muted intro">
    From your first moves to the end of intermediate level, in four tracks. Open any Lesson at any time. In each one you choose moves, the Engine grades each choice and the app
    explains it.
  </p>

  <div class="top">
    <section class="next" aria-labelledby="next-heading">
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
        <a class="button" href={`#/lesson/${s.id}`}>{suggestion.why === 'unfinished' ? 'Resume' : 'Start'} {s.name}</a>
      {:else}
        <p>You have done every Lesson. Go over any of them again, or practise with <a href="#/puzzles">Puzzles</a>.</p>
      {/if}
    </section>

    <nav class="jump" aria-label="Tracks">
      <ul>
        {#each tracks as t (t.track)}
          <li>
            <a href={`#/lessons?track=${t.track}`} onclick={(e) => { e.preventDefault(); jump(t.track); }}>
              <strong>{t.name}</strong>
              <span class="muted small">{t.items.length ? `${completeIn(t.items)} of ${t.items.length} complete` : 'No Lessons yet'}</span>
            </a>
          </li>
        {/each}
      </ul>
    </nav>
  </div>

  {#each tracks as t (t.track)}
    <section class="track" aria-labelledby={`track-${t.track}`}>
      <h2 id={`track-${t.track}`} tabindex="-1">{t.name}</h2>
      <p class="muted">{t.text}</p>
      {#each t.levels as g (g.level)}
        <h3>{LEVEL_NAMES[g.level]}</h3>
        <ul class="list" aria-label={`${t.name}, ${LEVEL_NAMES[g.level]}`}>
          {#each g.items as l (l.id)}
            {@const st = status(l)}
            <li>
              <a class="item" id={`lesson-${l.id}`} href={`#/lesson/${l.id}`} onclick={rememberCard} aria-label={`${l.name}: ${st}`} aria-describedby={l.goal ? `goal-${l.id}` : undefined}>
                <strong>{l.name}</strong>
                {#if l.goal}<span class="goal" id={`goal-${l.id}`}>{l.goal}</span>{/if}
                <span class="foot">
                  <span class="muted small about">{about(l)}</span>
                  {#if l.kind === 'opening'}<span class="muted small side" aria-hidden="true">{SIDE_NAMES[l.side]}</span>{/if}
                  <span class="progress" class:visually-hidden={st === 'Not started'} class:complete={st === 'Complete'} class:started={st !== 'Complete' && st !== 'Not started'} data-lesson={l.id}>{st}</span>
                </span>
              </a>
            </li>
          {/each}
        </ul>
      {:else}
        <p class="muted">No Lessons in this track yet.</p>
      {/each}
    </section>
  {/each}
</section>

<style>
  .lessons { max-width: 1140px; }
  h1, h2, h3, p, ul { margin: 0; }
  h1, h2, h3 { letter-spacing: -.04em; line-height: 1.15; font-weight: 720; }
  h1 { font-size: clamp(25px, 6.1vw, 32px); }
  .intro { max-width: 46rem; margin-top: 6px; line-height: 1.4; }
  .small { font-size: 14px; }

  /* The next Lesson, then the tracks: beside it on a wide screen, under it otherwise. */
  .top { display: grid; grid-template-columns: minmax(0, 1fr); gap: 20px clamp(28px, 4vw, 60px); margin: 22px 0 0; }
  .next { display: flex; flex-direction: column; align-items: flex-start; gap: 7px; border-top: 2px solid var(--text); padding-top: 12px; }
  .next h2 { font: 500 11.5px var(--mono); text-transform: uppercase; letter-spacing: .06em; color: var(--muted); }
  .next h3 { font-size: clamp(24px, 2.6vw, 32px); font-weight: 750; line-height: 1.08; }
  .next .why { font-weight: 620; }
  .button {
    display: flex; align-items: center; min-height: var(--tap); margin-top: 6px; padding: 6px 18px;
    background: var(--primary); color: var(--primary-text); border-radius: 13px; text-decoration: none; font-weight: 645; line-height: 1.15; letter-spacing: -.02em;
  }
  .button:hover { opacity: .87; }

  .jump ul { list-style: none; padding: 0; display: grid; border-top: 2px solid var(--text); }
  .jump li { border-bottom: 1px solid var(--line); }
  .jump a {
    display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 0 12px; min-height: var(--tap); padding: 11px 0;
    color: var(--text); text-decoration: none; font-size: 16px; line-height: 1.3;
  }
  .jump strong { font-weight: 670; letter-spacing: -.02em; }
  .jump span { white-space: nowrap; font-variant-numeric: tabular-nums; }
  @media (hover: hover) { .jump a:hover, .item:hover strong { color: var(--accent); } }

  .track { margin-top: 40px; }
  .track > h2 { font-size: 23px; padding-bottom: 9px; border-bottom: 2px solid var(--text); scroll-margin-top: calc(var(--app-head) + 12px); }
  /* Focused by a jump link so the keyboard carries on from the track: a quiet ring, none after a click. */
  .track > h2:focus-visible { outline: 2px solid var(--accent); outline-offset: 3px; border-radius: 4px; }
  .track > h2:focus:not(:focus-visible) { outline: none; }
  .track > p { margin-top: 9px; line-height: 1.4; }
  .track > h3 { margin-top: 22px; padding-bottom: 7px; font: 500 11.5px var(--mono); text-transform: uppercase; letter-spacing: .06em; color: var(--muted); border-bottom: 1px solid var(--line); }
  .list { list-style: none; padding: 0; display: grid; }
  .list li { border-bottom: 1px solid var(--line); }
  .item { display: flex; flex-direction: column; gap: 3px; height: 100%; padding: 12px 0; text-decoration: none; color: var(--text); }
  .item strong { font-size: 17px; font-weight: 690; letter-spacing: -.025em; line-height: 1.2; }
  /* The goal in short: the Lesson's intro shows it whole. */
  .goal { font-size: 15px; line-height: 1.35; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; line-clamp: 2; overflow: hidden; }
  /* How long the Lesson is and how far the Player got, on one line under the goal. */
  .foot { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: baseline; gap: 0 10px; margin-top: auto; padding-top: 2px; }
  .progress { font-size: 14px; font-weight: 600; color: var(--muted); }
  .progress.started { color: var(--text); }
  .progress.complete { color: var(--accent); }
  .progress.complete::before { content: '✓ '; }

  /* A phone lists the names, one line each: sixty goals make a page of fourteen screens, and the
     Lesson's own page has its goal whole. */
  .side { display: none; }
  @media (max-width: 699px) {
    .goal, .about { display: none; }
    .item { flex-direction: row; align-items: center; justify-content: space-between; gap: 12px; min-height: var(--tap); padding: 9px 0; }
    .item strong { font-size: 16px; font-weight: 640; }
    .foot { flex-wrap: nowrap; margin: 0; padding: 0; white-space: nowrap; }
    .side { display: inline; }
    .track { margin-top: 34px; }
    .track > h3 { margin-top: 18px; }
  }

  @media (min-width: 700px) { .list { grid-template-columns: repeat(2, minmax(0, 1fr)); column-gap: clamp(28px, 4vw, 60px); } }
  @media (min-width: 900px) { .top { grid-template-columns: minmax(0, 1fr) minmax(330px, 38%); } }
</style>
