import { isCheck, legalMoves, outcomeOf, piecesOf, SIDE_NAMES, turnOf, type PlayedMove } from '@chess-coach/shared/chess';
import { readLine } from '@chess-coach/shared/coach/explain';
import { assess, type Prompt } from './positions.ts';

export function squares(move: PlayedMove) {
  return { from: move.uci.slice(0, 2), to: move.uci.slice(2, 4) };
}

const shortCaption = { 'Your move': 'Yours', 'One way': 'Legal reply', 'In the game': 'Game' };

interface Step {
  move: PlayedMove;
  caption: keyof typeof shortCaption;
  short: string;
}

/** Include legal alternatives even when the game didn't use them. A guessed
 * illegal move is text only, never a step in a line. */
export function explain(prompt: Prompt, answer: string) {
  const result = answer === 'help' ? undefined : assess(prompt, answer);
  const example = result?.correct && result.move ? result.move : prompt.witnesses[0];
  const player = result?.move;
  const steps: Step[] = [];
  function add(move: PlayedMove, caption: Step['caption']) {
    if (steps.some(s => s.move.fenBefore === move.fenBefore && s.move.uci === move.uci)) return;
    steps.push({ move, caption, short: shortCaption[caption] });
  }
  if (player && player.uci !== prompt.played[0]?.uci) add(player, 'Your move');
  // One example proves the king can stay. If it was played, let the game
  // show it instead of leading with a different, possibly costly block.
  const count = prompt.question === 'stay' ? 1 : 2;
  for (const move of prompt.witnesses.slice(0, count)) {
    if (move.uci !== prompt.played[0]?.uci) add(move, 'One way');
  }
  for (const move of prompt.played) add(move, 'In the game');

  const king = piecesOf(prompt.fen).find(p => p.color === prompt.side && p.role === 'king')!.square;
  const heading = {
    other: example ? 'Another piece can take.' : 'Only the king can take.',
    exceptKing: example ? 'There’s another reply.' : 'The king has to take.',
    stay: example ? 'The king can stay on ' + king + '.' : 'The king has to move.',
    take: example ? 'You can take back now.' : 'No immediate recapture.',
  }[prompt.question];
  const status = !result ? 'Answer shown' : result.result === 'demonstrated' ? 'You showed the move'
    : result.result === 'none' ? 'You ruled it out' : result.result === 'missed' ? 'You said none'
      : 'You tried ' + (player?.san ?? answer.slice(0, 2) + ' to ' + answer.slice(2));
  // In a Review there can be many ways to answer. A different legal witness
  // is just as valid as the first example selected by the rules.
  const reason = result?.correct && player && player.uci !== prompt.witnesses[0]?.uci ? result.detail : prompt.why;
  // Highlight the very squares named in the explanation on the original
  // diagram. Only the fixed text from this position is read, never a model.
  const marks = new Set(reason.match(/\b[a-h][1-8]\b/g) ?? []);
  if (example) {
    marks.add(squares(example).from);
    marks.add(squares(example).to);
  } else if (!marks.size) {
    marks.add(king);
    marks.add(squares(prompt.last).to);
  }
  if (result?.result === 'illegal') {
    for (const sq of result.detail.match(/\b[a-h][1-8]\b/g) ?? []) marks.add(sq);
    marks.add(answer.slice(0, 2));
  }
  return {
    heading, status, reason, steps, marks: Array.from(marks),
    attempt: result && (result.result === 'different' || result.result === 'illegal' && prompt.explains !== answer) ? result.detail : '',
    shown: result?.correct ? player : undefined,
  };
}

/** The original answer belongs to Start. A replay may show a different
 * defense, or even a fresh check after that defense. */
export function replayText(prompt: Prompt, move: PlayedMove) {
  const first = move.fenBefore === prompt.fen;
  if (!first && move !== prompt.played[1]) return;
  const [ply] = readLine(move.fenBefore, [move.uci]);
  if (!ply) return;
  const end = outcomeOf(ply.fenAfter);
  const side = SIDE_NAMES[turnOf(ply.fenAfter)];
  const answer = first ? assess(prompt, move.uci) : undefined;

  // Check whether the last mover can take the blocker, even if the
  // player tried a defense that wasn't played in the game.
  if (prompt.question === 'stay' && answer?.correct && !ply.captured && !end) {
    const from = squares(prompt.last).to;
    const capture = legalMoves(ply.fenAfter).find(uci => uci.startsWith(from + ply.to));
    const reply = capture && readLine(ply.fenAfter, [capture])[0];
    if (reply && reply.capturedAt === ply.to) {
      // A legal capture can itself lose a queen. Give a concrete exchange
      // when the defender can take back, without recommending either move.
      const back = legalMoves(reply.fenAfter).find(uci => uci.slice(2, 4) === reply.to);
      const retake = back && readLine(reply.fenAfter, [back])[0];
      const reason = retake && retake.capturedAt === reply.to
        ? `If ${side} plays ${reply.san}, ${retake.san} trades the ${reply.captured} for the ${retake.captured}.`
        : `${side} can take the ${reply.captured} on ${ply.to} with ${reply.san}.`;
      return { heading: answer.detail, reason };
    }
  }

  const heading = ply.captured
    ? `${ply.san} takes the ${ply.captured} on ${ply.capturedAt}.`
    : `${SIDE_NAMES[ply.side]} played ${ply.san}.`;
  if (end?.winner) return { heading, reason: 'Checkmate.' };
  if (end?.reason === 'stalemate') return { heading, reason: 'Stalemate.' };
  if (end?.reason === 'insufficient') return { heading, reason: 'Neither side has enough material to give mate.' };
  if (end?.reason === 'draw') return { heading, reason: 'Practice ends the line at the fifty-move limit.' };
  if (answer?.correct && (prompt.question === 'other' || prompt.question === 'stay')) {
    const king = piecesOf(ply.fenAfter).find(p => p.color === ply.side && p.role === 'king')!;
    return { heading, reason: `The ${ply.role} from ${ply.from} answered the check. The king stayed on ${king.square}.` };
  }
  if (answer?.correct && prompt.question === 'take') {
    return { heading, reason: `After ${prompt.last.san}, the ${ply.role} could take straight back from ${ply.from}.` };
  }
  if (answer) return { heading, reason: answer.detail };
  if (isCheck(ply.fenAfter)) {
    const king = piecesOf(ply.fenAfter).find(p => p.color === prompt.side && p.role === 'king')!;
    const stay = legalMoves(ply.fenAfter).some(uci => !uci.startsWith(king.square));
    const reason = stay ? `${side} can get out of check without moving the king.` : `${side} is in check. Only the king can move.`;
    return { heading, reason };
  }
  return { heading, reason: `${side} answered ${prompt.last.san} with ${prompt.played[0]!.san}.` };
}
