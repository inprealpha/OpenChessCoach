// What an answer about the Player's own chess can start with one press. The desktop makes the list, the Coach picks a
// name from it or nothing, and where the name leads is found here: the Coach never writes a link or a position.
import { INITIAL_FEN, outcomeOfLine, playLine, positionKey, SIDE_NAMES, type Side } from '@chess-coach/shared/chess';
import { FROM_HERE, THIS_AGAIN, withMove, type CoachReply, type NamedGame, type ShownBoard, type Start } from '@chess-coach/shared/coach/types';
import { HABITS, type CatalogueItem } from '@chess-coach/shared/content/course';
import type { PlanStep } from '@chess-coach/shared/plan';
import type { PlayTopic } from '@chess-coach/shared/traits';
import { WORK } from '@chess-coach/shared/work';
import { ALONE } from '@chess-coach/shared/content/idea-puzzles';
import lessons from '../../../data/lessons/index.json' with { type: 'json' };
import openingPuzzles from '../../../data/puzzles.json' with { type: 'json' };
import themePuzzles from '../../../data/theme-puzzles.json' with { type: 'json' };
import { all } from './db.ts';
import type { AppContext } from './handlers/index.ts';
import { letGo } from './let-go.ts';
import { ownOpenings } from './own-openings.ts';
import { ownRows, pictureOf, scoreOf } from './player-picture.ts';
import { toTry } from './second-chances.ts';
import { workBehind } from './work.ts';

const catalogue = lessons as CatalogueItem[];
const habits = catalogue.filter((l) => HABITS.has(l.id));
const lessonName = ({ name, eco, side }: CatalogueItem): string => `Lesson: ${name}${eco ? `, for ${SIDE_NAMES[side]}` : ''}`;
const withPuzzles = new Set([...openingPuzzles.puzzles, ...themePuzzles.puzzles].map((p) => p.lessonId));
/** The same in every list: a set of Puzzles for each Lesson that has some, and those for one idea alone. */
const PUZZLES: [string, Start][] = [...catalogue.filter((l) => withPuzzles.has(l.id)), ...Object.values(ALONE)]
  .map(({ id, name }) => [`Puzzles: ${name}`, { kind: 'puzzles', id, name }]);

/** What to work on that nothing in the app practises: it can only be kept in mind. */
const IN_MIND = new Map((['time', 'won-games', 'opening-moves', 'resigning'] satisfies PlayTopic[]).map((topic): [string, PlayTopic] => [`Keep in mind: ${WORK[topic]}`, topic]));

/** The move they ask about, by `side`. `takenBack`: whoever plays on with that side chooses again, and the other side answers it. */
export interface AskedMove { uci: string; san: string; side: Side; takenBack: boolean }

/** What the answer is about, once it is written. */
export interface Answered {
  /** The position on the board beside it, before the move it is about. */
  board: ShownBoard | undefined;
  /** The moves of the Player's games that it names. */
  games: readonly NamedGame[];
}

const positionOf = ({ startFen, moves }: ShownBoard): string => positionKey(playLine(startFen, moves).at(-1)?.fenAfter ?? startFen);

const PLAY = 'Game: somebody of your level';
const GOT_AWAY = 'Game: win one that got away';

export class Starts {
  private readonly app: AppContext;
  /** What the names begin with, and those there are now. Each is looked up only when a name needs it: with all of them, a kept plan made the menu wait four times as long. */
  private readonly lists: readonly (readonly [begins: string, () => ReadonlyMap<string, Start>])[];
  private readonly move: AskedMove | undefined;
  private readonly game: number | undefined;

  /**
   * `open`: the game whose Review they are reading. `elsewhere`: they ask beside a board that isn't about their games.
   * What they repeat stays out of that list: finding it sets the Engine to work, just when the answer needs it.
   */
  constructor(app: AppContext, { open, elsewhere = false, move }: { open?: number | undefined; elsewhere?: boolean; move?: AskedMove | undefined } = {}) {
    this.app = app;
    this.move = move;
    this.game = open;
    const { db } = app;
    const list = (begins: string, find: () => [string, Start][]) => {
      let found: ReadonlyMap<string, Start> | undefined;
      return [begins, () => (found ??= new Map(find()))] as const;
    };
    const one = (name: string, start: Start) => list(name, () => [[name, start]]);
    this.lists = [
      list('Again: ', () => (elsewhere ? [] : pictureOf(app).repeats).flatMap((r) => (r.tryIt && r.state === 'again' ? [[`Again: ${r.opening}, ${r.moves[0]!.move}`, { kind: 'again', position: r.tryIt }]] : []))),
      one('Second chances', { kind: 'chances' }),
      one('Safe moves', { kind: 'safe-moves' }),
      one(PLAY, { kind: 'game' }),
      one('Game: like somebody they know', { kind: 'somebody' }),
      list(GOT_AWAY, () => (letGo(db).games.length ? [[GOT_AWAY, { kind: 'got-away' }]] : [])),
      list('Game: ', () => ownOpenings(db).map(({ name, side }) => [`Game: ${name} as ${SIDE_NAMES[side]}`, { kind: 'opening', name, side }])),
      list('Review: ', () => {
        const games = ownRows(db);
        const [last, lost] = [games[0], games.find((g) => scoreOf(g) === 0)].map((g) => (g?.id === open ? undefined : g));
        return [
          ...(last ? [['Review: your last game', { kind: 'review', gameId: last.id }] as [string, Start]] : []),
          ...(lost ? [['Review: your last loss', { kind: 'review', gameId: lost.id }] as [string, Start]] : []),
        ];
      }),
      list('Lesson: ', () => {
        const finished = new Set(all<{ id: string }>(db, 'SELECT lesson_id AS id FROM lesson_progress WHERE completed = 1').map(({ id }) => id));
        return catalogue.filter((l) => !finished.has(l.id)).map((l) => [lessonName(l), { kind: 'lesson', id: l.id, name: l.name }]);
      }),
      list('Puzzles: ', () => PUZZLES),
    ];
  }

  private find(name: string): Start | undefined {
    for (const [begins, list] of this.lists) {
      const start = name.startsWith(begins) ? list().get(name) : undefined;
      if (start) return start;
    }
    return undefined;
  }

  /** The name for playing on with a move that is otherwise taken back. */
  private get keeping(): string | undefined {
    return this.move?.takenBack ? withMove(this.move.san, this.move.side) : undefined;
  }

  /** What the Coach may pick. */
  get names(): string[] {
    return [THIS_AGAIN, ...Object.values(FROM_HERE), ...(this.keeping ? [this.keeping] : []), ...this.lists.flatMap(([, list]) => [...list().keys()]), ...IN_MIND.keys()];
  }

  /** A plan's step with what it opens. It needs a name of its own in the list, whatever the answer is about, so that it still opens days later. */
  step(name: string): PlanStep | undefined {
    const start = this.find(name);
    return start && { name, start };
  }

  /**
   * A plan's steps as the Coach named them, but its Lessons on a habit are the next ones in course order: each builds on the one before.
   * Only the habits: they are for everybody. What else a Lesson builds on may be far below somebody who never took one.
   */
  plan(names: readonly string[]): PlanStep[] {
    const next = habits.map(lessonName).filter((l) => this.find(l));
    const all = new Set(next);
    return names.flatMap((name) => this.step(all.has(name) ? next.shift() ?? name : name) ?? []);
  }

  /** What stands under the answer: what starts it, and the piece of work the Player can say yes to. */
  under(name: string, answered: Answered): Pick<CoachReply, 'start' | 'work'> {
    const start = this.open(name, answered);
    const work = start ? workBehind(start) : IN_MIND.get(name);
    // Under an answer about one game, that game: another isn't what the button seemed to promise.
    const about = new Set(this.game === undefined ? answered.games.map((g) => g.gameId) : [this.game]);
    const those = about.size !== 1 ? [] : start?.kind === 'chances' ? toTry(this.app) : start?.kind === 'got-away' ? letGo(this.app.db).games : [];
    const its = those.find((t) => about.has(t.gameId!));
    const ofGame = its ? { gameId: its.gameId! } : {};
    return { ...(start ? { start: { ...start, ...ofGame } } : {}), ...(work ? { work } : {}) };
  }

  /** What the button opens; nothing where it can't be done, as with a position that Second chances wouldn't ask now. */
  private open(name: string, { board, games }: Answered): Start | undefined {
    const { move } = this;
    const playOn = (side: Side, back = !!move?.takenBack && move.side === side): Start | undefined => {
      if (!board) return undefined;
      const { startFen } = board;
      const moves = [...board.moves, ...(move && !back ? [move.uci] : [])];
      // At the very beginning it is any game.
      if (!moves.length && startFen === INITIAL_FEN) return this.find(PLAY);
      return !outcomeOfLine(startFen, playLine(startFen, moves)) ? { kind: 'from-here', startFen, moves, side } : undefined;
    };
    for (const side of ['white', 'black'] as const) if (name === FROM_HERE[side]) return playOn(side);
    if (move && name === this.keeping) return playOn(move.side, false);
    if (name !== THIS_AGAIN) return this.find(name);
    const { db } = this.app;
    const positions = board ? [positionOf(board)] : games.flatMap(({ gameId, ply }) => all<{ position: string }>(db, 'SELECT position FROM second_chances WHERE game_id = ? AND ply = ?', gameId, ply).map((r) => r.position));
    const due = new Set(toTry(this.app, new Set(positions)).map((t) => t.position));
    const position = positions.find((p) => due.has(p));
    if (position !== undefined) return { kind: 'again', position };
    // They have just read the answer, so it isn't asked for today. The position can still be played.
    return board?.gameId === undefined ? undefined : playOn(board.side);
  }
}
