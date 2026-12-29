// What the Coach told the Player about their play before, so that it can follow its advice up: its own words from the
// log of its calls, with what was counted in the games since. The counting is done here and never by the model, which
// is told only of the worst mistakes of each game and took a mistake it wasn't told of for one that didn't happen.
import { moveLabel } from '@chess-coach/shared/chess';
import { clip } from '@chess-coach/shared/coach/brief';
import type { WeAsked } from '@chess-coach/shared/coach/types';
import type { PlayTopic } from '@chess-coach/shared/traits';
import { all } from './db.ts';
import type { AppContext } from './handlers/index.ts';
import { dayOf } from './lately.ts';
import { ownRows } from './player-picture.ts';
import { quickLooks } from './quick-look.ts';
import { Since, type Count } from './since.ts';

/** How many earlier answers the Coach is reminded of. */
const TOLD = 3;

/** What the Coach may have told them to work on, as far as it can be counted game by game. */
const COUNTED: readonly [PlayTopic, string][] = [
  ['taken', 'left something to be taken'],
  ['opening-moves', 'went wrong in the first ten moves'],
  ['free', 'missed a free piece'],
  ['mates', 'missed a mate in one or two'],
];
/** "3 (before: 40 in 100 games, clearly fewer)". */
const held = ({ wrong, before, clearly }: Count): string => (before === null ? String(wrong) : `${wrong} (before: ${before} in 100 games${clearly ? `, clearly ${clearly}` : ''})`);

function sinceSays(since: Since): string {
  if (!since.games) return 'They have played no game since.';
  const counts = since.looked ? COUNTED.map(([topic, says]) => `${says} in ${held(since.count(topic))}`) : [];
  const early = since.count('resigning');
  if (early.of) counts.push(`resigned when it wasn't lost yet in ${held(early)}`);
  const leftOut = since.withoutBullet ? ', bullet left out' : '';
  return `Games since: ${since.games}. They lost on time in ${held(since.count('time'))}${leftOut}.${counts.length ? ` In the ${since.looked} looked through${leftOut}, they ${counts.join(', ')}.` : ''}`;
}

/** Earlier answers the Coach hears of when the app asks again. */
const ANSWERS = 2;

/** What the app asks now, with what the Player answered when it asked before: "on Monday, about 14. fxe6: I looked for checks". */
export function weAsked({ db, clock }: AppContext, asked: string): WeAsked {
  const before = all<{ at: string; fen: string; san: string; question: string }>(db, `SELECT at, brief ->> '$.fen' AS fen, brief ->> '$.move.san' AS san, brief ->> '$.question' AS question
    FROM coach_calls WHERE job = 'why' AND brief ->> '$.weAsked' IS NOT NULL AND raw_reply IS NOT NULL ORDER BY id DESC LIMIT ?`, ANSWERS);
  return { asked: clip(asked, 200), before: before.map(({ at, fen, san, question }) => `${dayOf(at, clock.now())}, about ${moveLabel(fen, san)}: “${clip(question, 150)}”`) };
}

/** What the Coach told them, newest first. `except`: its answers in this conversation, which it hears of anyway. */
export function toldLines(app: AppContext, except: readonly string[]): string[] {
  const mine = ownRows(app.db);
  const looks = quickLooks(app);
  return all<{ at: string; question: string; text: string }>(app.db, `SELECT at, brief ->> '$.question' AS question, raw_reply ->> '$.text' AS text
    FROM coach_calls WHERE job = 'about-player' AND raw_reply IS NOT NULL ORDER BY id DESC`)
    .filter(({ text }) => text && !except.includes(text)).slice(0, TOLD).map(({ at, question, text }) => {
      return `${dayOf(at, app.clock.now())}, they asked: “${clip(question, 120)}” You said: “${clip(text, 400)}” ${sinceSays(new Since(at, mine, looks))}`;
    });
}
