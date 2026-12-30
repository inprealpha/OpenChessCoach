<script lang="ts">
  // Play it out: after an endgame Lesson the Player takes the Lesson's position against the Engine
  // at full strength and has to mate, or promote a pawn, on their own.
  import { otherSide, outcomeOfLine, piecesOf, SIDE_NAMES, turnOf } from '@chess-coach/shared/chess';
  import type { LessonData, PlayOut } from '@chess-coach/shared/content/lessons';
  import Mast from '../components/Mast.svelte';
  import Board from '../components/Board.svelte';
  import BoardBar from '../components/BoardBar.svelte';
  import { loadLesson } from '../lib/content.ts';
  import { leaveAMove } from '../lib/ending.ts';
  import { loadContent } from '../lib/load-content.svelte.ts';
  import { analyse, bestMove, engineStatus } from '../lib/engine/engine.svelte.ts';
  import { Line } from '../lib/game.svelte.ts';
  import { narrow } from '../lib/narrow.svelte.ts';
  import { router } from '../lib/router.svelte.ts';

  let { lessonId }: { lessonId: string } = $props();

  /** The Engine at full strength, with a short search so it answers quickly. */
  const ENGINE = { skill: 20, depth: 12 } as const;

  let lesson = $state<LessonData | null>(null);
  let missing = $state(false);
  let status = $state<'playing' | 'won' | 'lost'>('playing');
  let message = $state('');
  let thinking = $state(false);
  let flipped = $state(false);
  let panel = $state<HTMLElement>();
  let hintArrow = $state<{ from: string; to: string; brush: 'green' } | null>(null);
  const line = new Line();

  const playOut = $derived<PlayOut | undefined>(lesson?.playOut);
  const playerToMove = $derived(playOut !== undefined && status === 'playing' && !thinking && turnOf(line.fen) === playOut.side);
  /** The Player's own moves, as a scoresheet counts them: the Engine's replies don't add to it. */
  const playerMoves = $derived(line.moves.filter((m) => turnOf(m.fenBefore) === playOut?.side).length);

  const contentShown = router.loadsLater();
  $effect(() => {
    if (playOut || missing || loading.failed) contentShown();
  });

  const loading = loadContent(() => load(lessonId));

  async function load(id: string): Promise<void> {
    const data = await loadLesson(id);
    if (!data?.playOut) {
      missing = true;
      return;
    }
    lesson = data;
    await restart();
  }

  async function restart(): Promise<void> {
    if (!playOut) return;
    line.reset(playOut.fen);
    status = 'playing';
    message = task(playOut);
    hintArrow = null;
    if (turnOf(playOut.fen) !== playOut.side) await engineMove();
  }

  /** Whether the goal is reached, or can no longer be reached, after the last move. */
  function judge(): boolean {
    if (!playOut) return true;
    const last = line.lastMove;
    const outcome = outcomeOfLine(line.startFen, line.moves);
    if (outcome?.reason === 'checkmate' && outcome.winner === playOut.side) return finish('won', 'Checkmate. Well played!');
    if (playOut.goal === 'promote' && last && last.uci.length === 5 && turnOf(last.fenBefore) === playOut.side) return finish('won', `${last.san}: your pawn has promoted. Well played!`);
    // Before the draw: taking the last pawn also leaves too little to mate, and the pawn is the reason.
    const pawns = piecesOf(line.fen).filter((p) => p.role === 'pawn' && p.color === playOut.side);
    if (playOut.goal === 'promote' && pawns.length === 0) return finish('lost', 'Your pawn is gone, so it can no longer promote.');
    const drawn: Record<string, string> = {
      stalemate: `Stalemate: the game is drawn. ${leaveAMove(otherSide(playOut.side))}`,
      insufficient: 'Neither side has enough pieces left to give checkmate, so the game is drawn.',
      repetition: 'The same position came up three times: the game is drawn.',
    };
    if (outcome) return finish('lost', drawn[outcome.reason] ?? 'The game is drawn.');
    return false;
  }

  /** The Player's last move, and the Engine's answer to it: a slip near the end doesn't cost the whole way there. */
  function takeBack(): void {
    if (!playOut) return;
    line.takeBack(turnOf(line.fen) === playOut.side ? 2 : 1);
    status = 'playing';
    message = task(playOut);
  }

  const task = ({ goal, side }: PlayOut): string => (goal === 'mate' ? `Checkmate the ${otherSide(side)} king.` : 'Promote your pawn.');

  function finish(result: 'won' | 'lost', text: string): true {
    status = result;
    message = text;
    // Read further down on a phone, the ideas hid it, and only the button changed.
    panel?.scrollTo({ top: 0 });
    return true;
  }

  async function onmove(uci: string): Promise<void> {
    if (!playerToMove) return;
    if (!line.play(uci)) return;
    hintArrow = null;
    if (judge()) return;
    await engineMove();
  }

  async function engineMove(): Promise<void> {
    thinking = true;
    try {
      const uci = await bestMove(line.fen, { ...ENGINE, history: { startFen: line.startFen, moves: line.moves.map((m) => m.uci) } });
      line.play(uci);
    } finally {
      thinking = false;
    }
    judge();
  }

  async function hint(): Promise<void> {
    if (!playerToMove) return;
    const best = (await analyse(line.fen)).lines[0]?.pv[0];
    if (best) hintArrow = { from: best.slice(0, 2), to: best.slice(2, 4), brush: 'green' };
  }
</script>

<section class="screen board-screen">
  {#if loading.failed}
    <p role="alert">This Lesson couldn’t load. We’ll try again when your desktop reconnects.</p>
    <button type="button" onclick={loading.retry}>Retry</button>
  {:else if missing}
    <h1>Nothing to play out</h1>
    <p><a href="#/lessons">Back to the Lessons</a></p>
  {:else if !lesson || !playOut}
    <p class="muted">Loading…</p>
  {:else}
    <Mast title={narrow.on ? 'Play it out' : `${lesson.name}: play it out`} back={{ href: '#/lessons', text: 'Lessons', label: 'Back to the Lessons' }} onflip={() => (flipped = !flipped)}>
      {#snippet line()}{#if narrow.on}<p class="head-line">{lesson?.name}</p>{/if}{/snippet}
    </Mast>
    <div class="board-layout">
      <div class="board-col">
        <BoardBar onflip={() => (flipped = !flipped)} />
        <Board
          fen={line.fen}
          orientation={flipped ? otherSide(playOut.side) : playOut.side}
          movable={playerToMove ? playOut.side : 'none'}
          lastMove={line.lastMove}
          arrows={hintArrow ? [hintArrow] : []}
          {onmove}
          refusal={thinking ? 'It’s the Engine’s move.' : ''}
          label="Play-out board"
        />
      </div>
      <section class="side panel" aria-label="Play it out">
        <div class="panel-body" bind:this={panel}>
          <h2>{playOut.title}</h2>
          <p role="status" class:won={status === 'won'}>{message}</p>
          <!-- "Try it now" under a finished game leads here past the Lesson. Without its ideas a simulated beginner went round in circles as in the game. -->
          <ul aria-label="How it’s done">{#each lesson.parts as part, i (i)}<li>{part.keyIdea}</li>{/each}</ul>
          <p class="muted">You play {SIDE_NAMES[playOut.side]} against the Engine at full strength.</p>
          <p class="muted" aria-live="polite">{!thinking ? `${playerMoves} ${playerMoves === 1 ? 'move' : 'moves'} played` : engineStatus.error ? 'Engine unavailable' : engineStatus.ready ? 'The Engine is thinking…' : 'Loading the Engine…'}</p>
          <p><a href={`#/lesson/${lesson.id}`}>Back to the Lesson</a></p>
        </div>
        <div class="action-bar">
          {#if status === 'playing'}
            <!-- The Engine's choice for the Player's own side, not its reply. -->
            <button type="button" onclick={hint} disabled={!playerToMove}>Show the best move</button>
          {:else if status === 'lost'}
            <button type="button" class="primary" onclick={takeBack}>Take the move back</button>
          {/if}
          <button type="button" class={status === 'won' ? 'primary' : ''} onclick={restart} disabled={thinking}>Start again</button>
        </div>
      </section>
    </div>
  {/if}
</section>

<style>
  h2 { margin: 0; font-size: var(--type-lead); font-weight: var(--weight-heavy); letter-spacing: var(--space-tightest); line-height: 1.12; }
  p { margin: 0; line-height: 1.36; }
  ul { display: grid; gap: 8px; margin: 0; padding-left: 1.1em; line-height: 1.36; }
  a { display: inline-flex; align-items: center; min-height: var(--tap); }
  .won { font-weight: var(--weight-bold); }
  .action-bar { border-top: 1px solid var(--line); }
</style>
