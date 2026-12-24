// Whether a Coach's words give away the move the Player may still find (ADR 0002): in Live Coaching and
// after a Lesson move that isn't the Lesson's. How it was measured, and on what: docs/research/kept-back-words.md.
import { piecesOf, playUci, turnOf } from '../chess.ts';
import type { Brief } from './brief.ts';

const SQUARE = /^[a-h][1-8]$/;

export const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\=-]/g, '\\$&');

/** How a move may be written: its SAN with or without x, = and + or #, the piece and square alone, or its UCI. */
export function spellings(san: string, uci: string): { exact: string[]; anyCase: string[] } {
  const base = san.replace(/[+#!?]+$/, '');
  const exact = new Set([base, base.replace('x', ''), base.replace('=', ''), base.replace('x', '').replace('=', '')]);
  // A piece move without the letter or number that tells two pieces apart: Rd1 for Rdd1.
  const piece = /^([KQRBN])[a-h]?[1-8]?(x?)([a-h][1-8])$/.exec(base);
  if (piece) for (const x of ['', 'x']) exact.add(`${piece[1]}${x}${piece[3]}`);
  if (base.startsWith('O-O')) exact.add(base.replace(/O/g, '0'));
  return { exact: [...exact], anyCase: [uci, `${uci.slice(0, 2)}-${uci.slice(2)}`] };
}

/** Figurines read as SAN's letters: ♗xc6 is Bxc6, and a pawn's ♙e4 is e4. */
const FIGURINES: Record<string, string> = { '♔': 'K', '♚': 'K', '♕': 'Q', '♛': 'Q', '♖': 'R', '♜': 'R', '♗': 'B', '♝': 'B', '♘': 'N', '♞': 'N', '♙': '', '♟': '' };
export const lettersForFigurines = (text: string): string => text.replace(/[♔♕♖♗♘♙♚♛♜♝♞♟]/g, (f) => FIGURINES[f] ?? f);

export const SAN_PIECES: Record<string, string> = { K: 'king', Q: 'queen', R: 'rook', B: 'bishop', N: 'knight' };

/** The pieces' names, as patterns: in English, and in German, the language typed questions were tried in besides it. */
const NAMES: Record<string, string> = { king: 'kings?|könig', queen: 'queens?|dame', rook: 'rooks?|turm', bishop: 'bishops?|läufer', knight: 'knights?|springer', pawn: 'pawns?|bauern?' };
const ANY_PIECE = Object.values(NAMES).join('|');
const roleOf = (word: string): string => Object.keys(NAMES).find((role) => new RegExp(`^(?:${NAMES[role]})$`, 'i').test(word)) ?? word;

/** Words that put one move in place of another. */
const RATHER = /\b(instead|better|best(?! (?:answer|reply|move for))|stronger|should|could|try|play|what if|how about|consider|rather|would have|let|bring|compare|compared|cleaner|sounder|the key|needs? to|missed|passes up|lieber|stattdessen|besser|zieh\w*|spiel\w*|gehört|kannst|könnte\w*)\b/i;
/** What comes before a square that is somewhere to go. */
const GOING = /\b(to|on|onto|into|toward|towards|is|play|played|with|just|try|nach|auf|wäre|ist)\s+(?:the )?$/i;
/** What comes before a square that is a place, and not a pawn's push to it. */
const PLACE = /\b(on|at|to|from|of|in|into|onto|off|via|over|near|across|behind|between|through|reach\w*|squares?|guard\w*|defend\w*|attack\w*|cover\w*|control\w*|hits?|eye\w*|targets?|leav\w+|left|pawns?|a|or|[a-h][1-8](?:,| and| or)|auf|nach|von|deckt|greift)\s+(?:the )?$/i;
/** Taking something, as the side that could do it. */
const TAKES = /\b(take|took|taken|taking|won|capture|captured|capturing|grab|grabbing|win|snap|recapture|trade(?! of)|trading|schl[aä]g\w*|nimm|nehmen)\b/i;
const THEIRS = /\b(white|black|their|opponent|enemy|weiß\w*|schwarz\w*|gegner\w*)(?:[’']s)?\s+(?:\w+[- ]){0,2}$/i;

/** A move as it may be written in the brief. */
const SAN = /(?:[KQRBN][a-h]?[1-8]?x?|[a-h]x)?[a-h][1-8](?:=[QRBN])?[+#]?|O-O(?:-O)?[+#]?/g;
const bare = (san: string): string => san.replace(/[+#]/g, '');

/** A piece a sentence names: whose it is, and the square it stands on where the sentence says so and the board agrees. */
interface Said {
  role: string;
  at?: string;
  index: number;
  theirs: boolean;
}

/** What the brief shows, to tell what the Coach may say from what it keeps back. */
interface Shown {
  /** The squares a piece stands on, as "knight c3": now, after the Player's move and after each reply. */
  stands: Set<string>;
  /** The opponent's squares now. */
  theirs: Set<string>;
  /** Every move the brief's own words name, whoever plays it. */
  moves: string[];
  /** Where the Player's move and the replies go. */
  squares: Set<string>;
  playedTo?: string;
  replies: string[];
}

function shownBy(brief: Brief): Shown {
  const now = piecesOf(brief.fen);
  const side = turnOf(brief.fen);
  const played = brief.move && playUci(brief.fen, brief.move.uci);
  const replies = brief.replies ?? [];
  const later = played ? [played.fenAfter, ...replies.flatMap((r) => playUci(played.fenAfter, r.uci)?.fenAfter ?? [])].flatMap(piecesOf) : [];
  const playedTo = brief.move?.uci.slice(2, 4);
  return {
    stands: new Set([...now, ...later].map((p) => `${p.role} ${p.square}`)),
    theirs: new Set(now.filter((p) => p.color !== side).map((p) => p.square)),
    moves: JSON.stringify([brief.move, brief.replies, brief.threat, brief.shown, brief.board]).match(SAN) ?? [],
    squares: new Set([...(playedTo ? [playedTo] : []), ...replies.map((r) => r.uci.slice(2, 4))]),
    ...(playedTo ? { playedTo } : {}),
    replies: replies.map((r) => r.san),
  };
}

/** The move kept back, as the sentences are searched for it. */
interface Kept {
  san: string;
  from: string;
  to: string;
  mover: string;
  /** The piece it takes. */
  taken?: string;
  /** Its spellings, except a pawn's push, which is its square alone. */
  exact: string[];
}

function keptMove(brief: Brief, uci: string): Kept | undefined {
  const move = playUci(brief.fen, uci);
  if (!move) return undefined;
  const { san } = move;
  const [from, to] = [uci.slice(0, 2), uci.slice(2, 4)];
  const taken = san.startsWith('O') ? undefined : piecesOf(brief.fen).find((p) => p.square === to)?.role ?? (san.includes('x') ? 'pawn' : undefined);
  return { san, from, to, mover: san.startsWith('O') ? 'king' : SAN_PIECES[san[0] ?? ''] ?? 'pawn', ...(taken ? { taken } : {}), exact: spellings(san, uci).exact.filter((s) => !SQUARE.test(s)) };
}

function piecesSaid(s: string, shown: Shown): Said[] {
  return [...s.matchAll(new RegExp(`\\b(?:[a-h]-)?(${ANY_PIECE})\\b(?:,? (?:now )?(?:on|at|auf) (?:the )?([a-h][1-8])\\b)?`, 'gi'))].map((m) => {
    const role = roleOf(m[1]!);
    return { role, ...(m[2] && shown.stands.has(`${role} ${m[2]}`) ? { at: m[2] } : {}), index: m.index, theirs: THEIRS.test(s.slice(0, m.index)) || Boolean(m[2] && shown.theirs.has(m[2])) };
  });
}

/** Where `s` has `square` as a word of its own. */
const placesOf = (s: string, square: string): number[] => [...s.matchAll(new RegExp(`(?<![A-Za-z0-9-])${square}(?![A-Za-z0-9])`, 'gi'))].map((m) => m.index);

/** As its two squares ("g1-f3", "Ng1 to f3"), or a pawn's push with its check ("g5+"). */
function asSquares(text: string, k: Kept, shown: Shown): boolean {
  if (/^[a-h][1-8][+#]$/.test(k.san) && text.includes(k.san) && !shown.moves.includes(k.san)) return true;
  return new RegExp(`(?<![a-z0-9])[A-Z]?${k.from}\\s?(?:[-–x]|to)?\\s?${k.to}(?![a-z0-9])`, 'i').test(text);
}

/**
 * In notation. Both sides can have an Nxe4: a move that has the name of one the brief lists counts only
 * with a check the other hasn't, or beside a word that puts it in place of the move played. In another
 * language the piece's letter can be any ("Sf3").
 */
function inNotation(s: string, k: Kept, shown: Shown, english: boolean): boolean {
  if (k.san.startsWith('O-O') && /\bcastl(e|es|ing)\b|\brochier|\brochade/i.test(s) && !/\b(before you can|right to) castl/i.test(s)) return true;
  const names = [...k.exact.map(escapeRegExp), ...(!english && k.mover !== 'pawn' ? [`[A-Z][a-h1-8]?[x:]?${k.to}`] : [])];
  if (!names.length) return false;
  return [...s.matchAll(new RegExp(`(?<![A-Za-z0-9])(?:${names.join('|')})(?![A-Za-z0-9])`, 'g'))].some(({ 0: w, index }) => {
    if (!k.exact.includes(w)) return !shown.moves.some((m) => bare(m) === w);
    const whole = w + (/^[+#]/.exec(s.slice(index + w.length))?.[0] ?? '');
    const same = shown.moves.filter((m) => bare(m) === w || bare(m) === bare(k.san));
    return !same.length || (whole === k.san && !same.includes(whole)) || (RATHER.test(s) && index > 0);
  });
}

/** As the piece and the square it goes to ("your knight could go to f3"), or a pawn's push by its square ("e5 is stronger"). */
function asPieceAndSquare(s: string, k: Kept, said: readonly Said[], shown: Shown): boolean {
  const rather = RATHER.test(s);
  if (shown.squares.has(k.to) && !rather) return false;
  const mine = said.some((p) => p.role === k.mover && !p.theirs && (!p.at || p.at === k.from));
  return placesOf(s, k.to).some((index) => {
    const before = s.slice(0, index);
    if (k.mover === 'pawn' && !k.taken && !PLACE.test(before)) return true;
    // "The knight on c3" and "the h7 pawn" are where they stand.
    if (/^[- ](?:pawn|bauer)/i.test(s.slice(index + 2))) return false;
    if (new RegExp(`\\b(?:${ANY_PIECE}),? (?:now )?(?:on|at|auf) (?:the )?$`, 'i').test(before) && said.some((p) => p.at === k.to)) return false;
    return (GOING.test(before) || !before.trim()) && (mine || (k.mover === 'pawn' && rather));
  });
}

/** By what it takes ("you could have won the knight on g5"). "A chance to win a knight" is what the app itself says. */
function asCapture(s: string, text: string, k: Kept, said: readonly Said[], shown: Shown): boolean {
  if (!k.taken) return false;
  // "Your rook is beside the f7 pawn. Which pawn can your rook take?"
  if (text.includes(k.to) && new RegExp(`\\b(?:can|could) your (?:[\\w-]+[ -])?(?:${NAMES[k.mover]}) (?:take|capture|win)\\b`, 'i').test(s)) return true;
  // "Your queen stands beside White's bishop on d2. That bishop was the piece you could have won."
  if (text.includes(k.to) && new RegExp(`\\b(?:${NAMES[k.taken]}) (?:was|is) (?:the (?:piece|one) )?you could have (?:won|taken|captured)\\b`, 'i').test(s)) return true;
  // "It stands next to White's knight on e4 and can take it."
  if (said.some((p) => p.role === k.taken && p.at === k.to && p.theirs && /^.{0,40}\b(?:and can (?:take|capture|win) it|schlagen)\b/i.test(s.slice(p.index)))) return true;
  const verb = TAKES.exec(s);
  if (!verb || /\b(be|been|is|are|was|get|gets|got)\s+$/i.test(s.slice(0, verb.index))) return false;
  const before = s.slice(0, verb.index);
  const by = said.filter((p) => p.index < verb.index).at(-1);
  if (by?.theirs || shown.replies.some((san) => before.includes(san)) || /\b(white|black)\s+(?:can|could|to|is|has|then|simply|just|would|will)\b/i.test(before)) return false;
  const object = said.find((p) => p.index > verb.index && p.index < verb.index + 45 && p.role === k.taken);
  if (!object || /\b(your|an?|two)\b/i.test(s.slice(verb.index, object.index)) || /\b(back|again|zurück)\b/i.test(s.slice(verb.index, object.index + 25))) return false;
  const rather = RATHER.test(s);
  if (k.to === shown.playedTo && !rather) return false;
  return object.at === k.to || (!object.at && (rather || verb.index === 0 || /^simply\b|\b(can|chance)\b/i.test(s)));
}

/**
 * By the piece that should have moved ("what if your knight …", "it was your king that should have stepped
 * forward"). Where the Player moved that piece, naming it says nothing new.
 */
function asPiece(s: string, previous: string, k: Kept, said: readonly Said[], playedFrom: string | undefined): boolean {
  if (playedFrom === k.from) return false;
  const piece = `(?:${NAMES[k.mover]})\\b`;
  const one = `(?:[\\w-]+[ -])?${piece}`;
  const has = (pattern: string, words = s) => new RegExp(pattern, 'i').test(words);
  if (/^(?:(?:it|he|she) should|(?:bring|move|slide) (?:it|her|him))\b/i.test(s) && has(`\\b(?:your|the) ${one}`, previous)) return true;
  if (!said.some((p) => p.role === k.mover && !p.theirs && (!p.at || p.at === k.from))) return false;
  return (
    has(`\\b${piece}[^.;?]{0,80}\\b(?:should have|needed to)\\b`) ||
    // "Ask yourself which part of the board your king should cut off" is a question, not the move.
    (!/\?|\b(which|what|where|how|whether)\b/i.test(s) && has(`\\b${piece}[^.;]{0,80}\\b(?:should|belongs)\\b|\\bshould\\b[^.,;]{0,30}\\b${piece}`)) ||
    has(`\\byour ${one} (?:can|could)\\b[^.;?]*\\b(?:better|stronger|instead)\\b`) ||
    has(`\\b(?:what if|how about|instead,?) (?:your|the|my) ${one}`) ||
    has(`^(?:bring|let|move|walk|use|slide|push|put|swing|advance|retreat|develop|tuck|better (?:was|is|would)[^.;?]{0,20}) (?:(?:your|the|that) ${one}|the (?:one|piece) on ${k.from}\\b)`) ||
    has(`ing (?:your|the) ${one}[^.;?]*\\b(?:better|stronger|more)\\b`) ||
    (k.mover === 'pawn' && has(`\\b(?:offer|sacrifice) (?:your|the) ${k.from[0]}-pawn\\b`))
  );
}

/**
 * The move of `kept` that `text` gives away, or undefined. Unlike a Hint, these words may name other
 * moves and speak of the position after the Player's move, so each check leaves out what the brief
 * itself says: its moves, where its pieces stand, and what the opponent takes. A move the Player asked
 * about is in the brief (`candidates`), so the Coach may answer about it.
 */
export function givenAway(text: string, brief: Brief, kept: readonly string[]): string | undefined {
  // "…b6" and "12... Nf6" read as the move alone.
  const plain = lettersForFigurines(text).replace(/(?:\d+\s*)?(?:\.\.\.|…)\s*(?=[a-hKQRBNO0])/g, '');
  const sentences = plain.split(/(?<=[.!?;:])\s+/);
  const english = /\b(the|your|you|it)\b/i.test(plain);
  const shown = shownBy(brief);
  for (const uci of new Set(kept)) {
    const k = uci === brief.move?.uci || brief.candidates.some((c) => c.uci === uci) ? undefined : keptMove(brief, uci);
    if (!k) continue;
    if (asSquares(plain, k, shown)) return k.san;
    for (const [i, s] of sentences.entries()) {
      const said = piecesSaid(s, shown);
      if (inNotation(s, k, shown, english) || asPieceAndSquare(s, k, said, shown) || asCapture(s, plain, k, said, shown) || asPiece(s, sentences[i - 1] ?? '', k, said, brief.move?.uci.slice(0, 2))) return k.san;
    }
  }
  return undefined;
}
