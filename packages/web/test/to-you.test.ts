import { describe, expect, it } from 'vitest';
import { toYou } from '../src/lib/to-you.ts';

describe('a reason in the Player’s own words', () => {
  it.each([
    ['Nf3 leaves the knight on e5 to Black’s queen. White loses a knight.', 'Nf3 leaves the knight on e5 to Black’s queen. You lose a knight.'],
    ['Black plays Nxd2, which takes White’s queen on d2 and attacks White’s rook on f1. White loses a rook for a knight (13… Nxd2 14. dxe7 Nxf1).',
      'Black plays Nxd2, which takes your queen on d2 and attacks your rook on f1. You lose a rook for a knight (13… Nxd2 14. dxe7 Nxf1).'],
    ['White is still worse, but loses no more ground.', 'You are still worse, but you lose no more ground.'],
    ['White is still losing, but loses no more ground.', 'You are still losing, but you lose no more ground.'],
    ['White’s king on g1 takes back.', 'Your king on g1 takes back.'],
    ['Black’s rook takes the bishop on e7, White takes back, and Black takes again.', 'Black’s rook takes the bishop on e7, you take back, and Black takes again.'],
    ['Black’s bishop takes the pawn on f2, and White then takes the bishop on d3.', 'Black’s bishop takes the pawn on f2, and you then take the bishop on d3.'],
    ['When the captures are over, White has lost a pawn.', 'When the captures are over, you have lost a pawn.'],
    ['Black can take back, but then so can White (17… Bxe5 18. Rxe5).', 'Black can take back, but then so can you (17… Bxe5 18. Rxe5).'],
    ['White went from better to level.', 'You went from better to level.'],
    ['White is no longer winning.', 'You are no longer winning.'],
    ['The knight is lost after Bc5 too, but White is still winning there.', 'The knight is lost after Bc5 too, but you are still winning there.'],
    ['If White takes back with Rxd1, Black has checkmate with Re1.', 'If you take back with Rxd1, Black has checkmate with Re1.'],
    ['The game is still about level, but a small edge went from White to Black.', 'The game is still about level, but a small edge went from you to Black.'],
    ['White wins a rook and promotes a pawn to a queen.', 'You win a rook and promote a pawn to a queen.'],
    ['Kh1 loses a knight. White was already far behind.', 'Kh1 loses a knight. You were already far behind.'],
  ])('%s', (words, said) => {
    expect(toYou(words, 'white')).toBe(said);
  });

  it('leaves the other side its name, and both where nobody knows whose side the Player is on', () => {
    expect(toYou('Black loses the knight on e5.', 'white')).toBe('Black loses the knight on e5.');
    expect(toYou('Black loses the knight on e5.', null)).toBe('Black loses the knight on e5.');
  });
});
