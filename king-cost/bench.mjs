import { fixtures } from './fixtures.mjs';
import matches from './matches.mjs';
import { piecesOf, legalMoves } from '@chess-coach/shared/chess';

function eq(x, y, msg) {
  if (JSON.stringify(x) !== JSON.stringify(y)) throw Error(msg);
}
function guard(cases) {
  let compared = 0;
  const info = [];
  for (const [name, moves, cursor, count, expected] of cases) {
    const options = [];
    // Enumerate on the unmodified selector. An eligible cursor returns itself.
    for (const m of moves) {
      if (m.side !== 'white' || !m.san.endsWith('+')) continue;
      const original = matches[0](moves, 'white', 'stay', m.ply);
      if (!original || original.ply !== m.ply) continue;
      const p = original.initial;
      const k = piecesOf(p.fen).find(piece => piece.color === p.side && piece.role === 'king');
      const legal = legalMoves(p.fen);
      options.push([m.ply, legal.filter(u => u.startsWith(k.square)).length, legal.length]);
      for (const match of matches.slice(1)) {
        eq(match(moves, 'white', 'stay', m.ply), original, name + ' explicit ' + m.ply);
        compared++;
      }
    }
    eq(options.length, count, name + ' eligibility');
    if (name === 'stress') eq(options.every(([,k,n]) => !k && (n===7 || n===8)),true,'no king');
    if (name === 'kingOnly') eq(options.every(([,k,n]) => k===1 && n===1),true,'forced king');
    const cursorRow = options.find(row => row[0] === cursor);
    const oracle = [0,1,2].map(min =>
      (cursorRow ?? options.find(([,king,total]) => !min || (king && total >= min)) ?? options[0])?.[0] ?? 0);
    eq(oracle, expected, name + ' targets');
    const targets = [...expected, ...expected.slice(1)];
    for (const [i, match] of matches.entries()) {
      const wanted = matches[0](moves, 'white', 'stay', targets[i]);
      const result = match(moves, 'white', 'stay', cursor);
      eq(result, wanted, name + ' full match ' + i);
      if (result && !result.choice.prompts.includes(result.initial)) throw Error('prompt identity');
      compared++;
    }
    info.push({ name, plies: moves.length, cursor, eligible: count, targets, options });
  }
  // Every cursor in the mixed case, both sides and all four questions.
  const moves = cases.find(c => c[0] === 'mixed')[1];
  for (const side of ['white','black']) {
    for (const q of ['take','other','exceptKing','stay']) {
      for (let cursor = 0; cursor <= moves.length + 1; cursor++) {
        const base = matches[0](moves, side, q, cursor);
        for (const [i, match] of matches.entries()) {
          const auto = side === 'white' && q === 'stay' && base?.ply !== cursor;
          const expected = auto ? [1,5,7,5,7][i] : cursor;
          eq(match(moves, side, q, cursor), matches[0](moves, side, q, expected), 'mixed cross-check');
          compared++;
        }
      }
    }
  }
  for (const match of matches) {
    const corrupt = [...moves.slice(0,-1), { ...moves.at(-1), san:'bogus' }];
    eq(match(corrupt, 'white', 'stay', 1), undefined, 'corrupt suffix');
    eq(match(corrupt, 'white', 'stay', 0), undefined, 'corrupt suffix fallback');
    compared += 2;
  }
  return { compared, info };
}

// Williams orders for 5 variants. Each occurs equally often at every
// position and directly before every other variant within a block of 10.
const orders = [];
for (let i = 0; i < 5; i++) {
  const row = [0,1,4,2,3].map(x => (x+i)%5);
  orders.push(row, [...row].reverse());
}

export function run(warm, n) {
  const cases = fixtures();
  const { compared, info } = guard(cases);
  const snapshot = JSON.stringify(cases);
  let seed = 741823;
  function shuffle(list) {
    const a = [...list];
    for (let i = a.length - 1; i > 0; i--) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const j = Math.floor((seed / 4294967296) * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }
  const samples = cases.map(() => matches.map(() => []));
  const indexes = cases.map((_, i) => i);
  for (let b = 0; b < warm + n; b += orders.length) {
    for (const order of shuffle(orders)) {
      for (const which of shuffle(indexes)) {
        const [,moves,cursor] = cases[which];
        for (const v of order) {
          const match = matches[v];
          const start = performance.now();
          const result = match(moves, 'white', 'stay', cursor);
          const duration = performance.now() - start;
          if ((result?.ply ?? 0) !== info[which].targets[v] || (result && result.initial.question !== 'stay'))
            throw Error('timed call returned incorrect position');
          if (b >= warm) samples[which][v].push(Math.round(duration * 1000));
        }
      }
    }
  }
  if (JSON.stringify(cases) !== snapshot) throw Error('input mutated');
  return { info, compared, orders, samples };
}
