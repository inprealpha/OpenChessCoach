<script lang="ts" generics="T extends string">
  // The tabs at the top of a board screen's panel (the Review's Moments, Moves and Overview; the
  // Board's Lines, Moves and Coach), stuck to the panel's top while its content scrolls. Each tab
  // controls the tab panel `panel-<id>`, which the screen draws with `hidden` when it isn't picked.
  // As the WAI-ARIA tabs pattern has it, Tab reaches the picked tab only, and ← → Home End move
  // between the tabs and pick them once the keyboard has brought the focus there; the tablist then
  // takes those keys, so the step buttons' keys don't also step the board.
  import { tick } from 'svelte';

  interface Tab {
    id: T;
    /** What the tab says. */
    name: string;
    /** Its accessible name, where it says more than `name` ("Overview, not read yet"). */
    label?: string;
    /** A dot after its name: something in it not read yet. */
    dot?: boolean;
  }

  let { tabs, current, label, onpick, action }: {
    tabs: readonly Tab[];
    current: T;
    label: string;
    onpick: (id: T) => void;
    /** A board action kept beside the tabs as the move list scrolls. */
    action?: { text: string; label: string; run: () => void };
  } = $props();

  let list = $state<HTMLDivElement>();
  /** The focus came into the tabs with a click or a tap, not the keyboard. */
  let byPointer = false;

  function onfocusout(e: FocusEvent): void {
    if (!list?.contains(e.relatedTarget as Node | null)) byPointer = false;
  }

  async function onkeydown(e: KeyboardEvent): Promise<void> {
    if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    // Only for a Player moving through the tabs by keyboard: a tab clicked with the mouse keeps the
    // focus too, and there ← → still step the board, as on every board screen.
    if (byPointer) return;
    const at = tabs.findIndex((t) => t.id === current);
    const to = { ArrowLeft: at - 1, ArrowRight: at + 1, Home: 0, End: tabs.length - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    const next = tabs[(to + tabs.length) % tabs.length];
    if (!next) return;
    onpick(next.id);
    await tick();
    list?.querySelector<HTMLButtonElement>(`#tab-${next.id}`)?.focus();
  }
</script>

<div class="tabs" class:with-action={action}>
  <div class="list" role="tablist" aria-label={label} tabindex="-1" bind:this={list} {onkeydown} {onfocusout} onpointerdown={() => (byPointer = true)}>
    {#each tabs as t (t.id)}
      <button
        type="button"
        role="tab"
        id={`tab-${t.id}`}
        aria-controls={`panel-${t.id}`}
        aria-selected={current === t.id}
        tabindex={current === t.id ? 0 : -1}
        class:on={current === t.id}
        onclick={() => onpick(t.id)}
        aria-label={t.label}>{t.name}{#if t.dot}<span class="new-dot" aria-hidden="true"></span>{/if}</button
      >
    {/each}
  </div>
  {#if action}
    <button type="button" class="link action" aria-label={action.label} onclick={action.run} title={action.label}><span>{action.text}</span><span class="small">Plan</span></button>
  {/if}
</div>

<style>
  .tabs {
    display: flex;
    align-items: center;
    position: sticky;
    top: 0;
    z-index: 1;
    margin-inline: calc(-1 * var(--panel-pad));
    padding: 0.25rem 0.5rem;
    background: var(--rail);
    color: white;
    --focus: var(--cream);
  }
  .list { flex: 1 1 auto; display: flex; justify-content: stretch; min-width: 0; overflow-x: auto; scrollbar-width: thin; }
  .list:focus { outline: none; }
  .list button, .action {
    color: inherit;
    min-height: var(--tap);
    min-width: var(--tap);
    background: transparent;
    padding: 0.4rem 0.55rem;
    font-size: 0.9rem;
    font-weight: 600;
    border: 0;
    border-radius: var(--control);
    white-space: nowrap;
    outline-offset: -3px;
  }
  .list button { flex: 1 0 auto; }
  .list button:not(.on):hover, .action:hover { background: rgb(255 255 255 / 12%); }
  .list button.on { background: var(--cream); color: var(--rail); outline-color: var(--rail); }
  .action { margin-left: 0.5rem; color: var(--cream); }
  .small { display: none; }
  .new-dot { display: inline-block; width: 0.425rem; height: 0.425rem; margin-left: 0.25rem; border-radius: 50%; background: var(--cream); vertical-align: 0.15rem; }
  @container (max-width: 30rem) {
    .list button, .action { font-size: 0.825rem; padding-inline: 0.35rem; }
    .action { margin-left: 0.25rem; }
  }
  @container (max-width: 23rem) {
    .action span { display: none; }
    .action .small { display: inline; }
    .list button, .action { padding-inline: 0.2rem; }
  }
  @container (max-width: 18rem) {
    .list button, .action { font-size: 0.75rem; padding-inline: 0; letter-spacing: -0.02em; }
    .action { margin-left: 0.15rem; }
    .new-dot { margin-left: 0.1rem; }
  }
  @media (max-width: 820px), (max-height: 559px) {
    .tabs { padding: 0 0.25rem; }
    :global(.panel:has(.sheet-handle)) .tabs { padding-right: var(--tap); }
    /* A narrow highlight inside a full 44px target. */
    .list button.on { background: none; position: relative; z-index: 0; outline-color: var(--cream); }
    .list button.on::before { content: ''; position: absolute; inset: 0.35rem 0; border-radius: 9px; background: var(--cream); z-index: -1; }
  }
</style>
