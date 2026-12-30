import { expect, it } from 'vitest';
import { INITIAL_FEN, playLine } from '../src/chess.ts';
import { moveAskedAbout, movesFromNowhere } from '../src/coach/moves-named.ts';

const GAME = playLine(INITIAL_FEN, ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1b5']);
const GIVEN = 'Today, Lichess blitz, White, Italian Game, lost in 31 moves. 21. Bf4?? Nd5 was better. | Monday, White, Pirc Defense, won in 40 moves. 16. Bg5? Then h6 attacks the bishop. | 9… cxd4+ | 12. O-O';
const nowhere = (answer: string) => movesFromNowhere(answer, GIVEN).map((m) => m.text);

it('finds a move that no game has with that number', () => {
  expect(nowhere('You keep making the same mistake in the Italian Game by playing 21. Bg5, which loses a knight.')).toEqual(['21. Bg5']);
  expect(nowhere('Then 16… Bg5 and 9. cxd4.')).toEqual(['16… Bg5', '9. cxd4']);
});

it('takes the moves it was given for real, however they are written, and the better ones with the number of the move they are better than', () => {
  expect(nowhere('You played 21.Bf4?? and should have played 21. Nd5. Before that came 16. Bg5, 9...cxd4 and 12. 0-0, 3.5 points apart.')).toEqual([]);
});

it('leaves the first two moves of each side alone: they name an opening, or show how a game is typed', () => {
  expect(nowhere('Against 1. d4, answer 1… Nf6, 2… e6 and 3… b6.')).toEqual(['3… b6']);
  expect(nowhere('Type the moves from your paper, like 1. e4 e5 2. Nf3 Nc6.')).toEqual([]);
});

it.each([
  ['At the end I took with 2... Nc6 and lost. What else?', 3],
  ['and 3.Bb5?', 4],
  ['what should i play instead of Nc6 on move 2? i lost the pawn', 3],
  ['Was my move 2 Nf3 fine?', 2],
  ['Was Nf3 on move 2 worse than Nc6 on move 2?', undefined],
  ['Why not Bc4 on move 3?', undefined],
  ['Is there anything on move 2?', 2],
  ['What should I play instead at move 2?', 2],
  ['What was the point of my 1st move here?', undefined],
  ['Was the 2nd move in that line forced?', undefined],
  ['Was move 2 or move 3 worse?', undefined],
  ['What about move 9?', undefined],
  ['Should I move 2 pawns first?', undefined],
  ['Why not 2. Nc6?', 3],
  ['Was 1. e4 or 2. Nf3 worse?', undefined],
  ['Why not 3. Bc4?', undefined],
  ['Why is that bad?', undefined],
])('finds the move of the game that is asked about: %s', (question, at) => {
  expect(moveAskedAbout(GAME, question, 'white')).toBe(at);
});

it('takes a number alone for the Player’s own move, also in a game that began halfway', () => {
  expect(moveAskedAbout(GAME, 'What should I play instead at move 2?', 'black')).toBe(3);
  expect(moveAskedAbout(playLine('4k3/8/8/8/8/8/4P3/4K3 b - - 0 30', ['e8e7', 'e2e4', 'e7e6']), 'What about move 31?', 'white')).toBe(1);
  expect(moveAskedAbout(playLine('4k3/8/8/8/8/8/4P3/4K3 b - - 0 30', ['e8e7', 'e2e4', 'e7e6']), 'and my 31st move?', 'white')).toBe(1);
});
