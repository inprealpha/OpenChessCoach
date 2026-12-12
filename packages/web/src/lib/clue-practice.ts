// Repeating the first pair must not postpone the follow-up.
const KEY = 'change-one-clue:follow-up';
const TWO_DAYS = 2 * 24 * 60 * 60 * 1000;

export function clueDue(): boolean {
  try {
    const due = Number(localStorage.getItem(KEY));
    return due > 0 && due <= Date.now();
  } catch {
    return false;
  }
}

export function finishClue(followUp: boolean): void {
  try {
    if (followUp) localStorage.setItem(KEY, 'done');
    else if (!localStorage.getItem(KEY)) localStorage.setItem(KEY, String(Date.now() + TWO_DAYS));
  } catch {
    // Practice, including switching sides, still works without device storage.
  }
}
