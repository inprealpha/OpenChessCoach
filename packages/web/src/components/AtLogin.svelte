<script lang="ts">
  // Whether the desktop starts the app when its owner logs in. Offered where a phone is paired: a
  // phone finds nothing the evening after the desktop was off, unless somebody opened the app.
  import { api, ApiError } from '../lib/api.svelte.ts';

  let { on }: { on: boolean } = $props();
  const onMac = navigator.platform.startsWith('Mac');
  /** What the desktop said after a change, until then what it said with the QR code. */
  let now = $state<boolean>();
  let failed = $state('');

  async function change(box: HTMLInputElement): Promise<void> {
    failed = '';
    try {
      now = (await api.request('app.atLogin', { on: box.checked })).on;
    } catch (err) {
      failed = err instanceof ApiError ? err.message : 'Could not change it.';
    }
    box.checked = now ?? on;
  }
</script>

<label>
  <input type="checkbox" checked={now ?? on} onchange={(e) => change(e.currentTarget)} />
  Start OpenChessCoach when you log in to this desktop
</label>
<p class="muted">On your Wi-Fi, your phone then finds it after a restart too. No browser opens.{onMac ? ' Your Mac may show a notice that it can run in the background.' : ''}</p>
{#if failed}<p class="error" role="alert">{failed}</p>{/if}

<style>
  label { display: flex; align-items: center; gap: 10px; margin-top: 8px; min-height: var(--tap); cursor: pointer; }
  input { flex: none; width: 22px; height: 22px; margin: 0; }
  p { margin: 0 0 0.5rem 32px; font-size: var(--type-14); }
</style>
