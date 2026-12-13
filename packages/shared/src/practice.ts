// The evidence and the teaching policy are separate. Replay this policy on saved Reviews
// without an Engine, a model, or a second copy of the Player's history.
import { INITIAL_FEN, isCheck } from './chess.ts';
import { isBadGrade, type MoveGrade } from './grader.ts';

export const PRACTICE_TOPICS = {
  check: {
    title: 'Getting out of check', lesson: 'check',
    cue: 'Can you take the checking piece, block the check or move your king? Check what happens next.',
  },
  capture: {
    title: 'After a capture', lesson: 'blunder-check',
    cue: 'What could your opponent take next? Check which pieces are in danger before you reply.',
  },
  opening: {
    title: 'The first ten moves', lesson: 'opening-principles',
    cue: 'Check for an immediate threat first. If you have time, which piece can you bring into play?',
  },
};

export const CLEAN_GAMES = 2;
export type Topic = keyof typeof PRACTICE_TOPICS;
export interface Decision {
  gameId: number;
  ply: number;
  san: string;
  grade: MoveGrade;
  previous: string | null;
  startFen: string;
}

export interface PracticePlan {
  topic: Topic;
  decisions: number;
  misses: number;
  games: number;
  gamesWithMisses: number;
  cleanSince: number;
  example: Pick<Decision, 'gameId' | 'ply' | 'san' | 'grade'>;
}

/** Classify before looking at the Player's choice. Check takes precedence over a capture. */
export function topicAt(previous: string | null, ply: number, startFen: string): Topic | undefined {
  if (previous?.endsWith('+') || (ply === 1 && startFen !== INITIAL_FEN && isCheck(startFen))) return 'check';
  if (previous?.includes('x')) return 'capture';
  if (startFen === INITIAL_FEN && ply <= 20) return 'opening';
  return undefined;
}

/** Input is newest game first, then ascending ply. Only decisions with alternatives count. */
export function practiceEvidence(rows: readonly Decision[]): PracticePlan[] {
  const labelled = rows.map((r) => ({ ...r, topic: topicAt(r.previous, r.ply, r.startFen) }));
  const plans: PracticePlan[] = [];
  for (const topic of Object.keys(PRACTICE_TOPICS) as Topic[]) {
    const relevant = labelled.filter((r) => r.topic === topic);
    const misses = relevant.filter((r) => isBadGrade(r.grade));
    const last = misses[0];
    if (!last) continue;
    const games = [...new Set(relevant.map((r) => r.gameId))];
    const gamesWithMisses = new Set(misses.map((r) => r.gameId));
    const { gameId, ply, san, grade } = last;
    plans.push({
      topic, decisions: relevant.length, misses: misses.length, games: games.length,
      gamesWithMisses: gamesWithMisses.size, cleanSince: games.indexOf(gameId),
      example: { gameId, ply, san, grade },
    });
  }
  return plans;
}

/** Prefer repeated misses across games. Two subsequent relevant Reviews without a
 * Mistake or Blunder retire a focus. Keep that progress visible if nothing else needs work. */
export function choosePractice(evidence: readonly PracticePlan[]): PracticePlan | null {
  const active = evidence.filter((p) => p.cleanSince < CLEAN_GAMES);
  return active.sort((a, b) => b.gamesWithMisses - a.gamesWithMisses
    || a.cleanSince - b.cleanSince || b.misses / b.decisions - a.misses / a.decisions)[0]
    ?? evidence[0] ?? null;
}
