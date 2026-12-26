// Whether a Coach's words give away the move the Player may still find, after a Lesson move
// that isn't the Lesson's or after a Blunder in a game. What was measured: docs/research/kept-back-words.md.
import { uciToSan } from '../chess.ts';
import type { Brief } from './brief.ts';

const SQUARE = /^[a-h][1-8]$/;

const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\=-]/g, '\\$&');

/** How a move may be written: its SAN with or without x, = and + or #, or the piece and square alone. */
function spellings(san: string): string[] {
  const base = san.replace(/[+#!?]+$/, '');
  const exact = new Set([base, base.replace('x', ''), base.replace('=', ''), base.replace('x', '').replace('=', '')]);
  // A piece move without the letter or number that tells two pieces apart: Rd1 for Rdd1.
  const piece = /^([KQRBN])[a-h]?[1-8]?(x?)([a-h][1-8])$/.exec(base);
  if (piece) for (const x of ['', 'x']) exact.add(`${piece[1]}${x}${piece[3]}`);
  if (base.startsWith('O-O')) exact.add(base.replace(/O/g, '0'));
  return [...exact];
}

/** Figurines read as SAN's letters: ♗xc6 is Bxc6, and a pawn's ♙e4 is e4. */
const FIGURINES: Record<string, string> = { '♔': 'K', '♚': 'K', '♕': 'Q', '♛': 'Q', '♖': 'R', '♜': 'R', '♗': 'B', '♝': 'B', '♘': 'N', '♞': 'N', '♙': '', '♟': '' };
const lettersForFigurines = (text: string): string => text.replace(/[♔♕♖♗♘♙♚♛♜♝♞♟]/g, (f) => FIGURINES[f] ?? f);

/** Words that put one move in place of another. */
const RATHER = /\b(instead|better|best(?! (?:answer|reply|move for))|stronger|should|could|try|plays?|put|what if|how about|consider|rather|would have|let|bring|compare|compared|cleaner|sounder|the key|needs? to|missed|passes up)\b/i;

/** A move as it may be written in the brief. */
const SAN = /(?:[KQRBN][a-h]?[1-8]?x?|[a-h]x)?[a-h][1-8](?:=[QRBN])?[+#]?|O-O(?:-O)?[+#]?/g;
const bare = (san: string): string => san.replace(/[+#]/g, '');

/** The move kept back, as the text is searched for it. */
interface Kept {
  san: string;
  from: string;
  to: string;
  pawn: boolean;
  /** Its spellings, except a pawn's push, which is its square alone. */
  exact: string[];
}

function keptMove(brief: Brief, uci: string): Kept | undefined {
  const san = uciToSan(brief.fen, uci);
  return san ? { san, from: uci.slice(0, 2), to: uci.slice(2, 4), pawn: /^[a-h]/.test(san), exact: spellings(san).filter((s) => !SQUARE.test(s)) } : undefined;
}

/** As its two squares ("g1-f3", "Ng1 to f3"). */
function asSquares(text: string, k: Kept): boolean {
  return new RegExp(`(?<![a-z0-9])[A-Z]?${k.from}\\s?(?:[-–x]|to)?\\s?${k.to}(?![a-z0-9])`, 'i').test(text);
}

/** A pawn's push is its square alone, which most often is a place: only beside a word that puts it in place of the move played, or with its check ("g5+"). Not where the Player's move or a best answer goes. */
function asPush(s: string, k: Kept, brief: Brief): boolean {
  if (!SQUARE.test(bare(k.san)) || [brief.move, ...(brief.replies ?? [])].some((m) => m?.uci.slice(2, 4) === k.to)) return false;
  return (k.san !== k.to && s.includes(k.san)) || (RATHER.test(s) && new RegExp(`(?<![A-Za-z0-9-])${k.to}(?![A-Za-z0-9])`).test(s));
}

/**
 * In notation. Both sides can have an Nxe4: a move that has the name of one the brief lists counts only
 * with a check the other hasn't, or beside a word that puts it in place of the move played. In another
 * language the piece's letter can be any ("Sf3").
 */
function inNotation(s: string, k: Kept, shown: readonly string[], english: boolean): boolean {
  if (k.san.startsWith('O-O') && /\bcastl(e|es|ing)\b/i.test(s) && !/\b(before you can|right to) castl/i.test(s)) return true;
  const names = [...k.exact.map(escapeRegExp), ...(!english && !k.pawn ? [`[A-Z][a-h1-8]?[x:]?${k.to}`] : [])];
  if (!names.length) return false;
  return [...s.matchAll(new RegExp(`(?<![A-Za-z0-9])(?:${names.join('|')})(?![A-Za-z0-9])`, 'g'))].some(({ 0: w, index }) => {
    if (!k.exact.includes(w)) return !shown.some((m) => bare(m) === w);
    const whole = w + (/^[+#]/.exec(s.slice(index + w.length))?.[0] ?? '');
    const same = shown.filter((m) => bare(m) === w || bare(m) === bare(k.san));
    return !same.length || (whole === k.san && !same.includes(whole)) || (RATHER.test(s) && index > 0);
  });
}

/**
 * The move of `kept` that `text` names, or undefined. A move told in other words ("win the knight on g5")
 * goes through: a check for those stopped only true answers. A move the Player asked about is in the brief
 * (`candidates`), so the Coach may answer about it.
 */
export function givenAway(text: string, brief: Brief, kept: readonly string[]): string | undefined {
  // "…b6" and "12... Nf6" read as the move alone.
  const plain = lettersForFigurines(text).replace(/(?:\d+\s*)?(?:\.\.\.|…)\s*(?=[a-hKQRBNO0])/g, '');
  const sentences = plain.split(/(?<=[.!?;:])\s+/);
  const english = /\b(the|your|you|it)\b/i.test(plain);
  const shown = JSON.stringify([brief.move, brief.replies, brief.threat, brief.shown]).match(SAN) ?? [];
  for (const uci of new Set(kept)) {
    const k = uci === brief.move?.uci || brief.candidates.some((c) => c.asked && c.uci === uci) ? undefined : keptMove(brief, uci);
    if (!k) continue;
    if (asSquares(plain, k) || sentences.some((s) => inNotation(s, k, shown, english) || asPush(s, k, brief))) return k.san;
  }
  return undefined;
}
