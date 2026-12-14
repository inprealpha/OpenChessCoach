import { expect, it } from 'vitest';
import { INITIAL_FEN, moveNumberOf, playLine, turnOf, type PlayedMove, type Side } from '@chess-coach/shared/chess';
import type { GameDetail, OpeningGame } from '@chess-coach/shared/protocol';
import { decisions, source, type Direction } from '../src/switch/cards.ts';
import deck from '../src/switch/deck.json' with { type: 'json' };
import { selectedGame, suggestions } from '../src/switch/history.ts';

function replay(fen: string, moves: PlayedMove[], expected: string[]) {
  expect(moves.map((m) => m.uci)).toEqual(expected);
  expect(moves).toEqual(playLine(fen, expected));
}

it('replays every sourced pair from one position and each alternative from the right board', () => {
  expect(source).toMatch(/Lichess.*CC0/);
  expect(new Set(decisions.map((d) => d.id)).size).toBe(decisions.length);
  expect(decisions).toHaveLength(deck.cards.reduce((n, c) => n + c.directions.length, 0));
  for (const card of deck.cards) for (const direction of card.directions) {
    const raw: Direction = direction;
    const d = decisions.find((item) => item.key === card.key && item.usual.habit.uci === raw.habit)!;
    expect(raw.counts.usualMove).toBeGreaterThan(0);
    expect(raw.counts.changedMove).toBeGreaterThan(0);
    expect(raw.usualReply).not.toBe(raw.changedReply);
    expect(d.side).toBe(card.side);
    replay(INITIAL_FEN, d.prefix, card.prefix);
    const parent = d.prefix.at(-1)!.fenAfter;
    for (const board of [d.usual, d.changed]) {
      expect(turnOf(board.reply.fenAfter)).toBe(d.side);
      expect(moveNumberOf(board.reply.fenAfter)).toBe(card.turn);
      expect(board.shared?.uci).toBe(card.sharedAlternative);
      if (board.shared) replay(board.reply.fenAfter, [board.shared], [board.shared.uci]);
    }
    replay(parent, [d.usual.reply, d.usual.habit, ...d.afterUsual], [raw.usualReply, raw.habit, ...raw.example?.afterUsual ?? []]);
    replay(parent, [d.changed.reply, d.changed.habit, ...d.afterHabit], [raw.changedReply, raw.habit, ...raw.example?.afterHabit ?? [raw.counter]]);
    expect(d.afterHabit[0]).toEqual(d.counter);
    expect(d.counter.uci).toBe(raw.counter);
    const fen = d.changed.reply.fenAfter;
    replay(fen, [d.adjustment, ...d.afterAdjustment], [raw.adjustment, ...raw.example?.afterAdjustment ?? []]);
    expect(d.otherSound.map((m) => m.uci)).toEqual(raw.otherSound);
    expect(d.otherCounters.map((m) => m.uci)).toEqual(raw.otherCounters ?? []);
    for (const move of d.otherSound) replay(fen, [move], [move.uci]);
    for (const move of d.otherCounters) replay(d.changed.habit.fenAfter, [move], [move.uci]);
  }
});

function game(id: number, line: string, playerSide: Side = 'white'): OpeningGame {
  return { id, playerSide, date: `2026-01-${String(id).padStart(2, '0')}`, moves: line.split(' ') };
}

it('chooses the direction actually played, including as Black, and keeps a later adjustment in view', () => {
  for (const d of decisions) {
    const record = (id: number, ...moves: PlayedMove[]) => game(id, [...d.prefix, ...moves].map((m) => m.uci).join(' '), d.side);
    const usual = record(1, d.usual.reply, d.usual.habit);
    const changed = record(2, d.changed.reply, d.changed.habit);
    const adjusted = record(3, d.changed.reply, d.adjustment);
    const single = suggestions([changed])[0]!;
    expect(single).toMatchObject({ decision: { id: d.id }, reason: 'played', uses: 0, repeats: 1 });
    expect(single.changed[0]!.next).toBeUndefined();
    expect(suggestions([usual, changed])[0]).toMatchObject({ decision: { id: d.id }, reason: 'repeat', uses: 1, repeats: 1 });
    const samePair = suggestions([changed, adjusted, usual]).filter((s) => s.decision.key === d.key);
    expect(samePair).toHaveLength(1);
    expect(samePair[0]).toMatchObject({ decision: { id: d.id }, reason: 'answered', latest: { move: d.adjustment } });
    for (const alternative of d.otherSound) {
      const reply = record(3, d.changed.reply, alternative);
      expect(suggestions([usual, changed, reply]).find((s) => s.decision.id === d.id)?.reason).toBe('answered');
    }
  }
});

it('keeps the game’s actual route through a transposition and the reply actually played', () => {
  const usual = game(1, 'd2d4 d7d5 e2e4 e7e6 e4e5');
  const changed = game(2, 'e2e4 e7e6 d2d4 d7d6 e4e5 d6e5');
  const first = suggestions([usual, changed])[0]!;
  expect(first).toMatchObject({ reason: 'repeat', decision: { key: 'french-pawn-step' } });
  expect(first.usual[0]!.path.map((m) => m.san)).toEqual(['d4', 'd5', 'e4', 'e6']);
  expect(first.latest?.next?.san).toBe('dxe5');
});

const normal = game(1, 'e2e4 e7e5 g1f3');
const change = game(2, 'e2e4 d7d5 g1f3 d5d4');
const adjustment = game(3, 'e2e4 d7d5 e4d5');
const knight = (...games: OpeningGame[]) => suggestions(games).find((s) => s.decision.key === 'scandinavian-knight');

it('requires the right side, legal decisions and exact board, including castling rights', () => {
  expect(knight({ ...change, playerSide: 'black' })).toBeUndefined();
  expect(knight(game(1, 'e2e4 e7e5 g1f3 e5e3'))).toBeUndefined();
  expect(knight(game(1, 'e2e4 c7c5 g1f3'))).toBeUndefined();
  expect(knight(game(1, 'e2e4 e7e5 e1e2 g8f6 e2e1 f6g8 g1f3'))).toBeUndefined();
  expect(knight(game(1, 'e2e4 e7e5'))).toBeUndefined();
});

it('counts one choice per game and board, even if the game or the position repeats', () => {
  const twice = game(1, 'e2e4 e7e5 g1f3 b8c6 f3g1 c6b8 g1f3');
  const pick = knight(twice, twice)!;
  expect(pick).toMatchObject({ reason: 'played', uses: 1 });
  expect(pick.usual[0]!.path).toHaveLength(6);
  const both = game(2, 'e2e4 e7e5 g1f3 b8c6 f1c4 c6b8 c4f1 g8f6 f1c4');
  expect(suggestions([both])[0]).toMatchObject({ reason: 'played', uses: 1, repeats: 1 });
});

it('recomputes exact counts without dismissed games and never substitutes an example counter', () => {
  const usual = [normal, game(4, 'e2e4 e7e5 g1f3'), game(5, 'e2e4 e7e5 f1c4')];
  const pick = knight(...usual, change)!;
  expect(pick).toMatchObject({ reason: 'repeat', uses: 2, repeats: 1 });
  expect(pick.usual).toHaveLength(3);
  expect(pick.latest?.next?.san).toBe('d4');
  expect(pick.decision.counter.san).toBe('dxe4');
  expect(knight(...usual)?.reason).toBe('test');
  expect(knight(normal)?.reason).toBe('played');
  expect(suggestions([])).toEqual([]);
});

it('credits checked answers, leaves unlisted moves open and never orders conflicting moves by import id', () => {
  expect(knight(normal, change, adjustment)?.reason).toBe('answered');
  expect(knight(normal, change, game(4, 'e2e4 d7d5 h2h4'))?.reason).toBe('other');
  for (const date of [null, change.date]) {
    const pick = knight(normal, change, { ...adjustment, date })!;
    expect(pick.reason).toBe('other');
    expect(pick.latest).toBeUndefined();
    expect(pick.changed).toHaveLength(2);
  }
});

it('uses the first 15 per colour for support while retaining older contrary evidence', () => {
  const later = Array.from({ length: 15 }, (_, i) => game(i + 4, 'b2b3 a7a6 c1b2 b7b6'));
  expect(knight(normal, change, ...later)?.reason).toBe('other');
  expect(knight(...later.map((g) => ({ ...g, playerSide: 'black' as const })), normal, change)?.reason).toBe('repeat');
  expect(knight(adjustment, ...later, game(19, 'e2e4 e7e5 g1f3'), game(20, 'e2e4 e7e5 g1f3'))?.reason).toBe('answered');
  const tied = [normal, change, ...later].map((g) => ({ ...g, date: normal.date }));
  expect(knight(...tied)?.reason).toBe('repeat');
  expect(knight(...tied.map((g) => ({ ...g, date: null })))?.reason).toBe('other');
});

it('breaks ties with public reply frequency but gives an actual repeat priority', () => {
  const games = [game(1, 'e2e4 e7e5 f1c4'), game(2, 'e2e4 e7e5 f1c4')];
  expect(suggestions(games).map((s) => s.decision.key)).toEqual(['bishop-against-e6', 'bishop-against-c6']);
  expect(suggestions([...games, game(3, 'e2e4 c7c6 f1c4')])[0]?.decision.key).toBe('bishop-against-c6');
});

it('limits an explicitly chosen game to a finished standard game on the confirmed side', () => {
  const detail: GameDetail = {
    ...normal, source: 'pgn', sourceId: 'one', pgn: '', startFen: INITIAL_FEN, white: 'A', black: 'B', opponent: 'B',
    opening: '', hasReview: false, result: '1-0', date: '2026-01-01T19:27:00Z',
    moves: 'e2e4 e7e5 g1f3 b8c6 f1c4 f8c5 c2c3 g8f6 d2d4 e5d4 c3d4'.split(' '),
  };
  expect(selectedGame(detail, 'black')).toEqual({ ...normal, playerSide: 'black', moves: detail.moves.slice(0, 10) });
  expect(selectedGame({ ...detail, source: 'lichess' }, 'white')?.date).toBeNull();
  expect(selectedGame({ ...detail, source: 'engine' }, 'black')).toBeUndefined();
  expect(selectedGame({ ...detail, source: 'sample' }, 'white')).toBeUndefined();
  expect(selectedGame({ ...detail, result: '*' }, 'white')).toBeUndefined();
  expect(selectedGame({ ...detail, startFen: playLine(INITIAL_FEN, ['e2e4'])[0]!.fenAfter }, 'black')).toBeUndefined();
});
