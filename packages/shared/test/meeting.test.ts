import { expect, it } from 'vitest';
import { meetingFrom, type Habit } from '../src/meeting.ts';
import type { PlayerPicture, Repeat, Trait } from '../src/player-picture.ts';

const trait = (topic: Trait['topic'], verdict: Trait['verdict']): Trait => ({ topic, verdict, because: [`${topic} counted.`], again: null, last: [], change: null });
const picture = (of: Partial<PlayerPicture>): PlayerPicture => ({ games: 100, looking: null, traits: [], repeats: [], ideas: [], clock: { kinds: [], moves: { of: 0, quick: 0 }, mistakes: { of: 0, quick: 0 } }, forks: null, agreed: null, ...of });
const repeat = (of: Partial<Repeat>): Repeat => ({ positions: ['p'], state: 'again', opening: 'Scotch Game', moves: [{ move: '8. Bxh6', times: 3 }], times: 3, wrong: 3, since: 0, last: [], right: [], tryIt: null, ...of });
const habit = (you: string, verdict: Habit['verdict'], own: number, theirs: number): Habit => ({ you, verdict, own, theirs, games: 100 });

it('says the two ways of playing that set the Player apart most, and none that luck may explain', () => {
  const habits = [habit('castle', 'more', 90, 60), habit('give check', 'luck', 90, 10), habit('castle queenside', 'less', 0, 20), habit('put a knight on the edge of the board', 'more', 60, 20)];
  expect(meetingFrom(picture({}), habits, []).who).toBe('More than the people you play, you put a knight on the edge of the board: in 60 of 100 games, and they in 20. More than they do, you castle: in 90, and they in 60.');
  expect(meetingFrom(picture({}), habits.slice(1, 2), []).who).toBe('');
});

it('leads with the decision that keeps going wrong, and puts a weakness beside it', () => {
  const both = meetingFrom(picture({ repeats: [repeat({ state: 'over', opening: 'Vienna Game' }), repeat({})], traits: [trait('time', 'more')] }), [], []);
  expect(both.wrong).toMatchObject({ title: 'You keep playing 8. Bxh6 here', says: 'Scotch Game: you went wrong in the same position 3 of 3 times, each time with 8. Bxh6.' });
  expect(both.also).toEqual({ title: 'Your time runs out too often', says: 'time counted.' });
  expect(both.well?.title).toBe('A mistake you got over');
  expect(meetingFrom(picture({ traits: [trait('time', 'more')] }), [], [])).toMatchObject({ wrong: { title: 'Your time runs out too often' }, also: null });
});

it('leads with what happened more than twice, and says nothing of what twice may be chance', () => {
  const twice = repeat({ opening: 'Pirc Defense', wrong: 2, times: 2, moves: [{ move: '3… Bg7', times: 2 }] });
  expect(meetingFrom(picture({ repeats: [twice, repeat({})] }), [], []).wrong?.title).toBe('You keep playing 8. Bxh6 here');
  expect(meetingFrom(picture({ repeats: [twice] }), [], []).wrong).toBe(null);
});

it('never leads with resigning too early, which costs few games', () => {
  const early = { title: 'You resign before the game is lost' };
  expect(meetingFrom(picture({ traits: [trait('resigning', 'more'), trait('taken', 'less')] }), [], [])).toMatchObject({ wrong: null, also: early });
  expect(meetingFrom(picture({ traits: [trait('resigning', 'more'), trait('time', 'more')] }), [], [])).toMatchObject({ wrong: { title: 'Your time runs out too often' }, also: early });
});

it('names the moves on the menu, unless they are many', () => {
  const [a, b, c] = ['4. Bc4', '4. d3', '4. Bb5'].map((move) => ({ move, times: 2 }));
  expect(meetingFrom(picture({ repeats: [repeat({ moves: [a!, b!] })] }), [], []).wrong?.title).toBe('You keep playing 4. Bc4 or 4. d3 here');
  expect(meetingFrom(picture({ repeats: [repeat({ moves: [a!, b!, c!] })] }), [], []).wrong?.title).toBe('You keep going wrong here');
});

it('claims nothing that is like other players’ or not settled', () => {
  expect(meetingFrom(picture({ traits: [trait('taken', 'no'), trait('mates', 'unsure'), trait('time', 'few')] }), [], [])).toEqual({ games: 100, who: '', well: null, wrong: null, also: null });
});
