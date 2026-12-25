// Grades other people's positions with the desktop's own Engine for Second chances (ADR 0016) and
// writes data/new-positions.json: half with a trap, half without.
// How the positions are picked from public Lichess games: docs/research/new-positions.md.
//
// Usage: node data-prep/new-positions.ts <positions.jsonl> <graded.jsonl>
//        Each line of the first file: { id, level, kind: 'trap' | 'ordinary', game: UCI moves, likely: { move: share } }.
//        The second keeps what is graded, so a run that stops goes on where it was, and more positions can be added.
//        node data-prep/new-positions.ts --check <graded.jsonl> [count] grades some again, two plies deeper.
import { createHash } from 'node:crypto';
import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { gradeFromAnalyses, type GradedMove } from '@chess-coach/shared/analysis';
import { INITIAL_FEN, playLine, positionKey } from '@chess-coach/shared/chess';
import type { Analysis } from '@chess-coach/shared/engine';
import { isBadGrade, isSoundGrade } from '@chess-coach/shared/grader';
import { isDecided } from '@chess-coach/shared/key-moments';
import { inLanes } from '@chess-coach/shared/lanes';
import type { NewPosition } from '../packages/backend/src/new-positions.ts';
import { EnginePool } from '../packages/backend/src/engine/pool.ts';
import { DESKTOP_ENGINE } from '../packages/backend/src/engine/service.ts';

interface Picked { id: string; level: number; kind: 'trap' | 'ordinary'; game: string; likely: Record<string, number> }
type Graded = Omit<NewPosition, 'position'> & { id: string; likely: Record<string, number>; no?: string };

/** A trap must cost this much, clear of a Mistake's 0.2, so a deeper look doesn't turn it into nothing. */
const TRAP_COSTS = 0.26;
/** Without a trap no usual move may cost more than this, clear of it from the other side. */
const AT_MOST = 0.14;
/** Moves played less often than this say nothing about a level. */
const USUAL = 0.05;
/** Enough of a line for every reason the app gives. */
const PLIES = 12;

const [first, second, count] = process.argv.slice(2);
const check = first === '--check';
const lines = <T>(file: string) => (existsSync(file) ? readFileSync(file, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l) as T) : []);
const engine = await EnginePool.start(Number(process.env.LANES ?? 4));
const hash = (id: string) => createHash('sha256').update(id).digest('hex');

async function grade(p: Picked): Promise<Graded> {
  const moves = p.game.split(' ');
  const fen = playLine(INITIAL_FEN, moves).at(-1)!.fenAfter;
  const before = await engine.analyse(fen, DESKTOP_ENGINE);
  const quick = { ...DESKTOP_ENGINE, multiPv: 1 };
  const tried: { uci: string; share: number; after: Analysis | undefined; move: GradedMove }[] = [];
  for (const [uci, share] of Object.entries(p.likely).sort((a, b) => b[1] - a[1])) {
    // One of the Engine's own lines has its score already.
    const known = before.lines.some((l) => l.pv[0] === uci);
    const after = known ? undefined : await engine.analyse(playLine(fen, [uci])[0]!.fenAfter, quick);
    tried.push({ uci, share, after, move: gradeFromAnalyses(moves.length + 1, uci, before, after) });
  }
  const line = (l: { pv: string[]; score: { cp?: number | undefined; mate?: number | undefined } }) => [l.pv.slice(0, PLIES).join(' '), l.score.mate === undefined ? l.score.cp! : `#${l.score.mate}`] as [string, number | string];
  const bad = tried.filter((t) => isBadGrade(t.move.grade));
  const all = tried.reduce((n, t) => n + t.share, 0);
  const share = (of: typeof tried) => of.reduce((n, t) => n + t.share, 0) / all;
  const trap = bad[0];
  const answer = trap && (trap.after ?? await engine.analyse(trap.move.fenAfter, quick)).lines[0];
  const usual = tried.filter((t) => t.share >= USUAL);
  const no = p.kind === 'trap'
    ? !trap || !answer || trap.move.winLoss < TRAP_COSTS ? 'no trap' : isDecided(trap.move) ? 'decided' : undefined
    : bad.length || usual.some((t) => t.move.winLoss > AT_MOST) ? 'a usual move loses' : share(tried.filter((t) => isSoundGrade(t.move.grade))) < 0.5 ? 'few usual moves are sound' : undefined;
  return {
    id: p.id, likely: p.likely, level: p.level, game: p.game, best: before.lines.map(line),
    ...(p.kind === 'trap' && trap && answer ? { trap: { uci: trap.uci, danger: Math.round(share(bad) * 100) / 100, after: line(answer!) } } : {}),
    ...(no ? { no } : {}),
  };
}

if (check) {
  const kept = lines<Graded>(second!).filter((g) => !g.no).sort((a, b) => hash(`check ${a.id}`).localeCompare(hash(`check ${b.id}`))).slice(0, Number(count ?? 50));
  let wrong = 0;
  await inLanes(kept, engine.lanes, async (g) => {
    // Right: the trap is still a Mistake at least, and without one no usual move is.
    const moves = g.game.split(' ');
    const fen = playLine(INITIAL_FEN, moves).at(-1)!.fenAfter;
    const options = { ...DESKTOP_ENGINE, depth: DESKTOP_ENGINE.depth + 2 };
    const deeper = await engine.analyse(fen, options);
    const bad: string[] = [];
    for (const uci of g.trap ? [g.trap.uci] : Object.keys(g.likely).filter((u) => g.likely[u]! >= USUAL)) {
      const after = await engine.analyse(playLine(fen, [uci])[0]!.fenAfter, options);
      if (isBadGrade(gradeFromAnalyses(1, uci, deeper, after).grade)) bad.push(uci);
    }
    if (g.trap ? !bad.length : bad.length) {
      wrong++;
      console.log('not right:', g.id, g.trap ? `${g.trap.uci} is no trap` : `${bad.join(' ')} loses`);
    }
  });
  console.log(`${kept.length - wrong} of ${kept.length} stay right two plies deeper`);
} else {
  const done = new Set(lines<Graded>(second!).map((g) => g.id));
  const left = lines<Picked>(first!).filter((p) => !done.has(p.id));
  const start = Date.now();
  let n = 0;
  await inLanes(left, engine.lanes, async (p) => {
    appendFileSync(second!, `${JSON.stringify(await grade(p))}\n`);
    if (++n % 50 === 0) console.log(`${n} of ${left.length}, ${Math.round((Date.now() - start) / 1000)} s`);
  });
  const graded = lines<Graded>(second!).sort((a, b) => hash(a.id).localeCompare(hash(b.id)));
  const levels = [...new Set(graded.map((g) => g.level))].sort((a, b) => a - b);
  // As many with a trap as without at every level, for either side to move. In every four of a level
  // two have one, in any order: by chance alone some Player's whole first evening would have none.
  const kept = levels.flatMap((level) => {
    const both = [0, 1].map((turn) => {
      const here = graded.filter((g) => !g.no && g.level === level && g.game.split(' ').length % 2 === turn);
      const [traps, none] = [here.filter((g) => g.trap), here.filter((g) => !g.trap)];
      const each = Math.min(traps.length, none.length);
      return [traps.slice(0, each), none.slice(0, each)] as const;
    });
    const [traps, none] = [0, 1].map((k) => both.flatMap((b) => b[k]!).sort((a, b) => hash(a.id).localeCompare(hash(b.id))));
    return Array.from({ length: Math.ceil(traps!.length / 2) }, (_, n) => [...traps!.slice(2 * n, 2 * n + 2), ...none!.slice(2 * n, 2 * n + 2)].sort((a, b) => hash(`order ${a.id}`).localeCompare(hash(`order ${b.id}`)))).flat();
  });
  const positions = kept.map(({ level, game, best, trap }): NewPosition => ({ level, position: positionKey(playLine(INITIAL_FEN, game.split(' ')).at(-1)!.fenAfter), game, best, ...(trap ? { trap } : {}) }));
  writeFileSync(new URL('../data/new-positions.json', import.meta.url), `{"source":"https://database.lichess.org/","licence":"CC0-1.0","positions":[\n${positions.map((p) => JSON.stringify(p)).join(',\n')}\n]}\n`);
  console.log(`${positions.length} positions kept of ${graded.length} graded:`, levels.map((l) => `${l}: ${positions.filter((p) => p.level === l).length}`).join(', '));
  console.log(Object.entries(Object.groupBy(graded.filter((g) => g.no), (g) => g.no!)).map(([why, g]) => `${g!.length} left out: ${why}`).join('\n'));
}
engine.dispose();
