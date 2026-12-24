// Puzzle attempts and the Player Profile's "solved first time" count.
import { describe, expect, it } from 'vitest';
import { client, instance, rows } from './helpers.ts';

it('merges Lesson progress across devices without rolling back decisions or completion', async () => {
  const app = await instance();
  const first = await client(app);
  const second = await client(app);
  const progress = { lessonId: 'italian-game', step: 3, completed: false };
  await first.request('lessons.update', progress);
  expect(await second.request('lessons.update', { ...progress, step: 1 })).toMatchObject(progress);
  expect((await first.request('lessons.progress', {})).lessons).toContainEqual(expect.objectContaining(progress));
  await first.request('lessons.update', { ...progress, step: 7, completed: true });
  expect(await second.request('lessons.update', progress)).toMatchObject({ ...progress, step: 7, completed: true });
});

describe('Puzzle attempts', () => {
  it('count each Puzzle once, by its first attempt, however often the Player tries it again', async () => {
    const app = await instance();
    const c = await client(app);
    const missed = { opening: 'two-knights-defence', solved: false, mistakes: 0 };
    expect(await c.request('puzzles.record', { puzzleId: 'aaa01', ...missed })).toEqual({ attempted: 1, solved: 0 });
    expect(await c.request('puzzles.record', { puzzleId: 'bbb02', ...missed })).toEqual({ attempted: 2, solved: 0 });
    // Tried again from the missed queue and solved cleanly: still missed first time, and still one Puzzle.
    expect(await c.request('puzzles.record', { puzzleId: 'aaa01', ...missed, solved: true })).toEqual({ attempted: 2, solved: 0 });
    expect((await c.request('profile.get', {})).puzzles).toEqual({ attempted: 2, solved: 0 });
    // The desktop keeps only the first attempt.
    expect(rows(app, 'SELECT puzzle_id, solved FROM puzzle_attempts ORDER BY id')).toEqual([
      { puzzle_id: 'aaa01', solved: 0 },
      { puzzle_id: 'bbb02', solved: 0 },
    ]);
  });

  it('count retries an install already holds, say from a second device, by each Puzzle’s first attempt', async () => {
    const app = await instance();
    const insert = app.app.db.prepare('INSERT INTO puzzle_attempts (puzzle_id, opening, solved, mistakes, attempted_at) VALUES (?, ?, ?, ?, ?)');
    insert.run('aaa01', 'italian-game', 0, 2, '2026-10-01T10:00:00.000Z');
    insert.run('aaa01', 'italian-game', 1, 0, '2026-10-02T10:00:00.000Z');
    insert.run('bbb02', 'italian-game', 1, 0, '2026-10-02T10:01:00.000Z');
    const c = await client(app);
    expect((await c.request('profile.get', {})).puzzles).toEqual({ attempted: 2, solved: 1 });
  });

  it('count the attempt made first, whichever device reaches the desktop first', async () => {
    const app = await instance();
    const c = await client(app);
    const now = app.clock.now().getTime();
    const minute = 60_000;
    const base = { opening: 'fork', mistakes: 0 };
    // Solved on the desktop, while the phone, an hour ahead, had missed it on the train half an hour before.
    await c.request('puzzles.record', { ...base, puzzleId: 'aaa01', solved: true, at: now, now });
    const phone = now + 60 * minute;
    const missed = { ...base, puzzleId: 'aaa01', solved: false, mistakes: 2, at: phone - 30 * minute, now: phone };
    expect(await c.request('puzzles.record', missed)).toEqual({ attempted: 1, solved: 0 });
    expect(await c.request('puzzles.record', missed)).toEqual({ attempted: 1, solved: 0 });
    // One made later changes nothing.
    await c.request('puzzles.record', { ...base, puzzleId: 'aaa01', solved: true, at: now - 10 * minute, now });
    expect(rows(app, 'SELECT puzzle_id, solved, mistakes, attempted_at FROM puzzle_attempts')).toEqual([
      { puzzle_id: 'aaa01', solved: 0, mistakes: 2, attempted_at: new Date(now - 30 * minute).toISOString() },
    ]);
    await c.request('puzzles.record', { ...base, puzzleId: 'bbb02', solved: true });
    // Solved on the desktop after that miss, the Puzzle needs no more practice; missed again, it does.
    expect(await c.request('puzzles.progress', {})).toEqual({ done: ['aaa01', 'bbb02'], missed: [] });
    app.clock.advance(minute);
    await c.request('puzzles.record', { ...missed, now: phone + minute, at: phone + minute });
    expect(await c.request('puzzles.progress', {})).toEqual({ done: ['aaa01', 'bbb02'], missed: ['aaa01'] });
    app.clock.advance(minute);
    await c.request('puzzles.record', { ...base, puzzleId: 'aaa01', solved: true });
    expect(await c.request('puzzles.progress', {})).toMatchObject({ missed: [] });
    expect((await c.request('profile.get', {})).puzzles).toEqual({ attempted: 2, solved: 1 });
  });
});

it('tells the Player’s other devices that something changed, not the one it was done on', async () => {
  const app = await instance();
  const phone = await client(app);
  const desktop = await client(app);
  await phone.request('puzzles.record', { puzzleId: 'aaa01', opening: 'fork', solved: true, mistakes: 0 });
  await expect.poll(() => desktop.events).toContainEqual({ kind: 'elsewhere' });
  await desktop.request('puzzles.progress', {});
  await phone.request('profile.get', {});
  expect(phone.events).not.toContainEqual({ kind: 'elsewhere' });
});
