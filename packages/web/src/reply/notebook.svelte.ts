import { api } from '../lib/api.svelte.ts';
import { randomId } from '../lib/random-id.ts';
import { readRecord, startRecord, type Practice } from './practice.ts';

type Mode = 'loading' | 'ask' | 'saved' | 'session' | 'failed' | 'unreadable' | 'changed';

/** Never hold a local change out as saved until the transaction completes.
 * An unavailable record leaves a perfectly playable session. To carry on
 * without saving after a conflict, drop the stale copy rather than mixing them. */
export class Notebook {
  private handle?: Awaited<ReturnType<typeof api.openPractice>>;
  practice = $state.raw<Practice>(startRecord());
  mode = $state<Mode>('loading');
  busy = $state(false);
  saved = $derived(this.mode === 'saved');
  problem = $derived(this.mode === 'unreadable' || this.mode === 'changed');

  async open() {
    try {
      this.handle = await api.openPractice();
      if (this.handle.data === undefined) {
        this.mode = 'ask';
        return;
      }
      const data = readRecord(this.handle.data);
      if (!data) {
        this.mode = 'unreadable';
        return;
      }
      this.practice = data;
      this.mode = 'saved';
    } catch {
      this.mode = 'failed';
    }
  }

  async current() {
    const handle = this.handle;
    if (this.busy || !handle || !this.saved) return this.mode !== 'changed';
    try {
      if (await handle.current()) return true;
    } catch {
      // Storage or pairing no longer available. Never display stale answers.
    }
    this.invalidate();
    return false;
  }

  private invalidate() {
    this.mode = 'changed';
    this.handle = undefined;
    this.practice = startRecord();
  }

  async save(next: Practice, mode: 'keep' | 'forget' | 'update' = 'update'): Promise<boolean> {
    if (this.busy || this.mode === 'changed' || this.mode === 'loading' ||
        (this.mode === 'unreadable' && mode !== 'forget')) return false;
    this.busy = true;
    try {
      if (mode === 'keep' || this.saved || this.mode === 'unreadable') {
        if (!this.handle) return false;
        await this.handle.save(randomId(), mode === 'forget' ? undefined : next);
      }
      if (mode === 'forget' && this.mode !== 'failed') this.mode = 'session';
      if (mode === 'keep') this.mode = 'saved';
      this.practice = next;
      return true;
    } catch {
      this.invalidate();
      return false;
    } finally {
      this.busy = false;
    }
  }

  continueUnsaved() {
    this.handle = undefined;
    this.practice = startRecord();
    this.mode = 'failed';
  }
}

export const privacy = 'Keep this visit’s answers, moves, times and hints for next time in this browser only. Anyone using it can see them. Forget them in Record or pair again.';
