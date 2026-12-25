// Which models of Codex, Pi or OpenCode stand in for Haiku, Sonnet and Opus. They were paired by
// price, and only Claude's own were measured as the Coach.
import { COACH_QUALITIES, type CoachModels, type CoachQuality } from '@chess-coach/shared/protocol';

/** One maker's model for each Coach quality. A pattern's numbers are the version, and the newest wins. */
const FAMILIES: readonly Record<CoachQuality, RegExp>[] = [
  { thrifty: /^claude-haiku-(\d+)(?:[.-](\d{1,2}))?$/, balanced: /^claude-sonnet-(\d+)(?:[.-](\d{1,2}))?$/, best: /^claude-opus-(\d+)(?:[.-](\d{1,2}))?$/ },
  { thrifty: /^gpt-(\d+)(?:\.(\d+))?-luna$/, balanced: /^gpt-(\d+)(?:\.(\d+))?-terra$/, best: /^gpt-(\d+)(?:\.(\d+))?-sol$/ },
  { thrifty: /^gemini-flash-lite-latest$/, balanced: /^gemini-flash-latest$/, best: /^gemini-pro-latest$/ },
];

/** A model as the Coach's program lists it. Codex has one provider, and names none. */
export interface ListedModel {
  provider?: string;
  id: string;
}

const nameOf = ({ provider, id }: ListedModel): string => (provider ? `${provider}/${id}` : id);

function newest(models: readonly ListedModel[], pattern: RegExp): string | undefined {
  const matches = models.flatMap((model) => {
    const found = pattern.exec(model.id);
    return found ? [{ name: nameOf(model), version: Number(found[1] ?? 0) * 100 + Number(found[2] ?? 0) }] : [];
  });
  return matches.sort((a, b) => b.version - a.version)[0]?.name;
}

/**
 * The three models of the provider the owner uses by default, or of the only one that has all three.
 * With several and no default it names none: each is another account that pays.
 */
export function similarModels(models: readonly ListedModel[], ownProvider?: string): CoachModels | undefined {
  const found = new Map<string | undefined, CoachModels>();
  for (const provider of new Set(models.map((m) => m.provider))) {
    const own = models.filter((m) => m.provider === provider);
    for (const family of FAMILIES) {
      const [thrifty, balanced, best] = COACH_QUALITIES.map((quality) => newest(own, family[quality]));
      if (!thrifty || !balanced || !best || found.has(provider)) continue;
      found.set(provider, { thrifty, balanced, best });
    }
  }
  if (ownProvider) return found.get(ownProvider);
  return found.size === 1 ? [...found.values()][0] : undefined;
}

/** What one program offers, kept between answers, so that no answer waits for the list again. */
export class SimilarModels {
  private known: Promise<CoachModels | undefined> | undefined;
  private readonly read: () => Promise<CoachModels | undefined>;

  constructor(read: () => Promise<CoachModels | undefined>) {
    this.read = read;
  }

  /** Reads the list anew, for Settings. */
  list(): Promise<CoachModels | undefined> {
    return (this.known = this.read().catch(() => undefined));
  }

  /** The model for a call. Without a similar one the owner's own default answers. */
  async pick(choice: string): Promise<string> {
    if (!isQuality(choice)) return choice;
    return (await (this.known ?? this.list()))?.[choice] ?? 'default';
  }
}

function isQuality(value: string): value is CoachQuality {
  return (COACH_QUALITIES as readonly string[]).includes(value);
}
