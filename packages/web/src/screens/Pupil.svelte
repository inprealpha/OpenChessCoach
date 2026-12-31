<script lang="ts">
  // The Player teaches a pupil one thing they go by when they play, in their own words. It does exactly that, and shows where
  // that goes wrong. They put it right a few times, and it has learnt it (shared/pupil.ts).
  import { tick } from 'svelte';
  import { otherSide, turnOf } from '@chess-coach/shared/chess';
  import { PUT_RIGHT, type Pupil, type PupilPlace } from '@chess-coach/shared/pupil';
  import Board from '../components/Board.svelte';
  import BoardBar from '../components/BoardBar.svelte';
  import Mast from '../components/Mast.svelte';
  import MoveRow from '../components/MoveRow.svelte';
  import StepButtons from '../components/StepButtons.svelte';
  import { ApiError, api } from '../lib/api.svelte.ts';
  import { ARROW_LOOK, type ArrowKind, type BoardArrow } from '../lib/arrows.ts';
  import { Line } from '../lib/game.svelte.ts';
  import { narrow } from '../lib/narrow.svelte.ts';
  import { router } from '../lib/router.svelte.ts';
  import { stepLine } from '../lib/variation.svelte.ts';
  import { whatIsLeft } from '../lib/wrong-try.ts';

  /** Undefined until the desktop says. Null: nothing taught yet, or they want to teach something else. */
  let pupil = $state.raw<Pupil | null>();
  let text = $state('');
  let teaching = $state(false);
  let problem = $state('');
  let flipped = $state(false);
  let panel = $state<HTMLElement>();

  const contentShown = router.loadsLater();
  $effect(() => {
    if (pupil !== undefined || api.state === 'offline') contentShown();
  });
  $effect(() => {
    if (api.state !== 'online' || pupil !== undefined) return;
    void api.request('pupil.now', {}).then((now) => show(now), () => show(null));
  });

  /** Only a Coach it was tried with can pass on what they say. */
  const canTell = $derived(api.coachReady && !!api.coach.pupil);
  const whyNot = $derived(api.coach.provider === 'claude' && api.coach.state !== 'ready' ? api.coach.reason : undefined);
  /** To tap: an empty box with a grey example in it was taken for one filled in. */
  const EXAMPLES = ['Castle as soon as you can', 'Don’t bring your queen out early', 'Give check whenever you can'];

  const learnt = $derived(!!pupil && !pupil.wrong);
  /** How often they may still put something right. */
  const left = $derived(pupil ? PUT_RIGHT + 1 - pupil.said.length : 0);

  type Which = 'wrong' | 'helped' | 'again';
  const NAMES: Record<Which, string> = { again: 'The last one again', wrong: 'Where it goes wrong', helped: 'Where it helps' };
  let which = $state<Which>('wrong');
  const placeOf = (p: Pupil, w: Which): PupilPlace | undefined => (w === 'again' ? p.again?.place : p[w]);
  const places = $derived(pupil ? (['again', 'wrong', 'helped'] as const).filter((w) => placeOf(pupil!, w)) : []);
  const place = $derived(pupil ? placeOf(pupil, which) : undefined);
  const line = new Line();
  /** So much of the Engine's line shows what the move comes to. */
  const REPLIES = 5;

  function put(w: Which): void {
    which = w;
    const at = pupil && placeOf(pupil, w);
    if (!at) return line.reset();
    line.reset(at.fen, w === 'again' && pupil!.again!.went === 'well' ? [pupil!.again!.uci] : [at.bad.move.uci, ...at.bad.replies.slice(0, REPLIES)]);
    line.goTo(0);
  }

  function show(now: Pupil | null): void {
    pupil = now;
    put(now?.wrong ? 'wrong' : now?.again ? 'again' : 'helped');
  }

  const arrow = (uci: string, kind: ArrowKind): BoardArrow => ({ from: uci.slice(0, 2), to: uci.slice(2, 4), kind, label: `Arrow ${uci.slice(0, 2)} to ${uci.slice(2, 4)} (${ARROW_LOOK[kind].legend})` });
  const arrows = $derived.by(() => {
    if (!place || line.cursor > 0) return [];
    if (which === 'again' && pupil!.again!.went === 'well') return [arrow(pupil!.again!.uci, 'played')];
    return [arrow(place.good.uci, 'alt'), arrow(place.bad.move.uci, 'wrong')];
  });

  async function tell(): Promise<void> {
    if (!text.trim() || teaching) return;
    teaching = true;
    problem = '';
    try {
      show(await api.request('pupil.tell', { text, said: pupil?.said ?? [] }));
      text = '';
      await tick();
      panel?.scrollTo({ top: 0 });
    } catch (err) {
      problem = err instanceof ApiError ? err.message : 'That didn’t work. Try again.';
      // Another device may have told it something, or the answer got lost on its way here.
      const now = pupil && (await api.request('pupil.now', {}).catch(() => undefined));
      if (now && now.said.join('\n') !== pupil!.said.join('\n')) show(now);
    } finally {
      teaching = false;
    }
  }

  function afresh(): void {
    show(null);
    problem = '';
  }

  const times = (n: number) => `${n} ${n === 1 ? 'mistake' : 'mistakes'}`;
</script>

<section class="screen board-screen">
  <Mast title="Your pupil" back={{ href: '#/lessons', text: 'Lessons', label: 'Back to the Lessons' }} onflip={() => (flipped = !flipped)} />
  <div class="board-layout">
    {#if pupil || !narrow.on}
      <div class="board-col">
        <BoardBar onflip={() => (flipped = !flipped)} onstep={place ? (to) => stepLine(line, to) : undefined} />
        <Board fen={line.fen} orientation={flipped ? otherSide(turnOf(line.startFen)) : turnOf(line.startFen)} movable="none" lastMove={line.lastMove} {arrows} label="The pupil’s board" />
      </div>
    {/if}
    <section class="side panel" aria-label="Your pupil">
      <div class="panel-body" bind:this={panel}>
        {#if api.state === 'offline'}
          <p>Your pupil needs your desktop, which can’t be reached.</p>
        {:else if pupil === null}
          <h2>Test a rule you play by</h2>
          <p>Your pupil is a beginner that does exactly what you say. Give it one rule. It tries that in 1,000 positions and in your own games, and you see where it helps and where it goes wrong.</p>
          {#if canTell}
            <div class="examples" role="group" aria-label="Rules to try">
              {#each EXAMPLES as rule (rule)}<button type="button" class="secondary" disabled={teaching} onclick={() => { text = rule; void tell(); }}>{rule}</button>{/each}
            </div>
          {/if}
        {:else if pupil}
          <div role="status">
            {#if learnt}<h2>{pupil.said.length > 1 || pupil.score.caused ? 'Your pupil has learnt it' : pupil.score.saved ? 'Nothing goes wrong with that' : 'That makes no difference'}</h2>
            {:else}<h2 class="says">“{pupil.understood}”</h2>{/if}
            {#if learnt && pupil.said.length === 1 && !pupil.score.saved && !pupil.score.caused}<p>Your pupil plays like that already, or it hardly ever comes up.</p>{/if}
            {#if pupil.missing}<p>{pupil.missing}</p>{/if}
          </div>
          {#if pupil.score.saved + pupil.score.caused > 0}
            <p class="muted">In 1,000 positions your rule saves it {times(pupil.score.saved)} and leads to {pupil.score.caused}.{pupil.said.length > 1 ? ` As you first said it: ${pupil.first.saved} and ${pupil.first.caused}.` : ''}</p>
          {/if}
          {#if learnt && pupil.said.length > 1}
            <p class="muted">What you taught it:</p>
            <ol>{#each pupil.said as said, i (i)}<li>{said}</li>{/each}</ol>
          {/if}
          {#if place}
            {@const { bad, good } = place}
            {#if which === 'again' && pupil.again?.went === 'well'}
              <p>Now it plays <strong>{pupil.again.san}</strong> here, and that is fine.</p>
            {:else}
              <p>
                {#if which === 'wrong' && place.game}In <a href={`#/review/${place.game.id}?view=score&ply=${place.game.ply}`}>your game against {place.game.against}</a> you played {good.san} here. By your rule it is <strong>{bad.move.san}</strong>.
                {:else if which === 'wrong'}Without your rule it plays {good.san} here. With it, <strong>{bad.move.san}</strong>.
                {:else if which === 'helped'}Without your rule it plays {bad.move.san} here. With it, <strong>{good.san}</strong>.
                {:else if pupil.again?.went === 'same'}It still plays <strong>{bad.move.san}</strong> here.
                {:else}Now it plays <strong>{pupil.again?.san}</strong> here, which goes wrong too. This is what happened before.{/if}
              </p>
              <p>{whatIsLeft(bad.move, bad.replies, {})}</p>
              <MoveRow name={which === 'helped' ? 'Before' : 'It plays'} label="What happens" moves={line.moves} current={line.cursor - 1} onpick={(i) => line.goTo(i + 1)} />
            {/if}
          {/if}
          {#if places.length > 1}
            <div class="places" role="group" aria-label="On the board">
              {#each places as w (w)}<button type="button" class="secondary" aria-pressed={which === w} onclick={() => put(w)}>{NAMES[w]}</button>{/each}
            </div>
          {/if}
          {#if !learnt && canTell}
            <p class="muted">{left === 1 ? 'You can put it right once more.' : `You can put it right ${left} times.`} <button type="button" class="link" disabled={teaching} onclick={afresh}>Try another rule</button></p>
          {/if}
        {/if}
      </div>
      {#if pupil !== undefined && api.state !== 'offline'}
        <div class="foot">
          {#if problem}<p role="alert">{problem}</p>{/if}
          {#if !canTell}
            <p class="cant">{#if whyNot}{whyNot}{:else}Your pupil only understands you with Claude as your Coach. You can choose it in <a href="#/settings">Settings</a>.{/if}</p>
          {:else if learnt}
            <div class="action-bar">
              {#if narrow.on && place}<StepButtons onfirst={() => stepLine(line, 'first')} onprevious={() => stepLine(line, 'previous')} onnext={() => stepLine(line, 'next')} onlast={() => stepLine(line, 'last')} />{/if}
              <button type="button" class="primary" onclick={afresh}>Try another rule</button>
            </div>
          {:else}
            <form onsubmit={(e) => { e.preventDefault(); void tell(); }}>
              <label for="tell">{teaching ? 'Your pupil is trying it out. This can take half a minute.' : pupil ? 'What should it do here instead?' : 'Or say a rule of your own'}</label>
              <div class="row">
                <input id="tell" bind:value={text} maxlength="300" autocomplete="off" disabled={teaching} placeholder={pupil ? 'Not when…' : 'Always… or never…'} />
                <button type="submit" class="primary" disabled={teaching || !text.trim()}>{pupil ? 'Tell it' : 'Try it'}</button>
              </div>
            </form>
          {/if}
        </div>
      {/if}
    </section>
  </div>
</section>

<style>
  h2 { margin: 0; font-size: var(--type-lead); font-weight: var(--weight-heavy); letter-spacing: var(--space-tightest); line-height: 1.12; text-wrap: balance; }
  h2.says { font-size: var(--type-18); line-height: 1.25; letter-spacing: var(--space-text); }
  p { margin: 0; line-height: 1.4; }
  .muted { font-size: var(--type-14); }
  ol { display: grid; gap: 4px; margin: 0; padding-left: 1.3em; line-height: 1.36; }
  .places { display: flex; flex-wrap: wrap; gap: 8px; }
  .places button { min-height: var(--tap); }
  .places button[aria-pressed='true'] { background: var(--primary); color: var(--primary-text); border-color: var(--primary); }
  .examples { display: flex; flex-wrap: wrap; gap: 8px; }
  .examples button { min-height: var(--tap); }
  .foot .cant { padding-bottom: 8px; }
  .foot { flex: none; border-top: 1px solid var(--line); }
  .foot p { padding: 8px var(--panel-pad, 0.75rem) 0; }
  form { display: grid; grid-template-columns: minmax(0, 1fr); gap: 6px; padding: 8px var(--panel-pad, 0.75rem); }
  label { font-size: var(--type-14); font-weight: var(--weight-strong); }
  .row { display: flex; flex-wrap: wrap; gap: 8px; }
  input { flex: 1 1 7rem; min-width: 0; min-height: var(--tap); font-size: var(--type-16); }
  .row button { flex: none; min-height: var(--tap); }
  .link { padding: 0; border: 0; background: none; min-height: var(--tap); color: var(--accent); font-size: inherit; font-weight: var(--weight-strong); }
  /* Under the board there is room for a few lines: what went wrong comes first. */
  @media (max-width: 820px) {
    h2.says { font-size: var(--type-16); }
    .panel-body { gap: 6px; }
    form { gap: 2px; padding-block: 4px; }
  }
</style>
