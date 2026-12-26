// Adds three moves to judge to other people's positions, for a Player below COMPARES_BELOW: moves that
// players of the level think of, some of which lose something. Run it after data-prep/new-positions.ts,
// and data-prep/taking-back.ts after it.
// Nobody has shown yet that judging them makes a Player hang fewer pieces, so the app doesn't say it does.
//
// Usage: node data-prep/three-moves.ts <graded.jsonl> <moves.jsonl>
//        The first file is the one new-positions.ts keeps. The second keeps the Engine's answers here.
import { createHash } from 'node:crypto';
import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { gradeFromAnalyses } from '@chess-coach/shared/analysis';
import { INITIAL_FEN, outcomeOf, playLine, turnOf } from '@chess-coach/shared/chess';
import type { Score } from '@chess-coach/shared/engine';
import { isBadGrade, negateScore, winningChances } from '@chess-coach/shared/grader';
import { inLanes } from '@chess-coach/shared/lanes';
import type { AnsweredMove } from '@chess-coach/shared/protocol';
import { COMPARES_BELOW } from '@chess-coach/shared/second-chance';
import { NewPositions, type NewPosition } from '../packages/backend/src/new-positions.ts';
import { EnginePool } from '../packages/backend/src/engine/pool.ts';
import { DESKTOP_ENGINE } from '../packages/backend/src/engine/service.ts';
import { atRest, behind } from '../packages/shared/src/material-down.ts';
import { whatItLoses } from '../packages/web/src/lib/what-it-loses.ts';
import { costsMoreThanAPawn, losesLater, staysBehind } from './behind-later.ts';

/** What a move costs decides, clear of a Mistake's 0.2 on both sides, as in new-positions.ts. */
const LOSES = 0.26;
const SAFE = 0.14;
const PLIES = 12;
/** How many of the three lose something, in every eight positions of a level: as if each did by the toss of a coin. */
const EIGHT = [3, 0, 2, 2, 2, 1, 1, 1];

interface Graded { id: string; level: number; game: string; likely: Record<string, number>; best: NewPosition['best'] }
interface Move { uci: string; share: number; after: [string, number | string]; kind: 'loses' | 'safe' | 'unclear' }

const [first, second] = process.argv.slice(2) as [string, string];
const lines = <T>(file: string) => (existsSync(file) ? readFileSync(file, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l) as T) : []);
const hash = (id: string) => createHash('sha256').update(id).digest('hex');
const scoreOf = (kept: number | string): Score => (typeof kept === 'number' ? { cp: kept } : { mate: Number(kept.slice(1)) });

const saysWhat = (m: AnsweredMove) => / loses | can take it\.| takes the | which takes | down\b| checkmate/.test(whatItLoses(m));

/** Only the Engine's best line and its line after the move, which is all the app has to grade it by. */
async function look(engine: EnginePool, { game, best, likely }: Graded): Promise<Move[]> {
  const moves = game.split(' ');
  const fen = playLine(INITIAL_FEN, moves).at(-1)!.fenAfter;
  const side = turnOf(fen);
  const before = { fen, depth: 0, lines: best.map(([pv, score]) => ({ pv: pv.split(' '), score: scoreOf(score), depth: 0 })) };
  const out: Move[] = [];
  for (const [uci, share] of Object.entries(likely)) {
    const { fenAfter } = playLine(fen, [uci])[0]!;
    if (outcomeOf(fenAfter)) continue;
    const after = await engine.analyse(fenAfter, { ...DESKTOP_ENGINE, multiPv: 1 });
    const { pv, score } = after.lines[0]!;
    const replies = pv.slice(0, PLIES);
    // What the search before the move said, where it saw the move, and what the search after it says.
    const grades = [gradeFromAnalyses(1, uci, before, after), gradeFromAnalyses(1, uci, { ...before, lines: before.lines.filter((l, i) => !i || l.pv[0] !== uci) }, after)];
    const rest = atRest(fenAfter, replies);
    // A move that only misses a chance loses nothing anybody could point at, and a pawn given for something is no loss to ask about.
    const gone = (score.mate !== undefined && score.mate > 0) || (rest !== undefined && behind(side, rest) > behind(side, fen));
    // Nobody is told that a move loses nothing beside a line that shows something taken for good.
    // The Engine's own best move costs nothing by its grade, so what the search after it says counts too.
    const cost = winningChances(before.lines[0]!.score) - winningChances(negateScore(score));
    const lost = gone || cost > SAFE || staysBehind(side, fen, fenAfter, replies, 5) || losesLater(side, fen, fenAfter, replies, negateScore(score)) || costsMoreThanAPawn(side, fen, fenAfter, replies);
    const kind = gone && grades.every((g) => g.winLoss >= LOSES && isBadGrade(g.grade)) ? 'loses' : !lost && rest && grades.every((g) => g.winLoss <= SAFE && !isBadGrade(g.grade)) ? 'safe' : 'unclear';
    out.push({ uci, share, after: [replies.join(' '), score.mate === undefined ? score.cp : `#${score.mate}`], kind });
  }
  return out;
}

const file = new URL('../data/new-positions.json', import.meta.url);
const { positions, ...about } = JSON.parse(readFileSync(file, 'utf8')) as { positions: NewPosition[] };
const byGame = new Map(positions.map((p) => [p.game, p]));
const graded = lines<Graded>(first).filter((g) => byGame.has(g.game) && g.level <= COMPARES_BELOW);
const done = new Set(lines<{ id: string }>(second).map((m) => m.id));
const engine = await EnginePool.start(Number(process.env.LANES ?? 4));
await inLanes(graded.filter((g) => !done.has(g.id)), engine.lanes, async (g) => {
  appendFileSync(second, `${JSON.stringify({ id: g.id, moves: await look(engine, g) })}\n`);
});
engine.dispose();

const looked = new Map(lines<{ id: string; moves: Move[] }>(second).map((m) => [m.id, m.moves]));
// A losing move the app can say nothing about but the score teaches nothing.
for (const g of graded) {
  const [read] = new NewPositions([{ ...byGame.get(g.game)!, three: looked.get(g.id)! }]).near(0, 1, () => false);
  for (const [i, m] of looked.get(g.id)!.entries()) if (m.kind === 'loses' && !saysWhat(read!.three![i]!)) m.kind = 'unclear';
}
/** The most usual moves of each kind, `losing` of which lose something. */
function pick(id: string, losing: number): Move[] | undefined {
  const of = (kind: Move['kind']) => looked.get(id)!.filter((m) => m.kind === kind).sort((a, b) => b.share - a.share);
  const three = [...of('loses').slice(0, losing), ...of('safe').slice(0, 3 - losing)];
  return three.length === 3 ? three.sort((a, b) => hash(id + a.uci).localeCompare(hash(id + b.uci))) : undefined;
}
for (const p of positions) delete p.three;
const counts: Record<string, number> = {};
for (const level of new Set(graded.map((g) => g.level))) {
  const ways = (id: string) => [0, 1, 2, 3].filter((n) => pick(id, n)).length;
  // Whoever can be asked in only one way goes first, or the rarer kinds run out. Not in the file's own
  // order: then all with nothing to find would come first.
  let left = graded.filter((g) => g.level === level && ways(g.id)).sort((a, b) => ways(a.id) - ways(b.id) || hash(`three ${a.id}`).localeCompare(hash(`three ${b.id}`)));
  for (;;) {
    const eight: { g: Graded; three: Move[] }[] = [];
    for (const n of EIGHT) {
      const g = left.find((x) => pick(x.id, n) && !eight.some((e) => e.g === x));
      if (g) eight.push({ g, three: pick(g.id, n)! });
    }
    if (eight.length < EIGHT.length) break;
    left = left.filter((g) => !eight.some((e) => e.g === g));
    for (const { g, three } of eight) byGame.get(g.game)!.three = three.map(({ uci, after }) => ({ uci, after }));
    counts[level] = (counts[level] ?? 0) + EIGHT.length;
  }
}
writeFileSync(file, `${JSON.stringify(about).slice(0, -1)},"positions":[\n${positions.map((p) => JSON.stringify(p)).join(',\n')}\n]}\n`);
console.log('Positions with three moves, by level:', counts);
