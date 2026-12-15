import { INITIAL_FEN, playLine, turnOf } from '@chess-coach/shared/chess';
import { parseSinglePgn } from '@chess-coach/shared/pgn';
import { SAMPLE_GAME_PGN } from '@chess-coach/shared/sample-game';

function line(fen, ucis) {
  const moves = playLine(fen, ucis);
  if (moves.length !== ucis.length) throw Error('Illegal fixture at ply ' + (moves.length + 1));
  return moves.map((m, i) => {
    const item = { ...m, ply: i + 1, side: turnOf(m.fenBefore) };
    Object.defineProperty(item, 'candidates', { get() { throw Error('Used an Engine line'); } });
    return item;
  });
}
function step(path, i) {
  return path[i % path.length] + path[(i + 1) % path.length];
}
// Reproduce the long legal line in packages/web/test/game-question.test.ts.
function long() {
  const u = [];
  for (let n = 0; n < 6; n++) {
    for (let i = 0; i < 24; i++) {
      u.push(step(['a1','b1','c1','c2','b2','a2'], i), step(['a8','b8','c8','d8','d7','c7','b7','a7'], i));
    }
    if (n < 5) u.push('h'+(2+n)+'h'+(3+n), 'g'+(7-n)+'g'+(6-n));
  }
  return line('k7/6p1/8/8/8/8/7P/K7 w - - 0 1', [...u, 'h7h8r']);
}
// White checks along rank eight. Black has seven or eight legal replies,
// all by other pieces. Independent king and knight cycles avoid draw claims.
function stress(forced = false) {
  const knight = forced ? ['e5','g4','h2','f3'] : ['f7','h6','g4','e5'];
  const u = [];
  for (let i = 0; i < 16; i++) {
    u.push('a3a8',forced ? 'h8h7' : 'd4d8','a8a3',forced ? 'h7h8' : 'd8d4',
      step(['a1','b1','c1','c2','b2','a2'], i),step(knight, i));
  }
  // In the second line Black must walk the king away on every check.
  if (forced) return line('7k/6p1/8/4n3/8/R7/8/K7 w - - 0 1', u);
  return line('7k/4qnpp/2b5/8/3r4/R4r2/8/K7 w - - 0 1', u);
}

// Two CC0 Lichess fragments already included in the pinned practice set.
import data from './packages/web/src/reasoning/data.json' with {type:'json'};
function fragment(id) {
  const row = data.practice.exceptKing.find(r => r.id === id);
  return line(INITIAL_FEN, (row.moves + ' ' + row.played).split(' '));
}
export function fixtures() {
  const italian = parseSinglePgn(SAMPLE_GAME_PGN);
  const common = line(italian.startFen, italian.moves);
  const block = fragment('066d98771f8e7caf');
  const forced = fragment('ccb5a7d925313855');
  const quiet = long();
  const all = stress();
  const mixed = line('7k/6pp/8/8/4r3/R7/8/1K6 w - - 0 1',
    'a3a8 e4e8 b1b2 h7h6 a8e8 h8h7 e8h8'.split(' '));
  // Name, moves, explicit cursor, expected eligible count, three expected plies.
  return [
    ['italian', common, 0, 1, [21,21,21]],
    ['block', block, 0, 2, [9,13,13]],
    ['blockChosen', block, 13, 2, [13,13,13]],
    ['forced', forced, 0, 2, [9,9,11]],
    ['forcedChosen', forced, 11, 2, [11,11,11]],
    ['mixed', mixed, 0, 3, [1,5,7]],
    ['late', quiet, 0, 1, [299,299,299]],
    ['none', quiet.slice(0,-1), 0, 0, [0,0,0]],
    ['stress', all, 0, 16, [1,1,1]],
    ['kingOnly', stress(true), 0, 16, [1,1,1]],
    ['cursor', all, 61, 16, [61,61,61]],
  ];
}
