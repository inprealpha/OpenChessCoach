// Picks the Puzzles for the theme and endgame Lessons from the CC0 Lichess puzzle database: each
// Lesson's Lichess themes, beginner-to-club ratings, spread across the rating range, leaving out the
// positions and games the Lessons already use. Re-runnable; writes data/theme-puzzles.json.
//
// Usage: node data-prep/theme-puzzles.ts <lichess_db_puzzle.csv | lichess_db_puzzle.csv.zst> [--keep-existing]
// --keep-existing keeps the Puzzles already in data/theme-puzzles.json (those whose Lesson still has
// their theme and doesn't walk through them) and only picks them where a Lesson has none yet of that
// difficulty, so a Player's Puzzles don't change under them when Lessons are added.
// The ideas the app finds in a Player's own games get more, kept Puzzles or not: whoever misses knight
// forks practises those alone, and four near their level are over in five minutes.
// Knight forks and free pieces that fail come with them: positions where people at the Puzzle's level often play the fork
// or take the piece (Maia-3, which `scripts/sandbox/prepare.sh` downloads) and lose material by it (the desktop's Engine).
// Source: https://database.lichess.org/#puzzles (the same columns as data-prep/puzzles.ts reads)
import { createReadStream, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { createInterface } from 'node:readline';
import { createZstdDecompress } from 'node:zlib';
import { gradeFromAnalyses } from '@chess-coach/shared/analysis';
import { legalMoves, piecesOf, playLine, playUci, turnOf } from '@chess-coach/shared/chess';
import { materialBalance } from '@chess-coach/shared/coach/explain';
import type { LessonData } from '@chess-coach/shared/content/lessons';
import { ALONE, failingIdea, forkedFrom, IDEA_PUZZLES, puzzleIdea, takesFree, withIdea, type AloneIdea } from '@chess-coach/shared/content/idea-puzzles';
import type { ListedIdea } from '@chess-coach/shared/player-picture';
import { validatePuzzles, type PuzzleData, type PuzzleFile } from '@chess-coach/shared/content/puzzles';
import { inLanes } from '@chess-coach/shared/lanes';
import { EnginePool } from '../packages/backend/src/engine/pool.ts';
import { DESKTOP_ENGINE } from '../packages/backend/src/engine/service.ts';
import { MaiaTemptingMoves } from '../packages/backend/src/tempting-moves/maia.ts';

const MIN_RATING = 600;
/** Players of 1900 are rated about 2050 in Puzzles, and half of them higher (puzzleTarget). */
const MAX_RATING = 2400;
const BUCKET = 200;
const PER_BUCKET = 4;
/** How many Puzzles an idea has in each bucket of its Lesson's. */
const PER_IDEA: Record<ListedIdea | AloneIdea, number> = { 'free-piece': 10, 'knight-fork': 10, fork: 6, skewer: 6, 'discovered-attack': 6 };
/** How many of an idea that fail each bucket has: as many as those that work. */
const FAILING = PER_IDEA['knight-fork'];
/** At least so many of the people at the Puzzle's level play the move that fails: a bait nobody takes teaches nothing. */
const TEMPTS = 0.15;
/** It costs this much of the Winning Chances, a Blunder's worth. */
const COSTS = 0.3;
const ideas = (Object.keys(PER_IDEA) as (keyof typeof PER_IDEA)[]).map((idea) => ({ idea, lessonId: idea in ALONE ? ALONE[idea as AloneIdea].lessonId : IDEA_PUZZLES[idea] }));

const file = process.argv[2];
if (!file) {
  console.error('Usage: node data-prep/theme-puzzles.ts <lichess_db_puzzle.csv | .csv.zst>');
  process.exit(1);
}

const read = <T>(path: string): T => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8')) as T;
const index = read<{ id: string }[]>('../data/lessons/index.json');
const lessons = index.map((l) => read<LessonData>(`../data/lessons/${l.id}.json`)).filter((l) => l.puzzleThemes.length);
// The rarer theme decides first, so a fork that is also a skewer counts towards Skewers. The order is
// each theme's count among the database's popular puzzles rated 600 to 2000, rarest first.
const RARITY = [
  'bodenMate', 'doubleBishopMate', 'enPassant', 'dovetailMate', 'arabianMate', 'anastasiaMate', 'hookMate', 'interference',
  'smotheredMate', 'doubleCheck', 'knightEndgame', 'zugzwang', 'capturingDefender', 'clearance', 'bishopEndgame', 'intermezzo',
  'trappedPiece', 'discoveredCheck', 'backRankMate', 'quietMove', 'promotion', 'skewer', 'pawnEndgame', 'exposedKing',
  'hangingPiece', 'defensiveMove', 'attraction', 'deflection', 'rookEndgame', 'discoveredAttack', 'advancedPawn', 'pin',
  'sacrifice', 'kingsideAttack', 'mateIn1', 'mateIn2', 'fork',
];
const order = [...lessons].sort((a, b) => themeRank(a) - themeRank(b));
const lessonOf = (themes: readonly string[]) => order.find((l) => l.puzzleThemes.some((t) => themes.includes(t)));
function themeRank(l: LessonData): number {
  return Math.min(...l.puzzleThemes.map((t) => (RARITY.includes(t) ? RARITY.indexOf(t) : RARITY.length)));
}
// Positions a Lesson already walks through, Puzzles from a game a Lesson uses, and the opening
// Puzzles are not picked again.
const urls = lessons.flatMap((l) => l.parts.map((p) => p.credit.url));
const used = new Set([
  ...urls.map((u) => u.match(/lichess\.org\/training\/(\w+)$/)?.[1]).filter(Boolean),
  ...read<PuzzleFile>('../data/puzzles.json').puzzles.map((p) => p.id),
]);
const usedGames = new Set(urls.map((u) => u.match(/^https:\/\/lichess\.org\/(\w{8})(#\d+)?$/)?.[1]).filter(Boolean));
const gameOf = (url: string) => url.match(/lichess\.org\/(\w{8})/)?.[1];
const fresh = (p: { id: string; gameUrl: string }) => !used.has(p.id) && !usedGames.has(gameOf(p.gameUrl));
const kept: PuzzleData[] = process.argv.includes('--keep-existing')
  ? read<PuzzleFile>('../data/theme-puzzles.json').puzzles.filter(
      (p) => fresh(p) && lessons.find((l) => l.id === p.lessonId)?.puzzleThemes.some((t) => p.themes.includes(t)),
    )
  : [];
const bucketOf = (rating: number) => Math.floor((rating - MIN_RATING) / BUCKET);
const covered = new Set(kept.map((p) => `${p.lessonId} ${bucketOf(p.rating)}`));
const isCovered = (lessonId: string, rating: number) => covered.has(`${lessonId} ${bucketOf(rating)}`);
for (const p of kept) used.add(p.id);

interface Row extends PuzzleData {
  popularity: number;
  plays: number;
  deviation: number;
}

const candidates = new Map<string, Row[]>();
/** What could show a Lesson's idea, by its label alone: whether it does is worked out only for those that are looked at. */
const withTheme = new Map<string, Row[]>(ideas.map((i) => [i.lessonId, []]));
const withBait: Record<AloneIdea, Row[]> = { 'knight-fork': [], 'free-piece': [] };
const seen = new Set<string>();
const input = file.endsWith('.zst') ? createReadStream(file).pipe(createZstdDecompress()) : createReadStream(file);
const rl = createInterface({ input, crlfDelay: Infinity });
let header: string[] | undefined;
for await (const line of rl) {
  const cols = line.split(',');
  if (!header) {
    header = cols;
    continue;
  }
  const r = Object.fromEntries(header.map((h, i) => [h, cols[i] ?? ''])) as Record<string, string>;
  const id = r.PuzzleId as string;
  if (seen.has(id) || !fresh({ id, gameUrl: r.GameUrl ?? '' })) continue;
  seen.add(id);
  const rating = Number(r.Rating);
  if (rating < MIN_RATING || rating > MAX_RATING) continue;
  const themes = (r.Themes ?? '').split(' ').filter(Boolean);
  const lesson = lessonOf(themes);
  const labelled = lessons.filter((l) => withTheme.has(l.id) && l.puzzleThemes.some((t) => themes.includes(t)));
  // Whether the solver, who moves after the opponent, has a knight. Easy Puzzles hold few forks that fail, so all of those are looked at.
  // Beside a mate in one, no fork is worth a thought.
  const knight = lesson && !themes.includes('mateIn1') && Number(r.NbPlays) >= (rating < 1000 ? 300 : 2000) && r.FEN!.split(' ')[0]!.includes(r.FEN!.includes(' b ') ? 'N' : 'n');
  const free = lesson && !themes.includes('mateIn1') && Number(r.NbPlays) >= 2000;
  if ((!lesson || isCovered(lesson.id, rating)) && !labelled.length && !knight && !free) continue;
  const moves = (r.Moves ?? '').split(' ');
  if (moves.length < 2 || moves.length > 8) continue;
  const row: Row = {
    id,
    fen: r.FEN as string,
    moves,
    rating,
    themes,
    lessonId: lesson?.id ?? '',
    openingTags: (r.OpeningTags ?? '').split(' ').filter(Boolean),
    gameUrl: r.GameUrl as string,
    popularity: Number(r.Popularity),
    plays: Number(r.NbPlays),
    deviation: Number(r.RatingDeviation),
  };
  if (row.popularity < 85 || row.plays < 300 || row.deviation > 90) continue;
  for (const l of labelled) withTheme.get(l.id)!.push(row);
  if (knight) withBait['knight-fork'].push(row);
  if (free) withBait['free-piece'].push(row);
  if (!lesson || isCovered(lesson.id, rating)) continue;
  const list = candidates.get(lesson.id) ?? [];
  list.push(row);
  candidates.set(lesson.id, list);
}

const chosen: PuzzleData[] = [...kept];
/** Fills each rating bucket up to `most` of the Lesson's Puzzles that are `wanted`, the most played first. */
function choose(rows: readonly Row[], lessonId: string, most: number, wanted: (p: PuzzleData) => boolean = () => true): void {
  for (let low = MIN_RATING; low < MAX_RATING; low += BUCKET) {
    const inside = (p: PuzzleData) => p.rating >= low && p.rating < low + BUCKET;
    const taken = new Set(chosen.map((p) => p.id));
    let left = most - chosen.filter((p) => p.lessonId === lessonId && inside(p) && wanted(p)).length;
    for (const row of rows.filter((p) => inside(p) && !taken.has(p.id)).sort((a, b) => b.plays - a.plays || a.id.localeCompare(b.id))) {
      if (left <= 0) break;
      if (!wanted(row)) continue;
      const { popularity: _p, plays: _n, deviation: _d, ...p } = row;
      chosen.push({ ...p, lessonId });
      left--;
    }
  }
}
for (const { id } of lessons) choose(candidates.get(id) ?? [], id, PER_BUCKET);
for (const { idea, lessonId } of ideas) choose(withTheme.get(lessonId)!, lessonId, PER_IDEA[idea], (p) => puzzleIdea(p) === idea);

const engine = await EnginePool.start(4);
const people = new MaiaTemptingMoves(readFileSync(`${homedir()}/.local/share/ai-chess-coach/models/maia3-5m-10ab0eee.onnx`));
const isKnightFork = (fen: string, uci: string) => {
  if (piecesOf(fen).find((p) => p.square === uci.slice(0, 2))?.role !== 'knight') return false;
  return forkedFrom(playUci(fen, uci)!.fenAfter, uci.slice(2, 4)).length > 1;
};

/** The fork or the free piece that tempts in this Puzzle and the reply that shows why it fails, if it loses a piece for good and is clearly wrong. */
async function failing(idea: AloneIdea, { fen, moves, rating }: Row): Promise<PuzzleData['fails'] | undefined> {
  const start = playUci(fen, moves[0]!)!.fenAfter;
  const side = turnOf(start);
  const taking = new Set(piecesOf(start).filter((p) => p.role !== 'pawn').map((p) => p.square));
  // A knight that takes a piece is a trade.
  const isIt = idea === 'free-piece' ? takesFree : (f: string, u: string) => !taking.has(u.slice(2, 4)) && isKnightFork(f, u);
  const tempting = legalMoves(start).filter((u) => isIt(start, u));
  if (!tempting.length || (idea === 'free-piece' ? takesFree(start, moves[1]!) : isKnightFork(start, moves[1]!))) return undefined;
  const { probabilities = new Map<string, number>() } = await people.suggest({ startFen: fen, moves: [moves[0]!], rating: Math.max(800, Math.min(rating, 1900)) });
  const [bait] = tempting.sort((a, b) => (probabilities.get(b) ?? 0) - (probabilities.get(a) ?? 0));
  if ((probabilities.get(bait!) ?? 0) < TEMPTS) return undefined;
  const { fenAfter } = playUci(start, bait!)!;
  const after = await engine.analyse(fenAfter, { ...DESKTOP_ENGINE, multiPv: 1 });
  const [reply, ...rest] = after.lines[0]?.pv ?? [];
  if (!reply) return undefined;
  const mates = playUci(fenAfter, reply)!.san.endsWith('#');
  // What the app can say in a few words: the knight is taken, or a piece somewhere else.
  const at = reply.slice(2, 4);
  if (idea === 'free-piece' ? !mates && !piecesOf(fenAfter).some((p) => p.square === at && p.role !== 'pawn') : at !== bait!.slice(2, 4)) return undefined;
  const { winLoss } = gradeFromAnalyses(1, bait!, await engine.analyse(start, DESKTOP_ENGINE), after);
  const later = playLine(fenAfter, [reply, ...rest].slice(0, 7)).map((m) => materialBalance(m.fenAfter, side));
  // For good: not won back at once, nor by the end of the line.
  const lost = mates || [later[1], later.at(-1)].every((m) => m !== undefined && m <= materialBalance(start, side) - 2);
  return lost && winLoss >= COSTS ? [bait!, reply] : undefined;
}

for (const idea of ['knight-fork', 'free-piece'] as const) for (let low = MIN_RATING; low < MAX_RATING; low += BUCKET) {
  const inside = (p: PuzzleData) => p.rating >= low && p.rating < low + BUCKET;
  const rows = withBait[idea].filter((p) => inside(p) && !chosen.some((c) => c.id === p.id)).sort((a, b) => b.plays - a.plays || a.id.localeCompare(b.id));
  const found: { at: number; p: PuzzleData }[] = [];
  const wanted = FAILING - chosen.filter((p) => failingIdea(p) === idea && inside(p)).length;
  await inLanes(rows, engine.lanes, async (row, at) => {
    if (found.length >= wanted) return;
    const fails = await failing(idea, row);
    const { popularity: _p, plays: _n, deviation: _d, ...p } = row;
    if (fails) found.push({ at, p: { ...p, lessonId: lessonOf(row.themes)!.id, fails } });
  });
  chosen.push(...found.sort((a, b) => a.at - b.at).slice(0, wanted).map((f) => f.p));
  console.error(`${low}: ${found.length} of ${idea} that fail among ${rows.length}`);
}
engine.dispose();

const out: PuzzleFile = {
  source: 'Lichess puzzle database (https://database.lichess.org/#puzzles)',
  puzzles: chosen.map(withIdea).sort((a, b) => a.lessonId.localeCompare(b.lessonId) || a.rating - b.rating),
};
const problems = validatePuzzles(out, Object.fromEntries(lessons.map((l) => [l.id, { tags: l.puzzleTags, themes: l.puzzleThemes }])));
if (problems.length) {
  console.error(problems.join('\n'));
  process.exit(1);
}
writeFileSync(new URL('../data/theme-puzzles.json', import.meta.url), `${JSON.stringify(out, null, 1)}\n`);
const perLesson = lessons.map((l) => `${l.id}: ${chosen.filter((p) => p.lessonId === l.id).length}`).join(', ');
console.error(`Wrote ${chosen.length} Puzzles to data/theme-puzzles.json (${perLesson})`);
