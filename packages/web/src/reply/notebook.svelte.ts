import { PracticeBook } from '../lib/practice-book.svelte.ts';
import { readRecord, startRecord, type Practice } from './practice.ts';

export class Notebook extends PracticeBook<Practice> {
  constructor() {
    super('reply', startRecord, readRecord);
  }
}

export const privacy = 'Keep this visit’s answers, moves, times and hints for next time in this browser only. Anyone using it can see them. Forget them in Record or pair again.';
