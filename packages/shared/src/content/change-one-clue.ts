// Composed from the starting position. Only the bishop's destination differs in each pair.
// The same queen capture is a test on both boards, not a recommendation on the safe one.
import { INITIAL_FEN, outcomeOf, playLine, type Side } from '../chess.ts';

function twin(side: Side, bishop: string) {
  const black = side === 'black';
  const setup = black
    ? ['e2e4', 'e7e5', 'd1h5', 'b8c6', 'f1' + bishop]
    : ['e2e4', 'e7e5', 'b1c3', 'f8' + bishop, 'f1c4', 'd8h4'];
  const knight = black ? 'g8f6' : 'g1f3';
  const capture = black ? 'h5f7' : 'h4f2';
  const history = playLine(INITIAL_FEN, setup);
  const fen = history.at(-1)!.fenAfter;
  const reply = playLine(fen, [knight, capture])[1]!;
  const mate = outcomeOf(reply.fenAfter)?.reason === 'checkmate';
  const replay = mate ? [knight, capture] : [knight, capture, black ? 'e8f7' : 'e1f2'];
  const block = black ? 'g7g6' : 'g2g3';
  return { side, bishop, setup, history, fen, knight, target: capture.slice(2), mate, replay, block };
}

export const cluePairs = {
  black: [twin('black', 'c4'), twin('black', 'b5')],
  white: [twin('white', 'c5'), twin('white', 'b4')],
} as const;
