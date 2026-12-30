// Settings over the protocol: the Coach and its quality, and what an update keeps of the older settings.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, onTestFinished } from 'vitest';
import { MIGRATIONS, openDb } from '../src/db.ts';
import type { Settings, SettingsPatch } from '@chess-coach/shared/protocol';
import { chooseStartupCoach, getSettings, modelFor, updateSettings } from '../src/settings.ts';
import { client, instance } from './helpers.ts';

const MODELS = { 'review-moment': 'opus', why: 'opus', 'lesson-turn': 'opus', hint: 'haiku', live: 'haiku' };
const saved = (db: ReturnType<typeof openDb>) => Object.fromEntries((db.prepare('SELECT key, value FROM settings').all() as { key: string; value: string }[]).map((r) => [r.key, r.value]));

/** Marks the migration that moves saved Sonnet models to Opus (0.5.0). */
const OPUS_MIGRATION = `json_set(value, '$.why', 'opus')`;
/** Marks the migration that turns a model for each job into one Coach quality. */
const QUALITY_MIGRATION = `SELECT 'quality'`;

/** A database as it was just before the migration that contains `marker`, so reopening runs it and the ones after. */
function before(dir: string, marker: string, setup: (db: ReturnType<typeof openDb>) => void): void {
  const at = MIGRATIONS.findIndex((m) => m.includes(marker));
  if (at < 0) throw new Error(`no migration contains ${marker}`);
  // Made with the migrations up to there, so it has every table and column of its time and none added since.
  const later = MIGRATIONS.splice(at);
  try {
    const old = openDb(dir);
    setup(old);
    old.close();
  } finally {
    MIGRATIONS.push(...later);
  }
}

describe('Coach quality', () => {
  it('starts a fresh desktop locally and keeps Claude’s quality while another Coach is chosen, and after a restart', () => {
    const dir = mkdtempSync(join(tmpdir(), 'chess-coach-settings-'));
    onTestFinished(() => rmSync(dir, { recursive: true, force: true }));
    const db = openDb(dir);
    expect(chooseStartupCoach(db)).toBe('off');
    db.prepare("DELETE FROM settings WHERE key = 'coachProvider'").run();
    updateSettings(db, { quality: 'thrifty' }); // A profile from before 0.6, with a quality only.
    expect(chooseStartupCoach(db)).toBe('claude');
    expect(chooseStartupCoach(db, 'opencode')).toBe('opencode');
    updateSettings(db, { coachProvider: 'off' });
    expect(updateSettings(db, { coachProvider: 'claude' }).quality).toBe('thrifty');
    expect(chooseStartupCoach(db, 'off')).toBe('off'); // Temporary command-line override.
    db.close();
    const again = openDb(dir);
    onTestFinished(() => again.close());
    expect(chooseStartupCoach(again)).toBe('claude');
    expect(getSettings(again).quality).toBe('thrifty');
  });

  it('keeps Claude after an update from before 0.6 for a Player who used the Coach and never opened Settings', () => {
    const dir = mkdtempSync(join(tmpdir(), 'chess-coach-settings-'));
    onTestFinished(() => rmSync(dir, { recursive: true, force: true }));
    const db = openDb(dir);
    db.exec("INSERT INTO coach_calls (coach, job, model, brief, at) VALUES ('claude', 'why', 'opus', 'brief', '2026-11-01T10:00:00.000Z')");
    expect(chooseStartupCoach(db)).toBe('claude');
    expect(getSettings(db)).toMatchObject({ coachProvider: 'claude', quality: 'best' });
    // The choice is saved, so it outlives the record of past calls.
    db.exec('DELETE FROM coach_calls');
    db.close();
    const again = openDb(dir);
    onTestFinished(() => again.close());
    expect(chooseStartupCoach(again)).toBe('claude');
  });

  it('uses Opus on Best, the default, Sonnet on Balanced, and on Thrifty Haiku, but Sonnet for what the Player asks', async () => {
    const c = await client(await instance({ seed: 'empty' }));
    const best = await c.request('settings.get', {});
    expect(best).toMatchObject({ coachProvider: 'claude', quality: 'best' });
    const models = (settings: Settings) => (['review-moment', 'lesson-turn', 'why', 'about-player'] as const).map((job) => modelFor(settings, job));
    expect(models(best)).toEqual(['opus', 'opus', 'opus', 'opus']);
    expect(models(await c.request('settings.update', { quality: 'balanced' }))).toEqual(['sonnet', 'sonnet', 'sonnet', 'sonnet']);
    expect(models(await c.request('settings.update', { quality: 'thrifty' }))).toEqual(['haiku', 'haiku', 'sonnet', 'sonnet']);
    // Every other Coach runs on its own default model, whatever Claude's quality is.
    for (const coachProvider of ['codex', 'pi', 'opencode'] as const) expect(models(await c.request('settings.update', { coachProvider }))).toEqual(['default', 'default', 'default', 'default']);
  });

  it('says to every device when the chosen Coach leaves a Lesson at its note: Haiku, and every model nobody measured', async () => {
    const c = await client(await instance({ seed: 'empty' }));
    const quiet = async (patch: SettingsPatch): Promise<boolean> => {
      const before = c.events.length;
      await c.request('settings.update', patch);
      await expect.poll(() => c.events.length).toBeGreaterThan(before);
      const last = c.events.findLast((e) => e.kind === 'coach-status');
      return last?.kind === 'coach-status' && last.status.quiet === true;
    };
    expect(await quiet({ quality: 'balanced' })).toBe(false);
    expect(await quiet({ quality: 'thrifty' })).toBe(true);
    expect(await quiet({ quality: 'best' })).toBe(false);
    expect(await quiet({ coachProvider: 'codex' })).toBe(true);
  });

  it('stores only the settings the Player changed, so an untouched one follows its default', async () => {
    const app = await instance({ seed: 'empty' });
    const c = await client(app);
    await c.request('settings.update', { quality: 'thrifty' });
    expect(saved(app.app.db)).toEqual({ quality: '"thrifty"' });
  });

  it('refuses a choice that is not one of the three, and reads a damaged one as Best', async () => {
    const app = await instance();
    const c = await client(app);
    for (const quality of ['custom', 'cheap', 'toString', 1, null]) {
      await expect(c.request('settings.update', { quality: quality as never })).rejects.toMatchObject({ code: 'bad-request' });
    }
    app.app.db.exec("INSERT INTO settings (key, value) VALUES ('quality', '{not json')");
    expect(await c.request('settings.get', {})).toMatchObject({ quality: 'best' });
  });
});

describe('an update from a version with a model for each Coach job', () => {
  /** What the settings of an earlier version become. */
  function updated(rows: Record<string, unknown>, marker = QUALITY_MIGRATION): { settings: Settings; rows: Record<string, string> } {
    const dir = mkdtempSync(join(tmpdir(), 'chess-coach-quality-'));
    onTestFinished(() => rmSync(dir, { recursive: true, force: true }));
    before(dir, marker, (old) => {
      const put = old.prepare('INSERT INTO settings (key, value) VALUES (?, ?)');
      for (const [key, value] of Object.entries(rows)) put.run(key, typeof value === 'string' ? value : JSON.stringify(value));
    });
    const db = openDb(dir);
    onTestFinished(() => db.close());
    return { settings: getSettings(db), rows: saved(db) };
  }

  it('keeps each of the three qualities, and drops the settings that are gone', () => {
    for (const [quality, model] of [['thrifty', 'haiku'], ['balanced', 'sonnet'], ['best', 'opus']] as const) {
      const models = { ...MODELS, 'review-moment': model, why: model, 'lesson-turn': model };
      const { settings, rows } = updated({ models, thinkDeeper: false, reviewOverview: false, liveCoachingDefault: false });
      expect(settings).toEqual({ coachProvider: 'claude', quality, otherQuality: 'own', liveCoachingDefault: false, tunnelEnabled: false, wishes: [], corrections: [] });
      expect(rows).toEqual({ quality: JSON.stringify(quality), liveCoachingDefault: 'false' });
    }
  });

  it('gives a Player who picked models by hand the closest quality: the middle one of the three that explain', () => {
    const quality = (review: string, why: string, lesson: string) => updated({ models: { ...MODELS, 'review-moment': review, why, 'lesson-turn': lesson, hint: 'sonnet' } }).settings.quality;
    expect(quality('opus', 'sonnet', 'haiku')).toBe('balanced');
    expect(quality('haiku', 'haiku', 'opus')).toBe('thrifty');
    expect(quality('opus', 'opus', 'haiku')).toBe('best');
    expect(quality('claude-haiku-4-5', 'claude-sonnet-4-5', 'claude-sonnet-4-5')).toBe('balanced');
    // A model that is none of the three was picked for its strength.
    expect(quality('claude-fable-5', 'claude-fable-5', 'sonnet')).toBe('best');
  });

  it('keeps Claude’s quality while another Coach is chosen, and stores none where the Player never chose one', () => {
    const models = { 'review-moment': 'default', why: 'gpt-6.1-terra', 'lesson-turn': 'default', hint: 'default', live: 'default' };
    const haiku = { ...MODELS, 'review-moment': 'haiku', why: 'haiku', 'lesson-turn': 'haiku' };
    expect(updated({ coachProvider: '"codex"', models, 'models:claude': haiku })).toEqual({
      settings: { coachProvider: 'codex', quality: 'thrifty', otherQuality: 'own', liveCoachingDefault: true, tunnelEnabled: false, wishes: [], corrections: [] },
      rows: { coachProvider: '"codex"', quality: '"thrifty"' },
    });
    expect(updated({ coachProvider: '"codex"', models }).rows).toEqual({ coachProvider: '"codex"' });
    expect(updated({ tunnelEnabled: true }).rows).toEqual({ tunnelEnabled: 'true' });
  });

  it('starts even when the saved models are not JSON', () => {
    expect(updated({ models: '{not json' }).settings.quality).toBe('best');
    expect(updated({ models: '{not json' }, OPUS_MIGRATION).settings.quality).toBe('best');
  });

  it('moves an install from before 0.5.0 that saved Sonnet to Best, and leaves Haiku alone', () => {
    const models = (model: string) => ({ ...MODELS, 'review-moment': model, why: model, 'lesson-turn': model });
    expect(updated({ models: models('claude-sonnet-4-5') }, OPUS_MIGRATION).settings.quality).toBe('best');
    expect(updated({ models: models('haiku') }, OPUS_MIGRATION).settings.quality).toBe('thrifty');
  });
});

describe('Coach backend', () => {
  it('defaults to Claude, switches to each other Coach, and rejects unknown ones', async () => {
    const c = await client(await instance({ seed: 'empty' }));
    expect(await c.request('settings.get', {})).toMatchObject({ coachProvider: 'claude' });
    for (const coachProvider of ['codex', 'pi', 'opencode', 'off'] as const) {
      expect(await c.request('settings.update', { coachProvider })).toMatchObject({ coachProvider });
    }
    await expect(c.request('settings.update', { coachProvider: 'gemini' as never })).rejects.toMatchObject({ code: 'bad-request' });
  });
});
