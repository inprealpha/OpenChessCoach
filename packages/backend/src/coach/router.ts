// Multi-provider Coach router: delegates CoachPort calls to the active provider and lets Settings
// switch providers live without disrupting in-flight Coach calls.
import { COACH_PROVIDERS, type CoachProvider, type CoachProviderInfo, type CoachSelection, type CoachStatus } from '@chess-coach/shared/protocol';
import { CoachUnavailableError, type CoachCall, type CoachPort } from './port.ts';

export const PROVIDER_LABELS: Record<CoachProvider, string> = {
  claude: 'Claude',
  codex: 'Codex',
  pi: 'Pi',
  opencode: 'OpenCode',
};

export interface CoachRouterOptions {
  providers: Partial<Record<CoachProvider, CoachPort>>;
  initial: CoachSelection;
  /** --coach off is limited to this session and leaves the saved preference untouched. */
  lockedOff?: boolean;
  /** Optional static availability overrides (e.g. when a provider failed startup check). */
  unavailableReasons?: Partial<Record<CoachProvider, string>>;
}

export class CoachRouter implements CoachPort {
  private readonly providers: Partial<Record<CoachProvider, CoachPort>>;
  private readonly unavailableReasons: Partial<Record<CoachProvider, string>>;
  private active: CoachSelection;
  readonly lockedOff: boolean;
  private listener?: () => void;

  constructor(options: CoachRouterOptions) {
    this.providers = { ...options.providers };
    this.unavailableReasons = { ...options.unavailableReasons };
    this.lockedOff = options.lockedOff === true;
    this.active = this.lockedOff ? 'off' : options.initial;
    for (const provider of COACH_PROVIDERS) {
      const port = this.providers[provider];
      port?.watch?.(() => {
        if (this.active === provider) this.listener?.();
      });
    }
  }

  private get current(): CoachPort | undefined {
    return this.active === 'off' ? undefined : this.providers[this.active];
  }

  get name(): CoachPort['name'] {
    return this.current?.name ?? (this.active === 'claude' ? 'real' : this.active);
  }

  get provider(): CoachSelection {
    return this.active;
  }

  get supportsEngineTool(): boolean {
    return this.current?.supportsEngineTool ?? true;
  }

  async ask(call: CoachCall, onText: (delta: string) => void) {
    if (this.active === 'off') throw new CoachUnavailableError(this.offReason());
    const target = this.current;
    if (!target) {
      const reason = this.unavailableReasons[this.active] ?? `${PROVIDER_LABELS[this.active]} is not available on this desktop.`;
      throw new CoachUnavailableError(reason);
    }
    return target.ask(call, onText);
  }

  async status(): Promise<CoachStatus> {
    const provider = this.active;
    if (provider === 'off') return { state: 'unavailable', provider, reason: this.offReason() };
    const target = this.current;
    if (!target) {
      const reason = this.unavailableReasons[provider] ?? `${PROVIDER_LABELS[provider]} is not available on this desktop.`;
      return { state: 'unavailable', provider, reason };
    }
    const s = await target.status();
    return { ...s, provider };
  }

  private offReason(): string {
    return this.lockedOff ? 'Restart the app without --coach off to choose a Coach.' : 'Choose a Coach in Settings.';
  }

  async retry(): Promise<void> {
    await this.current?.retry?.();
  }

  watch(listener: () => void): void {
    this.listener = listener;
  }

  /** Switches the active provider; in-flight calls finish on whichever provider they started with. */
  switchProvider(next: CoachSelection): void {
    if (!this.lockedOff) this.active = next;
  }

  /** Startup found these local providers. Check login and liveness only for the
   * selected provider so an inactive account cannot delay pairing or recovery. */
  listProviders(): CoachProviderInfo[] {
    if (this.lockedOff) return [];
    return COACH_PROVIDERS.map((provider) => {
      const port = this.providers[provider];
      return {
        provider,
        label: PROVIDER_LABELS[provider],
        available: !!port,
        ...(!port ? { reason: this.unavailableReasons[provider] ?? `${PROVIDER_LABELS[provider]} is not available on this desktop.` } : {}),
        supportsEngineTool: port ? port.supportsEngineTool !== false : provider !== 'codex' && provider !== 'opencode',
      };
    });
  }
}
