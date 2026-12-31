// What a pupil can choose from: every legal move of a thousand positions from real games, as rows that a rule in somebody's
// own words can be written about (coach/prompts.ts), and what the pupil plays once it keeps such rules.
// How the positions were picked and what a rule comes to: docs/research/your-pupil.md.
import { DatabaseSync } from 'node:sqlite';
import { setImmediate } from 'node:timers/promises';
import { attacks, parseSquare, type Role } from 'chessops';
import { INITIAL_FEN, legalMoves, otherSide, playLine, playUci, positionFromFen, type Side } from '@chess-coach/shared/chess';
import { loosePieces, priceOf, VALUE, type LoosePiece } from '@chess-coach/shared/coach/explain';
import { nullMoveFen } from '@chess-coach/shared/threat';
import { ABOUT_A_MOVE, aboutMove, aboutTurn, strangerIn } from './find-moves.ts';

/** As data/pupil.json keeps it. */
export interface PupilPosition {
  /** The game up to the position, in UCI. */
  game: string;
  /** Every legal move, those that people rated 1000 play most first (Maia-3), each with what it gives up of the winning chances, in hundredths. */
  moves: string;
  /** What the pupil plays there untaught: drawn from those moves as often as people play them, mistakes included. */
  plays: string;
}

/** One entry of what the pupil was taught, in the order that matters. */
export interface PupilRule {
  way: 'never' | 'always';
  move: string;
}

const NEW_COLUMNS = {
  move: 'number of the move in the game', in_check: '1 if they are in check', queens: '1 while both queens are on the board',
  pieces: 'knights, bishops, rooks and queens on the board, both sides: 14 at the start', ahead: 'their material less the opponent’s, in pawns, before the move',
  castled: "'short', 'long' or null: whether they have castled already", can_castle: '1 if they may still castle, now or later',
  undeveloped: 'how many of their knights and bishops are still on their first squares', king_in_centre: '1 if their king stands on the d or e file before the move',
  they_moved: 'the opponent’s last piece', they_took: 'what it took, or null',
  mate_threat: '1 if the opponent would give mate if it were their turn before this move',
  left_before: 'value in pawns (knight 3, bishop 3, rook 5, queen 9) of the most the opponent could win by a capture if it were their turn before this move, 0 if nothing',
  leaves: 'value in pawns of the most the opponent can win by a capture right after this move, 0 if nothing: 3 and more means a piece is left hanging',
  takes_value: 'the value of what it takes, in pawns, 0 if nothing', best_take: '1 if it is a capture and no other capture takes something bigger',
  wins: 'what the capture wins in pawns after a taking back on that square: 0 for an even trade, below 0 if it loses, null if no capture',
  gives_mate: '1 or 0', promotes: '1 or 0',
  attacks_pawn: '1 if it attacks an enemy pawn from its new square', attacks_count: 'how many enemy pieces (not pawns, not the king) it attacks from there',
  forks: '1 if from there it attacks two or more of these at once, and cannot be won there itself: the king, a piece worth more than itself, an unguarded piece',
  attacks_bigger: '1 if from there it attacks an enemy piece worth more than itself, or an unguarded piece (not a pawn)',
  was_in_danger: '1 if the piece could have been won where it stood',
  support: 'how many of their own guard the square it goes to', pawn_support: 'how many of their own pawns do',
  stands_unguarded: 'how many of their knights, bishops, rooks and queens have no guard after the move',
  offers_queen_trade: '1 if it takes the queen with the queen, or puts the queen where the enemy queen can take it and be taken back',
  passed: '1 if it moves a passed pawn', file: "the file it goes to, after the move: 'open' (no pawns), 'half' (none of their own) or 'closed'",
  king_room: '1 if a pawn move gives their castled king a square to escape to',
} as const;
const COLUMNS = { ...NEW_COLUMNS, ...ABOUT_A_MOVE };
type Column = keyof typeof COLUMNS;
export const PUPIL_COLUMNS = Object.entries(COLUMNS).map(([name, says]) => `${name}: ${says}`).join('\n');
const NAMES = Object.keys(COLUMNS) as Column[];

/** A legal move of one position. `loss` in hundredths of the winning chances. */
export interface PupilMove { uci: string; loss: number; row: Record<Column, string | number | null> }
export interface PupilTurn { fen: string; moves: PupilMove[]; plays: PupilMove }

/** The most `side` could lose to a capture, in pawns. */
const most = (loose: readonly LoosePiece[], side: Side) => Math.max(0, ...loose.filter((l) => l.piece.side === side).map(priceOf));
const yes = (b: boolean) => (b ? 1 : 0);
const fileOf = (square: number) => square & 7;
const rankFrom = (side: Side, square: number) => (side === 'white' ? square >> 3 : 7 - (square >> 3));
/** The first squares of a side's knights and bishops, by file. */
const FIRST: readonly (readonly [number, Role])[] = [[1, 'knight'], [2, 'bishop'], [5, 'bishop'], [6, 'knight']];

function turnFrom({ game, moves, plays }: PupilPosition): PupilTurn {
  const line = playLine(INITIAL_FEN, game.split(' '));
  const last = line.at(-1)!;
  const fen = last.fenAfter;
  const pos = positionFromFen(fen);
  const { board, turn: side } = pos;
  const them = otherSide(side);
  const moved = new Map<string, number>(); // how often the piece now on a square has moved
  for (const { uci } of line) {
    const [from, to] = [uci.slice(0, 2), uci.slice(2, 4)];
    moved.set(to, (moved.get(from) ?? 0) + 1);
    moved.delete(from);
  }
  // In check there is no position in which the opponent moves instead.
  const passedOver = nullMoveFen(fen);
  const loose = passedOver ? loosePieces(fen) : [];
  const inDanger = new Set(loose.map((l) => l.piece.square));
  const king = board.kingOf(side)!;
  const { opponent_castled: _, ...known } = aboutTurn(fen, line);
  const turn = {
    ...known, in_check: yes(pos.isCheck()), can_castle: yes(pos.castles.castlingRights.intersect(board[side]).nonEmpty()),
    undeveloped: FIRST.filter(([file, role]) => { const p = board.get(side === 'white' ? file : 56 + file); return p?.role === role && p.color === side; }).length,
    king_in_centre: yes([3, 4].includes(fileOf(king))), left_before: most(loose, side),
    mate_threat: yes(!!passedOver && legalMoves(passedOver).some((uci) => playUci(passedOver, uci)!.san.endsWith('#'))),
  };
  const all = moves.split(' ').map((m) => {
    const [uci, loss] = m.split(':') as [string, string];
    const move = playUci(fen, uci)!;
    return { uci, loss: Number(loss), move, own: aboutMove(move, last, moved.get(uci.slice(0, 2)) ?? 0) };
  });
  const valueOf = (role: unknown) => (role ? VALUE[role as Role] : 0);
  const biggest = Math.max(...all.map(({ own }) => valueOf(own.takes)));
  const isPassed = (square: number) => ![...board.pawn.intersect(board[them])].some((q) => Math.abs(fileOf(q) - fileOf(square)) <= 1 && rankFrom(side, q) > rankFrom(side, square));

  const rowed = all.map(({ uci, loss, move, own }): PupilMove => {
    const after = positionFromFen(move.fenAfter);
    const [from, to] = [parseSquare(uci.slice(0, 2))!, parseSquare(uci.slice(2, 4))!];
    const { role } = after.board.get(to) ?? { role: 'king' as const }; // castling is written as the king taking its rook
    const guards = (square: number, of: Side) => [...after.kingAttackers(square, of, after.board.occupied)].map((s) => after.board.get(s)!.role);
    const [ours, theirs] = [guards(to, side), guards(to, them)];
    const looseAfter = after.isEnd() ? [] : loosePieces(move.fenAfter);
    const seen = own.castles ? [] : [...attacks({ role, color: side }, to, after.board.occupied).intersect(after.board[them])].map((s) => ({ role: after.board.get(s)!.role, guarded: guards(s, them).length > 0 }));
    const targets = seen.filter((t) => t.role !== 'king');
    const pieces = targets.filter((t) => t.role !== 'pawn');
    const worthIt = pieces.filter((t) => !t.guarded || (role !== 'king' && VALUE[t.role] > VALUE[role])).length;
    const pawnOn = (whose: Side) => [...after.board.pawn.intersect(after.board[whose])].some((s) => fileOf(s) === fileOf(to));
    const takenBack = !!own.takes && [...after.kingAttackers(to, them, after.board.occupied)].some((s) => after.dests(s).has(to));
    return { uci, loss, row: {
      ...turn, ...own,
      leaves: most(looseAfter, side),
      takes_value: valueOf(own.takes), best_take: yes(!!own.takes && valueOf(own.takes) === biggest),
      wins: own.takes ? valueOf(own.takes) + (uci[4] ? VALUE[role] - 1 : 0) - (takenBack ? VALUE[role] : 0) : null,
      gives_mate: yes(after.isCheckmate()), promotes: yes(!!uci[4]),
      attacks_pawn: yes(pieces.length < targets.length), attacks_count: pieces.length,
      attacks_bigger: yes(worthIt > 0),
      forks: yes(worthIt + (seen.length - targets.length) >= 2 && !looseAfter.some((l) => l.piece.side === side && parseSquare(l.piece.square) === to)),
      was_in_danger: yes(inDanger.has(uci.slice(0, 2))), support: ours.length, pawn_support: ours.filter((r) => r === 'pawn').length,
      stands_unguarded: [...after.board[side].diff(after.board.pawn).diff(after.board.king)].filter((s) => !guards(s, side).length).length,
      offers_queen_trade: yes(role === 'queen' && (own.takes === 'queen' || (ours.length > 0 && theirs.includes('queen')))),
      passed: yes(own.piece === 'pawn' && isPassed(from)), file: pawnOn(side) ? 'closed' : pawnOn(them) ? 'half' : 'open',
      king_room: yes(own.piece === 'pawn' && !!turn.castled && rankFrom(side, from) === 1 && Math.abs(fileOf(from) - fileOf(king)) <= 1),
    } };
  });
  return { fen, moves: rowed, plays: rowed.find((m) => m.uci === plays)! };
}

/** All of the pupil's turns, and what it plays in them by what it was taught. */
export class PupilTurns {
  private readonly table = new DatabaseSync(':memory:');
  readonly turns: readonly PupilTurn[];

  private constructor(turns: readonly PupilTurn[]) {
    this.turns = turns;
    this.table.exec(`CREATE TABLE moves (turn, uci, ${NAMES.join(', ')}); BEGIN`);
    const insert = this.table.prepare(`INSERT INTO moves VALUES (?, ?, ${NAMES.map(() => '?').join(', ')})`);
    turns.forEach((t, i) => t.moves.forEach((m) => insert.run(i, m.uci, ...NAMES.map((c) => m.row[c]))));
    this.table.exec('COMMIT; CREATE INDEX by_turn ON moves (turn)');
  }

  /** Takes a few seconds, in which the app answers others too. */
  static async read(positions: readonly PupilPosition[]): Promise<PupilTurns> {
    const turns: PupilTurn[] = [];
    for (const p of positions) {
      turns.push(turnFrom(p));
      await setImmediate();
    }
    return new PupilTurns(turns);
  }

  /** What is wrong with the rules, for who wrote them, or undefined. */
  faultIn(rules: readonly PupilRule[]): string | undefined {
    for (const { move } of rules) {
      const stranger = strangerIn(move, NAMES);
      if (stranger) return `"${stranger}" is no column. Write only a condition on the columns.`;
      try {
        this.table.prepare(`SELECT 1 FROM moves WHERE (${move})`);
      } catch (err) {
        return err instanceof Error ? err.message : String(err);
      }
    }
    return undefined;
  }

  /** The pupil's move in each turn. Where its own move will still do, it plays that, and otherwise the likeliest that does. */
  playedBy(rules: readonly PupilRule[]): PupilMove[] {
    return this.toldBy(rules).map((told, i) => (told.includes(this.turns[i]!.plays) ? this.turns[i]!.plays : told[0]!));
  }

  /** The moves that the rules leave it. What any "never" fits is left out, unless nothing remains. Then the first "always" that a move fits decides. */
  toldBy(rules: readonly PupilRule[]): PupilMove[][] {
    const fits = rules.map(({ way, move }) => {
      const at = new Map<number, Set<string>>();
      for (const { turn, uci } of this.table.prepare(`SELECT turn, uci FROM moves WHERE (${move})`).all() as { turn: number; uci: string }[]) at.set(turn, (at.get(turn) ?? new Set()).add(uci));
      return { way, at };
    });
    return this.turns.map(({ moves }, i) => {
      const allowed = moves.filter((m) => !fits.some(({ way, at }) => way === 'never' && at.get(i)?.has(m.uci)));
      const left = allowed.length ? allowed : moves;
      return fits.flatMap(({ way, at }) => {
        const those = way === 'always' ? left.filter((m) => at.get(i)?.has(m.uci)) : [];
        return those.length ? [those] : [];
      })[0] ?? left;
    });
  }
}
