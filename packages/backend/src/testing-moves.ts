// The one question a Review asks about a choice the Player got right (ADR 0026): of these equally
// sound moves, which is hardest to answer? Maia-3 on this desktop and the Engine's quick look find it
// after the Review has opened, one short search at a time, so whatever the Player asks for comes first.
// No Coach call.
import type { GradedMove } from '@chess-coach/shared/analysis';
import { playUci } from '@chess-coach/shared/chess';
import type { Analysis } from '@chess-coach/shared/engine';
import { isBadGrade } from '@chess-coach/shared/grader';
import type { GameDetail, Review } from '@chess-coach/shared/protocol';
import { movePoints } from '@chess-coach/shared/second-chance-why';
import { answersOf, hardest, MIN_WRONG, RARE, soundMoves, type Answers, type SoundMove, type TestedMove, type TestingMove } from '@chess-coach/shared/testing-move';
import { one, type Db } from './db.ts';
import { AppError } from './errors.ts';
import { gamePitch, gameRatings } from './game-pitch.ts';
import { getGame } from './games.ts';
import type { AppContext } from './handlers/index.ts';
import { getReview } from './reviews.ts';
import { DEFAULT_RATING } from './tempting-moves/port.ts';

/** How many of the opponent's likeliest answers the Player's own next move is looked at after. */
const NEXT = 2;

/** One search per game, whoever asks: two devices, or one that comes back. */
const running = new WeakMap<AppContext, Map<string, Promise<TestingMove | null>>>();

/** The game's testing move, or null when it has none, or none can be found without Maia-3 on this desktop. */
export async function testingMoveOf(app: AppContext, gameId: number): Promise<TestingMove | null> {
  const review = getReview(app.db, gameId);
  if (!review) throw new AppError('not-found', 'That game has no saved Review.');
  const saved = savedFor(app.db, gameId);
  if (saved !== undefined) return saved;
  const mine = running.get(app) ?? new Map<string, Promise<TestingMove | null>>();
  running.set(app, mine);
  const key = `${gameId} ${review.createdAt}`;
  let making = mine.get(key);
  if (!making) mine.set(key, (making = findAndSave(app, getGame(app.db, gameId), review).finally(() => mine.delete(key))));
  return making;
}

function savedFor(db: Db, gameId: number): TestingMove | null | undefined {
  const row = one<{ data: string | null }>(db, 'SELECT data FROM testing_moves WHERE game_id = ?', gameId);
  return row && (row.data === null ? null : JSON.parse(row.data) as TestingMove);
}

async function findAndSave(app: AppContext, game: GameDetail, review: Review): Promise<TestingMove | null> {
  const testing = await findTestingMove(app, game, review.moves);
  // Nothing is saved without Maia-3, so the question can still come once it is here.
  if (testing === undefined) return null;
  // Deleted, reviewed again or turned round while the Engine worked: this answer is about another Review.
  if (getReview(app.db, game.id)?.createdAt === review.createdAt && getGame(app.db, game.id).playerSide === game.playerSide) {
    app.db.prepare('INSERT OR REPLACE INTO testing_moves (game_id, data) VALUES (?, ?)').run(game.id, testing && JSON.stringify(testing));
  }
  return testing;
}

type Desktop = Pick<AppContext, 'db' | 'desktopEngine' | 'temptingMoves' | 'stopping'>;

/** Looks through a graded game for its best example; undefined without Maia-3 on this desktop. */
export async function findTestingMove(app: Desktop, game: GameDetail, moves: readonly GradedMove[]): Promise<TestingMove | null | undefined> {
  const people = new People(app, game);
  const found: { move: GradedMove; tested: TestedMove[]; hardest: TestedMove; by: number }[] = [];
  for (const move of moves) {
    const sound = soundMoves(move, game.playerSide);
    if (!sound) continue;
    // Most positions stop here: none of the sound moves is hard to answer.
    let any = false;
    for (const m of sound) {
      const hard = await people.manyGoWrong(move, m.uci);
      if (hard === undefined) return undefined;
      any ||= hard;
    }
    if (!any) continue;
    const asked: (SoundMove & Answers)[] = [];
    for (const m of sound) asked.push({ ...m, ...await people.answers(move, [m.uci]) });
    if (!hardest(asked)) continue;
    const tested: TestedMove[] = [];
    for (const m of asked) tested.push({ ...m, ownDanger: await people.ownDanger(move, m.uci) });
    const top = hardest(tested);
    if (top) found.push({ move, tested, hardest: top.move, by: top.by });
  }
  for (const { move, tested, hardest: top } of found.sort((a, b) => b.by - a.by)) {
    const fen = playUci(move.fenBefore, top.uci)!.fenAfter;
    // The quick look says where to look. What the Player is told gets the search a Review gives a move.
    const trap = await app.desktopEngine.grade(fen, top.trap!.uci, move.ply + 1, app.stopping, 'nobody');
    if (!isBadGrade(trap.move.grade)) continue;
    const replies = trap.replies[0]?.pv ?? [];
    const { game: point } = await movePoints((at, lines) => app.desktopEngine.analyse(at, lines, app.stopping, 'nobody'), trap.move, replies);
    return {
      ply: move.ply,
      moves: tested.map(({ uci, san, wrong }) => ({ uci, san, wrong })).sort((a, b) => (a.san < b.san ? -1 : 1)),
      uci: top.uci,
      trap: { move: { ...trap.move, candidates: [] }, replies },
      point,
    };
  }
  return null;
}

/** What players of both sides' levels do in the positions of one game. */
class People {
  private readonly rating: number;
  private readonly opponent: number;
  private readonly guesses = new Map<string, { uci: string; share: number }[]>();
  private readonly seen = new Map<string, Analysis>();
  private readonly app: Desktop;
  private readonly game: GameDetail;

  constructor(app: Desktop, game: GameDetail) {
    this.app = app;
    this.game = game;
    const { maia } = gamePitch(app.db, game);
    this.rating = maia.rating ?? gameRatings(game)[game.playerSide] ?? DEFAULT_RATING;
    this.opponent = maia.opponentRating ?? this.rating;
  }

  /** Whether enough players go wrong after `uci` for it to be a testing move; undefined without Maia-3. */
  async manyGoWrong(move: GradedMove, uci: string): Promise<boolean | undefined> {
    const usual = await this.usual(move, [uci]);
    if (!usual) return undefined;
    const all = usual.reduce((sum, r) => sum + r.share, 0);
    // The likeliest answers first: it is mostly settled after a few.
    let open = all;
    let bad = 0;
    for (const r of usual) {
      if ((bad + open) / all < MIN_WRONG) return false;
      if (bad / all >= MIN_WRONG) return true;
      open -= r.share;
      if (isBadGrade((await this.graded(move, [uci], r.uci)).grade)) bad += r.share;
    }
    return bad / all >= MIN_WRONG;
  }

  /** How the side to move answers `line`, played in place of the game's move. */
  async answers(move: GradedMove, line: readonly string[]): Promise<Answers> {
    const replies = [];
    for (const r of await this.usual(move, line) ?? []) {
      const { winLoss, grade } = await this.graded(move, line, r.uci);
      replies.push({ ...r, winLoss, bad: isBadGrade(grade) });
    }
    return answersOf(replies);
  }

  /** What the Player's own next move costs on average, after the likeliest answers to `uci`. */
  async ownDanger(move: GradedMove, uci: string): Promise<number> {
    const likely = (await this.usual(move, [uci]) ?? []).slice(0, NEXT);
    const all = likely.reduce((sum, r) => sum + r.share, 0);
    let danger = 0;
    for (const r of likely) danger += (r.share / all) * (await this.answers(move, [uci, r.uci])).danger;
    return danger;
  }

  /** The moves players of the level often make after `line`, likeliest first. */
  private async usual(move: GradedMove, line: readonly string[]): Promise<{ uci: string; share: number }[] | undefined> {
    const moves = [...this.game.moves.slice(0, move.ply - 1), ...line];
    const key = moves.join(' ');
    const known = this.guesses.get(key);
    if (known) return known;
    const [rating, opponentRating] = line.length % 2 ? [this.opponent, this.rating] : [this.rating, this.opponent];
    const guess = await this.app.temptingMoves.suggestMaia({ startFen: this.game.startFen, moves, rating, opponentRating, signal: this.app.stopping });
    if (!guess?.probabilities) return undefined;
    const usual = [...guess.probabilities].map(([uci, share]) => ({ uci, share })).filter((r) => r.share >= RARE).sort((a, b) => b.share - a.share);
    this.guesses.set(key, usual);
    return usual;
  }

  private async graded(move: GradedMove, line: readonly string[], uci: string): Promise<GradedMove> {
    const fen = line.reduce((at, u) => playUci(at, u)!.fenAfter, move.fenBefore);
    return (await this.app.desktopEngine.sweep([uci], fen, this.app.stopping, this.seen))[0]!;
  }
}
