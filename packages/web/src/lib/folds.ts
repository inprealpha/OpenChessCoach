// Whether the Player last opened or closed each collapsible section, remembered on this device.
// Read synchronously before the first paint, so nothing jumps, and wrapped so blocked storage only
// loses the memory, never the screen. Not the offline store (lib/storage.ts), which is
// asynchronous and holds the pairing token and games.
const PREFIX = 'fold:';

/** Whether the section `name` was left open, or `fallback` when this device never said. */
export function foldOpen(name: string, fallback: boolean): boolean {
  try {
    const v = localStorage.getItem(PREFIX + name);
    return v === null ? fallback : v === '1';
  } catch {
    return fallback;
  }
}

/** Remembers whether the section `name` is open. */
export function rememberFold(name: string, open: boolean): void {
  try {
    localStorage.setItem(PREFIX + name, open ? '1' : '0');
  } catch {
    // Storage is blocked: the section still opens and closes, it just isn't remembered.
  }
}

/** Which of `options` the Player last picked for `name` (a panel's tab) on this device, or `fallback`. */
export function choiceOf<T extends string>(name: string, options: readonly T[], fallback: T): T {
  try {
    const v = localStorage.getItem(`choice:${name}`);
    return options.find((o) => o === v) ?? fallback;
  } catch {
    return fallback;
  }
}

/** Any words kept under `name` with rememberChoice, or none. */
export function wordsOf(name: string): string {
  try {
    return localStorage.getItem(`choice:${name}`) ?? '';
  } catch {
    return '';
  }
}

/** Remembers the Player's pick for `name`. */
export function rememberChoice(name: string, value: string): void {
  try {
    localStorage.setItem(`choice:${name}`, value);
  } catch {
    // Storage is blocked: the pick still holds, it just isn't remembered.
  }
}
