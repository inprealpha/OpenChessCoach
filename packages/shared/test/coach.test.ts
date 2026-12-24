// The Coach brief budget (ADR 0004) and the Coach-move guard (ADR 0002), each proven to fail on
// a deliberately broken input.
import { describe, expect, it } from 'vitest';
import type { Candidate } from '../src/analysis.ts';
import type { Analysis } from '../src/engine.ts';
import {
  assertBriefWithinBudget,
  BRIEF_BUDGET,
  BriefTooLargeError,
  briefSize,
  buildBrief,
  MAX_KEY_IDEA,
  MAX_LEARNING_GOAL,
  profileSlice,
  TRIM_STEPS,
  type Brief,
} from '../src/coach/brief.ts';
import { allowedMoves, askedLineMoves, guardReply, HINT_FALLBACK } from '../src/coach/guard.ts';
import type { CoachAsk, CoachRawReply, GameFacts } from '../src/coach/types.ts';
import { MAX_KEY_MOMENTS, MAX_STANDOUTS, pickKeyMoments } from '../src/key-moments.ts';
import { gameFacts } from '../src/overview.ts';
import { INITIAL_FEN, legalMoves, playLine, playUci, turnOf } from '../src/chess.ts';
import { scoreAfterPly } from '../src/position-score.ts';
import { nullMoveFen, type Threat } from '../src/threat.ts';
import { winningChancesFor } from '../src/winning-chances.ts';
// The bar's own function on the Board and in Engine Games, so the brief is compared with the screen.
import { scoreFromAnalysis } from '../../web/src/lib/position-score.ts';
import { game, golden } from './golden.ts';

const profile = {
  level: 'casual' as const,
  rating: 1450,
  goals: ['Learn the Italian Game properly', 'Blunder less in the endgame'],
};

/** A Review moment late in a long real game, the largest brief the app builds. */
function longGameAsk(at = 60, id = 'fzjtms6a'): CoachAsk {
  const g = game(id);
  const m = g.moves[at];
  if (!m) throw new Error('fixture too short');
  return {
    job: 'review-moment',
    fen: m.fenBefore,
    recentMoves: g.moves.slice(0, at).map((x) => x.san),
    playerSide: 'white',
    move: { uci: m.uci, san: m.san, grade: m.grade, playedScore: m.playedScore },
    candidates: m.candidates,
    replies: g.moves[at + 1]?.candidates ?? [],
    question: 'x'.repeat(2000),
    opening: 'Italian Game',
  };
}

/** A legal line of `plies` moves from `fen`, each the first legal move: only its length matters. */
function someLine(fen: string, plies: number): string[] {
  const line: string[] = [];
  let current = fen;
  for (let i = 0; i < plies; i++) {
    const uci = legalMoves(current)[0];
    const played = uci ? playUci(current, uci) : undefined;
    if (!uci || !played) break;
    line.push(uci);
    current = played.fenAfter;
  }
  return line;
}

/** A threat for the opponent in `fen`: a legal move of theirs after a pass, with a full line. */
function someThreat(fen: string): Threat {
  const swapped = nullMoveFen(fen) as string;
  const pv = someLine(swapped, 8);
  const first = playUci(swapped, pv[0] as string);
  if (!first) throw new Error('no legal move for the opponent');
  return { side: turnOf(swapped), uci: first.uci, san: first.san, pv, score: { cp: 250 }, winLoss: 0.2 };
}

describe('the Coach brief', () => {
  it("pitches a game's Review at the game's rating, and names a game the owner didn't play (#33)", () => {
    const ask = longGameAsk();
    const own = buildBrief({ ask, profile });
    expect(own).toMatchObject({ level: 'casual', rating: 1450 });
    expect(own).not.toHaveProperty('ownGame');
    const pitched = buildBrief({ ask: { ...ask, pitch: { level: 'club', rating: 1950 } }, profile });
    expect(pitched).toMatchObject({ level: 'club', rating: 1950 });
    // Someone else's game, at the Player Profile's level: only the side named by colour changes.
    const theirs = buildBrief({ ask: { ...ask, pitch: { ownGame: false } }, profile: { ...profile, rating: null } });
    expect(theirs).toMatchObject({ level: 'casual', ownGame: false });
    expect(theirs).not.toHaveProperty('rating');
    expect(briefSize(buildBrief({ ask: { ...ask, pitch: { level: 'club', rating: 1950, ownGame: false } }, profile, summary: 'y'.repeat(5000) }))).toBeLessThanOrEqual(BRIEF_BUDGET);
  });

  it('stays within its budget for a long game, with a huge question and summary', () => {
    const brief = buildBrief({ ask: longGameAsk(), profile, summary: 'y'.repeat(5000) });
    expect(briefSize(brief)).toBeLessThanOrEqual(BRIEF_BUDGET);
    expect(() => assertBriefWithinBudget(brief)).not.toThrow();
  });

  it('stays within its budget with the opponent’s threat added, in the position and after a move', () => {
    // 25... Re2, where the Engine's best reply is the capture Rxe2: the move leaves that threat on.
    const ask = longGameAsk(50);
    const best = ask.replies?.[0] as Candidate;
    const afterMove = buildBrief({ ask: { ...ask, threat: { ...someThreat(ask.fen), uci: best.uci, pv: best.pv } }, profile, summary: 'y'.repeat(5000) });
    expect(afterMove.threat).toMatchObject({ uci: best.uci, ignored: true });
    expect(briefSize(afterMove)).toBeLessThanOrEqual(BRIEF_BUDGET);
    // The same moment asked about as a position: the threat after a pass, with a full line.
    const inPosition = buildBrief({ ask: { ...ask, move: undefined, replies: undefined, threat: someThreat(ask.fen) }, profile, summary: 'y'.repeat(5000) });
    expect(inPosition.threat).toBeDefined();
    expect(briefSize(inPosition)).toBeLessThanOrEqual(BRIEF_BUDGET);
  });

  it('stays within its budget with two moves the Player asked about, keeping their facts and lines whole', () => {
    // 25. Qxe6+ and 25. Qxb7, which the Engine doesn't list.
    const ask = longGameAsk(48);
    const best = ask.replies?.[0] as Candidate;
    // Two captures the Engine didn't list, each with a full line, as the desktop grades them.
    const asked = legalMoves(ask.fen)
      .filter((uci) => uci !== ask.move?.uci && !ask.candidates.some((c) => c.uci === uci))
      .map((uci) => playUci(ask.fen, uci) as NonNullable<ReturnType<typeof playUci>>)
      .filter((played) => played.san.includes('x'))
      .slice(0, 2)
      .map((played) => ({ uci: played.uci, san: played.san, score: { cp: -300 }, pv: [played.uci, ...someLine(played.fenAfter, 8)] }));
    expect(asked).toHaveLength(2);
    const question = `Why not ${asked.map((a) => a.san).join(' or ')}? ${'x'.repeat(300)}`;
    const why = { ...ask, job: 'why' as const, question, asked, threat: { ...someThreat(ask.fen), uci: best.uci, pv: best.pv } };
    const brief = buildBrief({ ask: why, profile, summary: 'y'.repeat(5000) });
    expect(briefSize(brief)).toBeLessThanOrEqual(BRIEF_BUDGET);
    const shown = brief.candidates.filter((c) => c.asked);
    expect(shown.map((c) => c.uci)).toEqual(asked.map((a) => a.uci));
    for (const c of shown) {
      expect(c.does).toMatch(/^takes /);
      expect(c.line.split(' ')).toHaveLength(4);
    }
    // Without them the brief is the same, so asking costs the other moves nothing.
    const without = buildBrief({ ask: { ...why, asked: undefined }, profile, summary: 'y'.repeat(5000) });
    expect(brief.candidates.slice(0, without.candidates.length)).toEqual(without.candidates);
  });

  it('carries a Lesson’s focus in a Lesson turn, a Hint and a Why Question, and none outside a Lesson', () => {
    const g = game('i425hmuv');
    const m = g.moves[2] as (typeof g.moves)[number]; // 2. Bc4
    const lessonFocus = {
      lesson: 'Italian Game',
      learningGoal: 'Play the first moves of the Italian Game and say what each one is for.',
      keyIdea: 'Aim the bishop at f7, the square only the king defends.',
    };
    const ask: CoachAsk = {
      job: 'lesson-turn',
      fen: m.fenBefore,
      recentMoves: ['e4', 'e5'],
      playerSide: 'white',
      move: { uci: m.uci, san: m.san, grade: m.grade, playedScore: m.playedScore },
      candidates: m.candidates,
      replies: g.moves[3]?.candidates ?? [],
      lessonFocus,
    };
    const { lesson: _name, ...goalAndIdea } = lessonFocus;
    // A Hint is asked before the move, in the position.
    for (const job of ['hint', 'why'] as const) {
      const brief = buildBrief({ ask: { ...ask, job, ...(job === 'hint' ? { move: undefined, replies: undefined } : {}) }, profile });
      expect(brief.focus, job).toEqual(lessonFocus);
    }
    // A Lesson turn names the Lesson in lesson.opening already, so its focus doesn't repeat it.
    const lesson = { lessonId: 'italian-game', opening: 'Italian Game', notes: '', popularity: [] };
    expect(buildBrief({ ask: { ...ask, lesson }, profile }).focus).toEqual(goalAndIdea);
    expect(buildBrief({ ask: { ...ask, lesson: { ...lesson, opening: 'Another Lesson' } }, profile }).focus).toEqual(lessonFocus);
    expect(buildBrief({ ask: { ...ask, lessonFocus: undefined }, profile })).not.toHaveProperty('focus');
    // A Lesson with no goal or key idea has no point to keep the Coach on.
    expect(buildBrief({ ask: { ...ask, lessonFocus: { lesson: 'Italian Game', learningGoal: ' ', keyIdea: '' } }, profile })).not.toHaveProperty('focus');
  });

  it('keeps the answer back from a Lesson turn whose move isn’t the Lesson’s: no candidates, no notes, only the move’s own popularity', () => {
    const g = game('i425hmuv');
    const m = g.moves[2] as (typeof g.moves)[number]; // 2. Bc4
    const ask: CoachAsk = {
      job: 'lesson-turn',
      fen: m.fenBefore,
      recentMoves: ['e4', 'e5'],
      playerSide: 'white',
      move: { uci: m.uci, san: m.san, grade: m.grade, playedScore: m.playedScore },
      candidates: m.candidates,
      replies: g.moves[3]?.candidates ?? [],
      lessonFocus: { lesson: 'Italian Game', learningGoal: 'Play the first moves of the Italian Game.', keyIdea: 'Aim the bishop at f7.' },
    };
    const lesson = {
      lessonId: 'italian-game',
      opening: 'Italian Game',
      notes: 'Nf3 attacks the pawn on e5 and gets a piece out.',
      popularity: [{ san: 'Nf3', percent: 60 }, { san: m.san, percent: 12 }, { san: 'Nc3', percent: 9 }],
    };
    const lessonMove = buildBrief({ ask: { ...ask, lesson: { ...lesson, isLessonMove: true } }, profile });
    expect(lessonMove.candidates.length).toBeGreaterThan(0);
    expect(lessonMove.lesson).toEqual({ opening: 'Italian Game', notes: lesson.notes, popularity: `Nf3 60%, ${m.san} 12%, Nc3 9%` });
    // A client that doesn't say gets the brief as before.
    expect(buildBrief({ ask: { ...ask, lesson }, profile })).toEqual(lessonMove);

    const other = buildBrief({ ask: { ...ask, lesson: { ...lesson, isLessonMove: false } }, profile });
    expect(other.candidates).toEqual([]);
    expect(other.lesson).toEqual({ opening: 'Italian Game', notes: '', popularity: `${m.san} 12%`, isLessonMove: false });
    // The move, what it allows and the Lesson's learning goal stay: that is what the Coach explains
    // from. The key idea goes: it can all but name the Lesson's move.
    // Nothing of the lines past the replies does: the Lesson's move is often still the best one there.
    expect(other.move).toEqual(lessonMove.move);
    expect(other.replies?.map((r) => r.san)).toEqual(lessonMove.replies?.map((r) => r.san));
    // With words of the Player's to answer: who stands better, since the Coach guessed it from the Move
    // Grade alone, and only the best reply, since listing three crowded out the answer.
    const typed = buildBrief({ ask: { ...ask, question: 'it guards e5', lesson: { ...lesson, isLessonMove: false } }, profile });
    expect(typed.move).toEqual({ ...lessonMove.move, standing: 'the game is about level' });
    expect(typed.replies?.map((r) => r.san)).toEqual(lessonMove.replies?.slice(0, 1).map((r) => r.san));
    expect(lessonMove.replies?.every((r) => r.line)).toBe(true);
    expect(other.replies?.every((r) => r.line === '')).toBe(true);
    expect(lessonMove.focus).toEqual({ learningGoal: 'Play the first moves of the Italian Game.', keyIdea: 'Aim the bishop at f7.' });
    expect(other.focus).toEqual({ learningGoal: 'Play the first moves of the Italian Game.' });
    expect(other.hideMoves).toBe(false);
    // Neither the Engine's best move nor any other of its moves in the position is allowed: a reply
    // that shows one has it stripped, while the move and the replies may still be drawn.
    const best = m.candidates.find((c) => c.uci !== m.uci) as Candidate;
    const reply = other.replies?.[0] as NonNullable<Brief['replies']>[number];
    const raw: CoachRawReply = {
      text: 'x',
      moves: [best.uci, m.uci, reply.uci],
      arrows: [{ uci: best.uci, brush: 'green' }, { uci: m.uci, brush: 'blue' }, { uci: reply.uci, brush: 'yellow' }],
      highlights: [],
    };
    const guarded = guardReply(other, raw);
    expect(guarded.moves).toEqual([m.uci, reply.uci]);
    expect(guarded.arrows.map((a) => `${a.from}${a.to}`)).toEqual([m.uci, reply.uci]);
    expect(guarded.stripped).toHaveLength(2);
  });

  it('answers a move the Player’s own words name in a Lesson turn that keeps the answer back, and says no more of a sound one', () => {
    // 32. Kxd3, where the Lesson plays Rb8+ and mates: "why can't I just play rb8?" (and Kf3, which loses).
    const fen = '6k1/p4ppp/4p3/8/4K3/PR1r2P1/5r1P/8 w - - 0 32';
    const mate: Candidate = { uci: 'b3b8', san: 'Rb8+', score: { mate: 2 }, pv: ['b3b8', 'd3d8', 'b8d8'] };
    const poor: Candidate = { uci: 'b3b7', san: 'Rb7', score: { cp: -900 }, pv: ['b3b7', 'd3g3', 'h2g3'] };
    const ask: CoachAsk = {
      job: 'lesson-turn', fen, recentMoves: [], playerSide: 'white',
      move: { uci: 'e4d3', san: 'Kxd3', grade: 'Blunder', playedScore: { cp: -500 } },
      candidates: [mate], asked: [mate, poor], replies: [{ uci: 'f2f3', san: 'Rf3+', score: { cp: 500 }, pv: ['f2f3', 'd3c4', 'f3b3'] }],
      question: 'why cant i just play rb8, or rb7',
      lesson: { lessonId: 'back-rank-mate', opening: 'Back-rank mate', notes: 'Mate on the back rank.', popularity: [], isLessonMove: false, shown: 'Black takes your rook.' },
    };
    const brief = buildBrief({ ask, profile });
    expect(brief.candidates[0]).toEqual({ uci: 'b3b8', san: 'Rb8+', grade: 'Good', evaluation: '', line: '', asked: true });
    expect(brief.candidates[1]).toMatchObject({ san: 'Rb7', grade: 'Blunder', line: 'Rxg3', asked: true });
    expect(brief.move?.standing).toBe('Black is winning');
    expect(brief.shown).toBe('Black takes your rook.');
    expect(brief.board?.[0]).toMatch(/^the king now on d3 attacks/);
    // Without the words, nothing of either move is there, nor anything the board shows about them.
    const { question: _question, asked: _asked, ...silent } = ask;
    expect(buildBrief({ ask: silent, profile })).toMatchObject({ candidates: [] });
    expect(buildBrief({ ask: silent, profile })).not.toHaveProperty('board');
  });

  it('keeps a Lesson turn that keeps the answer back within its budget, with its learning goal whole and no key idea', () => {
    const lessonFocus = { lesson: 'Italian Game', learningGoal: 'g'.repeat(MAX_LEARNING_GOAL), keyIdea: 'k'.repeat(MAX_KEY_IDEA) };
    for (const { where, brief } of largestLessonBriefs(lessonFocus, false)) {
      expect(briefSize(brief), where).toBeLessThanOrEqual(BRIEF_BUDGET);
      // A Hint and a Why Question keep the key idea; only the Lesson turn keeps it back.
      if (brief.job === 'lesson-turn') expect(brief.focus, where).toEqual({ learningGoal: lessonFocus.learningGoal });
      else expect(brief.focus, where).toMatchObject({ learningGoal: lessonFocus.learningGoal, keyIdea: lessonFocus.keyIdea });
    }
  });

  /**
   * The largest brief of every Lesson job: every field the client sends at its limit, and for a Hint
   * and a Why Question, the tempting moves they get (ADR 0011). In the long game’s late moment, and at
   * 15... Bxe4 in game xd9vkd47, where the fully trimmed brief is largest over the golden moves (or
   * all but tied with the largest, for a Why Question in the position).
   */
  function largestLessonBriefs(lessonFocus: NonNullable<CoachAsk['lessonFocus']>, isLessonMove?: boolean): { where: string; brief: Brief }[] {
    // Every profile item matches the Lesson, each longer than the brief keeps.
    const matching = (kind: string) => [1, 2, 3].map((i) => `Italian Game ${kind} ${i} ${'x'.repeat(150)}`);
    const fullProfile = { ...profile, goals: matching('goal') };
    const lesson = {
      lessonId: 'italian-game',
      opening: 'Italian Game',
      notes: 'z'.repeat(2000),
      popularity: ['Nf3', 'Bc4', 'd4', 'Nc3', 'Bb5'].map((san) => ({ san, percent: 12.5 })),
      shown: 's'.repeat(2000),
      ...(isLessonMove === undefined ? {} : { isLessonMove }),
    };
    const out: { where: string; brief: Brief }[] = [];
    for (const base of [longGameAsk(), longGameAsk(29, 'xd9vkd47')]) {
      const best = base.replies?.[0] as Candidate;
      // Moves the Engine didn't list, each with a full line: two the Why Question names, three tempting ones.
      const unlisted = legalMoves(base.fen)
        .filter((uci) => uci !== base.move?.uci && !base.candidates.some((c) => c.uci === uci))
        .slice(0, 5)
        .map((uci) => ({ uci, san: '', score: { cp: -300 }, pv: [uci, ...someLine((playUci(base.fen, uci) as { fenAfter: string }).fenAfter, 8)] }));
      const asked = unlisted.slice(0, 2);
      const afterMove: CoachAsk = { ...base, lessonFocus, threat: { ...someThreat(base.fen), uci: best.uci, pv: best.pv } };
      const inPosition: CoachAsk = { ...afterMove, move: undefined, replies: undefined, threat: someThreat(base.fen) };
      for (const ask of [afterMove, inPosition]) {
        for (const job of ['lesson-turn', 'hint', 'why'] as const) {
          // A Hint keeps only the tempting moves the Engine lists; a Lesson turn gets none.
          const extra = job === 'lesson-turn' ? { lesson } : job === 'hint' ? { tempting: base.candidates.slice(0, 3) } : { asked, tempting: unlisted.slice(2) };
          const brief = buildBrief({ ask: { ...ask, job, ...extra }, profile: fullProfile, summary: 'y'.repeat(5000) });
          out.push({ where: `${job} ${base.fen}${ask.move ? '' : ' (position)'}`, brief });
        }
      }
    }
    return out;
  }

  it('keeps a Lesson’s focus whole in the largest brief of every Lesson job, within its budget', () => {
    // Longer than the Lesson check allows: the brief clips them to its limits.
    const lessonFocus = { lesson: 'n'.repeat(200), learningGoal: 'g'.repeat(MAX_LEARNING_GOAL + 100), keyIdea: 'k'.repeat(MAX_KEY_IDEA + 100) };
    const focus = { lesson: `${'n'.repeat(79)}…`, learningGoal: `${'g'.repeat(MAX_LEARNING_GOAL - 1)}…`, keyIdea: `${'k'.repeat(MAX_KEY_IDEA - 1)}…` };
    for (const { where, brief } of largestLessonBriefs(lessonFocus)) {
      expect(briefSize(brief), where).toBeLessThanOrEqual(BRIEF_BUDGET);
      expect(brief.focus, where).toEqual(focus);
    }
  });

  it('keeps a focus of characters JSON escapes whole too, within its budget', () => {
    // A quote or a backslash takes two characters in JSON. (The desktop turns control characters,
    // which take six, into spaces before the brief is built.)
    const escaped = (n: number) => '"\\'.repeat(n).slice(0, n);
    const lessonFocus = { lesson: escaped(80), learningGoal: escaped(MAX_LEARNING_GOAL), keyIdea: escaped(MAX_KEY_IDEA) };
    for (const { where, brief } of largestLessonBriefs(lessonFocus)) {
      expect(briefSize(brief), where).toBeLessThanOrEqual(BRIEF_BUDGET);
      expect(brief.focus, where).toEqual(lessonFocus);
    }
  });

  it('has no trimming step that touches a Lesson’s focus, however late it comes', () => {
    // The worst case fits before the last steps run, so the test above would miss a late step that cuts the focus.
    const lessonFocus = { lesson: 'Italian Game', learningGoal: 'g'.repeat(MAX_LEARNING_GOAL), keyIdea: 'k'.repeat(MAX_KEY_IDEA) };
    for (const { where, brief } of largestLessonBriefs(lessonFocus)) {
      const focus = structuredClone(brief.focus);
      expect(focus, where).toMatchObject({ learningGoal: lessonFocus.learningGoal, keyIdea: lessonFocus.keyIdea });
      for (const step of TRIM_STEPS) step(brief);
      expect(brief.focus, where).toEqual(focus);
    }
  });

  it('carries the opponent’s threat as the Engine found it: who threatens, the move and its line', () => {
    // 1. e4 d5: Black threatens dxe4.
    const fen = 'rnbqkbnr/ppp1pppp/8/3p4/4P3/8/PPPP1PPP/RNBQKBNR w KQkq d6 0 2';
    const threat: Threat = { side: 'black', uci: 'd5e4', san: 'dxe4', pv: ['d5e4', 'b1c3', 'g8f6'], score: { cp: 120 }, winLoss: 0.15 };
    const ask: CoachAsk = { job: 'why', fen, recentMoves: ['e4', 'd5'], candidates: [{ uci: 'e4d5', san: 'exd5', score: { cp: 40 }, pv: ['e4d5', 'd8d5'] }], threat };
    expect(buildBrief({ ask, profile }).threat).toEqual({ by: 'black', san: 'dxe4', uci: 'd5e4', line: 'Nc3 Nf6' });
    // No threat, no field.
    expect(buildBrief({ ask: { ...ask, threat: undefined }, profile })).not.toHaveProperty('threat');
    // A threat that isn't a legal move for the opponent never reaches the Coach.
    expect(buildBrief({ ask: { ...ask, threat: { ...threat, uci: 'd5d3' } }, profile })).not.toHaveProperty('threat');
  });

  it('keeps the threat after a move only when the Engine’s best reply to the move is that threat, and says so', () => {
    // 1. e4 d5: Black threatens dxe4, as the Engine found it after a pass.
    const fen = 'rnbqkbnr/ppp1pppp/8/3p4/4P3/8/PPPP1PPP/RNBQKBNR w KQkq d6 0 2';
    const threat: Threat = { side: 'black', uci: 'd5e4', san: 'dxe4', pv: ['d5e4', 'd2d4', 'g8f6'], score: { cp: 128 }, winLoss: 0.34 };
    const after = (uci: string, replies: Candidate[]): CoachAsk => ({
      job: 'why',
      fen,
      recentMoves: ['e4', 'd5'],
      playerSide: 'white',
      move: { uci, san: '', grade: 'Good', playedScore: { cp: 0 } },
      candidates: [{ uci: 'e4d5', san: 'exd5', score: { cp: 60 }, pv: ['e4d5', 'd8d5'] }],
      replies,
      threat,
    });
    const reply = (uci: string, pv: string[] = [uci]): Candidate => ({ uci, san: '', score: { cp: 0 }, pv });
    // 2. Nf3: the Engine's best reply is still dxe4, so the brief says the move left the threat on,
    // with the Engine's line after the move.
    expect(buildBrief({ ask: after('g1f3', [reply('d5e4', ['d5e4', 'f3g5', 'g8f6']), reply('e7e6')]), profile }).threat).toEqual({
      by: 'black',
      san: 'dxe4',
      uci: 'd5e4',
      line: 'Ng5 Nf6',
      ignored: true,
    });
    // 2. exd5 took the pawn: dxe4 isn't even legal any more.
    expect(buildBrief({ ask: after('e4d5', [reply('d8d5')]), profile })).not.toHaveProperty('threat');
    // 2. Nc3 defends e4, and the Engine's best reply is 2... d4, not the threat.
    expect(buildBrief({ ask: after('b1c3', [reply('d5d4'), reply('d5e4')]), profile })).not.toHaveProperty('threat');
    // With no replies from the Engine, there is nothing to say the threat still stands.
    expect(buildBrief({ ask: after('g1f3', []), profile })).not.toHaveProperty('threat');
    // 1. e4 Nf6 2. e5: the knight's best reply goes to e4, but there is nothing left to take there.
    const nf6 = 'rnbqkb1r/pppppppp/5n2/8/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 1 2';
    const nxe4: Threat = { side: 'black', uci: 'f6e4', san: 'Nxe4', pv: ['f6e4'], score: { cp: 300 }, winLoss: 0.5 };
    expect(buildBrief({ ask: { ...after('e4e5', [reply('f6e4')]), fen: nf6, candidates: [], threat: nxe4 }, profile })).not.toHaveProperty('threat');
  });

  it('never carries a threat after a move that ends the game, checkmate or stalemate', () => {
    const ask = (fen: string, uci: string, threat: Threat): CoachAsk => ({
      job: 'lesson-turn',
      fen,
      recentMoves: [],
      playerSide: 'white',
      move: { uci, san: '', grade: 'Best', playedScore: { cp: 0 } },
      candidates: [],
      // The Engine has no replies once the game is over; even a forged one can't keep the threat.
      replies: [{ uci: threat.uci, san: '', score: { cp: 0 }, pv: [threat.uci] }],
      threat,
    });
    // The Back-rank mate Lesson: Black threatens Rxd1+, and Rxd8# takes the rook with mate.
    const backRank = '3r2k1/p4ppp/qp6/8/8/1P6/P1B2PPP/3R2K1 w - - 0 4';
    const rxd1: Threat = { side: 'black', uci: 'd8d1', san: 'Rxd1+', pv: ['d8d1'], score: { cp: 900 }, winLoss: 0.9 };
    expect(buildBrief({ ask: ask(backRank, 'd1d8', rxd1), profile })).not.toHaveProperty('threat');
    expect(buildBrief({ ask: { ...ask(backRank, 'd1d8', rxd1), replies: [] }, profile })).not.toHaveProperty('threat');
    // Black's pawn threatens hxg1=Q, and 1. Ne2 leaves Black no legal move: stalemate.
    const stalemate = '7k/5K2/6Q1/8/8/8/7p/6NB w - - 0 1';
    const promote: Threat = { side: 'black', uci: 'h2g1q', san: 'hxg1=Q', pv: ['h2g1q'], score: { cp: 0 }, winLoss: 0.2 };
    expect(buildBrief({ ask: ask(stalemate, 'g1e2', promote), profile })).not.toHaveProperty('threat');
  });

  it('the budget check fails on an oversized brief', () => {
    const brief = buildBrief({ ask: longGameAsk(), profile });
    const oversized: Brief = { ...brief, summary: 'z'.repeat(BRIEF_BUDGET) };
    expect(() => assertBriefWithinBudget(oversized)).toThrow(BriefTooLargeError);
  });

  it('carries only the Engine’s judgements: no field for the Coach’s own evaluation', () => {
    const brief = buildBrief({ ask: longGameAsk(), profile });
    expect(Object.keys(brief)).not.toContain('evaluation');
    expect(brief.candidates.length).toBeGreaterThan(0);
    for (const c of brief.candidates) expect(c.evaluation).toMatch(/^([+-]\d+\.\d\d|-?M\d+|0\.00)$/);
  });

  it('carries the Winning Chances the Board’s bar shows either side of every golden move', () => {
    // The bar reads the Engine's best line in the position on the board. The golden lines are what
    // the Engine reports at verify mode's depth, in the browser and on the desktop alike.
    const analysisOf = (fen: string, lines: readonly Candidate[]): Analysis => ({ fen, depth: 10, lines: lines.map((c) => ({ pv: c.pv, score: c.score, depth: 10 })) });
    const bar = (fen: string, lines: readonly Candidate[]) => {
      const shown = scoreFromAnalysis(fen, analysisOf(fen, lines));
      // The brief has the bar's numbers, without its label (#32).
      return shown ? winningChancesFor(shown.score, shown.pov, 'white').short : undefined;
    };
    const differ: string[] = [];
    let compared = 0;
    for (const g of golden.games) {
      g.moves.forEach((m, i) => {
        const replies = g.moves[i + 1]?.candidates ?? [];
        const shown = { before: bar(m.fenBefore, m.candidates), after: bar(m.fenAfter, replies) };
        // The last move of an unfinished game: the fixture has no Engine lines after it.
        if (!shown.after) return;
        const ask: CoachAsk = {
          job: 'why',
          question: 'How did my winning chances change?',
          fen: m.fenBefore,
          recentMoves: [],
          playerSide: 'white',
          move: { uci: m.uci, san: m.san, grade: m.grade, playedScore: m.playedScore },
          candidates: m.candidates,
          replies,
        };
        const said = buildBrief({ ask, profile }).winningChances;
        compared++;
        if (said?.before !== shown.before || said?.after !== shown.after) differ.push(`${g.site} ${m.ply}. ${m.san}: the bar ${shown.before} → ${shown.after}, the brief ${said?.before} → ${said?.after}`);
      });
    }
    expect(compared).toBeGreaterThan(300);
    expect(differ.length, differ.slice(0, 3).join('\n')).toBe(0);
  });

  it('carries a Review moment’s Winning Chances from the scores its card and bar show', () => {
    // A Review scores each position with the graded move that led to it, which the desktop passes.
    const g = game('fzjtms6a');
    const ply = 61;
    const [before, after] = [scoreAfterPly(g.moves, ply - 1), scoreAfterPly(g.moves, ply)];
    if (!before || !after) throw new Error('fixture too short');
    const brief = buildBrief({ ask: { ...longGameAsk(), positionBefore: before, positionAfter: after }, profile });
    expect(brief.winningChances).toEqual({ side: 'white', before: winningChancesFor(before.score, before.pov, 'white').short, after: winningChancesFor(after.score, after.pov, 'white').short });
  });

  it('counts mate from the position shown in a Review’s Why Question, keeping the full candidate line', () => {
    // Qxg6 Qg1+ Rxg1 e4 Qg4# is mate in three from the start and two after Qxg6.
    const ask = longGameAsk(56, 'wab4h6cl');
    const after = scoreAfterPly(game('wab4h6cl').moves, 57);
    if (!after) throw new Error('fixture too short');
    const brief = buildBrief({ ask: { ...ask, job: 'why', question: 'How did my winning chances change?', positionAfter: after }, profile });
    expect(brief.candidates[0]).toMatchObject({ san: 'Qxg6', evaluation: 'M3' });
    expect(brief.winningChances?.after).toBe('White mates in 2');
    expect(brief.move?.evaluationAfter).toBe('M2');
  });

  it('uses the board for an already delivered mate and keeps the move’s own score when no position score is available', () => {
    const mate = buildBrief({ ask: { ...longGameAsk(44, 'c1n2u39k'), job: 'why' }, profile });
    expect(mate.winningChances?.after).toBe('White has checkmated');
    expect(mate.move?.evaluationAfter).toBe('M0');
    const unfinished = buildBrief({ ask: { ...longGameAsk(56, 'wab4h6cl'), job: 'why', question: 'How did my winning chances change?' }, profile });
    expect(unfinished.winningChances?.after).toBeUndefined();
    expect(unfinished.move?.evaluationAfter).toBe('M3');
  });

  it('carries White’s Winning Chances for a Black move on the Board, whose bar names White’s (#52)', () => {
    // 1… e5 in the golden Italian Game: Black's move, asked about on the Board, which sends no playerSide.
    const g = game('i425hmuv');
    const m = g.moves[1]!;
    expect(m.side).toBe('black');
    const ask: CoachAsk = { job: 'why', question: 'How did my winning chances change?', fen: m.fenBefore, recentMoves: ['e4'], move: { uci: m.uci, san: m.san, grade: m.grade, playedScore: m.playedScore }, candidates: m.candidates, replies: g.moves[2]!.candidates };
    const best = m.candidates[0]!;
    const brief = buildBrief({ ask: { ...ask, chancesSide: 'white' }, profile });
    const white = brief.winningChances;
    // White's best reply is +0.55, so the after-position is -0.55 for Black, the mover.
    expect(brief.move?.evaluationAfter).toBe('-0.55');
    expect(white?.side).toBe('white');
    expect(white?.before).toBe(winningChancesFor(best.score, 'black', 'white').short);
    // The Player's side is not changed by it: the brief speaks to the Player as before.
    expect(buildBrief({ ask: { ...ask, chancesSide: 'white' }, profile }).playerSide).toBeUndefined();
    // Where a screen doesn't say, the side to move's, as before.
    expect(buildBrief({ ask, profile }).winningChances?.side).toBe('black');
  });

  it('has the numbers in a Why Question only when the Player asks for one, and otherwise a word for who stands better', () => {
    const ask: CoachAsk = { ...longGameAsk(), job: 'why' };
    const briefFor = (question?: string, wishes?: string[]) => buildBrief({ ask: { ...ask, ...(question ? { question } : {}) }, profile, ...(wishes ? { wishes } : {}) });
    for (const question of [undefined, 'why was that bad?', 'what should i have played', 'i wanted to win the pawn', 'am i cooked or nah', "who's winning now?"]) {
      const brief = briefFor(question);
      expect(brief, question).not.toHaveProperty('winningChances');
      expect(brief.move?.standing, question).toMatch(/^(White|Black) is (better|winning)$|^the game is about level$/);
    }
    for (const question of ['what are my winning chances now?', 'how many percent did it cost', 'whats the eval', 'how much worse is it?', 'am i above 50%?', 'how many points did i drop']) {
      const brief = briefFor(question);
      expect(brief.winningChances, question).toBeDefined();
      expect(brief.move, question).not.toHaveProperty('standing');
    }
    // A Wish about the numbers holds for every question (ADR 0031); any other Wish doesn't bring them back.
    expect(briefFor('why was that bad?', ['tell me how my winning chances changed']).winningChances).toBeDefined();
    expect(briefFor('why was that bad?', ['short answers please'])).not.toHaveProperty('winningChances');
    // Where the screen hides the bar, not even the word: it could give the answer away.
    const hidden = buildBrief({ ask: { ...ask, hideWinningChances: true }, profile });
    expect(hidden).not.toHaveProperty('winningChances');
    expect(hidden.move).not.toHaveProperty('standing');
    // A key moment is as it was: its card shows the same numbers.
    expect(buildBrief({ ask: longGameAsk(), profile }).winningChances).toBeDefined();
  });

  it('says who stands better from the score the bar shows, whoever moved', () => {
    const at = (cp: number, side: 'white' | 'black') => {
      const m = game('i425hmuv').moves[side === 'white' ? 0 : 1]!;
      const ask: CoachAsk = { job: 'why', fen: m.fenBefore, recentMoves: [], move: { uci: m.uci, san: m.san, grade: 'Mistake', playedScore: { cp: 0 } }, candidates: m.candidates, positionAfter: { score: { cp }, pov: 'white' } };
      return buildBrief({ ask, profile }).move?.standing;
    };
    expect([at(600, 'white'), at(600, 'black')]).toEqual(['White is winning', 'White is winning']);
    expect([at(-150, 'white'), at(-150, 'black')]).toEqual(['Black is better', 'Black is better']);
    expect(at(10, 'black')).toBe('the game is about level');
  });

  it('carries only the Winning Chances in the position when there is no move, for the side to move', () => {
    const { move: _move, playerSide: _side, ...rest } = longGameAsk();
    const brief = buildBrief({ ask: { ...rest, job: 'why' }, profile });
    const best = rest.candidates[0];
    if (!best) throw new Error('fixture has no candidates');
    expect(brief.winningChances).toEqual({ side: turnOf(rest.fen), before: winningChancesFor(best.score, turnOf(rest.fen)).short });
  });

  it('includes only the slice of the Player Profile that matches the topic', () => {
    expect(profileSlice(profile, 'Italian Game')).toEqual({
      goals: ['Learn the Italian Game properly'],
    });
    expect(profileSlice(profile, 'London System')).toBeUndefined();
  });

  it('keeps the recent moves numbered from the current position', () => {
    const g = game('i425hmuv');
    const m = g.moves[6] as (typeof g.moves)[number];
    const brief = buildBrief({ ask: { job: 'why', fen: m.fenBefore, recentMoves: g.moves.slice(0, 6).map((x) => x.san), candidates: m.candidates }, profile });
    expect(brief.recentMoves).toBe('1. e4 e5 2. Bc4 Nc6 3. Nf3 Bc5');
  });

  it('names no moves in a Hint’s facts, and trims the facts last to keep a brief in budget', () => {
    // Puzzle Hzxlt: Bxf7+ mates in 2; a Hint may say so, but not with the moves.
    const fen = 'r2qkb1r/ppp2pp1/2np1n1p/4p3/2B1P3/1QP2b1P/PP1P1PP1/RNB1R1K1 w kq - 0 9';
    const pv = ['c4f7', 'e8e7', 'b3e6'];
    const ask: CoachAsk = { job: 'hint', fen, recentMoves: [], playerSide: 'white', candidates: [{ uci: 'c4f7', san: 'Bxf7+', score: { mate: 2 }, pv }] };
    const hint = buildBrief({ ask, profile });
    expect(hint.candidates[0]?.result).toBe('White mates in 2');
    expect(buildBrief({ ask: { ...ask, job: 'why' }, profile }).candidates[0]?.result).toContain('(Bxf7+');
    // A brief made too big by a long question and summary still fits once facts are trimmed.
    const big = buildBrief({ ask: { ...longGameAsk(), question: 'x'.repeat(2000) }, profile, summary: 'y'.repeat(5000) });
    expect(briefSize(big)).toBeLessThanOrEqual(BRIEF_BUDGET);
  });

  it('never gives Live Coaching the better move, on every Mistake and Blunder of the golden games', () => {
    let checked = 0;
    let shortened = 0;
    for (const g of golden.games) {
      for (const [i, m] of g.moves.entries()) {
        if (m.grade !== 'Mistake' && m.grade !== 'Blunder') continue;
        const replies = g.moves[i + 1]?.candidates ?? [];
        const ask: CoachAsk = {
          job: 'live',
          fen: m.fenBefore,
          recentMoves: g.moves.slice(0, i).map((x) => x.san),
          playerSide: m.side,
          move: { uci: m.uci, san: m.san, grade: m.grade, playedScore: m.playedScore },
          candidates: m.candidates,
          replies,
        };
        const brief = buildBrief({ ask, profile });
        const where = `${g.site} ply ${m.ply}`;
        expect(brief.candidates, where).toEqual([]);
        // The Player's moves in each reply's line stop before one they should have played instead.
        const better = buildBrief({ ask: { ...ask, job: 'why' }, profile }).candidates.filter((c) => c.grade === 'Best' || c.grade === 'Good');
        expect(better.length, where).toBeGreaterThan(0);
        for (const [k, r] of (brief.replies ?? []).entries()) {
          const line = r.line.split(' ').filter(Boolean);
          const own = line.filter((_, n) => n % 2 === 0).map((san) => san.replace(/[+#]$/, ''));
          for (const b of better) expect(own, `${where} ${r.san}`).not.toContain(b.san.replace(/[+#]$/, ''));
          if (line.length < Math.min(5, replies[k]?.pv.length ?? 0) - 1) shortened++;
          // What takes a reply back is a move of the Player's too: said only with the line that shows it.
          if (!line.length) expect(r.does ?? '', `${where} ${r.san}`).not.toContain('takes back the');
        }
        // Its facts name no move of the line either.
        expect(brief.move?.result ?? '', where).not.toContain('(');
        expect(guardReply(brief, { text: '', moves: [m.candidates[0]!.uci], arrows: [{ uci: m.candidates[0]!.uci, brush: 'green' }], highlights: [] }), where).toMatchObject({ moves: [], arrows: [] });
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(5);
    expect(shortened).toBeGreaterThan(0);
  });

  it('tells Live Coaching who takes a reply back, so a trade isn’t told as a lost piece, unless that is the better move', () => {
    // From a Lichess game: 20. Bd5 Bxd5 21. cxd5, where f4 was better.
    const fen = '2kr1r2/ppp4p/2npb1q1/6p1/2P3P1/PPB1P2P/4QPB1/R4RK1 w - - 1 20';
    const best = { uci: 'f2f4', san: 'f4', score: { cp: 226 }, pv: ['f2f4', 'e6d7'] };
    const ask: CoachAsk = {
      job: 'live', fen, recentMoves: [], playerSide: 'white', move: { uci: 'g2d5', san: 'Bd5', grade: 'Blunder', playedScore: { cp: 39 } }, candidates: [best],
      replies: [{ uci: 'e6d5', san: 'Bxd5', score: { cp: -39 }, pv: ['e6d5', 'c4d5', 'c6e7', 'a1d1'] }],
    };
    const [reply] = buildBrief({ ask, profile }).replies ?? [];
    expect(reply?.does).toContain("White's pawn on c4 takes back the bishop");
    expect(reply?.line).toBe('cxd5 Ne7 Rad1');
    // With a knight on c3 that should have gone to d5 itself, it takes back there: neither the line nor the fact says so.
    const knight = fen.replace('PPB1P2P', 'PPN1P2P');
    const nd5 = { uci: 'c3d5', san: 'Nd5', score: { cp: 226 }, pv: ['c3d5'] };
    const kept = buildBrief({ ask: { ...ask, fen: knight, candidates: [nd5], replies: [{ uci: 'e6d5', san: 'Bxd5', score: { cp: -39 }, pv: ['e6d5', 'c3d5'] }] }, profile }).replies?.[0];
    expect(kept).toMatchObject({ line: '', does: "takes White's bishop on d5" });
  });

  it('tells Live Coaching what kind of chance a move passes up, only when it loses nothing itself', () => {
    // Puzzle Hzxlt: Bxf7+ mates in 2, and a3 is a quiet move instead.
    const fen = 'r2qkb1r/ppp2pp1/2np1n1p/4p3/2B1P3/1QP2b1P/PP1P1PP1/RNB1R1K1 w kq - 0 9';
    const candidates: CoachAsk['candidates'] = [{ uci: 'c4f7', san: 'Bxf7+', score: { mate: 2 }, pv: ['c4f7', 'e8e7', 'b3e6'] }];
    const ask: CoachAsk = { job: 'live', fen, recentMoves: [], playerSide: 'white', move: { uci: 'a2a3', san: 'a3', grade: 'Blunder', playedScore: { cp: 0 } }, candidates, replies: [] };
    const brief = buildBrief({ ask, profile });
    expect(brief.move?.missed).toBe('a forced mate');
    expect(JSON.stringify(brief)).not.toMatch(/Bxf7|c4f7|Qe6/);
    expect(buildBrief({ ask: { ...ask, job: 'why' }, profile }).move).not.toHaveProperty('missed');
    // Qb6 gives the queen away: that is the reason, not the mate it missed.
    const lost = buildBrief({ ask: { ...ask, move: { uci: 'b3b6', san: 'Qb6', grade: 'Blunder', playedScore: { cp: -900 } }, replies: [{ uci: 'a7b6', san: 'axb6', score: { cp: 900 }, pv: ['a7b6'] }] }, profile });
    expect(lost.move?.result).toBe('White loses a queen');
    expect(lost.move).not.toHaveProperty('missed');
  });

  it('keeps Live Coaching and Hint briefs short: facts only on the move, the best move and the best reply', () => {
    const g = game('i425hmuv');
    const m = g.moves[20] as (typeof g.moves)[number]; // 11. Bxf7+
    const ask: CoachAsk = {
      job: 'live',
      fen: m.fenBefore,
      recentMoves: [],
      playerSide: 'white',
      move: { uci: m.uci, san: m.san, grade: m.grade, playedScore: m.playedScore },
      candidates: m.candidates,
      replies: g.moves[21]?.candidates ?? [],
    };
    for (const job of ['live', 'hint'] as const) {
      const brief = buildBrief({ ask: { ...ask, job }, profile });
      expect(brief.candidates.slice(1).every((c) => !c.does && !c.result), job).toBe(true);
      expect(brief.replies?.slice(1).every((r) => !r.does), job).toBe(true);
    }
    expect(buildBrief({ ask, profile }).move?.does).toContain("takes Black's pawn on f7");
  });
});

/** A Review overview's ask for a golden game, as a Review builds it. */
function overviewAsk(id: string, playerSide: 'white' | 'black' = 'white', game: GameFacts | undefined = undefined): CoachAsk {
  const g = golden.games.find((x) => x.site.endsWith(id));
  if (!g) throw new Error(`No golden game ${id}`);
  return {
    job: 'review-overview',
    fen: g.moves.at(-1)?.fenAfter as string,
    recentMoves: g.moves.map((m) => m.san),
    playerSide,
    candidates: [],
    opening: 'Italian Game',
    game: game ?? gameFacts({ opening: g.opening, result: '1-0' }, g.moves, pickKeyMoments(g.moves, playerSide)),
  };
}

describe('a Review overview’s brief', () => {
  it('carries both sides’ Move Grade counts, the key moments and the standout moves, and no position facts', () => {
    const brief = buildBrief({ ask: overviewAsk('i425hmuv'), profile });
    expect(brief.game).toEqual({
      opening: 'Italian Game: Giuoco Piano, Greco\'s Attack',
      result: '1-0',
      grades: { player: 'Best 10, Good 10, Inaccuracy 2, Mistake 2, Blunder 0', opponent: 'Best 14, Good 9, Inaccuracy 1, Mistake 0, Blunder 0' },
      moments: [
        { move: '11. Bxf7+', uci: 'c4f7', by: 'white', grade: 'Mistake', better: 'axb4', betterUci: 'a3b4' },
        { move: '12. Bg5', uci: 'c1g5', by: 'white', grade: 'Mistake', better: 'Ng5', betterUci: 'f3g5' },
        { move: '18. d5', uci: 'd4d5', by: 'white', grade: 'Inaccuracy', better: 'Qe2', betterUci: 'd1e2' },
        { move: '24. Bxc5', uci: 'e3c5', by: 'white', grade: 'Inaccuracy', better: 'Qxd5', betterUci: 'd1d5' },
      ],
      standouts: [{ move: '9… d5', uci: 'd7d5', by: 'black', grade: 'Best', only: true }],
    });
    // The whole game, not one position: no candidates, no move, no Winning Chances of the final position.
    expect(brief).toMatchObject({ job: 'review-overview', candidates: [], maxWords: 90 });
    expect(brief.move).toBeUndefined();
    expect(brief.winningChances).toBeUndefined();
  });

  it('counts the Player’s Move Grades as the Player’s, whichever side they had', () => {
    const brief = buildBrief({ ask: overviewAsk('i425hmuv', 'black'), profile });
    expect(brief.game?.grades.player).toBe('Best 14, Good 9, Inaccuracy 1, Mistake 0, Blunder 0');
    expect(brief.game?.moments.map((m) => m.move)).toEqual(['16… Nc6']);
  });

  it('stays within its budget for a long game, and for the most moves and longest names it can hold', () => {
    for (const g of golden.games) {
      for (const side of ['white', 'black'] as const) {
        const brief = buildBrief({ ask: overviewAsk(g.site.slice(-8), side), profile, summary: 'y'.repeat(5000) });
        expect(briefSize(brief)).toBeLessThanOrEqual(BRIEF_BUDGET);
      }
    }
    // The longest golden game, 67 plies, with every move it ever played as a recent move.
    expect(briefSize(buildBrief({ ask: overviewAsk('fzjtms6a'), profile }))).toBeLessThanOrEqual(BRIEF_BUDGET);
    // Five key moments and eight standout moves, each with the longest SAN, number and better move there is.
    const long = { side: 'black' as const, uci: 'e7d8q', san: 'exd8=Q+', label: '199… exd8=Q+', grade: 'Inaccuracy' as const };
    const worst: GameFacts = {
      opening: 'O'.repeat(500),
      result: '1/2-1/2',
      grades: { white: { Best: 300, Good: 300, Inaccuracy: 300, Mistake: 300, Blunder: 300 }, black: { Best: 300, Good: 300, Inaccuracy: 300, Mistake: 300, Blunder: 300 } },
      moments: Array.from({ length: MAX_KEY_MOMENTS }, (_, i) => ({ ...long, ply: i, better: { uci: 'e7d8q', san: 'exd8=Q+' } })),
      standouts: Array.from({ length: MAX_STANDOUTS }, (_, i) => ({ ...long, ply: 10 + i, only: true })),
    };
    const brief = buildBrief({ ask: overviewAsk('fzjtms6a', 'black', worst), profile });
    expect(briefSize(brief)).toBeLessThanOrEqual(BRIEF_BUDGET);
    // It fits whole: nothing about the game was trimmed away.
    expect(brief.game?.moments).toHaveLength(MAX_KEY_MOMENTS);
    expect(brief.game?.standouts).toHaveLength(MAX_STANDOUTS);
  });
});

describe('the Coach-move guard', () => {
  const g = game('i425hmuv');
  const m = g.moves[20] as (typeof g.moves)[number]; // 11. Bxf7+
  const ask: CoachAsk = {
    job: 'review-moment',
    fen: m.fenBefore,
    recentMoves: [],
    move: { uci: m.uci, san: m.san, grade: m.grade, playedScore: m.playedScore },
    candidates: m.candidates,
    replies: g.moves[21]?.candidates ?? [],
  };
  const brief = buildBrief({ ask, profile });
  const reply = (over: Partial<CoachRawReply>): CoachRawReply => ({ text: 'x', moves: [], arrows: [], highlights: [], ...over });

  it('strips an unlisted move and arrow but keeps the words, which most often follow the Engine’s own line', () => {
    const text = 'After Nd7 the bishop on g4 has no way back, and the Bg4 pin is gone.';
    const out = guardReply(brief, reply({ text, moves: ['a1a2'], arrows: [{ uci: 'a1a2', brush: 'red' }] }));
    expect(out.text).toBe(text);
    expect(out.moves).toEqual([]);
    expect(out.arrows).toEqual([]);
    expect(out.stripped).toHaveLength(2);
  });

  it('allows the Engine’s candidates, the move itself and the replies to it', () => {
    const allowed = allowedMoves(brief);
    for (const c of brief.candidates) expect(allowed.has(c.uci)).toBe(true);
    expect(allowed.has(m.uci)).toBe(true);
    for (const r of brief.replies ?? []) expect(allowed.has(r.uci)).toBe(true);
  });

  it('uses Engine grades when the Coach marks losing alternatives as good or best', () => {
    const defence = buildBrief({ ask: { job: 'why', fen: m.fenAfter, recentMoves: [], candidates: ask.replies! }, profile });
    expect(defence.candidates.map((c) => [c.san, c.grade])).toEqual([['Rxf7', 'Best'], ['Kxf7', 'Mistake'], ['Kh8', 'Blunder']]);
    const raw = reply({ arrows: [{ uci: 'f8f7', brush: 'blue' }, { uci: 'g8f7', brush: 'blue' }, { uci: 'g8h8', brush: 'green' }] });
    expect(guardReply(defence, raw).arrows.map((a) => a.brush)).toEqual(['green', 'red', 'red']);
  });

  it('strips a legal move the Engine never suggested, and an illegal one', () => {
    const notSuggested = 'h2h3';
    expect(allowedMoves(brief).has(notSuggested)).toBe(false);
    const best = brief.candidates[0]?.uci as string;
    const out = guardReply(brief, reply({ moves: [best, notSuggested, 'e1e8'], arrows: [{ uci: notSuggested, brush: 'red' }, { uci: best, brush: 'green' }] }));
    expect(out.moves).toEqual([best]);
    expect(out.arrows).toEqual([{ from: best.slice(0, 2), to: best.slice(2, 4), brush: 'green' }]);
    expect(out.stripped).toHaveLength(3);
  });

  it('allows the opponent’s threat, legal after a pass, and still strips a move that is neither a candidate nor the threat', () => {
    const fen = 'rnbqkbnr/ppp1pppp/8/3p4/4P3/8/PPPP1PPP/RNBQKBNR w KQkq d6 0 2';
    const threat: Threat = { side: 'black', uci: 'd5e4', san: 'dxe4', pv: ['d5e4'], score: { cp: 120 }, winLoss: 0.15 };
    const withThreat = buildBrief({
      ask: { job: 'why', fen, recentMoves: [], candidates: [{ uci: 'e4d5', san: 'exd5', score: { cp: 40 }, pv: ['e4d5'] }], threat },
      profile,
    });
    const out = guardReply(withThreat, reply({ moves: ['e4d5', 'd5e4', 'h2h3'], arrows: [{ uci: 'd5e4', brush: 'red' }] }));
    expect(out.moves).toEqual(['e4d5', 'd5e4']);
    expect(out.arrows).toEqual([{ from: 'd5', to: 'e4', brush: 'red' }]);
    expect(out.stripped).toEqual(['move h2h3 is not in the Engine\'s output']);
    // Without the threat in the brief, the same move is stripped.
    const without = buildBrief({ ask: { job: 'why', fen, recentMoves: [], candidates: [{ uci: 'e4d5', san: 'exd5', score: { cp: 40 }, pv: ['e4d5'] }] }, profile });
    expect(guardReply(without, reply({ moves: ['d5e4'] })).moves).toEqual([]);
  });

  it('allows the threat’s move only where it is legal: after the move, when the brief has one', () => {
    const fen = 'rnbqkbnr/ppp1pppp/8/3p4/4P3/8/PPPP1PPP/RNBQKBNR w KQkq d6 0 2';
    const threat = { by: 'black' as const, san: 'dxe4', uci: 'd5e4', line: '' };
    const base: Brief = { ...brief, fen, candidates: [], move: undefined, replies: undefined, threat };
    // 2. Nf3 left the threat on: dxe4 is legal after it.
    expect(allowedMoves({ ...base, move: { san: 'Nf3', uci: 'g1f3', grade: 'Mistake', evaluationAfter: '-1.10' }, threat: { ...threat, ignored: true } }).has('d5e4')).toBe(true);
    // 2. exd5 took the pawn: a brief that still carried the threat would not get it past the guard.
    const exd5: Brief = { ...base, move: { san: 'exd5', uci: 'e4d5', grade: 'Best', evaluationAfter: '+0.60' } };
    expect(allowedMoves(exd5).has('d5e4')).toBe(false);
    expect(guardReply(exd5, reply({ moves: ['d5e4'], arrows: [{ uci: 'd5e4', brush: 'red' }] }))).toMatchObject({ moves: [], arrows: [] });
  });

  describe('a Hint’s words', () => {
    const hint = (fen: string, uci: string, san: string) =>
      buildBrief({ ask: { job: 'hint', fen, recentMoves: [], candidates: [{ uci, san, score: { cp: 500 }, pv: [uci] }] }, profile });
    const said = (b: Brief, text: string) => guardReply(b, reply({ text }));
    // The rook takes on g7 with check: 1. Rxg7+.
    const rook = hint('6k1/6p1/8/8/8/8/8/K5R1 w - - 0 1', 'g1g7', 'Rxg7+');
    // The pawn takes on e8 and promotes with mate: 1. fxe8=Q#.
    const pawn = hint('4r2k/5Ppp/8/8/8/8/8/K7 w - - 0 1', 'f7e8q', 'fxe8=Q#');

    it('rejects an imaginary target and a future attack that is already on the board', () => {
      const fen = playLine(INITIAL_FEN, ['e2e4', 'e7e5', 'd1h5', 'b8c6', 'f1c4', 'g8f6']).at(-1)!.fenAfter;
      const position = hint(fen, 'h5f7', 'Qxf7#');
      expect(said(position, 'The knight will attack your queen.').text).toBe(HINT_FALLBACK);
      expect(said(position, 'Look at the king on f7.').text).toBe(HINT_FALLBACK);
      expect(said(position, 'Look at the black pawn on f2.').text).toBe(HINT_FALLBACK);
      expect(said(position, 'There is a mate on f2.').text).toBe(HINT_FALLBACK);
      const correct = 'Your queen is under attack. Can you find a check?';
      expect(said(position, correct).text).toBe(correct);
    });

    it('that name a move, in SAN or UCI, become the fallback, and the guard says why', () => {
      for (const text of ['Play Rxg7+ now.', 'Rxg7 wins.', 'Look at Rg7!', 'Try g1g7.', 'G1-G7 is strong.', 'Rxg7# would be nice']) {
        const out = said(rook, text);
        expect(out.text, text).toBe(HINT_FALLBACK);
        expect(out.stripped).toEqual(['text names Rxg7+, which a Hint keeps back']);
      }
      for (const text of ['fxe8=Q# ends it.', 'What about fxe8=Q?', 'fxe8Q', 'Play f7e8q.', 'xe8=Q#, fe8=Q']) expect(said(pawn, text).text, text).toBe(HINT_FALLBACK);
    });

    it('that name another legal move are kept back too, and so is castling', () => {
      expect(said(rook, 'A king move like Kb2 changes nothing.').text).toBe(HINT_FALLBACK);
      const castle = hint('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1', 'a1a8', 'Rxa8+');
      expect(said(castle, 'Not O-O yet.').text).toBe(HINT_FALLBACK);
      expect(said(castle, 'Not 0-0-0 yet.').text).toBe(HINT_FALLBACK);
    });

    it('may say where pieces stand: a square alone names no move, unless it is the Engine’s pawn move', () => {
      for (const text of ['Your king on a1 is safe; the pawn on g7 guards the king.', 'The g-file matters.']) expect(said(rook, text).text).toBe(text);
      const start = hint(INITIAL_FEN, 'e2e4', 'e4');
      expect(said(start, 'Aim for e4.').text).toBe(HINT_FALLBACK);
      // d4 is a legal pawn move, but not one of the Engine's in the brief: a square, then.
      expect(said(start, 'Think about the d4 square.').text).toBe('Think about the d4 square.');
    });

    it('that say the move in words or with a figurine are kept back too (the Verdict on #74)', () => {
      // The bishop on e4 can take the knight on c6: 1. Bxc6.
      const bishop = hint('6k1/8/2n5/8/4B3/8/8/K7 w - - 0 1', 'e4c6', 'Bxc6');
      for (const text of ['The bishop can take the knight on c6.', 'Try ♗xc6.', 'Try ♝xc6!', 'Your bishops eye c6, so use them.', 'Take the knight on c6.']) {
        expect(said(bishop, text).text, text).toBe(HINT_FALLBACK);
      }
      // A piece and a square it can go to: 1. Nf5.
      const knight = hint('6k1/8/8/8/8/4N3/8/K7 w - - 0 1', 'e3f5', 'Nf5');
      expect(said(knight, 'Bring the knight to f5.').text).toBe(HINT_FALLBACK);
      // The piece it would take and its square, with a word for taking, whoever takes: 1. Rxc6.
      const rookTakes = hint('6k1/8/2n5/8/8/8/8/K1R5 w - - 0 1', 'c1c6', 'Rxc6+');
      expect(said(rookTakes, 'You can capture the knight on c6.').text).toBe(HINT_FALLBACK);
      // A pawn named in words: "the c-pawn".
      expect(said(hint('6k1/8/8/8/8/8/2P5/K7 w - - 0 1', 'c2c4', 'c4'), 'Push the c-pawn to c4.').text).toBe(HINT_FALLBACK);
    });

    it('say castling in words only when castling is legal', () => {
      const castle = hint('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1', 'a1a8', 'Rxa8+');
      for (const text of ['Time to castle.', 'Castling would help.']) expect(said(castle, text).text, text).toBe(HINT_FALLBACK);
      expect(said(rook, 'Your king has already castled away from danger.').text).toBe('Your king has already castled away from danger.');
    });

    it('may name a piece where it stands, but not a square a piece of that kind could go to', () => {
      // The Player's own bishop on c6: no bishop moves to c6, so this says where it stands.
      const own = hint('6k1/8/2B5/8/8/8/8/K7 w - - 0 1', 'c6d5', 'Bd5');
      expect(said(own, 'Watch the bishop on c6.').text).toBe('Watch the bishop on c6.');
      // Black's bishop on c6, which the Player's bishop on e4 can take: the same words could tell the
      // Player to take it, so the general Hint is said instead. A false alarm costs a Hint its detail,
      // never the answer.
      const theirs = hint('6k1/8/2b5/8/4B3/8/8/K7 w - - 0 1', 'e4c6', 'Bxc6');
      expect(said(theirs, 'Watch the bishop on c6.').text).toBe(HINT_FALLBACK);
      // No square, no move: the prompt keeps such words out.
      expect(said(theirs, 'Think about the piece on the long diagonal.').text).toBe('Think about the piece on the long diagonal.');
      // A square and a piece in different sentences name no move together.
      expect(said(theirs, 'The bishop is strong. Look at c6.').text).toBe('The bishop is strong. Look at c6.');
    });

    it('pass when they name nothing, and other jobs may still name moves', () => {
      expect(said(rook, 'The black king is short of squares, and a file is open.').text).toBe('The black king is short of squares, and a file is open.');
      const why = buildBrief({ ask: { job: 'why', fen: '6k1/6p1/8/8/8/8/8/K5R1 w - - 0 1', recentMoves: [], candidates: [{ uci: 'g1g7', san: 'Rxg7+', score: { cp: 500 }, pv: ['g1g7'] }] }, profile });
      expect(guardReply(why, reply({ text: 'Rxg7+ wins a pawn with check.' })).text).toBe('Rxg7+ wins a pawn with check.');
    });
  });

  it('lets the Coach name the Engine’s line after a move the Player asked about, each move where the line plays it, but draw only the move', () => {
    // 1. e4 e5 2. Nf3 Nc6 3. Bc4 Nd4, and the Player asks about 4. Nxe5: 4… Qg5 5. Bxf7+ Kd8 6. Ng4.
    const fen = 'r1bqkbnr/pppp1ppp/8/4p3/2BnP3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4';
    const nxe5 = { uci: 'f3e5', san: 'Nxe5', score: { cp: -50 }, pv: ['f3e5', 'd8g5', 'c4f7', 'e8d8', 'e5g4'] };
    const why = (asked?: Candidate[]) =>
      buildBrief({ ask: { job: 'why', fen, recentMoves: [], candidates: [{ uci: 'e1g1', san: 'O-O', score: { cp: 30 }, pv: ['e1g1'] }], asked }, profile });
    const lineMoves = ['d8g5', 'c4f7', 'e8d8', 'e5g4'];
    expect([...askedLineMoves(why([nxe5]))]).toEqual(lineMoves);
    const arrows = ['f3e5', ...lineMoves].map((uci) => ({ uci, brush: 'blue' as const }));
    const out = guardReply(why([nxe5]), reply({ moves: ['f3e5', ...lineMoves, 'd8h4'], arrows }));
    expect(out.moves).toEqual(['f3e5', ...lineMoves]);
    // The board shows the position before the line: Bxf7+ would read as a move to play now, and Kd8 isn't legal there.
    expect(out.arrows).toEqual([{ from: 'f3', to: 'e5', brush: 'red' }]);
    // 4… Qh4 is legal after 4. Nxe5 but not in the Engine's line.
    expect(out.stripped).toEqual(["move d8h4 is not in the Engine's output", ...lineMoves.map((uci) => `arrow ${uci} is not in the Engine's output`)]);
    // Without the question, the same line gets nothing past the guard.
    expect(guardReply(why(), reply({ moves: lineMoves })).moves).toEqual([]);
  });

  it('lets a Review’s overview name only the game moves its brief lists, and draw nothing', () => {
    const overview = buildBrief({ ask: overviewAsk('i425hmuv'), profile });
    // The key moments, each one's better move and the standout move; nothing else, not even a legal game move.
    expect([...allowedMoves(overview)].sort()).toEqual(['a3b4', 'c1g5', 'c4f7', 'd1d5', 'd1e2', 'd4d5', 'd7d5', 'e3c5', 'f3g5'].sort());
    const out = guardReply(overview, reply({ moves: ['c4f7', 'd7d5', 'e2e4', 'g1f3'], arrows: [{ uci: 'c4f7', brush: 'red' }], highlights: ['f7'] }));
    expect(out.moves).toEqual(['c4f7', 'd7d5']);
    expect(out).toMatchObject({ arrows: [], highlights: [] });
    expect(out.stripped).toEqual([
      "move e2e4 is not in the Engine's output",
      "move g1f3 is not in the Engine's output",
      'arrow c4f7: an overview draws no arrows',
    ]);
  });

  it('strips every move and arrow from a Hint', () => {
    const hint = buildBrief({ ask: { ...ask, job: 'hint' }, profile });
    const best = hint.candidates[0]?.uci as string;
    const out = guardReply(hint, reply({ moves: [best], arrows: [{ uci: best, brush: 'green' }], highlights: ['e4'] }));
    expect(out).toMatchObject({ moves: [], arrows: [], highlights: [] });
  });
});
