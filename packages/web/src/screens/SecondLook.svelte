<script lang="ts">
  import { onMount } from 'svelte';
  import type { ResponseBody } from '@chess-coach/shared/protocol';
  import PracticeBoard from '../components/PracticeBoard.svelte';
  import PracticeRecord from '../components/PracticeRecord.svelte';
  import { api, ApiError } from '../lib/api.svelte.ts';

  let result = $state.raw<ResponseBody<'practice.next'>>();
  let error = $state('');
  let loading = $state(false);
  async function start(): Promise<void> {
    if (loading) return;
    error = '';
    result = undefined;
    loading = true;
    try {
      await api.whenOnline();
      result = await api.request('practice.next', {});
    } catch (err) {
      error = err instanceof ApiError ? err.message : 'Couldn’t open a turn. Try again.';
    } finally {
      loading = false;
    }
  }
  onMount(() => { void start(); });
</script>

{#if result?.turn}
  {#key result.turn}
    <PracticeBoard turn={result.turn} onnext={start} />
  {/key}
{:else}
  <section class="screen waiting">
    <h1>Second look</h1>
    <div class="card">
    {#if api.state === 'offline'}
      <p role="status">Your games are on the desktop. Reconnect to try a turn.</p>
    {:else if error}
      <p role="alert" class="error">{error}</p>
    {:else if result}
      <p>No new turn in your recent games. Second look checks up to twelve games for a choice from move five on. Try playing or importing another game.</p>
      <PracticeRecord record={result.record} />
    {:else}
      <p role="status">Finding a turn…</p>
    {/if}
    <div class="actions">
    {#if !loading && (error || result) && api.state === 'online'}
      <button type="button" onclick={start}>Check again</button>
    {/if}
    <a class="button secondary" href="#/games">Back to games</a>
    </div>
    </div>
  </section>
{/if}

<style>
  .waiting { --page: 36rem; }
  .card { display: grid; gap: 1rem; }
  p { margin: 0; }
  .actions { display: flex; gap: 0.75rem; align-items: center; flex-wrap: wrap; }
  a { font-weight: 600; }
</style>
