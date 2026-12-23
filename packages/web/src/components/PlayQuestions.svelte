<script lang="ts">
  // What a Player wonders about their own play, answered from their games (ADR 0020). The desktop counts
  // an answer when its question is opened; nothing here is kept.
  import { FIRST_QUESTIONS, PLAY_TOPICS, QUESTIONS, type PlayTopic } from '@chess-coach/shared/play-questions';
  import type { PlayQuestionAnswer } from '@chess-coach/shared/protocol';
  import { api, ApiError } from '../lib/api.svelte.ts';
  import Icon from '../score/Icon.svelte';

  /** In the order the desktop gives this Player, once per visit so nothing moves under a finger. */
  let topics = $state.raw<PlayTopic[] | null>(null);
  let everything = $state(false);
  let open = $state<PlayTopic[]>([]);
  let answers = $state.raw<Partial<Record<PlayTopic, PlayQuestionAnswer | { error: string }>>>({});

  async function count(topic: PlayTopic): Promise<void> {
    let answer: PlayQuestionAnswer | { error: string };
    try {
      answer = await api.request('play.answer', { topic });
    } catch (err) {
      answer = { error: err instanceof ApiError ? err.message : 'That didn’t work. Try again.' };
    }
    answers = { ...answers, [topic]: answer };
  }

  function toggle(topic: PlayTopic): void {
    if (open.includes(topic)) open = open.filter((t) => t !== topic);
    else {
      open = [...open, topic];
      void count(topic);
    }
  }

  $effect(() => {
    void api.reconnects;
    if (topics || api.state !== 'online') return;
    void api.request('play.questions', {}).then((r) => { topics = r.topics; }, () => { topics = PLAY_TOPICS; });
  });
  $effect(() => {
    const again = () => open.forEach((t) => void count(t));
    api.onPlayAnswers = again;
    return () => { if (api.onPlayAnswers === again) api.onPlayAnswers = null; };
  });
</script>

<section class="card" aria-label="Questions about your play">
  <h2>Questions about your play</h2>
  <p class="muted">Answered from your own games, and only as surely as they allow.</p>
  <ul>
    {#each (topics ?? PLAY_TOPICS).slice(0, everything ? undefined : FIRST_QUESTIONS) as t (t)}
      {@const shown = open.includes(t)}
      {@const a = answers[t]}
      <li>
        <h3><button type="button" class:shown aria-expanded={shown} aria-controls={shown ? `play-${t}` : undefined} onclick={() => toggle(t)} disabled={!shown && api.state !== 'online'}>{QUESTIONS[t]} <Icon name="right" size={16} /></button></h3>
        {#if shown}
          <div class="answer" id={`play-${t}`} aria-live="polite">
            {#if !a}<p class="muted">Counting…</p>
            {:else if 'error' in a}<p class="error">{a.error}</p>
            {:else}
              <p><strong>{a.answer.answer}</strong></p>
              {#each a.answer.because as line (line)}<p class="muted">{line}</p>{/each}
              {#if a.again}<a href={`#/second-chances?position=${encodeURIComponent(a.again)}`}>Play one of these positions again</a>{/if}
              {#if a.looking}<p class="muted">Your desktop has looked through {a.looking.done} of {a.looking.total} games. This follows along.</p>{/if}
            {/if}
          </div>
        {/if}
      </li>
    {/each}
  </ul>
  {#if !everything}<button type="button" class="more" onclick={() => (everything = true)}>More questions</button>{/if}
</section>

<style>
  .card { min-width: 0; margin: 0; padding: 0; background: none; border: 0; border-radius: 0; overflow-wrap: anywhere; }
  h2 { font-size: 1.25rem; line-height: 1.2; font-weight: 680; letter-spacing: -.036em; margin: 0; padding: 0 0 10px; border-bottom: 1px solid var(--text); }
  h3 { margin: 0; font-size: 1rem; }
  ul { margin: 6px 0 0; padding: 0; list-style: none; }
  li { border-bottom: 1px solid var(--line); }
  p { margin: 0 0 6px; }
  .muted { font-size: .9rem; line-height: 1.4; }
  h2 + .muted { margin-top: 10px; }
  button { min-height: var(--tap); background: none; border: 0; border-radius: 0; padding: 0; color: var(--text); font-size: 1rem; }
  li button { display: flex; align-items: center; justify-content: space-between; gap: 12px; width: 100%; text-align: left; font-weight: 570; letter-spacing: -.015em; }
  li button :global(svg) { flex: none; color: var(--muted); transition: transform .15s; }
  li button.shown :global(svg) { transform: rotate(90deg); }
  .answer { padding: 0 0 10px; }
  .answer strong { font-size: 1.15rem; letter-spacing: -.025em; }
  .answer a { display: inline-flex; align-items: center; min-height: var(--tap); font-size: .9rem; font-weight: 620; color: var(--accent); text-decoration: none; }
  .answer a:hover { text-decoration: underline; }
  .more { color: var(--accent); font-size: .9rem; font-weight: 620; }
  @media (prefers-reduced-motion: reduce) { li button :global(svg) { transition: none; } }
</style>
