<script lang="ts">
  // Puzzles from the Lessons' openings, Themes and endgames, picked near the Player's level. A wrong move is shown as wrong
  // and the Player retries; every finished Puzzle is recorded in the Player Profile. Once finished, the solution is
  // written out and can be stepped through, and the Puzzles the Player missed can be tried again. The Player picks what
  // to practise: every Lesson mixed, one Lesson's Puzzles, or the knight forks or free pieces alone, grouped by track, each with this
  // device's progress; above them stand the ideas they missed in their own games. A finished Puzzle that turned on
  // such an idea names it and says what it attacked, so that the Player learns what to look for. Once they know knight
  // forks or free pieces, some of those Puzzles tempt with one that fails, and say why. Where the app has no such words,
  // the Coach says why the first move works.
  // A finished Puzzle's board is free: a move on it starts a variation, which Back to the Puzzle drops.
  // Stuck, the Player gets a Hint first, as in a Lesson: the Coach's nudge from the Engine's line, naming no move, and
  // only then Show the solution.
  import { tick, untrack } from 'svelte';
  import { moveLabel, otherSide, outcomeOf, playUci, SIDE_NAMES, turnOf, type PlayedMove } from '@chess-coach/shared/chess';
  import { TRACK_NAMES } from '@chess-coach/shared/content/course';
  import { TRACKS } from '@chess-coach/shared/content/lessons';
  import { ideaShown, IDEA_PUZZLES, whyItFails } from '@chess-coach/shared/content/idea-puzzles';
  import { LEVEL_PUZZLE_RATING, pickPuzzles, type PuzzleData } from '@chess-coach/shared/content/puzzles';
  import { PER_DAY } from '@chess-coach/shared/second-chance';
  import type { PlayerPicture } from '@chess-coach/shared/player-picture';
  import Board from '../components/Board.svelte';
  import BoardBar from '../components/BoardBar.svelte';
  import AskDock from '../components/AskDock.svelte';
  import CoachPanel from '../components/CoachPanel.svelte';
  import MoveRow from '../components/MoveRow.svelte';
  import PlanStepDone from '../components/PlanStepDone.svelte';
  import Icon from '../score/Icon.svelte';
  import Mast from '../components/Mast.svelte';
  import VariationBar from '../components/VariationBar.svelte';
  import { api } from '../lib/api.svelte.ts';
  import { CoachThread, type WhyAsk } from '../lib/coach.svelte.ts';
  import { hintFor, mateIfTakenBack } from '../lib/hint.ts';
  import { showWords } from '../lib/large-text.ts';
  import { loadPuzzles } from '../lib/content.ts';
  import { loadContent } from '../lib/load-content.svelte.ts';
  import { Line } from '../lib/game.svelte.ts';
  import { titleFrom } from '../lib/page-title.svelte.ts';
  import { attackArrows } from '../lib/arrows.ts';
  import { arrivedByChoosing, markChosen } from '../lib/puzzle-choice.ts';
  import { chanceLink } from '../lib/starts.ts';
  import { enoughSaid, missedIdeas, nextFrom, puzzleSet, puzzleSets, SAFE_MOVES } from '../lib/puzzle-sets.ts';
  import { keptPlan } from '../lib/plan.svelte.ts';
  import { profile } from '../lib/profile.svelte.ts';
  import { store } from '../lib/storage.ts';
  import { keepSoFar, offerAgain, savePuzzleProgress, soFar, syncPuzzleProgress } from '../lib/puzzle-progress.ts';
  import { askAbout } from '../lib/ask.ts';
  import { gradeForCoach } from '../lib/engine/engine.svelte.ts';
  import { whatFollows } from '../lib/other-move.ts';
  import { whyNotThePuzzleMove } from '../lib/puzzle-reason.ts';
  import { askInPlay, LOOKING, type InPlay } from '../lib/in-play.ts';
  import { landIfLost } from '../lib/screen-focus.ts';
  import { narrow } from '../lib/narrow.svelte.ts';
  import { router } from '../lib/router.svelte.ts';
  import { toYou } from '../lib/to-you.ts';
  import { stepLine, Variation, type Step } from '../lib/variation.svelte.ts';
  let { opening }: { opening?: string | undefined } = $props();

  let all = $state.raw<readonly PuzzleData[]>([]);
  let puzzle = $state<PuzzleData | null>(null);
  let index = $state(1);
  let mistakes = $state(0);
  /** A Hint was given in this Puzzle: it isn't solved without help, and can be tried again. */
  let helped = false;
  let status = $state<'loading' | 'solving' | 'solved' | 'shown' | 'empty'>('loading');
  let feedback = $state('');
  /** Why the last wrong move fails, once the Engine has looked: it stays while the Player tries again. */
  let reason = $state('');
  let verdict = $state<HTMLElement>();
  /** Counts up whenever the Player goes on, so a reason that comes late is dropped. */
  let looks = 0;
  /** Why the Puzzle's first move works, from the Coach. Kept back until the Puzzle is over. */
  let whyFirst: InPlay | undefined;
  let coachs = $state<{ waiting: boolean; words?: string }>({ waiting: false });
  let busy = $state(false);
  /** Puzzles this device finished without solving them first time on their own, so they can be tried again. */
  let missed = $state.raw<string[]>([]);
  /** Puzzles this device finished, solved or not. */
  let done = $state.raw<string[]>([]);
  /** The position the Coach's arrows belong to: they show only while the board is on it. */
  let explained = $state<string | null>(null);
  /** The choice of what to practise, opened to pick another set. */
  let choosing = $state(false);
  let summary = $state<HTMLElement | undefined>();
  /** The step of the Puzzle the Hint was given at: the button then reads Show the solution, until the next move to find. */
  let hintedAt = $state<number | null>(null);
  /** Finished since the screen opened. After a day's five the Player hears once that it is enough: a page that stopped them would be in the way of whoever came for more. */
  let sitting = $state(0);
  const enough = $derived((status === 'solved' || status === 'shown') && sitting === PER_DAY);
  const line = new Line();
  const coach = new CoachThread();
  /** The Player's own moves from a position of the finished Puzzle; its solution never changes. */
  const variation = new Variation();

  /** The set these are from. A link to a Lesson without Puzzles, or to none, gets every Lesson's. */
  const set = $derived.by(() => {
    const named = puzzleSet(opening);
    return all.length && named && !all.some(named.has) ? undefined : named;
  });
  const setName = $derived(set?.name);
  const solver = $derived(puzzle ? otherSide(turnOf(puzzle.fen)) : 'white');
  /** The Player turned the board: it then shows the solver's side at the top. */
  let flipped = $state(false);
  /** This screen's Puzzles: a set's, or all of them. */
  const mine = $derived(set ? all.filter(set.has) : all);
  const pool = $derived(mine.map((p) => p.id));
  const here = $derived(progressOn(pool));
  // Every Lesson's Puzzles, whatever Lesson the address names.
  titleFrom(() => (opening && all.length && !set ? 'Puzzles' : null));
  const finished = $derived(status === 'solved' || status === 'shown');
  const boardFen = $derived(variation.active ? variation.fen : line.fen);
  const shownLast = $derived(variation.active ? variation.line.lastMove : line.lastMove);
  /** The Hint was given for the move to find now: the next press shows the solution. */
  const hinted = $derived(hintedAt === index);
  /**
   * The Ask box names the move a Why Question asks about: the Puzzle's answer as played on the board (the solution's
   * move, or another mate the Player found), or the variation's move shown. Shorter on a phone, so it fits.
   */
  const asked = $derived(variation.active ? variation.line.lastMove : line.moves[1]);
  const askPlaceholder = $derived(askAbout(asked, narrow.on));
  /** On a phone the Ask box opens over the words, and the board stays. */
  let asking = $state(false);

  /** What the Player can practise: every Lesson mixed, then each set that has Puzzles, with this device's progress on them. */
  const mixed = $derived({ id: '', name: 'Mixed', ...progressOn(all.map((p) => p.id)) });
  const sets = $derived(
    puzzleSets
      .map((s) => ({ id: s.id, name: s.name, track: s.lesson.track, ...progressOn(all.filter(s.has).map((p) => p.id)) }))
      .filter((s) => s.count > 0),
  );
  /** The sets by the Lessons' tracks, as the Lessons screen shows them; a track with no Puzzles is left out. */
  const groups = $derived(TRACKS.map((track) => ({ track, label: TRACK_NAMES[track].name, sets: sets.filter((s) => s.track === track) })).filter((g) => g.sets.length));

  /** What the Player missed in their own games. Asked for once they look at the choice: it makes the desktop look through games. */
  let fromGames = $state.raw<ReturnType<typeof missedIdeas>>([]);
  let missedAt = $state.raw<PlayerPicture['ideasAgain']>({});
  const practised = $derived((Object.keys(IDEA_PUZZLES) as (keyof typeof IDEA_PUZZLES)[]).find((idea) => IDEA_PUZZLES[idea] === set?.id));
  /** Where they missed what this set practises, to play again now that they have seen one. */
  // Settled as the Puzzle ends: a link that changes a moment later is another one by the time a finger lands.
  const ownOne = $derived(finished && practised && untrack(() => missedAt[practised]));
  $effect(() => {
    if (api.state !== 'online') return;
    void api.request('play.picture', {}).then(({ ideas, ideasAgain }) => { fromGames = missedIdeas(ideas); missedAt = ideasAgain; }, () => {});
  });

  /** Among the knight forks, a Puzzle whose fork fails is about that fork, whatever its answer is. Free pieces too. */
  const failsHere = $derived(set?.someFail && puzzle ? whyItFails(puzzle) : null);
  /** The named idea a finished Puzzle turned on. */
  const shown = $derived(finished && puzzle && !failsHere ? ideaShown(puzzle) : null);
  const more = $derived(finished && failsHere ? set : shown && puzzleSet(IDEA_PUZZLES[shown.idea]));
  /** Its arrows belong to the position right after the Puzzle's first move. */
  const ideaArrows = $derived(shown && !variation.active && line.cursor === 2 ? attackArrows(shown.attacks) : []);

  /**
   * The Player's progress on some Puzzles. Missed counts only Puzzles that are done: tried again, a missed Puzzle is
   * neither until it is finished again. Ids the Puzzle data no longer has count for nothing.
   */
  function progressOn(ids: readonly string[]): { count: number; done: string[]; missed: string[] } {
    const doneOnes = done.filter((id) => ids.includes(id));
    return { count: ids.length, done: doneOnes, missed: missed.filter((id) => doneOnes.includes(id)) };
  }

  /** "2 of 25 done": how far the Player got in a set they have begun. Of all the Puzzles there are, five looked like nothing. */
  const doneIn = (set: { count: number; done: string[] }): string => (set.count === all.length ? `${set.done.length} done` : `${set.done.length} of ${set.count} done`);

  function begun(set: { count: number; done: string[]; missed: string[] }): string {
    return set.done.length ? `${doneIn(set)}${set.missed.length ? ` (${set.missed.length} to try again)` : ''}` : '';
  }

  /**
   * Each set is a link to its own address, so the choice survives a reload and the back button, and only following
   * one changes the set. The new set's screen puts focus back on the choice; the set already shown just closes it.
   */
  function choose(e: MouseEvent, id: string): void {
    if (id === (opening ?? '')) {
      e.preventDefault();
      choosing = false;
      summary?.focus();
      return;
    }
    markChosen(id);
  }

  /** The sets lie over the board, as a menu does, and leave as one. */
  function escape(e: KeyboardEvent): void {
    if (e.key !== 'Escape' || !choosing) return;
    choosing = false;
    summary?.focus();
  }

  const contentShown = router.loadsLater();
  $effect(() => {
    if (status !== 'loading' || loading.failed) contentShown();
  });

  const loading = loadContent(start);

  async function start(): Promise<void> {
    all = (await loadPuzzles()).puzzles;
    if (arrivedByChoosing(opening ?? '')) {
      await tick();
      summary?.focus();
    }
    await nextPuzzle();
  }

  async function readProgress(): Promise<void> {
    done = (await store.get<string[]>('puzzlesDone')) ?? [];
    missed = (await store.get<string[]>('puzzlesMissed')) ?? [];
  }

  // Puzzles done on another device count here too. The one on the board stays.
  $effect(() => {
    void api.changes;
    void syncPuzzleProgress().then(readProgress);
  });

  async function nextPuzzle(): Promise<void> {
    flipped = false;
    await readProgress();
    const target = profile.profile?.rating ?? LEVEL_PUZZLE_RATING[profile.profile?.level ?? 'beginner'];
    const { from, someFail } = nextFrom(set, mine, done, missed);
    const [p] = pickPuzzles(from, target, { exclude: new Set(done), count: 1 });
    coach.reset();
    variation.leave();
    explained = null;
    hintedAt = null;
    feedback = '';
    forgetReason();
    whyFirst = undefined;
    coachs = { waiting: false };
    mistakes = 0;
    if (!p) {
      puzzle = null;
      status = 'empty';
      await landIfLost();
      return;
    }
    puzzle = p;
    ({ mistakes, helped } = await soFar(p.id));
    line.reset(p.fen);
    status = 'solving';
    if (someFail) feedback = set!.someFail!;
    busy = true;
    await landIfLost();
    await pause(500);
    line.play(p.moves[0] as string);
    index = 1;
    busy = false;
  }

  function pause(ms: number): Promise<void> {
    return new Promise((r) => setTimeout(r, ms));
  }

  async function onmove(uci: string): Promise<void> {
    if (!puzzle || status !== 'solving' || busy) return;
    const expected = puzzle.moves[index] as string;
    const played = playUci(line.fen, uci);
    if (!played) return;
    const isLast = index === puzzle.moves.length - 1;
    // Any mating move solves the last step, as on Lichess.
    const correct = played.uci === expected || (isLast && outcomeOf(played.fenAfter)?.reason === 'checkmate');
    line.play(uci);
    forgetReason();
    if (!correct) {
      mistakes++;
      void keepSoFar(puzzle.id, { mistakes, helped });
      void explain(played);
      feedback = `${played.san} is not the move. Try again.`;
      void showWords(() => verdict);
      busy = true;
      await pause(600);
      line.takeBack();
      busy = false;
      return;
    }
    feedback = 'Correct!';
    if (isLast) {
      await finish(true);
      return;
    }
    askWhyFirst();
    busy = true;
    await pause(400);
    line.play(puzzle.moves[index + 1] as string);
    index += 2;
    busy = false;
    feedback = 'Correct! Keep going.';
    if (index >= puzzle.moves.length) await finish(true);
  }

  function forgetReason(): void {
    looks++;
    reason = '';
  }

  /** Says why a wrong move fails, naming neither the Puzzle's move nor what it wins. */
  async function explain({ fenBefore, uci, fenAfter }: PlayedMove): Promise<void> {
    const look = looks;
    if (index === 1 && uci === puzzle!.fails?.[0]) {
      reason = toYou(whyItFails(puzzle!)!, solver);
      void showWords(() => verdict);
      return;
    }
    const solution = playUci(fenBefore, puzzle!.moves[index]!)!.san;
    try {
      const g = await gradeForCoach(1, fenBefore, uci, fenAfter);
      const { pv, further } = await whatFollows(g);
      if (look !== looks) return;
      reason = toYou(whyNotThePuzzleMove(g, pv, further, solution), g.side);
      void showWords(() => verdict);
    } catch {
      // Without an Engine the Player knows that it isn't the move, as before.
    }
  }

  /** What a finished Puzzle says by itself: why the move that tempts fails, or the idea it turned on. */
  const appSays = (p: PuzzleData): string => whyItFails(p) ?? ideaShown(p)?.says ?? '';

  /**
   * Has the Coach write why the first move works, as soon as it is found, so that it is there at the end. Not where the app
   * says it, nor for a mate: the board shows that, and the Coach's sentence only told the moves again.
   */
  function askWhyFirst(): void {
    if (whyFirst || !puzzle || appSays(puzzle) || puzzle.themes.includes('mate')) return;
    const { fenBefore, uci } = line.moves[1]!;
    whyFirst = askInPlay({ job: 'try', fen: fenBefore, recentMoves: [], playerSide: solver, moveUci: uci });
  }

  async function sayWhyFirst(): Promise<void> {
    if (!api.coachReady) return;
    askWhyFirst();
    if (!whyFirst) return;
    const look = looks;
    coachs = { waiting: true };
    const words = await whyFirst.inTime();
    if (look !== looks) return;
    coachs = { waiting: false, ...(words ? { words } : {}) };
    void showWords(() => verdict);
  }

  async function finish(found: boolean): Promise<void> {
    if (!puzzle) return;
    status = found ? 'solved' : 'shown';
    // Its last move can look like a mere trade.
    const last = line.moves.at(-1)!;
    const mate = last.san.includes('x') && mateIfTakenBack({ ...last, to: last.uci.slice(2, 4) });
    reason = toYou(appSays(puzzle), solver);
    if (mate && !failsHere) reason = `If ${SIDE_NAMES[otherSide(solver)]} takes back, ${mate.replace('#', '')} is checkmate.`;
    if (!reason) void sayWhyFirst();
    sitting++;
    feedback = found ? (mistakes ? `Solved after ${mistakes} wrong ${mistakes === 1 ? 'try' : 'tries'}.` : helped ? 'Solved with a Hint.' : 'Solved without a wrong move.') : 'The solution is on the board.';
    void showWords(() => verdict);
    const attempt = { puzzleId: puzzle.id, opening: puzzle.lessonId, solved: found && mistakes === 0 && !helped, mistakes };
    ({ done, missed } = await savePuzzleProgress(attempt));
    await syncPuzzleProgress();
    await keptPlan.look();
  }

  /** A nudge towards the move to find, from the Puzzle's own line. Pressed again for the same move, it shows the solution. */
  async function hint(): Promise<void> {
    if (!puzzle || status !== 'solving' || busy) return;
    if (hinted) {
      await showSolution();
      return;
    }
    hintedAt = index;
    helped = true;
    void keepSoFar(puzzle.id, { mistakes, helped });
    forgetReason();
    // It belongs to this decision and disappears with it, leaving the solution's moves in view.
    feedback = hintFor(line.fen, puzzle.moves.slice(index));
    void showWords(() => verdict);
  }

  async function showSolution(): Promise<void> {
    if (!puzzle) return;
    forgetReason();
    busy = true;
    await landIfLost();
    while (index < puzzle.moves.length) {
      line.play(puzzle.moves[index] as string);
      index++;
      await pause(400);
    }
    busy = false;
    await finish(false);
  }

  /** Lets the Puzzles in `ids` be picked again, then shows the next one. */
  async function tryAgain(ids: readonly string[]): Promise<void> {
    await offerAgain(ids);
    status = 'loading';
    await nextPuzzle();
  }

  /**
   * A move on a finished Puzzle's board: the solution's own next move steps to it; any other starts a
   * variation from the position shown, or carries on the one shown.
   */
  function explore(uci: string): void {
    const to = variation.gameStep(uci, line.moves, line.cursor);
    if (to !== null) {
      variation.leave();
      line.goTo(to);
    } else variation.play(uci, { cursor: line.cursor, fen: line.fen });
  }

  /** Steps through the variation while the board shows one, otherwise through the Puzzle, whose first position is the one the Player was set. */
  function step(where: Step): void {
    if (variation.active) stepLine(variation.line, where);
    else stepLine(line, where, 1);
  }

  /** A move of the solution picked in its list: the board leaves any variation for it. */
  function showSolutionMove(cursor: number): void {
    variation.leave();
    line.goTo(cursor);
  }

  /** The Player's own variation, or the answer as the board shows it: the solution's move, or another mate the Player found on the last move. */
  function whyAbout(): WhyAsk | undefined {
    // A Puzzle shows no Winning Chances bar, so the Coach quotes none.
    const about = { playerSide: solver, hideWinningChances: true };
    if (variation.active) return { ...variation.question(line.moves), ...about };
    const [setup, answer] = line.moves;
    return setup && answer && { fen: setup.fenAfter, recentMoves: [setup.san], moveUci: answer.uci, ...about, ...(coachs.words ? { shown: coachs.words } : {}), label: `Why is ${answer.san} the answer?` };
  }

  async function why(question: string): Promise<void> {
    const about = whyAbout();
    if (!puzzle || !about) return;
    // The answer is about the Puzzle's position: show it, so the Coach's arrows start on its pieces.
    if (!variation.active) line.goTo(1);
    explained = variation.active ? variation.fen : line.fen;
    await coach.why(about, question);
  }
</script>

<svelte:window onkeydown={escape} onpointerdown={(e) => { if (choosing && !(e.target as Element).closest('.picker')) choosing = false; }} />

{#snippet picker()}
  <!-- Links, not a select: an arrow key on a closed select changes it, and the set would change under the Player. -->
  <div class="picker">
    <details bind:open={choosing}>
      <summary bind:this={summary} aria-describedby="puzzle-progress">Choose what to practise</summary>
      <nav aria-label="Puzzles to practise">
        {#snippet item(one: { id: string; name: string }, note: string)}
          <li>
            <a href={one.id ? `#/puzzles/${one.id}` : '#/puzzles'} aria-current={one.id === (set?.id ?? '') ? 'page' : undefined} onclick={(e) => choose(e, one.id)}>
              <span>{one.name}</span> <span class="muted small">{note}</span>
            </a>
          </li>
        {/snippet}
        <ul class="sets">{@render item(mixed, begun(mixed))}{@render item(SAFE_MOVES, 'Keep your pieces safe')}</ul>
        {#if fromGames.length}
          <h2>From your games</h2>
          <ul class="sets" aria-label="From your games">
            {#each fromGames as m (m.id)}{@render item(m, `you missed ${m.missed} of ${m.of}`)}{/each}
          </ul>
        {/if}
        {#each choosing ? groups : [] as g (g.track)}
          <h2>{g.label}</h2>
          <ul class="sets" aria-label={g.label}>
            {#each g.sets as s (s.id)}{@render item(s, begun(s))}{/each}
          </ul>
        {/each}
      </nav>
    </details>
    <!-- The set's name is the screen's: here only screen readers need it. On a phone, where the count is too wide for
         what the choice leaves, the count to try again goes under it, within the same row. -->
    <p id="puzzle-progress" class="muted small">
      <span class="set-name">{setName ?? 'Mixed'}:</span> <span class="phrase">{here.done.length ? doneIn(here) : `${here.count} Puzzles`}{here.missed.length ? '' : '.'}</span>{here.missed.length ? ' ' : ''}{#if here.missed.length}<span class="phrase">({here.missed.length} to try again).</span>{/if}
    </p>
  </div>
{/snippet}

<section class="screen board-screen puzzles">
  <Mast title={setName ? (narrow.on ? setName : `${setName} Puzzles`) : 'Puzzles'} name={setName ? `${setName} Puzzles` : undefined} back={set && !set.someFail ? { href: `#/lesson/${set.lesson.id}`, text: 'Lesson' } : { href: '#/', text: 'Menu', label: 'Main menu' }}
    onflip={puzzle && status !== 'empty' && status !== 'loading' ? () => (flipped = !flipped) : undefined}>
    {#snippet line()}{#if puzzle && status !== 'empty'}<p class="head-line">{narrow.on && setName ? 'Puzzles · ' : ''}Rated {puzzle.rating}</p>{/if}{/snippet}
    {#snippet tools()}{#if finished && variation.active}<VariationBar place="header" back="Undo" label="Back to the Puzzle" onback={() => variation.leave()} />{/if}{#if !narrow.on && all.length}{@render picker()}{/if}{/snippet}
  </Mast>
  {#if all.length}
    {#if opening && !set}
      <p role="note">There are no Puzzles for {puzzleSet(opening)?.name ?? 'that link'}, so these are mixed.</p>
    {/if}
    {#if narrow.on}{@render picker()}{/if}
  {/if}
  {#if loading.failed}
    <p role="alert">Puzzles couldn’t load. We’ll try again when your desktop reconnects.</p>
    <button type="button" onclick={loading.retry}>Retry</button>
  {:else if status === 'loading'}
    <p class="muted">Loading Puzzles…</p>
  {:else if status === 'empty'}
    <section class="card" aria-label="No more Puzzles">
      <p>You have done every {setName ? `${setName} ` : ''}Puzzle.</p>
      <div class="row">
        {#if here.missed.length}
          <button type="button" onclick={() => tryAgain(here.missed)}>Try {here.missed.length} of them again</button>
        {/if}
        <button type="button" class="secondary" onclick={() => tryAgain(pool)}>Start {setName ? 'these' : 'all the'} Puzzles again</button>
      </div>
      <p>
        {#if set}<a href="#/puzzles">Mixed Puzzles</a>{:else}<a href="#/lessons">Lessons</a>{/if}
      </p>
    </section>
  {:else if puzzle}
    <div class="board-layout" class:attacks-shown={ideaArrows.length > 0 && explained !== boardFen}>
      <div class="board-col">
        <BoardBar onflip={() => (flipped = !flipped)} onstep={finished ? step : undefined} />
        <div class="board-and-bar">
        <Board
          fen={boardFen}
          orientation={flipped ? otherSide(solver) : solver}
          movable={busy ? 'none' : finished ? 'both' : status === 'solving' ? solver : 'none'}
          lastMove={shownLast}
          arrows={explained === boardFen ? coach.arrows : ideaArrows}
          highlights={explained === boardFen ? coach.highlights : []}
          gradeMark={variation.active ? variation.mark : undefined}
          onmove={finished ? explore : onmove}
          refusal="One moment: the moves are being played."
          label="Puzzle board"
        />
        </div>
      </div>
      <div class="side panel">
        {#if finished && variation.active}<VariationBar place="panel" back="Back to the Puzzle" onback={() => variation.leave()} />{/if}
        <div class="panel-body" hidden={narrow.on && asking && finished}>
          <section aria-label="Puzzle" data-puzzle-id={puzzle.id} class:coachs={coachs.waiting || coachs.words}>
            {#if finished}
              <div class="rows">
                <MoveRow name="Best" label="Solution" best moves={line.moves.slice(1)} current={variation.active ? undefined : line.cursor - 2} onpick={(i) => showSolutionMove(i + 2)} />
                {#if variation.active}
                  <MoveRow name="Yours" label="Your variation" kind="Variation move" moves={variation.line.moves} grades={variation.grades} current={variation.line.cursor - 1} onpick={(i) => variation.line.goTo(i + 1)} />
                {/if}
              </div>
            {/if}
            {#if !finished}<p class="lead">Find the best move for {SIDE_NAMES[solver]}.</p>{/if}
            <div bind:this={verdict}>
              <div class="verdict">
                <p role="status" aria-live="polite" class:lead={finished} class:error={feedback.includes('not the move')}>{feedback} {#if narrow.on && finished && keptPlan.justDone}<PlanStepDone beside />{:else if enough}<strong class="enough">{enoughSaid(narrow.on)}</strong>{/if}</p>
                {#if enough || (narrow.on && keptPlan.justDone)}
                  <!-- One link less for once: on a phone there is room for one of the two. -->
                {:else if ownOne}
                  <a href={chanceLink(ownOne)}>Find one you missed in your own game</a>
                {:else if more}
                  <a href={more === set ? `#/lesson/${more.lesson.id}` : `#/puzzles/${more.id}`}>{more === set ? 'Read the Lesson' : `More ${more.name.toLowerCase()}`}</a>
                {/if}
              </div>
              <p role="status" aria-live="polite" class="reason" class:muted={coachs.waiting}>{coachs.waiting ? LOOKING : coachs.words ?? reason}</p>
              {#if finished && !narrow.on}<PlanStepDone goesOn />{/if}
            </div>
          </section>
          {#if finished && !narrow.on}<div class="talk"><CoachPanel thread={coach} standalone /></div>{/if}
          <p class="muted small credit">From a real game in the Lichess puzzle database (CC0).</p>
        </div>
        {#if finished}
          <AskDock thread={coach} onwhy={why} {whyAbout} about={asked ? moveLabel(asked.fenBefore, asked.san) : 'this position'} placeholder={askPlaceholder}
            onstep={step} next={{ text: 'Next Puzzle', short: 'Next', go: nextPuzzle }} bind:asking />
        {:else}
          <!-- The Hint, with no Ask box: the answer is still to find. -->
          <div class="action-bar">
            <button type="button" class="hint" onclick={hint} disabled={busy}><Icon name="bulb" /> {hinted ? 'Show the solution' : 'Hint'}</button>
          </div>
        {/if}
      </div>
    </div>
  {/if}
</section>

<style>
  /* On a phone the set picker sits above the board: the board gives it room, and the panel keeps the task and the Hint. */
  .puzzles { --panel-room: 11.5rem; }
  .rows { margin-inline: calc(-1 * var(--panel-pad)); padding-inline: var(--panel-pad); border-bottom: 1px solid var(--text); margin-bottom: 0.7rem; }
  .lead { font-size: var(--type-lead); font-weight: var(--weight-heavy); line-height: 1.12; letter-spacing: var(--space-tightest); }
  .panel-body section p { margin: 0 0 0.4rem; }
  .action-bar { border-top: 1px solid var(--line); }
  /* Its rows stand on the panel's own rule. */
  @media (min-width: 821px) { .side.panel > .panel-body:has(.rows) { padding-top: 0; } .rows { margin-bottom: 1.1rem; } }
  .reason:empty { display: none; }
  .verdict { display: flex; flex-wrap: wrap; align-items: center; gap: 0 1rem; }
  /* A full target for a finger that takes no more room than its line. */
  .verdict a { display: inline-flex; align-items: center; min-height: var(--tap); margin-block: -0.75rem -0.35rem; font-size: var(--type-14); font-weight: var(--weight-strong); }
  .enough { font-size: var(--type-14); letter-spacing: normal; white-space: nowrap; }
  /* On an iPhone SE the verdict and this just fit one line, and the reason keeps its two. */
  @media (max-width: 389px) { .enough { font-size: var(--type-13); letter-spacing: var(--space-tight); } }
  .credit { margin: 0; }
  /* On a phone, why a move fails takes the place of the credit line. */
  @media (max-width: 820px) {
    .side:has(.reason:not(:empty)) .credit { display: none; }
    .side:has(.hint) .panel-body { flex: 0 1 auto; }
    .action-bar { margin-top: auto; }
    /* What to look for next time needs the room, in Safari. */
    .verdict .lead { font-size: inherit; font-weight: inherit; letter-spacing: inherit; line-height: 1.3; }
    .panel-body section:has(.verdict :is(a, .enough, :global(.beside))) .rows { margin-bottom: 0.2rem; }
    .side:has(.verdict :is(a, .enough, :global(.beside))) .panel-body { padding-top: 0; padding-bottom: 10px; }
    /* The words under the board say what the two arrows show. */
    .attacks-shown :global(.legend) { display: none; }
    .panel-body section:has(.verdict :is(a, .enough, :global(.beside))) :is(p, .reason) { margin-bottom: 0; line-height: 1.3; }
    /* Three lines of a reason fit under the board of a small phone. */
    .panel-body section:has(.reason:not(:empty)) :is(.lead, p) { margin-bottom: 0.2rem; }
  }
  /* In Safari on a phone the Coach's sentence needs the room, from the wait on, so that nothing moves. */
  @media (max-width: 820px) and (max-height: 700px) {
    .coachs .rows { margin-bottom: 0.2rem; }
    .panel-body:has(.coachs) { padding-block: 0; }
    /* How it went and the sentence run on, or the last line would hide behind the buttons. */
    .coachs > div { font-size: var(--type-14); line-height: 1.3; }
    .coachs :is(.verdict, .verdict p, .reason) { display: inline; font-size: inherit; line-height: inherit; }
  }
  .row { display: flex; gap: 0.5rem; flex-wrap: wrap; }
  .small { font-size: var(--type-13); }
  .picker { position: relative; display: flex; align-items: center; gap: 0.35rem 1rem; }
  .picker p { margin: 0; }
  /* Open, the sets lie over the board, which stays where it is. */
  .picker nav {
    position: absolute; z-index: 5; overflow-y: auto; overscroll-behavior: contain;
    background: var(--bg); border-bottom: 1px solid var(--text); box-shadow: 0 8px 16px rgb(0 0 0 / 15%);
  }
  .set-name { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
  @media (min-width: 821px) {
    .picker { flex-direction: row-reverse; min-width: 0; white-space: nowrap; }
    .picker nav {
      inset: calc(100% + 0.25rem) 0 auto auto; width: min(58rem, calc(100vw - 2rem)); max-height: calc(var(--frame-h) - 1rem);
      padding: 0 20px 20px; border: 1px solid var(--line); border-radius: var(--round-field); white-space: normal;
    }
  }
  /* One row on a phone: the progress line takes what the choice leaves and never a row of its own, so the board
     starts higher. The count stays whole. */
  @media (max-width: 820px) {
    .picker { column-gap: .75rem; box-shadow: inset 0 var(--hair) var(--line); }
    .picker nav {
      inset: 100% 0 auto; max-height: calc(var(--usable-height) - var(--app-head) - var(--tap));
      margin-inline: -0.75rem; padding: 0 12px 12px;
    }
    /* The count takes what the choice leaves. It breaks only between its phrases, so a wide font or a long count takes
       a second line, which still fits the choice's 44 px row. */
    #puzzle-progress { flex: 1 1 0; min-width: 0; overflow: hidden; text-align: right; line-height: 1.4; }
    #puzzle-progress .phrase { white-space: nowrap; }
    /* With text set large the page scrolls anyway: the count goes under the choice, whole. */
    :global(html.page-scrolls) .picker { flex-wrap: wrap; padding-bottom: 0.35rem; }
    :global(html.page-scrolls) #puzzle-progress { flex-basis: 100%; text-align: left; }
  }
  .picker summary { line-height: var(--tap); font-weight: var(--weight-strong); }
  .picker h2 { margin: 1.1rem 0 0; padding-bottom: 8px; border-bottom: 1px solid var(--text); font-size: var(--type-16); font-weight: var(--weight-bold); }
  /* As on the Lessons screen: ruled rows that wrap their names, one column on a phone. */
  .sets { list-style: none; padding: 0; margin: 0; display: grid; gap: 0 1.5rem; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); }
  /* The name, then the progress beside it, or under it where the name is long. */
  .sets a { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: baseline; align-content: center; gap: 0 0.6rem; height: 100%; min-height: var(--tap); padding: 0.45rem 0; border-bottom: 1px solid var(--line); color: var(--text); text-decoration: none; }
  .sets a:hover { color: var(--accent); }
  .sets a[aria-current='page'] { color: var(--accent); font-weight: var(--weight-bold); }
</style>
