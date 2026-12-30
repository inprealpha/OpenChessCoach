// A tiny hash router: #/menu, #/lesson/italian-game, #/review/12?ply=9 ...
import { tick } from 'svelte';
import { inOne } from './in-one.ts';
import { piecesDrawn } from './pieces.ts';
import { parseRoute, type Route } from './route.ts';

export type { Route };

/** The state of a step in the history the Player has been on: a key the router knows it by. */
interface Step {
  key: string;
}

function stepOf(state: unknown): Step | undefined {
  return state !== null && typeof state === 'object' && typeof (state as Step).key === 'string' ? (state as Step) : undefined;
}

/** Marks the step the browser is on as one the router has seen, keeping anything else in its state. */
function markStep(): string {
  const key = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
  history.replaceState({ ...(history.state ?? {}), key }, '');
  return key;
}

/**
 * Where the Player had scrolled to on each step, kept for the tab's life so it outlasts a reload. Any
 * step's place can be written at any time, unlike a step's own state, which only the step showing can
 * change, and only so often.
 */
const savedPlaces = {
  get(key: string): number | undefined {
    try {
      const y = sessionStorage.getItem(`place:${key}`);
      return y === null ? undefined : Number(y);
    } catch {
      return undefined;
    }
  },
  set(key: string, y: number): void {
    try {
      sessionStorage.setItem(`place:${key}`, String(y));
    } catch {
      // Without storage, a step opens at its top.
    }
  },
};

/**
 * Which step of this tab opened which, and at what address it stood. Kept with the places, so the way
 * back outlasts a reload, as the browser's own history does.
 */
interface Opener {
  step: string;
  hash: string;
}

const savedOpeners = {
  get(key: string): Opener | undefined {
    try {
      return (JSON.parse(sessionStorage.getItem(`opener:${key}`) ?? 'null') as Opener | null) ?? undefined;
    } catch {
      return undefined;
    }
  },
  set(key: string, opener: Opener): void {
    try {
      sessionStorage.setItem(`opener:${key}`, JSON.stringify(opener));
    } catch {
      // Without storage, the way back is known until a reload.
    }
  },
};

class Router {
  route = $state<Route>(parseRoute(location.hash));
  /** The app has just been opened, and its first screen has nothing to show yet. */
  opening = $state(true);
  /** The step showing now. It changes together with `route`. */
  #key = $state('');
  /** The step the browser is on: ahead of the one showing while a screen gets ready. */
  #going = '';
  #goingTo = this.route;
  /** How many steps were taken, and which of them shows. */
  #taken = 0;
  #showing = 0;
  /** Whether Back, Forward or a reload led to the step showing, and not a link. */
  returned = false;
  /** The address showing now. */
  #address = location.hash;
  // Only links opened here have parents. Never infer a distance from
  // history.length, which also counts visits to other sites.
  #openers = new Map<string, Opener>();
  /** The step being left by the way back, until another one shows: its link is there till then, for a second tap. */
  #leaving = '';
  /** The place to put back on the step showing, once its screen has rendered. */
  #restore: number | undefined;
  /** Whether the step's screen is still loading its content (`loadsLater`). */
  #loading = false;
  /** The browser is already showing the step it goes to: a swipe back in Safari. */
  #swiped = false;
  /** Called once the step's screen has its content. */
  #shown: (() => void) | undefined;
  /** Whether the step's place is kept as the Player scrolls (`opensAtTop` stops it). */
  #keeping = true;

  constructor() {
    this.returned = !!stepOf(history.state);
    this.#key = this.#going = stepOf(history.state)?.key ?? markStep();
    if (this.returned) this.#restore = savedPlaces.get(this.#key);
    // Back and Forward return to a step at the place the Player had scrolled to. The browser's own
    // restoring can't be relied on: it may put the place back on the screen still showing, and cut it
    // short when that screen is shorter. So the router keeps each step's place and scrolls there once
    // the step's screen has rendered its content.
    history.scrollRestoration = 'manual';
    window.addEventListener('scroll', () => this.#remember(), { passive: true });
    window.addEventListener('popstate', (e) => { this.#swiped = e.hasUAVisualTransition; });
    window.addEventListener('hashchange', () => this.#arrive());
  }

  /**
   * Enter a temporary screen, `atOnce` in the same gesture so a phone can focus a text field, and
   * return its step. Never with
   * `pushState`: in WebKit 26.0, two of those and one step Back crash the page on its next reload.
   */
  push(hash: string, atOnce = true): string {
    location.hash = hash;
    this.#arrive(atOnce);
    return this.#going;
  }

  /** For the app, once its first screen has rendered. */
  async start(): Promise<void> {
    await this.#ready();
    this.opening = false;
  }

  get step(): string { return this.#key; }

  distanceFrom(step: string): number | undefined {
    let cursor: string | undefined = this.#key;
    for (let distance = 0; cursor; distance++) {
      if (cursor === step) return distance;
      cursor = this.#openers.get(cursor)?.step;
    }
    return undefined;
  }

  /** The addresses that led to the step showing, the nearest first: each one step further back. */
  get trail(): string[] {
    const hashes: string[] = [];
    let opener = this.#openerOf(this.#key);
    while (opener) {
      hashes.push(opener.hash);
      opener = this.#openerOf(opener.step);
    }
    return hashes;
  }

  #openerOf(step: string): Opener | undefined {
    return this.#openers.get(step) ?? savedOpeners.get(step);
  }

  /**
   * For a link to a screen `steps` back on the trail: goes there as the browser's own Back would, so
   * that one goes on from there. A new step would lead it back to the screen just left.
   */
  goBack(e: MouseEvent, steps?: number): void {
    if (!steps || e.button || e.metaKey || e.altKey || e.shiftKey || e.ctrlKey) return;
    e.preventDefault();
    if (this.#leaving === this.#key) return;
    this.#leaving = this.#key;
    history.go(-steps);
  }

  #arrive(atOnce = false): void {
    const next = parseRoute(location.hash);
    const step = stepOf(history.state);
    // `push` has already shown this step; its hashchange comes later. The address tells it from a step
    // whose address was replaced: WebKit keeps the step's state then, other browsers drop it.
    if (step?.key === this.#going && location.hash === this.#address) return;
    const from = this.#address;
    this.#address = location.hash;
    // Opening a new step: the one being left keeps the place it is at now. Its last scroll event can
    // still be on its way (the browser sends them with the next frame), and that one would land on
    // the new step. Back and Forward are left out: by now the browser's own restoring may have scrolled.
    if (!step) this.#remember(this.#key, true);
    const key = step?.key ?? markStep();
    if (!step) {
      // The pairing link opens the menu, and its code is kept nowhere.
      const opener = { step: this.#going, hash: from.startsWith('#/') ? from : '#/' };
      this.#openers.set(key, opener);
      savedOpeners.set(key, opener);
    }
    this.#going = key;
    const moved = next.name !== this.#goingTo.name || next.params.join('/') !== this.#goingTo.params.join('/');
    this.#goingTo = next;
    // `inOne` shows a step a moment later. One taken in that moment waits its turn, or the older would cover it.
    const waits = moved || this.#showing < this.#taken;
    const nth = ++this.#taken;
    const show = async (): Promise<void> => {
      // `push` doesn't wait: a step that did is over by then.
      if (nth < this.#showing) return;
      this.#showing = nth;
      this.returned = !!step;
      this.#key = key;
      this.#leaving = '';
      this.#loading = false;
      this.#keeping = true;
      this.#restore = step ? savedPlaces.get(key) : undefined;
      this.route = next;
      // A new step opens at the top of its screen, not at the scroll position of the one before.
      if (moved && this.#restore === undefined) scrollTo(0, 0);
      await tick();
      if (moved) await this.#ready();
      else this.#putBack();
    };
    // Under Safari's own picture of that step, the screen being left mustn't be held in sight.
    const swiped = this.#swiped;
    this.#swiped = false;
    void (waits && !atOnce && !swiped ? inOne(show) : show());
  }

  /** The step's screen has rendered, with its content and its pieces. */
  async #ready(): Promise<void> {
    const content = this.#loading ? new Promise<void>((resolve) => (this.#shown = resolve)) : this.#putBack();
    await Promise.all([content, piecesDrawn]);
  }

  /**
   * For a screen that loads its content later, called as it is created: the router neither puts back
   * nor keeps its place, which would be cut short, until the screen calls the function returned once
   * its content has rendered. The screen before stays in sight until then, for a moment.
   */
  loadsLater(): () => void {
    const key = this.#key;
    this.#loading = true;
    return () => {
      if (key !== this.#key || !this.#loading) return;
      this.#loading = false;
      this.#putBack();
      this.#shown?.();
    };
  }

  /**
   * For a screen whose content from here on won't be there when the Player comes back to the step (a
   * Lesson past its intro reopens on its intro): the step reopens at the top, and the router keeps
   * no place on it until the step changes.
   */
  opensAtTop(): void {
    this.#keeping = false;
    savedPlaces.set(this.#key, 0);
  }

  #putBack(): void {
    const y = this.#restore;
    this.#restore = undefined;
    if (y !== undefined) scrollTo(0, y);
  }

  /**
   * Keeps the place of the step showing, or of the step being left for a new one (`leaving`). Not once
   * its screen opens at the top, nor while its screen is loading or its place is still to be put back,
   * nor once the browser has moved to another step and the router hasn't heard yet: the browser's own
   * restoring may scroll then.
   */
  #remember(key = this.#key, leaving = false): void {
    if (!this.#keeping || this.#loading || this.#restore !== undefined) return;
    if (!leaving && stepOf(history.state)?.key !== key) return;
    savedPlaces.set(key, scrollY);
  }

  go(path: string): void {
    location.hash = `#/${path}`;
  }
  /** Changes the address in place, with no new step in the history: a screen that takes the place of the one showing. */
  replace(path: string): void {
    history.replaceState(history.state, '', `#/${path}`);
    this.#address = location.hash;
    this.route = this.#goingTo = parseRoute(location.hash);
  }
}

export const router = new Router();
