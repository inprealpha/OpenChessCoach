// The Coach move guard (ADR 0002): before a Coach reply reaches any client, every arrow is checked
// against the Engine's candidates in that call's brief, and the answers the desktop's Engine gave
// the Coach's questions in that call (ADR 0010). Anything else is stripped. A Lesson's words don't
// give away the move the Player may still find (`givenAway`).
import { playUci, positionKey } from '../chess.ts';
import { threatFen, type Brief } from './brief.ts';
import type { EngineMove } from './engine-tool.ts';
import { givenAway } from './given-away.ts';
import type { Arrow, CoachRawReply } from './types.ts';

const SQUARE = /^[a-h][1-8]$/;
const MAX_ARROWS = 4;
const MAX_HIGHLIGHTS = 4;

export interface GuardResult {
  /** The reply's words, or the app's own when they gave a move away. */
  text: string;
  arrows: Arrow[];
  highlights: string[];
  /** Human-readable reasons for everything removed. */
  stripped: string[];
}

/** The moves the Engine produced for this brief, each legal in the position it belongs to. */
export function allowedMoves(brief: Brief): Set<string> {
  const allowed = new Set<string>();
  // The tempting moves are Engine output too: the Engine graded each one in `fen` (ADR 0011).
  for (const c of [...brief.candidates, ...(brief.tempting ?? [])]) if (playUci(brief.fen, c.uci)) allowed.add(c.uci);
  // The opponent's threat, legal where it would be played: after the move, or in `fen` after a pass.
  const from = brief.threat ? threatFen(brief) : undefined;
  if (brief.threat && from && playUci(from, brief.threat.uci)) allowed.add(brief.threat.uci);
  if (brief.move) {
    const played = playUci(brief.fen, brief.move.uci);
    if (played) {
      allowed.add(played.uci);
      for (const r of brief.replies ?? []) if (playUci(played.fenAfter, r.uci)) allowed.add(r.uci);
    }
  }
  return allowed;
}

/**
 * The moves the Engine's answers to the Coach's questions gave it that are played on the board the
 * Player sees: the brief's position, or after the move. Only those may be drawn. Only the backend's
 * own tool fills `answered`, never a client (ADR 0007), and a line the Coach asked about is its
 * question, not an answer: its moves aren't in it.
 */
export function answeredMoves(brief: Brief, answered: readonly EngineMove[]): Set<string> {
  const shown = new Set([positionKey(brief.fen)]);
  const afterMove = brief.move && playUci(brief.fen, brief.move.uci);
  if (afterMove) shown.add(positionKey(afterMove.fenAfter));
  const out = new Set<string>();
  for (const { fen, uci } of answered) {
    const played = shown.has(positionKey(fen)) && playUci(fen, uci);
    if (played) out.add(played.uci);
  }
  return out;
}

/**
 * What stands in place of an answer that gives the Lesson's move away. The app's own words about the
 * Player's move are above it.
 */
export const LESSON_FALLBACK = 'The Coach’s answer would have given the move away. Try another move first.';

/** `kept` are the moves the Player may still find (`keptBack`). */
export function guardReply(brief: Brief, raw: CoachRawReply, answered: readonly EngineMove[] = [], kept: readonly string[] = []): GuardResult {
  const allowed = allowedMoves(brief);
  for (const uci of answeredMoves(brief, answered)) allowed.add(uci);
  const stripped: string[] = [];

  const arrows: Arrow[] = [];
  for (const a of raw.arrows) {
    // An overview has no board of its own to draw on: its moves are played all over the game.
    if (brief.game) {
      stripped.push(`arrow ${a.uci}: an overview draws no arrows`);
      continue;
    }
    if (!allowed.has(a.uci)) {
      stripped.push(`arrow ${a.uci} is not in the Engine's output`);
      continue;
    }
    if (arrows.length >= MAX_ARROWS) continue;
    // Green and blue promise "best" and "other good move". The Engine, not the Coach, decides.
    let brush = a.brush;
    if (brush === 'green' || brush === 'blue') {
      const grade = brief.move?.uci === a.uci
        ? brief.move.grade
        : [...brief.candidates, ...(brief.tempting ?? []), ...(brief.replies ?? [])].find((c) => c.uci === a.uci)?.grade;
      if (grade) brush = grade === 'Best' ? 'green' : grade === 'Good' ? 'blue' : 'red';
    }
    arrows.push({ from: a.uci.slice(0, 2), to: a.uci.slice(2, 4), brush });
  }

  // An arrow already marks the square it ends on.
  const highlights = brief.game
    ? []
    : [...new Set(raw.highlights)].filter((s) => SQUARE.test(s) && !arrows.some((a) => a.to === s)).slice(0, MAX_HIGHLIGHTS);

  // An unlisted arrow is stripped above and the words stay: most often they follow the
  // Engine's own line. A Lesson's words are replaced when they give away what the Player may still find (ADR 0002).
  const leak = kept.length ? givenAway(raw.text, brief, kept) : undefined;
  if (leak) stripped.push(`text gives ${leak} away, which the Player may still find`);
  // In a game the app has words of its own to put there.
  const instead = brief.job === 'live-coaching' ? '' : LESSON_FALLBACK;
  return { text: leak ? instead : raw.text, arrows, highlights, stripped };
}
