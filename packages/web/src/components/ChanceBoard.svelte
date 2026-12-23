<script lang="ts">
  // One second chance on the board, from the question to the answer (ADR 0016): the Player's move, then
  // the opponent's best answer to it (ADR 0022), then the verdict with its reasons. The board never says
  // what was played in the game until the Player asks or finds something better. The screen around it
  // decides which position comes, who checks the moves and what follows: the app's Second chances
  // (screens/SecondChances.svelte) and the page that needs no install (src/try/).
  import { onDestroy, tick, type Snippet } from 'svelte';
  import { legalMoves, moveLabel, moveNumberOf, otherSide, playLine, SIDE_NAMES } from '@chess-coach/shared/chess';
  import { numberedMoves } from '@chess-coach/shared/engine-lines';
  import type { Look, SecondChance, SecondChanceAnswer } from '@chess-coach/shared/protocol';
  import { ApiError } from '../lib/api.svelte.ts';
  import type { BoardArrow } from '../lib/arrows.ts';
  import { askAbout } from '../lib/ask.ts';
  import { CoachThread } from '../lib/coach.svelte.ts';
  import { analyseForCoach } from '../lib/engine/engine.svelte.ts';
  import { Line } from '../lib/game.svelte.ts';
  import { gradeMark } from '../lib/grades.ts';
  import { narrow } from '../lib/narrow.svelte.ts';
  import { Variation, type Step } from '../lib/variation.svelte.ts';
  import Icon from '../score/Icon.svelte';
  import { whyRight, whyWrong } from '../score/reasons.ts';
  import AskDock from './AskDock.svelte';
  import Board from './Board.svelte';
  import GradeBadge from './GradeBadge.svelte';
  import MoveRow from './MoveRow.svelte';
  import VariationBar from './VariationBar.svelte';

  interface Props {
    /** Another position is another board: the screen keys this component by it. */
    chance: SecondChance;
    /** Checks a move, with what the Player played as the answer to it; a null move shows the solution. */
    answering: (uci: string | null, look?: Look) => Promise<SecondChanceAnswer>;
    /** The screen's top line. `tools` stands among its own. */
    head: Snippet<[{ flip: () => void; where: number; tools: Snippet }]>;
    /** The question, where the screen may say that there is a better move. */
    question?: string | undefined;
    /** Under the question: where the position is from. */
    about: Snippet;
    /** Under the solution: when it comes back, and where to go from here. */
    after: Snippet<[SecondChanceAnswer]>;
    onnext: () => void;
    /** The position is no longer there to be tried. */
    onlost?: () => void;
    /** There is nobody to ask, now or later: no Ask box, not even one that says so. */
    noCoach?: boolean;
  }
  let { chance, answering, head, question, about, after, onnext, onlost, noCoach = false }: Props = $props();

  let answer = $state.raw<SecondChanceAnswer>();
  let status = $state<'solving' | 'answering' | 'checking' | 'wrong' | 'over'>('solving');
  let error = $state('');
  let flipped = $state(false);
  let screen = $state<HTMLElement>();
  /** The position the Coach's arrows belong to. */
  let explained = $state<string | null>(null);
  let gone = false;
  onDestroy(() => {
    gone = true;
  });
  /** When the board was last ready for a move, how long the Player's own took, and the ones they took back. */
  let ready = performance.now();
  let moveMs = 0;
  let takenBack: string[] = [];
  /** On a phone the Ask box opens over the words, and the board stays. */
  let asking = $state(false);

  /** The game up to the position, then whatever is shown from there. */
  const line = new Line();
  /** The Player's own moves once the position is over. */
  const variation = new Variation();
  const coach = new CoachThread();
  // svelte-ignore state_referenced_locally
  line.reset(chance.startFen, chance.moves);

  const root = $derived(chance.moves.length);
  const side = $derived(chance.playerSide);
  const solution = $derived(answer?.solution ?? null);
  const rootFen = $derived(root ? line.moves[root - 1]?.fenAfter ?? line.startFen : line.startFen);
  const fen = $derived(variation.active ? variation.fen : line.fen);
  const last = $derived(variation.active ? variation.line.lastMove : line.lastMove);
  /** What the opponent does about a move that fails, drawn on the board and said in words. */
  const reply = $derived(answer?.replies[0]);
  const punished = $derived(status === 'wrong' && answer?.move ? whyWrong(answer.move, answer.replies, answer.chance, answer.further) : undefined);
  /** The move that goes wrong here: the game's own or, where that was sound, the one most players at this level make. */
  const failing = $derived(solution?.held?.trap ?? solution?.game);
  // What the best move gives stands above the game's move, and below the usual mistake.
  const inGame = $derived(failing ? whyWrong(failing.move, failing.replies, answer?.chance, failing.further, solution?.held ? 'hidden' : 'shown') : undefined);
  const best = $derived(solution ? whyRight(rootFen, solution.best[0]!, solution.best.slice(1), solution.bestScore, solution.bestFurther) : undefined);
  /** The Player's own way of solving it, when it isn't the best move. */
  const own = $derived(solution && answer?.sound && answer.move && answer.move.uci !== solution.best[0] ? whyRight(rootFen, answer.move.uci, answer.replies, answer.move.playedScore, answer.further) : undefined);
  /** The move that failed is on the board, not one further into the line after it. */
  const onTry = $derived(line.cursor === root + 1);
  const arrows = $derived.by((): BoardArrow[] => {
    if (status !== 'wrong' || !reply || !onTry) return [];
    return [{ from: reply.slice(0, 2), to: reply.slice(2, 4), kind: 'reply', label: `Arrow ${reply.slice(0, 2)} to ${reply.slice(2, 4)} (reply)` }];
  });
  const where = $derived(moveNumberOf(rootFen));
  /** Enough of a line to fill its row, or as much as it takes to see what the words say. */
  const plies = (needed = 0) => Math.min(10, Math.max(narrow.on ? 4 : 5, needed));
  /** What led to the position: the moves everyone knows, with a gap where the Player's own move goes. */
  const before = $derived(line.moves.slice(Math.max(0, root - 2), root));
  /** The Player's own way of solving it and what the Engine does next. */
  const ownLine = $derived(own && answer?.move ? playLine(rootFen, [answer.move.uci, ...answer.replies].slice(0, plies(own.plies))) : []);
  const phoneAsking = $derived(narrow.on && asking && status === 'over');
  const bestLine = $derived(solution ? playLine(rootFen, solution.best.slice(0, plies(best?.plies))) : []);
  const gameLine = $derived(solution ? playLine(rootFen, [solution.game.move.uci, ...solution.game.replies].slice(0, plies(inGame?.plies))) : []);
  /** The Player's move while they look for the answer to it, and that answer while both are checked. */
  const lookLine = $derived(chance.asksReply && (status === 'answering' || status === 'checking') ? line.moves.slice(root) : []);
  const trapLine = $derived(solution?.held ? playLine(rootFen, [solution.held.trap.move.uci, ...solution.held.trap.replies].slice(0, plies(inGame?.plies))) : []);
  const triedLine = $derived(status === 'wrong' && answer?.move ? playLine(rootFen, [answer.move.uci, ...answer.replies].slice(0, plies(punished?.plies))) : []);
  const alsoSound = $derived(solution ? solution.alsoSound.map((uci) => playLine(rootFen, [uci])[0]!).filter((m) => m && m.uci !== answer?.move?.uci) : []);

  /** How often players really went wrong where the estimate was this high, in 509 games (ADR 0019). */
  function howMany(danger: number): string {
    return danger >= 0.7 ? 'About three in four' : danger >= 0.5 ? 'More than half the' : 'Nearly half the';
  }

  /** The position is on the board, and the Player is to move. */
  function ask(): void {
    takenBack = [];
    status = 'solving';
    ready = performance.now();
  }

  /** The button just pressed went away: the keyboard goes to the board, not to the top of the page. */
  export async function focusBoard(): Promise<void> {
    await tick();
    if (document.activeElement === document.body) screen?.querySelector<HTMLElement>('.board [tabindex="0"]')?.focus({ preventScroll: true });
  }

  /** The Player's move. Unless it ends the game or leaves one answer, they look for the best answer to it first. */
  async function choose(uci: string): Promise<void> {
    if (status !== 'solving') return;
    moveMs = performance.now() - ready;
    if (!chance.asksReply) return submit(uci);
    const played = line.play(uci);
    if (!played || legalMoves(played.fenAfter).length < 2) {
      line.takeBack();
      return submit(uci);
    }
    error = '';
    status = 'answering';
    ready = performance.now();
    // Its grade is ready by the time the Player has their answer, so the question costs no waiting.
    void analyseForCoach(played.fenAfter).catch(() => undefined);
    await focusBoard();
  }

  async function takeBack(): Promise<void> {
    takenBack.push(line.lastMove!.uci);
    line.takeBack();
    status = 'solving';
    ready = performance.now();
    await focusBoard();
  }

  async function expect(reply: string): Promise<void> {
    if (status !== 'answering') return;
    const { uci } = line.lastMove!;
    const replyMs = performance.now() - ready;
    line.play(reply);
    await submit(uci, { reply, takenBack: [...takenBack], moveMs, replyMs });
  }

  /** Has a move checked, with what the Player played as the answer to it; both are on the board then. */
  async function submit(uci: string | null, look?: Look): Promise<void> {
    if (status === 'checking') return;
    const before = status;
    error = '';
    if (uci && !look) line.play(uci);
    status = 'checking';
    try {
      const got = await answering(uci, look);
      if (gone) return;
      answer = got;
      if (!got.solution) {
        if (look) show([uci!], 1);
        status = 'wrong';
        return;
      }
      status = 'over';
      // The Engine's line is there to step through, whichever move solved it.
      const { best } = got.solution;
      show(uci && uci !== best[0] ? [uci, ...got.replies] : best, 1);
    } catch (err) {
      if (gone) return;
      if (err instanceof ApiError && err.code === 'not-found' && onlost) return onlost();
      status = before;
      if (uci) line.takeBack();
      error = err instanceof ApiError ? err.message : 'That move could not be checked. Try it again.';
    }
    await focusBoard();
  }

  async function again(): Promise<void> {
    line.reset(chance.startFen, chance.moves);
    answer = undefined;
    ask();
    await focusBoard();
  }

  /** Puts a line from the position on the board, `at` moves into it. */
  function show(ucis: readonly string[], at: number): void {
    variation.leave();
    line.reset(chance.startFen, [...chance.moves, ...ucis]);
    line.goTo(root + at);
  }

  function explore(uci: string): void {
    const to = variation.gameStep(uci, line.moves, line.cursor);
    if (to !== null) {
      variation.leave();
      line.goTo(to);
    } else variation.play(uci, { cursor: line.cursor, fen: line.fen });
  }

  function step(to: Step): void {
    const shown = variation.active ? variation.line : line;
    // The first step back is the position itself; from there the game's earlier moves are one at a time.
    const start = variation.active || line.cursor <= root ? 0 : root;
    shown.goTo({ first: start, previous: shown.cursor - 1, next: shown.cursor + 1, last: shown.moves.length }[to]);
  }

  async function why(question: string): Promise<void> {
    const { label, ...asked } = variation.active
      ? variation.question(line.moves)
      : last && line.cursor > root
        ? { fen: last.fenBefore, recentMoves: line.moves.slice(0, line.cursor - 1).map((m) => m.san), moveUci: last.uci, label: `Why ${last.san}?` }
        : { fen: line.fen, recentMoves: line.sansUntilCursor(), label: 'What are the options in this position?' };
    explained = fen;
    await coach.ask(
      { job: 'why', ...asked, playerSide: side, hideWinningChances: true, ...(chance.opening ? { opening: chance.opening } : {}), ...(question ? { question } : {}) },
      question || label,
    );
  }
</script>

{#snippet row(name: string, moves: typeof bestLine, ucis: readonly string[], label: string, isBest = false)}
  <MoveRow {name} {label} {moves} best={isBest} onpick={(i) => show(ucis, i + 1)}
    current={!variation.active && line.cursor > root && line.moves.slice(root, line.cursor).every((x, j) => x.uci === ucis[j]) ? line.cursor - root - 1 : undefined} />
{/snippet}

<!-- Why the move that goes wrong here does. -->
{#snippet reason()}{inGame ? [...inGame.why, inGame.now].join(' ') : ''}{/snippet}

<!-- What the Player expected the opponent to answer, next to what the Engine answers. -->
{#snippet looked()}
  {#if answer?.expected && answer.move}
    {@const { san, good } = answer.expected}
    {@const engine = playLine(answer.move.fenAfter, answer.replies.slice(0, 1))[0]?.san}
    {@const them = SIDE_NAMES[otherSide(side)]}
    {san === engine ? `You found ${them}’s best answer.` : good ? `Your ${san} is a good answer too.` : `You expected ${san}, but ${them} has ${engine}.`}
  {/if}
{/snippet}

{#snippet tools()}{#if status === 'over' && variation.active}<VariationBar place="header" back="Undo" label="Back to the position" onback={() => variation.leave()} />{/if}{/snippet}

<section class="screen board-screen chances" bind:this={screen}>
  {@render head({ flip: () => (flipped = !flipped), where, tools })}
  <div class="board-layout">
    <div class="board-col">
      <div class="board-and-bar">
        <Board
          {fen}
          orientation={flipped ? otherSide(side) : side}
          movable={status === 'solving' ? side : status === 'answering' ? otherSide(side) : status === 'over' ? 'both' : 'none'}
          lastMove={last ? { from: last.uci.slice(0, 2), to: last.uci.slice(2, 4) } : undefined}
          arrows={explained === fen ? coach.arrows : arrows}
          highlights={explained === fen ? coach.highlights : []}
          gradeMark={variation.active ? variation.mark : status === 'wrong' && onTry ? gradeMark(answer?.move ?? undefined, answer?.move?.grade) : undefined}
          onmove={status === 'over' ? explore : status === 'answering' ? expect : choose}
          refusal={status === 'wrong' ? 'Press Try again to take the move back.' : 'One moment: your move is being checked.'}
          label="Second chance board"
        />
      </div>
    </div>
    <div class="side panel">
      {#if status === 'over' && variation.active}<VariationBar place="panel" back="Back to the position" onback={() => variation.leave()} />{/if}
      <div class="panel-body" hidden={phoneAsking}>
        <section aria-label="Second chance">
          <!-- One row per line of play, under the board: where the Player's move goes, then what it
               leads to, then their game's move over the best one. -->
          <div class="rows">
            {#if status === 'over' && solution}
              {#if !solution.held}{@render row('Game', gameLine, [solution.game.move.uci, ...solution.game.replies], 'The game’s move')}{/if}
              {#if own && answer?.move}{@render row('Yours', ownLine, [answer.move.uci, ...answer.replies], 'Your line')}{/if}
              {#if solution.held}{@render row('Trap', trapLine, [solution.held.trap.move.uci, ...solution.held.trap.replies], 'The usual mistake')}{/if}
              {@render row('Best', bestLine, solution.best, 'The best line', true)}
            {:else if status === 'wrong' && answer?.move}
              {@render row('Yours', triedLine, [answer.move.uci, ...answer.replies], 'What happens next')}
            {:else if lookLine.length}
              <MoveRow name="Yours" label="Your move" moves={lookLine}>
                {#if status === 'answering'}<span class="gap"><span class="visually-hidden">The answer goes here</span><span aria-hidden="true">{moveNumberOf(line.fen)}{side === 'white' ? '…' : '.'} ?</span></span>{/if}
              </MoveRow>
            {:else}
              <MoveRow name="Game" label="The moves before" moves={before}>
                <span class="gap" class:busy={status === 'checking'}><span class="visually-hidden">Your move goes here</span><span aria-hidden="true">{where}{side === 'white' ? '.' : '…'} ?</span></span>
              </MoveRow>
            {/if}
          </div>
          <div class="words">
            {#if status === 'over' && solution}
              <p class="lead" role="status">
                {#if answer?.sound && answer.move}<strong>{answer.move.san} works.</strong> <GradeBadge grade={answer.move.grade} />{:else}<strong>{bestLine[0]?.san} was the move.</strong>{/if}
              </p>
              {#if answer?.expected}<p>{@render looked()}</p>{/if}
              {#if solution.held}
                {@const { danger, trap } = solution.held}
                <!-- What went right comes first: on a phone the rest is a scroll away. -->
                <p>{answer?.repeated ? 'You played it in the game too.' : `You played ${solution.game.move.san} in the game, which works${answer?.sound ? ' too' : ''}.`}
                  {howMany(danger)} players at your level go wrong here, most often with <b>{trap.move.san}</b>.</p>
                <p>{@render reason()}</p>
              {/if}
              {#if own}<p>{[...own.why, own.now].join(' ')}</p>{/if}
              {#if best && !(solution.held ? !best.why.length : solution.explained || (own && !best.why.length))}<p>{#if own || solution.held}<b class="san">{bestLine[0]?.san}</b>{/if}{(own || solution.held ? ' ' : '') + [...best.why, best.now].join(' ')}</p>{/if}
              {#if !solution.held}
                <p class="point"><b>{solution.game.move.san}</b> <GradeBadge grade={solution.game.move.grade} /> <span class="muted">You played this in the game{chance.games > 1 ? `, and went wrong here in ${chance.games} games` : ''}.</span></p>
                <p>{#if solution.explained}{solution.explained}{:else}{@render reason()}{/if}</p>
              {/if}
              {#if alsoSound.length}<p class="muted">Also fine: {alsoSound.map((m) => m.san).join(', ')}.</p>{/if}
              {@render after(answer!)}
            {:else if status === 'wrong' && answer?.move}
              <div role="status">
                <p class="lead"><strong>{moveLabel(answer.move.fenBefore, answer.move.san)}</strong> <GradeBadge grade={answer.move.grade} /></p>
                <p>
                  {@render looked()}
                  {punished?.why.join(' ') || (punished && reply ? `The Engine answers ${numberedMoves(answer.move.fenAfter, answer.replies.slice(0, 1))[0]?.label}.` : '')}
                  {punished?.now}
                  {#if answer.repeated}<span class="muted">You played this in the game too.</span>{/if}
                </p>
              </div>
            {:else if status === 'answering'}
              <p class="lead" role="status"><strong>Now play {SIDE_NAMES[otherSide(side)]}’s best answer.</strong></p>
              <p class="muted">If you don’t like what you see, take your move back.</p>
            {:else}
              <p class="lead"><strong>{question ?? `What would you play for ${SIDE_NAMES[side]}?`}</strong></p>
              {#if status === 'checking'}
                <p role="status">Checking your move…</p>
              {:else}
                {@render about()}
              {/if}
            {/if}
            {#if error}<p class="error" role="alert">{error}</p>{/if}
          </div>
        </section>
      </div>
      {#if status === 'over'}
        <AskDock thread={noCoach ? undefined : coach} onwhy={why} about={last ? moveLabel(last.fenBefore, last.san) : 'this position'} placeholder={askAbout(last, narrow.on)}
          onstep={step} next={{ text: 'Next position', short: 'Next', go: onnext }} bind:asking />
      {:else}
        <div class="action-bar">
          {#if status === 'wrong'}
            <button type="button" onclick={() => submit(null)}><Icon name="bulb" /> Show me</button>
            <button type="button" class="primary" onclick={again}><Icon name="retry" /> Try again</button>
          {:else if status === 'answering'}
            <button type="button" onclick={takeBack}><Icon name="retry" /> Take it back</button>
          {:else}<p class="muted">Play your move first. Then you can see the answer.</p>{/if}
        </div>
      {/if}
    </div>
  </div>
</section>

<style>
  /* The board keeps one size from the question to the answer. */
  .chances { --panel-room: 14.5rem; }
  .rows { border-bottom: 1px solid var(--text); }
  .gap { display: grid; place-items: center; padding: 0 0.7rem; height: 1.85rem; margin-left: 0.35rem; border-radius: 6px; background: var(--accent); color: var(--accent-text); font-weight: 760; }
  .gap.busy { opacity: 0.55; }
  .words { padding-top: 0.8rem; }
  .words :global(p) { margin: 0 0 0.6rem; font-size: 0.97rem; line-height: 1.36; text-wrap: pretty; }
  .words .lead { display: flex; flex-wrap: wrap; align-items: center; gap: 0.2rem 0.6rem; margin-bottom: 0.4rem; font-size: clamp(1.3rem, 5.8vw, 1.7rem); line-height: 1.1; letter-spacing: -.05em; }
  .lead strong { font-weight: 780; }
  .words .point { margin-bottom: 0.15rem; padding-top: 0.2rem; }
  .point b { font-size: 1.12rem; font-weight: 740; letter-spacing: -.04em; }
  .point .muted { font-size: 0.9rem; }
  .san { color: var(--accent); }
  .action-bar { border-top: 1px solid var(--line); }
  .action-bar p { margin: 0; align-self: center; font-size: 0.9rem; }
  @media (min-width: 821px) {
    .chances .side.panel > .panel-body { padding-block: 0; }
    .rows { border-top: 1px solid var(--text); margin-top: 0; }
    .words { padding-top: 1.4rem; }
    .words .lead { font-size: 1.9rem; margin-bottom: 0.7rem; }
    .words :global(p) { font-size: 1.03rem; margin-bottom: 0.9rem; }
    .action-bar { padding-block: 10px; }
  }
  @media (max-width: 820px) {
    .chances .side.panel > .panel-body { padding-block: 0; }
    .chances .side.panel { border-top: 0; }
    .rows { margin-inline: -0.75rem; padding-inline: 0.75rem; }
    .words { padding-top: 0.65rem; }
    /* The row under the board names the reply that the arrow shows. */
    .chances :global(.legend) { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
    .chances :global(.under:has(.legend):not(:has(.feedback))) { margin: 0; }
  }
</style>
