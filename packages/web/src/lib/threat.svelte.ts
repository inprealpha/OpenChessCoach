// The Threat button's choice, remembered on the device, and the threat shown for a board's position.
// Only on the Board and in a Review: in an Engine Game the Player looks for themselves (ADR 0032).
import type { Threat } from '@chess-coach/shared/threat';
import { isCheck, legalMoves, otherSide, outcomeOf, recordedGameStatus, SIDE_NAMES, turnOf, uciToSan } from '@chess-coach/shared/chess';
import { store } from './storage.ts';

const KEY = 'showThreat';

class ThreatSetting {
  on = $state(false);
  private loaded: Promise<void> | undefined;
  private touched = false;

  load(): Promise<void> {
    this.loaded ??= store.get<boolean>(KEY).then((v) => {
      if (!this.touched) this.on = v === true;
    });
    return this.loaded;
  }

  toggle(): void {
    this.touched = true;
    this.on = !this.on;
    void store.set(KEY, this.on);
  }
}

export const threatSetting = new ThreatSetting();

export type ShownThreat = Pick<Threat, 'side' | 'uci' | 'san'> & { now?: true };

/** The threat in the position a board shows, asked of an Engine whenever the position changes. */
export class ThreatView {
  finding = $state<{ label: string; detail: string; threat?: ShownThreat; none?: true } | null>(null);
  threat = $derived(this.finding?.threat);
  private fen: string | null = null;
  private readonly find: (fen: string) => Promise<Threat | undefined>;

  constructor(find: (fen: string) => Promise<Threat | undefined>) {
    this.find = find;
  }

  /** Shows the threat for this position, or none for null. An answer for a position no longer shown is dropped. */
  follow(fen: string | null): void {
    if (fen === this.fen) return;
    this.fen = fen;
    this.finding = null;
    if (!fen) return;
    const side = turnOf(fen);
    const end = outcomeOf(fen);
    const canClaim = end?.reason === 'draw' && recordedGameStatus(fen, 1) === 'claimable';
    if (end && !canClaim) {
      const label = end.reason === 'checkmate' ? 'Checkmate' : end.reason === 'stalemate' ? 'Stalemate' : 'Draw';
      this.finding = { label, detail: label };
      return;
    }
    // A mate available right now matters before the threat after a pass.
    for (const uci of legalMoves(fen)) {
      const san = uciToSan(fen, uci);
      if (!san?.endsWith('#')) continue;
      this.finding = {
        threat: { side, uci, san, now: true },
        label: `${SIDE_NAMES[side]} now`,
        detail: `${SIDE_NAMES[side]} can mate now with ${san}.`,
      };
      return;
    }
    if (canClaim) {
      this.finding = { label: 'Draw claim', detail: `${SIDE_NAMES[side]} can claim a draw under the 50-move rule.` };
      return;
    }
    if (isCheck(fen)) {
      this.finding = { label: 'In check', detail: `${SIDE_NAMES[side]} is in check.` };
      return;
    }
    this.find(fen).then(
      (t) => {
        if (this.fen !== fen) return;
        const opponent = SIDE_NAMES[otherSide(side)];
        const label = `${opponent} next`;
        this.finding = t
          ? { label, threat: t, detail: `If ${SIDE_NAMES[side]} passes, ${opponent} threatens ${t.san}.` }
          : { label, none: true, detail: `No threat found for ${opponent} after a pass by ${SIDE_NAMES[side]}.` };
      },
      // No threat arrow is better than an error: the board works without it.
      () => undefined,
    );
  }
}
