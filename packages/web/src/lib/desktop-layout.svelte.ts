// Keep the two-column Focus view available on a large display. A narrower
// window always uses the simpler frame without changing the saved choice.
import { MediaQuery } from 'svelte/reactivity';
import { choiceOf, rememberChoice } from './folds.ts';

export const layouts = ['Analysis', 'Focus'] as const;
export const widths = ['Board', 'Balanced', 'Coach'] as const;

export class DesktopLayout {
  #wide = new MediaQuery('(min-width: 75em) and (min-height: 43.75em)');
  #key: string;
  layout = $state<(typeof layouts)[number]>('Analysis');
  width = $state<(typeof widths)[number]>('Balanced');

  constructor(key: string, initial: (typeof layouts)[number] = 'Analysis') {
    this.#key = key;
    this.layout = choiceOf(key + '-layout', layouts, initial);
    this.width = choiceOf(key + '-width', widths, 'Balanced');
  }

  get wide(): boolean {
    return this.#wide.current;
  }

  get analysis(): boolean {
    return this.wide && this.layout === 'Analysis';
  }

  pick(mode: (typeof layouts)[number]): void {
    this.layout = mode;
    rememberChoice(this.#key + '-layout', mode);
  }

  resize(index: number): void {
    this.width = widths[index] ?? 'Balanced';
    rememberChoice(this.#key + '-width', this.width);
  }
}
