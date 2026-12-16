<script lang="ts">
  import { counts, dismiss, firstResult, returns, startRecord, type Preference } from './practice.ts';
  import { exercise, notation } from './positions.ts';
  import { attemptLabel, takeaway } from './story.ts';
  import { privacy, type Notebook } from './notebook.svelte.ts';

  let { book, pending, onclear }: {
    book: Notebook;
    pending?: string | undefined;
    onclear: () => void;
  } = $props();

  const hints = {
    auto: 'Decide as we go',
    point: 'Mark the square',
    turn: 'Let me try the other side',
  };
  const kinds = ['point', 'turn'] as const;
  const options = Object.keys(hints) as Preference[];
  const helps = {
    auto: 'After a miss I usually mark a square. If you’ve tried the idea again without help, I can use that answer to pick a hint.',
    point: 'Show me where to look in the second position.',
    turn: 'Turn the board and let me try the attack before I defend.',
  };
  const results = { found: 'found a reason', missed: 'tried another answer', shown: 'asked to see it' };
  const forecasts = { yes: 'Mate', no: 'No mate', unsure: 'Not sure' };
  const selected = $derived(book.practice.preference);
  // During a question even aggregate counts must not leak the result.
  const record = $derived(pending ? dismiss(book.practice, pending) : book.practice);
  const totals = $derived(counts(record));
  const follow = $derived(returns(record, Date.now()));
  const list = $derived(record.entries.filter(e => !!e.answer).reverse());
  const unanswered = $derived(record.entries.filter(e => e.opened !== undefined && !e.answer).reverse());
  const latest = $derived(list[0]?.answer ? takeaway(exercise(list[0].id), list[0].answer) : undefined);
  let confirm = $state<string>();

  async function remove(id: string) {
    const ok = id === 'all'
      ? await book.save(startRecord(), 'forget')
      : await book.save(dismiss(book.practice, id));
    confirm = undefined;
    if (ok && id === 'all') onclear();
  }
</script>

<section class="rr-record" aria-label="Practice record">
  <div class="rr-kicker">
    <span>{book.saved ? 'This browser' : 'This visit'}</span>
    <span>{totals.answers} {totals.answers === 1 ? 'answer' : 'answers'}</span>
  </div>
  {#if latest}
    <h2>{latest.title}</h2>
    <p>{latest.more}</p>
  {:else}
    <h2>Can you see the reply?</h2>
  {/if}
  {#if !totals.answers}
    <p>Your first answer on each board will appear here. You can leave any question unfinished.</p>
  {:else}
    {#if totals.answers > totals.helped}
      <h3>Before help</h3>
    {:else}
      <p>No unaided predictions yet.</p>
    {/if}
    <dl>
      {#if totals.answers > totals.helped}
        <div><dt>Right prediction and reason</dt><dd>{totals.demonstrated} of {totals.answers - totals.helped}</dd></div>
      {/if}
      {#if totals.mates}<div><dt>Predicted mate when there was one</dt><dd>{totals.saw} of {totals.mates}</dd></div>{/if}
      {#if totals.noMate}<div><dt>Ruled out mate correctly</dt><dd>{totals.safe} of {totals.noMate}</dd></div>{/if}
      <div><dt>Saw the capture first or unsure</dt><dd>{totals.helped}</dd></div>
    </dl>
  {/if}

  <details>
    <summary>Which hint should I offer? <small>{hints[selected]}</small></summary>
    <fieldset disabled={book.busy}>
      <legend class="visually-hidden">Hint preference</legend>
      {#each options as key (key)}
        <label>
          <input type="radio" name="hint" checked={key === selected}
            onchange={() => book.save({ ...book.practice, preference: key })}/>
          <span><strong>{hints[key]}</strong><small>{helps[key]}</small></span>
        </label>
      {/each}
    </fieldset>
    <h3>On a new board</h3>
    <p>A fresh test can appear 2 to 21 days after a hint. Practising the same idea sooner can take its place.</p>
    {#each kinds as kind (kind)}
      {@const row = follow[kind]}
      <p><strong>{hints[kind]}</strong><br />
        {#if !row.offered}No follow-up in the last 21 days.
        {:else}{row.offered} offered · {row.tried} tried without help · {row.shown} correct with a reason.
        {/if}
      </p>
    {/each}
    {#if selected === 'auto' && (follow.point.tried || follow.turn.tried)}
      <p>After a miss, I look at your latest unaided test of that idea. If you showed why, I offer the earlier hint again. Otherwise I try the other one. You can always change it.</p>
    {/if}
    <p>Different positions and visits can affect these counts. They don’t tell us which hint caused a result.</p>
  </details>

  {#if list.length}
    <h3>First answers</h3>
    {#each list as entry (entry.id)}
      {#if entry.answer}
        {@const answer = entry.answer}
        {@const q = exercise(entry.id)}
        {@const read = firstResult(entry.id, answer)}
        <details>
          <summary>
            {notation(q.first.take)} · {read.mate ? 'Mate' : 'No mate'}
            <small>{new Date(answer.at).toLocaleDateString()} · {forecasts[answer.predicted]} · {attemptLabel(q, answer)}</small>
          </summary>
          <p>{answer.after ? 'You looked at the position after the capture first.' : 'You answered before seeing the capture.'}
            {#if answer.attempt === 'mate'}{q.first.result === 'mate' ? 'You saw mate after the check.' : 'You saw no escape.'}
            {:else if answer.attempt}You tried {attemptLabel(q, answer)}.{/if}
            {#if read.demonstrated}Your prediction and your reason both worked.{/if}
          </p>
          {#if answer.hint}
            <p>With help · {hints[answer.hint]}{#if answer.practice} · {results[answer.practice]}{/if}.</p>
          {/if}
          {#if confirm === entry.id}
            <p>Remove this answer? The position will still count as seen.</p>
            <div class="rr-actions">
              <button onclick={() => confirm = undefined}>Cancel</button>
              <button class="rr-primary" disabled={book.busy} onclick={() => remove(entry.id)}>Remove</button>
            </div>
          {:else}
            <button class="rr-link" onclick={() => confirm = entry.id}>Remove this answer</button>
          {/if}
        </details>
      {/if}
    {/each}
  {/if}

  {#if unanswered.length}
    <details>
      <summary>Opened without an answer · {unanswered.length}</summary>
      <p>These positions count as seen. They don’t count as answers.</p>
      <dl>
        {#each unanswered as entry (entry.id)}
          <div>
            <dt>{notation(exercise(entry.id).start)}</dt>
            <dd>{new Date(entry.opened!).toLocaleString(undefined, { dateStyle: 'short', timeStyle: 'short' })}</dd>
          </div>
        {/each}
      </dl>
    </details>
  {/if}

  <h3>Where this lives</h3>
  {#if book.mode === 'failed'}
    <p>Saving is unavailable. This visit ends when you leave this page. An earlier record may still be on this device.</p>
  {:else if book.saved}
    <p>This browser keeps your practice across visits, including positions opened without an answer. Anyone using it can see your answers, moves, times and hints. Resetting the pairing clears this record.</p>
  {:else}
    <p>This visit ends when you leave this page.</p>
    <p>{privacy}</p>
    <button class="rr-primary" disabled={book.busy} onclick={() => book.save(book.practice, 'keep')}>Keep a record</button>
  {/if}
  <p>Nothing in your practice record goes to the desktop or the Coach.</p>
  {#if confirm === 'all'}
    <p>Forget the whole record, including your hint preference, and stop saving?</p>
    <div class="rr-actions">
      <button onclick={() => confirm = undefined}>Cancel</button>
      <button class="rr-primary" disabled={book.busy} onclick={() => remove('all')}>Forget everything</button>
    </div>
  {:else}
    <button class="rr-link" onclick={() => confirm = 'all'}>{book.saved ? 'Forget this record' : 'Clear this visit'}</button>
  {/if}
</section>
