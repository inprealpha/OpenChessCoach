// The data checks: every Lesson line legal, every position and kept text
// credited, every Lesson with its goal, prior knowledge and key ideas, every Puzzle legal and
// belonging to its Lesson. Each check is proven to fail on a broken copy of real data.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { COURSE } from '../../../data-prep/course.ts';
import { piecesOf, playUci, turnOf } from '../src/chess.ts';
import type { CatalogueItem } from '../src/content/course.ts';
import {
  checkPositionCredit,
  COURSE_LEVELS,
  decisions,
  keptOpenText,
  priorKnowledgeCycles,
  TRACKS,
  validateLesson,
  type LessonData,
  type OpenText,
} from '../src/content/lessons.ts';
import { failingIdea, forkedFrom, ideaShown, IDEA_PUZZLES, puzzleIdea, takesFree, whyItFails } from '../src/content/idea-puzzles.ts';
import { LEVEL_PUZZLE_RATING, pickPuzzles, puzzleTarget, validatePuzzles, type PuzzleFile } from '../src/content/puzzles.ts';

const dataDir = new URL('../../../data/', import.meta.url);
const read = <T>(path: string): T => JSON.parse(readFileSync(new URL(path, dataDir), 'utf8')) as T;
const index = read<CatalogueItem[]>('lessons/index.json');
const lessons = index.map((l) => read<LessonData>(`lessons/${l.id}.json`));
const byId = (id: string) => lessons.find((l) => l.id === id) as LessonData;
const puzzles = read<PuzzleFile>('puzzles.json');
const themePuzzles = read<PuzzleFile>('theme-puzzles.json');
const ids = new Set(lessons.map((l) => l.id));
const openTexts = read<{ texts: OpenText[] }>('open-texts.json').texts;
const catalogue = Object.fromEntries(lessons.map((l) => [l.id, { tags: l.puzzleTags, themes: l.puzzleThemes }]));
const copy = <T>(x: T): T => structuredClone(x);

describe('Lesson data', () => {
  it('lists every Lesson of the course, in the course order', () => {
    expect(index.map((l) => l.id)).toEqual(COURSE);
  });

  it('has Lessons at every level of every track', () => {
    for (const track of TRACKS) {
      for (const level of COURSE_LEVELS) expect(lessons.filter((l) => l.track === track && l.level === level).length, `${track} ${level}`).toBeGreaterThan(0);
    }
  });

  it.each(lessons.map((l) => [l.id, l] as const))('%s passes the data check', (_id, lesson) => {
    expect(validateLesson(lesson, ids)).toEqual([]);
    expect(keptOpenText(lesson, openTexts)).toEqual([]);
  });

  it('never solves two positions by exactly the same moves', () => {
    const seen = new Map<string, string>();
    const twice: string[] = [];
    for (const l of lessons) for (const p of l.parts) {
      const moves = p.nodes.map((n) => n.mainSan).join(' ');
      const at = `${l.id}, "${p.title}"`;
      const before = seen.get(moves);
      if (before) twice.push(`${at} repeats ${before}: ${moves}`);
      seen.set(moves, at);
    }
    expect(twice).toEqual([]);
  });

  it('has no prior knowledge going round in a circle', () => {
    expect(priorKnowledgeCycles(lessons)).toEqual([]);
    const circle = [
      { id: 'a', priorKnowledge: ['b'] },
      { id: 'b', priorKnowledge: ['c'] },
      { id: 'c', priorKnowledge: ['a'] },
    ];
    expect(priorKnowledgeCycles(circle)).toEqual([['a', 'b', 'c', 'a']]);
  });

  it('suggests prior knowledge from earlier in the course', () => {
    const late: string[] = [];
    for (const l of lessons) for (const p of l.priorKnowledge) if (COURSE.indexOf(p) > COURSE.indexOf(l.id)) late.push(`${l.id} needs ${p}, which comes later`);
    expect(late).toEqual([]);
  });

  it('shows each Lesson in the catalogue as it is built', () => {
    for (const item of index) {
      const l = byId(item.id);
      expect(item, item.id).toEqual({
        id: l.id,
        name: l.name,
        kind: l.kind,
        track: l.track,
        level: l.level,
        side: l.side,
        ...(l.eco ? { eco: l.eco } : {}),
        goal: l.goal,
        priorKnowledge: l.priorKnowledge,
        decisions: decisions(l).length,
        ...(l.playOut ? { playOut: true } : {}),
        ...(l.kind === 'opening' && l.id !== 'scholars-mate-defence' ? { opening: { tags: l.puzzleTags, line: l.parts[0]!.mainLine } } : {}),
      });
    }
  });

  it('keeps the words the glossary avoids out of every text the Player reads', () => {
    const context = readFileSync(new URL('../../../CONTEXT.md', import.meta.url), 'utf8');
    const avoided = context
      .split('\n')
      .flatMap((line) => line.match(/^_Avoid_:\s*(.+)$/)?.[1]?.split(',') ?? [])
      .map((t) => t.trim().toLowerCase())
      .filter(Boolean);
    const found: string[] = [];
    for (const l of lessons) {
      const texts = [l.name, l.goal, l.intro.text, ...l.parts.flatMap((p) => [p.title, p.keyIdea, p.text ?? '', ...p.nodes.flatMap((n) => [n.notes?.text ?? '', ...Object.values(n.wrong ?? {})])])];
      for (const text of texts) {
        for (const term of avoided) if (new RegExp(`(?<![\\w-])${term}(?![\\w-])`, 'i').test(text)) found.push(`${l.id}: "${term}" in ${text.slice(0, 60)}`);
      }
    }
    expect(found).toEqual([]);
  });

  it('teaches with what the board shows, never with the Engine’s verdict', () => {
    const named = lessons.flatMap((l) => l.parts.flatMap((p) => p.nodes.flatMap((n) => [n.notes?.text ?? '', ...Object.values(n.wrong ?? {})]
      .filter((text) => /\bEngine\b/.test(text)).map((text) => `${l.id} ${n.mainSan}: ${text}`))));
    expect(named).toEqual([]);
  });

  it('fails on an illegal main-line move', () => {
    const broken = copy(byId('italian-game'));
    (broken.parts[0] as { mainLine: string[] }).mainLine[3] = 'e1e5';
    expect(validateLesson(broken).join('\n')).toMatch(/main-line move 4 \(e1e5\) is not legal/);
  });

  it('fails on a text for a wrong move that tells the better one, or stands where it can’t be shown', () => {
    const problems = (ply: number, wrong: Record<string, string>) => {
      const broken = copy(byId('italian-game'));
      broken.parts[0]!.nodes[ply]!.wrong = wrong;
      return validateLesson(broken).join('\n');
    };
    const { main } = byId('italian-game').parts[0]!.nodes[0]!;
    expect(problems(0, { g2g4: 'This opens your king.' })).toBe('');
    expect(problems(2, { h2h4: 'Your knight to f3 would hit the pawn.' })).toMatch(/tells the Lesson's move/);
    expect(problems(0, { [main]: 'This opens your king.' })).toMatch(/is no wrong move/);
    expect(problems(0, { g2g5: 'This opens your king.' })).toMatch(/is no wrong move/);
    expect(problems(1, { d7d5: 'This opens your king.' })).toMatch(/is no wrong move/);
  });

  it('fails on a kept Wikibooks text without its credit, or a credit that is not CC BY-SA', () => {
    const kept = openTexts.find((t) => t.url.includes('Chess_Opening_Theory')) as OpenText;
    const broken = copy(byId('italian-game'));
    const node = broken.parts[0]?.nodes.find((n) => n.decision) as LessonData['parts'][number]['nodes'][number];
    node.notes = { text: `In short: ${kept.text}` };
    expect(keptOpenText(broken, openTexts).join('\n')).toMatch(/italian-game: part 1 ply \d+'s note keeps wording from https:\/\/en\.wikibooks\.org\//);
    node.notes = { text: kept.text, credit: { source: 'Wikibooks', url: kept.url, licence: '', licenceUrl: '', authors: 'x' } };
    expect(validateLesson(broken).join('\n')).toMatch(/the note's credit is not a Wikibooks or Wikipedia credit/);
  });

  it('fails on a key idea that names a move the Player has to find, in an opening too', () => {
    const broken = copy(byId('forks'));
    const part = broken.parts[0] as LessonData['parts'][number];
    const san = (part.nodes.find((n) => n.decision) as LessonData['parts'][number]['nodes'][number]).mainSan.replace(/[+#]$/, '');
    part.keyIdea = `Look for ${san} here.`;
    expect(validateLesson(broken).join('\n')).toMatch(new RegExp(`forks part 1: the key idea names a move the Player has to find \\(${san.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\)`));
    const opening = copy(byId('italian-game'));
    (opening.parts[0] as { keyIdea: string }).keyIdea = 'Bring the bishop to c4 with Bc4.';
    expect(validateLesson(opening).join('\n')).toMatch(/italian-game: the key idea names a move the Player has to find \(Bc4\)/);
  });

  it('fails on a key idea that writes the move without its capture sign, or castles with zeros', () => {
    const named = (lesson: LessonData, keyIdea: string) => {
      const broken = copy(lesson);
      (broken.parts[0] as { keyIdea: string }).keyIdea = keyIdea;
      return validateLesson(broken).join('\n');
    };
    const decisionWith = (re: RegExp) => {
      const lesson = lessons.find((l) => l.parts[0]!.nodes.some((n) => n.decision && re.test(n.mainSan)))!;
      return { lesson, san: lesson.parts[0]!.nodes.find((n) => n.decision && re.test(n.mainSan))!.mainSan.replace(/[+#]$/, '') };
    };
    const capture = decisionWith(/^[KQRBN]x/);
    expect(named(capture.lesson, `Look for ${capture.san.replace('x', '')} here.`)).toContain(`the key idea names a move the Player has to find (${capture.san})`);
    const castling = decisionWith(/^O-O/);
    expect(named(castling.lesson, `Castle with ${castling.san.replace(/O/g, '0')} early.`)).toContain(`the key idea names a move the Player has to find (${castling.san})`);
  });

  it('fails on a kept text whose punctuation was changed, or kept in a title, key idea or goal', () => {
    const kept = openTexts.find((t) => t.text.split(' ').length > 20 && !/\d/.test(t.text)) as OpenText;
    const words = kept.text.split(' ').slice(0, 10);
    const broken = copy(byId('pins'));
    broken.goal = words.join('. ');
    expect(keptOpenText(broken, openTexts).join('\n')).toMatch(/pins: the name and goal keeps wording from/);
    broken.goal = 'You can pin a piece.';
    (broken.parts[0] as { keyIdea: string }).keyIdea = words.join('-');
    expect(keptOpenText(broken, openTexts).join('\n')).toMatch(/pins: part 1's title and key idea keeps wording from/);
  });

  it('fails on a Lesson without its goal, with unknown prior knowledge, or a part without its key idea', () => {
    const broken = copy(byId('forks'));
    broken.goal = ' ';
    broken.priorKnowledge = ['no-such-lesson'];
    (broken.parts[1] as { keyIdea: string }).keyIdea = '';
    (broken.parts[2] as { keyIdea: string }).keyIdea = 'x'.repeat(141);
    const problems = validateLesson(broken, ids).join('\n');
    expect(problems).toMatch(/forks: the Lesson has no learning goal/);
    expect(problems).toMatch(/forks: prior knowledge no-such-lesson is not a Lesson/);
    expect(problems).toMatch(/forks part 2: a part has no key idea/);
    expect(problems).toMatch(/forks part 3: the key idea is longer than 140 characters/);
  });

  it('asks for the best answer to a tempting move before the part’s own decisions, and checks both', () => {
    const lesson = byId('blunder-check');
    const at = lesson.parts.findIndex((p) => p.tempting);
    const mine = decisions(lesson).filter((d) => d.partIndex === at);
    expect(mine[0]).toMatchObject({ answers: lesson.parts[at]!.tempting, node: { decision: true } });
    expect(mine[0]!.node.fen.split(' ')[1]).not.toBe(lesson.parts[at]!.side[0]);
    expect(mine.slice(1).map((d) => [d.answers, d.node.fen.split(' ')[1]])).toEqual(mine.slice(1).map(() => [undefined, lesson.parts[at]!.side[0]]));
    const check = (change: (part: LessonData['parts'][number]) => void) => {
      const broken = copy(lesson);
      change(broken.parts[at]!);
      return validateLesson(broken, ids).join('\n');
    };
    expect(check((p) => (p.tempting!.uci = 'a1a8'))).toMatch(/the tempting move \S+ is not legal/);
    expect(check((p) => (p.tempting!.answer.main = 'a1a8'))).toMatch(/the answer \S+ to \S+ is not legal/);
    expect(check((p) => delete p.tempting!.answer.notes)).toMatch(/the answer to \S+ has no note/);
    expect(check((p) => ((p as { keyIdea: string }).keyIdea = `Look for ${p.tempting!.answer.mainSan} here.`))).toMatch(/the key idea names a move the Player has to find/);
  });

  it('fails on an unknown track or level, a kind in a track it does not belong to, or a Lesson that builds on itself', () => {
    const check = (id: string, change: (l: LessonData) => void) => {
      const broken = copy(byId(id));
      change(broken);
      return validateLesson(broken, ids).join('\n');
    };
    expect(check('forks', (l) => ((l as { track: string }).track = 'tactics'))).toMatch(/forks: unknown track tactics/);
    expect(check('forks', (l) => (l.track = 'endgames'))).toMatch(/forks: a theme Lesson cannot sit in the endgames track/);
    expect(check('piece-values', (l) => (l.track = 'themes'))).toMatch(/piece-values: a thinking Lesson cannot sit in the themes track/);
    expect(check('forks', (l) => ((l as { level: string }).level = 'advanced'))).toMatch(/forks: unknown level advanced/);
    expect(check('forks', (l) => (l.priorKnowledge = ['forks']))).toMatch(/forks: a Lesson cannot be its own prior knowledge/);
  });

  it('holds a learning goal to 240 characters and a key idea to one line of 140', () => {
    const check = (change: (l: LessonData) => void) => {
      const broken = copy(byId('forks'));
      change(broken);
      return validateLesson(broken, ids).join('\n');
    };
    expect(check((l) => (l.goal = 'g'.repeat(240)))).not.toMatch(/learning goal/);
    expect(check((l) => (l.goal = 'g'.repeat(241)))).toMatch(/forks: the learning goal is longer than 240 characters/);
    expect(check((l) => ((l.parts[0] as { keyIdea: string }).keyIdea = 'k'.repeat(140)))).not.toMatch(/part 1: the key idea/);
    expect(check((l) => ((l.parts[0] as { keyIdea: string }).keyIdea = 'One idea.\nAnother.'))).toMatch(/forks part 1: the key idea must be one line/);
  });

  it('fails on a kept intro or part text whose credit is not a Wikibooks or Wikipedia one', () => {
    const broken = copy(byId('forks'));
    const notWikibooks = { source: 'Wikibooks', url: 'https://example.com/', licence: 'CC BY-SA 4.0', licenceUrl: 'https://creativecommons.org/licenses/by-sa/4.0/', authors: 'a' };
    broken.intro.credit = notWikibooks;
    (broken.parts[0] as LessonData['parts'][number]).textCredit = { ...notWikibooks, url: 'https://en.wikibooks.org/wiki/Chess/Tactics', licence: '' };
    const problems = validateLesson(broken).join('\n');
    expect(problems).toMatch(/forks: the intro's credit is not a Wikibooks or Wikipedia credit/);
    expect(problems).toMatch(/forks part 1: the text's credit is not a Wikibooks or Wikipedia credit/);
  });

  it('counts 8 words in a row from an earlier open text as kept wording in an intro or a part text, and 7 as not', () => {
    // An open text that starts with 8 plain words, put between words of no text.
    const kept = openTexts.find((t) => t.text.split(' ').slice(0, 8).every((w) => /^[A-Za-z]+[,;]?$/.test(w))) as OpenText;
    const run = (n: number) => `Zzz zzz. ${kept.text.split(' ').slice(0, n).join(' ')} zzz.`;
    const withText = (n: number, where: 'intro' | 'part') => {
      const broken = copy(byId('pins'));
      if (where === 'intro') broken.intro.text = run(n);
      else (broken.parts[0] as { text: string }).text = run(n);
      return keptOpenText(broken, openTexts).join('\n');
    };
    const url = kept.url.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    expect(withText(8, 'intro')).toMatch(new RegExp(`pins: the intro keeps wording from ${url} without its credit`));
    expect(withText(7, 'intro')).not.toMatch(/the intro keeps wording/);
    expect(withText(8, 'part')).toMatch(new RegExp(`pins: part 1's text keeps wording from ${url}`));
    expect(withText(7, 'part')).not.toMatch(/part 1's text keeps wording/);
  });

  it('takes a position from a Lichess puzzle or game, or the chess-openings list, and not from another Lichess page', () => {
    const credit = (url: string) => ({ source: 'Lichess games database', url, authors: 'Lichess players' });
    for (const url of ['https://lichess.org/training/F1Ury', 'https://lichess.org/AbCd1234', 'https://lichess.org/AbCd1234#12', 'https://github.com/lichess-org/chess-openings']) {
      expect(checkPositionCredit(credit(url)), url).toBe(true);
    }
    for (const url of ['https://lichess.org/training', 'https://lichess.org/analysis', 'https://lichess.org/practice', 'https://lichess.org/abcdefgh/black', 'https://lichess.org/study/AbCd1234']) {
      expect(checkPositionCredit(credit(url)), url).toBe(false);
    }
  });

  it('fails on a Theme position without its source, or with a line that does not start from it', () => {
    const broken = copy(byId('pins'));
    const [first, second] = broken.parts;
    if (!first || !second) throw new Error('needs two parts');
    first.credit = { ...first.credit, url: 'https://example.com/' };
    second.fen = first.fen;
    const problems = validateLesson(broken).join('\n');
    expect(problems).toMatch(/pins part 1: the position is missing its credit/);
    expect(problems).toMatch(/pins part 2: main-line move 1 \(\w+\) is not legal/);
  });

  it('fails on a popular move that is not legal', () => {
    const broken = copy(byId('queens-gambit'));
    broken.parts[0]?.nodes[0]?.popular.casual.push({ uci: 'a1a8', san: 'Ra8', percent: 1, games: 1 });
    expect(validateLesson(broken).join('\n')).toMatch(/popular move a1a8 \(casual\) is not legal/);
  });
});

describe('Puzzle data', () => {
  it.each([
    ['opening', puzzles],
    ['Theme and endgame', themePuzzles],
  ] as const)('the %s Puzzles pass the data check', (_name, file) => {
    expect(file.puzzles.length).toBeGreaterThanOrEqual(100);
    expect(validatePuzzles(file, catalogue)).toEqual([]);
  });

  it('gives every Lesson with Puzzle themes or tags its own Puzzles, and no Puzzle twice', () => {
    const all = [...puzzles.puzzles, ...themePuzzles.puzzles];
    expect(new Set(all.map((p) => p.id)).size).toBe(all.length);
    for (const l of lessons.filter((x) => x.puzzleTags.length || x.puzzleThemes.length)) {
      expect(all.filter((p) => p.lessonId === l.id).length, l.id).toBeGreaterThanOrEqual(5);
    }
  });

  it('names the idea of a Puzzle as the app names it in the Player’s games', () => {
    expect([...puzzles.puzzles, ...themePuzzles.puzzles].filter((p) => (p.idea ?? null) !== puzzleIdea(p)).map((p) => p.id)).toEqual([]);
  });

  it('has ten knight forks and ten free pieces for every 200 rating points, and words and attacks for every idea it practises', () => {
    const all = [...puzzles.puzzles, ...themePuzzles.puzzles];
    for (const idea of ['knight-fork', 'free-piece']) {
      const its = all.filter((p) => p.idea === idea);
      for (let low = 600; low < 2000; low += 200) expect(its.filter((p) => p.rating >= low && p.rating < low + 200).length, `${idea} ${low}`).toBeGreaterThanOrEqual(10);
    }
    for (const p of all.filter((x) => x.idea && x.idea in IDEA_PUZZLES)) {
      const start = playUci(p.fen, p.moves[0]!)!.fenAfter;
      const after = playUci(start, p.moves[1]!)!.fenAfter;
      const { says, attacks } = ideaShown(p)!;
      if (p.idea === 'free-piece') {
        expect(says).toMatch(/^A free piece: \S+ takes (White|Black)’s (queen|rook|bishop|knight) on \w\d, and nothing can take back\.$/);
        expect([takesFree(start, p.moves[1]!), p.moves[0]!.slice(2, 4) === p.moves[1]!.slice(2, 4)], p.id).toEqual([true, false]);
        continue;
      }
      expect(says).toMatch(/^A (knight fork|fork|skewer|discovered attack): /);
      // Every attack goes from one of the solver's pieces to one of the opponent's.
      const sideOn = (square: string) => piecesOf(after).find((x) => x.square === square)?.color;
      expect(attacks.map((a) => [sideOn(a.from), sideOn(a.to)])).toEqual(attacks.map(() => [turnOf(start), turnOf(after)]));
      expect(attacks.length).toBeGreaterThan(0);
    }
  });

  it('says what a fork, a skewer and a discovered attack hit', () => {
    const says = (id: string) => ideaShown([...puzzles.puzzles, ...themePuzzles.puzzles].find((p) => p.id === id)!)?.says;
    expect(says('9E53I')).toBe('A knight fork: Nd6+ attacks Black’s king on e8 and queen on b5 at once.');
    // The pawn on b6 is attacked too, and isn't what makes it a fork.
    expect(says('rRQ8j')).toBe('A fork: Qb3+ attacks Black’s king on g8 and bishop on b2 at once.');
    expect(says('gyZMq')).toBe('A skewer: Qa2+ checks the king, and Black’s queen on e6 stands behind it on the same line.');
    expect(says('irihR')).toBe('A discovered attack: Nxe6+ opens the way for White’s queen on d1 to attack Black’s queen on d6.');
  });

  it('has knight forks that fail for every level, each a fork that isn’t the answer and whose knight can be taken', () => {
    const failing = themePuzzles.puzzles.filter((p) => failingIdea(p) === 'knight-fork');
    for (let low = 800; low < 2000; low += 200) expect(failing.filter((p) => p.rating >= low && p.rating < low + 200).length, `${low}`).toBeGreaterThanOrEqual(10);
    for (const p of failing) {
      const [fork, taken] = p.fails!;
      const { fenAfter } = playUci(playUci(p.fen, p.moves[0]!)!.fenAfter, fork)!;
      expect(forkedFrom(fenAfter, fork.slice(2, 4)).length, p.id).toBeGreaterThan(1);
      expect([fork === p.moves[1], p.idea === 'knight-fork', taken.slice(2, 4)], p.id).toEqual([false, false, fork.slice(2, 4)]);
      expect(whyItFails(p)).toMatch(/^A knight fork that fails: N\S+ attacks (White|Black)’s .+ and .+ at once, but \S+ takes the knight\.$/);
    }
  });

  it('has pieces that only look free for every level, each lost by a mate or a piece taken elsewhere', () => {
    const failing = themePuzzles.puzzles.filter((p) => failingIdea(p) === 'free-piece');
    for (let low = 800; low < 2000; low += 200) expect(failing.filter((p) => p.rating >= low && p.rating < low + 200).length, `${low}`).toBeGreaterThanOrEqual(10);
    for (const p of failing) {
      expect([p.fails![0] === p.moves[1], p.idea === 'free-piece'], p.id).toEqual([false, false]);
      expect(whyItFails(p)).toMatch(/^Not a free piece: \S+ takes the (queen|rook|bishop|knight) on \w\d, but (\S+# is checkmate|\S+ takes (White|Black)’s (queen|rook|bishop|knight) on \w\d)\.$/);
    }
  });

  it('starts no Puzzle from a position that a Lesson explains', () => {
    const board = (fen: string) => fen.split(' ')[0]!;
    const explained = new Map(lessons.flatMap((l) => l.parts.flatMap((p) => p.nodes.map((n) => [board(n.fen), `${l.id}, "${p.title}"`]))));
    const repeats = [...puzzles.puzzles, ...themePuzzles.puzzles].flatMap((p) => (explained.has(board(p.fen)) ? `${p.id} is ${explained.get(board(p.fen))}` : []));
    expect(repeats).toEqual([]);
  });

  it('fails on an illegal move and on a Puzzle outside its Lesson', () => {
    const broken = copy(puzzles);
    const [first, second] = broken.puzzles;
    if (!first || !second) throw new Error('no puzzles');
    first.moves[1] = 'a1a1';
    second.openingTags = ['Sicilian_Defense'];
    second.themes = ['fork'];
    const problems = validatePuzzles(broken, catalogue).join('\n');
    expect(problems).toMatch(new RegExp(`Puzzle ${first.id}: move 2 \\(a1a1\\) is not legal`));
    expect(problems).toMatch(new RegExp(`Puzzle ${second.id}: none of its opening tags`));
  });

  it('aims at Puzzle ratings, not at the rating in games or on chess.com', () => {
    // chess.com's 1000 and 1811 in rapid.
    expect(puzzleTarget({ level: 'casual', rating: 1000, lichessRating: 1229 }, [])).toBeGreaterThan(1400);
    expect(puzzleTarget({ level: 'club', rating: 1811, lichessRating: 1895 }, [])).toBeGreaterThan(1850);
    expect(puzzleTarget({ level: 'beginner', rating: null, lichessRating: 800 }, [])).toBe(LEVEL_PUZZLE_RATING.beginner);
  });

  it('goes up with Puzzles solved at once and down with those that weren’t, more for a surprise', () => {
    const at = (...done: { rating: number; solved: boolean }[]) => puzzleTarget({ level: 'casual', rating: 1400, lichessRating: 1400 }, done);
    const start = at();
    const near = { rating: start, solved: true };
    expect(at(near)).toBeGreaterThan(start);
    expect(start - at({ ...near, solved: false })).toBeGreaterThan(at(near) - start);
    expect(at({ rating: start - 500, solved: true }) - start).toBeLessThan(20);
  });

  it('finds the level of somebody whose rating is new and far off within ten Puzzles', () => {
    /** Somebody who solves what is rated below `own`, and nothing above. */
    const after = (own: number) => {
      const done: { rating: number; solved: boolean }[] = [];
      while (done.length < 10) {
        const rating = puzzleTarget({ level: 'casual', rating: 1500, lichessRating: 1500 }, done);
        done.push({ rating, solved: rating < own });
      }
      return puzzleTarget({ level: 'casual', rating: 1500, lichessRating: 1500 }, done);
    };
    expect(after(1200)).toBeLessThan(1300);
    expect(after(2100)).toBeGreaterThan(1950);
  });

  it('has Puzzles for players of 1900 too', () => {
    const target = puzzleTarget({ level: 'club', rating: 1900, lichessRating: 1900 }, []);
    for (const lessonId of ['forks', 'pins', 'removing-the-defender', 'rook-endgames', 'mating-patterns']) {
      const [, , , , fifth] = pickPuzzles(themePuzzles.puzzles.filter((p) => p.lessonId === lessonId), target);
      expect(Math.abs(fifth!.rating - target), lessonId).toBeLessThan(200);
      expect(themePuzzles.puzzles.filter((p) => p.lessonId === lessonId && p.rating > 2000).length, lessonId).toBeGreaterThanOrEqual(8);
    }
  });

  it('picks Puzzles near the Player’s level and skips ones already done', () => {
    const [a, b] = pickPuzzles(puzzles.puzzles, 1300, { count: 2 });
    expect(Math.abs((a?.rating ?? 0) - 1300)).toBeLessThanOrEqual(Math.abs((b?.rating ?? 0) - 1300));
    const next = pickPuzzles(puzzles.puzzles, 1300, { exclude: new Set([a?.id ?? '']), count: 1 });
    expect(next[0]?.id).toBe(b?.id);
  });
});
