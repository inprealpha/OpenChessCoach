// Builds the compact, fresh brief every Coach call starts from.
import { boardFacts } from './players-words.ts';
import type { Candidate } from '../analysis.ts';
import { endingOf, otherSide, outcomeOf, playUci, sansIn, SIDE_NAMES, turnOf, type Side } from '../chess.ts';
import type { Score } from '../engine.ts';
import { formatScore, GRADE_THRESHOLDS, gradeMove, isSoundGrade, negateScore, standing, winningChances, type MoveGrade } from '../grader.ts';
import { namedIn, tells } from '../kept-back.ts';
import type { WinLost } from '../overview.ts';
import { finishedScore, type PositionScore } from '../position-score.ts';
import { saidInPlay, type CoachJob, type PlayerLevel, type PlayerProfile } from '../protocol.ts';
import { isForcing, nullMoveFen } from '../threat.ts';
import { winningChancesFor } from '../winning-chances.ts';
import { describeFacts, describeOutcome, lineOutcome, landsOpen, moveFacts, openingControl, readLine, worthSaying, type MoveFact, type Previous } from './explain.ts';
import type { CoachAsk, FoundFalse, GameFacts, Judged, WeAsked } from './types.ts';
import { WISH_JOBS } from './wishes.ts';

/** Hard ceiling on the serialised brief, in characters. */
export const BRIEF_BUDGET = 3500;
/** More for a question about the Player: at 3500 the mistakes they got over and their best moves were cut off, and the Coach said there were none. */
const PLAYER_BUDGET = 5000;
/** What the Player's games may add to it, for something they typed. Apart, so that a long game never takes the facts about the move away. */
export const GAMES_BUDGET = 3500;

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
  /** The Engine's line after it, in SAN. */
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
  /** What the app asked the Player, and `question` answers, with their answers on other days. */
  weAsked?: WeAsked;
  move?: { san: string; uci: string; grade: MoveGrade; evaluationAfter: string; does?: string; result?: string; draw?: string; standing?: string };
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
   * The opponent's move the Player says they saw coming, played in `fen` after a pass: what it does, and either that it
   * is `harmless`, costing the Player less than an Inaccuracy and no mate, or who stood better `before` it and stands better `after`.
   */
  ifPlayerPassed?: { san: string; line: string; does?: string; result?: string } & ({ harmless: true } | { before: string; after: string });
  /** A Lesson turn's context. */
  /** `last`: the Player has no move to find after this one, in this part. */
  lesson?: { opening: string; notes: string; last?: true };
  /**
   * During a Lesson, on every Coach call: the Lesson, its learning goal and the current part's key
   * idea, so the Coach stays on the Lesson's point. The Lesson's aim, never an Engine fact.
   * A Lesson turn leaves the name out: `lesson.opening` already gives it.
   * `next`, for a Why Question only, is the move the Lesson asks for next: the Coach keeps it back. It may ask
   * the Engine, which would tell it, and it can't keep back what it doesn't know. Not once the Player named it.
   */
  focus?: { lesson?: string; learningGoal: string; keyIdea?: string; next?: string };
  /** What the app has counted in the Player's own games (player-picture.ts), a sentence or two each. */
  player?: string[];
  /** The Player's other games, newest first, with what went wrong in each (lately.ts). */
  lately?: string[];
  /** What the Coach told the Player about their play in earlier conversations, newest first (told.ts). */
  told?: string[];
  /** What the Player says is so about them, in their own words, oldest first. */
  corrections?: string[];
  /** The game the Player asks about, from under its summary, with where their Winning Chances fell. */
  thisGame?: string;
  /** The whole game the move is from. */
  wholeGame?: CoachAsk['wholeGame'];
  /** How the Player asked to be taught, in their own words, oldest first. */
  wishes?: string[];
  /** With wishes: the opening the game came from. */
  opening?: string;
  question?: string;
  /** What the Player has already read about the move, on the screen above the reply, such as at a Review's key moment. */
  shown?: string;
  /**
   * With a question about a move in a Lesson, or a first Why Question: what the board shows, after the move, about the
   * moved piece and the squares the Player's words name (see players-words.ts), so the Coach can say
   * whether they are right.
   */
  board?: string[];
  /** What the Coach wrote about this move a moment ago and mustn't write again: asked afresh, it wrote the same. */
  foundFalse?: FoundFalse[];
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
    /** Mistakes that `moves` doesn't have, though the end of the game counted them. */
    takenBack?: string;
    /** The key moments, the other moves that stood out on both sides and the one that settled the game, in game order. */
    moves: BriefGameMove[];
  };
}

/** A move of the game in a Review overview's brief. */
export interface BriefGameMove {
  /** As a scoresheet writes it: "11. Bxf7+", "24… Nxf2". */
  move: string;
  by: Side;
  grade: MoveGrade;
  /** How the Player stood before and after it: "winning, then level". */
  player?: string;
  /** Graded Best, and every other move the Engine listed would have given up at least a Mistake's worth. */
  only?: true;
  /** From here on one side stood winning to the end, though the number right after it may not say so yet. */
  decided?: true;
}

export function briefSize(brief: Brief): number {
  return JSON.stringify(brief).length;
}

export function budgetOf(brief: Brief): number {
  return brief.job === 'about-player' ? PLAYER_BUDGET : BRIEF_BUDGET;
}

export class BriefTooLargeError extends Error {
  readonly size: number;
  constructor(size: number, budget: number) {
    super(`Coach brief is ${size} characters, over the ${budget}-character budget`);
    this.size = size;
  }
}

/** Throws when a brief is over budget. The backend runs it before every Coach call. */
export function assertBriefWithinBudget(brief: Brief): void {
  const { lately: _lately, told: _told, corrections: _corrections, wholeGame: _game, thisGame: _this, summary, ...rest } = brief;
  const size = briefSize(brief.job === 'about-player' ? rest : { ...rest, summary } as Brief);
  if (size > budgetOf(brief)) throw new BriefTooLargeError(size, budgetOf(brief));
}

export interface BriefInput {
  ask: CoachAsk;
  profile: Pick<PlayerProfile, 'level' | 'rating' | 'lichessRating'>;
  wishes?: readonly string[];
  summary?: string;
}

export function buildBrief({ ask, profile, summary, wishes }: BriefInput): Brief {
  // The move's own candidate line can differ from the line after the move: the move's facts come from the latter.
  const best = ask.candidates[0];
  const line = ask.replies?.[0]?.pv ?? [];
  const plies = saidInPlay(ask.job) ? LIVE_PLIES : LINE_PLIES;
  const candidates = briefCandidates(ask.fen, ask.candidates, MAX_CANDIDATES, (c, i) =>
    c.uci === ask.move?.uci ? {} : explained(ask.fen, c.uci, c.pv.slice(1), c.score,
      i === 0 && ask.move ? { other: { uci: ask.move.uci, line }, recommended: true } : {}),
    best, plies);
  // The moves the Player's question names: marked among the candidates, or added after them,
  // graded against the Engine's best move as the candidates are.
  const asked = ask.asked ?? [];
  for (const c of candidates) if (asked.some((a) => a.uci === c.uci)) c.asked = true;
  const others = asked.filter((a) => !candidates.some((c) => c.uci === a.uci));
  const extra = briefCandidates(ask.fen, others, others.length, (a) => explained(ask.fen, a.uci, a.pv.slice(1), a.score), best);
  candidates.push(...extra.map((c) => ({ ...c, asked: true as const })));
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
          : explained(ask.fen, played.uci, line, ask.move.playedScore,
            best && best.uci !== played.uci ? { other: { uci: best.uci, line: best.pv.slice(1) } } : {})),
      };
      // The replies say what they do; what the line leads to is the move's result.
      if (ask.replies?.length) {
        brief.replies = briefCandidates(played.fenAfter, ask.replies, MAX_REPLIES, (r) =>
          explained(played.fenAfter, r.uci, r.pv.slice(1), undefined, { previous: { fen: ask.fen, uci: played.uci } }),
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
  const feared = fearedOf(ask);
  if (feared) brief.ifPlayerPassed = feared;
  if (ask.lesson) {
    brief.lesson = {
      opening: clip(ask.lesson.opening, MAX_LESSON_NAME),
      notes: clip(ask.lesson.notes, MAX_NOTES),
      ...(ask.toFind ? {} : { last: true as const }),
    };
  }
  const focus = ask.lessonFocus;
  const keyIdea = focus?.keyIdea.trim() ?? '';
  if (focus && (focus.learningGoal.trim() || keyIdea)) {
    const name = clip(focus.lesson.trim(), MAX_LESSON_NAME);
    brief.focus = {
      ...(brief.lesson?.opening === name ? {} : { lesson: name }),
      learningGoal: clip(focus.learningGoal.trim(), MAX_LEARNING_GOAL),
      ...(keyIdea ? { keyIdea: clip(keyIdea, MAX_KEY_IDEA) } : {}),
      ...(nextToFind(ask) ? { next: nextToFind(ask) } : {}),
    };
  }
  if (ask.toFind && ask.job === 'lesson-turn') stopBefore(brief, ask.toFind);
  if (ask.game) brief.game = gameBrief(ask.game);
  if (wishes?.length && (WISH_JOBS.includes(ask.job) || saidInPlay(ask.job))) {
    brief.wishes = [...wishes];
    if (ask.openingName) brief.opening = clip(ask.openingName, MAX_LESSON_NAME);
  }
  if (ask.player?.length) brief.player = [...ask.player];
  if (ask.shown) brief.shown = clip(ask.shown, MAX_NOTES);
  if (ask.weAsked && ask.question?.trim()) brief.weAsked = ask.weAsked;
  if (ask.question?.trim()) brief.question = clip(ask.question.trim(), MAX_QUESTION);
  if (brief.question && ask.move && (ask.job === 'lesson-turn' || ask.job === 'try' || (ask.job === 'why' && !summary?.trim()))) {
    const board = boardFacts(ask.fen, ask.move.uci, brief.question);
    if (board.length) brief.board = board;
  }
  const talk = summary?.trim() ? { summary: clip(summary.trim(), MAX_SUMMARY) } : {};
  // What was counted fills the budget by itself. Without the talk so far, "the second one" was answered about another game.
  if (ask.job === 'about-player') return withGames({ ...fitToBudget(brief), ...talk }, ask);
  return withGames(fitToBudget({ ...brief, ...talk }), ask);
}

/** Adds the Player's games, the oldest left out first when they don't all fit, and what the Coach said about them before, which takes no game's place. */
function withGames(brief: Brief, { lately = [], told = [], corrections = [], wholeGame, thisGame }: CoachAsk): Brief {
  if (thisGame) brief.thisGame = thisGame;
  if (wholeGame) brief.wholeGame = { ...wholeGame, moves: clip(wholeGame.moves, 1500) };
  if (told.length) brief.told = [...told];
  if (corrections.length) brief.corrections = [...corrections];
  if (lately.length) brief.lately = [...lately];
  while (brief.lately && gamesSize(brief) > GAMES_BUDGET) brief.lately.pop();
  return brief;
}

const gamesSize = ({ lately, wholeGame }: Brief): number => JSON.stringify({ lately, wholeGame }).length;

/**
 * The moves (in SAN) that the Coach's words may not give away, for the guard: after a move that fails in a game or a
 * Second chance, the Engine's sound ones. After any move that isn't the Lesson's, the Lesson's own too.
 * Never one the Player played or asked about. Empty for every other job, and in a Review, where the better move is on the screen.
 */
export function keptBack({ job, fen, move, candidates, asked = [], toFind }: CoachAsk): string[] {
  if (!move || !saidInPlay(job) || job === 'review-move' || (isSoundGrade(move.grade) && !toFind)) return [];
  const sound = briefCandidates(fen, candidates, MAX_CANDIDATES, () => ({})).filter((c) => isSoundGrade(c.grade)).map((c) => c.san);
  const named = [move, ...asked].map((m) => m.san);
  return [...new Set([...sound, ...(toFind ? [toFind] : [])])].filter((san) => !named.includes(san));
}

/** The move the Lesson asks for next, while a Why Question's answer mustn't tell it: not once the Player named it. */
export function nextToFind({ job, toFind, question }: CoachAsk): string | undefined {
  return job === 'why' && toFind && !namedIn(sansIn(question ?? '', { pushes: true }).join(' '), [toFind]) ? toFind : undefined;
}

/**
 * Takes the Player's move `next`, the answer to the Lesson's next decision, out of what the Engine gives. What the Lesson's move itself does stays: that is why it is right.
 */
function stopBefore(brief: Brief, next: string): void {
  const to = /[a-h][1-8](?=[^a-h1-8]*$)/.exec(next)?.[0];
  const isNext = (san: string) => tells(san, next);
  const stop = (move: { line?: string; result?: string } | undefined, playersTurn: 0 | 1) => {
    if (!move) return;
    const line = move.line?.split(' ') ?? [];
    const at = line.findIndex((san, i) => i % 2 === playersTurn && isNext(san));
    if (at >= 0) move.line = line.slice(0, at).join(' ');
    // A result's moves are in brackets, and what follows them describes the last one.
    const [moves] = /\(.*\)/.exec(move.result ?? '') ?? [];
    if (moves?.slice(1, -1).split(' ').slice(1).some(isNext)) move.result = move.result?.replace(/ \(.*$/, '');
  };
  // Another move they might have played now can be the very one to find next.
  brief.candidates = brief.candidates.filter((c) => c.asked || c.uci === brief.move?.uci || !isNext(c.san));
  for (const c of brief.candidates) stop(c, 1);
  for (const r of brief.replies ?? []) stop(r, 0);
  // In words a reply says it as plainly: "White's queen on e2 takes back the knight". Without those words the Coach said
  // that Black wins the bishop, and without that reply it called another the best: so it hears of no reply. One that only lost its line stays.
  const saysNext = (r: BriefCandidate) => !!to && (r.uci.slice(2, 4) === to || new RegExp(`\\b${to}\\b`).test(r.does ?? ''));
  if (brief.replies?.some(saysNext)) {
    delete brief.replies;
    for (const c of brief.candidates) if (c.uci === brief.move?.uci) c.line = '';
  }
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

/** Without it the Coach says that the Player's Mistakes cost them a game that no move did, or takes the draw for a fair result. */
const howItEnded = ({ text, byMove }: WinLost): string =>
  `The app says right above your text: "${text}" So don't say it again.${byMove ? '' : ' No move of theirs cost them the win.'}`;

/** The overview's facts about the whole game, for the Player on `playerSide`. */
function gameBrief(game: GameFacts): NonNullable<Brief['game']> {
  return {
    opening: clip(game.opening, MAX_LESSON_NAME),
    result: clip(game.result, 8),
    ...(game.winLost ? { ending: howItEnded(game.winLost) } : game.lostOnTime ? { ending: 'It ended there because the Player’s time ran out. The app says so right above your text.' } : {}),
    ...(game.end ? { playerAtTheEnd: game.end } : {}),
    ...(game.takenBack ? { takenBack: `The game stopped ${game.takenBack} of the Player's mistakes, and they took those moves back. They aren't in "moves".` } : {}),
    moves: game.moves.map(({ label, side, grade, stood, only, decided }) => ({
      move: label, by: side, grade, ...(stood ? { player: `${stood.before}, then ${stood.after}` } : {}), ...(only ? { only } : {}), ...(decided ? { decided } : {}),
    })),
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

function fearedOf({ fen, feared, candidates: [best] }: CoachAsk): Brief['ifPlayerPassed'] {
  const passed = feared && nullMoveFen(fen);
  const played = passed && playUci(passed, feared.uci);
  if (!played || !best) return undefined;
  const cost = winningChances(best.score) - winningChances(negateScore(feared.score));
  // A mate costs little when the Player is lost anyway, but they saw a real danger.
  const mates = (feared.score.mate ?? 0) > 0;
  return {
    san: played.san,
    line: linesSan(played.fenAfter, feared.pv.slice(1, LINE_PLIES)),
    ...explained(passed, feared.uci, feared.pv.slice(1), feared.score),
    ...(cost < GRADE_THRESHOLDS.Inaccuracy && !mates
      ? { harmless: true as const }
      : { before: standingAfter(best.score, turnOf(fen)), after: standingAfter(feared.score, turnOf(passed)) }),
  };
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
      grade: gradeMove({ best: best.score, played: c.score, isTopMove: c.uci === best.uci, givesMate: outcomeOf(played.fenAfter)?.reason === 'checkmate', ending: endingOf(played.fenAfter) }).grade,
      line,
      ...explain(c, i),
    });
  }
  return out;
}

export type Facts = Pick<BriefCandidate, 'does' | 'result'>;

/** What a move's facts are read beside. */
export interface Beside {
  /** The move this one answers. */
  previous?: Previous;
  /** The other move a Review compares it with: a piece both leave to the same taker is not the difference. */
  other?: { uci: string; line: readonly string[] };
  /** The Coach recommends the move, so it hears when the piece can be taken where it lands. */
  recommended?: boolean;
}

/**
 * The explainability layer's facts for a move from `fen` (see explain.ts): what it does, and, given
 * the Engine's `score` of it for its side, what the forcing moves of the line after it (`line`,
 * starting with the reply) lead to.
 */
export function explained(fen: string, uci: string, line: readonly string[], score?: Score, { previous, other, recommended }: Beside = {}): Facts {
  const out: Facts = {};
  const both = other ? alreadyLeft(moveFacts(fen, other.uci, other.line)) : [];
  const found = moveFacts(fen, uci, line, previous);
  // Who takes back is said with the capture: the same piece on the same square isn't said twice.
  const back = found.some((f) => f.kind === 'takes' && f.trade?.back);
  const does = found.filter((f) =>
    !(back && f.kind === 'leaves' && f.moved)
    && !alreadyLeft([f]).some((square) => both.includes(square)),
  );
  const open = recommended && !does.some((f) => f.kind === 'leaves' && f.moved) && landsOpen(fen, uci);
  if (open) does.push(open);
  if (does.length) out.does = describeFacts(does).join('; ');
  else {
    const reason = openingControl(fen, uci);
    if (reason) out.does = reason;
  }
  const result = score && lineOutcome(turnOf(fen), readLine(fen, [uci, ...line]), score);
  if (result && worthSaying(result, fen, score)) {
    out.result = describeOutcome(result);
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

export function clip(text: string, max: number): string {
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
  (b) => { if (b.job !== 'about-player') delete b.player; },
  (b) => { if (b.summary) b.summary = b.summary.split(' | ').at(-1)!; },
  (b) => { if (b.lesson) b.lesson.notes = clip(b.lesson.notes, 300); },
  (b) => { b.candidates.forEach((c) => { if (!c.asked) c.line = c.line.split(' ').slice(0, 2).join(' '); }); },
  (b) => { for (const t of [b.threat, b.ifPlayerPassed]) if (t) t.line = t.line.split(' ').slice(0, 2).join(' '); },
  (b) => { if (b.replies) b.replies = b.replies.slice(0, 2); },
  (b) => {
    b.recentMoves = b.recentMoves.split(' ').slice(-12).join(' ');
    if (b.othersMoves) b.othersMoves = b.othersMoves.split(' ').slice(-12).join(' ');
  },
  (b) => { if (b.board) b.board = b.board.slice(0, 3); },
  (b) => { delete b.summary; },
  // Listed with what matters most first.
  (b) => { while (b.player && briefSize(b) > budgetOf(b)) b.player.pop(); },
  // Last, the facts on the key moves themselves.
  (b) => { b.replies?.forEach((r) => delete r.does); b.candidates.forEach((c) => { delete c.does; delete c.result; }); },
  (b) => { if (b.move) { delete b.move.does; delete b.move.result; } },
  // Never before the rest: the Coach answered half a question and asked for the other half again.
  (b) => { if (b.question) b.question = clip(b.question, 200); },
];

/** Trims the least important parts until the brief fits. */
function fitToBudget(brief: Brief): Brief {
  for (const step of TRIM_STEPS) {
    if (briefSize(brief) <= budgetOf(brief)) break;
    step(brief);
  }
  assertBriefWithinBudget(brief);
  return brief;
}
