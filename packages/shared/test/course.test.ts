// Which Lesson the app suggests next: nothing is locked, the suggestion only orders what
// to do first. Each rule of suggestNext, on a small made-up catalogue in course order.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { canSkip, decisionsMade, HABITS, suggestNext, yoursSays, type CatalogueItem } from '../src/content/course.ts';
import { decisionAfter } from '../src/content/lessons.ts';
import type { LessonProgress, PlayerLevel } from '../src/protocol.ts';

/** A catalogue entry with only what the suggestion reads set. */
function lesson(id: string, level: CatalogueItem['level'], priorKnowledge: string[] = []): CatalogueItem {
  return { id, name: id, kind: 'theme', track: 'themes', level, side: 'white', goal: '', priorKnowledge, decisions: 5 };
}

/**
 * In course order: two beginner Lessons, the second building on the first; a beginner Lesson that
 * builds on a later one; then two intermediate Lessons, one building on a beginner Lesson and one
 * on the other intermediate Lesson.
 */
const CATALOGUE = [
  lesson('forks', 'beginner'),
  lesson('pins', 'beginner', ['forks']),
  lesson('skewers', 'beginner', ['mate']),
  lesson('mate', 'beginner'),
  lesson('double-attack', 'intermediate', ['forks']),
  lesson('overloading', 'intermediate', ['double-attack']),
];

const done = (lessonId: string, updatedAt = '2026-10-01T10:00:00.000Z'): LessonProgress => ({ lessonId, step: 5, completed: true, updatedAt });
const started = (lessonId: string, step: number, updatedAt = '2026-10-01T10:00:00.000Z'): LessonProgress => ({ lessonId, step, completed: false, updatedAt });
const suggest = (progress: LessonProgress[], level: PlayerLevel = 'beginner') => {
  const s = suggestNext(CATALOGUE, progress, level);
  return s && { id: s.lesson.id, why: s.why };
};

describe('suggestNext', () => {
  it('starts a new beginner at the first Lesson in the course order', () => {
    expect(suggest([])).toEqual({ id: 'forks', why: 'first' });
  });

  it('suggests nothing once every Lesson is finished, at any level', () => {
    const all = CATALOGUE.map((l) => done(l.id));
    for (const level of ['beginner', 'casual', 'club'] as const) expect(suggest(all, level)).toBeUndefined();
  });

  it('suggests the Lesson the Player started and has not finished, before any other', () => {
    expect(suggest([done('forks'), started('mate', 2)])).toEqual({ id: 'mate', why: 'unfinished' });
    // Even one below the Player's level: they chose to start it.
    expect(suggest([started('pins', 1)], 'club')).toEqual({ id: 'pins', why: 'unfinished' });
  });

  it('of two unfinished Lessons, suggests the one worked on most recently', () => {
    const progress = [started('forks', 1, '2026-10-02T09:00:00.000Z'), started('mate', 3, '2026-10-01T09:00:00.000Z')];
    expect(suggest(progress)).toEqual({ id: 'forks', why: 'unfinished' });
    progress[1] = started('mate', 3, '2026-10-03T09:00:00.000Z');
    expect(suggest(progress)).toEqual({ id: 'mate', why: 'unfinished' });
  });

  it('does not count a Lesson opened with no decision played, or one no longer in the catalogue, as unfinished', () => {
    expect(suggest([started('mate', 0)])).toEqual({ id: 'forks', why: 'first' });
    expect(suggest([started('gone', 4)])).toEqual({ id: 'forks', why: 'first' });
    // A finished Lesson gone from the catalogue counts for nothing either: the Player has finished none of these.
    expect(suggest([done('gone')])).toEqual({ id: 'forks', why: 'first' });
  });

  it('says a Lesson is ready once the Player has finished every Lesson it builds on', () => {
    expect(suggest([done('forks')])).toEqual({ id: 'pins', why: 'ready' });
  });

  it('skips a Lesson whose prior knowledge is not finished, and comes back to it once it is', () => {
    // Skewers builds on Mate, which comes later in the course order and builds on nothing: next in order.
    const progress = [done('forks'), done('pins')];
    expect(suggest(progress)).toEqual({ id: 'mate', why: 'next' });
    progress.push(done('mate'));
    expect(suggest(progress)).toEqual({ id: 'skewers', why: 'ready' });
  });

  it('starts a casual or club Player at the first intermediate Lesson, with the beginner Lessons it builds on counted as known', () => {
    for (const level of ['casual', 'club'] as const) {
      expect(suggest([], level)).toEqual({ id: 'double-attack', why: 'first' });
      expect(suggest([done('double-attack')], level)).toEqual({ id: 'overloading', why: 'ready' });
    }
  });

  it('sends a casual or club Player through the habits first, whatever the level of those Lessons', () => {
    const catalogue = [...CATALOGUE.slice(0, 1), lesson('threats', 'beginner', ['forks']), lesson('blunder-check', 'beginner', ['threats']), ...CATALOGUE.slice(1)];
    const next = (progress: LessonProgress[], level: PlayerLevel) => suggestNext(catalogue, progress, level)?.lesson.id;
    for (const level of ['casual', 'club'] as const) {
      expect(next([], level)).toBe('threats');
      expect(next([done('threats')], level)).toBe('blunder-check');
      expect(next([done('threats'), done('blunder-check')], level)).toBe('double-attack');
      expect(canSkip(lesson('threats', 'beginner'), level)).toBe(false);
      expect(canSkip(lesson('forks', 'beginner'), level)).toBe(true);
    }
    // A beginner meets them in the course order.
    expect(next([], 'beginner')).toBe('forks');
  });

  it('every habit is a Lesson of the course', () => {
    const ids = (JSON.parse(readFileSync(new URL('../../../data/lessons/index.json', import.meta.url), 'utf8')) as CatalogueItem[]).map((l) => l.id);
    for (const id of HABITS) expect(ids).toContain(id);
  });

  it('does not call a Lesson ready when some of what it builds on is only known from the Player’s level', () => {
    // A casual Player who has done a beginner Lesson by choice: Double attack builds on Forks, which they have not done.
    expect(suggest([done('mate')], 'casual')).toEqual({ id: 'double-attack', why: 'next' });
  });

  it('counts a beginner Lesson in the prior knowledge as known for a casual Player, so the Lesson built on it comes first', () => {
    // iA builds on iB, which builds only on a beginner Lesson: iB is ready, iA is not.
    const catalogue = [lesson('b1', 'beginner'), lesson('iA', 'intermediate', ['iB']), lesson('iB', 'intermediate', ['b1'])];
    expect(suggestNext(catalogue, [], 'casual')).toMatchObject({ lesson: { id: 'iB' }, why: 'first' });
  });

  it('when no Lesson at a casual Player’s level is ready, still suggests one at their level, not a beginner one', () => {
    const circle = [lesson('b1', 'beginner'), lesson('i1', 'intermediate', ['i2']), lesson('i2', 'intermediate', ['i1'])];
    expect(suggestNext(circle, [], 'casual')).toMatchObject({ lesson: { id: 'i1' }, why: 'first' });
  });

  it('once a casual Player has finished the intermediate Lessons, suggests the beginner ones they skipped', () => {
    expect(suggest([done('double-attack'), done('overloading')], 'casual')).toEqual({ id: 'forks', why: 'next' });
  });

  it('when no Lesson has its prior knowledge finished, still suggests the first one not finished', () => {
    // Prior knowledge going round in a circle: the data check refuses it, and the suggestion still offers a Lesson.
    const circle = [lesson('a', 'beginner', ['b']), lesson('b', 'beginner', ['a'])];
    expect(suggestNext(circle, [], 'beginner')).toMatchObject({ lesson: { id: 'a' }, why: 'first' });
  });

  it('treats prior knowledge that names no Lesson in the catalogue as known', () => {
    const catalogue = [lesson('a', 'beginner'), lesson('b', 'beginner', ['removed']), lesson('c', 'beginner')];
    expect(suggestNext(catalogue, [done('a')], 'beginner')).toMatchObject({ lesson: { id: 'b' }, why: 'next' });
  });

  it('suggests nothing from an empty catalogue', () => {
    expect(suggestNext([], [started('forks', 2)], 'beginner')).toBeUndefined();
  });
});

describe('suggestNext, by what is known of the Player', () => {
  const COURSE = JSON.parse(readFileSync(new URL('../../../data/lessons/index.json', import.meta.url), 'utf8')) as CatalogueItem[];
  const french = { lessonId: 'french-defence', games: 54, of: 100 };
  const scotch = { lessonId: 'scotch-game', games: 28, of: 100 };
  const next = (known: Parameters<typeof suggestNext>[3], progress: LessonProgress[] = [], level: PlayerLevel = 'beginner') => {
    const s = suggestNext(COURSE, progress, level, known);
    return s && [s.lesson.id, s.why];
  };

  it('offers the opening they play most, then their next one, then the habits', () => {
    const known = { rating: 1290, openings: [french, scotch] };
    expect(next(known)).toEqual(['french-defence', 'yours']);
    expect(next(known, [done('french-defence')])).toEqual(['scotch-game', 'yours']);
    expect(next(known, [done('french-defence'), done('scotch-game')])).toEqual(['threats', 'habit']);
    expect(next(known, [started('pins', 2)])).toEqual(['pins', 'unfinished']);
  });

  it('keeps a new Player on the first Lessons, whatever they play', () => {
    const known = { rating: 1100, openings: [french] };
    expect(next(known)).toEqual(['attack-and-defend', 'first']);
    const basics = ['attack-and-defend', 'check', 'mate-in-one', 'piece-values'].map((id) => done(id));
    expect(next(known, basics)).toEqual(['opening-principles', 'next']);
  });

  it('puts a mate their last such game lacked before all that, also for a new Player, until its Lesson is done', () => {
    const known = { rating: 700, openings: [french], mates: [{ lessonId: 'queen-mate', trouble: 'You had a queen against a lone king, and it ended in stalemate, a draw.' }] };
    expect(next(known)).toEqual(['queen-mate', 'yours']);
    expect(next(known, [done('queen-mate')])).toEqual(['attack-and-defend', 'next']);
    expect(yoursSays({ id: 'queen-mate', side: 'white' }, known)).toBe('From your last game that came to this: you had a queen against a lone king, and it ended in stalemate, a draw.');
  });

  it('starts somebody past the first Lessons at a habit, with too few games to know their openings', () => {
    expect(next({ rating: 1200 })).toEqual(['threats', 'habit']);
  });

  it('goes on with the habits after one of them, not back to the first Lessons', () => {
    const weak = { rating: 700, openings: [french] };
    expect(next(weak, [done('blunder-check')])).toEqual(['threats', 'habit']);
    expect(next(weak, [done('blunder-check'), done('threats')])).toEqual(['checks-captures-threats', 'habit']);
    expect(next(weak, [...HABITS].map((id) => done(id)))).toEqual(['opening-principles', 'next']);
  });

  it('leaves openings they don’t play until everything else at their level is done', () => {
    const rest = COURSE.filter((l) => !l.opening && l.level === 'beginner').map((l) => l.id);
    const seen: string[] = [];
    for (let i = 0; i < rest.length; i++) {
      const s = suggestNext(COURSE, seen.map((id) => done(id)), 'beginner', { rating: 800, openings: [] })!;
      expect(s.lesson.opening).toBeUndefined();
      seen.push(s.lesson.id);
    }
    // Without games the course order stands.
    expect(suggestNext(COURSE, rest.slice(0, 13).map((id) => done(id)), 'beginner')!.lesson.id).toBe('italian-game');
  });

  it('says why in the Player’s own numbers, and names only their own move', () => {
    expect(yoursSays({ id: 'french-defence', side: 'black' }, { openings: [{ ...french, instead: { move: '2… b6', games: 25 } }] })).toBe('54 of your last 100 games as Black began this way. In 25 of them you chose 2… b6, where this Lesson plays another move.');
  });
});

describe('the decision after a move in a Lesson', () => {
  // Three parts: two decisions, then three, then one.
  const list = [0, 0, 1, 1, 1, 2].map((partIndex) => ({ partIndex }));

  it('is the next one', () => {
    expect([0, 1, 2, 3, 4, 5].map((s) => decisionAfter(list, s, false))).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it('is the next part’s first after a checkmate, which makes the rest of its part needless, and the end after the last part', () => {
    expect([0, 1, 2, 3, 4, 5].map((s) => decisionAfter(list, s, true))).toEqual([2, 2, 5, 5, 5, 6]);
  });
});

describe('decisions made, for "3 of 7 decisions"', () => {
  it('counts the decisions made so far', () => {
    expect(decisionsMade(0, 7)).toBe(0);
    expect(decisionsMade(3, 7)).toBe(3);
    expect(decisionsMade(6, 7)).toBe(6);
  });

  it('never counts past a Lesson shortened after the progress was saved', () => {
    // Open files went from 11 decisions to 9: progress saved at step 10 resumes at the last decision.
    expect(decisionsMade(10, 9)).toBe(8);
    expect(decisionsMade(9, 9)).toBe(8);
    expect(decisionsMade(5, 1)).toBe(0);
  });
});
