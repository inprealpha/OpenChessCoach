/** How many games are read or saved before other work gets its turn. */
export const READ_AT_ONCE = 20;

/** Lets everything else that waits go first: other requests on the desktop, the Player's touch on a phone. */
export const breathe = (): Promise<void> => new Promise((resolve) => (typeof setImmediate === 'function' ? setImmediate(resolve) : setTimeout(resolve)));
