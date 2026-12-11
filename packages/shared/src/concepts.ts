// Concept knowledge: deterministic evidence of which Course concepts the Player understands,
// needs to improve, or hasn't demonstrated yet. Built from counted Reviews, first-attempt
// Puzzles and Lesson progress at no Coach cost (ADR 0002, ADR 0004, ADR 0012).
import { positionFromFen, otherSide, legalMoves, type Side } from './chess.ts';
import type { GradedMove } from './analysis.ts';
import { lineOutcome, loosePieces, moveFacts, readLine, worthSaying } from './coach/explain.ts';
import type { CatalogueItem } from './content/course.ts';
import type { CourseLevel, Track } from './content/lessons.ts';
import type { LessonProgress } from './protocol.ts';

export const CONCEPT_STATUSES = ['understood', 'needs-work', 'unseen'] as const;
export type ConceptStatus = (typeof CONCEPT_STATUSES)[number];

export const EVIDENCE_CONFIDENCES = ['none', 'low', 'medium', 'high'] as const;
export type EvidenceConfidence = (typeof EVIDENCE_CONFIDENCES)[number];

export type ConceptObservationOutcome = 'demonstrated' | 'missed';

export interface ConceptSourceCounts {
  /** Times the Player applied the concept well (Best/Good in games, or solved first time in Puzzles). */
  demonstrated: number;
  /** Times the Player missed or misapplied the concept (Mistake/Blunder in games, or missed in Puzzles). */
  missed: number;
}

export interface ConceptEvidenceExample {
  source: 'game' | 'puzzle';
  outcome: ConceptObservationOutcome;
  /** Game id as string when `source === 'game'`, or Puzzle id when `source === 'puzzle'`. */
  refId: string;
  /** 1-based ply in the game when `source === 'game'`. */
  ply?: number;
  /** Short plain-language summary of what happened. */
  summary: string;
  /** ISO timestamp of when the game was played or the Puzzle was attempted. */
  at: string;
}

export interface ConceptLessonState {
  started: boolean;
  completed: boolean;
  step: number;
  updatedAt: string | null;
}

export interface ConceptRecord {
  /** Matches `CatalogueItem.id` in the Course catalogue (e.g. "forks", "opening-principles"). */
  conceptId: string;
  name: string;
  track: Track;
  level: CourseLevel;
  status: ConceptStatus;
  confidence: EvidenceConfidence;
  /**
   * Mastery score in [0, 1], or null when there is no evidence yet. Useful for ordering
   * concepts within `needs-work` or `understood` (for example in a personal lesson plan).
   */
  score: number | null;
  games: ConceptSourceCounts;
  puzzles: ConceptSourceCounts;
  lesson: ConceptLessonState;
  /** Most recent concrete examples backing this concept's status (up to 3). */
  examples: ConceptEvidenceExample[];
  /** Plain-language one-line summary of the evidence. */
  reason: string;
  /** ISO timestamp of the newest piece of evidence, or null when unseen. */
  lastSeenAt: string | null;
}

export interface ConceptKnowledgeSummary {
  total: number;
  understood: number;
  needsWork: number;
  unseen: number;
  reviewedGames: number;
  puzzlesAttempted: number;
  lessonsCompleted: number;
}

export interface ConceptKnowledge {
  summary: ConceptKnowledgeSummary;
  /** Every Course concept, in Course catalogue order. */
  concepts: ConceptRecord[];
}

export interface GameConceptObservation {
  gameId: number;
  ply: number;
  conceptId: string;
  outcome: ConceptObservationOutcome;
  summary: string;
  at: string;
}

export interface PuzzleObservation {
  puzzleId: string;
  lessonId: string;
  solved: boolean;
  mistakes: number;
  attemptedAt: string;
}

export interface GameConceptInput {
  gameId: number;
  playerSide: Side;
  opening: string;
  playedAt: string;
  moves: readonly GradedMove[];
  catalogue: readonly CatalogueItem[];
}

export interface ConceptKnowledgeInput {
  catalogue: readonly CatalogueItem[];
  lessons: readonly LessonProgress[];
  puzzles: readonly PuzzleObservation[];
  gameObservations: readonly GameConceptObservation[];
  reviewedGames: number;
}

const UNDERSTOOD_RATE = 0.75;
const LESSON_ONLY_SCORE = 0.75;
const MAX_EXAMPLES = 3;
const OPENING_MAX_PLY = 20;

const isGood = (grade: GradedMove['grade']): boolean => grade === 'Best' || grade === 'Good';
const isBad = (grade: GradedMove['grade']): boolean => grade === 'Mistake' || grade === 'Blunder';
const moveNum = (ply: number): number => Math.ceil(ply / 2);

/**
 * Extracts deterministic concept observations from one reviewed game's Engine-graded moves.
 * Only concepts present in `catalogue` are emitted, and each `(ply, conceptId)` is emitted at most once.
 */
export function extractGameConceptObservations(input: GameConceptInput): GameConceptObservation[] {
  const { gameId, playerSide, opening, playedAt, moves, catalogue } = input;
  const knownIds = new Set(catalogue.map((c) => c.id));
  const out: GameConceptObservation[] = [];
  const seen = new Set<string>();

  const push = (ply: number, conceptId: string, outcome: ConceptObservationOutcome, summary: string) => {
    if (!knownIds.has(conceptId)) return;
    const key = `${ply}:${conceptId}`;
    if (seen.has(key)) return;
    seen.add(key);
    out.push({ gameId, ply, conceptId, outcome, summary, at: playedAt });
  };

  let openingMoves = 0;
  let openingGood = 0;
  let openingBad = 0;
  let openingFirstBadPly: number | null = null;
  let openingLastGoodPly: number | null = null;
  let castledWell = false;
  let developedWell = 0;

  const endgameStats: Record<'king-and-pawn' | 'rook-endgame-basics' | 'minor-piece-endgames', { total: number; good: number; bad: number; firstBadPly: number | null; lastGoodPly: number | null }> = {
    'king-and-pawn': { total: 0, good: 0, bad: 0, firstBadPly: null, lastGoodPly: null },
    'rook-endgame-basics': { total: 0, good: 0, bad: 0, firstBadPly: null, lastGoodPly: null },
    'minor-piece-endgames': { total: 0, good: 0, bad: 0, firstBadPly: null, lastGoodPly: null },
  };

  for (let i = 0; i < moves.length; i++) {
    const m = moves[i] as GradedMove;
    if (m.side !== playerSide) continue;
    const n = moveNum(m.ply);
    const best = m.candidates[0];
    const replyLine = moves[i + 1]?.candidates[0]?.pv ?? [];
    const posBefore = positionFromFen(m.fenBefore);
    const inCheck = posBefore.isCheck();

    // 1. Getting out of check (when there is a real choice)
    if (inCheck && legalMoves(m.fenBefore).length > 1) {
      if (isGood(m.grade)) push(m.ply, 'check', 'demonstrated', `Got out of check cleanly on move ${n} (${m.san}).`);
      else if (isBad(m.grade)) push(m.ply, 'check', 'missed', `Struggled getting out of check on move ${n} (${m.san}).`);
    }

    // 2. Mate in one / two and back-rank mate
    if (best?.score.mate === 1) {
      const backRank = isBackRankMate(m.fenBefore, best.pv, playerSide);
      if (m.san.endsWith('#')) {
        push(m.ply, 'mate-in-one', 'demonstrated', `Found mate in one on move ${n} (${m.san}).`);
        if (backRank) push(m.ply, 'back-rank-mate', 'demonstrated', `Found a back-rank mate on move ${n} (${m.san}).`);
      } else if (isBad(m.grade)) {
        push(m.ply, 'mate-in-one', 'missed', `Missed mate in one on move ${n} (${best.san}).`);
        if (backRank) push(m.ply, 'back-rank-mate', 'missed', `Missed a back-rank mate on move ${n} (${best.san}).`);
      }
    } else if (best?.score.mate === 2) {
      if (isGood(m.grade)) push(m.ply, 'mate-in-two', 'demonstrated', `Found mate in two on move ${n} (${m.san}).`);
      else if (isBad(m.grade)) push(m.ply, 'mate-in-two', 'missed', `Missed mate in two on move ${n} (${best.san}).`);
    }

    // Allowed back-rank mate
    if (isBad(m.grade) && m.playedScore.mate !== undefined && m.playedScore.mate < 0 && m.playedScore.mate >= -2 && replyLine.length > 0) {
      if (isBackRankMate(m.fenAfter, replyLine, otherSide(playerSide))) {
        push(m.ply, 'back-rank-mate', 'missed', `Allowed a back-rank mate on move ${n} (${m.san}).`);
      }
    }

    // 3. Tactical Themes from Engine facts
    const playedFacts = moveFacts(m.fenBefore, m.uci, replyLine);
    if (isGood(m.grade)) {
      const playedOutcome = lineOutcome(playerSide, readLine(m.fenBefore, [m.uci, ...replyLine]), m.playedScore);
      const confirmedGain = worthSaying(playedOutcome, m.fenBefore, m.playedScore) && playedOutcome.gain > 0;
      for (const f of playedFacts) {
        if (f.kind === 'double-attack' && confirmedGain) {
          if (isForkPiece(f.by.role)) push(m.ply, 'forks', 'demonstrated', `Found a ${f.by.role} fork on move ${n} (${m.san}).`);
          else push(m.ply, 'double-attack', 'demonstrated', `Found a double attack on move ${n} (${m.san}).`);
        } else if (f.kind === 'skewer') {
          push(m.ply, 'skewers', 'demonstrated', `Found a skewer on move ${n} (${m.san}).`);
        } else if (f.kind === 'pinned-attackers') {
          push(m.ply, 'pins', 'demonstrated', `Used a pin on move ${n} (${m.san}).`);
        } else if (f.kind === 'attacks' && confirmedGain && f.targets.some((t) => t.attacker.square !== m.uci.slice(2, 4))) {
          if (m.san.endsWith('+') || m.san.endsWith('#')) {
            push(m.ply, 'discovered-check', 'demonstrated', `Found a discovered check on move ${n} (${m.san}).`);
          } else {
            push(m.ply, 'discovered-attacks', 'demonstrated', `Found a discovered attack on move ${n} (${m.san}).`);
          }
        } else if (f.kind === 'promotes') {
          push(m.ply, 'pawn-promotion', 'demonstrated', `Promoted a pawn on move ${n} (${m.san}).`);
        } else if (f.kind === 'castles' && m.ply <= OPENING_MAX_PLY) {
          castledWell = true;
        } else if (f.kind === 'develops' && m.ply <= OPENING_MAX_PLY) {
          developedWell++;
        }
      }

      // Attack and defence demonstrated: saved an attacked piece or won an undefended one
      if (!inCheck) {
        const looseBefore = loosePieces(m.fenBefore);
        const ownLooseBefore = looseBefore.filter((l) => l.piece.side === playerSide);
        if (ownLooseBefore.length > 0) {
          const looseAfter = loosePieces(m.fenAfter);
          const ownLooseAfter = looseAfter.filter((l) => l.piece.side === playerSide);
          if (ownLooseAfter.length < ownLooseBefore.length) {
            push(m.ply, 'attack-and-defend', 'demonstrated', `Saved an attacked piece on move ${n} (${m.san}).`);
          }
        } else if (m.san.includes('x')) {
          const targetSq = m.uci.slice(2, 4);
          if (looseBefore.some((l) => l.piece.side !== playerSide && !l.defended && l.piece.square === targetSq)) {
            push(m.ply, 'attack-and-defend', 'demonstrated', `Took an undefended piece on move ${n} (${m.san}).`);
          }
        }
      }
    } else if (isBad(m.grade)) {
      // Missed opportunity in best move
      if (best && best.uci !== m.uci) {
        const bestFacts = moveFacts(m.fenBefore, best.uci, best.pv.slice(1));
        const bestOutcome = lineOutcome(playerSide, readLine(m.fenBefore, best.pv), best.score);
        const bestGain = worthSaying(bestOutcome, m.fenBefore, best.score) && bestOutcome.gain > 0;
        for (const f of bestFacts) {
          if (f.kind === 'double-attack' && bestGain) {
            if (isForkPiece(f.by.role)) push(m.ply, 'forks', 'missed', `Missed a ${f.by.role} fork on move ${n} (${best.san}).`);
            else push(m.ply, 'double-attack', 'missed', `Missed a double attack on move ${n} (${best.san}).`);
          } else if (f.kind === 'skewer') {
            push(m.ply, 'skewers', 'missed', `Missed a skewer on move ${n} (${best.san}).`);
          } else if (f.kind === 'pinned-attackers') {
            push(m.ply, 'pins', 'missed', `Missed a pin on move ${n} (${best.san}).`);
          } else if (f.kind === 'attacks' && bestGain && f.targets.some((t) => t.attacker.square !== best.uci.slice(2, 4))) {
            if (best.san.endsWith('+') || best.san.endsWith('#')) {
              push(m.ply, 'discovered-check', 'missed', `Missed a discovered check on move ${n} (${best.san}).`);
            } else {
              push(m.ply, 'discovered-attacks', 'missed', `Missed a discovered attack on move ${n} (${best.san}).`);
            }
          } else if (f.kind === 'promotes') {
            push(m.ply, 'pawn-promotion', 'missed', `Missed a pawn promotion on move ${n} (${best.san}).`);
          }
        }
      }

      // Exposed own piece or castling error
      for (const f of playedFacts) {
        if (f.kind === 'leaves') {
          if (f.moved && !f.wasLoose) {
            push(m.ply, 'blunder-check', 'missed', `Put a ${f.loose.piece.role} where it could be taken on move ${n} (${m.san}).`);
          } else {
            push(m.ply, 'attack-and-defend', 'missed', `Left a ${f.loose.piece.role} undefended on move ${n} (${m.san}).`);
          }
        } else if (f.kind === 'gives-up-castling' && m.ply <= OPENING_MAX_PLY) {
          push(m.ply, 'opening-principles', 'missed', `Gave up castling early on move ${n} (${m.san}).`);
        }
      }

      // Allowed opponent fork or skewer in reply
      const replyFirst = replyLine[0];
      if (replyFirst) {
        const replyFacts = moveFacts(m.fenAfter, replyFirst, replyLine.slice(1));
        for (const f of replyFacts) {
          if (f.kind === 'double-attack') {
            if (isForkPiece(f.by.role)) push(m.ply, 'forks', 'missed', `Allowed a ${f.by.role} fork on move ${n} (${m.san}).`);
            else push(m.ply, 'double-attack', 'missed', `Allowed a double attack on move ${n} (${m.san}).`);
          } else if (f.kind === 'skewer') {
            push(m.ply, 'skewers', 'missed', `Allowed a skewer on move ${n} (${m.san}).`);
          }
        }
      }
    }

    // 4. Track opening phase stats (for opening-principles and matching opening Lesson)
    if (m.ply <= OPENING_MAX_PLY) {
      openingMoves++;
      if (isGood(m.grade)) {
        openingGood++;
        openingLastGoodPly = m.ply;
      } else if (isBad(m.grade)) {
        openingBad++;
        openingFirstBadPly ??= m.ply;
      }
    }

    // 5. Track endgame phase stats
    const eg = classifyEndgame(m.fenBefore);
    if (eg) {
      const bucket = endgameStats[eg];
      bucket.total++;
      if (isGood(m.grade)) {
        bucket.good++;
        bucket.lastGoodPly = m.ply;
      } else if (isBad(m.grade)) {
        bucket.bad++;
        bucket.firstBadPly ??= m.ply;
      }
    }
  }

  // Per-game summary for opening principles
  if (openingMoves >= 4) {
    if (openingBad === 0 && openingGood / openingMoves >= 0.75 && (castledWell || developedWell >= 2)) {
      push(openingLastGoodPly ?? 1, 'opening-principles', 'demonstrated', `Played a solid opening (${openingGood} of ${openingMoves} moves Best or Good).`);
    } else if (openingBad >= 2 && openingFirstBadPly !== null) {
      push(openingFirstBadPly, 'opening-principles', 'missed', `Made ${openingBad} Mistakes or Blunders in the opening.`);
    }
  }

  // Per-game summary for matching opening Lesson
  const openingLesson = matchOpeningLesson(opening, playerSide, catalogue);
  if (openingLesson && openingMoves >= 4) {
    if (openingBad === 0 && openingGood / openingMoves >= 0.75) {
      push(openingLastGoodPly ?? 1, openingLesson.id, 'demonstrated', `Handled the ${openingLesson.name} well (${openingGood} of ${openingMoves} moves Best or Good).`);
    } else if (openingBad >= 1 && openingFirstBadPly !== null) {
      push(openingFirstBadPly, openingLesson.id, 'missed', `Struggled in the ${openingLesson.name} (${openingBad} of ${openingMoves} moves Mistakes or Blunders).`);
    }
  }

  // Per-game summary for endgame types
  const endgameLabels: Record<keyof typeof endgameStats, string> = {
    'king-and-pawn': 'king and pawn endgame',
    'rook-endgame-basics': 'rook endgame',
    'minor-piece-endgames': 'minor piece endgame',
  };
  for (const [id, bucket] of Object.entries(endgameStats) as [keyof typeof endgameStats, (typeof endgameStats)['king-and-pawn']][]) {
    if (bucket.total < 3) continue;
    if (bucket.bad === 0 && bucket.good / bucket.total >= 0.75) {
      push(bucket.lastGoodPly ?? 1, id, 'demonstrated', `Played the ${endgameLabels[id]} accurately (${bucket.good} of ${bucket.total} moves Best or Good).`);
    } else if (bucket.bad >= 1 && bucket.firstBadPly !== null) {
      push(bucket.firstBadPly, id, 'missed', `Made ${bucket.bad} ${bucket.bad === 1 ? 'Mistake or Blunder' : 'Mistakes or Blunders'} in a ${endgameLabels[id]}.`);
    }
  }

  return out;
}

/** Builds the complete ConceptKnowledge view across all Course concepts. */
export function buildConceptKnowledge(input: ConceptKnowledgeInput): ConceptKnowledge {
  const { catalogue, lessons, puzzles, gameObservations, reviewedGames } = input;
  const lessonById = new Map(lessons.map((l) => [l.lessonId, l]));

  const gamesByConcept = new Map<string, GameConceptObservation[]>();
  for (const obs of gameObservations) {
    const list = gamesByConcept.get(obs.conceptId);
    if (list) list.push(obs);
    else gamesByConcept.set(obs.conceptId, [obs]);
  }

  const puzzlesByConcept = new Map<string, PuzzleObservation[]>();
  for (const p of puzzles) {
    const list = puzzlesByConcept.get(p.lessonId);
    if (list) list.push(p);
    else puzzlesByConcept.set(p.lessonId, [p]);
  }

  let understood = 0;
  let needsWork = 0;
  let unseen = 0;

  const concepts: ConceptRecord[] = catalogue.map((item) => {
    const gObs = gamesByConcept.get(item.id) ?? [];
    const pObs = puzzlesByConcept.get(item.id) ?? [];
    const prog = lessonById.get(item.id);

    const games: ConceptSourceCounts = {
      demonstrated: gObs.filter((o) => o.outcome === 'demonstrated').length,
      missed: gObs.filter((o) => o.outcome === 'missed').length,
    };
    const puzzlesCount: ConceptSourceCounts = {
      demonstrated: pObs.filter((p) => p.solved).length,
      missed: pObs.filter((p) => !p.solved).length,
    };
    const lesson: ConceptLessonState = {
      started: Boolean(prog && (prog.completed || prog.step > 0)),
      completed: Boolean(prog?.completed),
      step: prog?.step ?? 0,
      updatedAt: prog?.updatedAt ?? null,
    };

    const obsDemonstrated = games.demonstrated + puzzlesCount.demonstrated;
    const obsMissed = games.missed + puzzlesCount.missed;
    const obsTotal = obsDemonstrated + obsMissed;
    const rawRate = obsTotal > 0 ? obsDemonstrated / obsTotal : null;

    let status: ConceptStatus;
    let score: number | null;
    if (obsTotal === 0) {
      if (lesson.completed) {
        status = 'understood';
        score = LESSON_ONLY_SCORE;
      } else {
        status = 'unseen';
        score = null;
      }
    } else if ((rawRate as number) < UNDERSTOOD_RATE) {
      status = 'needs-work';
      score = roundScore(rawRate as number);
    } else if (obsTotal >= 2 || lesson.completed) {
      status = 'understood';
      score = roundScore(rawRate as number);
    } else {
      // One single demonstrated observation with no Lesson yet: keep unseen until confirmed.
      status = 'unseen';
      score = roundScore(rawRate as number);
    }

    const gamesTotal = games.demonstrated + games.missed;
    const puzzlesTotal = puzzlesCount.demonstrated + puzzlesCount.missed;
    let confidence: EvidenceConfidence;
    if (obsTotal === 0) {
      confidence = lesson.completed ? 'low' : 'none';
    } else if (obsTotal >= 6 || (obsTotal >= 4 && gamesTotal > 0 && puzzlesTotal > 0)) {
      confidence = 'high';
    } else if (obsTotal >= 3 || (obsTotal >= 2 && lesson.completed)) {
      confidence = 'medium';
    } else {
      confidence = 'low';
    }

    const examples: ConceptEvidenceExample[] = [
      ...gObs.map(
        (o): ConceptEvidenceExample => ({
          source: 'game',
          outcome: o.outcome,
          refId: String(o.gameId),
          ply: o.ply,
          summary: o.summary,
          at: o.at,
        }),
      ),
      ...pObs.map(
        (p): ConceptEvidenceExample => ({
          source: 'puzzle',
          outcome: p.solved ? 'demonstrated' : 'missed',
          refId: p.puzzleId,
          summary: p.solved ? 'Solved a Puzzle on the first try.' : 'Missed a Puzzle on the first try.',
          at: p.attemptedAt,
        }),
      ),
    ]
      .sort((a, b) => b.at.localeCompare(a.at))
      .slice(0, MAX_EXAMPLES);

    const timestamps = [
      ...gObs.map((o) => o.at),
      ...pObs.map((p) => p.attemptedAt),
      ...(lesson.updatedAt ? [lesson.updatedAt] : []),
    ].sort((a, b) => b.localeCompare(a));
    const lastSeenAt = timestamps[0] ?? null;

    const reason = buildReason({ status, games, puzzles: puzzlesCount, lesson });

    if (status === 'understood') understood++;
    else if (status === 'needs-work') needsWork++;
    else unseen++;

    return {
      conceptId: item.id,
      name: item.name,
      track: item.track,
      level: item.level,
      status,
      confidence,
      score,
      games,
      puzzles: puzzlesCount,
      lesson,
      examples,
      reason,
      lastSeenAt,
    };
  });

  const catalogueIds = new Set(catalogue.map((c) => c.id));
  const lessonsCompleted = lessons.filter((l) => l.completed && catalogueIds.has(l.lessonId)).length;

  return {
    summary: {
      total: catalogue.length,
      understood,
      needsWork,
      unseen,
      reviewedGames,
      puzzlesAttempted: puzzles.length,
      lessonsCompleted,
    },
    concepts,
  };
}

/** Returns concepts with the given status, ordered most actionable first for `needs-work`. */
export function conceptsByStatus(knowledge: ConceptKnowledge, status: ConceptStatus): ConceptRecord[] {
  const list = knowledge.concepts.filter((c) => c.status === status);
  if (status === 'needs-work') {
    return list.sort((a, b) => (a.score ?? 1) - (b.score ?? 1) || totalMissed(b) - totalMissed(a));
  }
  if (status === 'understood') {
    return list.sort((a, b) => (b.score ?? 0) - (a.score ?? 0) || totalDemonstrated(b) - totalDemonstrated(a));
  }
  return list;
}

/** Indexes ConceptKnowledge by `conceptId` for fast lookup (e.g. from a personal lesson plan). */
export function conceptMap(knowledge: ConceptKnowledge): Map<string, ConceptRecord> {
  return new Map(knowledge.concepts.map((c) => [c.conceptId, c]));
}

function totalMissed(c: ConceptRecord): number {
  return c.games.missed + c.puzzles.missed;
}

function totalDemonstrated(c: ConceptRecord): number {
  return c.games.demonstrated + c.puzzles.demonstrated;
}

function roundScore(value: number): number {
  return Math.round(value * 100) / 100;
}

function buildReason(args: {
  status: ConceptStatus;
  games: ConceptSourceCounts;
  puzzles: ConceptSourceCounts;
  lesson: ConceptLessonState;
}): string {
  const { status, games, puzzles, lesson } = args;
  const gTotal = games.demonstrated + games.missed;
  const pTotal = puzzles.demonstrated + puzzles.missed;
  const parts: string[] = [];

  if (gTotal > 0) {
    if (status === 'needs-work' && games.missed > 0) {
      parts.push(`Missed in ${games.missed} of ${gTotal} reviewed-game ${gTotal === 1 ? 'moment' : 'moments'}`);
    } else {
      parts.push(`Shown in ${games.demonstrated} of ${gTotal} reviewed-game ${gTotal === 1 ? 'moment' : 'moments'}`);
    }
  }
  if (pTotal > 0) {
    if (status === 'needs-work' && puzzles.missed > 0) {
      parts.push(`missed ${puzzles.missed} of ${pTotal} ${pTotal === 1 ? 'Puzzle' : 'Puzzles'}`);
    } else {
      parts.push(`solved ${puzzles.demonstrated} of ${pTotal} ${pTotal === 1 ? 'Puzzle' : 'Puzzles'} first try`);
    }
  }
  if (lesson.completed) {
    parts.push(parts.length ? 'Lesson complete' : 'Lesson complete; not yet tested in games or Puzzles');
  } else if (lesson.started && parts.length === 0) {
    parts.push('Lesson started; not yet demonstrated in games or Puzzles');
  }

  if (parts.length === 0) return 'No evidence from reviewed games, Puzzles or Lessons yet.';
  const sentence = parts.join('; ');
  const first = sentence[0]?.toUpperCase() ?? '';
  if (status === 'unseen' && gTotal + pTotal === 1 && !lesson.completed) {
    return `${first}${sentence.slice(1)}; needs more evidence to confirm.`;
  }
  return `${first}${sentence.slice(1)}.`;
}

function isForkPiece(role: string): boolean {
  return role === 'knight' || role === 'pawn' || role === 'bishop';
}

function isBackRankMate(fen: string, pv: readonly string[], matingSide: Side): boolean {
  const plies = readLine(fen, pv);
  const outcome = lineOutcome(matingSide, plies);
  const mate = outcome.mate;
  if (!mate || mate.by !== matingSide || !mate.giver || !mate.boxedBy?.length) return false;
  if (mate.giver.role !== 'rook' && mate.giver.role !== 'queen') return false;
  const victimRank = matingSide === 'white' ? '8' : '1';
  if (mate.giver.square[1] !== victimRank) return false;
  const pawnRank = matingSide === 'white' ? '7' : '2';
  return mate.boxedBy.some((p) => p.role === 'pawn' && p.square[1] === pawnRank);
}

function classifyEndgame(fen: string): 'king-and-pawn' | 'rook-endgame-basics' | 'minor-piece-endgames' | null {
  const board = positionFromFen(fen).board;
  let queens = 0;
  let rooks = 0;
  let minors = 0;
  let pawns = 0;
  for (const [, p] of board) {
    if (p.role === 'queen') queens++;
    else if (p.role === 'rook') rooks++;
    else if (p.role === 'bishop' || p.role === 'knight') minors++;
    else if (p.role === 'pawn') pawns++;
  }
  if (queens > 0 || pawns === 0) return null;
  if (rooks === 0 && minors === 0) return 'king-and-pawn';
  if (rooks > 0 && minors === 0) return 'rook-endgame-basics';
  if (rooks === 0 && minors > 0 && minors <= 4) return 'minor-piece-endgames';
  return null;
}

function normaliseOpening(name: string): string {
  return name.toLowerCase().replace(/defence/g, 'defense').replace(/[^a-z0-9]+/g, ' ').trim();
}

function matchOpeningLesson(opening: string, playerSide: Side, catalogue: readonly CatalogueItem[]): CatalogueItem | undefined {
  const norm = normaliseOpening(opening);
  if (!norm || norm === 'unknown opening') return undefined;
  const candidates = catalogue
    .filter((l) => l.kind === 'opening' && l.side === playerSide)
    .map((l) => ({ lesson: l, key: normaliseOpening(l.name) }))
    .filter(({ key }) => key.length >= 4 && norm.includes(key))
    .sort((a, b) => b.key.length - a.key.length);
  return candidates[0]?.lesson;
}
