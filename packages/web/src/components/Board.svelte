<script lang="ts">
  // The board: 64 buttons with stable accessible names ("e4, white knight"), click-to-move and
  // drag for touch and mouse, an overlay for arrows (the Coach's, a Review's) and highlights, the
  // last Move Grade's symbol on its own layer, and a legend of the arrows' colours under it.
  import type { Arrow } from '@chess-coach/shared/coach/types';
  import { tick, untrack } from 'svelte';
  import { illegalReason, isCheck, isPromotion, legalDests, piecesOf, SIDE_NAMES, turnOf, type BoardPiece, type PlayedMove, type Side } from '@chess-coach/shared/chess';
  import { ARROW_LOOK, coachArrows, drawOrder, hides, legendOf, type ArrowKind, type BoardArrow } from '../lib/arrows.ts';
  import { SLIDE_MS } from '../lib/slide.ts';
  import { FINGER_SLIP, mayTurnThePage, meantCell, MOUSE_SLIP, REACH } from '../lib/finger.ts';
  import type { GradeMark } from '../lib/grades.ts';
  import { moveInWords, positionInWords, turnInWords } from '../lib/spoken.ts';
  import GradeSymbol from './GradeSymbol.svelte';
  import Piece from './Piece.svelte';

  interface Props {
    fen: string;
    orientation?: Side;
    /** Which side the Player may move. */
    movable?: Side | 'both' | 'none';
    /** The move that led to this position. */
    lastMove?: PlayedMove | undefined;
    /** The board's arrows; a Coach arrow on the board's last move is drawn as the move played. */
    arrows?: (BoardArrow | Arrow)[];
    highlights?: string[];
    /** A Move Grade to draw on the square its move landed on (nothing for Good). */
    gradeMark?: GradeMark | undefined;
    label?: string;
    /** Why a board that takes no moves (`movable="none"`) refuses one, said when the Player picks up a piece. */
    refusal?: string;
    /** A compact screen can give the board's warning room in its caption. */
    onwarning?: (text: string) => void;
    onmove?: (uci: string) => void;
    /** A compact layout can mirror the current refusal beside its controls. */
    message?: string;
  }

  let {
    fen,
    orientation = 'white',
    movable = 'both',
    lastMove = undefined,
    arrows = [],
    highlights = [],
    gradeMark = undefined,
    label = 'Chess board',
    refusal = '',
    onwarning,
    onmove,
    message = $bindable(''),
  }: Props = $props();

  const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
  const ROLE_NAME: Record<string, string> = { pawn: 'pawn', knight: 'knight', bishop: 'bishop', rook: 'rook', queen: 'queen', king: 'king' };

  let selected = $state<string | null>(null);
  $effect(() => { onwarning?.(message); });
  let promotion = $state<{ from: string; to: string } | null>(null);
  let drag = $state<{ from: string; piece: BoardPiece; start: { x: number; y: number }; x: number; y: number; moved: boolean } | null>(null);
  let boardEl: HTMLDivElement | undefined = $state();
  let chooser = $state<HTMLDialogElement>();
  let cursor = $state<string>();
  // One Tab stop, initially where the near king's pawn starts, then where the Player left it.
  const tabStop = $derived(cursor ?? (orientation === 'white' ? 'e2' : 'e7'));
  let byPointer = $state(false);
  /** Whether the last press was a finger's, which lands less exactly than a mouse. */
  let byFinger = false;
  /** A press on a piece that can't be moved now: dragging it is answered as pressing it is. */
  let refused: { x: number; y: number } | null = null;
  /** The square touched to pick up the piece in hand, where that was beside the piece's own. */
  let beside: string | null = null;

  const pieces = $derived(new Map(piecesOf(fen).map((p) => [p.square, p])));
  const toMove = $derived(turnOf(fen));
  const canMove = $derived(movable === 'both' || movable === toMove);
  const dests = $derived(canMove ? legalDests(fen) : new Map<string, string[]>());
  const destinations = $derived(selected ? dests.get(selected) ?? [] : []);
  const squares = $derived.by(() => {
    const ranks = orientation === 'white' ? [8, 7, 6, 5, 4, 3, 2, 1] : [1, 2, 3, 4, 5, 6, 7, 8];
    const files = orientation === 'white' ? FILES : [...FILES].reverse();
    return ranks.flatMap((r) => files.map((f) => `${f}${r}`));
  });
  const checkSquare = $derived.by(() => {
    if (!isCheck(fen)) return null;
    for (const p of pieces.values()) if (p.role === 'king' && p.color === toMove) return p.square;
    return null;
  });

  /** What a screen reader hears when the position changes: the move that led here, whoever made it. */
  let said = $state('');

  // A new position drops what was said about the last one, such as "That move isn’t legal.".
  $effect(() => {
    void fen;
    refused = null;
    selected = null;
    promotion = null;
    message = '';
  });

  // Once a piece is picked up, what the last move did is old news: letting go mustn't say it again.
  $effect(() => { if (selected) said = ''; });

  // A board whose rules change drops a piece picked up under the old ones, so the next click is not
  // read as a move: one that stops taking moves (the Engine thinking), or a finished game whose board
  // is now free to explore. What it said goes too, such as a refusal whose reason has passed.
  $effect(() => {
    void movable;
    void refusal;
    drag = null;
    refused = null;
    selected = null;
    promotion = null;
    message = '';
  });

  interface Drawing {
    fen: string;
    pieces: Map<string, BoardPiece>;
    lastMove: Props['lastMove'];
  }
  /** The position as last drawn, to tell which pieces moved. */
  let shown: Drawing | null = null;
  /** A move the Player just made by dragging: its piece is already on the square. */
  let dropped: { from: string; to: string } | null = null;

  // Pieces slide to their new squares when the position changes by one move: the board's last move
  // played, or the last move taken back. Each square's name and piece change at once, and the
  // piece's image starts where it was and glides home. Castling slides the king and the rook, a
  // promotion slides the pawn in as its new piece, and a captured piece just goes. Anything else
  // (the next Puzzle, a jump through the moves) shows at once, and so does everything when the
  // Player's device asks for less motion. A fresh Board slides nothing: the Board screen and the
  // Review draw one for a new board and for a key moment, which can be one move away but aren't moves.
  $effect(() => {
    const before = shown;
    shown = { fen, pieces, lastMove };
    if (before?.fen === fen) return;
    const skip = dropped;
    dropped = null;
    if (!before || !boardEl) return;
    const forward = moveBetween(before, shown);
    said = lastMove ? `${forward ? '' : 'Last move: '}${moveInWords(lastMove.fenBefore, lastMove.uci)}` : turnInWords(fen);
    // A square keeps its image when its piece changes, so a slide still running there would draw
    // the new piece gliding in from where the old one started: a quick step back over a capture.
    for (const sq of new Set([...before.pieces.keys(), ...pieces.keys()])) {
      const [was, now] = [before.pieces.get(sq), pieces.get(sq)];
      if (was?.color === now?.color && was?.role === now?.role) continue;
      for (const slide of boardEl.querySelector(`[data-square="${sq}"] .piece`)?.getAnimations() ?? []) slide.cancel();
    }
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    if (!forward && !moveBetween(shown, before)) return;
    for (const [from, to] of slidesBetween(before.pieces, pieces)) {
      if (skip?.from === from && skip.to === to) continue;
      const a = untrack(() => center(from));
      const b = untrack(() => center(to));
      boardEl.querySelector(`[data-square="${to}"] .piece`)?.animate(
        [
          { transform: `translate(${(a.x - b.x) * 100}%, ${(a.y - b.y) * 100}%)`, zIndex: 2 },
          { transform: 'none', zIndex: 2 },
        ],
        { duration: SLIDE_MS, easing: 'ease' },
      );
    }
  });

  /** Whether the later drawing's last move leads there from the earlier one. */
  function moveBetween(earlier: Drawing, later: Drawing): boolean {
    const m = later.lastMove;
    const same = (a: string, b: string): boolean => a.split(' ')[0] === b.split(' ')[0];
    return !!m && same(m.fenBefore, earlier.fen) && same(m.fenAfter, later.fen);
  }

  /** Which piece went where in one move: each newly placed piece comes from the square that lost the same piece, or for a promotion its pawn. */
  function slidesBetween(before: Map<string, BoardPiece>, after: Map<string, BoardPiece>): [string, string][] {
    const file = (p: BoardPiece): number => FILES.indexOf(p.square[0] as string);
    const rank = (p: BoardPiece): number => Number(p.square[1]);
    const same = (p: BoardPiece, q: BoardPiece | undefined): boolean => p.color === q?.color && p.role === q.role;
    const promotes = (pawn: BoardPiece, piece: BoardPiece): boolean => {
      const last = pawn.color === 'white' ? 8 : 1;
      return pawn.role === 'pawn' && piece.color === pawn.color && rank(piece) === last && Math.abs(rank(pawn) - last) === 1 && Math.abs(file(pawn) - file(piece)) <= 1;
    };
    const gone = [...before.values()].filter((p) => !same(p, after.get(p.square)));
    let came = [...after.values()].filter((p) => !same(p, before.get(p.square)));
    const slides: [string, string][] = [];
    for (const kin of [same, (p: BoardPiece, q: BoardPiece) => promotes(p, q) || promotes(q, p)]) {
      const unmatched: BoardPiece[] = [];
      for (const p of came) {
        const distance = (q: BoardPiece): number => Math.hypot(file(q) - file(p), rank(q) - rank(p));
        const from = gone.filter((q) => kin(p, q)).sort((q, r) => distance(q) - distance(r))[0];
        if (!from) unmatched.push(p);
        else {
          gone.splice(gone.indexOf(from), 1);
          slides.push([from.square, p.square]);
        }
      }
      came = unmatched;
    }
    return slides;
  }

  /** Moves the keyboard focus to the board, so the next Tab reaches its squares. */
  export function focus(): void {
    boardEl?.focus();
  }

  function onfocus(sq: string): void {
    // Each new focus starts with the keyboard. A completed click or drag can change it.
    byPointer = false;
    cursor = sq;
  }

  export function focusSquare(sq: string, pointer = false): void {
    boardEl?.querySelector<HTMLButtonElement>(`[data-square="${sq}"]`)?.focus({ preventScroll: true });
    byPointer = pointer;
  }

  function focusedSquare(): string | undefined {
    return boardEl?.querySelector<HTMLElement>('.sq:focus')?.dataset.square;
  }

  // F reverses the rows, replacing the focused button. Keep the same square and whether the
  // arrows should step the moves, both lost when that button leaves the page.
  $effect.pre(() => {
    void orientation;
    const sq = focusedSquare();
    if (!sq) return;
    const pointer = untrack(() => byPointer);
    void tick().then(() => focusSquare(sq, pointer));
  });

  function onkeydown(e: KeyboardEvent, sq: string): void {
    if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    if (e.key === 'Escape' && selected) {
      e.preventDefault();
      focusSquare(selected);
      selected = null;
      return;
    }
    // Enter and Space activate the button natively. As on the panel tabs, after a click or tap
    // the arrow keys still step the moves, until the Player uses the keyboard on the board.
    if (e.key === 'Enter' || e.key === ' ') {
      byPointer = false;
      return;
    }
    if (byPointer) return;
    const at = squares.indexOf(sq);
    const col = at % 8;
    const next = {
      ArrowLeft: col ? at - 1 : at,
      ArrowRight: col < 7 ? at + 1 : at,
      ArrowUp: at - 8,
      ArrowDown: at + 8,
      Home: at - col,
      End: at - col + 7,
    }[e.key];
    if (next === undefined) return;
    // Even at the edge, these keys belong to this board, not the step buttons.
    e.preventDefault();
    const to = squares[next];
    if (to) focusSquare(to);
  }

  function squareName(sq: string): string {
    const p = pieces.get(sq);
    return p ? `${sq}, ${p.color} ${ROLE_NAME[p.role]}` : `${sq}, empty`;
  }

  function isLight(sq: string): boolean {
    // Count both axes from zero. The origin, a1, is a dark square.
    const f = FILES.indexOf(sq[0] as string);
    const r = Number(sq[1]) - 1;
    return (f + r) % 2 === 1;
  }

  /**
   * The king's castling square when the Player moves the king onto its own rook, as Lichess allows:
   * g1 for the rook on h1, c1 for the one on a1. Undefined unless the king stands on e1 (e8 for
   * Black), where castling starts, and that castling is legal: from f1, g1 is a plain king move.
   */
  function castlingTo(from: string, to: string): string | undefined {
    const [king, rook] = [pieces.get(from), pieces.get(to)];
    if (king?.role !== 'king' || rook?.role !== 'rook' || rook.color !== king.color) return undefined;
    if (from !== (king.color === 'white' ? 'e1' : 'e8') || from[1] !== to[1]) return undefined;
    const square = `${to > from ? 'g' : 'c'}${from[1]}`;
    return (dests.get(from) ?? []).includes(square) ? square : undefined;
  }

  function attempt(from: string, to: string, dragged = false): void {
    if (from === to) return;
    to = castlingTo(from, to) ?? to;
    const targets = dests.get(from) ?? [];
    if (!targets.includes(to)) {
      // The reason, where it is about the Player's own king: the lesson a beginner needs.
      message = illegalReason(fen, from, to) ?? 'That move isn’t legal.';
      selected = null;
      return;
    }
    // A promoting pawn goes back to its square while the Player chooses, so it slides in even when dragged.
    if (isPromotion(fen, from, to)) {
      promotion = { from, to };
      return;
    }
    message = '';
    selected = null;
    if (dragged) dropped = { from, to };
    onmove?.(`${from}${to}`);
  }

  // The native modal starts on the queen and keeps Tab in the choices. Close it too if the
  // position or the rules change before the Player chooses.
  $effect(() => {
    // eslint-disable-next-line no-restricted-properties -- It asks for the rest of the move being made.
    if (promotion) chooser?.showModal();
    else chooser?.close();
  });

  function promote(role?: string, pointer = false): void {
    if (!promotion) return;
    const { from, to } = promotion;
    promotion = null;
    selected = null;
    chooser?.close();
    focusSquare(role ? to : from, pointer);
    if (role) onmove?.(`${from}${to}${role}`);
  }

  // Touch drags can leave focus outside the board or on a different square. Only a focused
  // square needs to pass arrows to history, and it must remain the board's only Tab stop.
  function usedPointer(sq: string): void {
    const focused = focusedSquare();
    byPointer = !!focused;
    cursor = focused ?? sq;
  }

  /** Says why a piece can't be moved now. */
  function refuse(): void {
    message = canMove ? `It’s ${SIDE_NAMES[toMove]}’s move.` : movable === 'none' ? refusal : 'It’s not your move.';
  }

  function click(sq: string, pointer: boolean): void {
    if (drag?.moved) return;
    if (pointer) usedPointer(sq);
    const p = pieces.get(sq);
    if (selected) {
      // Another of the Player's pieces is picked up instead, unless it is the king's rook to castle with.
      if (p && p.color === toMove && canMove && sq !== selected && !castlingTo(selected, sq)) {
        selected = sq;
        return;
      }
      if (sq === selected) selected = null;
      else attempt(selected, sq);
      return;
    }
    if (!canMove) {
      if (p) refuse();
      return;
    }
    if (p && p.color === toMove) {
      selected = sq;
      message = '';
    } else if (p) refuse();
  }

  /**
   * The square meant by a press or a release: the one under it, or for a finger the one it just
   * missed. `from` is the piece in hand, and a piece being `dragged` can't be exchanged for another.
   */
  function squareAt(e: MouseEvent, from: string | null, dragged = false): string | null {
    if (!boardEl) return null;
    const rect = boardEl.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * 8;
    const y = ((e.clientY - rect.top) / rect.height) * 8;
    const at = (col: number, row: number): string => squares[row * 8 + col] as string;
    if (x < 0 || x >= 8 || y < 0 || y >= 8) return null;
    if (!byFinger) return at(Math.floor(x), Math.floor(y));
    // The same touch again still means the piece, so a double tap beside it plays no move.
    if (from && !dragged && at(Math.floor(x), Math.floor(y)) === beside) {
      const { col, row } = meantCell(x, y, REACH.pickUp, (c, r) => at(c, r) === from);
      if (at(col, row) === from) return from;
    }
    const { col, row } = meantCell(x, y, from ? REACH.putDown : REACH.pickUp, (c, r) => {
      const sq = at(c, r);
      if (from && (sq === from || dests.get(from)?.includes(sq) || castlingTo(from, sq))) return true;
      return !dragged && dests.has(sq);
    });
    return at(col, row);
  }

  function pointerDown(e: PointerEvent): void {
    byFinger = e.pointerType === 'touch';
    // A tap there still counts, by its click.
    if (byFinger && mayTurnThePage(e.clientX, window.innerWidth)) return;
    const sq = squareAt(e, selected);
    if (!sq) return;
    const p = pieces.get(sq);
    if (!p || e.button !== 0) return;
    if (!canMove || p.color !== toMove) {
      refused = { x: e.clientX, y: e.clientY };
      return;
    }
    drag = { from: sq, piece: p, start: { x: e.clientX, y: e.clientY }, x: e.clientX, y: e.clientY, moved: false };
  }

  function pointerMove(e: PointerEvent): void {
    if (!drag) return;
    const moved = drag.moved || slipped(e, drag.start);
    drag = { ...drag, x: e.clientX, y: e.clientY, moved };
  }

  function slipped(e: PointerEvent, start: { x: number; y: number }): boolean {
    return Math.hypot(e.clientX - start.x, e.clientY - start.y) > (byFinger ? FINGER_SLIP : MOUSE_SLIP);
  }

  function pointerUp(e: PointerEvent): void {
    if (refused && slipped(e, refused)) refuse();
    refused = null;
    if (!drag) return;
    const d = drag;
    if (d.moved) {
      usedPointer(d.from);
      const target = squareAt(e, d.from, true);
      // Let go on its own square, it was only a press that slipped.
      if (target === d.from) selected = selected === d.from ? null : d.from;
      else if (target) attempt(d.from, target, true);
      // Let the click that follows a drag be ignored.
      setTimeout(() => (drag = null), 0);
    } else drag = null;
  }

  function cancelDrag(): void {
    drag = null;
    refused = null;
  }

  function center(sq: string): { x: number; y: number } {
    const f = FILES.indexOf(sq[0] as string);
    const r = Number(sq[1]) - 1;
    return orientation === 'white' ? { x: f + 0.5, y: 7 - r + 0.5 } : { x: 7 - f + 0.5, y: r + 0.5 };
  }

  /** Each arrow by what it means, the move played drawn last so no other arrow hides it. */
  const drawn = $derived(
    drawOrder(arrows.map((a) => ('kind' in a ? a : (coachArrows([a], lastMove?.uci.slice(0, 4))[0] as BoardArrow)))),
  );
  /** How far an arrow steps aside to show beside those that run over it: one of three on a line goes to the other side. */
  function sideStep(a: BoardArrow): number {
    const over = drawn.filter((b) => hides(b, a)).length;
    return over ? (over % 2 ? 0.16 : -0.16) : 0;
  }
  /** The colours on the board now, for the legend under it. */
  const legend = $derived(legendOf(drawn));
  /** Arrowheads per kind; ids are per board, since two boards can be on one page. */
  const boardId = Math.random().toString(36).slice(2, 8);
  const headId = (kind: ArrowKind): string => `head-${boardId}-${kind}`;
</script>

<svelte:window onpointermove={pointerMove} onpointerup={pointerUp} onpointercancel={cancelDrag} onblur={cancelDrag} />

<div class="wrap">
  <!-- The whole position at once, for a Player who hears the board: 64 squares is a long way round. -->
  <p class="visually-hidden">{positionInWords(fen)}</p>
  <div class="board" role="group" aria-label={label} tabindex="-1" bind:this={boardEl} data-fen={fen} data-orientation={orientation}>
    <div
      class="squares"
      class:by-pointer={byPointer}
      role="grid"
      aria-label={`${SIDE_NAMES[orientation]} at the bottom`}
      aria-describedby={`keys-${boardId}`}
    >
      {#each [0, 1, 2, 3, 4, 5, 6, 7] as row (row)}
        <div class="row" role="row" aria-label={`Rank ${orientation === 'white' ? 8 - row : row + 1}`}>
          {#each squares.slice(row * 8, row * 8 + 8) as sq, col (sq)}
            {@const p = pieces.get(sq)}
            {@const legal = destinations.includes(sq)}
            <div role="gridcell">
              <button
                type="button"
                class="sq"
                class:light={isLight(sq)}
                class:dark={!isLight(sq)}
                class:selected={selected === sq}
                class:dest={legal}
                class:last={lastMove && (lastMove.uci.slice(0, 2) === sq || lastMove.uci.slice(2, 4) === sq)}
                class:wrong={gradeMark?.grade === 'Mistake' || gradeMark?.grade === 'Blunder'}
                class:check={checkSquare === sq}
                class:highlight={highlights.includes(sq)}
                tabindex={sq === tabStop ? 0 : -1}
                aria-label={squareName(sq)}
                aria-describedby={legal ? `dest-${boardId}` : checkSquare === sq ? `check-${boardId}` : undefined}
                aria-pressed={selected === sq}
                data-square={sq}
                onfocus={() => onfocus(sq)}
                onkeydown={(e) => onkeydown(e, sq)}
                onclick={(e) => {
                  click((e.detail > 0 && squareAt(e, selected)) || sq, e.detail > 0);
                  beside = selected && selected !== sq ? sq : null;
                }}
                onpointerdown={pointerDown}
              >
                {#if p && !(drag?.moved && drag.from === sq)}
                  <Piece role={p.role} color={p.color} />
                {/if}
                {#if col === 0}<span class="coord rank" aria-hidden="true">{sq[1]}</span>{/if}
                {#if row === 7}<span class="coord file" aria-hidden="true">{sq[0]}</span>{/if}
              </button>
            </div>
          {/each}
        </div>
      {/each}
    </div>
    {#if selected}<span hidden id={`dest-${boardId}`}>Legal destination from {selected}.</span>{/if}
    {#if checkSquare}<span hidden id={`check-${boardId}`}>In check.</span>{/if}

    <svg class="overlay" viewBox="0 0 8 8" aria-label="Coach annotations">
      <defs>
        {#each legend as kind (kind)}
          <marker id={headId(kind)} viewBox="0 0 10 10" refX="5" refY="5" markerWidth="2.9" markerHeight="2.9" orient="auto-start-reverse" overflow="visible">
            {#if kind === 'played'}
              <path d="M0 0L10 5 0 10 M3 5H10" fill="none" stroke="var(--arrow-played)" stroke-width="3.3" stroke-linejoin="round" stroke-linecap="round" />
            {:else if kind === 'best'}
              <!-- Leave a gap at the base for the shaft to meet the head. -->
              <path d="M0 3.3V0L10 5 0 10V6.7" fill="var(--arrow-best)" stroke="var(--arrow-played)" stroke-width="2.2" stroke-linejoin="round" paint-order="stroke fill" />
            {:else}
              <path d="M0,0 L10,5 L0,10 z" style:fill={ARROW_LOOK[kind].color} />
            {/if}
          </marker>
        {/each}
      </defs>
      {#each highlights as sq (sq)}
        {@const c = center(sq)}
        <circle role="img" aria-label={`Highlight on ${sq}`} cx={c.x} cy={c.y} r="0.45" fill="none" stroke="#e68f00" stroke-width="0.07" opacity="0.9" />
      {/each}
      <!-- Keyed by its kind too: WebKit keeps the old arrowhead when only the marker's name changes. -->
      {#each drawn as a, i (`${a.kind}${a.from}${a.to}${i}`)}
        {@const s = center(a.from)}
        {@const t = center(a.to)}
        {@const len = Math.hypot(t.x - s.x, t.y - s.y)}
        {@const side = sideStep(a)}
        {@const ox = (-(t.y - s.y) / len) * side}
        {@const oy = ((t.x - s.x) / len) * side}
        {@const x1 = s.x + ((t.x - s.x) / len) * 0.25 + ox}
        {@const y1 = s.y + ((t.y - s.y) / len) * 0.25 + oy}
        {@const x2 = t.x - ((t.x - s.x) / len) * 0.46 + ox}
        {@const y2 = t.y - ((t.y - s.y) / len) * 0.46 + oy}
        {#if a.kind === 'best'}
          <path d={`M${x1} ${y1}L${x2} ${y2}`} aria-hidden="true" stroke="var(--arrow-played)" stroke-width="0.172" stroke-linecap="round" />
        {/if}
        <line
          role="img"
          aria-label={a.label}
          {x1} {y1} {x2} {y2}
          data-kind={a.kind}
          style:stroke={ARROW_LOOK[a.kind].color}
          stroke-width={a.kind === 'played' ? 0.09 : 0.105}
          stroke-linecap={ARROW_LOOK[a.kind].dashed ? 'butt' : 'round'}
          stroke-dasharray={ARROW_LOOK[a.kind].dashed ? '0.3 0.16' : undefined}
          opacity={a.kind === 'best' ? 1 : 0.95}
          marker-end={`url(#${headId(a.kind)})`}
        />
      {/each}
    </svg>

    {#if gradeMark}<GradeSymbol mark={gradeMark} {orientation} />{/if}

    {#if drag?.moved}
      <span class="ghost" style:left={`${drag.x}px`} style:top={`${drag.y}px`}>
        <Piece role={drag.piece.role} color={drag.piece.color} />
      </span>
    {/if}
  </div>

  <dialog class="promotion" bind:this={chooser} aria-label="Choose a piece to promote to" oncancel={() => promote()}>
    {#each ([['q', 'queen'], ['r', 'rook'], ['b', 'bishop'], ['n', 'knight']] as const) as [code, name] (code)}
      <button type="button" onclick={(e) => promote(code, e.detail > 0)} aria-label={`Promote to ${name}`}>
        <Piece role={name} color={toMove} />
      </button>
    {/each}
    <button type="button" class="cancel" onclick={(e) => promote(undefined, e.detail > 0)}>Cancel</button>
  </dialog>
  <div class="under">
    {#if legend.length}
      <ul class="legend" aria-label="Arrow colours">
        {#each legend as kind (kind)}
          <li data-kind={kind}><span class="swatch" class:dashed={ARROW_LOOK[kind].dashed} style:--swatch={ARROW_LOOK[kind].color} aria-hidden="true"></span>{ARROW_LOOK[kind].legend}</li>
        {/each}
      </ul>
    {/if}
    <span id={`keys-${boardId}`} class="keys" class:quiet={legend.length > 0 || !!message}>
      {#if !selected}Arrow keys move. Enter or Space selects. Esc cancels.
      {:else if destinations.length}{selected} selected. Enter or Space plays. Esc cancels.
      {:else}No legal moves from {selected}. Esc cancels.{/if}
    </span>
    <p class="board-status" class:feedback={!!message} role="status" aria-live="polite">
      {message}
      {#if selected}
        <span class="visually-hidden">{squareName(selected)} selected. {destinations.length ? `You can move to ${destinations.join(', ')}.` : 'No legal moves.'}</span>
      {:else if said && !message}
        <span class="visually-hidden">{said}</span>
      {/if}
    </p>
  </div>
</div>

<style>
  .wrap {
    anchor-scope: --board;
    width: 100%;
    max-width: min(100%, var(--board-max, 560px));
    margin: 0 auto;
    position: relative;
  }
  .board {
    anchor-name: --board;
    container-type: inline-size;
    isolation: isolate;
    position: relative;
    width: 100%;
    aspect-ratio: 1;
    overflow: hidden;
    touch-action: none;
    user-select: none;
  }
  /* Focused by a screen that moves on, such as a Lesson's next decision: a ring for the keyboard only. */
  .board:focus-visible { outline: 3px solid #1a73e8; outline-offset: 2px; }
  .board:focus:not(:focus-visible) { outline: none; }
  .squares {
    display: grid;
    grid-template-rows: repeat(8, minmax(0, 1fr));
    height: 100%;
  }
  .row {
    display: grid;
    grid-template-columns: repeat(8, minmax(0, 1fr));
  }
  .sq {
    width: 100%;
    height: 100%;
    position: relative;
    border: 0;
    border-radius: 0;
    padding: 0;
    margin: 0;
    cursor: pointer;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  /* One light across the whole surface. A separate layer keeps the hues of
     the pieces and arrows consistent on either side of the board. */
  .squares::after {
    content: '';
    position: absolute;
    inset: 0;
    background: var(--board-light);
    pointer-events: none;
  }
  .sq :global(.piece) { position: relative; z-index: 1; }
  .light { background: var(--light-square); }
  .dark { background: var(--dark-square); }
  .last.light { background: #d9cfae; }
  .last.dark { background: #aba07f; }
  /* Red says that it went wrong, as in the words beside the board: on every move it said so of the best one too. */
  .last.wrong.light { background: #e0b6a5; }
  .last.wrong.dark { background: #b28778; }
  /* Opposite the rank and file, also visible without the square tint. */
  .last::before {
    --mark: linear-gradient(var(--arrow-played) 0 0);
    content: '';
    position: absolute;
    inset: 4%;
    pointer-events: none;
    background:
      var(--mark) left bottom / 20% 5.5%, var(--mark) left bottom / 5.5% 20%,
      var(--mark) right top / 20% 5.5%, var(--mark) right top / 5.5% 20%;
    background-repeat: no-repeat;
  }
  .selected { box-shadow: inset 0 0 0 4px rgb(20 85 30 / 70%); }
  .dest::after {
    content: '';
    position: absolute;
    width: 28%;
    height: 28%;
    border-radius: 50%;
    background: rgb(20 85 30 / 45%);
  }
  /* An empty target is a dot. A capture rings the piece to take: a dot would hide under it. */
  .dest:has(:global(.piece))::after {
    width: 94%;
    height: 94%;
    border: 1cqw solid rgb(20 85 30 / 55%);
    background: none;
  }
  .check { background: radial-gradient(circle, #ff3030 0%, #e70000aa 30%, transparent 75%); }
  .highlight { box-shadow: inset 0 0 0 4px rgb(230 143 0 / 85%); }
  .sq:focus-visible { outline: 3px solid var(--arrow-played); outline-offset: -3px; }
  /* The check glow fades to the page colour, dark in dark mode. */
  .sq.check:focus-visible { outline-color: var(--text); }
  .keys { display: none; color: var(--muted); font-size: var(--type-13); }
  .wrap:has(.squares:not(.by-pointer) .sq:focus-visible) .keys:not(.quiet) { display: block; }
  /* Allow for the foot of the rook on small boards. */
  .coord {
    position: absolute;
    z-index: 1;
    font-size: clamp(7px, 3.125cqw, var(--coord-size, 11px));
    font-weight: var(--weight-medium);
    line-height: 1;
    color: #100f0d;
    pointer-events: none;
  }
  .coord.rank { top: .54cqw; left: .54cqw; }
  .coord.file { bottom: .54cqw; right: .54cqw; }
  .overlay {
    z-index: 3;
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    pointer-events: none;
  }
  .ghost {
    position: fixed;
    width: min(11vw, 70px);
    height: min(11vw, 70px);
    transform: translate(-50%, -50%);
    pointer-events: none;
    z-index: 20;
  }
  /* Centre over this board, or over the screen in browsers without anchor positioning. */
  .promotion[open] {
    position-anchor: --board;
    position-area: center;
    border: 0;
    width: min(90vw, 25rem);
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
    justify-content: center;
    background: var(--panel, #fff);
    padding: 0.75rem;
    border-radius: var(--round-field);
    box-shadow: 0 4px 20px rgb(0 0 0 / 40%);
  }
  .promotion::backdrop { background: rgb(0 0 0 / 30%); }
  .promotion button {
    flex: none;
    width: 56px;
    height: 56px;
    padding: 0;
    border-radius: var(--round-chip);
    border: 1px solid #ccc;
    background: #f7f7f7;
    color: #222;
  }
  .promotion .cancel { width: auto; padding: 0 0.75rem; }
  /* One line under the board: the legend of the arrows on it, and why a move was refused. */
  .under {
    min-height: 1.4em;
    margin: 0.3rem 0 0;
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    align-items: baseline;
    gap: 0.1rem 1rem;
  }
  /* On a desktop it stands in the bar under the board, beside the step buttons (BoardBar.svelte). */
  @media (min-width: 821px) {
    :global(.board-col:has(> .board-bar)) .under {
      position: absolute; top: 100%; right: 0; height: var(--board-bar); max-width: calc(100% - 7rem); margin: 0;
      align-content: center; align-items: center; justify-content: flex-end; gap: 0 1rem;
    }
    :global(.board-col:has(> .board-bar .steps)) .under { max-width: calc(50% - 6.25rem); }
    :global(.board-col:has(> .board-bar)) .board-status { text-align: right; line-height: 1.25; }
    :global(.board-col:has(> .board-bar)) .legend { justify-content: flex-end; gap: 0 0.75rem; }
  }
  .board-status {
    margin: 0;
    font-size: var(--type-14);
    color: var(--muted, #555);
    text-align: center;
  }
  .legend { list-style: none; display: flex; flex-wrap: wrap; gap: 0.1rem 0.75rem; margin: 0; padding: 0; font-size: var(--type-13); color: var(--muted, #555); }
  .legend li { display: inline-flex; align-items: center; gap: 0.3rem; }
  /* On a phone the line under the board is as short as its words: every pixel is the panel's. */
  @media (max-width: 820px) {
    .legend { gap: 0 0.5rem; font-size: var(--type-11); line-height: 1.2; }
    /* Keep the board anchored and give an unused legend line back to the panel. */
    .under { min-height: 0; margin-top: 0; }
    .under:has(.legend) { margin-top: 0.1rem; }
    /* The Coach's arrows come with an answer while it is read: their line is kept free, so nothing moves then. */
    :global(:is(.board-free, .arrows-come)) .under { min-height: calc(var(--type-11) * 1.2); margin-top: 0.1rem; }
    /* Over the board's lower edge: a line of its own would push the panel down under the finger. */
    .board-status.feedback {
      position: absolute; bottom: 4px; left: 50%; translate: -50%; z-index: 5; pointer-events: none;
      width: max-content; max-width: calc(100% - 16px); padding: 0.3rem 0.7rem; border-radius: var(--round-field);
      background: var(--bg); color: var(--text); font-size: var(--type-13); line-height: 1.2;
    }
    .keys { font-size: var(--type-11); line-height: 1.2; }
  }
  .swatch { display: inline-block; width: 1.1rem; height: 0.22rem; border-radius: 2px; background: var(--swatch); }
  /* Navy is drawn on the board's grey. On a dark page it needs an edge. */
  @media (prefers-color-scheme: dark) { [data-kind='played'] .swatch, [data-kind='judge'] .swatch { box-shadow: 0 0 0 1px var(--played-ink); } }
  .swatch.dashed { background: repeating-linear-gradient(90deg, var(--swatch) 0 0.3rem, transparent 0.3rem 0.45rem); }

  @media (forced-colors: active) {
    /* This diagram has fixed black and ivory artwork. Keep a neutral checkerboard
       under it, and draw the system's foreground and background together so each
       marker stands out in light, dark and custom contrast themes. */
    .board, .swatch { forced-color-adjust: none; }
    .squares::after { background: none; }
    .sq.light { background: #fafafa; }
    .sq.dark { background: #929292; }
    .sq :global(.piece) { filter: drop-shadow(0 0 1px #000); }
    .coord { color: #000; font-weight: var(--weight-heavy); }
    .sq.last::before { --mark: linear-gradient(black 0 0); }
    .sq.selected, .sq.highlight { box-shadow: inset 0 0 0 3px CanvasText, inset 0 0 0 5px Canvas; }
    .sq.dest::after {
      z-index: 2;
      background: CanvasText;
      border: 2px solid Canvas;
      box-shadow: 0 0 0 1px CanvasText;
      pointer-events: none;
    }
    .sq.dest:has(:global(.piece))::after {
      width: 84%; height: 84%; background: none; border: 2px solid Canvas;
      box-shadow: 0 0 0 2px CanvasText, inset 0 0 0 1px CanvasText;
    }
    .sq.check::after {
      content: '+';
      position: absolute; top: 5%; right: 5%; z-index: 2;
      font-size: 3.2cqw; font-weight: var(--weight-heavy); line-height: 1;
      border-radius: 50%; padding: .1em .2em;
      color: Canvas; background: CanvasText; border: 1px solid Canvas;
    }
    .board:focus-visible, .sq:focus-visible, .sq.check:focus-visible {
      outline: 3px dashed Highlight;
      outline-offset: -3px;
      box-shadow: inset 0 0 0 3px Canvas;
    }
    .sq.selected:focus-visible { box-shadow: inset 0 0 0 3px Canvas, inset 0 0 0 6px CanvasText; }
  }
</style>
