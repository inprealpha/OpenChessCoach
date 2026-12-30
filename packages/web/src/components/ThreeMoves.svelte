<script lang="ts">
  // Three moves for one position, and which of them are mistakes: the Player marks those, then hears
  // about each, the ones they got wrong first, and where all three are, sees one that works. No Engine and no Coach is asked: the lines come along.
  import type { Snippet } from 'svelte';
  import { playLine, SIDE_NAMES } from '@chess-coach/shared/chess';
  import type { AnsweredMove } from '@chess-coach/shared/protocol';
  import { list } from '@chess-coach/shared/coach/explain';
  import { losesSomething } from '@chess-coach/shared/second-chance';
  import { narrow } from '../lib/narrow.svelte.ts';
  import { toYou } from '../lib/to-you.ts';
  import { movesCounted, whatEachLoses } from '../lib/what-it-loses.ts';
  import { howItWorks, whatWorks } from '../lib/what-works.ts';
  import type { Misjudged } from '../lib/misjudged.ts';
  import { markedForNothing, whyNothingGoes } from '../lib/wrong-try.ts';
  import MoveRow from './MoveRow.svelte';

  let { three, works, marked, again, asks, over, shown, onmark, onpick, children }: {
    three: readonly AnsweredMove[];
    /** The best move, where all three are mistakes. */
    works?: AnsweredMove | undefined;
    /** The moves the Player says are mistakes, in UCI. */
    marked: readonly string[];
    /** One they were wrong about on an earlier day too. */
    again?: Misjudged | undefined;
    /** What they are asked about it, while they can answer. */
    asks?: string | undefined;
    over: boolean;
    /** The moves on the board from the position on, in UCI. */
    shown: readonly string[];
    onmark: (uci: string) => void;
    /** Puts a move's line on the board, up to its move `at`, from 0. */
    onpick: (answered: AnsweredMove, at: number) => void;
    /** Beside the verdict: a line of its own pushed the reason off a phone. */
    children?: Snippet;
  } = $props();

  const wrong = (m: AnsweredMove) => losesSomething(m) !== marked.includes(m.move.uci);
  const right = $derived(three.filter((m) => !wrong(m)).length);
  /** In the order they are told: the ones the Player got wrong first, and before those the one that went wrong before. */
  const first = (m: AnsweredMove) => Number(wrong(m)) + Number(wrong(m) && m.move.uci === again?.uci);
  const told = $derived([...three].sort((a, b) => first(b) - first(a)));
  const side = $derived(three[0]!.move.side);
  const mistakes = $derived(told.filter(losesSomething));
  const reasons = $derived(whatEachLoses(mistakes));
  const missed = $derived(mistakes.filter(wrong).map((m) => m.move.san));
  /** It is all there is to say of what went wrong: said twice, it pushed the reason off a phone. */
  const sameAgain = $derived(!!again?.asks && three.every((m) => !losesSomething(m) || !wrong(m) || m.move.uci === again.uci));
</script>

{#snippet row(m: AnsweredMove, name: string, label: string, plies = 0)}
  {@const line = [m.move.uci, ...m.replies]}
  <MoveRow {name} {label} best={m === works} moves={playLine(m.move.fenBefore, line.slice(0, Math.max(narrow.on ? 4 : 5, plies)))}
    current={shown.length && shown.every((uci, i) => uci === line[i]) ? shown.length - 1 : undefined} onpick={(at) => onpick(m, at)} />
{/snippet}

{#if over}
  <p class="lead"><strong>{right === 3 ? 'All three right.' : `${right || 'None'} of 3 right.`}</strong> {@render children?.()}
    {#if sameAgain}{again!.says}{:else if missed.length}You missed that {list(missed)} {missed.length > 1 ? 'are mistakes' : 'is a mistake'}.{/if}</p>
  {#if again && !(sameAgain && !asks)}<p>{sameAgain ? '' : again.says} {#if asks}<strong>{asks}</strong>{/if}</p>{/if}
  {#if works}<p><b>{works.move.san}</b> {howItWorks(works)}.</p>{/if}
  {#each told as m (m.move.uci)}
    {@const loses = losesSomething(m)}
    {@const reason = reasons[mistakes.indexOf(m)] ?? ''}
    <div class="judged">
      {@render row(m, loses ? 'Mistake' : 'Fine', `${m.move.san}, ${loses ? 'a mistake' : 'fine'}`, movesCounted(reason, m))}
      {#if loses}<p>{toYou(reason, side)}</p>{:else if wrong(m)}<p><b>{markedForNothing(m)}</b> {toYou(whyNothingGoes(m) ?? '', side)}</p>{/if}
    </div>
  {/each}
  {#if works}
    {@const why = whatWorks(works, told[0]!)}
    <div class="judged">
      {@render row(works, 'Best', `${works.move.san}, a move that works`)}
      {#if why}<p>{toYou(why, side)}</p>{/if}
    </div>
  {/if}
{:else}
  <p class="lead"><strong>Which of {SIDE_NAMES[side]}’s moves are mistakes?</strong></p>
  <div class="three" role="group" aria-label="Moves that are mistakes">
    {#each three as { move } (move.uci)}
      <button type="button" aria-pressed={marked.includes(move.uci)} onclick={() => onmark(move.uci)}>{move.san}</button>
    {/each}
  </div>
{/if}

<style>
  .three { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 0.5rem; margin: 0.6rem 0; }
  .three button { min-height: 52px; padding-inline: 0; font-size: var(--type-18); font-weight: var(--weight-bold); border: 2px solid var(--line); background: none; color: var(--text); }
  .three button[aria-pressed='true'] { border-color: var(--wrong-ink); background: color-mix(in srgb, var(--arrow-threat) 14%, transparent); }
  .three button[aria-pressed='true']::before { content: '× ' / ''; color: var(--wrong-ink); }
  .judged { border-top: 1px solid var(--line); }
</style>
