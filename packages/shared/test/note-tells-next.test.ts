// A Lesson's note is read right before the Player finds the next move, so it doesn't tell that move.
// This reads the common ways to tell it: its name, "takes the rook on b8", "takes it back", "steps to c2", "heads for b6".
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { positionFromFen } from '../src/chess.ts';
import { decisions, type LessonData } from '../src/content/lessons.ts';

const read = <T>(path: string): T => JSON.parse(readFileSync(new URL(`../../../data/lessons/${path}`, import.meta.url), 'utf8')) as T;
const lessons = read<{ id: string }[]>('index.json').map(({ id }) => read<LessonData>(`${id}.json`));

/**
 * Notes that name the next move because it is the reason for this one, or to say why it doesn't work
 * yet. Add one only when the note doesn't explain its move without those words.
 */
const NEEDED = new Set<string>([
  // Why the move is right: what it prepares.
  'caro-kann c6',
  // The knight gets a choice of two squares.
  'minor-piece-endgames Nd3',
  // Why the next move was wrong a move earlier, or wouldn't be mate yet.
  'candidate-moves Qxb6',
  'checks-captures-threats Bxf7',
  'opening-traps Qe2+',
  'scholars-mate-defence g6',
  'two-rook-mate Rb1',
  'when-to-trade f4',
  // The queen moves to f3 there, in a line that isn't the Lesson's.
  'queens-gambit Bxc4',
]);

/** The words of a note that tell the next move `san`, which lands on `to` and takes `taken` there. */
function tells(note: string, { san, to, taken, back }: { san: string; to: string; taken: string | undefined; back: boolean }): string | undefined {
  const bare = san.replace(/[+#]$/, '');
  const ways = [
    // A pawn move's name is only a square.
    /^[a-h][1-8]$/.test(bare) ? undefined : `(?<![\\w-])${bare}(?!\\w)`,
    !back && `\\b(?:step|jump|move|moving|reach|go)(?:s|es)?\\b(?: the \\w+)?(?: back)?(?: to)? ${to}\\b`,
    // Where a piece is on its way to: "heads for b6", "clears e4", "block on b4", "goes round by b2 and d3".
    !back && `\\b(?:comes?|heads?|heading|clears?|blocks?|round)\\b(?: for| to| on| by)*(?: [a-h][1-8] and)? ${to}\\b`,
    taken && `\\btake[sn]?\\b(?: back)?(?: the ${taken})? on ${to}\\b`,
    taken && !back && `\\b(?:you|your \\w+)(?: can)?(?: then| now)? takes? the ${taken}\\b`,
    back && taken && `\\byou take (?:an?|the new) ${taken}\\b`,
    back && '\\b(?:you|your \\w+)(?: on [a-h][1-8])?(?: then)? takes?(?: it)? back\\b',
  ].filter(Boolean);
  return new RegExp(ways.join('|')).exec(note)?.[0];
}

const told = lessons.flatMap((lesson) => {
  const all = decisions(lesson);
  return all.flatMap(({ node, part, answers }, i) => {
    const next = all[i + 1];
    if (answers || next?.part !== part || !node.notes?.text) return [];
    const to = next.node.main.slice(2, 4);
    const square = to.charCodeAt(0) - 97 + 8 * (Number(to[1]) - 1);
    const taken = positionFromFen(next.node.fen).board.get(square)?.role;
    const words = tells(node.notes.text, { san: next.node.mainSan, to, taken, back: part.nodes[node.ply + 1]?.main.slice(2, 4) === to });
    return words ? [{ at: `${lesson.id} ${node.mainSan}`, words }] : [];
  });
});

it('doesn’t tell the next move in a Lesson’s note', () => {
  expect(told.filter(({ at }) => !NEEDED.has(at))).toEqual([]);
});

it('lists only notes that still need it', () => {
  expect([...NEEDED].filter((at) => !told.some((t) => t.at === at))).toEqual([]);
});
