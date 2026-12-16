<script lang="ts">
  import { onDestroy, onMount, tick } from 'svelte';
  import { moveLabel, otherSide, SIDE_NAMES, type Side } from '@chess-coach/shared/chess';
  import type { PracticeQuestion } from '@chess-coach/shared/coach/types';
  import { suggestNext } from '@chess-coach/shared/content/course';
  import Piece from '../components/Piece.svelte';
  import Icon from '../score/Icon.svelte';
  import { api } from '../lib/api.svelte.ts';
  import { clueDue } from '../lib/clue-practice.ts';
  import { lessonCatalogue } from '../lib/content.ts';
  import { lessonProgress } from '../lib/lesson-progress.svelte.ts';
  import { profile } from '../lib/profile.svelte.ts';
  import { Visit } from '../lib/visit.svelte.ts';
  import { offer, readRecord } from '../reply/practice.ts';
  import { label, type Match, type Choice, type Prompt } from '../reasoning/positions.ts';
  import { dateOf, due, onDayChange, readRecord as savedQuestion, today, unfinished } from '../reasoning/practice.ts';
  import TestMyReasoning from '../reasoning/TestMyReasoning.svelte';

  let { findInGame, currentDecision, onreview }: {
    currentDecision?: () => { choice: Choice; opening: string; side: Side; san: string; fen: string } | undefined;
    findInGame?: (q: PracticeQuestion) => Match & { opening: string } | undefined;
    onreview?: () => void;
  } = $props();

  const progress = lessonProgress();
  const suggestion = $derived(suggestNext(lessonCatalogue, progress.list, profile.player));
  const play = new Visit<{ choice?: Choice; initial?: Prompt; fromSaved?: boolean; fresh?: PracticeQuestion }>('practice');
  const game = $derived(play.shown);
  let saved = $state.raw<{ question: PracticeQuestion; since: number; due: boolean; resume: boolean; current: () => Promise<boolean> }>();
  let revisit = $state(false);
  let clue = $state(clueDue());
  let skip = $state(false);
  // Reserve the space while reading local practice. A generic invitation
  // could otherwise be tapped just before the saved question replaces it.
  let loaded = $state(false);
  let checking = $state(false);
  let list = $state<HTMLElement>();
  let version = 0;

  // An explicit trip from Review favours a move actually made there. At
  // other times, lead with the question the Player chose to keep. Don't
  // open a practice position or consume a return until the Player opts in.
  const match = $derived(!skip && saved ? findInGame?.(saved.question) : undefined);
  const here = $derived(!skip && !match ? currentDecision?.() : undefined);
  const focus = $derived(skip ? null : here ? 'here' : match || saved?.due || saved?.resume ? 'question' : revisit ? 'reply' : clue ? 'clue' : null);

  async function refresh() {
    if (game) return;
    const read = ++version;
    const [why, reply] = await Promise.all([
      api.openPractice('reasoning').catch(() => undefined), api.openPractice().catch(() => undefined),
    ]);
    if (version !== read) return;
    const question = savedQuestion(why?.data);
    const history = readRecord(reply?.data);
    saved = question && why && {
      question: question.question, since: question.since,
      due: !!due(question, today()).length, resume: !!unfinished(question), current: why.current,
    };
    revisit = !!history && !!offer(history, Date.now(), () => 0)?.followUp;
    clue = clueDue();
    loaded = true;
  }

  onMount(() => onDayChange(refresh));
  onDestroy(() => { version++; });

  $effect(() => {
    void api.pairingResets;
    if (game) return;
    // Coming back from a game question may follow a correction or a
    // deletion. A Forward gesture must not redisplay the old invitation.
    play.forget();
    void refresh();
  });

  async function tryQuestion() {
    if (!saved || checking || (!match && !saved.due && !saved.resume)) return;
    checking = true;
    const position = match;
    const read = version;
    const same = await saved.current().catch(() => false);
    checking = false;
    if (read !== version) return;
    if (!same || position !== match || skip) await refresh();
    else play.open(position ? { choice: position.choice, initial: position.initial, fromSaved: true } : { fresh: saved.question });
  }

  async function skipOffer() {
    skip = true;
    await tick();
    list?.querySelector('a')?.focus();
  }

  const entries = $derived([
    { href: '#/lessons', role: 'rook', title: 'Lessons', text: 'Study a theme, opening or endgame.' },
    { href: '#/puzzles', role: 'knight', title: 'Puzzles', text: 'Find a move in a real game.' },
    {
      href: '#/test-my-reasoning', role: 'king', title: 'Test my reasoning',
      text: saved?.resume ? 'Resume your unfinished board.' : saved?.due ? 'Try it now on a fresh board.' : saved
        ? 'Open the question you saved here.' : here ? 'Try other games or see your record.' : 'Test an assumption or see your record.',
    },
    {
      href: '#/read-the-reply', role: 'pawn', title: 'Read the reply',
      text: revisit ? 'Try an earlier idea on a fresh board.' : 'Decide if a check will be mate.',
    },
    { href: '#/opening-switch', role: 'queen', title: 'Opening switch', text: 'Try an opening against two replies.' },
    { href: '#/same-move', role: 'bishop', title: 'Would you still play it?', text: 'Choose twice. Then try the defence.' },
    { href: '#/change-one-clue', role: 'pawn', title: 'Change one clue', text: clue ? 'Time to try a new pair.' : 'Spot when the same move works.' },
    { href: '#/plan', role: 'queen', title: 'Test a plan', text: 'Play both sides of an idea.' },
    { href: '#/move-order', role: 'king', title: 'Move order', text: 'Which plan can you interrupt?' },
  ] as const);
</script>

<svelte:window onfocus={refresh} onpageshow={e => { if (e.persisted) void refresh(); }} />
<svelte:document onvisibilitychange={() => { if (!document.hidden) void refresh(); }} />

{#if game}
  <TestMyReasoning {...game} onback={onreview} onlearn={() => play.close()} />
{:else}
  <section class="screen learn">
    <div class="lead">
      <header>
        <h1>{onreview ? 'Practice' : 'Learn'}</h1>
        {#if match || here}<small>{match?.opening ?? here?.opening}</small>{/if}
      </header>
      {#if focus}
        <section class="invitation" style:visibility={loaded ? undefined : 'hidden'} aria-label="Suggested practice">
          {#if here}
            <small>From this game</small>
            <h2>After {moveLabel(here.fen, here.san)}</h2>
            {#if here.san.endsWith('+')}
              <p>What did you count on when you gave check?<br />Try it from {SIDE_NAMES[otherSide(here.side)]}’s side.</p>
            {:else}
              <p>What if {SIDE_NAMES[otherSide(here.side)]} takes? See whether you could take back right away.</p>
            {/if}
          {:else if focus === 'question' && saved}
            <small>Your saved question</small>
            <h2>{label(saved.question)}</h2>
            {#if match}
              {@const p = match.initial}
              <p>{p.question === 'take' ? SIDE_NAMES[otherSide(p.side)] + ' captured with' : SIDE_NAMES[p.side] + ' was in check after'}
                <strong>{moveLabel(p.last.fenBefore, p.last.san)}</strong>.<br />
                This try won’t change your practice record.</p>
            {:else if saved.resume}
              <p>You opened a board without answering. Finish it here as a resumed try.</p>
            {:else}
              <p>You saved this on {dateOf(saved.since)}. Try a fresh position before seeing how the game continued.</p>
            {/if}
          {:else if focus === 'reply'}
            <small>Read the reply</small>
            <h2>Can you see a way out?</h2>
            <p>You tried this idea with help. Predict the reply in a different game before seeing a hint.</p>
          {:else}
            <small>Change one clue</small>
            <h2>Would you make the same move?</h2>
            <p>Last time you compared two positions. See if you can spot the difference in a new pair.</p>
          {/if}
          <div class="actions">
            {#if here}
              <button class="start" onclick={() => here && play.open({ choice: here.choice })}>Test a reply <Icon name="arrow" /></button>
            {:else if match}
              <button class="start" disabled={checking} onclick={tryQuestion}>Play as {SIDE_NAMES[match.initial.side]} <Icon name="arrow" /></button>
            {:else if focus === 'question'}
              <button class="start" disabled={checking} onclick={tryQuestion}>{saved?.resume ? 'Resume this board' : 'Try a fresh board'} <Icon name="arrow" /></button>
            {:else if focus === 'reply'}
              <a class="start" href="#/read-the-reply">Try a new position <Icon name="arrow" /></a>
            {:else}
              <a class="start" href="#/change-one-clue">Compare positions <Icon name="arrow" /></a>
            {/if}
            <button class="skip" onclick={skipOffer}>Skip</button>
          </div>
        </section>
      {/if}
      {#if suggestion}
        <a class="next" class:minor={focus !== null} href={`#/lesson/${suggestion.lesson.id}`}
          aria-labelledby="lesson-name" title="Your next Lesson">
          <span>Your next Lesson:<b id="lesson-name">{suggestion.lesson.name}</b></span>
          <Icon name="right" size={19} />
        </a>
      {:else if !focus}
        <p class="done">You have done every Lesson. Choose a position to practise or revisit a favourite.</p>
      {/if}
    </div>
    <nav aria-label="Learn" bind:this={list}>
      <h2>All activities</h2>
      <ul>
        {#each entries as e (e.href)}
          <li>
            <a class="entry" href={e.href}>
              <span class="piece"><Piece role={e.role} /></span>
              <div>
                <h3>{e.title}</h3>
                <span class="muted">{e.text}</span>
              </div>
              <Icon name="right" size={19} />
            </a>
          </li>
        {/each}
      </ul>
    </nav>
  </section>
{/if}

<style>
  .learn { max-width: 640px; padding: 10px clamp(14px, 4.1vw, 28px) 22px; }
  h1, h2, h3, p, ul { margin: 0; }
  header, .actions, .start, .entry, .next { display: flex; align-items: center; }
  header { justify-content: space-between; gap: 12px; padding: 0 0 10px; border-bottom: 2px solid var(--text); }
  h1, h2, h3, b { font-weight: 725; line-height: 1.16; letter-spacing: -.04em; }
  h1 { font-size: 27px; }
  h2 { font-size: 23px; }
  small, .next span { color: var(--muted); font: 500 11px/1.4 var(--mono); letter-spacing: .075em; text-transform: uppercase; }
  header small { text-align: right; overflow-wrap: anywhere; }
  .invitation { padding: 13px 0 16px; }
  .invitation small { display: block; margin-bottom: 2px; }
  p { font-size: 15px; line-height: 1.34; margin: 7px 0 18px; }
  .done { padding: 11px 0; }
  .actions { gap: 14px; flex-wrap: wrap; }
  .start, .skip { min-height: var(--tap); padding: 8px 14px; font-size: 15px; }
  .start { gap: 9px; text-decoration: none; background: var(--primary); color: var(--primary-text); border-radius: 7px; font-weight: 610; }
  .skip { color: var(--muted); text-decoration: underline; text-underline-offset: 3px; background: none; font-weight: 490; }
  .entry, .next { color: var(--text); text-decoration: none; gap: 12px; }
  .entry:hover, .next:hover, .skip:hover { color: var(--accent); }
  .start:hover { background: var(--accent); color: var(--accent-text); }
  .next { padding: 15px 0; justify-content: space-between; }
  .next b { display: block; font-family: Inter, system-ui, sans-serif; font-size: 22px; text-transform: none; margin-top: 4px; color: var(--text); }
  .next:hover b { color: inherit; }
  .minor { display: none; }
  nav > h2 { display: none; }
  ul { list-style: none; padding: 0; border-top: 1px solid var(--text); }
  li { border-bottom: 1px solid var(--line); }
  .entry { min-height: 58px; padding: 7px 0; }
  .piece { width: 32px; flex: none; aspect-ratio: 1; }
  .entry div { flex: 1; }
  h3 { font-size: 17px; letter-spacing: -.034em; margin-bottom: 2px; }
  .muted { display: block; font-size: 14px; line-height: 1.26; }
  @media (min-width: 865px) {
    .learn { display: grid; grid-template-columns: 2fr 3fr; gap: min(4.6vw, 58px); max-width: 1072px; padding-top: clamp(18px, 4.5vh, 42px); }
    h1 { font-size: 32px; }
    header { min-height: 50px; }
    h2 { font-size: clamp(25px, 2.35vw, 31px); }
    p { font-size: 17px; margin: 14px 0 18px; }
    .invitation { padding: 24px 0 28px; }
    .invitation small { margin-bottom: 10px; }
    .start, .skip { font-size: 16px; min-height: 46px; }
    .minor { display: flex; border-top: 1px solid var(--line); }
    .next b { font-size: 26px; margin-top: 7px; }
    .minor b { font-size: 19px; max-width: 25ch; }
    nav > h2 { display: flex; align-items: center; height: 48px; padding-bottom: 6px; font-size: 21px; }
    ul { border-top-width: 2px; }
    .entry { min-height: clamp(59px, 8.27vh, 72px); }
    h3 { font-size: 19px; }
    .muted { font-size: 16px; }
  }
</style>
