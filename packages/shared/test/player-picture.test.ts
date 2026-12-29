import { describe, expect, it } from 'vitest';
import type { IdeaSeen } from '../src/ideas.ts';
import { forksIn, ideaRecords, ideaSays, pictureLines, repeatSays, repeatState, stillOpen, traitsOf, workOn, type PlayerPicture, type Repeat, type Trait } from '../src/player-picture.ts';
import type { ClockRecord } from '../src/move-times.ts';
import type { RatingStory } from '../src/rating.ts';

/** `x` for a wrong move, `.` for a right one, oldest first. */
const visits = (s: string) => [...s].map((c) => ({ wrong: c === 'x' }));

describe('the same decision again', () => {
  it.each([['xx', 'again'], ['x.x', 'again'], ['....xx', 'again'], ['x..x', null], ['x', null], ['...', null], ['', null], ['xx.', 'again'], ['xx..', 'again'], ['x..x.', null], ['xx...', 'over'], ['x.x....', 'over'], ['x.....x...', null], ['xxxxx...x', null]])('%s: %s', (s, state) => {
    expect(repeatState(visits(s))).toBe(state);
  });
  const repeat: Repeat = { positions: ['p'], state: 'again', opening: 'Italian Game', moves: [{ move: '5. Nc3', times: 4 }], times: 5, wrong: 4, since: 0, last: [], right: [], tryIt: 'p' };
  it('says what happened, and never the better move', () => {
    expect(repeatSays(repeat)).toBe('You went wrong in the same position 4 of 5 times, each time with 5. Nc3.');
    expect(repeatSays({ ...repeat, moves: [{ move: '5. Nc3', times: 2 }, { move: '5. d3', times: 1 }, { move: '5. h3', times: 1 }] })).toBe('You went wrong in the same position 4 of 5 times, with 5. Nc3 (2), 5. d3 (1) and 5. h3 (1).');
    expect(repeatSays({ ...repeat, state: 'over', times: 7, wrong: 3, since: 4 })).toBe('You went wrong in the same position 3 times, each time with 5. Nc3. You haven’t in the 4 times since.');
    expect(repeatSays({ ...repeat, times: 6, since: 1 })).toBe('You went wrong in the same position 4 of 6 times, each time with 5. Nc3. The last time you got it right.');
    const several = { ...repeat, positions: ['p', 'q'], moves: [{ move: 'Bh5', times: 4 }] };
    expect(repeatSays({ ...several, asked: 'h3' })).toBe('In 2 nearly identical positions after h3 you went wrong 4 of 5 times, each time with Bh5.');
    expect(repeatSays({ ...several, state: 'over', since: 3 })).toBe('In 2 nearly identical positions you went wrong 4 times, each time with Bh5. You haven’t in the 3 times since.');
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

describe('knight forks that stand out', () => {
  const forks = (s: string) => forksIn(ideaRecords([...s].map((c, ply) => ({ ply, idea: 'knight-fork' as const, did: c === '+' ? 'took' as const : 'missed' as const })), 1500));
  it.each([
    ['somebody who learned them', '-----+++++', 'less', true, 'You found 5 of the last 5, and 0 of the 5 before. Players of your strength find 7 in 10.'],
    ['somebody who no longer sees them', '++++++-----+', 'more', false, 'You found 1 of the last 6, and 6 of the 6 before. Players of your strength find 7 in 10.'],
    ['somebody who misses most', '-+--+--+----', 'more', undefined, 'You found 3 of 12, but none of the last 4. Players of your strength find 7 in 10.'],
    ['somebody who finds them all', '++++++++++++', 'less', undefined, 'You found 12 of 12. Players of your strength find 7 in 10.'],
  ])('says it of %s', (_, s, verdict, better, says) => {
    expect(forks(s)).toEqual({ verdict, change: better === undefined ? null : { better }, says });
  });
  it.each(['', '---', '---+++++', '+-++-++-+', '++++++++++'])('says nothing where luck could be all of it: %s', (s) => expect(forks(s)).toBeNull());
  it('never says beside them that there is no weakness', () => {
    const traits: Trait[] = [{ topic: 'taken', verdict: 'no', because: [], again: null, last: [], change: null }];
    expect(workOn({ traits, forks: { ...forks('------------')!, again: null, last: [] } })?.why).toMatch(/^Only knight forks stand out as a weakness so far\. But/);
  });
});

describe('the one thing to work on', () => {
  const trait = (topic: Trait['topic'], verdict: Trait['verdict'], more: Partial<Trait> = {}): Trait => ({ topic, verdict, because: [], again: null, last: [], change: null, ...more });
  it.each<[string, Trait[], string | undefined, Trait['topic'] | undefined]>([
    ['the weakness that is worth the most', [trait('opening-moves', 'more'), trait('time', 'more'), trait('taken', 'no')], 'Your time runs out too often.', 'time'],
    ['how they leave pieces', [trait('time', 'more'), trait('taken', 'more', { mostly: 'already' })], 'Before each move, look at which of your pieces can be taken already.', 'taken'],
    ['what got worse', [trait('taken', 'no'), trait('opening-moves', 'no', { change: { better: false, says: '' } })], 'Take care over the first ten moves.', 'opening-moves'],
    ['what to do all the same where there is none', [trait('taken', 'no', { mostly: 'already' }), trait('time', 'few')], 'Before each move, look at which of your pieces can be taken already.', 'taken'],
    ['no pieces beside it for somebody good at keeping them', [trait('taken', 'less')], 'No weakness stands out so far.', undefined],
    ['no pieces either for somebody who may turn out good at keeping them', [trait('taken', 'unsure', { leansGood: true })], 'No weakness stands out so far.', undefined],
    ['pieces before resigning, which costs far less', [trait('resigning', 'more'), trait('taken', 'no')], 'Before each move, look at what could be taken after it.', 'taken'],
    ['resigning to somebody good at keeping them', [trait('resigning', 'more'), trait('taken', 'less')], 'Don’t resign before the game is lost.', 'resigning'],
    ['nothing after a few games', [trait('taken', 'few')], undefined, undefined],
  ])('says %s', (_, traits, says, topic) => {
    const work = workOn({ traits, forks: null });
    expect(work?.says).toBe(says);
    expect(work?.trait?.topic).toBe(topic);
  });
  it('doesn’t say that nothing stands out beside resigning too early', () => {
    expect(workOn({ traits: [trait('resigning', 'more'), trait('taken', 'no')], forks: null })?.why).toMatch(/^You resign too early, but that costs you few games\. What stronger/);
  });
});

it('tells the Coach only what is known, and that it is open where it is', () => {
  const traits = traitsOf({ games: [], looked: [], rating: 1500 }, []).map((t) => ({ ...t, again: null, last: [] }));
  const picture: PlayerPicture = { games: 120, looking: null, traits, repeats: [], ideas: [], forks: null, clock: { kinds: [], moves: { of: 0, quick: 0 }, mistakes: { of: 0, quick: 0 } } };
  expect(pictureLines(picture)).toEqual(["Counted in the Player's last 120 games."]);
  expect(pictureLines({ ...picture, traits: [{ topic: 'time', verdict: 'unsure', because: ['Numbers.'], again: null, last: [], change: null }, { topic: 'taken', verdict: 'more', because: ['More numbers.'], again: null, last: [], change: null }] }).slice(1))
    .toEqual(["Counted in the Player's last 120 games.", 'Keeping your pieces safe: weak at. More numbers.', 'Keeping enough time: not settled. Numbers.']);
  expect(pictureLines({ ...picture, traits: [{ topic: 'taken', verdict: 'no', because: ['Like others.'], again: null, last: [], change: { better: true, says: 'Then and now.' } }] }).slice(1))
    .toEqual(["Counted in the Player's last 120 games.", 'Keeping your pieces safe: better than before. Then and now.', 'Keeping your pieces safe: like other players. Like others.']);
  // Ideas come last, as a brief that is too long loses its end.
  expect(pictureLines({ ...picture, traits: [{ topic: 'time', verdict: 'no', because: ['Numbers.'], again: null, last: [], change: null }], ideas: [{ idea: 'fork', chances: ['took', 'took', 'took'], typical: 0.7, allowed: 0 }] }).slice(1))
    .toEqual(['Keeping enough time: like other players. Numbers.', 'Other forks: You found 3 of 3. Players of your strength find 7 in 10.']);
  // Every loss on time is counted, also when there are none: without the number, a small model makes one up.
  expect(pictureLines({ ...picture, clock: { kinds: [{ name: 'chess.com blitz', looked: 9, lost: 4, onTime: 0, winning: 0 }], moves: { of: 0, quick: 0 }, mistakes: { of: 0, quick: 0 } } }).slice(1))
    .toEqual(['The clock: chess.com blitz: none of your last 4 losses were on time (other players: about 1 in 5).']);
  // Each of their ratings by name, so that a question about one is never answered with another.
  const story = { site: 'chesscom', luck: 60, needs: 111, fall: null, since: Date.UTC(2026, 2, 5) } as const;
  const ratings: RatingStory[] = [
    { ...story, line: [], pool: 'chess_blitz', verdict: 'up', sure: false, now: 700, then: 620, games: 390 },
    { ...story, line: [], pool: 'chess_bullet', verdict: 'same', sure: false, now: 500, then: 510, games: 122 },
    { ...story, line: [], pool: 'rapid', site: 'lichess', verdict: 'early', sure: false, now: 812, then: 812, games: 34 },
  ];
  expect(pictureLines({ ...picture, clock: { ...picture.clock, kinds: [['chess.com blitz', 100], ['Lichess rapid', 20]].map(([name, looked]) => ({ name, looked, lost: 0, onTime: 0, winning: 0 }) as ClockRecord) } }, ratings)).toEqual([
    'Rating, chess.com blitz: 700 now, up 80 from 620 in March 2026, 390 rated games ago. Getting better, probably.',
    'Rating, chess.com bullet: 500 now, down 10 from 510 in March 2026, 122 rated games ago. No clear change.',
    'Rating, Lichess rapid: 812 now, after 34 rated games in the past year. Too early to say whether it is getting better.',
    "Counted in the Player's last 120 games (100 chess.com blitz, 20 Lichess rapid).",
  ]);
});

it('holds the advice back while many games are still to be looked through, not for the few of a new evening', () => {
  expect(stillOpen({ done: 37, total: 300 })).toBe(true);
  expect(stillOpen({ done: 298, total: 300 })).toBe(false);
  expect(stillOpen(null)).toBe(false);
});
