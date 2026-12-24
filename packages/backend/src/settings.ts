import { AppError } from './errors.ts';
import {
  COACH_PROVIDERS,
  modelJobOf,
  type CoachJob,
  type CoachQuality,
  type CoachSelection,
  type ModelJob,
  type Settings,
  type SettingsPatch,
} from '@chess-coach/shared/protocol';
import { MAX_WISH_LENGTH, MAX_WISHES, tidyWish } from '@chess-coach/shared/coach/wishes';
import { all, one, transaction, type Db } from './db.ts';

/**
 * The Coach quality presets for Claude: the model each Coach job uses under each choice in Settings.
 * Hints and Live Coaching stay on Haiku in every preset, because they must answer quickly. A Review's
 * overview has no model of its own: it runs on the Review moments' model in every preset (`modelJobOf`).
 *
 * Every model is a family alias (`haiku`, `sonnet`, `opus`), never a fixed version. The alias goes
 * to the Claude Agent SDK, and the Claude Code it bundles maps it to the newest model of that family
 * it knows. So keeping `@anthropic-ai/claude-agent-sdk` current in `packages/backend/package.json`
 * is what keeps the Coach on the latest models; nothing here needs to change when a model ships.
 */
export const COACH_QUALITY_MODELS: Record<CoachQuality, Record<ModelJob, string>> = {
  thrifty: { 'review-moment': 'haiku', why: 'haiku', 'lesson-turn': 'haiku', hint: 'haiku', live: 'haiku' },
  balanced: { 'review-moment': 'sonnet', why: 'sonnet', 'lesson-turn': 'sonnet', hint: 'haiku', live: 'haiku' },
  best: { 'review-moment': 'opus', why: 'opus', 'lesson-turn': 'opus', hint: 'haiku', live: 'haiku' },
};

/** The model a Coach job runs on. `'default'` tells Codex, Pi or OpenCode to use its own configured default model. */
export function modelFor({ coachProvider, quality }: Settings, job: CoachJob): string {
  return coachProvider === 'claude' ? COACH_QUALITY_MODELS[quality][modelJobOf(job)] : 'default';
}

/**
 * Best: Opus for Reviews, Why Questions and Lessons (the owner's choice for 0.5.0), and Haiku for
 * Live Coaching and Hints, which was measured good enough for the two short jobs
 * (docs/research/hint-and-live-coaching-models.md).
 */
const DEFAULT_SETTINGS: Settings = {
  coachProvider: 'claude',
  quality: 'best',
  liveCoachingDefault: true,
  tunnelEnabled: false,
  wishes: [],
};

function isQuality(value: unknown): value is CoachQuality {
  return typeof value === 'string' && Object.hasOwn(COACH_QUALITY_MODELS, value);
}

function isSelection(value: unknown): value is CoachSelection {
  return typeof value === 'string' && (value === 'off' || (COACH_PROVIDERS as readonly string[]).includes(value));
}

/** A saved value, or undefined for a damaged one, so its setting falls back instead of stopping the app from starting. */
function parseStored(value: string): unknown {
  try {
    return JSON.parse(value);
  } catch {
    return undefined;
  }
}

export function getSettings(db: Db): Settings {
  const stored: Partial<Record<string, unknown>> = {};
  for (const r of all<{ key: string; value: string }>(db, 'SELECT key, value FROM settings')) stored[r.key] = parseStored(r.value);
  const { coachProvider = DEFAULT_SETTINGS.coachProvider, quality, liveCoachingDefault, tunnelEnabled, wishes } = stored;
  return {
    coachProvider: isSelection(coachProvider) ? coachProvider : 'off',
    quality: isQuality(quality) ? quality : DEFAULT_SETTINGS.quality,
    liveCoachingDefault: (liveCoachingDefault as boolean | undefined) ?? DEFAULT_SETTINGS.liveCoachingDefault,
    tunnelEnabled: (tunnelEnabled as boolean | undefined) ?? DEFAULT_SETTINGS.tunnelEnabled,
    wishes: Array.isArray(wishes) ? wishes.filter((w): w is string => typeof w === 'string') : DEFAULT_SETTINGS.wishes,
  };
}

/** On the real desktop, a fresh profile stays local until a Player chooses a Coach.
 * Before 1.0 the only Coach was Claude and nothing said so in the settings. A saved Coach quality or a
 * past Coach call shows such an install, and it keeps Claude after the update.
 * --coach off is temporary. No startup fallback silently changes accounts or usage. */
export function chooseStartupCoach(db: Db, requested?: CoachSelection): CoachSelection {
  if (requested === 'off') return 'off';
  if (requested) return updateSettings(db, { coachProvider: requested }).coachProvider;
  const saved = one(db, "SELECT 1 FROM settings WHERE key IN ('coachProvider', 'quality')");
  if (!saved) {
    const choice: CoachSelection = one(db, 'SELECT 1 FROM coach_calls LIMIT 1') ? 'claude' : 'off';
    db.prepare("INSERT INTO settings (key, value) VALUES ('coachProvider', ?)").run(JSON.stringify(choice));
  }
  return getSettings(db).coachProvider;
}

export function updateSettings(db: Db, patch: SettingsPatch): Settings {
  if (patch.coachProvider !== undefined && !isSelection(patch.coachProvider)) {
    throw new AppError('bad-request', 'Choose Claude, Codex, Pi, OpenCode or turn the Coach off.');
  }
  if (patch.quality !== undefined && !isQuality(patch.quality)) {
    throw new AppError('bad-request', 'The Coach quality is Thrifty, Balanced or Best.');
  }
  if (patch.wishes !== undefined) {
    if (!Array.isArray(patch.wishes) || patch.wishes.some((w) => typeof w !== 'string')) throw new AppError('bad-request', 'What you asked for must be a list of lines.');
    const wishes = patch.wishes.map(tidyWish).filter(Boolean);
    if (wishes.length > MAX_WISHES) throw new AppError('bad-request', `The Coach keeps ${MAX_WISHES} lines at most. Delete one first.`);
    if (wishes.some((w) => w.length > MAX_WISH_LENGTH)) throw new AppError('bad-request', `Keep each line to ${MAX_WISH_LENGTH} characters.`);
    patch = { ...patch, wishes };
  }
  // Only what the Player changed is stored: a setting never touched follows its default, so a new
  // default reaches every install without a migration (#32).
  const put = db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value');
  transaction(db, () => {
    for (const key of Object.keys(DEFAULT_SETTINGS) as (keyof Settings)[]) {
      if (patch[key] !== undefined) put.run(key, JSON.stringify(patch[key]));
    }
  });
  return getSettings(db);
}
