import { describe, expect, it } from 'vitest';
import { answerTopic, expectedScore, inOrder, judge, PLAY_TOPICS, seenGap, type LookedGame, type PlayedGame, type PlayRecord, type Turn } from '../src/play-questions.ts';

const HOUR = 3_600_000;
const START = Date.UTC(2026, 0, 1, 18);

/** Games a day apart between equals, won, drawn and lost in turn, each changed by `with`. */
function games(n: number, change: (i: number) => Partial<PlayedGame> = () => ({})): PlayedGame[] {
  return Array.from({ length: n }, (_, i) => ({
    at: START + i * 24 * HOUR, white: i % 2 === 0, score: [1, 0.5, 0, 0.5][(i >> 1) % 4]!, rating: 1500, opponent: 1500, moves: 30,
    opening: 'Italian Game', pool: 'lichess blitz', ...change(i),
  }));
}
const turn = (change: Partial<Turn> = {}): Turn => ({ ply: 30, before: 0, loss: 0, theirs: 0, mine: 0, material: 60, left: false, ...change });
const record = (change: Partial<PlayRecord> = {}): PlayRecord => ({
  games: [], looked: [], rating: 1500, hour: (at) => new Date(at).getUTCHours(), ...change,
});
const words = (a: { answer: string; because: string[] }) => [a.answer, ...a.because].join(' ');

describe('what a difference is worth', () => {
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
  it('doesn’t call a bad run as Black a weakness', () => {
    // Black: 3 points of 10; White: 6 of 10.
    const a = answerTopic('black', record({ games: games(20, (i) => ({ score: i % 2 ? (i < 6 ? 1 : 0) : i < 12 ? 1 : 0 })) }));
    expect(a.verdict).toBe('no');
    expect(a.because[0]).toBe('You scored 30% as Black (10 games). Going by the ratings and your other games, it would be 57%.');
    expect(a.because[1]).toMatch(/^Luck alone gives a gap that size about \d times? in 10\./);
  });
  it('counts losing to stronger players as the ratings do', () => {
    const a = answerTopic('stronger', record({ games: games(60, (i) => (i % 3 ? {} : { opponent: 1900, score: i % 10 ? 0 : 1 })) }));
    expect(a).toMatchObject({ verdict: 'no', answer: 'No. You lose more, but only as often as the ratings say.' });
  });
  it('finds real trouble in long games', () => {
    const a = answerTopic('long-games', record({ games: games(300, (i) => (i % 2 ? { moves: 60, score: i % 10 === 1 ? 1 : 0 } : { score: i % 10 ? 1 : 0 })) }));
    expect(a).toMatchObject({ verdict: 'more', answer: 'Yes, worse than in short ones.' });
  });
  it('knows which games followed a loss, and which were late in a sitting', () => {
    // Every evening eight games, half an hour apart.
    const evening = games(80, (i) => ({ at: START + Math.floor(i / 8) * 24 * HOUR + (i % 8) * HOUR / 2, score: i % 2 }));
    expect(answerTopic('sitting', record({ games: evening })).because[0]).toContain('(30 games)');
    // Losses are games 0, 2, 4 and 6 of an evening; each is followed by one within the hour.
    expect(answerTopic('after-loss', record({ games: evening })).because[0]).toContain('(40 games)');
    // Without a time of day the record can't say.
    expect(answerTopic('after-loss', record({ games: evening.map((g) => ({ ...g, at: null })) })).verdict).toBe('few');
  });
  it('compares ratings of one time control only, and calls a small rise what it is', () => {
    const rise = (by: number) => games(60, (i) => ({ rating: 1500 + (by * i) / 60, pool: 'lichess blitz' }));
    expect(answerTopic('improving', record({ games: rise(40) })).answer).toBe('About the same so far.');
    expect(answerTopic('improving', record({ games: rise(240) })).answer).toBe('Yes, you are.');
    expect(answerTopic('improving', record({ games: rise(-240) })).answer).toBe('Not at the moment.');
    // Two sites' numbers aren't one rating going up.
    const two = games(60, (i) => (i < 30 ? { rating: 1200, pool: 'chesscom blitz' } : { rating: 1600 }));
    expect(answerTopic('improving', record({ games: two })).verdict).toBe('few');
  });
  it('names no opening from ten lucky games', () => {
    const a = answerTopic('openings', record({ games: games(40, (i) => (i < 20 ? { opening: 'London System: Main Line', white: true, score: i < 16 ? 1 : 0 } : {})) }));
    expect(a).toMatchObject({ verdict: 'no', answer: 'None of them makes a real difference.' });
    expect(a.because[0]).toContain('London System as White: 80% in 20 games');
  });
});

describe('a gap that is more than luck', () => {
  it('is said to be there, and expected to go', () => {
    const a = answerTopic('black', record({ games: games(20, (i) => ({ score: i % 2 ? 0 : 1 })) }));
    expect(a).toMatchObject({ verdict: 'no', answer: 'It looks that way so far, but it probably isn’t so.' });
    expect(a.because.at(-1)).toMatch(/^Luck alone seldom gives a gap that size\..*Expect most of this gap to go with more games\.$/);
  });
});

describe('answers from the moves', () => {
  /** Forty games of 30 turns: `wrong` of every 30 are mistakes, and so are `there` of 10 more in the kind asked about. */
  const looked = (wrong: number, there: number, kind: Partial<Turn>, score = 0.5): LookedGame[] => Array.from({ length: 40 }, () => ({
    score,
    turns: [
      ...Array.from({ length: 30 }, (_, i) => turn({ loss: i < wrong ? 0.3 : 0 })),
      ...Array.from({ length: 10 }, (_, i) => turn({ ...kind, loss: i < there ? 0.3 : 0 })),
    ],
  }));

  it('compares endgames with what players of that strength do', () => {
    // As often as elsewhere, or a little more, is typical; three times as often isn't.
    expect(answerTopic('endgames', record({ looked: looked(3, 1, { material: 20 }) })).verdict).toBe('no');
    const bad = answerTopic('endgames', record({ looked: looked(3, 4, { material: 20 }) }));
    expect(bad.because[0]).toBe('You went wrong on 160 of 400 moves in endgames (40%). For a player of your strength, going by the rest of your moves, it would be 9%.');
  });
  it('sees a Player who goes wrong in the opening much more than others', () => {
    // At 1500 the first ten moves have about four in ten of the mistakes of the rest.
    expect(answerTopic('opening-moves', record({ looked: looked(3, 0, { ply: 10 }) })).verdict).toBe('less');
    expect(answerTopic('opening-moves', record({ looked: looked(3, 2, { ply: 10 }) }))).toMatchObject({ verdict: 'more', answer: 'Yes, more than most.' });
  });
  it('compares won games with what others score from there', () => {
    const won = (score: number) => looked(3, 0, { before: 0.8 }, score);
    expect(answerTopic('won-games', record({ looked: won(0.5) }))).toMatchObject({ verdict: 'more', answer: 'Yes, more than most.' });
    expect(answerTopic('won-games', record({ looked: won(0.5) })).because[0]).toBe('You were winning at some point in 40 games and scored 50% in them. Players of your strength score 80% from there.');
    expect(answerTopic('won-games', record({ looked: won(1) })).verdict).toBe('less');
    expect(answerTopic('won-games', record({ looked: won(1).slice(0, 4) })).verdict).toBe('few');
  });
  it('says where mistakes come, and that it is the same for everyone', () => {
    const a = answerTopic('when', record({ looked: looked(3, 1, { material: 20 }) }));
    expect(a).toMatchObject({ verdict: 'no', answer: 'Mostly in the middlegame, like everyone’s.' });
    expect(a.because[0]).toBe('Of your 160 mistakes, 0 came in the first 10 moves, 120 in the middlegame and 40 in the endgame.');
  });
  it('counts what was left to be taken against players of the same rating', () => {
    const leaves = (n: number) => looked(3, n, {}).map((g) => ({ ...g, turns: g.turns.map((t, i) => ({ ...t, left: i >= 30 && t.loss > 0 })) }));
    const typical = answerTopic('taken', record({ looked: leaves(1).map((g, i) => (i % 2 ? g : { ...g, turns: g.turns.map((t) => ({ ...t, left: false })) })) }));
    expect(typical).toMatchObject({ verdict: 'less' });
    expect(answerTopic('taken', record({ looked: leaves(3) }))).toMatchObject({ verdict: 'more', answer: 'Yes, more than most.' });
    expect(answerTopic('taken', record({ looked: leaves(3), rating: 1000 })).because[0]).toBe('In 40 games you left something to be taken 120 times: 3.0 in every 40 moves. Players of your strength do it 2.4 times.');
    // Below 1000 it rises faster, down to 400 (docs/research/low-ratings.md).
    const beginner = answerTopic('taken', record({ looked: leaves(3), rating: 500 }));
    expect(beginner).toMatchObject({ verdict: 'less', answer: 'No, less than most.' });
    expect(beginner.because[0]).toContain('Players of your strength do it 5.7 times.');
    expect(answerTopic('taken', record({ looked: leaves(3), rating: 200 })).because[0]).toContain('do it 6.7 times.');
  });
  it('leaves decided positions out of the rates', () => {
    const decided = looked(3, 9, { before: -0.8, material: 20 });
    expect(answerTopic('endgames', record({ looked: decided })).verdict).toBe('few');
  });
});

it('answers every question in short, whole sentences', () => {
  const all = record({
    games: games(200, (i) => ({ opponent: 1400 + (i % 5) * 60, moves: 20 + (i % 40), at: START + Math.floor(i / 8) * 20 * HOUR + (i % 8) * HOUR / 2 })),
    looked: Array.from({ length: 40 }, (_, g) => ({ score: g % 2, turns: Array.from({ length: 40 }, (_, i) => turn({ ply: i * 2, before: ((i + g) % 9) / 5 - 0.8, loss: (i + g) % 8 ? 0 : 0.3, theirs: i % 4 ? 0 : 0.3, mine: i % 5 ? 0 : 0.3, material: 78 - i * 2 })) })),
  });
  for (const topic of PLAY_TOPICS) {
    const a = answerTopic(topic, all);
    expect(a.verdict, topic).not.toBe('few');
    expect(a.answer.length, topic).toBeLessThan(70);
    expect(words(a), topic).not.toMatch(/NaN|undefined|Infinity| {2}|\.\./);
    expect(a.because.at(-1), topic).toMatch(/[.]$/);
  }
});

it('offers first what the games answer with a difference, then whether the Player is improving', () => {
  const unlucky = record({ games: games(300, (i) => ({ white: i % 4 < 2, ...(i % 2 ? { moves: 60, score: i % 10 === 1 ? 1 : 0 } : { score: i % 10 ? 1 : 0 }) })) });
  const order = inOrder(unlucky);
  expect(order.slice(0, 2)).toEqual(['long-games', 'improving']);
  // Questions about the moves wait for the Engine, so they come last, in their usual order.
  expect(order.indexOf('won-games')).toBeGreaterThan(order.indexOf('openings'));
  expect([...order].sort()).toEqual([...PLAY_TOPICS].sort());
});
