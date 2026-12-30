import { AppError } from './errors.ts';
import {
  COACH_PROVIDERS,
  type CoachJob,
  type CoachQuality,
  type CoachSelection,
  type Settings,
  type SettingsPatch,
} from '@chess-coach/shared/protocol';
import { MAX_WISH_LENGTH, MAX_WISHES, tidyWish } from '@chess-coach/shared/coach/wishes';
import { all, one, transaction, type Db } from './db.ts';

/**
 * The Coach quality presets for Claude: under each choice in Settings, the model that `writes` what the
 * app asks for by itself, and the one that `answers` what the Player asks. Haiku answered 37 of 75
 * questions of real players badly, with the wrong reason or none, and Sonnet 3.
 *
 * Every model is a family alias (`haiku`, `sonnet`, `opus`), never a fixed version. The alias goes
 * to the Claude Agent SDK, and the Claude Code it bundles maps it to the newest model of that family
 * it knows. So keeping `@anthropic-ai/claude-agent-sdk` current in `packages/backend/package.json`
 * is what keeps the Coach on the latest models; nothing here needs to change when a model ships.
 */
export const COACH_QUALITY_MODELS: Record<CoachQuality, { writes: string; answers: string }> = {
  thrifty: { writes: 'haiku', answers: 'sonnet' },
  balanced: { writes: 'sonnet', answers: 'sonnet' },
  best: { writes: 'opus', answers: 'opus' },
};

/** The model the Coach does `job` on. Codex, Pi and OpenCode get the quality, and find their own model for it (`CoachCall`). */
export function modelFor({ coachProvider, quality, otherQuality }: Settings, job: CoachJob): string {
  if (coachProvider === 'claude') return COACH_QUALITY_MODELS[quality][job === 'why' || job === 'about-player' ? 'answers' : 'writes'];
  return otherQuality === 'own' ? 'default' : otherQuality;
}

/**
 * Best, so Opus: the owner's choice for 0.5.0. Another Coach stays on the model its owner set there
 * until they choose: none of its models was measured, and they pay for it.
 */
const DEFAULT_SETTINGS: Settings = {
  coachProvider: 'claude',
  quality: 'best',
  otherQuality: 'own',
  liveCoachingDefault: true,
  tunnelEnabled: false,
  wishes: [],
  corrections: [],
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

const linesIn = (stored: unknown): string[] => (Array.isArray(stored) ? stored.filter((w): w is string => typeof w === 'string') : []);

export function getSettings(db: Db): Settings {
  const stored: Partial<Record<string, unknown>> = {};
  for (const r of all<{ key: string; value: string }>(db, 'SELECT key, value FROM settings')) stored[r.key] = parseStored(r.value);
  const { coachProvider = DEFAULT_SETTINGS.coachProvider, quality, otherQuality, liveCoachingDefault, tunnelEnabled, wishes, corrections } = stored;
  return {
    coachProvider: isSelection(coachProvider) ? coachProvider : 'off',
    quality: isQuality(quality) ? quality : DEFAULT_SETTINGS.quality,
    otherQuality: otherQuality === 'own' || isQuality(otherQuality) ? otherQuality : DEFAULT_SETTINGS.otherQuality,
    liveCoachingDefault: (liveCoachingDefault as boolean | undefined) ?? DEFAULT_SETTINGS.liveCoachingDefault,
    tunnelEnabled: (tunnelEnabled as boolean | undefined) ?? DEFAULT_SETTINGS.tunnelEnabled,
    wishes: linesIn(wishes),
    corrections: linesIn(corrections),
  };
}

/** On the real desktop, a fresh profile stays local until a Player chooses a Coach.
 * Before 0.6 the only Coach was Claude and nothing said so in the settings. A saved Coach quality or a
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
  if (patch.otherQuality !== undefined && patch.otherQuality !== 'own' && !isQuality(patch.otherQuality)) {
    throw new AppError('bad-request', 'The Coach quality is Thrifty, Balanced, Best or your own default model.');
  }
  for (const key of ['wishes', 'corrections'] as const) {
    const typed: unknown = patch[key];
    if (typed === undefined) continue;
    if (!Array.isArray(typed) || typed.some((w) => typeof w !== 'string')) throw new AppError('bad-request', 'What you tell the Coach must be a list of lines.');
    const lines = (typed as string[]).map(tidyWish).filter(Boolean);
    if (lines.length > MAX_WISHES) throw new AppError('bad-request', `The Coach keeps ${MAX_WISHES} lines at most. Delete one first.`);
    if (lines.some((w) => w.length > MAX_WISH_LENGTH)) throw new AppError('bad-request', `Keep each line to ${MAX_WISH_LENGTH} characters.`);
    patch = { ...patch, [key]: lines };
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
