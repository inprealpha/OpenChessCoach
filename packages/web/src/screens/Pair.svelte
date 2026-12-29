<script lang="ts">
  // Shown to a device without a valid token: it is refused until it pairs.
  import { api } from '../lib/api.svelte.ts';
  import { fromHomeScreen } from '../lib/this-device.ts';

  let code = $state('');
  let busy = $state(false);

  async function submit(e: SubmitEvent): Promise<void> {
    e.preventDefault();
    busy = true;
    const ok = await api.pair(code.trim());
    busy = false;
    if (ok) location.reload();
  }
</script>

<section class="screen page narrow">
  {#if fromHomeScreen}
    <header><h1>Pair the app on your Home Screen</h1></header>
    <p>
      The app here has its own pairing, apart from Safari’s, so it asks once more. Type the pairing code: it’s in Settings on your
      desktop, and in Settings when you open the app in Safari on this phone.
    </p>
  {:else}
    <header><h1>This device isn’t paired</h1></header>
    <p>
      To use the Coach, scan the QR code shown in the terminal on your desktop, or open Settings on a paired device. You can also
      type the pairing code here.
    </p>
    <p>On the desktop itself, open OpenChessCoach again and it pairs this browser.</p>
  {/if}
  <form onsubmit={submit}>
    <label for="pair-code">Pairing code</label>
    <input id="pair-code" bind:value={code} autocomplete="one-time-code" autocapitalize="characters" spellcheck="false" />
    <button type="submit" disabled={busy || !code.trim()}>Pair this device</button>
  </form>
  {#if api.pairError}<p class="error" role="alert">{api.pairError}</p>{/if}
</section>

<style>
  form { display: flex; gap: 0.5rem; flex-wrap: wrap; align-items: center; }
  label { width: 100%; font-weight: var(--weight-strong); }
</style>
