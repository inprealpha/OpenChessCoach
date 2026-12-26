// Builds the compact, fresh brief every Coach call starts from.
import { boardFacts } from './players-words.ts';
import { missedEnd, type Candidate } from '../analysis.ts';
import { isQueenOrRookEnding, otherSide, outcomeOf, playUci, SIDE_NAMES, turnOf, type Side } from '../chess.ts';
import type { Score } from '../engine.ts';
import { formatScore, gradeMove, isSoundGrade, MOVE_GRADES, negateScore, standing, winningChances, type MoveGrade } from '../grader.ts';
import { finishedScore, type PositionScore } from '../position-score.ts';
import { saidInPlay, type CoachJob, type GradeCounts, type PlayerLevel, type PlayerProfile } from '../protocol.ts';
import { isForcing, nullMoveFen } from '../threat.ts';
import { winningChancesFor } from '../winning-chances.ts';
import { describeFact, describeOutcome, lineOutcome, landsOpen, moveFacts, openingControl, readLine, worthSaying, type MoveFact, type Previous } from './explain.ts';
import type { CoachAsk, GameFacts, GameMoveFact, Judged } from './types.ts';
import { WISH_JOBS } from './wishes.ts';

/** Hard ceiling on the serialised brief, in characters. */
export const BRIEF_BUDGET = 3500;

const MAX_CANDIDATES = 5;
const MAX_REPLIES = 3;
const LINE_PLIES = 5;
/** In play the Coach reads the lines alone, so it gets more of them. */
const LIVE_PLIES = 8;
const RECENT_PLIES = 16;
const MAX_QUESTION = 400;
const MAX_SUMMARY = 1500;
const MAX_NOTES = 700;
/**
 * Longest Lesson learning goal and key idea. The Lesson data check holds the data to them,
 * and the brief never trims them, so the largest brief still fits its budget.
 */
export const MAX_LEARNING_GOAL = 240;
export const MAX_KEY_IDEA = 140;
const MAX_LESSON_NAME = 80;

export interface BriefCandidate {
  san: string;
  uci: string;
  /** Engine evaluation from the side to move, e.g. "+0.45" or "M3". Not "eval": the Coach reads this key. */
  evaluation: string;
  /** How the Engine grades this candidate compared with its best move. */
  grade: MoveGrade;
  /** The Engine's line after it, in SAN. Empty for a reply on a turn that keeps the Lesson's move back. */
  line: string;
  /** What the move does on the board, read off the board and the Engine's line (see explain.ts). */
  does?: string;
  /** What the forcing moves right after it lead to, for the side that plays it: material or a mate. */
  result?: string;
  /** The Player's question names this move. When the Engine didn't list it, it comes after the candidates. */
  asked?: true;
}

/**
 * Everything the Coach sees. Every chess judgement in it comes from the Engine:
 * there is deliberately no field for the Coach's own evaluation.
 */
export interface Brief {
  job: CoachJob;
  /** Who the explanation is pitched at, from the Player Profile. */
  level: PlayerLevel;
  rating?: number;
  playerSide?: Side;
  /**
   * The owner didn't play this game (#33): `playerSide` is the side the Review follows, which the
   * Coach names as White or Black, never as "you".
   */
  ownGame?: false;
  sideToMove: Side;
  fen: string;
  recentMoves: string;
  /** The moves before those, when other people played them. */
  othersMoves?: string;
  /** What the Player said of the move, which they didn't play. */
  judged?: Judged;
  move?: { san: string; uci: string; grade: MoveGrade; evaluationAfter: string; does?: string; result?: string; draw?: string; missed?: Missed; standing?: string };
  /**
   * `side`'s Winning Chances in `fen` and after the move, as the screen shows their numbers ("68%",
   * or a mate such as "White mates in 3"). `side` is the Player's side when the brief has one. Only
   * the numbers: given the screen's whole label, the Coach copied it into its sentence (#32). A Why
   * Question about a move has them only when it asks for a number; otherwise `move.standing` says in
   * a word who stands better (see `asksForNumbers`).
   */
  winningChances?: { side: Side; before: string; after?: string };
  candidates: BriefCandidate[];
  replies?: BriefCandidate[];
  /**
   * What `by`, the side not to move in `fen`, would play if it were their move: a forcing move the
   * Engine found that would cost the side to move at least an Inaccuracy, with the Engine's
   * line after it. With a move, it is there only when the Engine's best reply to the move is still
   * that threat (`ignored`), and it is played from the position after the move (see `threatFen`).
   */
  threat?: { by: Side; san: string; uci: string; line: string; ignored?: true };
  /**
   * A Lesson turn's context. `isLessonMove: false` marks a move that isn't the one the Lesson
   * teaches, while the Player may try again: the brief then keeps back the Lesson's move and the
   * Engine's best move (no candidates, no notes, and nothing of the
   * Engine's lines past the replies: no line after a reply or the threat, and a result with no
   * moves), so the Coach explains the move played and what it allows without giving the answer away.
   */
  lesson?: { opening: string; notes: string; isLessonMove?: false };
  /**
   * During a Lesson, on every Coach call: the Lesson, its learning goal and the current part's key
   * idea, so the Coach stays on the Lesson's point. The Lesson's aim, never an Engine fact.
   * A Lesson turn leaves the name out: `lesson.opening` already gives it. A Lesson turn that keeps
   * the answer back leaves the key idea out too: it can all but name the Lesson's move.
   */
  focus?: { lesson?: string; learningGoal: string; keyIdea?: string };
  /** How the Player asked to be taught, in their own words, oldest first. */
  wishes?: string[];
  /** With wishes: the opening the game came from. */
  opening?: string;
  question?: string;
  /** What the Player has already read about the move, on the screen above the reply: in a Lesson, or at a Review's key moment. */
  shown?: string;
  /**
   * A Lesson turn with a question, or a first Why Question: what the board shows, after the move, about the
   * moved piece and the squares the Player's words name (see players-words.ts), so the Coach can say
   * whether they are right.
   */
  board?: string[];
  summary?: string;
  /**
   * A Review's overview: the whole game rather than one position, so `fen` is the final position
   * and there are no candidates. Every move in it was graded by the desktop's Engine; `move` is
   * each one as a scoresheet writes it, the way the Coach names it so the screen can link it.
   */
  game?: {
    opening: string;
    result: string;
    /** What the result doesn't show about how the game ended. */
    ending?: string;
    /** How the Player stood when it stopped by resignation, agreement or the clock: they may have stood no worse. */
    playerAtTheEnd?: string;
    /** Each side's Move Grade counts, as "Best 12, Good 20, Inaccuracy 3, Mistake 2, Blunder 0". */
    grades: { player: string; opponent: string };
    /** The Player's moves the Review's key moments walk through, each with the Engine's best move instead. */
    moments: BriefGameMove[];
    /** Either side's other Mistakes and Blunders, and Best moves where every other move was much worse (`only`). */
    standouts: BriefGameMove[];
  };
}

/**
 * Such a turn keeps the better move back, so a move that loses nothing itself needs another reason
 * for its Move Grade: what the Engine's best move would have led to, in kind only. Naming the piece
 * would all but name the move.
 */
export type Missed = 'a forced mate' | 'a draw' | 'a chance to win material';

/** A move of the game in a Review overview's brief. */
export interface BriefGameMove {
  /** As a scoresheet writes it: "11. Bxf7+", "24… Nxf2". */
  move: string;
  uci: string;
  by: Side;
  grade: MoveGrade;
  /** How the Player stood before and after a Mistake or a Blunder: "winning, then level". */
  player?: string;
  /** Graded Best, and every other move the Engine listed would have given up at least a Mistake's worth. */
  only?: true;
  /** A key moment's better move: the Engine's best move in its place, in SAN and UCI. */
  better?: string;
  betterUci?: string;
}

export function briefSize(brief: Brief): number {
  return JSON.stringify(brief).length;
}

export class BriefTooLargeError extends Error {
  readonly size: number;
  constructor(size: number) {
    super(`Coach brief is ${size} characters, over the ${BRIEF_BUDGET}-character budget`);
    this.size = size;
  }
}

/** Throws when a brief is over budget. The backend runs it before every Coach call. */
export function assertBriefWithinBudget(brief: Brief): void {
  const size = briefSize(brief);
  if (size > BRIEF_BUDGET) throw new BriefTooLargeError(size);
}

export interface BriefInput {
  ask: CoachAsk;
  profile: Pick<PlayerProfile, 'level' | 'rating' | 'lichessRating'>;
  wishes?: readonly string[];
  summary?: string;
}

/**
 * The ask for a Lesson turn on a move that isn't the Lesson's, while the Player may try again. What
 * could give the answer away leaves the ask here, before anything is written, so the brief can't say it:
 * the Engine's moves, the Lesson's note and key idea, and all replies but
 * the best. What stays of the Engine's best move never says which move it is.
 */
function withoutTheAnswer(ask: CoachAsk, lesson: NonNullable<CoachAsk['lesson']>) {
  const known: CoachAsk = {
    ...ask,
    candidates: [],
    ...(ask.replies ? { replies: ask.replies.slice(0, 1) } : {}),
    lesson: { ...lesson, notes: '' },
    ...(ask.lessonFocus ? { lessonFocus: { ...ask.lessonFocus, keyIdea: '' } } : {}),
  };
  return { ask: known, gradeAgainst: ask.candidates[0] };
}

/** The Player's next move is often the Lesson's, so with the answer kept back every line stops before it. */
function stopAfterTheReply(brief: Brief): void {
  for (const c of brief.candidates) c.line = c.line.split(' ')[0] ?? '';
  for (const reply of brief.replies ?? []) reply.line = '';
  if (brief.threat) brief.threat.line = '';
}

export function buildBrief({ ask: full, profile, summary, wishes }: BriefInput): Brief {
  const kept = full.lesson?.isLessonMove === false ? withoutTheAnswer(full, full.lesson) : undefined;
  const ask = kept?.ask ?? full;
  const withheld: Withheld = kept ? { moves: true, mateDetails: true } : {};
  // The move's own candidate line can differ from the line after the move: the move's facts come from the latter.
  const best = ask.candidates[0];
  const line = ask.replies?.[0]?.pv ?? [];
  const plies = saidInPlay(ask.job) ? LIVE_PLIES : LINE_PLIES;
  const candidates = briefCandidates(ask.fen, ask.candidates, MAX_CANDIDATES, (c, i) =>
    c.uci === ask.move?.uci ? {} : explained(ask.fen, c.uci, c.pv.slice(1), c.score, {},
      i === 0 && ask.move ? { other: { uci: ask.move.uci, line }, recommended: true } : {}),
    best, plies);
  // The moves the Player's question names: marked among the candidates, or added after them,
  // graded against the Engine's best move as the candidates are.
  // Kept back in a Lesson, they are the only candidates: the Player found them without help.
  const asked = ask.asked ?? [];
  for (const c of candidates) if (asked.some((a) => a.uci === c.uci)) c.asked = true;
  const others = asked.filter((a) => !candidates.some((c) => c.uci === a.uci));
  const extra = briefCandidates(ask.fen, others, others.length, (a) => explained(ask.fen, a.uci, a.pv.slice(1), a.score, withheld), kept ? kept.gradeAgainst : best);
  // A sound one is for the Player to try: what it does would explain the Lesson's move before they play
  // it, and Best would all but say that it is the one.
  candidates.push(...extra.map((c) => ({ ...(kept && isSoundGrade(c.grade) ? { uci: c.uci, san: c.san, grade: 'Good' as const, evaluation: '', line: '' } : c), asked: true as const })));
  const brief: Brief = {
    job: ask.job,
    level: profile.level,
    ...(profile.rating ? { rating: profile.rating } : {}),
    ...(ask.playerSide ? { playerSide: ask.playerSide } : {}),
    ...(ask.judged ? { judged: ask.judged } : {}),
    ...(ask.ownGame === false ? { ownGame: false as const } : {}),
    sideToMove: turnOf(ask.fen),
    fen: ask.fen,
    ...movesPlayed(ask),
    candidates,
  };
  const showChances = !ask.hideWinningChances && (ask.job === 'why' || ask.job === 'review-moment');
  let after: PositionScore | undefined;
  let forMover = ask.move?.playedScore;
  if (ask.move) {
    const played = playUci(ask.fen, ask.move.uci);
    if (played) {
      // The evaluation and Winning Chances describe the same position. Keep the evaluation
      // in the mover's terms and the original score for the line that includes the move.
      if (showChances) after = ask.positionAfter ?? bestLineScore(played.fenAfter, ask.replies ?? []);
      if (after) forMover = after.pov === brief.sideToMove ? after.score : negateScore(after.score);
      brief.move = {
        san: played.san,
        uci: played.uci,
        grade: ask.move.grade,
        evaluationAfter: formatScore(forMover ?? ask.move.playedScore),
        ...(ask.move.draw
          ? { draw: ask.move.draw }
          : explained(ask.fen, played.uci, line, ask.move.playedScore, withheld,
            best && best.uci !== played.uci ? { other: { uci: best.uci, line: best.pv.slice(1) } } : {})),
      };
      if (kept && !isSoundGrade(ask.move.grade)) {
        // The end of the game counts for more than whatever the move loses. Material is the reason only where it loses nothing.
        const end = missedEnd({ fenBefore: ask.fen, candidates: full.candidates, playedScore: ask.move.playedScore });
        const missed = end ? END_MISSED[end] : brief.move.result || !winsMaterial(full) ? undefined : 'a chance to win material';
        if (missed) brief.move.missed = missed;
      }
      // Kept back with no line to read, the Coach guessed who stands better from the Move Grade alone.
      if (kept) brief.move.standing = standingAfter(ask.move.playedScore, brief.sideToMove);
      // The replies say what they do; what the line leads to is the move's result.
      if (ask.replies?.length) {
        brief.replies = briefCandidates(played.fenAfter, ask.replies, MAX_REPLIES, (r) =>
          explained(played.fenAfter, r.uci, r.pv.slice(1), undefined, { nextMove: Boolean(kept) }, { previous: { fen: ask.fen, uci: played.uci } }),
          undefined, plies);
      }
    }
  }
  const chances = showChances && winningChancesOf(ask, after, profile.lichessRating);
  // Given the numbers, the Coach recites them. Given neither them nor a word for who stands better, it
  // guessed that from the Move Grade, and told a Player who was winning that the game was lost.
  const inWords = ask.job === 'why' && !brief.move?.san.endsWith('#') && ![ask.question ?? '', ...(wishes ?? [])].some(asksForNumbers);
  if (chances && inWords && brief.move && forMover) {
    brief.move.standing = standingAfter(forMover, brief.sideToMove);
  } else if (chances) brief.winningChances = chances;
  const threat = threatOf(ask);
  if (threat) brief.threat = threat;
  if (kept) stopAfterTheReply(brief);
  if (ask.lesson) {
    brief.lesson = {
      opening: clip(ask.lesson.opening, MAX_LESSON_NAME),
      notes: clip(ask.lesson.notes, MAX_NOTES),
      ...(kept ? { isLessonMove: false as const } : {}),
    };
    // The Lesson's own note is what the screen shows after its move.
    if (kept && ask.lesson.shown) brief.shown = clip(ask.lesson.shown, MAX_NOTES);
  }
  const focus = ask.lessonFocus;
  const keyIdea = focus?.keyIdea.trim() ?? '';
  if (focus && (focus.learningGoal.trim() || keyIdea)) {
    const name = clip(focus.lesson.trim(), MAX_LESSON_NAME);
    brief.focus = {
      ...(brief.lesson?.opening === name ? {} : { lesson: name }),
      learningGoal: clip(focus.learningGoal.trim(), MAX_LEARNING_GOAL),
      ...(keyIdea ? { keyIdea: clip(keyIdea, MAX_KEY_IDEA) } : {}),
    };
  }
  if (focus?.next) stopBefore(brief, focus.next);
  if (ask.game) brief.game = gameBrief(ask.game, ask.playerSide ?? 'white');
  if (wishes?.length && (WISH_JOBS.includes(ask.job) || saidInPlay(ask.job))) {
    brief.wishes = [...wishes];
    if (ask.openingName) brief.opening = clip(ask.openingName, MAX_LESSON_NAME);
  }
  if (ask.shown) brief.shown = clip(ask.shown, MAX_NOTES);
  if (ask.question?.trim()) brief.question = clip(ask.question.trim(), MAX_QUESTION);
  if (brief.question && ask.move && (ask.job === 'lesson-turn' || (ask.job === 'why' && !summary?.trim()))) {
    const board = boardFacts(ask.fen, ask.move.uci, brief.question);
    if (board.length) brief.board = board;
  }
  if (summary?.trim()) brief.summary = clip(summary.trim(), MAX_SUMMARY);
  return fitToBudget(brief);
}

/**
 * The moves the Coach's words may not give away, for the guard: after a move that isn't the Lesson's,
 * the Engine's sound ones and the Lesson's own, which the brief doesn't have either. After a Blunder
 * in a game, or a move that fails in a Second chance, the sound ones. Empty for every other job.
 */
export function keptBack(ask: CoachAsk): string[] {
  if (!ask.move || (!(saidInPlay(ask.job) && !isSoundGrade(ask.move.grade)) && (ask.job !== 'lesson-turn' || ask.lesson?.isLessonMove !== false))) return [];
  const sound = briefCandidates(ask.fen, ask.candidates, MAX_CANDIDATES, () => ({})).filter((c) => c.grade === 'Best' || c.grade === 'Good').map((c) => c.uci);
  return [...new Set([...sound, ...(ask.lesson?.answer ? [ask.lesson.answer] : [])])].filter((uci) => uci !== ask.move?.uci);
}

/** Ends the brief's lines before the Player's move `next`, the answer to the Lesson's next decision. */
function stopBefore(brief: Brief, next: string): void {
  const bare = (san: string) => san.replace(/[+#]$/, '');
  const isNext = (san: string) => bare(san) === bare(next);
  const stop = (move: { line?: string; result?: string } | undefined, playersTurn: 0 | 1) => {
    if (!move) return;
    const line = move.line?.split(' ') ?? [];
    const at = line.findIndex((san, i) => i % 2 === playersTurn && isNext(san));
    if (at >= 0) move.line = line.slice(0, at).join(' ');
    // A result's moves are in brackets, and what follows them describes the last one.
    const [moves] = /\(.*\)/.exec(move.result ?? '') ?? [];
    if (moves?.slice(1, -1).split(' ').slice(1).some(isNext)) move.result = move.result?.replace(/ \(.*$/, '');
  };
  for (const c of brief.candidates) stop(c, 1);
  for (const r of brief.replies ?? []) stop(r, 0);
  stop(brief.move, 1);
  stop(brief.threat, 0);
}

/** Whether these words of the Player's want a number for how the game stands or what a move cost. */
export function asksForNumbers(words: string): boolean {
  return /%|\bper ?cent|\bchances?\b|\bodds\b|\bprobab|\bscores?\b|\bnumbers?\b|\bevals?\b|\bevaluat|\bcentipawns?\b|\bpoints?\b|\bhow (much|many)\b/i.test(words);
}

/** Who stands better after the Player's move, in a word, from the Engine's score of it. */
function standingAfter(score: Score, side: Side): string {
  const chances = winningChances(score);
  const word = standing(Math.abs(chances));
  return word === 'level' ? 'the game is about level' : `${SIDE_NAMES[chances > 0 ? side : otherSide(side)]} is ${word}`;
}

const END_MISSED = { checkmate: 'a forced mate', draw: 'a draw' } as const;

/** Whether the Engine's best move would have won material, when the board and its line confirm it. */
function winsMaterial(ask: CoachAsk): boolean {
  const best = ask.candidates[0];
  if (!best || best.uci === ask.move?.uci) return false;
  const o = lineOutcome(turnOf(ask.fen), readLine(ask.fen, best.pv), best.score);
  return !o.mate && o.gain > 0 && worthSaying(o, ask.fen, best.score);
}

/**
 * The Player's Winning Chances before and after the move, scored as the bar on the Player's screen
 * scores those positions and worded by the same formatter, so the Coach quotes the bar. The
 * Board, Engine Games and Lessons show the Engine's best line in the position on the board: the
 * best candidate before the move, the best reply after it. A Review shows its graded moves' scores,
 * which the desktop passes as `positionBefore` and `positionAfter`. Where the screen hides the bar so
 * it doesn't give the answer away (a Lesson, a Puzzle), the brief leaves them out too.
 */
function winningChancesOf(ask: CoachAsk, after: PositionScore | undefined, rating: number): Brief['winningChances'] {
  // The side the bar names: White on the Board (#52), otherwise the Player's, or the side to move.
  const side = ask.chancesSide ?? ask.playerSide ?? turnOf(ask.fen);
  const before = ask.positionBefore ?? bestLineScore(ask.fen, ask.candidates);
  if (!before) return undefined;
  return {
    side,
    before: winningChancesFor(before.score, before.pov, side, { rating }).short,
    ...(after ? { after: winningChancesFor(after.score, after.pov, side, { rating, before: after.before }).short } : {}),
  };
}

/** A side's Move Grade counts in words, every grade named, so a count of 0 says so too. */
function countsText(counts: GradeCounts): string {
  return MOVE_GRADES.map((g) => `${g} ${counts[g] ?? 0}`).join(', ');
}

const stoodText = ({ stood }: GameMoveFact): Pick<BriefGameMove, 'player'> => (stood ? { player: `${stood.before}, then ${stood.after}` } : {});

/** Without it the Coach says that the Player's Mistakes cost them the game. */
const RAN_OUT = 'The Player was winning on the board and lost because their time ran out: no move cost them the game. The app says so right above your text, so don\'t say it again.';

/** The overview's facts about the whole game, for the Player on `playerSide`. */
function gameBrief(game: GameFacts, playerSide: Side): NonNullable<Brief['game']> {
  return {
    opening: clip(game.opening, MAX_LESSON_NAME),
    result: clip(game.result, 8),
    ...(game.ranOutWinning ? { ending: RAN_OUT } : {}),
    ...(game.end ? { playerAtTheEnd: game.end } : {}),
    grades: { player: countsText(game.grades[playerSide]), opponent: countsText(game.grades[otherSide(playerSide)]) },
    moments: game.moments.map((m) => ({
      move: m.label,
      uci: m.uci,
      by: m.side,
      grade: m.grade,
      ...stoodText(m),
      ...(m.better ? { better: m.better.san, betterUci: m.better.uci } : {}),
    })),
    standouts: game.standouts.map((m) => ({ move: m.label, uci: m.uci, by: m.side, grade: m.grade, ...stoodText(m), ...(m.only ? { only: true as const } : {}) })),
  };
}

/** A position's score as the Board's bar shows it: the result once the game is over, otherwise the Engine's best line. */
function bestLineScore(fen: string, lines: readonly Candidate[]): PositionScore | undefined {
  const best = lines[0];
  return finishedScore(fen) ?? (best ? { score: best.score, pov: turnOf(fen) } : undefined);
}

/**
 * Where the brief's threat is played from: the position after the move when there is one, and
 * otherwise `fen` after a pass. The guard checks the threat's move there.
 */
export function threatFen(brief: { fen: string; move?: { uci: string } | undefined }): string | undefined {
  return brief.move ? playUci(brief.fen, brief.move.uci)?.fenAfter : nullMoveFen(brief.fen);
}

/**
 * The opponent's threat as the Engine found it, legal where it would be played. Without a move it
 * is the threat in `fen`. After a move it stays only when the Engine's best reply to the move is
 * still that forcing move, with the Engine's line after it, so the brief states as an Engine fact
 * that the move left the threat on; otherwise the move dealt with it and the Coach isn't told.
 */
function threatOf(ask: CoachAsk): Brief['threat'] {
  if (!ask.threat) return undefined;
  const from = threatFen(ask);
  if (!from) return undefined;
  if (ask.move) {
    const best = ask.replies?.[0];
    const played = best?.uci === ask.threat.uci ? playUci(from, best.uci) : undefined;
    if (!best || !played || !isForcing(played.san)) return undefined;
    return { by: turnOf(from), san: played.san, uci: played.uci, line: linesSan(played.fenAfter, best.pv.slice(1, LINE_PLIES)), ignored: true };
  }
  const played = playUci(from, ask.threat.uci);
  if (!played) return undefined;
  return { by: turnOf(from), san: played.san, uci: played.uci, line: linesSan(played.fenAfter, ask.threat.pv.slice(1, LINE_PLIES)) };
}

/** The Engine's candidates in `fen`, each graded against `best` and with the facts `explain` gives for it. */
export function briefCandidates(
  fen: string,
  candidates: readonly Candidate[],
  max: number,
  explain: (c: Candidate, index: number) => Facts,
  best: Candidate | undefined = candidates[0],
  plies = LINE_PLIES,
): BriefCandidate[] {
  const out: BriefCandidate[] = [];
  for (const [i, c] of candidates.slice(0, max).entries()) {
    const played = playUci(fen, c.uci);
    if (!played || !best) continue;
    const line = linesSan(played.fenAfter, c.pv.slice(1, plies));
    out.push({
      san: played.san,
      uci: played.uci,
      evaluation: formatScore(c.score),
      grade: gradeMove({ best: best.score, played: c.score, isTopMove: c.uci === best.uci, givesMate: outcomeOf(played.fenAfter)?.reason === 'checkmate', queenOrRookEnding: isQueenOrRookEnding(played.fenAfter) }).grade,
      line,
      ...explain(c, i),
    });
  }
  return out;
}

export type Facts = Pick<BriefCandidate, 'does' | 'result'>;

/** What a move's facts leave out of the Engine's line after it. */
export interface Withheld {
  /** Its moves, in a turn that keeps the Lesson's move back. */
  moves?: boolean;
  /** Where a mate ends and what boxes the king in: kept back, the mate can be the Lesson's move. */
  mateDetails?: boolean;
  /**
   * What the line's first move does (a square it goes to, a piece it can take). Kept back, after a
   * reply that move is the Player's next one, which is often the Lesson's.
   */
  nextMove?: boolean;
}

/** What a move's facts are read beside. */
export interface Beside {
  /** The move this one answers. */
  previous?: Previous;
  /** The other move a Review compares it with: a piece both leave to the same taker is not the difference. */
  other?: { uci: string; line: readonly string[] };
  /** The Coach recommends the move, so it hears when the piece can be taken where it lands. */
  recommended?: boolean;
}

/** The facts that say what the line's first move does, rather than what the move itself does. */
const NEXT_MOVE_FACTS: readonly MoveFact['kind'][] = ['stops-guarding', 'leaves', 'lost-block'];

/**
 * The explainability layer's facts for a move from `fen` (see explain.ts): what it does, and, given
 * the Engine's `score` of it for its side, what the forcing moves of the line after it (`line`,
 * starting with the reply) lead to, leaving out what `withheld` says.
 */
export function explained(fen: string, uci: string, line: readonly string[], score?: Score, withheld: Withheld = {}, { previous, other, recommended }: Beside = {}): Facts {
  const out: Facts = {};
  const both = other ? alreadyLeft(moveFacts(fen, other.uci, other.line)) : [];
  const found = moveFacts(fen, uci, line, previous);
  // Who takes back is said with the capture: the same piece on the same square isn't said twice.
  const back = found.some((f) => f.kind === 'takes' && f.trade?.back) && !withheld.nextMove;
  const does = found.filter((f) =>
    !(back && f.kind === 'leaves' && f.moved)
    && (!withheld.nextMove || !NEXT_MOVE_FACTS.includes(f.kind)) && (!withheld.moves || f.kind !== 'lost-block')
    && !alreadyLeft([f]).some((square) => both.includes(square)),
  ).map((f) => (withheld.nextMove && f.kind === 'takes' ? { kind: f.kind, piece: f.piece, ...(f.enPassantTo ? { enPassantTo: f.enPassantTo } : {}) } : f));
  const open = recommended && !does.some((f) => f.kind === 'leaves' && f.moved) && landsOpen(fen, uci);
  if (open) does.push(open);
  // Taking the checker is one capture, even en passant. Say it once, keeping the landing square.
  const takesChecker = does.some((f) => f.kind === 'answers-check' && f.how === 'takes');
  if (does.length) out.does = does.flatMap((f) => {
    if (takesChecker && f.kind === 'answers-check') return [];
    return takesChecker && f.kind === 'takes' ? `answers the check as it ${describeFact(f)}` : describeFact(f);
  }).join('; ');
  else if (!withheld.moves && !withheld.nextMove) {
    const reason = openingControl(fen, uci);
    if (reason) out.does = reason;
  }
  const result = score && lineOutcome(turnOf(fen), readLine(fen, [uci, ...line]), score);
  if (result && worthSaying(result, fen, score)) {
    const said = withheld.mateDetails && result.mate ? { ...result, mate: { by: result.mate.by, in: result.mate.in } } : result;
    out.result = describeOutcome(said, !withheld.moves);
  }
  return out;
}

/** The squares of the pieces a move left to be taken that could be taken before it. */
const alreadyLeft = (facts: readonly MoveFact[]) => facts.flatMap((f) => (f.kind === 'leaves' && f.already ? [f.loose.piece.square] : []));

function linesSan(fen: string, ucis: readonly string[]): string {
  const sans: string[] = [];
  let current = fen;
  for (const uci of ucis) {
    const played = playUci(current, uci);
    if (!played) break;
    sans.push(played.san);
    current = played.fenAfter;
  }
  return sans.join(' ');
}

/** The latest moves, with other people's apart from the Player's own. */
function movesPlayed({ recentMoves, othersMoves = 0, fen }: CoachAsk): Pick<Brief, 'recentMoves' | 'othersMoves'> {
  const own = recentMoves.slice(othersMoves).slice(-RECENT_PLIES);
  const others = recentMoves.slice(0, othersMoves).slice(own.length - RECENT_PLIES);
  return { recentMoves: numbered(own, fen), ...(othersMoves ? { othersMoves: numbered(own.length < RECENT_PLIES ? others : [], fen, own.length) } : {}) };
}

/** The moves with their numbers. `later` is how many were played between them and `fen`. */
function numbered(moves: readonly string[], fen: string, later = 0): string {
  const recent = moves.map((m) => clip(m, 8));
  const fullmove = Number(fen.split(' ')[5] ?? '1');
  const blackToMove = turnOf(fen) === 'black';
  // Number the moves backwards from the current position.
  let ply = (fullmove - 1) * 2 + (blackToMove ? 1 : 0) - later - recent.length;
  const parts: string[] = [];
  for (const san of recent) {
    const moveNo = Math.floor(ply / 2) + 1;
    if (ply % 2 === 0) parts.push(`${moveNo}. ${san}`);
    else parts.push(parts.length === 0 ? `${moveNo}... ${san}` : san);
    ply++;
  }
  return parts.join(' ');
}

function clip(text: string, max: number): string {
  // Never cut a pair of UTF-16 code units in half (an emoji, say): half a pair is not text.
  return text.length <= max ? text : `${text.slice(0, max - 1).replace(/[\uD800-\uDBFF]$/, '')}…`;
}

/**
 * The ways to make a brief smaller, least important first. None of them touches a Lesson's focus: it
 * is what keeps the Coach on the Lesson's point, and the worst case fits with it whole (see the tests).
 */
export const TRIM_STEPS: readonly ((b: Brief) => void)[] = [
  // The facts about the weaker alternatives go first: the best moves, the move and the moves the Player asked about matter most.
  (b) => { b.candidates.slice(2).forEach((c) => { if (!c.asked) delete c.does; }); b.replies?.slice(1).forEach((r) => delete r.does); },
  (b) => { b.candidates.slice(1).forEach((c) => { if (!c.asked) { delete c.does; delete c.result; } }); },
  (b) => { if (b.summary) b.summary = b.summary.split(' | ').at(-1)!; },
  (b) => { if (b.lesson) b.lesson.notes = clip(b.lesson.notes, 300); },
  (b) => { b.candidates.forEach((c) => { if (!c.asked) c.line = c.line.split(' ').slice(0, 2).join(' '); }); },
  (b) => { if (b.threat) b.threat.line = b.threat.line.split(' ').slice(0, 2).join(' '); },
  (b) => { if (b.replies) b.replies = b.replies.slice(0, 2); },
  (b) => {
    b.recentMoves = b.recentMoves.split(' ').slice(-12).join(' ');
    if (b.othersMoves) b.othersMoves = b.othersMoves.split(' ').slice(-12).join(' ');
  },
  (b) => { if (b.board) b.board = b.board.slice(0, 3); },
  (b) => { if (b.question) b.question = clip(b.question, 200); },
  (b) => { delete b.summary; },
  // Last, the facts on the key moves themselves.
  (b) => { b.replies?.forEach((r) => delete r.does); b.candidates.forEach((c) => { delete c.does; delete c.result; }); },
  (b) => { if (b.move) { delete b.move.does; delete b.move.result; } },
];

/** Trims the least important parts until the brief fits. */
function fitToBudget(brief: Brief): Brief {
  for (const step of TRIM_STEPS) {
    if (briefSize(brief) <= BRIEF_BUDGET) break;
    step(brief);
  }
  assertBriefWithinBudget(brief);
  return brief;
}
