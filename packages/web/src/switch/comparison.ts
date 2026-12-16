import { moveLabel, otherSide, playLine, playUci, SIDE_NAMES, type PlayedMove } from '@chess-coach/shared/chess';
import { decisions, type Decision } from './cards.ts';
import examples from './examples.json' with { type: 'json' };

// Use the same order for the two switches even when a different game brought us here.
export const pairs = decisions.filter((a, i) => decisions.findIndex(b => b.key === a.key) === i);
export const italian = decisions.find(d => d.id === 'italian-f6-f3g5')!;

const names: Record<string, string> = {
  'italian-f6': 'Italian Game',
  'open-game-knight': 'Open Game',
  'e-pawn-squares': 'The e-pawn',
  'queens-pawn-diagonal': 'Queen’s Pawn',
  'french-pawn-step': 'French Defence',
  'two-knights-fork': 'Two Knights',
  'four-knights-fork': 'Four Knights',
  'bishop-against-e6': 'Bishop or centre?',
  'bishop-against-c6': 'Caro–Kann',
  'scandinavian-knight': 'Scandinavian',
  'sicilian-d-pawn': 'Sicilian, d-pawn',
  'queen-on-d8': 'The queen on d8',
  'bishop-on-c5': 'The bishop on c5',
  'sicilian-g7': 'Sicilian, g7',
  'sicilian-d4': 'Sicilian, d4',
  'bishop-and-e5': 'Defending e5',
};

export function title(d: Decision) {
  return names[d.key] ?? 'Opening switch';
}

export function notation(m: PlayedMove) {
  return moveLabel(m.fenBefore, m.san).replace(' ', '');
}

export function score(moves: PlayedMove[]) {
  return moves.map((m, index) => index === 0 || m.fenBefore.includes(' w ') ? notation(m) : m.san).join(' ');
}

export function choices(d: Decision) {
  const first = pairs.find(p => p.key === d.key)!;
  return {
    replies: [first.usual.reply, first.changed.reply],
    plans: [...(d.key === 'italian-f6' ? [first.adjustment, first.usual.habit] : [first.usual.habit, first.adjustment]),
      ...(first.usual.shared ? [first.usual.shared] : [])],
  };
}

export type Position = {
  move: PlayedMove;
  kind: 'counter' | 'plan' | 'shared' | 'another' | 'free';
  headline: string;
  reason: string;
  line: PlayedMove[];
  // A stopped path (e.g. by a knight on f6) is different from a playable reply.
  blocked?: [string, string];
  finish?: string;
};

const shared: Record<string, string> = {
  'italian-f6': 'The pawn guards e4 and opens the diagonal for your bishop on c1.',
  'open-game-knight': 'Your knight guards e4 even if Black’s knight is already on f6.',
  'queens-pawn-diagonal': 'Your c-pawn covers d5, whether Black guards it from e6 or f6.',
  'french-pawn-step': 'Your knight guards e4 whether Black’s pawn stops on d6 or d5.',
};

// The comparison has two directions in some openings. Look up the exact board AND move.
// The other direction can supply a concrete reply even when we started with the first game.
export function explain(d: Decision, reply: PlayedMove, uci: string): Position | undefined {
  const move = playUci(reply.fenAfter, uci);
  if (!move) return;
  const same = decisions.filter(c => c.key === d.key);
  const changed = same.find(c => c.changed.reply.uci === reply.uci);
  const usual = same.find(c => c.usual.reply.uci === reply.uci);
  if (changed?.changed.habit.uci === uci) {
    const italianJump = d.key === 'italian-f6' && uci === 'f3g5';
    const italianOffer = d.key === 'italian-f6' && uci === 'c2c3';
    const who = SIDE_NAMES[otherSide(d.side)];
    return {
      move, kind: 'counter', line: changed.afterHabit,
      headline: italianJump ? 'The queen can take on g5.' : italianOffer ? 'You can offer the e-pawn.'
        : `${who} can play ${changed.counter.san}.`,
      reason: italianJump ? 'The diagonal from d8 through f6 is open.' : changed.why,
      ...(italianJump ? { finish: 'Black takes the knight. White can’t take the queen back.' } : {}),
      ...(italianOffer ? { finish: 'White has regained the pawn in this line.' } : {}),
    };
  }
  if (d.usual.shared?.uci === uci) {
    return { move, kind: 'shared', headline: `${move.san} works after either reply.`, reason: shared[d.key]!, line: [] };
  }
  if (d.key === 'italian-f6' && uci === 'f3g5') {
    return {
      move, kind: 'plan', headline: 'The knight on f6 blocks …Qxg5.',
      reason: 'Your knight and bishop both attack f7.', blocked: ['d8', 'f6'],
      line: playLine(move.fenAfter, ['d7d5']),
      finish: 'The pawn cuts off your bishop. Now only your knight attacks f7.',
    };
  }
  if (d.key === 'italian-f6' && uci === 'c2c3') {
    return {
      move, kind: 'plan', headline: 'Your pawn supports d4.',
      reason: 'On d4, a pawn would attack the bishop on c5 and the pawn on e5.',
      line: playLine(move.fenAfter, ['g8f6', 'd2d4']),
      finish: 'Two targets. If Black takes on d4 with the e-pawn, your c-pawn can take back.',
    };
  }
  if (changed?.adjustment.uci === uci) {
    return { move, kind: 'plan', headline: `Try ${move.san} here.`, reason: changed.adjust, line: changed.afterAdjustment };
  }
  // On reciprocal cards the other direction already explained this move above.
  if (usual?.usual.habit.uci === uci && usual.usualWhy) {
    return {
      move, kind: 'plan', headline: `${move.san} works here.`,
      reason: usual.usualWhy,
      line: usual.afterUsual,
    };
  }
  // Some pairs only have a game on one side of the comparison. If its adjustment
  // is legal on the other board, give a checked example there too.
  if (usual?.adjustment.uci === uci) {
    const alt = examples.find(c => c.key === d.key)!;
    return {
      move, kind: d.key === 'bishop-on-c5' || d.key === 'sicilian-d4' ? 'counter' : 'plan',
      headline: alt.title, reason: alt.reason, line: playLine(move.fenAfter, alt.line), finish: alt.finish,
    };
  }
  const reason = changed?.otherWhy?.[uci];
  if (reason && changed?.otherSound.some(m => m.uci === uci)) {
    return { move, kind: 'another', headline: `${move.san} works too.`, reason, line: [] };
  }
  return { move, kind: 'free', headline: `Your move · ${move.san}`, reason: 'This move is outside the checked lines. You can keep playing or choose a move below.', line: [] };
}
