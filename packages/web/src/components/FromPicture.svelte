<script lang="ts">
  // A picture of a board becomes the position on the Board. The Player says what a picture can't:
  // who is to move, and what stands on a square that was hard to read.
  import { onDestroy } from 'svelte';
  import { SIDE_NAMES, type Side } from '@chess-coach/shared/chess';
  import { positionOf, sidesToMove, squareAt } from '../lib/picture/board-in-picture.ts';
  import { readPicture } from '../lib/picture/read-picture.ts';

  let { picture, onposition, onanother, ondone }: {
    picture: File;
    /** The position so far, seen as the picture is. */
    onposition: (fen: string, bottom: Side) => void;
    onanother: () => void;
    ondone: () => void;
  } = $props();

  const PIECES = [
    ['1', 'Empty'],
    ['K', 'White king'], ['Q', 'White queen'], ['R', 'White rook'], ['B', 'White bishop'], ['N', 'White knight'], ['P', 'White pawn'],
    ['k', 'Black king'], ['q', 'Black queen'], ['r', 'Black rook'], ['b', 'Black bishop'], ['n', 'Black knight'], ['p', 'Black pawn'],
  ] as const;
  const PLACES = Array.from({ length: 64 }, (_, place) => place);
  const SIDES: readonly Side[] = ['white', 'black'];

  let stage = $state<'reading' | 'read' | 'failed'>('reading');
  let squares = $state<string[]>([]);
  /** The board as it is in the picture, to compare with. */
  let src = $state('');
  onDestroy(() => URL.revokeObjectURL(src));
  /** The squares to choose a piece for: those hard to read, and any the Player adds. */
  let asked = $state<number[]>([]);
  /** The hard ones by name, for the first line: what to choose may be below a phone's fold. */
  let hard = $state('');
  let bottom = $state<Side>('white');
  let eitherSide = $state(false);
  /** The Player's own choice; until then, whoever is likelier. */
  let chosen = $state<Side>();
  const can = $derived(stage === 'read' ? sidesToMove({ squares }, bottom) : []);
  const byName = $derived(PLACES.toSorted((a, b) => squareAt(a, bottom).localeCompare(squareAt(b, bottom))));
  const toMove = $derived(chosen && can.includes(chosen) ? chosen : can[0]);

  // Another picture is another FromPicture: the Board keys it.
  // svelte-ignore state_referenced_locally
  void readPicture(picture).catch(() => undefined).then((reading) => {
    if (!reading) {
      stage = 'failed';
      return;
    }
    ({ squares, unsure: asked, bottom, eitherSide } = reading);
    hard = asked.map((place) => squareAt(place, bottom)).join(', ');
    src = URL.createObjectURL(reading.cut);
    stage = 'read';
    show();
  });

  function show(): void {
    const fen = toMove && positionOf(squares, bottom, toMove);
    if (fen) onposition(fen, bottom);
  }
</script>

<div class="from-picture">
  {#if src}<img {src} alt="The board you gave" />{/if}
  <div class="said">
    <p role="status">
      {#if stage === 'reading'}Reading your picture…
      {:else if stage === 'failed'}No board could be read in this picture. It works best with a screenshot that shows the whole board, straight from above.
      {:else if !toMove}No game can reach this position. Check the squares, and from which side it is seen.
      {:else}Does the board match your picture?{hard && ` Hard to read: ${hard}.`}{eitherSide ? ' Check from which side it is seen.' : ''}{/if}
    </p>
    {#if stage === 'read'}
      <fieldset>
        <legend>To move:</legend>
        {#each SIDES as side (side)}
          <label><input type="radio" name="to-move" value={side} checked={toMove === side} disabled={!can.includes(side)} onchange={() => { chosen = side; show(); }} /> {SIDE_NAMES[side]}</label>
        {/each}
        {#if can.length === 1}<span class="muted">{SIDE_NAMES[can[0]!]} is in check.</span>{/if}
      </fieldset>
      {#if asked.length}
        <fieldset>
          <legend>Check:</legend>
          {#each asked as place (place)}
            <label class="square">
              {squareAt(place, bottom)}
              <select bind:value={squares[place]} onchange={show}>
                {#each PIECES as [letter, name] (letter)}<option value={letter}>{name}</option>{/each}
              </select>
            </label>
          {/each}
        </fieldset>
      {/if}
      <fieldset>
        <legend>Seen from:</legend>
        {#each SIDES as side (side)}
          <label><input type="radio" name="bottom" value={side} bind:group={bottom} onchange={show} /> {SIDE_NAMES[side]}</label>
        {/each}
      </fieldset>
      <label>
        Change a square:
        <select value="" onchange={(e) => { asked.push(Number(e.currentTarget.value)); e.currentTarget.value = ''; }}>
          <option value="" disabled>Which?</option>
          {#each byName.filter((place) => !asked.includes(place)) as place (place)}<option value={place}>{squareAt(place, bottom)}</option>{/each}
        </select>
      </label>
    {/if}
  </div>
</div>
<div class="actions">
  {#if stage === 'read'}<button type="button" disabled={!toMove} onclick={ondone}>Done</button>{/if}
  <button type="button" class="secondary" onclick={onanother}>Another picture</button>
  {#if stage !== 'read'}<button type="button" class="secondary" onclick={ondone}>Cancel</button>{/if}
</div>

<style>
  .from-picture { display: flex; gap: 0.75rem; align-items: flex-start; }
  img { flex: none; width: 6rem; height: 6rem; }
  .said { flex: 1; min-width: 0; display: grid; gap: 0.35rem; font-size: var(--type-14); }
  p { margin: 0; }
  fieldset { display: flex; flex-wrap: wrap; align-items: center; column-gap: 0.6rem; margin: 0; padding: 0; border: 0; }
  legend { float: left; padding: 0; }
  label { display: inline-flex; align-items: center; gap: 0.35rem; min-height: 44px; }
  .actions { display: flex; flex-wrap: wrap; gap: 0.5rem; }
</style>
