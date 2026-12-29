import { expect, it } from 'vitest';
import { alikeFor, sameAnswer, type Faced } from '../src/same-decision.ts';

// Issue 783: h3 asks the bishop on g4, and the Player goes back to h5 in both. …Bxf3 is better in both.
const sixth: Faced = { position: 'rn1qkb1r/pp2pppp/5n2/3p4/3P2b1/2N2N1P/PPP2PP1/R1BQKB1R b KQkq -', asked: 'h2h3', best: 'g4f3' };
const eighth: Faced = { position: 'rn2kb1r/pp3ppp/4pq2/3p4/3P2b1/2N2N1P/PPP2PP1/R2QKB1R b KQkq -', asked: 'h2h3', best: 'g4f3' };

it('is one decision when the question, the mistake and the better move are the same', () => {
  expect(alikeFor('g4h5', sixth, eighth)).toBe('yes');
});

it('needs the same punishment where the question or the better move differs', () => {
  expect(alikeFor('g4h5', sixth, { ...eighth, best: 'b8c6' })).toBe('answer');
  expect(alikeFor('g4h5', sixth, { ...eighth, asked: 'a2a3' })).toBe('answer');
  expect(alikeFor('g4h5', sixth, { ...eighth, asked: 'a2a3', best: 'b8c6' })).toBeNull();
  expect(sameAnswer({ position: sixth.position, reply: 'g2g4' }, { position: eighth.position, reply: 'g2g4' })).toBe(true);
  expect(sameAnswer({ position: sixth.position, reply: 'g2g4' }, { position: eighth.position })).toBe(false);
  // Unknown on both sides isn't the same.
  expect(sameAnswer({ position: sixth.position }, { position: eighth.position })).toBe(false);
});

it('is another decision for the other side, another piece or another kind of position', () => {
  expect(alikeFor('g4h5', sixth, { ...eighth, position: eighth.position.replace(' b ', ' w ') })).toBeNull();
  expect(alikeFor('g4h5', sixth, { ...eighth, position: eighth.position.replace('3P2b1', '3P2q1') })).toBeNull();
  // A knight on h5 is in its way.
  expect(alikeFor('g4h5', sixth, { ...eighth, position: eighth.position.replace('3p4/', '3p3n/') })).toBeNull();
  expect(alikeFor('g4h5', sixth, { ...eighth, position: '4k3/8/8/8/6b1/5N1P/8/4K3 b - -' })).toBeNull();
});
