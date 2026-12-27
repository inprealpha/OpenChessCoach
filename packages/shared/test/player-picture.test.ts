import { describe, expect, it } from 'vitest';
import type { IdeaSeen } from '../src/ideas.ts';
import { ideaRecords, ideaSays, pictureLines, repeatSays, repeatState, traitsOf, type PlayerPicture, type Repeat } from '../src/player-picture.ts';

/** `x` for a wrong move, `.` for a right one, oldest first. */
const visits = (s: string) => [...s].map((c) => ({ wrong: c === 'x' }));

describe('the same position again', () => {
  it.each([['xx', 'again'], ['x.x', 'again'], ['....xx', 'again'], ['x..x', null], ['x', null], ['...', null], ['', null], ['xx.', null], ['xx..', null], ['xx...', 'over'], ['x.x....', 'over'], ['x.....x...', null], ['xxxxx...x', null]])('%s: %s', (s, state) => {
    expect(repeatState(visits(s))).toBe(state);
  });
  const repeat: Repeat = { position: 'p', state: 'again', opening: 'Italian Game', move: '5. Nc3', times: 5, wrong: 4, since: 0, tryIt: true };
  it('says what happened, and never the better move', () => {
    expect(repeatSays(repeat)).toBe('You went wrong in the same position 4 of 5 times, last with 5. Nc3.');
    expect(repeatSays({ ...repeat, state: 'over', times: 7, wrong: 3, since: 4 })).toBe('You went wrong in the same position 3 times, last with 5. Nc3. You haven’t in the 4 times since.');
  });
});

describe('ideas', () => {
  const seen = (s: string, idea: IdeaSeen['idea'] = 'knight-fork'): IdeaSeen[] => [...s].map((c, ply) => ({ ply, idea, did: c === '+' ? 'took' : c === '-' ? 'missed' : 'allowed' }));
  it.each([
    ['--+-+++', 'You found 4 of 7, the last 3 in a row. Players of your strength find 7 in 10.'],
    ['+-+a---a', 'You found 2 of 6, but none of the last 3. Players of your strength find 7 in 10. Your mistakes gave opponents 2.'],
    ['+-++', 'You found 3 of 4. Players of your strength find 7 in 10.'],
    // All of them found is no run.
    ['+++++', 'You found 5 of 5. Players of your strength find 7 in 10.'],
  ])('%s: %s', (s, says) => {
    expect(ideaSays(ideaRecords(seen(s), 1500)[0]!)).toBe(says);
  });
  it('gives no line to two chances, or to what is counted as a trait', () => {
    expect(ideaRecords([...seen('+-aaa'), ...seen('+++++', 'mate')], 1500)).toEqual([]);
  });
});

it('tells the Coach only what is known, and that it is open where it is', () => {
  const traits = traitsOf({ games: [], looked: [], rating: 1500 }, []).map((t) => ({ ...t, again: null }));
  const picture: PlayerPicture = { games: 120, looking: null, traits, repeats: [], ideas: [] };
  expect(pictureLines(picture)).toEqual(["Counted in the Player's last 120 games."]);
  expect(pictureLines({ ...picture, traits: [{ topic: 'long-games', verdict: 'unsure', because: ['Numbers.'], again: null, change: null }, { topic: 'taken', verdict: 'more', because: ['More numbers.'], again: null, change: null }] }).slice(1))
    .toEqual(['Keeping your pieces safe: weak at. More numbers.', 'Long games: too early to say. Numbers.']);
  expect(pictureLines({ ...picture, traits: [{ topic: 'taken', verdict: 'no', because: ['Like others.'], again: null, change: { better: true, says: 'Then and now.' } }] }).slice(1))
    .toEqual(['Keeping your pieces safe: better than before. Then and now.', 'Keeping your pieces safe: like other players. Like others.']);
});
