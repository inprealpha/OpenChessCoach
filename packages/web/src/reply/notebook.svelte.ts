import { PracticeBook } from '../lib/practice-book.svelte.ts';
import { readRecord, startRecord, type Practice } from './practice.ts';

export class Notebook extends PracticeBook<Practice> {
  constructor() {
    super('reply', startRecord, readRecord);
  }
}

export const privacy = 'Save this visit and future visits in this browser. Keep the positions you open, even without an answer, plus your answers, moves, times, hints and hint preference. Anyone using it can see them. Stop saving and forget everything in Record.';
