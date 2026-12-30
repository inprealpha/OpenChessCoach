<script lang="ts">
  // A Lesson: an opening, or worked examples of a Theme, an endgame or a way of thinking, in one or
  // more parts. The intro says what the Player will learn and which Lessons it builds on.
  // At each of the Player's decisions the Coach asks "what are your options here?", the Engine grades
  // the chosen move, the app shows how often players at the Player's level choose each move (openings
  // only), and the Lesson's own text or the Coach explains. Every Coach call carries the Lesson's
  // learning goal and the part's key idea; the Player sees a key idea only once its part is played.
  // A move that isn't the Lesson's keeps the answer back: the Player may try another move, or
  // continue with the Lesson's move, which then shows with its note before the Lesson moves on. A
  // move that gives checkmate counts as the Lesson's move, and ends its part. The Coach's arrows show
  // no move for the Player but the one on the board: another may be the next decision's answer.
  // Where a part has a tempting move, the board shows it played and the Player first plays the
  // opponent's best answer to it, as in a second chance. That needs no Coach: the answer's
  // note says what it does. Where the Lesson takes any sound move, one that isn't its own is right too.
  // "How to read moves and signs" explains the move notation the Lesson's texts use, for a beginner.
  // Once the Lesson is complete its final board is free: a move on it starts a variation, which Back
  // to the Lesson drops. Not before: the next decision's answer stays kept back.
  import Signs from '../components/Signs.svelte';
  import { SIGNS } from '../lib/signs.svelte.ts';
  import { tick } from 'svelte';
  import type { GradedMove } from '@chess-coach/shared/analysis';
  import { isCheck, moveLabel, otherSide, outcomeOf, playLine, playUci, SIDE_NAMES } from '@chess-coach/shared/chess';
  import type { CoachRequest } from '@chess-coach/shared/coach/types';
  import { canSkip, decisionsMade, LEVEL_NAMES, suggestNext, TRACK_NAMES, yoursSays } from '@chess-coach/shared/content/course';
  import {
    BANDS,
    decisionAfter,
    decisions,
    type Credit,
    type Decision,
    type LessonData,
    type LessonKind,
    type LessonNode,
    type LessonPart,
  } from '@chess-coach/shared/content/lessons';
  import { LESSON_BUTTONS } from '@chess-coach/shared/lesson-buttons';
  import { GRADE_WORDS, isSoundGrade, MOVE_GRADES, type MoveGrade } from '@chess-coach/shared/grader';
  import AskDock from '../components/AskDock.svelte';
  import Board from '../components/Board.svelte';
  import BoardBar from '../components/BoardBar.svelte';
  import Icon from '../score/Icon.svelte';
  import Mast from '../components/Mast.svelte';
  import CoachPanel from '../components/CoachPanel.svelte';
  import MoveRow from '../components/MoveRow.svelte';
  import PlanStepDone from '../components/PlanStepDone.svelte';
  import GradeBadge from '../components/GradeBadge.svelte';
  import VariationBar from '../components/VariationBar.svelte';
  import { api } from '../lib/api.svelte.ts';
  import { lessonArrows, lessonHighlights } from '../lib/arrows.ts';
  import { askAbout } from '../lib/ask.ts';
  import { narrow } from '../lib/narrow.svelte.ts';
  import { CoachThread, type WhyAsk } from '../lib/coach.svelte.ts';
  import { lessonCatalogue, loadLesson } from '../lib/content.ts';
  import { loadContent } from '../lib/load-content.svelte.ts';
  import { gradeForCoach } from '../lib/engine/engine.svelte.ts';
  import { Line } from '../lib/game.svelte.ts';
  import { gradeCount, gradeMark } from '../lib/grades.ts';
  import { MATE_MISSED, missedWords, namesLessonMove, saysIt } from '../lib/lesson-clue.ts';
  import { hintFor } from '../lib/hint.ts';
  import { askInPlay, LOOKING } from '../lib/in-play.ts';
  import { sayOfOtherMove } from '../lib/other-move.ts';
  import { lessonProgress, lessonStatus, saveLessonProgress } from '../lib/lesson-progress.svelte.ts';
  import { keptPlan } from '../lib/plan.svelte.ts';
  import { profile } from '../lib/profile.svelte.ts';
  import { SAFE_MOVES } from '../lib/puzzle-sets.ts';
  import { router } from '../lib/router.svelte.ts';
  import { wayBack, type WayBack } from '../lib/way-back.ts';
  import { pastSecondTap } from '../lib/second-tap.ts';
  import { editWork, store } from '../lib/storage.ts';
  import { stepLine, Variation, type Step } from '../lib/variation.svelte.ts';
  let { lessonId }: { lessonId: string } = $props();

  let lesson = $state<LessonData | null>(null);
  let missing = $state(false);
  /** `shown`: the Player chose to continue with the Lesson's move, which the board now shows with its note. */
  let phase = $state<'intro' | 'decide' | 'feedback' | 'shown' | 'done'>('intro');
  let step = $state(0);
  let resumeStep = $state(0);
  let typed = $state('');
  let result = $state<GradedMove | null>(null);
  /** What is said about the Player's move when it isn't the Lesson's: the Coach's sentence, or the app's own words. Null while the Coach is asked. */
  let own = $state<string | null>('');
  /** Counts the moves tried and taken back, so words still being worked out for one never show with another. */
  let tries = 0;
  /** The last of the Coach's words before the Lesson's move was shown or an answer for the opponent played: on a phone they leave with what they were about. */
  let heard = $state(-1);
  let hintLevel = $state(0);
  let hintArrow = $state<{ from: string; to: string; brush: 'green' } | null>(null);
  let grading = $state(false);
  let flipped = $state(false);
  let advancing = $state(false);
  /** The Lesson's move has only just come: its Continue stands where the one before it stood, and a second tap there would skip the note. */
  let justShown = $state(false);
  let board = $state<ReturnType<typeof Board>>();
  let dock = $state<ReturnType<typeof AskDock>>();
  /** On a phone, the question has the panel. */
  let asking = $state(false);
  let doneCard = $state<HTMLElement>();
  let panelBody = $state<HTMLElement>();
  // Each decision, its feedback and the end open the panel at its top, where the choice to make is.
  $effect(() => {
    void step;
    // The end scrolls to its own card.
    if (phase !== 'done') panelBody?.scrollTo({ top: 0 });
  });
  /** The Lesson's move once shown, so Show the move says it once per decision. */
  let shownMove: { fen: string; arrow: { from: string; to: string; brush: 'green' } } | null = null;
  /** The Move Grade of the Player's first try at each decision played this time, for the summary at the end. */
  let firstGrades = $state<Record<number, MoveGrade>>({});
  /** The decisions where Show the move came before the Player's first try: the summary counts them apart. */
  let shownFirst = $state<Record<number, true>>({});
  /** The decisions a checkmate made needless: the rest of its part. The summary counts them as covered. */
  let skipped = $state<Record<number, true>>({});
  const line = new Line();
  const coach = new CoachThread();
  /** The Player's own moves from the finished Lesson's final position. */
  const variation = new Variation();
  /** Another reply to the Lesson's move, stepped through on the board: which one, and how many of its moves. */
  let aside = $state<{ reply: number; at: number } | null>(null);
  const progress = lessonProgress();

  /** An example for the thinking box that fits the Theme or endgame being taught, within its two lines on a 375px phone. */
  const THINKING: Record<string, string> = {
    forks: 'I want to attack two pieces at once…',
    pins: 'I want to pin a piece to a more valuable one behind it…',
    'pinned-pieces': 'I want to attack the piece that can’t move…',
    skewers: 'I want to attack a piece and win the one behind it…',
    'discovered-attacks': 'I want to move one piece out of another’s way…',
    'back-rank-mate': 'I want to mate the king on its back rank…',
    'mating-patterns': 'I want to trap the king where it stands…',
    'removing-the-defender': 'I want to take away the piece that guards it…',
    'king-and-pawn': 'I want my king in front of the pawn…',
    'rook-endgames': 'I want my rook active, behind the passed pawn…',
    'candidate-moves': 'My candidates are … and …',
    'simple-plans': 'My worst piece is … so I want to…',
  };
  /** The example for a Lesson without its own, by kind. */
  const KIND_THINKING: Record<LessonKind, string> = {
    opening: 'I want to control the centre…',
    theme: 'I want to win a piece by…',
    endgame: 'I want to cut off the enemy king…',
    thinking: 'I want to check what they threaten…',
  };

  const decisionList = $derived<Decision[]>(lesson ? decisions(lesson) : []);
  const current = $derived<Decision | undefined>(decisionList[step]);
  /** Where the Lesson starts, or goes on from. */
  const first = $derived(decisionList[resumeStep] ?? decisionList[0]);
  /** A phone has no room for a board beside the words: there the Lesson opens as a page. */
  const overview = $derived(phase === 'intro' && (narrow.on || !first));
  const node = $derived<LessonNode | undefined>(current?.node);
  const part = $derived(current?.part ?? lesson?.parts[0]);
  /** The tempting move on the board, while the Player looks for the opponent's best answer to it. */
  const answers = $derived(current?.answers);
  const isOpening = $derived(lesson?.kind === 'opening');
  /** Popularity at the Player's level, when the games database has enough games for this position. */
  const popular = $derived(node ? node.popular[profile.level] : []);
  const counted = $derived(popular[0] && `${popular[0].games.toLocaleString()} games`);
  /** Whether the Player's move gives checkmate: like the Lesson's move, it is correct, and it ends its part. */
  const mates = $derived(result !== null && !answers && givesMate(result));
  /** Whether the Player's move is right here: see `accepts`. */
  const lessonMove = $derived(result !== null && accepts(result));
  /** A move that isn't the Lesson's: the answer stays hidden while the Player may try again. */
  const otherMove = $derived(phase === 'feedback' && result !== null && !lessonMove);
  /** A right move that isn't the Lesson's own. The note is about the Lesson's board, so it waits until that is shown. */
  const alsoRight = $derived(phase === 'feedback' && result !== null && lessonMove && !mates && result.uci !== node?.main);
  /** What the Player asked about this decision's move, over the Coach's answer to it. */
  const question = $derived.by(() => {
    const said = coach.entries.filter((e) => e.from === 'player' && e.id > heard).at(-1)?.text;
    return result && said && !said.startsWith(result.san) ? said : undefined;
  });
  /** How often players at the Player's level choose the move the Player chose, without the others, which would show the answer. */
  const mine = $derived(result ? popular.find((p) => p.uci === result?.uci) : undefined);
  /** "Checkmate!" or a stalemate, when the move on the board ends the game. */
  const ending = $derived.by(() => {
    if (phase !== 'feedback' && phase !== 'shown') return '';
    const outcome = outcomeOf(line.fen);
    if (outcome?.reason === 'checkmate') return 'Checkmate!';
    if (outcome?.reason === 'stalemate') return 'Stalemate: the game is drawn.';
    return '';
  });
  const thinkingExample = $derived(lesson ? (THINKING[lesson.id] ?? KIND_THINKING[lesson.kind]) : '');
  /**
   * The Lessons this one builds on, with how far the Player got in each. Nothing is locked: they are
   * links, not a gate. One below the Player's level counts as known, so it is optional.
   */
  const builtOn = $derived(
    (lesson?.priorKnowledge ?? []).flatMap((id) => {
      const l = lessonCatalogue.find((x) => x.id === id);
      if (!l) return [];
      const status = lessonStatus(progress.list, l.id, l.decisions);
      return [{ ...l, status: status === 'Not started' && canSkip(l, profile.level) ? 'Optional at your level' : status }];
    }),
  );
  /** Whether the decision on screen is the last of its part, so the part's key idea can show once it is played well. */
  const lastOfPart = $derived(current !== undefined && decisionList[step + 1]?.partIndex !== current.partIndex);
  /** Whether the move on the board ends its part: the part's last decision, or a checkmate before it. */
  const endsPart = $derived(lastOfPart || (phase === 'feedback' && mates));
  /** Whether Continue completes the Lesson. */
  const finishes = $derived(endsPart && current?.partIndex === decisionList.at(-1)?.partIndex);
  /** Whether it is the first of its part: the part's text describes the position it starts from. */
  const firstOfPart = $derived(current !== undefined && decisionList[step - 1]?.partIndex !== current.partIndex);
  /** The opponent's move that led to this decision. */
  const lastReply = $derived(node && node.ply > 0 ? line.moves[node.ply - 1] : undefined);
  /** A part where the Player changes sides from the part before it, so the board has turned round. */
  const sideChanged = $derived(current !== undefined && current.partIndex > 0 && lesson?.parts[current.partIndex - 1]?.side !== current.part.side && !/You are (White|Black)/.test(current.part.text ?? ''));
  /** "5 Best, 1 Good, 2 Mistakes, 1 after Show the move": the Player's first tries, in Move Grade order. */
  const tally = $derived.by(() => {
    const tries = Object.entries(firstGrades)
      .filter(([s]) => !(s in shownFirst))
      .map(([, g]) => g);
    const counts = MOVE_GRADES.map((g) => [g, tries.filter((x) => x === g).length] as const)
      .filter(([, n]) => n > 0)
      .map(([g, n]) => gradeCount(n, g));
    const shown = Object.keys(firstGrades).filter((s) => s in shownFirst).length;
    return [...counts, ...(shown ? [`${shown} after Show the move`] : [])].join(', ');
  });
  /** What the tally covers: every decision, or only those played since the Player resumed. */
  const tallyLead = $derived.by(() => {
    const n = Object.keys(firstGrades).length;
    if (n + Object.keys(skipped).length === decisionList.length) return 'Your first tries';
    return n === 1 ? 'Your first try at the one decision you played this time' : `Your first tries at the ${n} decisions you played this time`;
  });
  /** The Player's progress with this Lesson counted complete, for what comes after it. */
  const progressAfter = $derived.by(() => {
    if (!lesson) return progress.list;
    const { id } = lesson;
    const done = { lessonId: id, step: decisionList.length, completed: true, updatedAt: new Date().toISOString() };
    return [...progress.list.filter((p) => p.lessonId !== id), done];
  });
  /** The Lesson the app suggests next, counting this one as complete. */
  const suggestion = $derived(lesson ? suggestNext(lessonCatalogue, progressAfter, profile.level, { rating: profile.lichessRating, ...progress.known }) : undefined);
  const nextLesson = $derived(suggestion?.lesson);
  /** One that their own games ask for says so. */
  const nextYours = $derived(suggestion?.why === 'yours' ? yoursSays(suggestion.lesson, progress.known) : undefined);
  const forSafeMoves = $derived(lesson?.id === SAFE_MOVES.lessonId);
  /** The next unfinished Lesson in this one's track, in the course order, whatever its level. */
  const nextInTrack = $derived.by(() => {
    if (!lesson) return undefined;
    const { id, track } = lesson;
    const finished = new Set(progressAfter.filter((p) => p.completed).map((p) => p.lessonId));
    const at = lessonCatalogue.findIndex((l) => l.id === id);
    return lessonCatalogue.slice(at + 1).find((l) => l.track === track && !finished.has(l.id));
  });

  /** Named only where the next Lesson leaves the track: two next ones of the same track read as a riddle. */
  const elsewhere = $derived(!keptPlan.justDone && nextLesson && nextInTrack && nextLesson.track !== lesson?.track ? nextInTrack : undefined);

  /** The Lesson's learning goal and the part's key idea, sent with every Coach call during the Lesson. */
  function lessonFocus(p: LessonPart | undefined = part): Pick<CoachRequest, 'lessonFocus' | 'toFind'> {
    if (!lesson || !p) return {};
    // The desktop ends the Engine's lines before the next decision's answer.
    const next = phase !== 'done' ? decisionList[step + 1] : undefined;
    return { lessonFocus: { lesson: lesson.name, learningGoal: lesson.goal, keyIdea: p.keyIdea }, ...(next?.part === p ? { toFind: next.node.mainSan } : {}) };
  }

  /**
   * Whether a move is right at this decision: the one the Lesson teaches, a checkmate, which is as good,
   * or any sound move where the Lesson takes them all, unless there is mate at once to find. An answer for the opponent that is about as good
   * as the best one is always right.
   */
  function accepts(move: GradedMove): boolean {
    return move.uci === node?.main || (!answers && givesMate(move)) || ((!!answers || (!!lesson?.anySound && !node?.mainSan.endsWith('#'))) && isSoundGrade(move.grade));
  }

  function givesMate(move: Pick<GradedMove, 'fenAfter'>): boolean {
    return outcomeOf(move.fenAfter)?.reason === 'checkmate';
  }

  const LESSONS: WayBack = { href: '#/lessons', text: 'Lessons', label: 'Back to the Lessons' };
  const way = $derived(wayBack(router.route, router.trail, LESSONS));

  const loading = loadContent(() => load(lessonId));
  // Back or Forward to the Lesson puts back the Player's place once the Lesson has rendered.
  const contentShown = router.loadsLater();
  $effect(() => {
    if (lesson || missing) contentShown();
  });

  async function load(id: string): Promise<void> {
    const data = await loadLesson(id);
    if (!data) {
      missing = true;
      return;
    }
    lesson = data;
    flipped = false;
    const local = (await store.get<number>(`lesson:${id}`)) ?? 0;
    let saved = local;
    if (api.state === 'online') {
      try {
        const { lessons } = await api.request('lessons.progress', {});
        const p = lessons.find((l) => l.lessonId === id);
        const desktop = p && !p.completed ? p.step : 0;
        // Whichever got further wins. Progress saved only on this device (offline, or a reload
        // before the desktop answered) is sent to the desktop now.
        saved = Math.max(local, desktop);
        if (local > desktop) await api.request('lessons.update', { lessonId: id, step: local, completed: false });
      } catch {
        // offline: use the local copy
      }
    }
    resumeStep = decisionsMade(saved, decisions(data).length);
  }

  /** Start (or Resume) once: a double click must not show the first decision's prompt twice. */
  async function start(s: number): Promise<void> {
    if (phase !== 'intro') return;
    // Back to the Lesson reopens it on its intro, at the top: no place in the decisions is kept.
    router.opensAtTop();
    firstGrades = {};
    shownFirst = {};
    skipped = {};
    showDecision(s);
    // Start went with the intro: the keyboard goes on from the board.
    await tick();
    board?.focus();
  }

  function showDecision(s: number): void {
    if (!lesson) return;
    step = s;
    asking = false;
    const d = decisionList[s];
    if (!d) return;
    const n = d.node;
    line.reset(d.part.fen, d.answers ? [d.answers.uci] : d.part.mainLine.slice(0, n.ply));
    result = null;
    aside = null;
    own = '';
    heard = -1;
    typed = '';
    hintLevel = 0;
    hintArrow = null;
    // The previous answer belongs in Earlier, leaving just this decision's prompt in view.
    coach.settle();
    phase = 'decide';
    const looked = decisionList[s - 1]?.answers;
    if (d.answers) coach.say(`You play ${d.answers.san}. Now play ${SIDE_NAMES[otherSide(d.part.side)]}’s best answer.`);
    else if (looked) coach.say(`You know ${SIDE_NAMES[otherSide(d.part.side)]}’s best answer to ${looked.san}. What do you play?`);
    else if (lesson.kind === 'opening') coach.say(`Move ${n.fen.split(' ')[5]}, ${SIDE_NAMES[d.part.side]} to play. Play the move you would choose.`);
    else coach.say(`${SIDE_NAMES[d.part.side]} to move. Play the move you would choose.`);
  }

  /** Keeps the step to resume from on this device, and saves the progress on the desktop or, while it can't be reached, until it is back. */
  async function saveProgress(s: number, completed: boolean): Promise<void> {
    await editWork([`lesson:${lessonId}`], (_, set) => set(`lesson:${lessonId}`, completed ? 0 : s));
    await saveLessonProgress(lessonId, s, completed);
  }

  async function onmove(uci: string): Promise<void> {
    // One Coach call at a time: a move played while a Hint is still on its way waits for it.
    if (phase !== 'decide' || !node || !lesson || grading || coach.busy) return;
    const played = playUci(node.fen, uci);
    if (!played) return;
    line.play(uci);
    grading = true;
    hintArrow = null;
    let g: GradedMove;
    try {
      g = await gradeForCoach(node.ply + 1, node.fen, played.uci, played.fenAfter);
    } catch (err) {
      line.takeBack();
      coach.sayError(err);
      return;
    } finally {
      grading = false;
    }
    result = g;
    if (!(step in firstGrades)) {
      firstGrades[step] = g.grade;
      if (!answers && api.state === 'online') void api.request('lessons.played', { lessonId, startFen: current!.part.fen, moves: current!.part.mainLine.slice(0, node.ply), uci: g.uci }).catch(() => undefined);
    }
    phase = 'feedback';
    // Any checkmate is as good as the Lesson's move. The notes explain the Lesson's own move only.
    const isLessonMove = accepts(g);
    const notes = g.uci === node.main ? (node.notes?.text ?? '') : '';
    const side = current?.part.side ?? lesson.side;
    // The card has the note on the answer already, so only a wrong one needs words here.
    if (answers) {
      coach.settle();
      heard = coach.entries.at(-1)?.id ?? -1;
      if (!isLessonMove) coach.say(answerClue);
      return;
    }
    // The card says what the app itself knows at once: the Lesson's note after its move, and after
    // another what that one does or allows, never the note, which would give the answer away.
    // Words that name the Lesson's move need no Coach: the Player found it, and only has to play it.
    // Why a likely wrong move fails is written in the Lesson. The Coach says it of the others, and answers what was typed.
    const found = isLessonMove ? undefined : namesLessonMove(node.fen, typed, g.uci, node.main);
    // The decision's prompt, which the move has answered.
    coach.fold();
    heard = coach.entries.at(-1)?.id ?? -1;
    if (!isLessonMove) {
      own = null;
      const at = ++tries;
      const missed = missedWords(g);
      const question = typed.trim();
      const written = isSoundGrade(g.grade) ? undefined : node.wrong?.[g.uci];
      const asks = api.coachReady && !found && (!!question || (!written && missed !== MATE_MISSED && !isSoundGrade(g.grade) && !outcomeOf(g.fenAfter)));
      const [apps, coachs] = await Promise.all([
        written ?? sayOfOtherMove(g),
        asks ? askInPlay({ job: 'try', fen: node.fen, recentMoves: [], playerSide: side, moveUci: g.uci, ...(question ? { question } : {}), toFind: node.mainSan }).inTime() : undefined,
      ]);
      // The Player has gone on meanwhile.
      if (at !== tries) return;
      const words = !coachs ? `${apps}${asks && question ? ' The Coach couldn’t answer what you typed.' : ''}` : missed && !saysIt(coachs, missed) ? `${missed} ${coachs}` : coachs;
      own = found ? `${found} ${words}` : words;
    }
    // With nothing typed, the Coach has something to add only after the Lesson's own move: not to its sentence about
    // another, nor after a checkmate, and a quiet one leaves it at the note.
    if (!isLessonMove || !api.coachReady || (!typed.trim() && (givesMate(g) || (notes && api.coach.quiet)))) return;
    // The Coach adds to those words, and nobody has to wait for it: going on drops the call.
    await coach.ask(
      {
        job: 'lesson-turn',
        fen: node.fen,
        recentMoves: line.moves.slice(0, node.ply).map((m) => m.san),
        playerSide: side,
        moveUci: g.uci,
        ...(typed.trim() ? { question: typed.trim() } : {}),
        lesson: { opening: lesson.name, notes },
        ...lessonFocus(current?.part),
      },
      typed.trim() ? `${played.san}: ${typed.trim()}` : played.san,
    );
  }

  /**
   * Try another move, with or without the Coach's answer: its arrows are about the move taken back. The
   * reasoning typed for that move goes too. The keyboard carries on from the board.
   */
  async function retry(): Promise<void> {
    if (!node || phase !== 'feedback') return;
    coach.drop();
    tries++;
    line.takeBack();
    result = null;
    own = '';
    typed = '';
    phase = 'decide';
    coach.settle();
    coach.say('Try another move.');
    await tick();
    board?.focus();
  }

  /** Go on with the Lesson's move: the board shows it, with its note, before the Lesson moves on. */
  async function showLessonMove(): Promise<void> {
    if (!node || phase !== 'feedback' || (lessonMove && !alsoRight)) return;
    coach.drop();
    tries++;
    line.takeBack();
    line.play(node.main);
    coach.clearAnnotations();
    // What the Coach said is about the Player's own move, which has left the board.
    coach.settle();
    heard = coach.entries.at(-1)?.id ?? -1;
    phase = 'shown';
    justShown = true;
    void pastSecondTap().then(() => (justShown = false));
    await tick();
    dock?.focusNext();
  }

  async function next(): Promise<void> {
    // One Continue per decision: a second click while the first is saving would otherwise read the
    // step the first one has just advanced, and skip a decision.
    if (!node || !lesson || advancing || justShown || !(phase === 'shown' || (phase === 'feedback' && lessonMove && !alsoRight))) return;
    advancing = true;
    aside = null;
    coach.drop();
    const from = step;
    // A checkmate ends its part: the decisions left in it are needless.
    const mated = phase === 'feedback' && mates;
    const to = decisionAfter(decisionList, from, mated);
    for (let s = from + 1; s < to; s++) skipped[s] = true;
    try {
      if (to >= decisionList.length) {
        const last = decisionList[from]?.part;
        // The Player's own checkmate stays on the board.
        if (last && !mated) line.reset(last.fen, last.mainLine);
        // Keep the last explanation in Earlier, leaving room for the summary.
        coach.settle();
        hintArrow = null;
        phase = 'done';
        // Bring the card to the top of its panel, so the next Lesson shows without scrolling, and
        // give it the focus, so the keyboard carries on from there.
        await tick();
        if (panelBody && doneCard && getComputedStyle(panelBody).overflowY === 'auto') panelBody.scrollTo({ top: doneCard.offsetTop });
        else {
          // A screen too short for the frame scrolls as a page: only when the card is out of view.
          const box = doneCard?.getBoundingClientRect();
          if (box && (box.top < 0 || box.bottom > innerHeight)) doneCard?.scrollIntoView({ block: 'start' });
        }
        doneCard?.focus({ preventScroll: true });
        await saveProgress(decisionList.length, true);
        await keptPlan.look();
        return;
      }
      await saveProgress(to, false);
      showDecision(to);
      await tick();
      board?.focus();
    } finally {
      advancing = false;
    }
  }

  function hint(): void {
    if (!node || phase !== 'decide' || grading) return;
    // Show the move once per decision: another click (after Try another move, say) brings the
    // arrow back, with no new line.
    if (shownMove?.fen === node.fen) {
      hintArrow = shownMove.arrow;
      return;
    }
    hintLevel++;
    if (hintLevel === 1) {
      coach.say(answers ? answerClue : hintFor(node.fen, part?.mainLine.slice(node.ply) ?? [node.main]));
      return;
    }
    // The Lesson's move, which the Engine grades Best or Good, never another move the
    // Engine likes as well: the Player would then be told it isn't the one the Lesson teaches.
    hintArrow = { from: node.main.slice(0, 2), to: node.main.slice(2, 4), brush: 'green' };
    shownMove = { fen: node.fen, arrow: hintArrow };
    if (!(step in firstGrades)) shownFirst[step] = true;
    coach.say(answers ? `${them}’s best answer is ${node.mainSan}.` : `The Lesson’s move here is ${node.mainSan}.`);
  }

  /**
   * A Lesson hides the Winning Chances bar so it doesn't give the answer away, and so does the Coach.
   * Like every Coach call in a Lesson, a Why Question carries the Lesson's goal and the part's key idea.
   */
  function whyContext(): Pick<CoachRequest, 'playerSide' | 'hideWinningChances' | 'lessonFocus' | 'toFind'> {
    return {
      ...(part ? { playerSide: part.side } : {}),
      hideWinningChances: true,
      ...lessonFocus(),
    };
  }

  /** A move on the finished Lesson's board: it starts a variation from the final position, or carries on the one shown. */
  function explore(uci: string): void {
    if (variation.play(uci, { cursor: line.cursor, fen: line.fen })) coach.clearAnnotations();
  }

  function stepVariation(where: Step): void {
    const before = variation.line.cursor;
    stepLine(variation.line, where);
    if (variation.line.cursor !== before) coach.clearAnnotations();
  }

  function backToLesson(): void {
    variation.leave();
    coach.clearAnnotations();
  }

  const asideMoves = $derived(aside ? playLine(line.fen, node?.notes?.others?.[aside.reply]?.moves ?? []).slice(0, aside.at + 1) : []);
  const asideLast = $derived(asideMoves.at(-1));

  function look(at: typeof aside): void {
    aside = at;
    // The Coach's arrows belong to the board that was there.
    coach.clearAnnotations();
  }

  /** Why a board that takes no move refuses one, in one line beside it. */
  const refusal = $derived.by(() => {
    if (phase === 'decide') return grading ? 'The Engine is grading your move.' : coach.busy ? 'One moment: the Coach is answering.' : '';
    if (phase === 'feedback' && otherMove) return answers ? 'Try another move, or show the best answer.' : 'Try another move, or continue with the Lesson’s move.';
    if (answers && (phase === 'feedback' || phase === 'shown')) return 'Press Continue to choose your own move.';
    if (phase === 'feedback' || phase === 'shown') return alsoRight ? 'Press Continue for the Lesson’s move.' : finishes ? 'Press Continue to finish the Lesson.' : 'Press Continue for the Lesson’s next move.';
    return '';
  });

  /** The Player's own variation on the finished Lesson, the move on the board (the Player's, or the Lesson's once shown), or the position. */
  function whyAbout(): WhyAsk {
    if (phase === 'done' && variation.active) return { ...variation.question(line.moves), ...whyContext() };
    if (asideLast) return { fen: asideLast.fenBefore, recentMoves: [...line.moves, ...asideMoves.slice(0, -1)].map((m) => m.san), ...whyContext(), moveUci: asideLast.uci, label: `Why ${asideLast.san}?` };
    const cursor = line.cursor;
    const move = line.moves[cursor - 1];
    const asked = phase === 'shown' && node ? { moveUci: node.main, label: `Why ${node.mainSan}?` } : phase === 'feedback' && result ? { moveUci: result.uci, label: `Why is ${result.san} ${GRADE_WORDS[result.grade]}?` } : undefined;
    if (asked && move) return { fen: move.fenBefore, recentMoves: line.moves.slice(0, cursor - 1).map((m) => m.san), ...whyContext(), ...asked };
    return { fen: line.fen, recentMoves: line.sansUntilCursor(), ...whyContext(), label: 'What are the ideas in this position?' };
  }

  async function why(question: string): Promise<void> {
    await coach.why(whyAbout(), question);
  }

  /**
   * The Ask box names the move `why` asks about: the move just played on the board (the Player's, or the Lesson's once
   * shown), or the variation's move once the Lesson is complete. Never the Lesson's next move: the box
   * shows only once the decision's move is on the board.
   */
  const askedMove = $derived(phase === 'done' ? (variation.active ? variation.line.lastMove : undefined) : phase === 'feedback' || phase === 'shown' ? (asideLast ?? line.lastMove) : undefined);
  // Shorter on a phone, where the box sits between the step buttons.
  const askPlaceholder = $derived(askAbout(askedMove, narrow.on));

  /** The side the Player plays in this part. */
  const playerSide = $derived(part?.side ?? lesson?.side ?? 'white');
  /** The opponent's side, and its name. */
  const theirSide = $derived(otherSide(playerSide));
  const them = $derived(SIDE_NAMES[theirSide]);
  /** What to look for when the opponent's best answer isn't found, without naming it. */
  const answerClue = $derived(`Look at each capture and each check ${them} has. Which one costs you the most?`);
  /** The position on the board: the Lesson's, or the Player's variation once the Lesson is complete. */
  const boardFen = $derived(variation.active ? variation.fen : (asideLast?.fenAfter ?? line.fen));
  const shownLast = $derived(variation.active ? variation.line.lastMove : (asideLast ?? line.lastMove));
  /** The Coach's arrows, less any other move for the Player (`lessonArrows`), then Show the move's. */
  // Once the Lesson is complete there is no next decision to keep back: the Coach's arrows show as they are.
  const arrows = $derived.by(() => {
    if (phase === 'done') return coach.arrows;
    const shown = lessonArrows(coach.arrows, boardFen, shownLast?.uci, playerSide);
    return hintArrow ? [...shown, hintArrow] : shown;
  });
  /** The Coach's highlights, less any square a move of the Player's could go to (`lessonHighlights`). */
  const highlights = $derived(
    phase === 'done' ? coach.highlights : lessonHighlights(coach.highlights, boardFen, shownLast?.uci, playerSide),
  );
</script>

<section class="screen" class:page={overview} class:overview class:board-screen={lesson && !overview} class:just-shown={justShown}>
  {#if loading.failed}
    <p role="alert">This Lesson couldn’t load. We’ll try again when your desktop reconnects.</p>
    <button type="button" onclick={loading.retry}>Retry</button>
  {:else if missing}
    <h1>Lesson not found</h1>
    <p><a href="#/lessons">Back to the Lessons</a></p>
  {:else if !lesson}
    <p class="muted">Loading the Lesson…</p>
  {:else}
    {#snippet credited(c: Credit)}<a href={c.url} target="_blank" rel="noreferrer">{c.source}</a>, {c.authors}{#if c.licence}, <a href={c.licenceUrl} target="_blank" rel="noreferrer">{c.licence}</a>{/if}{/snippet}
    <!-- The notation every Lesson's text uses, in plain words; closed until the Player opens it. -->
    {#snippet notation()}
      <details class="notation">
        <summary>{SIGNS}</summary>
        <Signs />
      </details>
    {/snippet}
    <!-- On a phone the Coach's words on the move are part of the page, whole, and the foot keeps the way on. -->
    {#snippet said()}
      {#if narrow.on ? !asking && (coach.busy || (coach.entries.at(-1)?.id ?? -1) > heard) : coach.entries.length || api.coach.provider !== 'off'}<div class="said">{#if question}<p class="asked">{question}</p>{/if}<CoachPanel thread={coach} standalone /></div>{/if}
    {/snippet}
    <!-- What else the opponent can play here, one row each. The words come with the row that is on the board. -->
    {#snippet others()}
      {#if node?.notes?.others}
        <div class="others">
          <h2>{them} can also play</h2>
          {#each node.notes.others as other, i (i)}
            {@const moves = playLine(line.fen, other.moves)}
            <MoveRow name={moves[0]!.san} label={`If ${them} plays ${moves[0]!.san}`} {moves} current={aside?.reply === i ? aside.at : undefined} onpick={(at) => look({ reply: i, at })} />
            {#if aside?.reply === i}
              <p>{other.text}</p>
              <button type="button" class="secondary" onclick={() => look(null)}>Back to the Lesson’s move</button>
            {/if}
          {/each}
        </div>
      {/if}
    {/snippet}
    <!-- How often players at the Player's level choose each move here, the Player's (or the Lesson's) move in bold. -->
    {#snippet popularity(uci: string)}
      <div class="popular">
        <h2>What players rated {BANDS[profile.level].label} play here <span class="muted">({counted})</span></h2>
        <table aria-label="Move popularity at your level">
          <tbody>
            {#each popular as p (p.uci)}
              <tr class:mine={p.uci === uci}>
                <td>{p.san}</td>
                <td class="bar"><span style:width={`${p.percent}%`}></span></td>
                <td>{Math.round(p.percent)}%</td>
              </tr>
            {/each}
          </tbody>
        </table>
      </div>
    {/snippet}
    {#snippet goal()}
      <p class="muted track">{TRACK_NAMES[lesson!.track].name} · {LEVEL_NAMES[lesson!.level]}</p>
      <h2>What you will learn</h2>
      <p class="aim">{lesson!.goal}</p>
      <p class="muted scope">
        {#if isOpening}
          You play {SIDE_NAMES[lesson!.side]}. There are {decisionList.length} decisions.
        {:else}
          There are {lesson!.parts.length} {lesson!.parts.length === 1 ? 'position' : 'positions'} and {decisionList.length} decisions.
        {/if}
      </p>
    {/snippet}
    {#snippet begin()}
      {#if resumeStep > 0}
        <button type="button" class="primary" onclick={() => start(resumeStep)}>Resume the Lesson</button>
        <button type="button" class:secondary={narrow.on} onclick={() => start(0)}>Start from the beginning</button>
      {:else}
        <button type="button" class="primary" onclick={() => start(0)}>Start the Lesson</button>
      {/if}
    {/snippet}
    {#snippet reading()}
      {@const firstPart = lesson!.parts[0]}
      <p>{lesson!.intro.text}</p>
      {#if lesson!.intro.credit}
        <p class="credit small">Text adapted from {@render credited(lesson!.intro.credit)}.</p>
      {/if}
      <!-- An opening's first part has no Position card while it is played, so its text shows here. -->
      {#if isOpening && firstPart?.text}
        <p>{firstPart.text}</p>
        {#if firstPart.textCredit}
          <p class="credit small">Text adapted from {@render credited(firstPart.textCredit)}.</p>
        {/if}
      {/if}
      {#if isOpening && firstPart && firstPart.credit.url !== lesson!.intro.credit?.url}
        <p class="credit small">Moves from {@render credited(firstPart.credit)}.</p>
      {/if}
      {#if builtOn.length}
        <div class="built-on">
          <h2 id="built-on-heading">It builds on these Lessons</h2>
          <ul aria-labelledby="built-on-heading">
            {#each builtOn as l (l.id)}
              <li><a href={`#/lesson/${l.id}`}>{l.name}</a> <span class="muted small" class:complete={l.status === 'Complete'}>{l.status}</span></li>
            {/each}
          </ul>
        </div>
      {/if}
      {@render notation()}
    {/snippet}
    {#if overview}
      <header class="title">
        <h1>{lesson.name}</h1>
        <a class="back" href={way.href} aria-label={way.label} onclick={(e) => router.goBack(e, way.steps)}><Icon name="left" size={17} /> {way.text}</a>
      </header>
    {:else if part}
      <Mast title={lesson.name} back={LESSONS} onflip={() => (flipped = !flipped)}>
        {#snippet line()}
          {#if phase !== 'intro'}<p class="head-line" aria-live="polite">{#if phase === 'done'}Lesson complete{:else}Decision {step + 1} of {decisionList.length}{/if}</p>{/if}
        {/snippet}
        {#snippet tools()}
          {#if phase === 'done' && variation.active}<VariationBar place="header" back="Undo" label="Back to the Lesson" onback={backToLesson} />{/if}
        {/snippet}
      </Mast>
    {/if}
    {#if overview}
      <section class="intro" aria-label="About this Lesson">
        <div class="goal">{@render goal()}{@render begin()}</div>
        <div class="reading">{@render reading()}</div>
      </section>
    {:else if phase === 'intro' && first}
      <!-- On a desktop the Lesson opens in its own frame: the position it starts from beside what it is about. -->
      <div class="board-layout">
        <div class="board-col">
          <BoardBar onflip={() => (flipped = !flipped)} />
          <Board fen={first.node.fen} orientation={flipped ? otherSide(first.part.side) : first.part.side} movable="none" refusal="Start the Lesson to play a move." label={`${lesson.name} Lesson board`} />
        </div>
        <section class="side panel about" aria-label="About this Lesson">
          <div class="panel-body">{@render goal()}{@render reading()}</div>
          <div class="action-bar">{@render begin()}</div>
        </section>
      </div>
    {:else if part}
      <div class="board-layout" class:arrows-come={api.coachReady && (phase === 'feedback' || phase === 'shown')}>
        <div class="board-col">
          <BoardBar onflip={() => (flipped = !flipped)} onstep={phase === 'done' && variation.active ? stepVariation : undefined} />
          <div class="board-and-bar">
          <Board
            bind:this={board}
            fen={boardFen}
            orientation={flipped ? otherSide(part.side) : part.side}
            movable={phase === 'done' ? 'both' : phase === 'decide' && !grading && !coach.busy ? (answers ? theirSide : part.side) : 'none'}
            lastMove={shownLast}
            {arrows}
            {highlights}
            gradeMark={variation.active ? variation.mark : phase === 'feedback' && result && !aside ? gradeMark(line.lastMove, result.grade) : undefined}
            onmove={phase === 'done' ? explore : onmove}
            {refusal}
            label={`${lesson.name} Lesson board`}
          />
          </div>
        </div>
        <div class="side panel" class:deciding={phase === 'decide'} class:answered={phase === 'feedback' || phase === 'shown'}>
          {#if phase === 'decide'}<CoachPanel thread={coach} />{/if}
          {#if phase === 'done' && variation.active}<VariationBar place="panel" back="Back to the Lesson" onback={backToLesson} />{/if}
          <div class="panel-body" hidden={narrow.on && asking && !otherMove && phase !== 'decide'} bind:this={panelBody} class:feedback={phase === 'feedback' || phase === 'shown'}>
          {#if (!isOpening || (current?.partIndex ?? 0) > 0) && phase !== 'done'}
            <section class="card" aria-label="Position">
              <h2>{lesson.parts.length > 1 ? `${(current?.partIndex ?? 0) + 1} of ${lesson.parts.length}: ` : ''}{part.title}</h2>
              {#if firstOfPart}
                {#if sideChanged}<p><strong>You play {SIDE_NAMES[part.side]} in this part.</strong></p>{/if}
                {#if part.text}<p>{part.text}</p>{/if}
                <!-- A part whose line starts with the opponent's move: the board already shows it. -->
                {#if lastReply && !answers}
                  <p>{SIDE_NAMES[otherSide(part.side)]} played {lastReply.san}. {#if node && isCheck(node.fen)}Your king is in check.{/if}</p>
                {/if}
              {:else}
                <!-- The part's text describes the position it started from: after its first decision, it is folded away. -->
                {#if lastReply}
                  <p>{SIDE_NAMES[otherSide(part.side)]} replied {lastReply.san}. {#if node && isCheck(node.fen)}Your king is in check.{/if}</p>
                {/if}
                {#if part.text}
                  <details class="began">
                    <summary>How this part began</summary>
                    <p>{part.text}</p>
                  </details>
                {/if}
              {/if}
              <p class="credit small">
                {#if part.textCredit && part.textCredit.url === part.credit.url}
                  Position and text adapted from {@render credited(part.credit)}.
                {:else}
                  Position from {@render credited(part.credit)}.
                  {#if part.textCredit}Text adapted from {@render credited(part.textCredit)}.{/if}
                {/if}
              </p>
            </section>
          {/if}
          {#if phase === 'decide' && api.coachReady && !answers}
            <label class="typed">
              Explain your thinking (optional)
              <textarea bind:value={typed} rows="2" maxlength="300" placeholder={thinkingExample} aria-describedby="typed-note"></textarea>
            </label>
            <p id="typed-note" class="muted small note">The Coach reads it with your move.</p>
          {/if}
          {#if phase === 'feedback' && result && node}
            <section class="card choice" aria-label="Your choice">
              <!-- Why a sound move doesn't go on, in the same paragraph: on a phone it then shows with the buttons. -->
              <p class="lead">
                You played <strong>{result.san}</strong> <GradeBadge grade={result.grade} /> {#if ending}<strong>{ending}</strong>{/if}
              </p>
              {#if answers}
                {#if lessonMove}
                  <p>{result.uci === node.main ? `You found ${them}’s best answer.` : `Your ${result.san} is a good answer too. The best one is ${node.mainSan}.`}</p>
                  {#if !alsoRight}<p>{node.notes?.text}</p>{/if}
                {:else}
                  <p>{them} has a better answer.</p>
                {/if}
              {:else if alsoRight}
                <p>{(result.playedScore.mate ?? 0) > 0 ? 'That forces checkmate too.' : 'That is safe too.'} The Lesson plays <strong>{node.mainSan}</strong>.</p>
              {:else if lessonMove}
                <!-- What the app knows itself comes first and at once: the Coach only adds to it. -->
                {#if result.uci === node.main && node.notes?.text}<p>{node.notes.text}</p>{@render others()}{/if}
              {:else if own === null}<p class="muted">{LOOKING}</p>
              {:else if own}<p>{own}</p>{/if}
              {@render said()}
              {#if lessonMove}
                {#if popular.length}{@render popularity(result.uci)}{/if}
              {:else}
                <!-- Only the Player's own move: the table would show the Lesson's move. -->
                {#if mine}<p class="muted small">{Math.round(mine.percent)}% of players rated {BANDS[profile.level].label} play {result.san} here ({counted}).</p>{/if}
              {/if}
              {#if endsPart && lessonMove && !alsoRight}
                <p class="key-idea"><strong>Key idea:</strong> {part.keyIdea}</p>
              {/if}
            </section>
          {/if}
          {#if phase === 'shown' && node}
            <section class="card choice shown" aria-label="The Lesson’s move">
              <p class="lead">{#if answers}{them}’s best answer is <strong>{node.mainSan}</strong>.{:else}The Lesson continues with <strong>{node.mainSan}</strong>, the move it teaches.{/if} {#if ending}<strong>{ending}</strong>{/if}</p>
              {@render said()}
              {#if node.notes?.text}<p>{node.notes.text}</p>{@render others()}{/if}
              {#if popular.length}{@render popularity(node.main)}{/if}
              {#if lastOfPart}
                <p class="key-idea"><strong>Key idea:</strong> {part.keyIdea}</p>
              {/if}
            </section>
          {/if}
          {#if phase === 'done'}
            <section class="card done" aria-label="Lesson complete" tabindex="-1" bind:this={doneCard}>
              <p class="lead">Lesson complete</p>
              {#if tally}<p class="muted">{tallyLead}: {tally}.</p>{/if}
              {#if keptPlan.justDone}
                <!-- A next Lesson that isn't the plan's next step left them to wonder which to follow. -->
                <PlanStepDone />
              {:else if nextLesson}
                <p>Next: <strong>{nextLesson.name}</strong>{#if nextYours}. {nextYours}{/if}</p>
              {:else}
                <p>You have done every Lesson. Go over any of them again, or practise with <a href="#/puzzles">Puzzles</a>.</p>
              {/if}
              {#if lesson.playOut || lesson.kind === 'opening' || lesson.puzzleThemes.length || forSafeMoves || elsewhere}
                <ul class="more">
                  {#if lesson.playOut}
                    <li><a href={`#/play-out/${lesson.id}`}>Play it out against the Engine: {lesson.playOut.title} <Icon name="right" size={18} /></a></li>
                  {/if}
                  {#if lesson.kind === 'opening' || lesson.puzzleThemes.length}
                    <li><a href={`#/puzzles/${lesson.id}`}>Practise with {lesson.name} Puzzles <Icon name="right" size={18} /></a></li>
                  {/if}
                  {#if forSafeMoves}
                    <li><a href={`#/puzzles/${SAFE_MOVES.id}`}>Practise {SAFE_MOVES.name} <Icon name="right" size={18} /></a></li>
                  {/if}
                  {#if elsewhere}
                    <li><a href={`#/lesson/${elsewhere.id}`}>Next in {TRACK_NAMES[lesson.track].name}: {elsewhere.name} <Icon name="right" size={18} /></a></li>
                  {/if}
                </ul>
              {/if}
            </section>
            {#if !narrow.on}<div class="talk"><CoachPanel thread={coach} standalone /></div>{/if}
          {/if}
          {@render notation()}
          {#if node?.notes?.credit || (lesson.statsSource && popular.length)}
            <p class="credit small">
              {#if node?.notes?.credit}Lesson notes adapted from {@render credited(node.notes.credit)}.{/if}
              {#if lesson.statsSource && popular.length}Popularity: {lesson.statsSource}.{/if}
            </p>
          {/if}
          </div>
          <!-- Docked at the panel's foot. While the Player chooses, the thinking box is the one place
               to type; Why Questions follow the Move Grade, once the answer is no longer kept back. -->
          {#if phase === 'decide'}
            <div class="action-bar">
              <button type="button" class="hint" onclick={hint} disabled={coach.busy || grading}><span class="soon" aria-hidden={grading}><Icon name="bulb" /> {hintLevel === 0 ? LESSON_BUTTONS.hint : LESSON_BUTTONS.show}</span>{#if grading}<span class="late">Checking your move…</span>{/if}</button>
            </div>
          {:else if otherMove}
            <div class="action-bar">
              <button type="button" onclick={showLessonMove} aria-label={answers ? 'Show the best answer' : 'Continue with the Lesson’s move'}>{answers ? 'Best answer' : LESSON_BUTTONS.lessonMove}</button>
              <button type="button" class="primary" onclick={retry}><Icon name="retry" /> Try another move</button>
            </div>
          {:else if phase !== 'done'}
            <AskDock bind:this={dock} thread={coach} onwhy={why} {whyAbout} about={askedMove ? moveLabel(askedMove.fenBefore, askedMove.san) : 'this position'} placeholder={askPlaceholder}
              next={{ text: LESSON_BUTTONS.next, go: () => void (alsoRight ? showLessonMove() : next()), disabled: advancing }} bind:asking />
          {:else}
            <AskDock thread={coach} onwhy={why} {whyAbout} about={askedMove ? moveLabel(askedMove.fenBefore, askedMove.san) : 'this position'} placeholder={askPlaceholder}
              onstep={variation.active ? stepVariation : undefined}
              next={keptPlan.justDone ? { text: 'Main menu', href: '#/' } : nextLesson ? { text: `Your next Lesson: ${nextLesson.name}`, short: 'Next Lesson', href: `#/lesson/${nextLesson.id}` } : { text: 'All Lessons', href: '#/lessons' }} bind:asking />
          {/if}
        </div>
      </div>
    {/if}
  {/if}
</section>

<style>
  .popular h2 span { white-space: nowrap; }
  .back { margin-left: auto; font-size: var(--type-14); white-space: nowrap; display: inline-flex; align-items: center; gap: 4px; min-height: var(--tap); color: var(--text); font-weight: var(--weight-medium); text-decoration: none; }
  .back:hover { text-decoration: underline; }
  .action-bar { border-top: 1px solid var(--line); }
  .just-shown :global(.dock button) { pointer-events: none; }
  /* Under the board: the legend line. On a phone the panel keeps room for the part's title and the
     decision's prompt. */
  .board-screen { --panel-room: 14.3rem; }
  /* Until a move has been made there's no Ask box. Lead with the Coach's prompt, then the
     position and optional explanation. Answers after a move stay docked beside the Ask box. */
  .board-screen .side.deciding > :global(.coach) {
    margin-inline: var(--panel-pad); border: 0; border-bottom: 1px solid var(--line);
    padding: 1.1rem 0; font-size: var(--type-20); font-weight: var(--weight-bold); letter-spacing: var(--space-tighter);
  }
  .deciding :global(.coach .entry) { line-height: 1.34; }
  .deciding :global(.coach .earlier) { font-weight: var(--weight-text); }
  .deciding :global(.coach .read-all span) { background: var(--bg); }
  /* Leave room for the key idea, the Lesson's own move or the next Lesson on short phones. */
  .board-screen:has(.choice.shown, .key-idea) { --panel-room: 15.25rem; }
  .title { display: flex; flex-wrap: wrap; align-items: center; gap: 0 0.8rem; margin-bottom: 22px; }
  .intro { display: grid; grid-template-columns: 2fr 3fr; align-items: start; gap: 22px clamp(40px, 5vw, 72px); }
  .intro .goal, .intro .reading { display: grid; gap: 13px; min-width: 0; }
  .intro p { margin: 0; }
  .track { font: 500 var(--type-13)/1.35 var(--mono); text-transform: uppercase; letter-spacing: var(--space-wide); }
  .scope { font-size: var(--type-14); }
  .intro button { min-height: 48px; }
  .intro .notation { border-top: 1px solid var(--line); }
  .intro summary { line-height: var(--tap); }
  .about .panel-body { gap: 0.8rem; line-height: 1.45; }
  .about :global(p) { margin: 0; }
  .about h2 { margin: 0; font-size: var(--type-lead); font-weight: var(--weight-heavy); letter-spacing: var(--space-tightest); line-height: 1.12; }
  .about .aim { font-size: var(--type-18); line-height: 1.36; }
  .about .scope { padding-bottom: 0.9rem; border-bottom: 1px solid var(--line); }
  .about .built-on h2 { font-size: var(--type-15); font-weight: var(--weight-bold); letter-spacing: var(--space-tight); }
  .about .built-on li { border-bottom: 1px solid var(--line); }
  .built-on { padding-top: 6px; }
  .built-on ul { margin: 4px 0 0; padding: 0; list-style: none; }
  .built-on li { display: flex; align-items: baseline; flex-wrap: wrap; justify-content: space-between; gap: 0 8px; }
  .built-on a { display: inline-flex; align-items: center; min-height: var(--tap); font-weight: var(--weight-strong); text-decoration: none; }
  .built-on a:hover { text-decoration: underline; }
  .built-on .complete { color: var(--accent); font-weight: var(--weight-strong); }
  .key-idea { margin: 0.6rem 0 0; }
  .others { display: grid; }
  .others p { margin: 0 0 0.5rem; }
  .others button.secondary { justify-self: start; margin-bottom: 0.5rem; }
  .lead { font-size: var(--type-lead); line-height: 1.2; letter-spacing: var(--space-tightest); font-weight: var(--weight-heavy); }
  /* The Coach on the move just played: its words alone, as part of the page. */
  .asked { margin: 0 0 0.25rem; font-weight: var(--weight-bold); }
  .said > :global(.coach) { padding: 0; border: 0; background: none; }
  .said > :global(.coach .log) { max-height: none; }
  .said > :global(.coach .log > .from-player) { display: none; }
  .said > :global(.coach .log > .earlier) { order: 1; }
  /* Focused when the Lesson ends, so the keyboard carries on from it: no ring after a click. */
  .done { scroll-margin-top: 0.5rem; margin-top: 0.4rem; }
  .done:focus:not(:focus-visible) { outline: none; }
  /* The list of signs: one quiet line until opened. */
  .notation { font-size: var(--type-14); max-width: 42rem; }
  .notation summary, .began summary { color: var(--muted); }
  .notation summary:hover, .began summary:hover { color: var(--text); }
  .began { margin: 0.5rem 0; font-size: var(--type-14); }
  .began p { margin: 0.4rem 0 0; }
  .more { list-style: none; padding: 0; margin: 0.8rem 0 0; border-top: 1px solid var(--text); }
  .more li { border-bottom: 1px solid var(--line); }
  .more a { display: flex; align-items: center; justify-content: space-between; gap: 0.75rem; min-height: var(--tap); padding-block: 0.4rem; color: var(--text); font-weight: var(--weight-strong); text-decoration: none; }
  .more a:hover { color: var(--accent); }
  .credit { color: var(--muted); }
  .small { font-size: var(--type-13); }
  .typed { display: flex; flex-direction: column; gap: 0.25rem; font-size: var(--type-14); font-weight: var(--weight-medium); }
  /* Two lines that wrap, so the example and the Player's own words show whole on any phone's font. */
  .typed textarea { width: 100%; box-sizing: border-box; resize: vertical; font-size: var(--type-16); font-weight: var(--weight-text); }
  .note { margin: -0.5rem 0 0; }
  h2 { font-size: var(--type-15); margin: 0.6rem 0 0.3rem; }
  section[aria-label='Position'] h2 { margin-top: 0; }
  table { width: 100%; border-collapse: collapse; font-size: var(--type-14); }
  td { padding: 0.15rem 0.3rem; }
  .bar { width: 60%; }
  .bar span { display: block; height: 0.7rem; background: var(--text); border-radius: var(--round-chip); min-width: 2px; }
  tr.mine td { font-weight: var(--weight-bold); }
  /* On a phone the panel scrolls under the board: put the Player's choice and Continue first, before
     the position's text, so no decision needs scrolling. The Coach's reply is docked at the foot. */
  @media (max-width: 820px) {
    .overview { max-width: 42rem; }
    .title { gap: 0 10px; margin-bottom: 16px; }
    .title h1 { flex: 1 1 min-content; }
    .intro { grid-template-columns: 1fr; }
    .intro .reading { padding-top: 16px; border-top: 1px solid var(--line); }
    .board-screen .side.deciding > :global(.coach) { font-size: var(--type-15); padding-block: .45rem .7rem; }
    .board-screen .deciding :global(.coach:not(.reading) .log) { max-height: 4.1em; }
    :global(html.typing) .board-screen {
      /* When the keyboard pans the page, use the intersection of
         the visible rectangle and the cutout-free part of the screen. */
      --top: max(var(--visible-top, 0px), var(--safe-top));
      --bottom: min(100dvh - var(--safe-bottom), var(--visible-top, 0px) + var(--visible-height, 100dvh));
      --viewport: calc(var(--bottom) - var(--top));
      position: fixed; inset: var(--top) var(--safe-right) auto var(--safe-left); z-index: 6;
      height: var(--viewport); background: var(--bg);
    }
    :global(html.typing) .board-screen .board-layout .board-col {
      --board-max: clamp(84px, calc(var(--viewport) - 230px), 40vw); padding-block: 0 4px;
    }
    :global(html.typing) .board-screen .panel > :global(.coach) { min-height: 0; max-height: 72%; }
    :global(html.typing) .board-screen .side.deciding > :global(.coach) { padding-block: 0 .35rem; }
    :global(html.typing) .board-screen .deciding :global(.log) { max-height: 4.1em; }
    :global(html.typing) .board-screen .typed, :global(html.typing) .board-screen .note { order: -1; }
    :global(html.typing) .board-screen .typed textarea { scroll-margin-bottom: 7px; }
    .panel-body.feedback > .choice { order: -2; }
    .choice { display: flex; flex-direction: column; gap: 0.5rem; }
    .choice > :global(*) { margin: 0; }
    .side.answered > .action-bar { margin-top: auto; }
    /* What was said before is under Ask why once a move is made: here it would only show cut in half. */
    .deciding :global(.coach:not(.reading) .log > .earlier) { display: none; }
    .said > :global(.coach .log > .earlier) { display: none; }
    .popular h2 { margin-top: 0; }
  }
</style>
