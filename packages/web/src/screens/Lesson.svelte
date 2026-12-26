<script lang="ts">
  // A Lesson: an opening, or worked examples of a Theme, an endgame or a way of thinking, in one or
  // more parts. The intro says what the Player will learn and which Lessons it builds on.
  // At each of the Player's decisions the Coach asks "what are your options here?", the Engine grades
  // the chosen move, the app shows how often players at the Player's level choose each move (openings
  // only), and the Coach explains. One Coach call per decision. Every Coach call carries the Lesson's
  // learning goal and the part's key idea; the Player sees a key idea only once its part is played.
  // A move that isn't the Lesson's keeps the answer back: the Player may try another move, or
  // continue with the Lesson's move, which then shows with its note before the Lesson moves on. A
  // move that gives checkmate counts as the Lesson's move, and ends its part. Once the Lesson's move is
  // out, "Why not …?" asks what the Player's own move missed: only then can the Coach compare the two
  // without giving the answer away. The Coach's arrows show
  // no move for the Player but the one on the board: another may be the next decision's answer.
  // Where a part has a tempting move, the board shows it played and the Player first plays the
  // opponent's best answer to it, as in a second chance. That needs no Coach: the answer's
  // note says what it does. Where the Lesson takes any sound move, one that isn't its own is right too.
  // "How moves are written" explains the move notation the Lesson's texts use, for a beginner.
  // Once the Lesson is complete its final board is free: a move on it starts a variation, which Back
  // to the Lesson drops. Not before: the next decision's answer stays kept back.
  import { tick } from 'svelte';
  import type { GradedMove } from '@chess-coach/shared/analysis';
  import { isCheck, moveLabel, otherSide, outcomeOf, playUci, SIDE_NAMES } from '@chess-coach/shared/chess';
  import type { CoachRequest } from '@chess-coach/shared/coach/types';
  import { canSkip, decisionsMade, LEVEL_NAMES, suggestNext, TRACK_NAMES } from '@chess-coach/shared/content/course';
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
  import { GRADE_WORDS, isSoundGrade, MOVE_GRADES, type MoveGrade } from '@chess-coach/shared/grader';
  import AskDock from '../components/AskDock.svelte';
  import Board from '../components/Board.svelte';
  import Icon from '../score/Icon.svelte';
  import Mast from '../components/Mast.svelte';
  import CoachPanel from '../components/CoachPanel.svelte';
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
  import { lessonClue, MATE_MISSED, missedWords, namesLessonMove, saysIt } from '../lib/lesson-clue.ts';
  import { hintFor } from '../lib/hint.ts';
  import { askInPlay, LOOKING } from '../lib/in-play.ts';
  import { firstWords, sayOfOtherMove } from '../lib/other-move.ts';
  import { lessonProgress, lessonStatus, saveLessonProgress } from '../lib/lesson-progress.svelte.ts';
  import { profile } from '../lib/profile.svelte.ts';
  import { router } from '../lib/router.svelte.ts';
  import { store } from '../lib/storage.ts';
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
  /** The Player's last move at this decision that wasn't the Lesson's, to ask about once the Lesson's is out. */
  let tried = $state<GradedMove | null>(null);
  /** The Coach has said what `tried` missed: it is asked once per decision. */
  let triedExplained = $state(false);
  /** What is said about the Player's move when it isn't the Lesson's: the Coach's sentence, or the app's own words. Null while the Coach is asked. */
  let own = $state<string | null>('');
  /** What is said beside the wait, while `own` is null. */
  let first = $state('');
  /** Counts the moves tried and taken back, so words still being worked out for one never show with another. */
  let tries = 0;
  /** The last of the Coach's words before the Lesson's move was shown or an answer for the opponent played: on a phone they leave with what they were about. */
  let heard = $state(-1);
  let hintLevel = $state(0);
  let hintArrow = $state<{ from: string; to: string; brush: 'green' } | null>(null);
  let grading = $state(false);
  let advancing = $state(false);
  let board = $state<ReturnType<typeof Board>>();
  let dock = $state<ReturnType<typeof AskDock>>();
  /** On a phone, the question has the panel. */
  let asking = $state(false);
  let doneCard = $state<HTMLElement>();
  let panelBody = $state<HTMLElement>();
  // On iOS the keyboard pans and shortens only the visual viewport. Keep both the position and
  // the focused field in that rectangle, leaving pinch zoom and normal page scrolling alone.
  let keyboard = $state<{ height: number; top: number }>();
  $effect(() => {
    const v = window.visualViewport;
    if (!v || !narrow.on || phase === 'intro') return;
    const fit = () => {
      const open = v.scale === 1 && v.height < window.innerHeight - 100;
      keyboard = open ? { height: v.height, top: v.offsetTop } : undefined;
      const field = document.activeElement;
      if (open && field instanceof HTMLTextAreaElement) {
        void tick().then(() => field.scrollIntoView({ block: 'nearest' }));
      }
    };
    fit();
    v.addEventListener('resize', fit);
    v.addEventListener('scroll', fit);
    return () => {
      v.removeEventListener('resize', fit);
      v.removeEventListener('scroll', fit);
      keyboard = undefined;
    };
  });
  // Each decision, its feedback and the end open the panel at its top, where the choice to make is.
  $effect(() => {
    void step;
    // The end scrolls to its own card.
    if (phase !== 'done') panelBody?.scrollTo({ top: 0 });
  });
  /** The Lesson's move once shown, so Show the move says it once per decision. */
  let shownMove: { fen: string; arrow: { from: string; to: string; brush: 'green' } } | null = null;
  /** A Hint in flight: a second click while it is answered does nothing. */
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
  const node = $derived<LessonNode | undefined>(current?.node);
  const part = $derived(current?.part ?? lesson?.parts[0]);
  /** The tempting move on the board, while the Player looks for the opponent's best answer to it. */
  const answers = $derived(current?.answers);
  const isOpening = $derived(lesson?.kind === 'opening');
  /** Popularity at the Player's level, when the games database has enough games for this position. */
  const popular = $derived(node ? node.popular[profile.level] : []);
  /** Whether the Player's move gives checkmate: like the Lesson's move, it is correct, and it ends its part. */
  const mates = $derived(result !== null && !answers && givesMate(result));
  /** Whether the Player's move is right here: see `accepts`. */
  const lessonMove = $derived(result !== null && accepts(result));
  /** A move that isn't the Lesson's: the answer stays hidden while the Player may try again. */
  const otherMove = $derived(phase === 'feedback' && result !== null && !lessonMove);
  /** Whether to offer "Why not …?": the Lesson's move is out, and the Player had played another first. */
  const offersWhyNot = $derived(!answers && tried !== null && !triedExplained && api.coachReady && (phase === 'shown' || (phase === 'feedback' && lessonMove)));
  /** What the Player asked about this decision's move, over the Coach's answer to it. */
  const question = $derived.by(() => {
    const said = coach.entries.filter((e) => e.from === 'player' && (!answers || e.id > heard)).at(-1)?.text;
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
  /** Whether it is the first of its part: the part's text describes the position it starts from. */
  const firstOfPart = $derived(current !== undefined && decisionList[step - 1]?.partIndex !== current.partIndex);
  /** The opponent's move that led to this decision. */
  const lastReply = $derived(node && node.ply > 0 ? line.moves[node.ply - 1] : undefined);
  /** A part where the Player changes sides from the part before it, so the board has turned round. */
  const sideChanged = $derived(current !== undefined && current.partIndex > 0 && lesson?.parts[current.partIndex - 1]?.side !== current.part.side);
  /** The key ideas of every part, for the summary at the end. */
  const keyIdeas = $derived((lesson?.parts ?? []).map((p) => p.keyIdea));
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
  const nextLesson = $derived(lesson ? suggestNext(lessonCatalogue, progressAfter, profile.level)?.lesson : undefined);
  /** The next unfinished Lesson in this one's track, in the course order, whatever its level. */
  const nextInTrack = $derived.by(() => {
    if (!lesson) return undefined;
    const { id, track } = lesson;
    const finished = new Set(progressAfter.filter((p) => p.completed).map((p) => p.lessonId));
    const at = lessonCatalogue.findIndex((l) => l.id === id);
    return lessonCatalogue.slice(at + 1).find((l) => l.track === track && !finished.has(l.id));
  });

  /** The Lesson's learning goal and the part's key idea, sent with every Coach call during the Lesson. */
  function lessonFocus(p: LessonPart | undefined = part): Pick<CoachRequest, 'lessonFocus'> {
    if (!lesson || !p) return {};
    // The desktop ends the Engine's lines before the next decision's answer.
    const next = phase !== 'done' ? decisionList[step + 1] : undefined;
    return { lessonFocus: { lesson: lesson.name, learningGoal: lesson.goal, keyIdea: p.keyIdea, ...(next?.part === p ? { next: next.node.mainSan } : {}) } };
  }

  /**
   * Whether a move is right at this decision: the one the Lesson teaches, a checkmate, which is as good,
   * or any sound move where the Lesson takes them all. An answer for the opponent that is about as good
   * as the best one is always right.
   */
  function accepts(move: GradedMove): boolean {
    return move.uci === node?.main || (!answers && givesMate(move)) || ((!!answers || !!lesson?.anySound) && isSoundGrade(move.grade));
  }

  function givesMate(move: Pick<GradedMove, 'fenAfter'>): boolean {
    return outcomeOf(move.fenAfter)?.reason === 'checkmate';
  }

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
    own = '';
    tried = null;
    triedExplained = false;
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
    else if (lesson.kind === 'opening') coach.say(`Move ${Math.floor(n.ply / 2) + 1}, ${SIDE_NAMES[d.part.side]} to play. What are your options here? Play the move you would choose.`);
    else coach.say(`${SIDE_NAMES[d.part.side]} to move. What are your options here? Play the move you would choose.`);
  }

  /** Keeps the step to resume from on this device, and saves the progress on the desktop or, while it can't be reached, until it is back. */
  async function saveProgress(s: number, completed: boolean): Promise<void> {
    await store.set(`lesson:${lessonId}`, completed ? 0 : s);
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
    if (!(step in firstGrades)) firstGrades[step] = g.grade;
    phase = 'feedback';
    // Any checkmate is as good as the Lesson's move. The notes explain the Lesson's own move only.
    const isLessonMove = accepts(g);
    if (!isLessonMove) tried = g;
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
    // With nothing typed, the Coach says in one sentence why a move that fails does, in place of the app.
    const found = isLessonMove ? undefined : namesLessonMove(node.fen, typed, g.uci, node.main);
    // The decision's prompt, which the move has answered.
    coach.fold();
    heard = coach.entries.at(-1)?.id ?? -1;
    if (!isLessonMove) {
      own = null;
      const at = ++tries;
      const missed = missedWords(g);
      const asks = api.coachReady && !found && missed !== MATE_MISSED && !typed.trim() && !isSoundGrade(g.grade) && !outcomeOf(g.fenAfter);
      first = '';
      if (asks) void firstWords(g).then((words) => at === tries && (first = words));
      const [apps, coachs] = await Promise.all([
        sayOfOtherMove(g, lastReply).catch(() => lessonClue(g, lastReply)),
        asks ? askInPlay({ job: 'try', fen: node.fen, recentMoves: [], playerSide: side, moveUci: g.uci, lesson: { opening: lesson.name, notes: '', answer: node.main } }).inTime() : undefined,
      ]);
      // The Player has gone on meanwhile.
      if (at !== tries) return;
      const words = !coachs ? apps : missed && !saysIt(coachs, missed) ? `${missed} ${coachs}` : coachs;
      own = found ? `${found} ${words}` : words;
    }
    // With nothing typed, the Coach has something to add only after the Lesson's own move: not to its sentence about
    // another, nor after a checkmate, and a quiet one leaves it at the note.
    if (!api.coachReady || found || (!typed.trim() && (!isLessonMove || givesMate(g) || (notes && api.coach.quiet)))) return;
    // The Coach adds to those words, and nobody has to wait for it: going on drops the call.
    await coach.ask(
      {
        job: 'lesson-turn',
        fen: node.fen,
        recentMoves: line.moves.slice(0, node.ply).map((m) => m.san),
        playerSide: side,
        moveUci: g.uci,
        ...(typed.trim() ? { question: typed.trim() } : {}),
        // When the move isn't the Lesson's, the desktop's brief keeps the answer back (the notes too).
        lesson: {
          opening: lesson.name,
          notes,
          isLessonMove,
          ...(isLessonMove ? {} : { answer: node.main }),
          ...(own ? { shown: own } : {}),
        },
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

  /** Continue with the Lesson's move: the board shows it, with its note, before the Lesson moves on. */
  async function showLessonMove(): Promise<void> {
    if (!node || phase !== 'feedback' || lessonMove) return;
    coach.drop();
    tries++;
    line.takeBack();
    line.play(node.main);
    coach.clearAnnotations();
    heard = coach.entries.at(-1)?.id ?? -1;
    phase = 'shown';
    await tick();
    dock?.focusNext();
  }

  async function next(): Promise<void> {
    // One Continue per decision: a second click while the first is saving would otherwise read the
    // step the first one has just advanced, and skip a decision.
    if (!node || !lesson || advancing || !(phase === 'shown' || (phase === 'feedback' && lessonMove))) return;
    advancing = true;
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
  function whyContext(): Pick<CoachRequest, 'playerSide' | 'hideWinningChances' | 'lessonFocus'> {
    return {
      ...(part ? { playerSide: part.side } : {}),
      hideWinningChances: true,
      ...lessonFocus(),
    };
  }

  /**
   * What the Player's own move missed, once the Lesson's move is out. The question names both moves, so
   * the desktop's Engine gives the Coach the facts on each; "playing" makes e4 a move, not a square.
   */
  async function whyNot(): Promise<void> {
    if (!node || !tried || !offersWhyNot || coach.busy) return;
    const { uci, san } = tried;
    const at = step;
    const reply = await coach.ask(
      {
        job: 'why',
        fen: node.fen,
        recentMoves: line.moves.slice(0, node.ply).map((m) => m.san),
        ...whyContext(),
        moveUci: uci,
        question: `Why not ${san}? What did it miss that playing ${node.mainSan} gets?`,
      },
      `Why not ${san}?`,
    );
    if (at !== step) return;
    // The board shows the Lesson's move: arrows about the other one would point at moves that aren't there.
    coach.clearAnnotations();
    triedExplained = reply !== undefined;
    await tick();
    // The button was disabled, then went, which drops the focus: Continue is next.
    if (document.activeElement === document.body) dock?.focusNext();
  }

  /** A move on the finished Lesson's board: it starts a variation from the final position, or carries on the one shown. */
  function explore(uci: string): void {
    if (phase !== 'done') return;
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

  /** Why a board that takes no move refuses one, in one line beside it. */
  const refusal = $derived.by(() => {
    if (phase === 'decide') return grading ? 'The Engine is grading your move.' : coach.busy ? 'One moment: the Coach is answering.' : '';
    if (phase === 'feedback' && otherMove) return answers ? 'Try another move, or show the best answer.' : 'Try another move, or continue with the Lesson’s move.';
    if (answers && (phase === 'feedback' || phase === 'shown')) return 'Press Continue to choose your own move.';
    if (phase === 'feedback' || phase === 'shown') return 'Press Continue for the Lesson’s next move.';
    return '';
  });

  /** The Player's own variation on the finished Lesson, the move on the board (the Player's, or the Lesson's once shown), or the position. */
  function whyAbout(): WhyAsk {
    if (phase === 'done' && variation.active) return { ...variation.question(line.moves), ...whyContext() };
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
  const askedMove = $derived(phase === 'done' ? (variation.active ? variation.line.lastMove : undefined) : phase === 'feedback' || phase === 'shown' ? line.lastMove : undefined);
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
  const boardFen = $derived(variation.active ? variation.fen : line.fen);
  const shownLast = $derived(variation.active ? variation.line.lastMove : line.lastMove);
  /** The Coach's arrows, less any other move for the Player (`lessonArrows`), then Show the move's. */
  // Once the Lesson is complete there is no next decision to keep back: the Coach's arrows show as they are.
  const arrows = $derived.by(() => {
    if (phase === 'done') return coach.arrows;
    const shown = lessonArrows(coach.arrows, boardFen, shownLast?.uci, playerSide);
    return hintArrow ? [...shown, hintArrow] : shown;
  });
  /** The Coach's highlights, less any square a move of the Player's could go to (`lessonHighlights`). */
  const highlights = $derived(
    phase === 'done' ? coach.highlights : lessonHighlights(coach.highlights, boardFen, shownLast?.uci, playerSide, otherMove ? node?.fen : undefined),
  );
</script>

<section class="screen" class:overview={phase === 'intro'} class:board-screen={lesson && phase !== 'intro' && part}
  class:composing={!!keyboard}
  style:--visual-height={keyboard ? keyboard.height + 'px' : undefined} style:--offset={keyboard ? keyboard.top + 'px' : undefined}>
  {#if loading.failed}
    <p role="alert">This Lesson couldn’t load. We’ll try again when your desktop reconnects.</p>
    <button type="button" onclick={loading.retry}>Retry</button>
  {:else if missing}
    <h1>Lesson not found</h1>
    <p><a href="#/lessons">Back to the Lessons</a></p>
  {:else if !lesson}
    <p class="muted">Loading the Lesson…</p>
  {:else}
    {#snippet credited(c: Credit)}<a href={c.url} target="_blank" rel="noreferrer">{c.source}</a>, {c.authors},
      <a href={c.licenceUrl} target="_blank" rel="noreferrer">{c.licence}</a>{/snippet}
    <!-- The notation every Lesson's text uses, in plain words; closed until the Player opens it. -->
    {#snippet notation()}
      <details class="notation">
        <summary>How moves are written</summary>
        <p>
          A square is named by a letter and a number, such as e4. The letters a to h are the files: the columns, from White’s left. The
          numbers 1 to 8 are the ranks: the rows, counted from White’s side.
        </p>
        <dl>
          <dt>K Q R B N</dt>
          <dd>king, queen, rook, bishop, knight. A pawn has no letter: e4 is a pawn moving to e4.</dd>
          <dt>x</dt>
          <dd>takes: Nxe5 is a knight taking on e5</dd>
          <dt>Rdd1</dt>
          <dd>when two pieces of the same kind could go there, a letter or number says which: the rook on the d-file goes to d1</dd>
          <dt>+</dt>
          <dd>check</dd>
          <dt>#</dt>
          <dd>checkmate</dd>
          <dt>O-O</dt>
          <dd>castles kingside, on the king’s side of the board</dd>
          <dt>O-O-O</dt>
          <dd>castles queenside, on the queen’s side of the board</dd>
          <dt>=Q</dt>
          <dd>a pawn reaches the last rank and becomes a queen</dd>
          <dt>12.</dt>
          <dd>White’s 12th move</dd>
          <dt>12...</dt>
          <dd>Black’s 12th move</dd>
        </dl>
      </details>
    {/snippet}
    <!-- On a phone the Coach's words on the move are part of the page, whole, and the foot keeps the way on. -->
    {#snippet said()}
      {#if narrow.on ? !asking && (coach.busy || (coach.entries.at(-1)?.id ?? -1) > heard) : coach.entries.length || api.coach.provider !== 'off'}<div class="said">{#if question}<p class="asked">{question}</p>{/if}<CoachPanel thread={coach} standalone /></div>{/if}
    {/snippet}
    <!-- What the Player's own move missed, now that the Lesson's move is out. On a phone it takes Ask why's place in the bar. -->
    {#snippet whyNotButton()}
      {#if offersWhyNot && tried && !narrow.on}
        <button type="button" class="secondary" onclick={whyNot} disabled={coach.busy}>Why not {tried.san}?</button>
      {/if}
    {/snippet}
    <!-- How often players at the Player's level choose each move here, the Player's (or the Lesson's) move in bold. -->
    {#snippet popularity(uci: string)}
      <div class="popular">
        <h2>What players rated {BANDS[profile.level].label} play here</h2>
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
    {#if phase === 'intro' || !part}
      <header class="frame-head title">
        <h1>{lesson.name}</h1>
        <a class="back" href="#/lessons" aria-label="Back to the Lessons"><span aria-hidden="true">←</span> <span class="long">Back to the</span> Lessons</a>
      </header>
    {:else}
      <Mast title={lesson.name} back={{ href: '#/lessons', text: 'Lessons', label: 'Back to the Lessons' }}>
        {#snippet line()}
          <p class="head-line" aria-live="polite">{#if phase === 'done'}Lesson complete{:else}Decision {step + 1} of {decisionList.length}{/if}</p>
        {/snippet}
        {#snippet tools()}
          {#if phase === 'done' && variation.active}<VariationBar place="header" back="Undo" label="Back to the Lesson" onback={backToLesson} />{/if}
        {/snippet}
      </Mast>
    {/if}
    {#if phase === 'intro'}
      {@const firstPart = lesson.parts[0]}
      <section class="intro" aria-label="About this Lesson">
        <div class="goal">
          <p class="muted track">{TRACK_NAMES[lesson.track].name} · {LEVEL_NAMES[lesson.level]}</p>
          <h2>What you will learn</h2>
          <p>{lesson.goal}</p>
          <p class="muted scope">
            {#if isOpening}
              You play {SIDE_NAMES[lesson.side]}. There are {decisionList.length} decisions.
            {:else}
              There are {lesson.parts.length} {lesson.parts.length === 1 ? 'position' : 'positions'} and {decisionList.length} decisions.
            {/if}
          </p>
          {#if resumeStep > 0}
            <button type="button" onclick={() => start(resumeStep)}>Resume the Lesson</button>
            <button type="button" class="secondary" onclick={() => start(0)}>Start from the beginning</button>
          {:else}
            <button type="button" onclick={() => start(0)}>Start the Lesson</button>
          {/if}
        </div>
        <div class="reading">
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
          <p>{lesson.intro.text}</p>
          {#if lesson.intro.credit}
            <p class="credit small">Text adapted from {@render credited(lesson.intro.credit)}.</p>
          {/if}
          <!-- An opening has no Position card while it is played, so its one part's text shows here. -->
          {#if isOpening && firstPart?.text}
            <p>{firstPart.text}</p>
            {#if firstPart.textCredit}
              <p class="credit small">Text adapted from {@render credited(firstPart.textCredit)}.</p>
            {/if}
          {/if}
          {#if isOpening && firstPart && firstPart.credit.url !== lesson.intro.credit?.url}
            <p class="credit small">Moves from {@render credited(firstPart.credit)}.</p>
          {/if}
          {@render notation()}
        </div>
      </section>
    {:else if part}
      <div class="board-layout">
        <div class="board-col">
          <div class="board-and-bar">
          <Board
            bind:this={board}
            fen={boardFen}
            orientation={part.side}
            movable={phase === 'done' ? 'both' : phase === 'decide' && !grading && !coach.busy ? (answers ? theirSide : part.side) : 'none'}
            lastMove={shownLast ? { from: shownLast.uci.slice(0, 2), to: shownLast.uci.slice(2, 4) } : undefined}
            {arrows}
            {highlights}
            gradeMark={variation.active ? variation.mark : phase === 'feedback' && result ? gradeMark(line.lastMove, result.grade) : undefined}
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
          {#if !isOpening && phase !== 'done'}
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
                  <p>{node.notes?.text}</p>
                {:else}
                  <p>{them} has a better answer.</p>
                {/if}
              {:else if lessonMove && !mates && result.uci !== node.main}
                <p>That is safe too. The Lesson plays <strong>{node.mainSan}</strong>. {node.notes?.text}</p>
              {:else if lessonMove}
                <!-- What the app knows itself comes first and at once: the Coach only adds to it. -->
                {#if result.uci === node.main && node.notes?.text}<p>{node.notes.text}</p>{/if}
              {:else if own === null}<p>{first} <span class="muted">{LOOKING}</span></p>
              {:else if own}<p>{own}</p>{/if}
              {@render said()}
              {#if lessonMove}{@render whyNotButton()}{/if}
              {#if lessonMove}
                {#if popular.length}{@render popularity(result.uci)}{/if}
              {:else}
                <!-- Only the Player's own move: the table would show the Lesson's move. -->
                {#if mine}<p class="muted small">{Math.round(mine.percent)}% of players rated {BANDS[profile.level].label} play {result.san} here.</p>{/if}
              {/if}
              {#if endsPart && lessonMove}
                <p class="key-idea"><strong>Key idea:</strong> {part.keyIdea}</p>
              {/if}
            </section>
          {/if}
          {#if phase === 'shown' && node}
            <section class="card choice shown" aria-label="The Lesson’s move">
              <p class="lead">{#if answers}{them}’s best answer is <strong>{node.mainSan}</strong>.{:else}The Lesson continues with <strong>{node.mainSan}</strong>, the move it teaches.{/if} {#if ending}<strong>{ending}</strong>{/if}</p>
              {@render said()}
              {#if node.notes?.text}<p>{node.notes.text}</p>{/if}
              {@render whyNotButton()}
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
              {#if nextLesson}
                <p>Next: <strong>{nextLesson.name}</strong></p>
              {:else}
                <p>You have done every Lesson. Go over any of them again, or practise with <a href="#/puzzles">Puzzles</a>.</p>
              {/if}
              {#if keyIdeas.length}
                <h2 id="learned-heading">What you learned</h2>
                <ul class="learned" aria-labelledby="learned-heading">
                  {#each keyIdeas as idea, i (i)}<li>{idea}</li>{/each}
                </ul>
              {/if}
              {#if lesson.playOut || lesson.kind === 'opening' || lesson.puzzleThemes.length || (nextLesson && nextInTrack && nextInTrack.id !== nextLesson.id)}
                <ul class="more">
                  {#if lesson.playOut}
                    <li><a href={`#/play-out/${lesson.id}`}>Play it out against the Engine: {lesson.playOut.title} <Icon name="right" size={18} /></a></li>
                  {/if}
                  {#if lesson.kind === 'opening' || lesson.puzzleThemes.length}
                    <li><a href={`#/puzzles/${lesson.id}`}>Practise with {lesson.name} Puzzles <Icon name="right" size={18} /></a></li>
                  {/if}
                  {#if nextLesson && nextInTrack && nextInTrack.id !== nextLesson.id}
                    <li><a href={`#/lesson/${nextInTrack.id}`}>Next in {TRACK_NAMES[lesson.track].name}: {nextInTrack.name} <Icon name="right" size={18} /></a></li>
                  {/if}
                </ul>
              {/if}
            </section>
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
              <button type="button" class="hint" onclick={hint} disabled={coach.busy || grading}>{#if grading}Checking your move…{:else}<Icon name="bulb" /> {hintLevel === 0 ? 'Hint' : 'Show the move'}{/if}</button>
            </div>
          {:else if otherMove}
            <div class="action-bar">
              <button type="button" onclick={showLessonMove} aria-label={answers ? 'Show the best answer' : 'Continue with the Lesson’s move'}>{answers ? 'Best answer' : 'Lesson’s move'}</button>
              <button type="button" class="primary" onclick={retry}><Icon name="retry" /> Try another move</button>
            </div>
          {:else if phase !== 'done'}
            <AskDock bind:this={dock} thread={coach} onwhy={why} {whyAbout} about={askedMove ? moveLabel(askedMove.fenBefore, askedMove.san) : 'this position'} placeholder={askPlaceholder}
              ask={offersWhyNot && tried ? { text: `Why not ${tried.san}?`, go: () => void whyNot(), disabled: coach.busy } : undefined}
              next={{ text: 'Continue', go: () => void next(), disabled: advancing }} bind:asking boxOnly />
          {:else}
            <AskDock thread={coach} onwhy={why} {whyAbout} about={askedMove ? moveLabel(askedMove.fenBefore, askedMove.san) : 'this position'} placeholder={askPlaceholder}
              onstep={variation.active ? stepVariation : undefined}
              next={nextLesson ? { text: `Your next Lesson: ${nextLesson.name}`, short: 'Next Lesson', href: `#/lesson/${nextLesson.id}` } : { text: 'All Lessons', href: '#/lessons' }} bind:asking />
          {/if}
        </div>
      </div>
    {/if}
  {/if}
</section>

<style>
  .title { justify-content: flex-start; }
  .title h1 { margin: 0; }
  .back { margin-left: auto; font-size: 0.9rem; white-space: nowrap; display: inline-flex; align-items: center; gap: 4px; min-height: var(--tap); font-weight: 580; text-decoration: none; }
  .back:hover { text-decoration: underline; }
  .action-bar { border-top: 1px solid var(--line); }
  /* Under the board: the legend line. On a phone the panel keeps room for the part's title and the
     decision's prompt. */
  .board-screen { --under-board: 2.5rem; --panel-room: 13.75rem; }
  .board-screen:has(.deciding) { --panel-room: 14.5rem; }
  /* Until a move has been made there's no Ask box. Lead with the Coach's prompt, then the
     position and optional explanation. Answers after a move stay docked beside the Ask box. */
  .board-screen .side.deciding > :global(.coach) {
    background: transparent; margin-inline: var(--panel-pad); border: 0; border-bottom: 1px solid var(--line);
    padding: 1rem 0; font-size: 1.125rem; font-weight: 600; letter-spacing: -.025em;
  }
  .deciding :global(.coach .entry) { line-height: 1.34; }
  .deciding :global(.coach .earlier) { font-weight: 450; }
  .deciding :global(.coach .read-all span) { background: var(--bg); }
  /* Leave room for the key idea, the Lesson's own move or the next Lesson on short phones. */
  .board-screen:has(.choice.shown, .key-idea) { --panel-room: 15.25rem; }
  .overview { max-width: 72rem; padding: clamp(16px, 4.1vw, 32px); }
  .overview .title { align-items: center; padding-bottom: 12px; margin: 0 0 22px; border-bottom: 2px solid var(--text); }
  .overview h1 { font-size: clamp(25px, 6.9vw, 32px); font-weight: 755; letter-spacing: -.049em; }
  .intro { display: grid; grid-template-columns: 2fr 3fr; align-items: start; gap: 22px clamp(40px, 5vw, 72px); }
  .intro .goal, .intro .reading { display: grid; gap: 13px; min-width: 0; }
  .intro p { margin: 0; }
  .intro h2 { margin: 0; font-size: 1.15rem; letter-spacing: -.036em; }
  .intro .track { font: 500 .8rem/1.35 var(--mono); text-transform: uppercase; letter-spacing: .035em; }
  .intro .scope { font-size: .9rem; }
  .intro button { min-height: 48px; border-radius: 13px; }
  .intro .notation { border-top: 1px solid var(--line); }
  .intro summary { line-height: var(--tap); }
  .built-on { padding-bottom: 4px; border-bottom: 1px solid var(--line); }
  .built-on ul { margin: 4px 0 0; padding: 0; list-style: none; }
  .built-on li { display: flex; align-items: baseline; flex-wrap: wrap; justify-content: space-between; gap: 0 8px; }
  .built-on a { display: inline-flex; align-items: center; min-height: var(--tap); font-weight: 600; text-decoration: none; }
  .built-on a:hover { text-decoration: underline; }
  .built-on .complete { color: var(--accent); font-weight: 600; }
  .key-idea { margin: 0.6rem 0 0; }
  .lead { font-size: clamp(1.15rem, 5vw, 1.4rem); line-height: 1.2; letter-spacing: -.04em; font-weight: 600; }
  .lead strong { font-weight: 780; }
  .choice > button { align-self: flex-start; }
  /* The Coach on the move just played: its words alone, as part of the page. */
  .asked { margin: 0 0 0.25rem; font-weight: 700; }
  .said > :global(.coach) { padding: 0; border: 0; background: none; }
  .said > :global(.coach .log) { max-height: none; }
  .said > :global(.coach .log > .from-player) { display: none; }
  .said > :global(.coach .log > .earlier) { order: 1; }
  .said > :global(.coach > header.idle) { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); }
  /* Focused when the Lesson ends, so the keyboard carries on from it: no ring after a click. */
  .done { scroll-margin-top: 0.5rem; }
  .done:focus:not(:focus-visible) { outline: none; }
  /* How moves are written: one quiet line until opened, then a short two-column list. */
  .notation { font-size: 0.85rem; max-width: 42rem; }
  .notation summary, .began summary { cursor: pointer; color: var(--muted); }
  .notation summary:hover, .began summary:hover { color: var(--text); }
  .notation p { margin: 0.4rem 0; }
  .notation dl { display: grid; grid-template-columns: max-content 1fr; gap: 0.15rem 0.7rem; margin: 0; }
  .notation dt { font-weight: 700; white-space: nowrap; }
  .notation dd { margin: 0; }
  .began { margin: 0.5rem 0; font-size: 0.9rem; }
  .began p { margin: 0.4rem 0 0; }
  .learned { margin: 0 0 0.6rem; padding-left: 1.2rem; }
  .learned li { margin: 0.2rem 0; }
  .more { list-style: none; padding: 0; margin: 0.8rem 0 0; border-top: 1px solid var(--text); }
  .more li { border-bottom: 1px solid var(--line); }
  .more a { display: flex; align-items: center; justify-content: space-between; gap: 0.75rem; min-height: var(--tap); padding-block: 0.4rem; color: var(--text); font-weight: 600; text-decoration: none; }
  @media (hover: hover) { .more a:hover { color: var(--accent); } }
  .credit { color: var(--muted); }
  .small { font-size: 0.8rem; }
  .typed { display: flex; flex-direction: column; gap: 0.25rem; font-size: 0.9rem; font-weight: 550; }
  /* Two lines that wrap, so the example and the Player's own words show whole on any phone's font. */
  .typed textarea { width: 100%; box-sizing: border-box; resize: vertical; font-size: 1rem; font-weight: 425; }
  .note { margin: -0.5rem 0 0; }
  h2 { font-size: 0.95rem; margin: 0.6rem 0 0.3rem; }
  section[aria-label='Position'] h2 { margin-top: 0; }
  table { width: 100%; border-collapse: collapse; font-size: 0.9rem; }
  td { padding: 0.15rem 0.3rem; }
  .bar { width: 60%; }
  .bar span { display: block; height: 0.7rem; background: var(--text); border-radius: 3px; min-width: 2px; }
  tr.mine td { font-weight: 700; }
  /* On a phone the panel scrolls under the board: put the Player's choice and Continue first, before
     the position's text, so no decision needs scrolling. The Coach's reply is docked at the foot. */
  @media (max-width: 820px) {
    .overview { max-width: 42rem; }
    .overview .title { gap: 0 10px; margin-bottom: 16px; }
    .overview .title h1 { flex: 1 1 min-content; }
    .intro { grid-template-columns: 1fr; }
    .intro .reading { padding-top: 16px; border-top: 1px solid var(--line); }
    .board-screen .side.deciding > :global(.coach) { font-size: .9375rem; padding-block: .45rem .7rem; }
    .board-screen .deciding :global(.coach:not(.reading) .log) { max-height: 4.1em; }
    .board-screen.composing {
      /* When the keyboard pans the page, use the intersection of
         the visible rectangle and the cutout-free part of the screen. */
      --top: max(var(--offset), var(--safe-top));
      --bottom: min(100dvh - var(--safe-bottom), var(--offset) + var(--visual-height, 100dvh));
      --viewport: calc(var(--bottom) - var(--top));
      position: fixed; inset: var(--top) var(--safe-right) auto var(--safe-left); z-index: 6;
      height: var(--viewport); background: var(--bg);
    }
    .board-screen.composing .board-layout .board-col {
      --board-max: clamp(84px, calc(var(--viewport) - 230px), 40vw); padding-block: 0 4px;
    }
    .board-screen.composing .panel > :global(.coach) { min-height: 0; max-height: 72%; }
    .board-screen.composing .side.deciding > :global(.coach) { padding-block: 0 .35rem; }
    .board-screen.composing .deciding :global(.log) { max-height: 4.1em; }
    .board-screen.composing .typed, .board-screen.composing .note { order: -1; }
    .board-screen.composing .typed textarea { scroll-margin-bottom: 7px; }
    .panel-body.feedback > .choice { order: -2; }
    .choice { display: flex; flex-direction: column; gap: 0.5rem; }
    .choice > :global(*) { margin: 0; }
    .side.answered > .action-bar { margin-top: auto; }
    /* What was said before is under Ask why once a move is made: here it would only show cut in half. */
    .deciding :global(.coach:not(.reading) .log > .earlier) { display: none; }
    .said > :global(.coach .log > .earlier) { display: none; }
    .popular h2 { margin-top: 0; }
  }
  @media (max-width: 440px) {
    .overview .back .long { display: none; }
  }
</style>
