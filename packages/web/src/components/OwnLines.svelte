<script lang="ts">
  // Lines in the Player's own words that the Coach goes by, with a box to add one: how they want to be taught (Settings).
  // Without a `label` they can only be taken out: what is so about them (the Player Profile) is said in the conversation.
  import { tick } from 'svelte';
  import { MAX_WISH_LENGTH, MAX_WISHES, withWish } from '@chess-coach/shared/coach/wishes';

  interface Props {
    lines: readonly string[];
    label?: string;
    /** Saves the list, and says whether it did. */
    keep: (lines: string[]) => Promise<boolean>;
    /** Where the keyboard goes on once a pressed button has gone. */
    heading: HTMLElement | undefined;
    disabled?: boolean;
  }
  let { lines, label, keep, heading, disabled = false }: Props = $props();
  let typed = $state('');
  let box = $state<HTMLInputElement>();
  const id = $props.id();

  /** Add and Delete go or are switched off once pressed: the keyboard's place moves to the heading, and stays in the field. */
  async function save(next: string[]): Promise<boolean> {
    if (!(await keep(next))) return false;
    await tick();
    if (document.activeElement !== box) heading?.focus({ preventScroll: true });
    return true;
  }

  async function add(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    if (typed.trim() && (await save(withWish(lines, typed)))) typed = '';
  }
</script>

{#if lines.length}
  <ul>
    {#each lines as line (line)}
      <li>
        <span>{line}</span>
        <button type="button" class="secondary" aria-label="Delete “{line}”" {disabled} onclick={() => save(lines.filter((l) => l !== line))}>Delete</button>
      </li>
    {/each}
  </ul>
{/if}
{#if !label}
  <!-- Nothing to add here. -->
{:else if lines.length < MAX_WISHES}
  <form onsubmit={add}>
    <label class="visually-hidden" for={id}>{label}</label>
    <input {id} type="text" bind:this={box} bind:value={typed} maxlength={MAX_WISH_LENGTH} autocomplete="off" placeholder={label} />
    <button type="submit" class="secondary" disabled={disabled || !typed.trim()}>Add</button>
  </form>
{:else}
  <p class="muted">{MAX_WISHES} lines is the most. Delete one to add another.</p>
{/if}

<style>
  ul { list-style: none; margin: 0; padding: 0; }
  li { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 5px 0; border-bottom: 1px solid var(--line); font-size: var(--type-15); }
  li span { min-width: 0; overflow-wrap: anywhere; }
  button { margin: 0; flex: none; }
  form { display: flex; gap: 8px; margin-top: 12px; }
  form input { flex: 1; min-width: 0; width: auto; height: auto; min-height: var(--tap); cursor: text; }
  p { margin: 10px 0 0; font-size: var(--type-14); }
</style>
