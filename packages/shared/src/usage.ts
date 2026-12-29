// How a day of use is told to the people who make the app, for a Player who agreed to it: numbers and
// a few fixed words. The desktop makes a day, the web app shows it, and the service that
// receives it (scripts/usage-service) reads it with the same rules, so nothing else can get in.
import { COACH_PROVIDERS, type CoachSelection } from './protocol.ts';

/** What a week or a day of use is counted in, with the words the Player reads. */
export const COUNTS = {
  games: 'Games played elsewhere and brought in',
  reviews: 'Reviews',
  engineGames: 'Engine Games',
  chances: 'Your own second chances opened',
  left: '  left without a move',
  firstTries: '  tried when new or back again',
  found: '  solved at that first try',
  lessonsFinished: 'Lessons finished',
  lessonsPartWay: 'Lessons stopped partway',
  lessonWords: 'Coach answers after the right Lesson move',
  lessonWordsLeft: '  left before they arrived',
  puzzles: 'New Puzzles tried',
  questions: 'Why Questions to the Coach',
  aboutMistakes: '  about your own Mistakes and Blunders',
} as const;

export type CountName = keyof typeof COUNTS;
export const COUNT_NAMES = Object.keys(COUNTS) as CountName[];

/** The app's screens, by the name in the address, with the words the Player and the page's title know them by. */
export const SCREENS = {
  menu: 'Main menu',
  meeting: 'What your games show',
  'first-run': 'Welcome',
  lessons: 'Lessons',
  lesson: 'Lesson',
  'play-out': 'Play it out',
  puzzles: 'Puzzles',
  'second-chances': 'Second chances',
  'engine-game': 'Engine Game',
  games: 'Your games',
  review: 'Review',
  board: 'Board',
  profile: 'Player Profile',
  settings: 'Settings',
} as const;

export type Screen = keyof typeof SCREENS;

export function isScreen(name: unknown): name is Screen {
  return typeof name === 'string' && Object.hasOwn(SCREENS, name);
}

const SYSTEMS = ['linux', 'darwin', 'win32', 'other'] as const;
export type System = (typeof SYSTEMS)[number];
export const SYSTEM_NAMES: Record<System, string> = { linux: 'Linux', darwin: 'macOS', win32: 'Windows', other: 'another system' };

export interface DayOfUse {
  /** Random, made when the Player agreed. It stands in place of a name. */
  id: string;
  /** The Player's own date, YYYY-MM-DD: a day starts at 4 in the morning. */
  day: string;
  app: string;
  system: System;
  coach: CoachSelection;
  /** Whether a Lichess or chess.com account is linked, never which. */
  linked: boolean;
  phone: boolean;
  counts: Record<CountName, number>;
  screens: Partial<Record<Screen, number>>;
  /** The screen opened last that day. */
  last: Screen | null;
  /** Requests the desktop couldn't answer because of a fault in the app, by the request's name in the code. */
  failed: Record<string, number>;
}

/** What the app says about sharing, on whichever device asks. */
export interface UsageSharing {
  /** False while the app has nowhere to send it: then nothing about it is shown. */
  available: boolean;
  /** Null until the Player has answered. */
  share: boolean | null;
  /** Today as it would be sent, or is. */
  today: string[];
}

export function systemOf(platform: string): System {
  return SYSTEMS.find((s) => s === platform) ?? 'other';
}

const isDay = (v: unknown): v is string =>
  typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && new Date(`${v}T00:00:00Z`).toJSON()?.startsWith(v) === true;
export const isUsageId = (v: unknown): v is string => typeof v === 'string' && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(v);
const isCount = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 0 && (v as number) <= 100_000;
const record = (v: unknown): Record<string, unknown> | undefined =>
  v !== null && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : undefined;

/** Reads a day someone sent. It keeps the known fields only, and refuses a day in which one of them is wrong. */
export function readDay(sent: unknown): DayOfUse | undefined {
  const s = record(sent);
  const counts = record(s?.counts);
  const screens = record(s?.screens);
  const failed = record(s?.failed);
  if (!s || !counts || !screens || !failed) return undefined;
  const { id, day, app, system, coach, linked, phone, last } = s;
  if (!isUsageId(id) || !isDay(day) || typeof app !== 'string' || !/^[\w.+-]{1,40}$/.test(app)) return undefined;
  if (typeof linked !== 'boolean' || typeof phone !== 'boolean' || (last !== null && !isScreen(last))) return undefined;
  const known = SYSTEMS.find((x) => x === system);
  const selection = [...COACH_PROVIDERS, 'off' as const].find((x) => x === coach);
  if (!known || !selection) return undefined;
  if (!COUNT_NAMES.every((n) => isCount(counts[n]))) return undefined;
  const opened = Object.entries(screens);
  const faults = Object.entries(failed);
  if (!opened.every(([name, n]) => isScreen(name) && isCount(n))) return undefined;
  if (faults.length > 50 || !faults.every(([name, n]) => /^[a-zA-Z]+(\.[a-zA-Z]+)?$/.test(name) && name.length <= 40 && isCount(n))) return undefined;
  return {
    id, day, app, system: known, coach: selection, linked, phone,
    counts: Object.fromEntries(COUNT_NAMES.map((n) => [n, counts[n]])) as Record<CountName, number>,
    screens: Object.fromEntries(opened) as DayOfUse['screens'],
    last,
    failed: Object.fromEntries(faults) as Record<string, number>,
  };
}

/** The counts that stand under another one in `--counts`, for a list where each line stands alone. */
const WHOLE: Partial<Record<CountName, string>> = {
  left: 'Your own second chances left without a move',
  firstTries: 'Your own second chances tried when new or back again',
  found: 'Your own second chances solved at that first try',
  lessonWordsLeft: 'Coach answers after the right Lesson move left before they arrived',
  aboutMistakes: 'Why Questions about your own Mistakes and Blunders',
};

const list = (of: Record<string, number>, name: (key: string) => string) =>
  Object.entries(of).map(([key, n]) => `${name(key)} ${n}`).join(', ') || 'none';

/** Everything in a day, in words: what the Player can read before they answer. */
export function dayLines(day: DayOfUse): string[] {
  const yes = (v: boolean) => (v ? 'yes' : 'no');
  return [
    `Day: ${day.day}`,
    `Random number: ${day.id}`,
    `App: ${day.app}, on ${SYSTEM_NAMES[day.system]}`,
    `Coach: ${day.coach}`,
    `Lichess or chess.com account linked: ${yes(day.linked)}`,
    `Phone paired: ${yes(day.phone)}`,
    ...COUNT_NAMES.map((n) => `${WHOLE[n] ?? COUNTS[n]}: ${day.counts[n]}`),
    `Screens opened: ${list(day.screens, (s) => SCREENS[s as Screen])}`,
    `Last screen: ${day.last ? SCREENS[day.last] : 'none'}`,
    `Requests that failed: ${list(day.failed, (f) => f)}`,
  ];
}
