import { describe, expect, it } from 'vitest';
import type { IdeaSeen } from '../src/ideas.ts';
import { forksIn, ideaRecords, ideaSays, oneEach, pictureLines, repeatSays, repeatState, SETTLED, traitsOf, workOn, type PlayerPicture, type Repeat, type Trait } from '../src/player-picture.ts';
import type { ClockRecord } from '../src/move-times.ts';
import type { RatingStory } from '../src/rating.ts';

/** `x` for a wrong move, `.` for a right one, oldest first. */
const visits = (s: string) => [...s].map((c) => ({ wrong: c === 'x' }));

describe('the same decision again', () => {
  it.each([['xx', 'again'], ['x.x', 'again'], ['....xx', 'again'], ['x..x', null], ['x', null], ['...', null], ['', null], ['xx.', 'again'], ['xx..', 'again'], ['x..x.', null], ['xx....', null], ['xx.....', 'over'], ['xxx...', 'over'], ['x.x....', null], ['x.x.........', 'over'], ['x.....x...', null], ['xxxxx...x', null]])('%s: %s', (s, state) => {
    expect(repeatState(visits(s))).toBe(state);
  });
  const repeat: Repeat = { positions: ['p'], state: 'again', opening: 'Italian Game', moves: [{ move: '5. Nc3', times: 4 }], times: 5, wrong: 4, since: 0, last: [], right: [], tryIt: 'p' };
  it('shows each opening once, first what still goes wrong, and nothing that went wrong only twice', () => {
    const at = (name: string, more: Partial<Repeat>): Repeat => ({ ...repeat, positions: [name], ...more });
    const all = [at('over', { state: 'over' }), at('costliest', {}), at('next', {}), at('twice', { wrong: 2, opening: 'French Defense' }), at('other', { state: 'over', opening: 'French Defense' }), at('no name', { opening: '' }), at('nor here', { opening: '' })];
    expect(oneEach(all).map((r) => r.positions[0])).toEqual(['costliest', 'no name', 'nor here', 'other']);
  });
  it('says what happened, and never the better move', () => {
    expect(repeatSays(repeat)).toBe('You had this position 5 times and went wrong 4 times, each time with 5. Nc3.');
    expect(repeatSays({ ...repeat, times: 4 })).toBe('You had this position 4 times and went wrong every time, with 5. Nc3.');
    const moves = [{ move: '5. Nc3', times: 2 }, { move: '5. d3', times: 1 }, { move: '5. h3', times: 1 }];
    expect(repeatSays({ ...repeat, moves })).toBe('You had this position 5 times and went wrong 4 times, twice with 5. Nc3, once with 5. d3 and once with 5. h3.');
    expect(repeatSays({ ...repeat, times: 4, moves })).toBe('You had this position 4 times and went wrong every time, twice with 5. Nc3, once with 5. d3 and once with 5. h3.');
    expect(repeatSays({ ...repeat, state: 'over', times: 7, wrong: 3, since: 4 })).toBe('You went wrong in this position 3 times, each time with 5. Nc3. You haven’t in the 4 times since.');
    expect(repeatSays({ ...repeat, times: 6, since: 1 })).toBe('You had this position 6 times and went wrong 4 times, each time with 5. Nc3. The last time you got it right.');
    const several = { ...repeat, positions: ['p', 'q'], moves: [{ move: 'Bh5', times: 4 }] };
    expect(repeatSays({ ...several, asked: 'h3' })).toBe('You had this position after h3, or one almost the same, 5 times and went wrong 4 times, each time with Bh5.');
    expect(repeatSays({ ...several, state: 'over', since: 3 })).toBe('You went wrong in this position, or one almost the same, 4 times, each time with Bh5. You haven’t in the 3 times since.');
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
});

describe('the one thing to work on', () => {
  const trait = (topic: Trait['topic'], verdict: Trait['verdict'], more: Partial<Trait> = {}): Trait => ({ topic, verdict, because: [], again: null, last: [], change: null, ...more });
  it.each<[string, Trait[], string | undefined, Trait['topic'] | undefined]>([
    ['pieces, which cost nearly everybody the most, whatever stands out', [trait('opening-moves', 'more'), trait('time', 'more'), trait('taken', 'no')], 'They moved: what can they take, now and after your move?', 'taken'],
    ['the clock where that costs more', [trait('time', 'more', { points: 17 }), trait('taken', 'no', { points: 12 })], 'Don’t run out of time', 'time'],
    ['the clock to somebody who keeps their pieces well, though the pieces cost a little more', [trait('time', 'more', { points: 14 }), trait('taken', 'less', { points: 17 })], 'Don’t run out of time', 'time'],
    ['pieces where the clock costs less', [trait('time', 'more', { points: 9 }), trait('taken', 'no', { points: 23 })], 'They moved: what can they take, now and after your move?', 'taken'],
    ['pieces also to somebody who keeps them better than others', [trait('resigning', 'more'), trait('time', 'no'), trait('taken', 'less')], 'They moved: what can they take, now and after your move?', 'taken'],
    ['nothing after a few games', [trait('taken', 'few')], undefined, undefined],
  ])('says %s', (_, traits, says, topic) => {
    const work = workOn({ traits, agreed: null, looking: null });
    expect(work?.says).toBe(says);
    expect(work?.trait?.topic).toBe(topic);
  });
  it('waits for enough games, not for all of them: a first evening is over long before', () => {
    const says = (looking: PlayerPicture['looking']) => workOn({ traits: [trait('taken', 'no')], agreed: null, looking })?.trait.topic;
    expect(says({ done: SETTLED - 1, total: 300 })).toBeUndefined();
    expect(says({ done: SETTLED, total: 300 })).toBe('taken');
    expect(says(null)).toBe('taken');
  });
  it('stays with what the Player said yes to', () => {
    expect(workOn({ traits: [trait('taken', 'more'), trait('time', 'no')], agreed: 'time', looking: { done: 1, total: 300 } })?.trait?.topic).toBe('time');
  });
});

it('tells the Coach only what is known, and that it is open where it is', () => {
  const traits = traitsOf({ games: [], looked: [], rating: 1500 }, []).map((t) => ({ ...t, again: null, last: [] }));
  const picture: PlayerPicture = { games: 120, looking: null, traits, repeats: [], ideas: [], ideasAgain: {}, best: [], forks: null, agreed: null, lost: null, clock: { kinds: [], moves: { of: 0, quick: 0 }, mistakes: { of: 0, quick: 0 } } };
  expect(pictureLines(picture)).toEqual(["Counted in the Player's last 120 games."]);
  expect(pictureLines({ ...picture, nextLevel: 'Players 200 points higher.' })).toContain('Players 200 points higher.');
  expect(pictureLines({ ...picture, traits: [{ topic: 'time', verdict: 'unsure', because: ['Numbers.'], again: null, last: [], change: null }, { topic: 'taken', verdict: 'more', because: ['More numbers.'], again: null, last: [], change: null }] }).slice(1))
    .toEqual(["Counted in the Player's last 120 games.", 'Keeping your pieces safe: weak at.', 'Keeping enough time: not settled. Numbers.']);
  expect(pictureLines({ ...picture, traits: [{ topic: 'taken', verdict: 'no', because: ['Like others.'], again: null, last: [], change: { better: true, says: 'Then and now.' } }] }).slice(1))
    .toEqual(["Counted in the Player's last 120 games.", 'Keeping your pieces safe: better than before. Then and now.', 'Keeping your pieces safe: like other players.']);
  // The reasons stand with what to work on: with those of something else first, the Coach advised that instead.
  expect(pictureLines({ ...picture, traits: [{ topic: 'taken', verdict: 'no', because: ['Numbers.'], costs: 'Half of it.', again: null, last: [], change: null }] })[0])
    .toBe('What to work on: They moved: what can they take, now and after your move? Half of it. Numbers.');
  const lost = { of: 20, times: 2, biggest: [{ gameId: 1, ply: 5, move: '3. Qg4', lost: 'a queen for a pawn', opponent: 'Ann' }] };
  expect(pictureLines({ ...picture, lost, traits: [{ topic: 'taken', verdict: 'no', because: ['Numbers.'], again: null, last: [], change: null }] })[0])
    .toBe('What to work on: They moved: what can they take, now and after your move? Numbers. Pieces lost this way in the newest 20 games: 2, the biggest: a queen for a pawn with 3. Qg4 against Ann.');
  // Ideas come last, as a brief that is too long loses its end.
  expect(pictureLines({ ...picture, traits: [{ topic: 'time', verdict: 'no', because: ['Numbers.'], again: null, last: [], change: null }], ideas: [{ idea: 'fork', chances: ['took', 'took', 'took'], typical: 0.7, allowed: 0 }] }).slice(1))
    .toEqual(['Keeping enough time: like other players. Numbers.', 'Other forks: You found 3 of 3. Players of your strength find 7 in 10.']);
  // What keeps happening on the page keeps happening for the Coach: it was told so of positions gone wrong twice.
  const repeat: Repeat = { positions: ['p'], state: 'again', opening: 'Italian Game', moves: [{ move: '5. Nc3', times: 2 }], times: 5, wrong: 2, since: 2, last: [], right: [], tryIt: null };
  expect(pictureLines({ ...picture, repeats: [repeat] })).toEqual(pictureLines(picture));
  expect(pictureLines({ ...picture, repeats: [{ ...repeat, wrong: 3 }, { ...repeat, state: 'over' }] }).filter((l) => /^(Keeps happening|Got over)/.test(l))).toHaveLength(2);
  // Every loss on time is counted, also when there are none: without the number, a small model makes one up.
  expect(pictureLines({ ...picture, clock: { kinds: [{ name: 'chess.com blitz', looked: 9, lost: 4, onTime: 0, winning: 0 }], moves: { of: 0, quick: 0 }, mistakes: { of: 0, quick: 0 } } }).slice(1))
    .toEqual(['The clock: chess.com blitz: none of your last 4 losses were on time (other players: about 1 in 5).']);
  // Each of their ratings by name, so that a question about one is never answered with another.
  const story = { site: 'chesscom', luck: 60, needs: 111, step: 6, range: [480, 830], young: false, fall: null, since: Date.UTC(2026, 2, 5) } as const;
  const ratings: RatingStory[] = [
    { ...story, line: [], pool: 'chess_blitz', verdict: 'up', sure: false, now: 700, then: 620, games: 390 },
    { ...story, line: [], pool: 'chess_bullet', verdict: 'same', sure: false, now: 500, then: 510, games: 122 },
    { ...story, line: [], pool: 'rapid', site: 'lichess', verdict: 'early', sure: false, now: 812, then: 812, games: 34 },
  ];
  expect(pictureLines({ ...picture, clock: { ...picture.clock, kinds: [['chess.com blitz', 100], ['Lichess rapid', 20]].map(([name, looked]) => ({ name, looked, lost: 0, onTime: 0, winning: 0 }) as ClockRecord) } }, ratings)).toEqual([
    'Rating, chess.com blitz: 700 now, up 80 from 620 in March 2026, 390 rated games ago. Getting better, probably. In any 100 games half of all players fall about 60 points from their high, and one in ten about 100.',
    'Rating, chess.com bullet: 500 now, down 10 from 510 in March 2026, 122 rated games ago. No clear change.',
    'Rating, Lichess rapid: 812 now, after 34 rated games in the past year, in which it was between 480 and 830. Too early to say whether it is getting better.',
    "Counted in the Player's last 120 games (100 chess.com blitz, 20 Lichess rapid).",
  ]);
  // Asked "Is it normal to drop this much?", the Coach has the count the Player Profile shows.
  const fell = { ...ratings[0]!, fall: { by: 60, best: 760, at: Date.UTC(2026, 10, 5, 12), half: 60, tenth: 100 } };
  expect(pictureLines(picture, [fell])[0]).toMatch(/Getting better, probably\. You’re 60 below your recent high, 760 on 5 November\. That is ordinary: in any 100 games half of all players fall about as far\.$/);
  // Also of a rating too new to judge, but not after so few games that each still moves it far.
  expect(pictureLines(picture, [{ ...ratings[2]!, games: 80 }])[0]).toMatch(/Too early to say whether it is getting better\. In any 100 games half of all players fall/);
  expect(pictureLines(picture, [ratings[2]!])[0]).toMatch(/getting better\.$/);
  expect(pictureLines(picture, [{ ...ratings[2]!, young: true }])[0]).toContain('as on a new account');
});

