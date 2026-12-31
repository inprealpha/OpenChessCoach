// The fake Coach for CI, tests and verify mode. It replays recorded replies keyed
// by request, falls back to a deterministic reply built from the brief, and can be scripted to
// return any reply, including a move the Engine never suggested. When it has the Engine it asks the
// desktop's Engine one question, or the scripted ones. It names a tempting move that
// fails, as the real Coach is told to. The backend records every brief it receives in
// the coach_calls table.
import type { Brief, BriefCandidate } from '@chess-coach/shared/coach/brief';
import type { EngineAnswer, EngineQuestion } from '@chess-coach/shared/coach/engine-tool';
import type { CoachRawReply } from '@chess-coach/shared/coach/types';
import { saidInPlay, type CoachStatus } from '@chess-coach/shared/protocol';
import { otherSide, positionKey, SIDE_NAMES } from '@chess-coach/shared/chess';
import { GRADE_WORDS, isSoundGrade } from '@chess-coach/shared/grader';
import type { z } from 'zod';
import type { BoardArgs } from './board-tool.ts';
import { PUPIL_SCHEMA } from './prompts.ts';
import { CoachDeadlineError, CoachLimitError, CoachUnavailableError, type CoachCall, type CoachPort, type FormCall } from './port.ts';

export type ScriptedReply =
  /** `questions` are what the fake Coach asks the Engine before it answers. */
  | { kind: 'reply'; reply: Partial<CoachRawReply>; questions?: EngineQuestion[]; /** What it puts on the board, in a conversation about the Player's own chess. */ show?: z.infer<typeof BoardArgs> | z.infer<typeof BoardArgs>[] }
  /** The Coach fails, after asking the Engine `questions` first. */
  | { kind: 'limit'; questions?: EngineQuestion[] }
  | { kind: 'unavailable'; questions?: EngineQuestion[] }
  /** With the Engine, the call runs into its deadline. */
  | { kind: 'deadline' };

export interface FakeCoachOptions {
  /** Recorded replies keyed by `recordingKey(brief)`. */
  recordings?: Record<string, CoachRawReply>;
  /** Milliseconds before each streamed chunk, the first one too. */
  chunkDelayMs?: number;
}

/** Match a recording to the evidence behind its words. */
export function recordingKey(brief: Brief): string {
  // A shorter game imported from a FEN can end on exactly the same position,
  // including both counters, without ever having played the earlier moves.
  if (brief.job === 'review-overview' && brief.game) {
    const moves = brief.game.moves.map((m) => [m.move, m.grade, ...(m.only ? ['only'] : [])].join(' '));
    return [brief.job, brief.fen, brief.playerSide, ...moves].join('|');
  }
  // A move in another game can reach the same diagram yet have different
  // Review evidence. The recorded explanation depends on the full starting
  // position and the actual grade and alternative in the current brief.
  if (brief.job === 'review-moment') {
    return [brief.job, brief.fen, brief.move?.uci, brief.playerSide, brief.move?.grade, brief.candidates[0]?.uci].join('|');
  }
  return `${brief.job}|${positionKey(brief.fen)}|${brief.move?.uci ?? ''}|${brief.playerSide ?? ''}`;
}

export class FakeCoach implements CoachPort {
  readonly name = 'fake' as const;
  private readonly recordings: Record<string, CoachRawReply>;
  private readonly chunkDelayMs: number;
  private readonly scripted: ScriptedReply[] = [];
  /** Every brief received, in order, and the model each call asked for. */
  readonly briefs: Brief[] = [];
  readonly models: string[] = [];
  /** The deadline each call with the Engine was given, if any. */
  readonly deadlines: (number | undefined)[] = [];

  /** The Player's games, where the last call could look through them. */
  lastGames: CoachCall['games'];
  /** What the last answer could have started. */
  lastStarts: CoachCall['starts'];
  /** What the last call was told of the board the Player had before them. */
  onBoard: string | undefined;
  /** The board of the last call, for a test to ask itself. */
  lastBoard: CoachCall['board'];

  get lastBrief(): Brief | undefined {
    return this.briefs.at(-1);
  }

  constructor(options: FakeCoachOptions = {}) {
    this.recordings = options.recordings ?? {};
    this.chunkDelayMs = options.chunkDelayMs ?? 5;
  }

  /** Queues a reply for the next call. */
  script(next: ScriptedReply): void {
    this.scripted.push(next);
  }

  clearScript(): void {
    this.scripted.length = 0;
  }

  async status(): Promise<CoachStatus> {
    return { state: 'ready' };
  }

  /** The pupil gets what a few words stand for. Whatever comes after the first thing it was told, it takes as "but not if that loses a piece". */
  async fillIn({ schema, prompt }: FormCall): Promise<unknown> {
    if (schema !== PUPIL_SCHEMA) return { false: [] };
    const said = [...prompt.matchAll(/^\d+\. (".*")$/gm)].map((m) => JSON.parse(m[1]!) as string);
    const [rule] = Object.entries(PUPIL_KNOWS).filter(([word]) => said[0]!.toLowerCase().includes(word)).map(([, r]) => r);
    return {
      list: [...(said.length > 1 ? [{ way: 'never', move: 'leaves >= 3' }] : []), ...(rule ? [rule] : [])],
      understood: said.length > 1 ? 'I don’t do it when I lose a piece.' : 'I do that whenever I can.',
      missing: rule ? '' : 'I didn’t get that. Say which moves I should play.',
    };
  }

  async ask(call: CoachCall, onText: (delta: string) => void): Promise<CoachRawReply> {
    this.briefs.push(call.brief);
    this.models.push(call.model);
    this.lastGames = call.games;
    this.lastStarts = call.starts;
    if (call.engine) this.deadlines.push(call.deadlineMs);
    const scripted = this.scripted.shift();
    if (call.engine && scripted && scripted.kind !== 'reply' && scripted.kind !== 'deadline') {
      for (const q of scripted.questions ?? []) await call.engine.ask(q);
    }
    if (scripted?.kind === 'deadline' && call.engine) throw new CoachDeadlineError(call.deadlineMs ?? 90_000);
    // No reset time: the backend then assumes one from its own (possibly fake) clock.
    if (scripted?.kind === 'limit') throw new CoachLimitError('Your Claude usage limit has been reached.');
    if (scripted?.kind === 'unavailable') throw new CoachUnavailableError('Claude Code is not logged in on the desktop.');
    const recording = this.recordings[recordingKey(call.brief)];
    let base = recording ?? templateReply(call.brief);
    for (const seen of call.looked && !call.board ? (JSON.parse(call.looked) as EngineAnswer[]) : []) base = withAnswer(base, seen);
    if (call.engine) {
      const questions = (scripted?.kind === 'reply' ? scripted.questions : undefined) ?? (call.looked ? [] : defaultQuestions(call.brief));
      for (const q of questions) {
        const { text, refused } = await call.engine.ask(q);
        // Keep the tool move for the guard, without appending a search log
        // to the Review or changing a recorded answer.
        if (!refused) {
          const checked = withAnswer(base, JSON.parse(text) as EngineAnswer);
          base = recording || call.job === 'review-moment' ? { ...checked, text: base.text } : checked;
        }
      }
    }
    this.onBoard = call.board && call.looked;
    this.lastBoard = call.board;
    if (scripted?.kind === 'reply' && scripted.show) for (const show of [scripted.show].flat()) await call.board?.show(show);
    const reply: CoachRawReply = scripted?.kind === 'reply' ? { ...base, ...scripted.reply } : base;
    for (const chunk of chunks(reply.text)) {
      if (this.chunkDelayMs) await new Promise((r) => setTimeout(r, this.chunkDelayMs));
      if (call.signal?.aborted) break;
      onText(chunk);
    }
    return reply;
  }
}

const PUPIL_KNOWS: Record<string, { way: 'never' | 'always'; move: string }> = {
  check: { way: 'always', move: 'gives_check = 1' },
  castle: { way: 'always', move: 'castles IS NOT NULL' },
};

function chunks(text: string): string[] {
  const words = text.split(/(?<=\s)/);
  const out: string[] = [];
  for (let i = 0; i < words.length; i += 3) out.push(words.slice(i, i + 3).join(''));
  return out;
}

/** The fake Coach's one question: what the Engine plays after its best move, so a reply names a move only the Engine's answer has. */
function defaultQuestions(brief: Brief): EngineQuestion[] {
  const best = brief.candidates[0];
  return best ? [{ line: [best.san] }] : [];
}

/** Adds what the Engine answered to a reply: the best move in the position asked about, named, not drawn. */
function withAnswer(reply: CoachRawReply, answer: EngineAnswer): CoachRawReply {
  const shown = answer.move ?? answer.candidates[0];
  if (!shown) return reply;
  const text = answer.move
    ? `${reply.text} I checked ${shown.san} with the Engine after ${answer.after}: it is graded ${shown.grade}.`
    : `${reply.text} I checked with the Engine: after ${answer.after}, its best move is ${shown.san}.`;
  return { ...reply, text };
}

/** Facts that say what a move doesn't do, or what it risks: true, but no reason to play it. */
const NO_REASON = /^(?:lands on|does nothing about) /;

/** Give one reason for a possible reply or alternative. Some facts already have a subject. */
function reviewReason(option: BriefCandidate): string {
  const fact = option.san.endsWith('#') ? 'gives checkmate' : option.does?.split('; ').find((f) => !NO_REASON.test(f));
  if (!fact) return '';
  return fact.startsWith('now ') ? `. Now ${fact.slice(4)}` : `, which ${fact}`;
}

/** A deterministic reply that only uses moves from the brief, in the glossary's words. */
export function templateReply(brief: Brief): CoachRawReply {
  // Answers what was typed. Otherwise it says nothing unless scripted, so the app's own words show, as they do without a Coach.
  if (saidInPlay(brief.job)) return { text: brief.question ? `You typed something about ${brief.move?.san}, graded ${brief.move?.grade}.` : '', arrows: [], highlights: [] };
  const best = brief.candidates[0];
  const alt = brief.candidates.find(
    (c) => c.uci !== best?.uci && c.uci !== brief.move?.uci && (brief.job !== 'review-moment' || isSoundGrade(c.grade)),
  );
  const reply = brief.replies?.[0];
  const arrows: CoachRawReply['arrows'] = [];
  const add = (c: BriefCandidate | { uci: string } | undefined, brush: 'green' | 'blue' | 'red' | 'yellow') => {
    if (!c || arrows.some((a) => a.uci === c.uci)) return;
    arrows.push({ uci: c.uci, brush });
  };
  let text: string;
  switch (brief.job) {
    case 'review-overview':
      return overviewReply(brief);
    case 'about-player':
      return { text: `Counted in your games: ${brief.player?.slice(0, 3).join(' ')}`, arrows: [], highlights: [] };
    case 'lesson-turn': {
      const grade = brief.move?.grade ?? 'Good';
      const sound = grade === 'Best' || grade === 'Good';
      const verdict = sound ? 'a sound choice' : 'not the best idea here';
      text = `You chose ${brief.move?.san ?? 'a move'}, graded ${grade}, which is ${verdict}.${chances(brief)} The Engine's top choice is ${best?.san ?? 'unclear'}.`;
      if (reply) text += ` Your opponent's main option next is ${reply.san}.`;
      // The Lesson's key idea, so journeys see the focus reached the Coach.
      const idea = brief.focus?.keyIdea;
      if (idea) text += ` Key idea: ${idea}${/[.!?…]$/.test(idea) ? '' : '.'}`;
      text += grade === 'Best' || grade === 'Good' ? ' Let\'s continue the Lesson.' : ' Try another move.';
      // Arrows for the move and the reply only: an arrow for another move for the Player would stay
      // on the board, and may point at the answer to the Lesson's next decision. The words above
      // may still name the Engine's top choice.
      if (brief.move) add(brief.move, sound ? 'green' : 'red');
      add(reply, 'yellow');
      break;
    }
    case 'review-moment': {
      // A game the owner didn't play names the side by colour, as the real Coach is told to (#33).
      const side = SIDE_NAMES[brief.sideToMove];
      const who = brief.ownGame === false ? side + '’s ' : '';
      const move = brief.move;
      // A direct Coach request can ask about a sound move, or only a position.
      if (move) {
        text = `${who}${move.san} was ${GRADE_WORDS[move.grade]}.`;
        add(move, move.grade === 'Best' ? 'green' : move.grade === 'Good' ? 'blue' : 'red');
      } else text = best ? `${side} could play ${best.san}${reviewReason(best)}.` : `${side} to move.`;
      if (reply) text += ` ${SIDE_NAMES[otherSide(brief.sideToMove)]} can reply with ${reply.san}${reviewReason(reply)}.`;
      if (move && best && best.uci !== move.uci) text += ` Instead, ${side} could play ${best.san}${reviewReason(best)}.`;
      add(best, 'green');
      add(alt, 'blue');
      break;
    }
    case 'why':
    default: {
      text = brief.move
        ? `${brief.move.san} is graded ${brief.move.grade}.${chances(brief)} The best move was ${best?.san ?? 'another move'}.`
        : `The best move here is ${best?.san ?? 'unclear'}.${chances(brief)}`;
      // A move the Player's question names takes the place of the other option, with the facts the brief gives for it.
      const asked = brief.candidates.find((c) => c.asked);
      if (asked) {
        text += ` You asked about ${asked.san}: it is graded ${asked.grade}.`;
        if (asked.does) text += ` It ${asked.does}.`;
        if (asked.result) text += ` If both sides play well, ${asked.result}.`;
      } else if (alt) text += ` ${alt.san} is graded ${alt.grade} because the Engine's line after it, ${alt.line || alt.san}, gives up some of the advantage.`;
      if (brief.player) text += ` ${brief.player.join(' ')}`;
      if (brief.question) text += ' That answers your Why Question.';
      add(best, 'green');
      if (brief.move && brief.move.uci !== best?.uci) add(brief.move, 'red');
      // An asked move that is the Engine's best is already drawn in green, and the other option is drawn in its place.
      add(asked && asked.uci !== best?.uci ? asked : alt, 'blue');
      break;
    }
  }
  if ((brief.job === 'why' || brief.job === 'review-moment') && brief.move?.draw) text = `${brief.move.san} is graded ${brief.move.grade}. ${brief.move.draw}`;
  // The threat, by the side that makes it: in the position, as the board's Threat arrow names
  // it, or after a move that left it on, as the Engine's best reply.
  if (brief.threat) {
    const side = SIDE_NAMES[brief.threat.by];
    text += brief.move
      ? ` ${brief.move.san} leaves ${side}'s threat ${brief.threat.san} on.`
      : ` Watch out: ${side} threatens ${brief.threat.san}.`;
  }
  return { text, arrows, highlights: [] };
}

/** The brief's Winning Chances, with their numbers word for word, as a key moment shows them. */
function chances(brief: Brief): string {
  const c = brief.winningChances;
  if (!c) return '';
  // A percentage is the side's; a mate is said as the brief says it.
  const say = (x: string) => (x.endsWith('%') ? `${SIDE_NAMES[c.side]}’s winning chances: ${x}` : x);
  return c.after ? ` Before it, ${say(c.before)}. After it, ${say(c.after)}.` : ` ${say(c.before)}.`;
}

/** A Review's overview from its brief alone: each side's moves that stood out, named as the brief writes them. */
function overviewReply(brief: Brief): CoachRawReply {
  const game = brief.game;
  if (!game) return { text: 'This Review has no game to give an overview of.', arrows: [], highlights: [] };
  const named = (own: boolean) => game.moves.filter((m) => (m.by === brief.playerSide) === own).map((m) => `${m.move} (${m.grade})`).join(', ') || 'none';
  // A game the owner didn't play names both sides by colour (#33).
  const [your, theirs] = brief.ownGame === false && brief.playerSide ? [`${SIDE_NAMES[brief.playerSide]}'s`, `${SIDE_NAMES[otherSide(brief.playerSide)]}'s`] : ['Your', "Your opponent's"];
  return { text: `${your} moves that stood out: ${named(true)}. ${theirs}: ${named(false)}.`, arrows: [], highlights: [] };
}
