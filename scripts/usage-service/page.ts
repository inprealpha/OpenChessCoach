// What the days say, as one page: do testers come back, where do they stop, what do they use and
// skip, and what breaks. Always "3 of 8", never a percentage: with a few testers one person moves
// it by a lot. Every value comes through `readDay`, so none can hold markup.
import { SCREENS, type CountName, type DayOfUse, type Screen } from '@chess-coach/shared/usage';

const DAY_MS = 86_400_000;
const later = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS);

export interface Tester {
  id: string;
  days: DayOfUse[];
}

export function testers(days: readonly DayOfUse[]): Tester[] {
  const by = new Map<string, DayOfUse[]>();
  for (const d of [...days].sort((a, b) => a.day.localeCompare(b.day))) by.set(d.id, [...(by.get(d.id) ?? []), d]);
  return [...by].map(([id, own]) => ({ id, days: own }));
}

const first = (t: Tester) => t.days[0]!.day;
const last = (t: Tester) => t.days.at(-1)!;
/** Gone for two weeks: they may still come back, but most don't. */
const stopped = (t: Tester, today: string) => later(last(t).day, today) >= 14;

/** For each week after a tester's first one, in which everyone used it: how many could have used the app in all of it, and how many did. */
export function weeksAfter(all: readonly Tester[], today: string, weeks = 8): { week: number; of: number; used: number }[] {
  return Array.from({ length: weeks }, (_, i) => i + 2).flatMap((week) => {
    const could = all.filter((t) => later(first(t), today) >= 7 * week);
    const used = could.filter((t) => t.days.some((d) => Math.floor(later(first(t), d.day) / 7) === week - 1));
    return could.length ? [{ week, of: could.length, used: used.length }] : [];
  });
}

const sum = (t: Tester, name: CountName) => t.days.reduce((n, d) => n + d.counts[name], 0);

/** The steps on the way into the app, in the order most people meet them. */
const STEPS: [string, (t: Tester) => boolean][] = [
  ['Got past the first screens', (t) => t.days.some((d) => Object.keys(d.screens).some((s) => s !== 'first-run'))],
  ['Linked a Lichess or chess.com account', (t) => t.days.some((d) => d.linked)],
  ['Had a game of their own in the app', (t) => sum(t, 'games') > 0],
  ['Opened a second chance of their own', (t) => sum(t, 'chances') > 0],
  ['Tried a move in one', (t) => sum(t, 'firstTries') > 0],
  ['Had a Review made', (t) => sum(t, 'reviews') > 0],
  ['Finished a Lesson', (t) => sum(t, 'lessonsFinished') > 0],
  ['Tried a Puzzle', (t) => sum(t, 'puzzles') > 0],
  ['Played an Engine Game', (t) => sum(t, 'engineGames') > 0],
  ['Turned a Coach on', (t) => t.days.some((d) => d.coach !== 'off')],
  ['Asked a Why Question', (t) => sum(t, 'questions') > 0],
  ['Paired a phone', (t) => t.days.some((d) => d.phone)],
];

const table = (head: string[], rows: (string | number)[][]) =>
  rows.length
    ? `<div><table><tr>${head.map((h) => `<th>${h}</th>`).join('')}</tr>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</table></div>`
    : '<p>Nothing yet.</p>';

const tally = <T extends string>(of: readonly T[]) => [...of.reduce((m, x) => m.set(x, (m.get(x) ?? 0) + 1), new Map<T, number>())].sort((a, b) => b[1] - a[1]);

export function page(days: readonly DayOfUse[], today: string): string {
  const all = testers(days);
  const gone = all.filter((t) => stopped(t, today));
  const total = (name: CountName) => all.reduce((n, t) => n + sum(t, name), 0);
  const screens = (Object.keys(SCREENS) as Screen[]).map((s) => {
    const opened = all.filter((t) => t.days.some((d) => d.screens[s]));
    const more = opened.filter((t) => t.days.filter((d) => d.screens[s]).length > 1);
    return [SCREENS[s], opened.length, more.length, days.reduce((n, d) => n + (d.screens[s] ?? 0), 0), days.filter((d) => d.last === s).length];
  });
  const failed = new Map<string, { times: number; who: Set<string>; apps: Set<string> }>();
  for (const d of days) for (const [name, n] of Object.entries(d.failed)) {
    const f = failed.get(name) ?? { times: 0, who: new Set(), apps: new Set() };
    f.times += n;
    f.who.add(d.id);
    f.apps.add(d.app);
    failed.set(name, f);
  }
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>How testers use OpenChessCoach</title>
<style>body{font:16px/1.45 system-ui,sans-serif;max-width:60rem;margin:auto;padding:1rem}h2{margin:2rem 0 .3rem}p{margin:.3rem 0 .6rem}
div{overflow-x:auto}table{border-collapse:collapse}th,td{text-align:left;padding:.35rem .9rem .35rem 0;border-bottom:1px solid #ccc;white-space:nowrap}th{font-weight:600}</style>
<h1>How testers use OpenChessCoach</h1>
<p>${all.length} ${all.length === 1 ? 'install has' : 'installs have'} shared ${days.length} ${days.length === 1 ? 'day' : 'days'} of use, up to ${today}. People who said no aren’t here, so this is not everyone. Someone with two computers counts twice.</p>
<h2>Do they come back?</h2><p>Weeks since each one’s first report. A week counts once it is over.</p>
${table(['Week', 'Reported use'], weeksAfter(all, today).map((w) => [w.week, `${w.used} of ${w.of}`]))}
<h2>Where do they stop?</h2><p>How far each one got in what they reported.</p>
${table(['Step', 'Installs'], all.length ? STEPS.map(([name, did]) => [name, `${all.filter(did).length} of ${all.length}`]) : [])}
<p>Of ${total('chances')} second chances of their own opened, ${total('left')} were left without a move. Lessons finished: ${total('lessonsFinished')}. Lessons left partway: ${total('lessonsPartWay')}. Of ${total('lessonWords')} Coach answers after the right Lesson move, ${total('lessonWordsLeft')} were left before they arrived.</p>
<p>The last screen of the ${gone.length} with no report for 14 days or more:</p>
${table(['Last screen', 'Installs'], tally(gone.map((t) => (last(t).last ? SCREENS[last(t).last!] : 'none'))))}
<h2>What do they use, and what do they skip?</h2>
${table(['Screen', 'Installs', 'On 2 or more days', 'Times opened', 'Last of the day'], all.length ? screens : [])}
<h2>What breaks?</h2><p>Requests the desktop couldn’t answer because of a fault in the app.</p>
${table(['Request', 'Times', 'Installs', 'Versions'], [...failed].sort((a, b) => b[1].times - a[1].times).map(([name, f]) => [name, f.times, f.who.size, [...f.apps].join(', ')]))}
<h2>Each install</h2>
${table(['Install', 'First report', 'Days reported', 'Last report', 'Last screen', 'Coach', 'Version', 'System'], all.map((t) => {
    const l = last(t);
    return [t.id.slice(0, 6), first(t), t.days.length, l.day, l.last ? SCREENS[l.last] : 'none', l.coach, l.app, l.system];
  }))}
</html>`;
}
