import { MediaQuery } from 'svelte/reactivity';

// Whether the screen is phone-sized (up to 820 px wide), where the board frame stacks the panel
// under the board. Some parts move between the two: the Winning Chances graph sits under the board
// beside the panel, and folds into the panel on a phone.
const QUERY = '(max-width: 820px)';

/** Whether a Review lays its moves and words under the board, one at a time. */
export const reviewUnderBoard = new MediaQuery('(max-width: 979px), (max-height: 559px), (max-width: 1139px) and (orientation: portrait)');

class Narrow {
  on = $state(typeof matchMedia === 'function' && matchMedia(QUERY).matches);

  constructor() {
    if (typeof matchMedia !== 'function') return;
    matchMedia(QUERY).addEventListener('change', (e) => (this.on = e.matches));
  }
}

export const narrow = new Narrow();
