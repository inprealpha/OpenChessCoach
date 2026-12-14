import { api } from './api.svelte.ts';
import { randomId } from './random-id.ts';
import type { PracticeSlot } from './storage.ts';

type Mode = 'loading' | 'ask' | 'saved' | 'session' | 'failed' | 'unreadable' | 'changed';

/** Never hold a local change out as saved until the transaction completes.
 * An unavailable record leaves a perfectly playable session. To carry on
 * without saving after a conflict, drop the stale copy rather than mixing them. */
export class PracticeBook<T> {
  private readonly slot: PracticeSlot;
  private readonly startRecord: () => T;
  private readonly readRecord: (data: unknown) => T | null | undefined;
  private handle?: Awaited<ReturnType<typeof api.openPractice>>;
  private writing?: Promise<void>;
  declare practice: T;
  mode = $state<Mode>('loading');
  busy = $state(false);
  saved = $derived(this.mode === 'saved');
  problem = $derived(this.mode === 'unreadable' || this.mode === 'changed');

  constructor(slot: PracticeSlot, startRecord: () => T, readRecord: (data: unknown) => T | null | undefined) {
    this.slot = slot;
    this.startRecord = startRecord;
    this.readRecord = readRecord;
    this.practice = $state.raw(startRecord());
  }

  async open() {
    this.mode = 'loading';
    try {
      this.handle = await api.openPractice(this.slot);
      if (this.handle.data === undefined) {
        this.mode = 'ask';
        return;
      }
      const data = this.readRecord(this.handle.data);
      if (data === undefined || data === null) {
        this.mode = 'unreadable';
        return;
      }
      this.practice = data;
      this.mode = 'saved';
    } catch {
      this.mode = 'failed';
    }
  }

  async current(): Promise<boolean> {
    // Coming back during a save still needs a check, against its committed
    // revision. The save handles its own failure.
    if (this.writing) {
      try { await this.writing; } catch { return false; }
    }
    const handle = this.handle;
    if (!handle || !this.saved) return this.mode !== 'changed';
    const before = this.practice;
    let fresh = false;
    try {
      fresh = await handle.current();
    } catch {
      // Storage or pairing no longer available. Never display stale answers.
    }
    // A delayed read must not reopen or invalidate a different visit.
    if (this.handle !== handle || !this.saved) return false;
    if (this.writing || before !== this.practice) return this.current();
    if (!fresh) this.invalidate();
    return fresh;
  }

  private invalidate() {
    this.mode = 'changed';
    this.handle = undefined;
    this.practice = this.startRecord();
  }

  async save(next: T, mode: 'keep' | 'forget' | 'update' = 'update'): Promise<boolean> {
    if (this.busy || this.mode === 'changed' || this.mode === 'loading' ||
        (this.mode === 'unreadable' && mode !== 'forget')) return false;
    this.busy = true;
    try {
      if (mode === 'keep' || this.saved || this.mode === 'unreadable') {
        if (!this.handle) return false;
        this.writing = this.handle.save(randomId(), mode === 'forget' ? undefined : next);
        await this.writing;
      }
      if (mode === 'forget' && this.mode !== 'failed') this.mode = 'session';
      if (mode === 'keep') this.mode = 'saved';
      this.practice = next;
      return true;
    } catch {
      this.invalidate();
      return false;
    } finally {
      this.writing = undefined;
      this.busy = false;
    }
  }

  continueUnsaved() {
    this.handle = undefined;
    this.practice = this.startRecord();
    this.mode = 'failed';
  }
}
