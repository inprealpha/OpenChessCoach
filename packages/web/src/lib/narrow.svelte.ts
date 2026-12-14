// The compact board frame suits a phone in either orientation and short windows.
// The Winning Chances graph folds into the reading panel at these sizes.
const QUERY = '(max-width: 820px), (max-height: 559px)';

class Narrow {
  on = $state(typeof matchMedia === 'function' && matchMedia(QUERY).matches);

  constructor() {
    if (typeof matchMedia !== 'function') return;
    matchMedia(QUERY).addEventListener('change', (e) => (this.on = e.matches));
  }
}

export const narrow = new Narrow();
