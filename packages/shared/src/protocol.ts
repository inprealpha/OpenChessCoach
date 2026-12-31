// The one protocol every client speaks to the backend: typed JSON over a WebSocket.
// A future GNOME client uses exactly these messages.
import type { KnownPlayer, PlayedOpening } from './content/course.ts';
import type { Candidate, GradedMove } from './analysis.ts';
import type { Side } from './chess.ts';
import type { CheckedLine } from './coach/engine-tool.ts';
import type { CoachReply, CoachRequest, ShownBoard } from './coach/types.ts';
import type { Analysis, Score } from './engine.ts';
import type { MoveGrade } from './grader.ts';
import type { KnownMistake } from './chance-answer.ts';
import type { OwnOpening, Somebody } from './own-openings.ts';
import type { LevelRecord } from './player-level.ts';
import type { PlayerPicture } from './player-picture.ts';
import type { RatingStory } from './rating.ts';
import type { Plan } from './plan.ts';
import type { Pupil } from './pupil.ts';
import type { PlayTopic } from './traits.ts';
import type { WorkIn, WorkSoFar } from './work.ts';
import type { Tally, Try } from './second-chance.ts';
import type { GoesAnyway } from './material-down.ts';
import type { LinePoint, MovePoints, SoundPoint } from './second-chance-why.ts';
import type { Screen, UsageSharing } from './usage.ts';

/** Raised whenever a message changes shape, so a client running older code is told to reload. */
export const PROTOCOL_VERSION = 19;

// ---------- Domain types ----------

export const PLAYER_LEVELS = ['beginner', 'casual', 'club'] as const;
export type PlayerLevel = (typeof PLAYER_LEVELS)[number];

export type RatingSite = 'lichess' | 'chesscom';

export interface LessonProgress {
  lessonId: string;
  /** Number of Player decisions completed along the main line. */
  step: number;
  completed: boolean;
  updatedAt: string;
}

export interface PuzzleStats {
  attempted: number;
  solved: number;
}

export interface PlayerProfile {
  /** False until the first-run screen is finished or skipped. */
  onboarded: boolean;
  level: PlayerLevel;
  rating: number | null;
  /** The Player's rating on Lichess's scale, or what their level stands for: whose games Winning Chances describe. */
  lichessRating: number;
  /** `pool`: the site's name for the time control the rating is for, such as "rapid" or "chess_blitz". */
  ratingSource: { site: RatingSite; username: string; pool?: string } | null;
  lessons: LessonProgress[];
  puzzles: PuzzleStats;
}

/** Where a game came from; `sample` is the app's sample game, which never counts in the Player Profile. */
export type GameSource = 'pgn' | 'lichess' | 'chesscom' | 'engine' | 'sample';

export interface GameSummary {
  id: number;
  source: GameSource;
  sourceId: string;
  white: string;
  black: string;
  playerSide: Side;
  opponent: string;
  result: string;
  opening: string;
  /** When the game was played; null when its PGN doesn't say. */
  date: string | null;
  hasReview: boolean;
}

/** Games that arrived from the Player's linked account in the last day and have no Review yet. */
export interface NewGames {
  count: number;
  /** The Player was in a game on Lichess when the desktop last looked. chess.com doesn't say. */
  playing?: boolean;
  /** The site only had an answer from before now, up to half an hour old, and nothing new in it: a game just finished can be missing. */
  late?: true;
  /** The newest few. */
  games: GameSummary[];
  /** The newest of them that the Player lost and hasn't tried again yet, unless `won` is there. No `chance`: the desktop is still looking for their first mistake in it. */
  lost: { id: number; opponent: string; chance: SecondChance | null; resigned?: Resigned } | null;
  /** The newest of them, when the Player won it, with its last position, until its Review is made. */
  won?: Pick<GameSummary, 'id' | 'opponent' | 'playerSide'> & { fen: string };
}

/** A game the Player resigned when they stood no worse, and haven't played on since: that cost more than any move, so it comes before their mistakes in it. */
export interface Resigned extends Pick<GameDetail, 'moves' | 'startFen' | 'playerSide'> {
  stood: 'winning' | 'better' | 'level';
}

/** How many games the game list sends at a time, newest first. */
export const GAMES_PAGE_SIZE = 50;
/** The most games one game list request may ask for, so a refresh of what is shown stays one request. */
export const GAMES_LIST_MAX = 500;
/** The longest PGN pasted at once: about 500 games with their clock times, well within what one message may carry. */
export const MAX_PGNS = 2_000_000;
export const TOO_MANY_PGNS = 'That is too much at once. Paste about 500 games at a time.';

export interface GameDetail extends GameSummary {
  pgn: string;
  /** Moves in UCI from the starting position. */
  moves: string[];
  startFen: string;
  /** How many moves the Player took back when an Engine Game stopped for them, and didn't play again. */
  takenBack?: number;
  /** What to say of a loss on time, for somebody who loses many games that way. */
  onTime?: string;
}

/** A choice made on the current record, checked again by the desktop before changing it. */
export interface GameChange {
  gameId: number;
  expectedSide?: Side;
  dropReview?: boolean;
}

export interface KeyMoment {
  ply: number;
  san: string;
  uci: string;
  grade: MoveGrade;
  fenBefore: string;
  /** The Engine's better options, best first, in SAN. */
  betterOptions: { uci: string; san: string; score: string }[];
  explanation: string;
  arrows: CoachReply['arrows'];
  /** The Review opens here: the mistake that cost most against people. On no moment when the desktop couldn't tell. */
  first?: true;
}

/** A move of the game a Review's overview names, which the screen links to its place in the game. */
export interface OverviewMove {
  ply: number;
  side: Side;
  san: string;
  grade: MoveGrade;
  /** As a scoresheet writes it, the way the overview names it: "11. Bxf7+", "24… Nxf2". */
  label: string;
}

/**
 * The Coach's overview of the whole game, in a Review's game summary: how both sides played and the
 * moves that stood out, built from the Review's own Engine facts.
 */
export interface ReviewOverview {
  text: string;
  /** The game's moves the overview names: key moments and standout moves, in game order. */
  moves: OverviewMove[];
}

export interface Review {
  gameId: number;
  /** Snapshot from the same read as the grades, even when a second device corrected the game. */
  playerSide: Side;
  result: string;
  /** All grades are saved, and the Coach hasn't written about every part yet: it does when the Player opens one. */
  commentaryPending?: boolean;
  /** One of those parts is the overview. */
  overviewPending?: boolean;
  createdAt: string;
  /** Whether this Review's Move Grades counted towards the Player Profile when saved. */
  counted: boolean;
  /** Null until the Coach has written it, and for a Review made before there were overviews or without one. */
  overview: ReviewOverview | null;
  moments: KeyMoment[];
  /** Graded moves for the whole game, so rereading needs no Engine run. */
  moves: GradedMove[];
}

/** What the Coach has written about a Review so far: a moment without its words has an empty explanation. */
export type ReviewWords = Pick<Review, 'overview' | 'moments' | 'commentaryPending' | 'overviewPending'>;

/** A position from the Player's own game where they went wrong. It never says what they played. */
export interface SecondChance {
  /** The position itself: the same one reached in two games is one second chance. */
  position: string;
  gameId: number;
  /** The Player's move in the game, 1-based. */
  ply: number;
  playerSide: Side;
  startFen: string;
  /** The game up to the position, in UCI. */
  moves: string[];
  opponent: string;
  opening: string;
  /** In how many of the Player's games they went wrong in this very position. */
  games: number;
  /** Earlier days on which the Player tried it. */
  tried: number;
  /** After a move that is refuted, the Player plays the opponent's best answer before they read why. */
  asksReply: boolean;
  /** When they played it, for an Engine Game: "Engine (about 1600)" alone was read as somebody else's. */
  playedHere?: string;
  /** From other people's games, for players of about this rating; `gameId` is negative, one for each, and there is no opponent. */
  level?: number;
  /** The id of the Lesson in which the Player missed it; there is no game and no opponent. */
  lesson?: string;
  /** Somebody else's position too, for players of about this `level`, but among the Player's own, in place of one they found twice: that would have come back at `due`. */
  standsFor?: { level: number; due: number };
  /**
   * Below COMPARES_BELOW the question there is which of these three moves are mistakes. The answers
   * come along, so the verdict needs no waiting: a screen says nothing of them before the Player has answered.
   */
  three?: AnsweredMove[];
  /** Those of the three that the Player was wrong about on an earlier day, and how many days ago last. It gives the answer away too. */
  misjudged?: { uci: string; days: number }[];
  /** The best move there, where all three are mistakes: shown once they are judged. */
  works?: AnsweredMove;
}

/** A move with the Engine's line that answers it, in UCI. */
export interface AnsweredMove {
  move: GradedMove;
  replies: string[];
  /** What follows when the first reply takes something and the Player takes back, where `replies` doesn't: their move first. Only one of three moves to judge has it. */
  back?: string[];
}

/** What the Player did in a second chance before they heard the verdict, stored as it happened. */
export interface Look {
  /** What they played as the opponent's best answer, in UCI. */
  reply: string;
  /** How long their move and the opponent's answer took, each from when the board was ready for it, in milliseconds. */
  moveMs: number;
  replyMs: number;
}

export interface SecondChances {
  chance: SecondChance | null;
  /** Positions ready to come back now, and new ones not yet tried. */
  due: number;
  fresh: number;
  /** How many of those are for today; then only `more` offers another. */
  left: number;
  /** New positions tried today. */
  newToday: number;
  /** Today's first tries, and which of them were at positions the Player had tried on an earlier day: those may be remembered. */
  today: Tally & { again: Tally };
  /** In how many days the next one comes back, by the desktop's clock, if any is waiting. */
  backIn: number | null;
  /** The desktop looking through recent games for mistakes, with no Coach call. */
  scan: { done: number; total: number; running: boolean; failed: number };
  /** How many different positions the Player has ever tried: the first few come with how it works. */
  everTried: number;
}

/** An answer of the opponent's that is a Mistake or Blunder, and what beats it. */
export interface FailedAnswer {
  move: GradedMove;
  replies: string[];
  further: LinePoint;
}

export interface SecondChanceAnswer {
  /** The move tried, without the Engine's candidates; null when the Player asked to see the answer. */
  move: GradedMove | null;
  sound: boolean;
  /** The Engine's line after the move tried, in UCI, starting with the reply. */
  replies: string[];
  /** While the Player can still try: how many of `replies` they may see. The next one is a move that works in this position. */
  open?: number;
  /** The Player played the same move again as in the game. */
  repeated: boolean;
  /** The last earlier day on which the Player tried this same move here and it failed: how many days ago, and whether they then found one that works. */
  before?: { days: number; found: boolean };
  /** They work on leaving nothing to be taken, and this try did so again: how many did this week. Said once a day. */
  leftAgain?: number;
  /** What the Player expected the opponent to answer, and what that answer is worth. */
  expected?: { uci: string; san: string; grade: MoveGrade };
  /** What the best move wins, if anything: a try can fail by missing that. Which move it is stays unsaid. */
  chance: 'mate' | 'material' | null;
  /** Where `chance` is null: the best move wins a pawn, or wins one back. */
  pawn?: true;
  /** The piece that goes after the failed try, where the best move doesn't keep it either. */
  goesAnyway?: GoesAnyway;
  /** What the line after the move tried shows beyond its first moves. */
  further: SoundPoint;
  /** Why the move tried works or fails, in the Coach's words, where they are written already. */
  said?: string;
  /** After a sound move and the best reply, players of the Player's rating often go wrong: they are asked for that move too, before they read about the first. */
  andNow?: true;
  /** Only once the position is over: found, or shown. */
  solution: {
    /** The game's own move, with the Engine's line after it, and why it fails, as `said` above. */
    game: { move: GradedMove; replies: string[]; further: LinePoint; said?: string };
    /** The game's move was sound, where players at the Player's rating go wrong this often (0 to 1), and how. */
    held?: { danger: number; trap: { move: GradedMove; replies: string[]; further: LinePoint } };
    /** What the Coach wrote about this move in the game's Review, when there is one. */
    explained?: string;
    /** Why the best move works, as `said`. */
    said?: string;
    /** The Engine's best line, in UCI. */
    best: string[];
    bestScore: Score;
    bestFurther: SoundPoint;
    /** It won't come back (see `schedule`). */
    done: boolean;
    /** The Player tried it on an earlier day: how many days ago last, and whether they found a move that works then. */
    earlier?: { days: number; found: boolean };
  } | null;
}

/**
 * A position a device keeps for when the desktop can't be reached. Unlike `SecondChance` it holds the
 * answer, which only `answerTo` reads (chance-answer.ts): the screen says no more than it does online.
 */
export interface KeptChance {
  chance: SecondChance;
  /** What the Player played here, newest game first, with what the Coach wrote about it in a Review. */
  mistakes: (KnownMistake & { explained?: string })[];
  /** Oldest first. */
  tries: LoggedTry[];
  /** How much the position is worth the Player's time (`worth`). */
  worth: number;
  /** As in `Waiting`. */
  gamesSince: number;
}

export interface LoggedTry extends Try {
  /** Null when the Player asked to see the answer. Of `three` moves, those they said are mistakes. */
  uci: string | null;
}

export interface KeptChances {
  /** The desktop's clock, which every date here is on. */
  now: number;
  /** Every position the Player has started on and that still comes back, and a week of new ones. */
  positions: KeptChance[];
  /** How many of the Player's games there are to learn from. */
  games: number;
  /** How many different positions the Player has ever tried: the first few come with how it works. */
  everTried: number;
  /** Up to when the desktop has every game from the linked account, as its site orders them (ms). A device alone looks for newer ones itself. */
  through?: number;
}

/**
 * The longest Why Question (or typed Lesson answer) the desktop accepts, in characters. It fits the
 * brief whole: the brief keeps up to 400 characters of a question inside its budget.
 */
export const MAX_QUESTION_LENGTH = 300;

/** The Coach jobs a client may ask for. */
export type ClientJob = 'review-moment' | 'why' | 'lesson-turn' | 'live-coaching' | 'try' | 'review-move' | 'about-player';
export const CLIENT_JOBS: readonly ClientJob[] = ['review-moment', 'why', 'lesson-turn', 'live-coaching', 'try', 'review-move', 'about-player'];
/** One sentence about one move, which the Player waits for: from the Engine's lines alone, on Opus only. */
export const saidInPlay = (job: CoachJob): boolean => job === 'live-coaching' || job === 'try' || job === 'review-move';
/**
 * Every Coach job. A Review's overview is the desktop's own: no client asks for it.
 */
export type CoachJob = ClientJob | 'review-overview';

/** One choice that sets the Claude model of every Coach job, and whether the Coach may ask the Engine. */
export type CoachQuality = 'thrifty' | 'balanced' | 'best';
export const COACH_QUALITIES: readonly CoachQuality[] = ['thrifty', 'balanced', 'best'];

/** The same choice for Codex, Pi and OpenCode, or `own`: the model the owner set there. */
export type OtherQuality = CoachQuality | 'own';
/** The model that answers for each quality. */
export type CoachModels = Record<CoachQuality, string>;

/** Supported Coach backends that can run on the desktop. */
export const COACH_PROVIDERS = ['claude', 'codex', 'pi', 'opencode'] as const;
export type CoachProvider = (typeof COACH_PROVIDERS)[number];
/** Local chess features need no provider. "off" never denotes a callable Coach. */
export type CoachSelection = CoachProvider | 'off';

/** Availability of one Coach backend on this desktop. */
export interface CoachProviderInfo {
  provider: CoachProvider;
  label: string;
  available: boolean;
  /** Plain-language reason when this backend is not ready. */
  reason?: string;
}

export interface Settings {
  /** Which Coach backend is active on this desktop. */
  coachProvider: CoachSelection;
  /** Which Claude models the Coach runs on. */
  quality: CoachQuality;
  /** Which models it runs on with Codex, Pi or OpenCode. */
  otherQuality: OtherQuality;
  liveCoachingDefault: boolean;
  tunnelEnabled: boolean;
  /** How the Player asked the Coach to teach them, in their own words, oldest first. */
  wishes: string[];
  /** What the Player says is so about them, in their own words, oldest first: what the Coach should know, or had wrong. It goes before what the Coach said earlier. */
  corrections: string[];
}

/** Something the Player said to the Coach about their own play. */
export interface Talk {
  id: number;
  at: string;
  said: string;
  /** The Coach's answer, where that is what it is reminded of. */
  answer?: string;
  /** The move they answered a question of the app's about: "14. fxe6". */
  about?: string;
}

/** A change to the settings: only the fields named are changed. */
export type SettingsPatch = Partial<Settings>;

export type CoachState = 'ready' | 'unavailable' | 'limit-reached';

export interface CoachStatus {
  state: CoachState;
  /** Which Coach backend produced this status, when known. */
  provider?: CoachSelection;
  /** A local status check can allow a new request. It never replays the last question. */
  retryable?: boolean;
  /** Plain-language reason when the Coach can't be used. */
  reason?: string;
  /** When a limit ends, as an ISO date. The device says it, in its own time. */
  until?: string;
  /** Below a Lesson's note this Coach says something false too often, so it speaks there only when asked. */
  quiet?: boolean;
  /** It says why a move fails without being asked. Another model's sentence is no better than the app's own. */
  inPlay?: boolean;
  /** It can pass on to the pupil what the Player teaches it. */
  pupil?: boolean;
}

/**
 * Optional move predictions come from Maia-3 on the desktop, or a fixed fake in verify mode.
 */
export interface TemptingMovesStatus {
  source: 'maia' | 'off' | 'fake';
  model: 'off' | 'missing' | 'downloading' | 'ready' | 'failed';
  /** Plain-language detail, such as how far a download has got or why it failed. */
  detail: string;
}

export interface TunnelState {
  enabled: boolean;
  status: 'off' | 'starting' | 'running' | 'error';
  url: string | null;
  error?: string;
}

/** The desktop's system: Windows and macOS ask about Node.js when the app starts, so the app warns about it. */
export type DesktopSystem = 'windows' | 'macos' | 'linux' | 'other';

export interface PairingInfo {
  /** Address of this install on the local network. */
  lanUrl: string;
  /** URL that pairs a device when opened, also shown as a QR code. */
  pairUrl: string;
  /** The same URL as an SVG QR code. */
  qrSvg: string;
  tunnel: TunnelState;
  tunnelPairUrl: string | null;
  tunnelQrSvg: string | null;
  phone: PhoneStatus;
  /** What to do when the desktop's system asks about Node.js (Windows, macOS), shown beside the QR code; null elsewhere. */
  systemPrompt: string | null;
  /** Whether the desktop starts the app when its owner logs in; missing where it can't, as when it runs from source. */
  atLogin?: boolean;
}

/** Whether the Player has a phone or tablet paired. */
export interface PhoneStatus {
  /** A phone or tablet is paired and not revoked. */
  paired: boolean;
}

/** The Engine's named strengths in an Engine Game, by `EngineGameRecord.strength`; the others are ratings (opponent.ts). Only Strong is still offered. */
export const ENGINE_LEVEL_NAMES: Record<number, string> = { 1: 'Beginner', 2: 'Casual', 3: 'Club', 4: 'Strong' };

/** An Engine Game as the client records it. */
export interface EngineGameRecord {
  /** Client-generated id, so a game synced twice is saved once. */
  clientId: string;
  playerSide: Side;
  /** The opponent's rating, or a key of `ENGINE_LEVEL_NAMES`. */
  strength: number;
  /** The position it was played from, when not the usual start: playing on from the Player's own game. */
  startFen?: string;
  moves: string[];
  result: '1-0' | '0-1' | '1/2-1/2';
  /** How it ended: checkmate, resignation, draw agreed, stalemate, ... */
  termination: string;
  startedAt: string;
  finishedAt: string;
  /** The Player's clock, in seconds. It stood still while the game was stopped at a mistake. */
  clock?: { base: number; increment: number };
  /** The Blunders after which the Player was asked for the opponent's best answer, and every move taken back. */
  looks?: BlunderLook[];
}

/** One Blunder in an Engine Game, and what the Player played as the best answer to it before the app said why it fails; or a Mistake they took back or whose better move they were told. */
export interface BlunderLook {
  /** The position the Blunder was played in; it isn't in the game's moves once it was taken back. */
  position: string;
  uci: string;
  at: string;
  /** Missing when they asked to be shown, took the move back or carried on without one. */
  reply?: string;
  replyMs?: number;
  takenBack?: true;
  /** The app named the better move, as Show me and Carry on do. */
  told?: true;
}

/** A game of the Player's that was as good as won and wasn't, up to their last move with a piece more and the win in hand. */
export interface LetGo {
  gameId: number;
  opponent: string;
  /** When it was played. */
  at: string;
  side: Side;
  /** That move, which `moves` stops before, and its number and name. */
  ply: number;
  move: string;
  startFen: string;
  moves: string[];
}

export interface LetGoGames {
  /** Those not won since: first those not tried yet, the newest first. */
  games: LetGo[];
  /** How many there are, in how many games looked through, and how many of them the Player has won since. */
  all: number;
  of: number;
  won: number;
}

// ---------- Requests ----------

/** What importing a PGN with several games did. */
export interface PgnsImported {
  ask?: undefined;
  imported: number;
  duplicates: number;
  /** Games in which nobody is named as the Player. */
  notYours: number;
  /** Games not imported that the Player can fix or decide on: `index` counts from 0 in the PGN. */
  left: { index: number; white: string; black: string; reason: string }[];
}

/** A version newer than the desktop's own is out. */
export interface NewerVersion {
  version: string;
  /** Updates the app when pasted in `where` on the desktop. */
  line: string;
  where: 'Terminal' | 'PowerShell';
}

export interface RequestMap {
  /** `deviceName`, from the web app, renames this device: the name it paired under may predate today's naming. */
  hello: {
    req: { client: string; deviceName?: string };
    res: {
      protocol: number;
      version: string;
      verify: boolean;
      deviceId: string;
      /** Who plays: a device that has connected once knows it, even if it loses the desktop right after. */
      profile: PlayerProfile;
      coach: CoachStatus;
      coachProviders?: CoachProviderInfo[];
      temptingMoves: TemptingMovesStatus;
      /** The app runs without a terminal, so the Player can stop it here. */
      canStop?: boolean;
      /** The app's version and the desktop's system, for a Player who reports a problem. */
      about: string;
      newer?: NewerVersion;
    };
  };
  'app.stop': { req: Record<string, never>; res: { stopping: true } };
  /** Has the desktop start the app when its owner logs in, or no longer. */
  'app.atLogin': { req: { on: boolean }; res: { on: boolean } };
  'pairing.info': { req: Record<string, never>; res: PairingInfo };
  /** Revokes every device token and the pairing code. The caller gets a fresh token so it stays paired. */
  'pairing.reset': { req: Record<string, never>; res: { token: string } };

  'profile.get': { req: Record<string, never>; res: PlayerProfile };
  'profile.update': {
    req: { level?: PlayerLevel; onboarded?: boolean; rating?: { site: RatingSite; username: string; /** Link it also when the site can't be asked now. */ later?: boolean } | null };
    res: PlayerProfile;
  };

  /** The openings the Player gets most with each colour, most played first, and what their opponents answer in them. */
  'play.openings': { req: Record<string, never>; res: { openings: OwnOpening[] } };
  /** The Player's won games that got away, to win them after all; or only this one. */
  'play.letGo': { req: { gameId?: number }; res: LetGoGames };
  /** How somebody the Player names opens, from their public games there (sending progress as games arrive). The games aren't saved. */
  'play.somebody': { req: { site: RatingSite; username: string }; res: Somebody };
  /** Who the Player is, counted from the games they have now. */
  'play.picture': { req: Record<string, never>; res: PlayerPicture };


  /**
   * Has the desktop go through the Player's games. How far it is stands in How you play alone: on the menu, 12 of 12 readers
   * took "2 of 300 looked through" for homework they were behind on, or asked what it was for.
   */
  'play.looking': { req: Record<string, never>; res: null };

  /** What the Player said they would work on, with what the games since show; null where there is nothing. */
  'play.work': { req: Record<string, never>; res: WorkSoFar | null };
  /** The piece of work to offer after this second chance: what the app would have them work on, where this mistake is of that kind. */
  'play.workAt': { req: { position: string }; res: { topic: PlayTopic | null } };
  /** What the Review of a game says of it: that this wasn't the only one, or how it went with what they agreed to. */
  'play.workIn': { req: { gameId: number }; res: WorkIn | null };
  /** They say yes to a piece of work, in place of the one before it, or drop it with null. */
  'play.keepWork': { req: { topic: PlayTopic | null }; res: WorkSoFar | null };

  /** The plan of the Coach's that they keep. */
  'play.plan': { req: Record<string, never>; res: Plan | null };
  /** They keep a plan, by the names of its steps, or drop it with null. */
  'play.keepPlan': { req: { names: string[] | null }; res: Plan | null };
  /** They don't want the step that comes after `past` others. */
  'play.skipStep': { req: { past: number }; res: Plan | null };

  /** The pupil the Player teaches, as they left it. */
  'pupil.now': { req: Record<string, never>; res: Pupil | null };
  /** They tell it something: what to do about where it just went wrong, after what it was told already (`said`), or with nothing before it something new. */
  'pupil.tell': { req: { text: string; said: string[] }; res: Pupil };

  /** Whether the Player is getting better, by their own ratings, the one to show first first. `fetching`: their games of the past year are on their way. */
  'play.rating': { req: Record<string, never>; res: { stories: RatingStory[]; fetching: boolean } };

  'games.importPgn': {
    req: { pgn: string; playerSide?: Side };
    res: { game: GameSummary; duplicate: boolean };
  };
  /**
   * Imports every finished game of a PGN that holds several. The Player's side comes from the names
   * in each game. When some games name nobody the app knows as the Player, nothing is imported and
   * `ask` lists their names; asked again with the Player's own `names`, it imports what it can.
   */
  'games.importPgns': {
    req: { pgn: string; names?: string[] };
    res: { ask: { names: string[]; known: number } } | PgnsImported;
  };
  /** Imports the sample game, for a Player with no games yet to try a Review on; once only. */
  'games.importSample': { req: Record<string, never>; res: { game: GameSummary; duplicate: boolean } };
  /**
   * Imports a username's finished games: the whole history the first time, then only newer games
   * (sending progress as games arrive, with total 0 as the count isn't known up front).
   */
  'games.importUser': {
    req: { site: RatingSite; username: string };
    /** Counts: a whole history can be tens of thousands of games, and the list is reread anyway. */
    res: { imported: number; duplicates: number; skippedUnfinished: number; unreadable: number };
  };
  /**
   * The games that arrived by themselves from the Player's linked account. With `look`, the desktop
   * first asks the site for games finished since it last did, unless it asked a moment ago or the
   * site has been failing. That is never an error: without an answer there is just nothing new.
   */
  'games.new': { req: { look?: boolean }; res: NewGames & { arrived: number } };
  /**
   * A page of the game list, newest first: `limit` games (GAMES_PAGE_SIZE unless asked, at most
   * GAMES_LIST_MAX) after skipping `offset`, with the total number of games.
   */
  'games.list': { req: { offset?: number; limit?: number }; res: { games: GameSummary[]; total: number; revision: number } };
  'games.get': { req: { gameId: number }; res: GameDetail };
  /**
   * Sets which side the Player had in an Imported Game. A Review of the other side's moves no
   * longer applies, so it is dropped.
   * A game with a Review is refused with `needs-confirm` unless `dropReview` says the Player
   * agreed that it goes: a list loaded before another device made the Review doesn't know.
   */
  'games.setSide': { req: GameChange & { playerSide: Side }; res: GameSummary };
  /** Deletes a game with its Review; gives the games left. */
  'games.delete': { req: GameChange; res: { total: number } };
  /** `now` is the device's own time as it sends the game: its clock can be wrong, but not about how long ago the game ended. */
  'games.saveEngineGame': { req: { game: EngineGameRecord; now?: number }; res: { game: GameSummary; duplicate: boolean } };

  /**
   * Grades every move on the desktop's Engine (sending progress), picks the key moments and saves the
   * Review. It asks the Coach nothing.
   */
  'review.start': { req: { gameId: number }; res: Review };
  /**
   * The Coach's words on the key moment at `ply`, or its overview of the whole game without one.
   * Words already saved come back with no Coach call.
   */
  'review.explain': { req: { gameId: number; ply?: number }; res: ReviewWords };
  /** The saved Review, if any; `beingMade` when the desktop is making it right now, for whichever request asked. */
  'review.get': { req: { gameId: number }; res: { review: Review | null; beingMade: boolean } };
  /** Why a move of a saved Review fails and why the best move works, as far as the desktop's Engine can show it with no Coach. */
  'review.points': { req: { gameId: number; ply: number }; res: MovePoints & { common?: number; free?: FailedAnswer } };

  /**
   * The next second chance: one that has come back, else a new one within the day's share (or any,
   * with `more`). With `gameId`, the next one in that game the Player has neither tried nor read the
   * answer to, the costliest first: everything counted is then about that game alone, and
   * `scan.total` is 0 for a game that isn't theirs to learn from. With `position`, that one first
   * while it is still to be tried: what the menu showed is what opens, whatever was found since.
   * With `others`, the next of other people's positions, the Safe moves, and none of the Player's own.
   */
  'chances.next': { req: { more?: boolean; gameId?: number; position?: string; others?: boolean }; res: SecondChances };
  /** This second chance is on the board. The desktop only counts it, once a day. */
  'chances.opened': { req: { position: string }; res: Record<string, never> };
  /** The Player read, in a game's Review, what they should have played at `ply`. `at` as in `chances.answer`. */
  'chances.seen': { req: { gameId: number; ply: number; at?: number }; res: Record<string, never> };
  /** The Player may soon ask for this answer: the desktop searches for it now, and says and records nothing. */
  'chances.ahead': { req: { position: string; uci: string | null }; res: Record<string, never> };
  /**
   * Grades a move in a second chance and records the try; a null move shows the answer. `at` is for a
   * try made while the desktop was away, in milliseconds on the desktop's clock: it takes its place
   * among the others, and sending it again changes nothing. `look` is what came before the verdict.
   */
  'chances.answer': { req: { position: string; uci: string | null; at?: number; look?: Look }; res: SecondChanceAnswer };
  /** Which of a second chance's `three` the Player said are mistakes, in UCI. `at` as in `chances.answer`. */
  'chances.judged': { req: { position: string; losing: string[]; at?: number }; res: Record<string, never> };
  /** What this device keeps of the Player's second chances for when the desktop can't be reached. */
  'chances.keep': { req: Record<string, never>; res: KeptChances };

  'lessons.progress': { req: Record<string, never>; res: { lessons: LessonProgress[]; /** Missing while they have too few games to tell. */ openings?: readonly PlayedOpening[]; mates: NonNullable<KnownPlayer['mates']> } };
  'lessons.update': { req: { lessonId: string; step: number; completed: boolean }; res: LessonProgress };
  /** The Player's first move at a question of a Lesson, after `moves` from `startFen`. One that goes wrong comes back in Second chances. */
  'lessons.played': { req: { lessonId: string; startFen: string; moves: string[]; uci: string }; res: Record<string, never> };

  /** `at` and `now`, on the device's own clock, are when the Puzzle was finished and when this is sent: the first attempt made counts, whichever arrives first. `solved` means alone: no wrong move, no Hint, not shown. */
  'puzzles.record': { req: { puzzleId: string; opening: string; solved: boolean; mistakes: number; at?: number; now?: number }; res: PuzzleStats };
  /** The Puzzles finished on any device, and those of them that took a wrong move, a Hint or the solution the last time. */
  'puzzles.progress': { req: Record<string, never>; res: { done: string[]; missed: string[] } };

  /** The desktop Engine's facts for the request, then coach.delta messages, then the guarded reply. */
  'coach.ask': { req: CoachRequest; res: CoachReply };
  /** A Why Question about this is being typed: the desktop's Engine looks already, and the Coach isn't asked. */
  'coach.prepare': { req: CoachRequest; res: Record<string, never> };
  'coach.cancel': { req: { requestId: string }; res: { cancelled: boolean } };
  /** Looks again for the Coaches installed and signed in on the desktop. */
  'coach.find': { req: Record<string, never>; res: CoachProviderInfo[] };
  /** The models of the chosen Coach that are similar to Claude's three, or none when it isn't known to have them. */
  'coach.models': { req: Record<string, never>; res: { models?: CoachModels } };
  /** Everything the Player and the Coach talked about that the Coach may be reminded of, newest first. */
  'coach.remembered': { req: Record<string, never>; res: { talks: Talk[] } };
  /** Takes one of them, or all, out of the log and out of the conversations still going on. Gives what is left. */
  'coach.forget': { req: { talk: number | 'all' }; res: { talks: Talk[] } };
  'coach.retry': { req: { provider: CoachSelection }; res: CoachStatus };

  /** The desktop Engine's top lines in a position, for clients without their own Engine. */
  'engine.analyse': { req: { fen: string }; res: Analysis };
  /**
   * The desktop Engine's Move Grade for one move, with its candidates and the replies to it. `ahead`
   * when nobody waits for it yet: a move of a game whose Review may be asked for later.
   */
  'engine.grade': { req: { fen: string; uci: string; ply?: number; ahead?: boolean; game?: { startFen: string; moves: string[] } }; res: { move: GradedMove; replies: Candidate[] } };

  /**
   * Whether rated opponents play like people on this desktop, the Player's rating on their scale
   * (Lichess blitz), when known, whether they are asked for the opponent's best answer after a
   * Blunder, and the opponent their finished Engine Games lead to, if any.
   */
  'opponent.info': { req: Record<string, never>; res: { human: boolean; rating: number | null; asksReply: boolean; level: LevelRecord } };
  /** A rated opponent's move after these moves (UCI, from the usual start unless told otherwise), or null when the desktop can't give one yet. */
  'opponent.move': { req: { startFen?: string; moves: string[]; rating: number }; res: { move: string | null } };
  /** The Player's move in an Engine Game, last of the game's moves so far. The desktop reads it for their level, so the next opponent is known when the game ends. */
  'opponent.heard': { req: { moves: string[] }; res: Record<string, never> };

  'settings.get': { req: Record<string, never>; res: Settings };
  'tempting.retry': { req: Record<string, never>; res: TemptingMovesStatus };
  'tempting.status': { req: Record<string, never>; res: TemptingMovesStatus };
  'settings.update': { req: SettingsPatch; res: Settings };
  /** Sharing how much the app is used: the Player's answer, and what a day of it says. */
  'usage.get': { req: Record<string, never>; res: UsageSharing };
  'usage.share': { req: { share: boolean }; res: UsageSharing };
  'usage.opened': { req: { screen: Screen }; res: Record<string, never> };
}

export type RequestType = keyof RequestMap;
/** The body goes in one object with `v`, `id` and `type`: a field of such a name would take the place of the message's own, and no answer would ever arrive. */
export type RequestBody<K extends RequestType> = RequestMap[K]['req'] & { v?: never; id?: never; type?: never };
export type ResponseBody<K extends RequestType> = RequestMap[K]['res'];

// ---------- Server messages ----------

export type ErrorCode =
  | 'bad-request'
  | 'game-conflict'
  | 'unknown-type'
  | 'version-mismatch'
  | 'not-found'
  | 'invalid-pgn'
  | 'needs-side'
  /** A change that would drop something the Player hasn't agreed to lose, such as a game's Review. */
  | 'needs-confirm'
  | 'unknown-user'
  | 'rate-limited'
  | 'site-unreachable'
  | 'coach-unavailable'
  | 'coach-limit'
  | 'coach-error'
  | 'brief-too-large'
  | 'engine-unavailable'
  /** The request was stopped before it finished, for example a Review whose connection closed. */
  | 'cancelled'
  | 'internal';

export type ServerMessage =
  | { v: number; id: string; type: 'result'; ok: true; data: unknown }
  | { v: number; id: string; type: 'error'; ok: false; code: ErrorCode; message: string; until?: string }
  /**
   * A chunk of Coach text for request `id`. `status`: what the Coach is doing while no text streams, such as asking the Engine.
   * `checked`: the lines the Engine has looked at, to read while the Coach is still thinking.
   * `board`: the position the Coach has just put beside its answer. The answer comes with the same one, and with what to step through.
   */
  | { v: number; id: string; type: 'coach.delta'; text: string; status?: string; checked?: CheckedLine[]; board?: ShownBoard }
  /**
   * How far the desktop has got with request `id`, for example grading a game for a Review or
   * fetching games by username. A total of 0 means the total isn't known yet.
   */
  | { v: number; id: string; type: 'progress'; done: number; total: number }
  | { v: number; type: 'event'; event: ServerEvent };

export type ServerEvent =
  | { kind: 'coach-status'; status: CoachStatus }
  | { kind: 'tunnel'; tunnel: TunnelState }
  | { kind: 'pairing-reset' }
  | { kind: 'newer-version'; newer: NewerVersion }
  /** The Player's second chances changed: a try, an answer read in a Review, or games looked through. */
  | { kind: 'chances' }
  /** The Engine looked through more games, or games of the past year came in, so answers about the Player's own play may have changed. */
  | { kind: 'player-picture' }
  /** The Player did or changed something, on this device or another, so what a screen shows may be out of date. */
  | { kind: 'changed' }
  /** A device paired: whether a phone is now paired, so a screen showing the QR code says so without fetching it again. */
  | { kind: 'device-paired'; phone: PhoneStatus };

export function isClientMessage(value: unknown): value is { v: number; id: string; type: string } {
  if (typeof value !== 'object' || value === null) return false;
  const v = value as Record<string, unknown>;
  return typeof v.v === 'number' && typeof v.id === 'string' && typeof v.type === 'string';
}

/** WebSocket close code sent when a token is refused after the upgrade. */
export const CLOSE_UNAUTHORISED = 4401;
