import { describe, expect, it } from 'vitest';
import { answerTopic, changeIn, expectedScore, gamesBehind, judge, luckApart, PLAY_TOPICS, seenGap, nextLevel, onTimeSays, playingOn, type LookedGame, type PlayedGame, type PlayRecord, type Turn } from '../src/traits.ts';

/** Games between equals, won, drawn and lost in turn, each changed by `with`. */
function games(n: number, change: (i: number) => Partial<PlayedGame> = () => ({})): PlayedGame[] {
  return Array.from({ length: n }, (_, i) => ({
    white: i % 2 === 0, score: [1, 0.5, 0, 0.5][(i >> 1) % 4]!, rating: 1500, opponent: 1500, ...change(i),
  }));
}
const turn = (change: Partial<Turn> = {}): Turn => ({ ply: 30, before: 0, loss: 0, ...change });
const record = (change: Partial<PlayRecord> = {}): PlayRecord => ({
  games: [], looked: [], rating: 1500, ...change,
});
const words = (a: { because: string[] }) => a.because.join(' ');

describe('what a difference is worth', () => {
  it('knows how often luck alone puts two counts so far apart', () => {
    // Of the six ways to pick two games of four, one puts both on this side and one on the other. Half of each counts.
    expect(luckApart([0, 2], [2, 2])).toBeCloseTo(1 / 6);
    expect(luckApart([2, 2], [0, 2])).toBeCloseTo(1 / 6);
    expect(luckApart([3, 10], [30, 100])).toBeGreaterThan(0.95);
    expect(luckApart([0, 40], [0, 300])).toBe(1);
    expect(luckApart([12, 40], [210, 300])).toBeLessThan(0.00001);
    // With few games before, how often it happened then isn't certain either: taken as certain, this was a change.
    expect(luckApart([12, 40], [15, 25])).toBeGreaterThan(0.01);
  });
  it('starts from how far players differ, so a big gap in a few games isn’t a trait', () => {
    // 20 points in 100 games worse, seen over 20 games on each side.
    expect(judge(seenGap(0.2, 0.453 * Math.sqrt(2 / 20)), 0.021, 0.05)).toBe('no');
    // The same gap where players do differ a lot is still open, and settled by 400 games.
    expect(judge(seenGap(0.2, 0.453 * Math.sqrt(2 / 20)), 0.092, 0.05)).toBe('unsure');
    expect(judge(seenGap(0.2, 0.453 * Math.sqrt(2 / 400)), 0.092, 0.05)).toBe('more');
    expect(judge(seenGap(-0.2, 0.453 * Math.sqrt(2 / 400)), 0.092, 0.05)).toBe('less');
  });
  it('says no difference only when a real one would have shown', () => {
    expect(judge(seenGap(0, 0.05), 0.092, 0.05)).not.toBe('more');
    expect(judge(seenGap(0, 0.5), 0.2, 0.05)).toBe('unsure');
    expect(judge(seenGap(0, 0.01), 0.2, 0.05)).toBe('no');
  });
  it('expects what the ratings say', () => {
    expect(expectedScore({ rating: 1500, opponent: 1500, white: true })).toBeCloseTo(0.515, 2);
    expect(expectedScore({ rating: 1500, opponent: 1900, white: false })).toBeCloseTo(0.118, 2);
  });
});

describe('answers from results', () => {
  it('asks for more games before it says anything', () => {
    for (const topic of PLAY_TOPICS) expect(answerTopic(topic, record({ games: games(4) })).verdict).toBe('few');
  });
  it('holds games resigned too early against the opponents’ in the same games', () => {
    const looked = (n: number, own: number, theirs: number): LookedGame[] => Array.from({ length: n }, (_, i) => {
      const at = (i * 37) % n;
      return { at: 0, score: 0.5, turns: [], ideas: [], ...(at < own ? { gaveUp: 'own' as const } : at < own + theirs ? { gaveUp: 'theirs' as const } : {}) };
    });
    const of = (n: number, own: number, theirs: number) => answerTopic('resigning', record({ looked: looked(n, own, theirs) }));
    expect(of(300, 36, 12)).toEqual({ verdict: 'more', because: ['In your last 300 games slower than bullet you resigned 36 times when the game wasn’t lost yet, and your opponents 12 times. From such positions players of your strength still win or draw about 1 game in 5.'] });
    expect(of(300, 0, 24)).toEqual({ verdict: 'less', because: ['In your last 300 games slower than bullet you resigned 0 times when the game wasn’t lost yet, and your opponents 24 times.'] });
    expect(of(300, 13, 12).verdict).toBe('no');
    // Three in an evening are no habit yet.
    expect(of(20, 3, 0).verdict).not.toBe('more');
    expect(of(19, 9, 0).verdict).toBe('few');
  });
  /** `own` and `theirs`: in how many of the games whose time ran out, spread over all of them. */
  const timed = (n: number, own: number, theirs: number, change: Partial<PlayedGame> = {}) =>
    answerTopic('time', record({ games: games(n, (i) => { const at = (i * 37) % n; return { ranOut: at < own ? 'own' : at < own + theirs ? 'theirs' : 'nobody', ...change }; }) }));
  it('holds the Player’s clock against their opponents’ in the same games', () => {
    const a = timed(200, 40, 6);
    expect(a).toEqual({ verdict: 'more', points: expect.closeTo(7.4), because: [
      'In your last 200 rated games slower than bullet your time ran out 40 times, and your opponents’ 6 times.',
      'Players whose time runs out as often lost less on time when they moved faster, but more on the board, and scored no better.',
    ] });
    expect(timed(200, 6, 40).verdict).toBe('less');
    // In blitz everybody's time runs out now and then.
    expect(timed(200, 40, 40).verdict).toBe('no');
    for (const other of [timed(200, 6, 40), timed(200, 40, 40), timed(200, 40, 6, { control: { base: 180, increment: 2 } })]) expect(words(other)).not.toContain('moved faster');
  });
  it('names extra seconds only to somebody short of time, in the games where they were seen to help', () => {
    const at = (base: number, increment: number) => ({ control: { base, increment } });
    const extra = /scored about \d points more in 100 games with .* extra seconds a move \((\S+)\)\.$/;
    expect(words(timed(200, 40, 6, at(180, 0))).match(extra)?.[1]).toBe('3+2');
    expect(words(timed(200, 40, 6, at(300, 0))).match(extra)?.[1]).toBe('5+3');
    for (const control of [at(180, 2), at(600, 0), {}]) expect(words(timed(200, 40, 6, control))).not.toMatch(extra);
    expect(words(timed(200, 6, 40, at(180, 0)))).not.toMatch(extra);
    expect(words(timed(200, 40, 40, at(180, 0)))).not.toMatch(extra);
  });
  it('speaks beside a loss on time only to somebody who loses many games that way', () => {
    const says = (onTime: number, own: number, control = { base: 180, increment: 0 }, losses = 20) => onTimeSays(
      Array.from({ length: losses }, (_, i) => i < onTime),
      record({ games: games(200, (i) => ({ ranOut: i % 200 < own ? 'own' : i % 200 < own + 6 ? 'theirs' : 'nobody', control: { base: 180, increment: 0 } })) }), control);
    expect(says(8, 40)).toBe('Your time ran out in 8 of your last 20 losses. Players whose time runs out as often scored about 6 points more in 100 games with two extra seconds a move (3+2).');
    // As often as their opponents', or in a game where extra seconds weren't seen to help.
    expect(says(8, 6)).toBe('Your time ran out in 8 of your last 20 losses.');
    expect(says(8, 40, { base: 600, increment: 0 })).toBe('Your time ran out in 8 of your last 20 losses.');
    expect(says(6, 40)).toBeUndefined();
    expect(says(19, 40, undefined, 19)).toBeUndefined();
  });
  it('says nothing yet about a few games, or about games without a clock', () => {
    expect(timed(25, 3, 0).verdict).toBe('unsure');
    expect(answerTopic('time', record({ games: games(200) })).verdict).toBe('few');
  });
});

describe('answers from the moves', () => {
  /** Forty games of 30 turns: `wrong` of every 30 are mistakes, and so are `there` of 10 more in the kind asked about. */
  const looked = (wrong: number, there: number, kind: Partial<Turn>, score = 0.5): LookedGame[] => Array.from({ length: 40 }, () => ({
    at: 0,
    score,
    ideas: [],
    turns: [
      ...Array.from({ length: 30 }, (_, i) => turn({ loss: i < wrong ? 0.3 : 0 })),
      ...Array.from({ length: 10 }, (_, i) => turn({ ...kind, loss: i < there ? 0.3 : 0 })),
    ],
  }));

  it('sees a Player who goes wrong in the opening much more than others', () => {
    // At 1500 the first ten moves have about four in ten of the mistakes of the rest.
    expect(answerTopic('opening-moves', record({ looked: looked(3, 0, { ply: 10 }) })).verdict).toBe('less');
    expect(answerTopic('opening-moves', record({ looked: looked(3, 2, { ply: 10 }) }))).toMatchObject({ verdict: 'more' });
  });
  it('compares won games with what others score from there', () => {
    const won = (score: number) => looked(3, 0, { before: 0.8 }, score);
    expect(answerTopic('won-games', record({ looked: won(0.5) }))).toMatchObject({ verdict: 'more' });
    expect(answerTopic('won-games', record({ looked: won(0.5) })).because[0]).toBe('In 40 games slower than bullet you were winning but it wasn’t over yet, and you scored 50% in them. Players of your strength score 80% from there.');
    expect(words(answerTopic('won-games', record({ looked: won(0.5).map((g, i) => ({ ...g, onTime: i < 15 })) })))).toContain('from there. Of the 40 you didn’t win, 15 were lost on time.');
    // Somebody who mostly plays bullet was told of the 3 in 31 that got away in slower games, and not of 29 in 103.
    expect(answerTopic('won-games', record({ looked: won(1), bullet: [...won(1).slice(0, 3), ...won(0).slice(0, 2)] }))).toMatchObject({ verdict: 'less', because: [expect.stringMatching(/from there\.$/), expect.stringContaining('In bullet you won 3 of the 5 you were winning.')] });
    expect(answerTopic('won-games', record({ looked: won(1) })).verdict).toBe('less');
    expect(answerTopic('won-games', record({ looked: won(1).slice(0, 4) })).verdict).toBe('few');
  });
  it('counts what was left to be taken against players of the same rating', () => {
    const leaves = (n: number) => looked(3, n, {}).map((g) => ({ ...g, turns: g.turns.map((t, i) => ({ ...t, left: i >= 30 && t.loss > 0 ? 'moved' as const : undefined })) }));
    const typical = answerTopic('taken', record({ looked: leaves(1).map((g, i) => (i % 2 ? g : { ...g, turns: g.turns.map((t) => ({ ...t, left: undefined })) })) }));
    // It can cost them the most all the same, and then both are said: 'good at' and 'work on this' read like a mistake of the app's.
    expect(typical).toMatchObject({ verdict: 'less', costs: expect.stringMatching(/^You already leave less to be taken than most players of your strength\. Even so, it is \d+% of all that your mistakes cost you\./) });
    expect(answerTopic('taken', record({ looked: leaves(3) }))).toMatchObject({ verdict: 'more', costs: expect.stringMatching(/^What you leave to be taken is/) });
    expect(answerTopic('taken', record({ looked: leaves(3), rating: 1000 })).because[0]).toBe('In 40 games you left a piece or pawn to be taken 120 times, taken or not: 3.0 in every 40 moves while the game was open. Players of your strength do it 2.4 times.');
    // Below 1000 it rises faster, down to 400 (docs/research/low-ratings.md).
    const beginner = answerTopic('taken', record({ looked: leaves(3), rating: 500 }));
    expect(beginner).toMatchObject({ verdict: 'less' });
    expect(beginner.because[0]).toContain('Players of your strength do it 5.7 times.');
    expect(answerTopic('taken', record({ looked: leaves(3), rating: 200 })).because[0]).toContain('do it 6.7 times.');
  });
  it('sets a goal: what players a little higher do in games as long', () => {
    const goal = (inTen: number) => answerTopic('taken', record({
      looked: looked(3, 0, {}).map((g, i) => ({ ...g, turns: g.turns.map((t, k) => (k < (i % 10 < inTen % 10 ? 1 : 0) + Math.floor(inTen / 10) ? { ...t, left: 'moved' as const } : t)) })),
      above: [{ points: 200, rating: 1700 }, { points: 400, rating: 1900 }],
    })).goal;
    expect(goal(20)).toEqual({ own: 'In 10 games you leave something to be taken 20 times.', above: 'Players 200 points higher: 12 times in 10 games.' });
    // As good as those: the next ones.
    expect(goal(12)).toEqual({ own: 'In 10 games you leave something to be taken 12 times.', above: 'Players 400 points higher: 10 times in 10 games.' });
    // Hardly fewer is no goal.
    expect(goal(11)).toEqual({ own: 'In 10 games you leave something to be taken 11 times.' });
    expect(goal(5)).toEqual({ own: 'In 10 games you leave something to be taken 5 times.', above: 'You leave as few as players 400 points higher.' });
  });
  it('says what players 200 points higher do, whoever the goal names, and nothing where nobody was measured', () => {
    const of = (rating: number, games = 40) => nextLevel(record({ looked: looked(3, 0, {}).slice(0, games), rating, above: [{ points: 200, rating: rating + 200 }, { points: 400, rating: rating + 400 }] }));
    expect(of(1500)).toMatch(/^Players 200 points higher leave something to be taken 12 times in 10 games, and players of the Player's strength 15 \(it can happen several times in one game\)\. Once they are winning they score 84%, and players of the Player's strength 80%\./);
    expect(of(2100)).toBeUndefined();
    expect(of(1500, 9)).toBeUndefined();
    expect(nextLevel(record({ looked: looked(3, 0, {}) }))).toBeUndefined();
  });
  it('counts the games begun soon after a loss and late in a sitting, and says how little it matters to anybody', () => {
    const minutes = (of: number[]) => games(of.length, (i) => ({ score: i % 2 })).map((g, i) => ({ ...g, at: of[i]! * 60_000 }));
    // Twenty games ten minutes apart, newest first: lost, won, lost, won. Ten follow a loss, and all of those are won.
    const oneEvening = playingOn(minutes(Array.from({ length: 20 }, (_, i) => i * 10)).toReversed());
    expect(oneEvening).toMatch(/in games begun within an hour of a loss they scored 100% \(10 games, 48% expected/);
    expect(oneEvening).toMatch(/from the sixth game of a sitting on they scored 53% \(15 games, \d+% expected/);
    expect(playingOn(minutes(Array.from({ length: 20 }, (_, i) => i * 90)))).toMatch(/^Playing on after a loss, and long sittings: Of 38,849 players/);
    expect(playingOn(minutes([1, 2, 3]))).toBeUndefined();
  });
  it('says how the pieces came to be left, and which way is the Player’s own', () => {
    const left = (already: number, moved: number) => answerTopic('taken', record({ looked: looked(3, 0, {}).map((g, i) => ({ ...g, turns: g.turns.map((t) => (t.loss ? { ...t, left: i < already ? 'already' as const : i < already + moved ? 'moved' as const : 'uncovered' as const } : t)) })) }));
    // Three each game. As many moved there as could be taken already is what others do, near enough.
    expect(left(20, 15)).toMatchObject({ costs: 'What you leave to be taken is 100% of all that your mistakes cost you.', because: [expect.any(String), '60 could be taken before your move too, 45 you moved to where they could be taken, and 15 your move left without cover.'] });
    expect(left(20, 15).mostly).toBeUndefined();
    expect(left(35, 5)).toMatchObject({ mostly: 'already', costs: expect.stringMatching(/ More often than with other players, it could be taken before your move too\.$/) });
    expect(left(5, 35)).toMatchObject({ mostly: 'moved' });
  });
  it('needs only what it counts', () => {
    const few = (n: number, ...turns: Partial<Turn>[]) => record({ looked: Array.from({ length: n }, () => ({ at: 0, score: 0.5, ideas: [], turns: turns.map(turn) })) });
    // Games without a mistake can be counted: only the games are asked for.
    expect(answerTopic('taken', few(9, { ply: 1 }, { ply: 3 })).verdict).toBe('few');
    expect(answerTopic('taken', few(10, { ply: 1 }, { ply: 3 })).verdict).not.toBe('few');
    // Ten games with ten mistakes, and nothing after move 10 to compare them with.
    expect(answerTopic('opening-moves', few(10, { ply: 1, loss: 0.3 }, { ply: 3 })).verdict).toBe('few');
  });
  it('counts free pieces and mates against players of the same rating', () => {
    const chances = (took: number, missed: number, idea: 'mate' | 'free-piece' = 'free-piece') => record({ looked: [{ at: 0, score: 1, turns: [], ideas: Array.from({ length: took + missed }, (_, i) => ({ ply: i, idea, did: i < took ? 'took' as const : 'missed' as const })) }] });
    expect(answerTopic('free', chances(15, 4)).verdict).toBe('few');
    // At 1500 people take 83 in 100.
    expect(answerTopic('free', chances(130, 70))).toEqual({ verdict: 'more', because: ['You could simply take a piece 200 times, trades left out, and you did 130 times (65%). Players of your strength do in 83%.'] });
    expect(answerTopic('free', chances(298, 2)).verdict).toBe('less');
    // One more miss than usual in 20 says nothing.
    expect(answerTopic('free', chances(16, 4)).verdict).toBe('unsure');
    expect(answerTopic('mates', chances(40, 40, 'mate'))).toEqual({ verdict: 'more', because: ['You had a mate in one or two moves 80 times and played one 40 times (50%). Players of your strength do in 74%.'] });
  });
  it('still says a strength it said, until the games make it a coin toss', () => {
    const mates = (missed: number, n: number): LookedGame[] => Array.from({ length: n }, (_, i) => ({ at: 0, score: 1, turns: [], ideas: [{ ply: 1, idea: 'mate', did: i < missed ? 'missed' : 'took' }] }));
    const verdict = (...newestFirst: LookedGame[][]) => answerTopic('mates', record({ looked: newestFirst.flat() })).verdict;
    const [strong, worse] = [mates(4, 75), mates(11, 25)];
    expect(verdict(strong)).toBe('less');
    expect(verdict(worse, strong)).toBe('less');
    // The same games the other way round never said it.
    expect(verdict(strong, worse)).toBe('unsure');
    expect(verdict(mates(17, 25), strong)).toBe('unsure');
  });
  it('leaves decided positions out of the rates', () => {
    const decided = looked(0, 9, { before: -0.8 });
    expect(answerTopic('opening-moves', record({ looked: decided })).verdict).toBe('few');
  });
});

describe('whether the Player changed', () => {
  /** Games a day apart, newest first, in which `left(i)` of ten moves leave something to be taken. */
  const games = (n: number, left: (i: number) => number): LookedGame[] => Array.from({ length: n }, (_, i) => ({
    at: Date.UTC(2026, 11, 27) - i * 86_400_000, score: 0.5, ideas: [], turns: Array.from({ length: 10 }, (_, t) => turn({ left: t < left(i) ? 'moved' : undefined })),
  }));
  const often = (i: number) => Number(i % 2 === 0);
  const seldom = (i: number) => Number(i % 4 === 0);

  it('says what got better and what got worse, with the numbers then and now', () => {
    expect(changeIn('taken', games(300, (i) => (i < 150 ? seldom(i) : often(i))))).toEqual({ better: true, says: 'In your last 150 games slower than bullet you left something to be taken 1.0 times in every 40 moves while the game was open. In the 150 up to July 2026 it was 2.0.' });
    expect(changeIn('taken', games(300, (i) => (i < 150 ? often(i) : seldom(i))))).toMatchObject({ better: false });
  });
  it('says nothing where nothing changed, or luck could be all of it, or there are too few games', () => {
    expect(changeIn('taken', games(400, often))).toBeNull();
    expect(changeIn('taken', games(300, (i) => (i < 150 && i % 10 === 0 ? 0 : often(i))))).toBeNull();
    expect(changeIn('taken', games(299, (i) => (i < 150 ? seldom(i) : often(i))))).toBeNull();
    expect(changeIn('taken', games(300, () => 0))).toBeNull();
    expect(changeIn('won-games', games(300, often))).toBeNull();
  });
});

it('says every trait in short, whole sentences', () => {
  const all = record({
    games: games(200, (i) => ({ opponent: 1400 + (i % 5) * 60, ranOut: i % 9 ? 'nobody' : 'own', left: { own: 0.5, theirs: 0.6 } })),
    looked: Array.from({ length: 40 }, (_, g) => ({ at: 0, score: g % 2, ideas: Array.from({ length: 4 }, (_, i) => ({ ply: i, idea: i % 2 ? 'mate' as const : 'free-piece' as const, did: (g + i) % 5 ? 'took' as const : 'missed' as const })), turns: Array.from({ length: 40 }, (_, i) => turn({ ply: i * 2, before: ((i + g) % 9) / 5 - 0.8, loss: (i + g) % 8 ? 0 : 0.3 })) })),
  });
  for (const topic of PLAY_TOPICS) {
    const a = answerTopic(topic, all);
    expect(a.verdict, topic).not.toBe('few');
    expect(words(a), topic).not.toMatch(/NaN|undefined|Infinity| {2}|\.\./);
    expect(a.because.at(-1), topic).toMatch(/[.]$/);
  }
});

describe('the games behind a number', () => {
  const game = (change: Partial<LookedGame>): LookedGame => ({ at: 0, score: 0, turns: [], ideas: [], ...change });
  it('are only those it counts, newest first, one move each', () => {
    const left = (ply: number, loss: number, kind: Turn['left'], before = 0) => turn({ ply, loss, before, left: kind });
    const looked = [
      game({ turns: [left(11, 0.3, 'moved'), left(21, 0.5, 'already')] }),
      game({ turns: [left(13, 0.4, 'moved', -0.8)] }), // Decided already, and not counted.
      game({ turns: [left(15, 0.4, 'moved')] }),
    ];
    expect(gamesBehind('taken', { games: [], looked })).toEqual([{ game: looked[0], ply: 21 }, { game: looked[2], ply: 15 }]);
    expect(gamesBehind('taken', { games: [], looked }, 'moved').map((b) => b.ply)).toEqual([11, 15]);
  });
  it('leave out a move whose mistake was a missed chance, whatever else it left', () => {
    const missed = game({ turns: [turn({ ply: 30, loss: 0.5, left: 'already' }), turn({ ply: 40, loss: 0.3, left: 'already' })], ideas: [{ ply: 30, idea: 'free-piece', did: 'missed' }] });
    expect(gamesBehind('taken', { games: [], looked: [missed] })).toEqual([{ game: missed, ply: 40 }]);
  });
  it('are as many as the number says', () => {
    const played = games(60, (i) => ({ ranOut: i % 4 ? 'nobody' : i % 8 ? 'theirs' : 'own' }));
    const time = gamesBehind('time', { games: played, looked: [] });
    expect(words(answerTopic('time', record({ games: played })))).toContain(`your time ran out ${time.length} times`);
    const looked = Array.from({ length: 60 }, (_, i) => game({ score: i % 3 ? 1 : 0, turns: [turn({ ply: 9, before: 0.8, loss: i ? 0 : 0.5 }), turn({ ply: 11, before: 0.75 }), turn({ ply: 13, before: 0 })], ...(i % 5 ? {} : { gaveUp: 'own' as const }), ideas: [{ ply: 7, idea: 'mate', did: i % 2 ? 'missed' : 'took' }] }));
    const of = (topic: 'resigning' | 'won-games' | 'mates') => gamesBehind(topic, { games: [], looked });
    const says = (topic: 'resigning' | 'won-games' | 'mates') => words(answerTopic(topic, record({ looked })));
    expect(says('resigning')).toContain(`you resigned ${of('resigning').length} times`);
    expect(says('won-games')).toContain(`you scored ${Math.round(100 * (1 - of('won-games').length / 60))}%`);
    expect(says('mates')).toContain(`60 times and played one ${60 - of('mates').length} times`);
    // At the mistake that let the win go, or where it was last there.
    expect(of('won-games').slice(0, 2).map((b) => b.ply)).toEqual([9, 11]);
  });
});
