<script lang="ts">
  // A line on a desktop's main menu, until a phone is paired: how to play on the phone, once the Player asks.
  import { tick } from 'svelte';
  import PhonePairing from './PhonePairing.svelte';
  import { phone } from '../lib/phone.svelte.ts';
  import { onPhoneOrTablet } from '../lib/this-device.ts';

  /** While it is, the news that the phone is paired stays. */
  let open = $state(false);
  let summary = $state<HTMLElement>();

  // The QR code and what stood beside it go once the phone pairs, with the focus if it was there.
  $effect(() => {
    if (open && phone.info?.phone.paired) void tick().then(() => { if (document.activeElement === document.body) summary?.focus(); });
  });
</script>

{#if !onPhoneOrTablet && phone.info && (open || !phone.info.phone.paired)}
  <section aria-labelledby="phone-title">
    <details bind:open>
      <summary id="phone-title" bind:this={summary}>Use it on your phone</summary>
      {#if open}
        {#if !phone.info.phone.paired}<p>Keep your pairing code private.</p>{/if}
        <PhonePairing info={phone.info} />
      {/if}
    </details>
  </section>
{/if}

<style>
  section { border-top: 1px solid var(--line); max-width: 45rem; }
  summary { display: flex; align-items: center; min-height: var(--tap); font-size: var(--type-16); font-weight: var(--weight-bold); letter-spacing: var(--space-tight); }
  p { margin: 0 0 12px; font-size: var(--type-14); }
  details[open] { padding-bottom: 14px; }
</style>
