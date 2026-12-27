// Checks every amount that the app names at other people's positions ("Black loses a rook for a pawn.") with
// a search much deeper than the one its lines come from. Those lines are short, so a piece that is won back
// a few moves on, or a better answer, isn't in them. Where two deep searches agree that less goes than the
// app says, the deeper line takes the place of the app's, and the words, which are read from it, come right.
// Where the new words are no better, take the position out by hand, and as many others as keep the share of traps.
//
// Run it after data-prep/three-moves.ts and before data-prep/taking-back.ts. packages/web/test/three-moves.test.ts
// fails for a position that hasn't been through it.
//
// Usage: node data-prep/amounts.ts
//        What was searched stays in data-prep/new-positions-deep.json, so only what is new takes time:
//        a minute or more a move.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { playUci } from '@chess-coach/shared/chess';
import { inLanes } from '@chess-coach/shared/lanes';
import type { NewPosition } from '../packages/backend/src/new-positions.ts';
import { EnginePool } from '../packages/backend/src/engine/pool.ts';
import { amountsSaid, tooMuch, type DeepLines } from './amounts-said.ts';

/** The second search is only for what the first one doubts. */
const DEPTHS = [28, 30];
/** Long enough for the moments that count. */
const KEPT_PLIES = 24;
/** As long as the app's own lines (new-positions.ts). */
const PLIES = 12;

const file = new URL('../data/new-positions.json', import.meta.url);
const deepFile = new URL('./new-positions-deep.json', import.meta.url);
const { positions, ...about } = JSON.parse(readFileSync(file, 'utf8')) as { positions: NewPosition[] };
const deep: DeepLines = existsSync(deepFile) ? JSON.parse(readFileSync(deepFile, 'utf8')) as DeepLines : {};
const engine = await EnginePool.start(Number(process.env.LANES ?? 4));
const save = () => {
  const rows = Object.entries(deep).sort(([a], [b]) => (a < b ? -1 : 1)).map(([key, lines]) => `${JSON.stringify(key)}:${JSON.stringify(lines)}`);
  writeFileSync(deepFile, `{\n${rows.join(',\n')}\n}\n`);
};

let mended = 0;
await inLanes(positions, engine.lanes, async (p) => {
  /** The moves about which the app says too much. */
  const wrong = async () => {
    const out = new Set<string>();
    for (const said of amountsSaid(p)) {
      const lines = deep[said.key] ??= [];
      for (const [i, depth] of DEPTHS.entries()) {
        if (lines.length === i && (i === 0 || tooMuch(said, lines))) {
          const { fenAfter } = playUci(said.fen, said.uci)!;
          lines.push((await engine.analyse(fenAfter, { depth, multiPv: 1 })).lines[0]!.pv.slice(0, KEPT_PLIES).join(' '));
          save();
        }
      }
      if (lines.length === DEPTHS.length && tooMuch(said, lines)) out.add(said.uci);
    }
    return out;
  };
  const moves = await wrong();
  if (!moves.size) return;
  for (const uci of moves) {
    const line = deep[`${p.position} ${uci}`]!.at(-1)!.split(' ');
    for (const m of [p.trap, ...(p.three ?? [])]) if (m?.uci === uci) m.after = [line.slice(0, PLIES).join(' '), m.after[1], 'deeper'];
    for (const l of p.best) if (l[0].split(' ')[0] === uci) [l[0], l[2]] = [[uci, ...line].slice(0, PLIES).join(' '), 'deeper'];
  }
  mended++;
  for (const uci of await wrong()) console.log('still too much, take it out:', p.position, uci);
});
engine.dispose();
save();
writeFileSync(file, `${JSON.stringify(about).slice(0, -1)},"positions":[\n${positions.map((p) => JSON.stringify(p)).join(',\n')}\n]}\n`);
console.log(`${mended} positions got a deeper line`);
