// What somebody the Player knows most often begins with, in words, for the form of an Engine Game.
import { INITIAL_FEN, otherSide, playLine, positionKey, SIDE_NAMES, uciToSan, type Side } from '@chess-coach/shared/chess';
import type { Somebody } from '@chess-coach/shared/own-openings';

/** Fewer games than this don't show what somebody usually plays. */
const LEAST = 5;

/** One sentence on how they open against a Player with `side`; nothing when too few of their games show it. */
export function howTheyOpen({ plays }: Pick<Somebody, 'plays'>, side: Side): string {
  const theirs = otherSide(side);
  const usual = (first: string[]): string | undefined => {
    const fen = playLine(INITIAL_FEN, first).at(-1)?.fenAfter ?? INITIAL_FEN;
    const answers = Object.entries(plays[theirs][positionKey(fen)] ?? {});
    const all = answers.reduce((sum, [, n]) => sum + n, 0);
    const [move, n] = answers.sort((a, b) => b[1] - a[1])[0] ?? ['', 0];
    return all < LEAST ? undefined : `1${theirs === 'white' ? '.' : '…'}\u00a0${uciToSan(fen, move)} in ${n} of ${all} games`;
  };
  if (theirs === 'white') {
    const first = usual([]);
    return first ? `With White they open ${first}.` : '';
  }
  const against = [['e2e4', '1.\u00a0e4'], ['d2d4', '1.\u00a0d4']].flatMap(([uci, name]) => {
    const answer = usual([uci!]);
    return answer ? [`${name} with ${answer}`] : [];
  });
  return against.length ? `With ${SIDE_NAMES.black} they answer ${against.join(', and ')}.` : '';
}
