// After a move that isn't the Lesson's, the Player may try again, so the app's own words keep the
// Lesson's move back. This walks every decision of every Lesson, plays other moves (the Engine's best
// one that isn't the Lesson's, and moves the Engine doesn't list, which are often poor), and looks for
// the Lesson's move in what the app says. The Coach's words go through the guard (shared/test/given-away.test.ts).
// After the Lesson's own move, a Lesson turn's brief must not name the next decision's answer. A Why Question's does (investigate.test.ts).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { candidatesFrom } from '@chess-coach/shared/analysis';
import { legalMoves, playUci } from '@chess-coach/shared/chess';
import { buildBrief } from '@chess-coach/shared/coach/brief';
import { decisions, type LessonData } from '@chess-coach/shared/content/lessons';
import { isSoundGrade, negateScore, type MoveGrade } from '@chess-coach/shared/grader';
import { whyFails } from '@chess-coach/shared/second-chance-why';
import { createNodeEngine } from '../src/engine/node-engine.ts';
import { EngineService } from '../src/engine/service.ts';
import { afterOtherMove } from '../../web/src/lib/lesson-clue.ts';

const read = <T>(path: string): T => JSON.parse(readFileSync(new URL(`../../../data/lessons/${path}`, import.meta.url), 'utf8')) as T;
const lessons = read<{ id: string }[]>('index.json').map(({ id }) => read<LessonData>(`${id}.json`));
// A low depth keeps the walk quick; the replies and the lines still run several moves on.
const engine = new EngineService(() => createNodeEngine(1), { depth: 6, multiPv: 5 });
const profile = { level: 'beginner' as const, rating: null, lichessRating: 1200 };

/**
 * Whether `text` names the move `san` (in UCI `uci`), with or without its check or mate sign. A
 * pawn move's name is its square, which the facts name for the pieces on it ("the knight on d4"):
 * that is a square, not the move.
 */
function names(text: string, san: string, uci: string): boolean {
  const bare = san.replace(/[+#]$/, '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return text.includes(uci) || new RegExp(`(?<![\\w-]|\\bon )${bare}(?![\\w-])`).test(text);
}

/** The Lesson's move found in the app's words after other moves, and the Move Grades of those moves. */
interface Walk {
  leaks: string[];
  grades: MoveGrade[];
}

async function walk(lesson: LessonData): Promise<Walk> {
  const leaks: string[] = [];
  const grades: MoveGrade[] = [];
  for (const { node, answers } of decisions(lesson)) {
    // After the opponent's answer to a tempting move the app says other words.
    if (answers) continue;
    const listed = candidatesFrom(await engine.analyse(node.fen)).map((c) => c.uci);
    const unlisted = legalMoves(node.fen).filter((uci) => uci !== node.main && !listed.includes(uci));
    const others = [listed.find((uci) => uci !== node.main), unlisted[0], unlisted.at(-1)].filter((uci, i, all): uci is string => uci !== undefined && all.indexOf(uci) === i);
    for (const uci of others) {
      const { move, replies } = await engine.grade(node.fen, uci);
      grades.push(move.grade);
      const after = playUci(node.fen, uci)?.san;
      const pv = replies[0]?.pv ?? [];
      const further = pv.length && !isSoundGrade(move.grade)
        ? await whyFails((fen, multiPv) => engine.analyse(fen, multiPv), node.fen, uci, { pv, score: negateScore(move.playedScore) }, move.candidates[0]!)
        : {};
      const own = afterOtherMove(move, pv, further);
      if (names(own, node.mainSan, node.main)) leaks.push(`the app says ${node.mainSan} after ${after}: ${own}`);
    }
  }
  return { leaks, grades };
}

const walks = new Map<string, Promise<Walk>>();
/** A Lesson's walk, run once, by whichever test needs it first. */
function walked(lesson: LessonData): Promise<Walk> {
  if (!walks.has(lesson.id)) walks.set(lesson.id, walk(lesson));
  return walks.get(lesson.id)!;
}

/** Where the brief after the Lesson's own move still tells the next decision's answer: as a move, in a line or in words. */
async function nextNamed(lesson: LessonData): Promise<string[]> {
  const found: string[] = [];
  const all = decisions(lesson);
  for (const [i, { part, node, answers }] of all.entries()) {
    const next = all[i + 1];
    if (answers || next?.part !== part) continue;
    const ask = await engine.factsFor({
      job: 'lesson-turn',
      fen: node.fen,
      recentMoves: [],
      playerSide: part.side,
      moveUci: node.main,
      lessonFocus: { lesson: lesson.name, learningGoal: lesson.goal, keyIdea: part.keyIdea },
      toFind: next.node.mainSan,
    });
    const { candidates, replies = [], threat, move } = buildBrief({ ask, profile });
    const bare = (san: string) => san.replace(/[+#]$/, '');
    const players = (line: string, from: 0 | 1) => line.split(' ').filter((_, at) => at % 2 === from).map(bare);
    const coming = [...candidates.flatMap((c) => players(c.line, 1)), ...[...replies, ...(threat ? [threat] : [])].flatMap((r) => players(r.line, 0))];
    const results = [move, ...candidates, ...replies].flatMap((m) => /\((.*)\)/.exec(m?.result ?? '')?.[1]?.split(' ').slice(1).map(bare) ?? []);
    const others = candidates.filter((c) => c.uci !== node.main).map((c) => bare(c.san));
    // "White's queen on e2 takes back the knight", or "does nothing about White's knight on d4, which could already take …".
    const [from, to] = [next.node.main.slice(0, 2), next.node.main.slice(2, 4)];
    const says = replies.some((r) => new RegExp(`\\bon ${from}\\b`).test(r.does ?? '') && (r.uci.slice(2, 4) === to || new RegExp(`\\bon ${to}\\b`).test(r.does ?? '')));
    if (says || [...coming, ...results, ...others].includes(bare(next.node.mainSan))) found.push(`${next.node.mainSan} after ${node.mainSan}`);
  }
  return found;
}

describe('what a Lesson says before the answer', () => {
  it.each(lessons.map((l) => [l.id, l] as const))('never names the Lesson’s move after another in %s', async (_id, lesson) => {
    expect((await walked(lesson)).leaks).toEqual([]);
  });

  it.each(lessons.map((l) => [l.id, l] as const))('doesn’t tell the Coach the next decision’s answer in %s', async (_id, lesson) => {
    expect(await nextNamed(lesson)).toEqual([]);
  });

  it('was tried with poor moves too', async () => {
    const grades: MoveGrade[] = [];
    for (const lesson of lessons) grades.push(...(await walked(lesson)).grades);
    expect(grades.filter((g) => g === 'Mistake' || g === 'Blunder').length).toBeGreaterThan(grades.length / 4);
  });
});
