// ADR 0012: after a move that isn't the Lesson's, the Player may try again, so the brief keeps the
// Lesson's move back. This walks every decision of every Lesson, plays other moves (the Engine's best
// one that isn't the Lesson's, and moves the Engine doesn't list, which are often poor), builds the
// brief as the desktop does for that turn, and looks for the Lesson's move anywhere in it: by its
// name, and in the words that describe it without one. The app's own words, which show before the
// Coach's, are looked through the same way.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { candidatesFrom } from '@chess-coach/shared/analysis';
import { legalMoves, playUci } from '@chess-coach/shared/chess';
import { buildBrief, type Brief } from '@chess-coach/shared/coach/brief';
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
 * The brief's text where the Lesson's move would give it away. Left out: the position and the moves
 * that led to it, which are the past; the learning goal, which the screen shows before the Lesson
 * starts (an opening's names its moves); and the opponent's moves, the replies and the threat, where
 * the same name is another side's move.
 */
function answerable(brief: Brief): string {
  const { fen: _fen, recentMoves: _recent, focus, replies, threat, ...rest } = brief;
  return JSON.stringify({
    ...rest,
    ...(focus ? { focus: { ...focus, learningGoal: '' } } : {}),
    ...(replies ? { replies: replies.map((r) => ({ ...r, san: '' })) } : {}),
    ...(threat ? { threat: { ...threat, san: '' } } : {}),
  });
}

/**
 * Whether `text` names the move `san` (in UCI `uci`), with or without its check or mate sign. A
 * pawn move's name is its square, which the facts name for the pieces on it ("the knight on d4"):
 * that is a square, not the move.
 */
function names(text: string, san: string, uci: string): boolean {
  const bare = san.replace(/[+#]$/, '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return text.includes(uci) || new RegExp(`(?<![\\w-]|\\bon )${bare}(?![\\w-])`).test(text);
}

/**
 * The words that describe the Lesson's move without naming it. After a reply, what the line's next
 * move does ("where White's queen can take it", "the square White's rook goes to next") is the
 * Player's next move; at the end of a mate, the square the mate lands on and what boxes the king in
 * can be the Lesson's mate.
 */
const NEXT_MOVE_WORDS = /can take it|goes to next/;
const MATE_WORDS = /at the end|giving mate on/;

/** The Lesson's move found anywhere in the briefs after other moves, and the Move Grades of those moves. */
interface Walk {
  leaks: string[];
  grades: MoveGrade[];
}

async function walk(lesson: LessonData): Promise<Walk> {
  const leaks: string[] = [];
  const grades: MoveGrade[] = [];
  for (const { part, node, answers } of decisions(lesson)) {
    // The Coach isn't asked about the opponent's answer to a tempting move.
    if (answers) continue;
    const listed = candidatesFrom(await engine.analyse(node.fen)).map((c) => c.uci);
    const unlisted = legalMoves(node.fen).filter((uci) => uci !== node.main && !listed.includes(uci));
    const others = [listed.find((uci) => uci !== node.main), unlisted[0], unlisted.at(-1)].filter((uci, i, all): uci is string => uci !== undefined && all.indexOf(uci) === i);
    for (const uci of others) {
      const ask = await engine.factsFor({
        job: 'lesson-turn',
        fen: node.fen,
        recentMoves: part.nodes.slice(0, node.ply).map((n) => n.mainSan),
        playerSide: part.side,
        moveUci: uci,
        lesson: { lessonId: lesson.id, opening: lesson.name, notes: node.notes?.text ?? '', popularity: node.popular.beginner, isLessonMove: false },
        lessonFocus: { lesson: lesson.name, learningGoal: lesson.goal, keyIdea: part.keyIdea },
      });
      grades.push(ask.move?.grade ?? 'Best');
      const brief = buildBrief({ ask, profile });
      const after = playUci(node.fen, uci)?.san;
      // The key idea is kept back too: it can all but name the Lesson's move.
      if (brief.focus?.keyIdea !== undefined) leaks.push(`the key idea after ${after}`);
      if (names(answerable(brief), node.mainSan, node.main)) leaks.push(`${node.mainSan} after ${after}: ${answerable(brief)}`);
      for (const r of brief.replies ?? []) if (r.does && NEXT_MOVE_WORDS.test(r.does)) leaks.push(`the move after ${after} ${r.san}: ${r.does}`);
      const { move, replies } = await engine.grade(node.fen, uci);
      const pv = replies[0]?.pv ?? [];
      const further = pv.length && !isSoundGrade(move.grade)
        ? await whyFails((fen, multiPv) => engine.analyse(fen, multiPv), node.fen, uci, { pv, score: negateScore(move.playedScore) }, move.candidates[0]!)
        : {};
      const own = afterOtherMove(move, pv, further);
      if (names(own, node.mainSan, node.main)) leaks.push(`the app says ${node.mainSan} after ${after}: ${own}`);
      if (brief.move?.result && MATE_WORDS.test(brief.move.result)) leaks.push(`where the mate after ${after} ends: ${brief.move.result}`);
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

/** Where the brief after the Lesson's own move still names the next decision's answer as a move to come. */
async function nextNamed(lesson: LessonData): Promise<string[]> {
  const found: string[] = [];
  const all = decisions(lesson);
  for (const [i, { part, node, answers }] of all.entries()) {
    const next = all[i + 1];
    if (answers || next?.part !== part) continue;
    const ask = await engine.factsFor({
      job: 'why',
      fen: node.fen,
      recentMoves: [],
      playerSide: part.side,
      moveUci: node.main,
      lessonFocus: { lesson: lesson.name, learningGoal: lesson.goal, keyIdea: part.keyIdea, next: next.node.mainSan },
    });
    const { candidates, tempting = [], replies = [], threat, move } = buildBrief({ ask, profile });
    const bare = (san: string) => san.replace(/[+#]$/, '');
    const players = (line: string, from: 0 | 1) => line.split(' ').filter((_, at) => at % 2 === from).map(bare);
    const coming = [...[...candidates, ...tempting].flatMap((c) => players(c.line, 1)), ...[...replies, ...(threat ? [threat] : [])].flatMap((r) => players(r.line, 0))];
    const results = [move, ...candidates, ...tempting, ...replies].flatMap((m) => /\((.*)\)/.exec(m?.result ?? '')?.[1]?.split(' ').slice(1).map(bare) ?? []);
    if ([...coming, ...results].includes(bare(next.node.mainSan))) found.push(`${next.node.mainSan} after ${node.mainSan}`);
  }
  return found;
}

describe('a Lesson turn that keeps the answer back', () => {
  it.each(lessons.map((l) => [l.id, l] as const))('never names the Lesson’s move in %s', async (_id, lesson) => {
    expect((await walked(lesson)).leaks).toEqual([]);
  });

  it.each(lessons.map((l) => [l.id, l] as const))('ends its lines before the next decision’s answer in %s', async (_id, lesson) => {
    expect(await nextNamed(lesson)).toEqual([]);
  });

  it('was tried with poor moves too', async () => {
    const grades: MoveGrade[] = [];
    for (const lesson of lessons) grades.push(...(await walked(lesson)).grades);
    expect(grades.filter((g) => g === 'Mistake' || g === 'Blunder').length).toBeGreaterThan(grades.length / 4);
  });
});
