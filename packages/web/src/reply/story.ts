import { kingStepAttacker, playUci, SIDE_NAMES, otherSide, type PlayedMove } from '@chess-coach/shared/chess';
import { notation, occupant, reasonForTry, trialMove, witness, type Branch, type Exercise } from './positions.ts';
import { type Answer } from './practice.ts';

export const move = (m: PlayedMove) => ({ from: m.uci.slice(0, 2), to: m.uci.slice(2, 4) });
export const squareName = (fen: string, sq: string) => (occupant(fen, sq)?.role ?? 'piece') + ' on ' + sq;
export const change = (line: Branch, other: Branch): string => {
  if (line.result === 'blocked') return line.blocker;
  if (other.result === 'blocked') return other.blocker;
  const origins = [move(line.take).from, move(other.take).from];
  for (const branch of [line, other]) {
    if (branch.result !== 'escape') continue;
    const { from, to } = move(branch.answer);
    if (origins.includes(to)) return to;
    if (origins.includes(from)) return from;
  }
  return line.result === 'escape' ? move(other.take).from : move(line.take).from;
};

export function attemptLabel(q: Exercise, a: Answer): string {
  const v = a.attempt;
  if (!v) return 'No move shown';
  if (v === 'mate') return 'No escape';
  if (v.length === 2) return v;
  const line = q.first;
  const fen = a.predicted === 'yes' || line.result === 'blocked' ? line.take.fenAfter : line.check.fenAfter;
  return playUci(fen, v)?.san ?? v.slice(0, 2) + '–' + v.slice(2);
}

export function challenge(q: Exercise, line: Branch, hunt: boolean) {
  const us = SIDE_NAMES[q.side];
  const them = SIDE_NAMES[otherSide(q.side)];
  const target = q.attack.slice(2);
  const attacker = squareName(line.take.fenAfter, q.attack.slice(0, 2));
  if (hunt) return {
    title: 'Can you play the mate for ' + them + '?',
    more: 'Try the move you had in mind, even if you’re unsure it’s legal. Choose a piece and its destination. Tap it twice to cancel.',
  };
  if (line.result === 'blocked') return {
    title: 'What stops the ' + attacker + ' from getting to ' + target + '?',
    more: 'Tap the square where the route is blocked. We’ll check every other possible attack as well.',
  };
  return {
    title: 'What can ' + us + ' play now? Try a move on the board.',
    more: 'Choose a piece and where you think it could go. Even an occupied square is fair to try. Tap a piece twice to cancel.',
  };
}

// Compare the two checks before naming a defender. A piece that can take
// the checker on one board may be unable to do so on the other.
function guardedCapture(q: Exercise, danger: Branch, safe: Branch) {
  if (danger.result !== 'mate' || safe.result !== 'escape' || !safe.answer.san.startsWith('Kx')) return;
  const target = move(safe.answer).to;
  if (target !== q.attack.slice(2)) return;
  const guard = kingStepAttacker(danger.check.fenAfter, target);
  if (guard) return { guard: guard.role + ' on ' + guard.square, target };
}

function contrast(q: Exercise, line: Extract<Branch, { result: 'mate' }>, other: Branch) {
  const from = move(line.take).from;
  const guarded = guardedCapture(q, line, other);
  if (guarded) return 'After ' + line.take.san + ', the ' + guarded.guard + ' protects ' + guarded.target + '.';
  if (other.result === 'blocked' && other.blocker === from) {
    return line.take.san + ' leaves ' + from + ' clear.';
  }
  if (other.result === 'escape') {
    const defence = move(other.answer);
    if (defence.from === move(other.take).to && defence.to === q.attack.slice(2)) {
      return 'The ' + squareName(line.take.fenAfter, defence.from) + ' can’t take on ' + defence.to + '.';
    }
    if (defence.from === from) return line.take.san + ' moves the ' + squareName(q.start.fenAfter, from) + ' away.';
    if (other.answer.san.startsWith('K') && defence.to === move(other.take).from && occupant(line.take.fenAfter, defence.to)) {
      return 'The ' + squareName(line.take.fenAfter, defence.to) + ' leaves no room there for the king.';
    }
  }
  const target = move(line.check).to;
  const guard = kingStepAttacker(line.check.fenAfter, target);
  if (guard) return 'The king can’t take on ' + target + '. The ' + guard.role + ' on ' + guard.square + ' protects it.';
  return 'There’s no way to take the attacker, block the check or get the king out.';
}

/** Each caption is local to the displayed branch. Avoid a relative strength
 * claim: stopping mate on this move can still be a mistake for another reason. */
export function explain(q: Exercise, line: Branch, response?: Pick<Answer, 'predicted' | 'attempt'>) {
  const attack = q.attack.slice(0, 2);
  const end = q.attack.slice(2);
  const fen = line.take.fenAfter;
  const other = line === q.first ? q.second : q.first;
  let title: string;
  let more: string;
  if (line.result === 'mate') {
    title = line.check.san + ' is checkmate.';
    more = contrast(q, line, other);
  } else if (line.result === 'blocked') {
    title = 'The ' + squareName(fen, line.blocker) + ' blocks the way.';
    more = 'The ' + squareName(fen, attack) + ' can’t reach ' + end + '. No other move gives mate.';
  } else {
    const exit = move(line.answer).to;
    title = line.check.san + ' is check, but ' + line.answer.san + ' gets out.';
    more = line.answer.san + ' is the only legal answer. No move gives mate immediately after ' + line.take.san + '.';
    if (exit === move(line.take).from && line.answer.san.startsWith('K')) {
      title = 'Now ' + exit + ' is free. Your king gets out.';
      more = line.take.san + ' clears ' + exit + '. After ' + line.check.san + ', only ' + line.answer.san + ' works.';
    }
  }
  const tried = response?.attempt;
  const hunt = response?.predicted === 'yes';
  if (tried && tried !== (hunt ? q.attack : witness(line))) {
    if (tried.length >= 4 && tried !== 'mate' && (hunt || line.result !== 'blocked')) {
      const at = hunt || line.result === 'blocked' ? fen : line.check.fenAfter;
      const reason = reasonForTry(at, tried);
      const target = tried.slice(2, 4);
      const escape = other.result === 'escape' && other.answer.uci === tried && move(other.take).from === target;
      more = !hunt && escape && line.result === 'mate' && reason.includes('still on')
        ? line.check.san + ' is mate. Which capture would clear ' + target + '?'
        : line.result === 'escape' ? more : title + ' ' + more;
      title = reason;
    } else if (tried === 'mate' && line.result === 'escape') {
      title = 'There is a way out. ' + line.answer.san + ' works.';
    } else if (line.result === 'blocked' && tried.length === 2) {
      more = 'You picked ' + tried + '. ' + more;
    }
  }
  return { title, more };
}

export function compare(q: Exercise) {
  const a = q.first, b = q.second;
  const danger = a.result === 'mate' ? a : b.result === 'mate' ? b : undefined;
  const safe = a === danger ? b : a;
  if (q.alternative) return {
    title: 'Both captures allow mate.',
    more: 'There’s no need to take back. ' + notation(q.alternative) + ' prevents immediate mate.',
  };
  if (!danger) return {
    title: 'Neither capture allows mate in one.',
    more: 'Compare how each one stops the attack. Another move might still be stronger.',
  };
  if (safe.result === 'blocked') return {
    title: safe.take.san + ' keeps the way to ' + q.attack.slice(2) + ' blocked.',
    more: 'After ' + danger.take.san + ', the ' + squareName(danger.take.fenAfter, q.attack.slice(0, 2)) +
      ' can get through. ' + danger.check.san + ' ends the game.',
  };
  if (safe.result !== 'escape') throw new Error('Expected a defence');
  const guarded = guardedCapture(q, danger, safe);
  if (guarded) return {
    title: safe.take.san + ' allows ' + safe.answer.san + '.',
    more: 'After ' + danger.take.san + ', the ' + guarded.guard + ' protects ' +
      guarded.target + '. The same king move would walk into check.',
  };
  const { from, to } = move(safe.answer);
  if (move(safe.take).from === to && safe.answer.san.startsWith('K')) {
    return { title: safe.take.san + ' gives your king ' + to + '.', more: 'After ' + safe.check.san +
      ', ' + safe.answer.san + ' gets out. After ' + danger.take.san + ', ' + to + ' is occupied.' };
  }
  return {
    title: safe.take.san + ' leaves a defence against ' + trialMove(safe.check) + '.',
    more:  'The ' + squareName(safe.take.fenAfter, from) + ' can answer with ' + safe.answer.san +
      '. After ' + danger.take.san + ', the same attack is mate.',
  };
}

/** The last thing a Player could show, in moves they can recognise. */
export function takeaway(q: Exercise, a: Answer) {
  const other = q.second;
  if (a.practice === 'found') {
    if (other.result === 'escape') {
      const label = other.answer.san;
      const detail = a.attempt === other.answer.uci && q.first.result === 'mate'
        ? 'You tried this move after ' + q.first.take.san + ', where it didn’t work. '
        : '';
      return {
        title: 'You found ' + label + ' after ' + other.take.san + '.',
        more: detail + 'In the second position, ' + label + ' was the only way out of check.',
      };
    }
    if (other.result === 'blocked') return {
      title: 'You spotted the block on ' + other.blocker + '.',
      more: explain(q, other).more,
    };
    return { title: 'You recognised mate after ' + other.take.san + '.', more: explain(q, other).more };
  }
  const line = a.practice === 'missed' ? other : q.first;
  return { title: 'After ' + line.take.san, more: explain(q, line).title };
}
