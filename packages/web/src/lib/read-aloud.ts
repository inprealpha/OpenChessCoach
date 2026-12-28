// The Coach's text as it is said: moves in words ("knight to f5, check"), and beside each part the
// move it names, for the board to play when it is heard.
import { legalMoves, piecesOf, playSan, playUci, SAN_IN_TEXT, turnOf, type PlayedMove, type Side } from '@chess-coach/shared/chess';

const ROLE: Record<string, string> = { K: 'king', Q: 'queen', R: 'rook', B: 'bishop', N: 'knight' };
const ROLES = 'king|queen|rook|bishop|knight|pawn';
const SAN = new RegExp(SAN_IN_TEXT.source, 'g');

/** A Mac lists its joke voices ("Bad News", "Bubbles") beside these, all as English. */
const PLAIN = /^(?:Samantha|Alex|Daniel|Karen|Moira|Tessa|Rishi|Microsoft|English|Google)\b/;

/** An English voice that speaks on this device: the Player's own choice, else one known to speak plainly. */
export function voiceHere(voices: readonly SpeechSynthesisVoice[]): SpeechSynthesisVoice | undefined {
  const here = voices.filter((v) => v.localService && /^en\b/i.test(v.lang.replace('_', '-')));
  // An iPhone calls every voice the default.
  const chosen = here.filter((v) => v.default);
  if (chosen.length === 1) return chosen[0];
  const plain = here.filter((v) => PLAIN.test(v.name));
  return plain.find((v) => /US/i.test(v.lang)) ?? plain[0];
}

/** Notation in words. A square alone stays: "your pawn on f6", "a6 was better". */
export function inSpeech(text: string): string {
  const said = text
    // Move numbers and dots: "14. Nxd5", "...Rd8". Not the end of a sentence: "on g4. a6 was better".
    .replace(/(?:(?<!\w)\d+(?:\.+|…)\s*|\.{3}|…)(?=[KQRBNOa-h])/g, '')
    .replace(new RegExp(`${SAN_IN_TEXT.source}([+#]?)[!?]*`, 'g'), (_, san: string, mark: string, at: number, all: string) => {
      const rest = all.slice(at + san.length + mark.length);
      let words: string;
      if (/^[O0]-/.test(san)) words = `castling ${san.length > 3 ? 'queenside' : 'kingside'}`;
      else {
        const [, piece, from, takes, to, becomes] = /^([KQRBN]?)([a-h]?[1-8]?)(x?)([a-h][1-8])(?:=?([QRBN]))?$/.exec(san)!;
        const who = piece ? `${ROLE[piece]}${from ? ` from ${from}` : ''}` : takes ? `${from}-pawn` : '';
        words = who ? `${who} ${takes ? 'takes' : 'to'} ${to}` : to!;
        if (becomes) words += `, becoming a ${ROLE[becomes]}`;
      }
      // Where the Coach says it is check anyway, once is enough.
      if (!mark || /^[^.;]*\bcheck/.test(rest)) return words;
      return words + (mark === '#' ? ', checkmate' : /^\s*(?:[.,;:]|$)/.test(rest) ? ', check' : ' with check');
    });
  return said.replace(/(^|[.!?]\s+)([a-z])(?![1-8])/g, (_, before: string, letter: string) => before + letter.toUpperCase());
}

/** What the text is about: the move played from `fen`, what follows it by the Engine, and the Engine's best line instead. */
export interface AboutMove { fen: string; uci: string; replies: readonly string[]; best: readonly string[]; side: Side }

/** One sentence to say, and the moves in it, each with the letter of `say` at which it is named. */
export interface SaidSentence { say: string; moves: { at: number; move: PlayedMove }[] }

const SENTENCES = /(?<=[.!?])\s+(?=[A-Z.…]|[a-h][1-8x])/;
// A new part where another thing happens: "…, and your pawn takes back", "after d3 | the e6 pawn takes it".
const PARTS = /(?<=[.,;:])\s+|\s+(?=(?:and|but|so|then|if|while|because|since|where|before|which)\s)|(?<=\b(?:[Aa]fter|[Oo]nce|[Ii]f) (?:[KQRBN]?[a-h]?[1-8]?x?[a-h][1-8]|O-O(?:-O)?)[+#]?)\s+(?=(?:the|your|White|Black|you)\b)/;
const TAKES = /\b(?:takes?|grabs?|captures?|trades?|taking)\b/;
const GOES = /\b(?:goes|go|jumps?|slips?|steps?|plays?|comes|moves?|bring|drops?|slides?|retreats?)\b/;
/** Said of a move that doesn't happen, or not yet. */
const NOT_NOW = /\b(?:can[’']t|cannot|couldn[’']t|no longer|didn[’']t|not|without|instead of|stops?|keeps?|was guarding|has to leave)\b/;

/**
 * The text as sentences to say. A move is given only where the words leave one choice, or the
 * Engine's line decides between several: a wrong move on the board is worse than none.
 */
export function readAloud(text: string, about: AboutMove): SaidSentence[] {
  const played = playUci(about.fen, about.uci);
  if (!played) return [{ say: inSpeech(text), moves: [] }];
  /** The moves on the board now, from `about.fen`. */
  let line: PlayedMove[] = [];
  let known: readonly string[] = [about.uci, ...about.replies];
  const fenAfter = (moves: readonly PlayedMove[]) => moves.at(-1)?.fenAfter ?? about.fen;
  /** Where the next move may start: from here, back along this line, after the move played, before it. */
  const places = (): PlayedMove[][] => [line, ...line.map((_, i) => line.slice(0, line.length - 1 - i)), [played], []];

  return text.split(SENTENCES).map((sentence) => {
    const better = /\b(?:was|were) (?:\w+ )?(?:better|best)\b/.test(sentence);
    const moves: SaidSentence['moves'] = [];
    const say = inSpeech(sentence);
    let read = 0;
    sentence.split(PARTS).filter(Boolean).forEach((part, i) => {
      const start = read = sentence.indexOf(part, read);
      const found = better && !i ? betterMove(part) : NOT_NOW.test(part) ? [] : named(part) ?? told(part, better);
      for (const { from, move, at } of found) {
        line = [...from, move];
        moves.push({ at: say.length - inSpeech(sentence.slice(start + at)).length, move });
      }
    });
    return { say, moves };
  });

  interface Found { from: PlayedMove[]; move: PlayedMove; at: number }

  /** "Bxf3 was better": from the position where the Player decided. */
  function betterMove(part: string): Found[] {
    const san = [...part.matchAll(SAN)][0];
    const move = san && playSan(about.fen, san[1]!);
    if (!move) return [];
    known = about.best;
    return [{ from: [], move, at: san.index }];
  }

  /** Moves in notation. A square alone is a move only where the words before it say so: "White plays e4", not "attacks e5". */
  function named(part: string): Found[] | undefined {
    const sans = [...part.matchAll(SAN)].filter((m) => !/^[a-h][1-8]$/.test(m[1]!)
      || /(?:^|\b(?:plays?|after|then|if|before|answers?|with)|\.{3}|…)$/i.test(part.slice(0, m.index).trimEnd()));
    if (!sans.length) return;
    let here = line;
    return sans.flatMap((m) => {
      for (const from of [here, ...places()]) {
        const move = playSan(fenAfter(from), m[1]!);
        if (!move) continue;
        here = [...from, move];
        return [{ from, move, at: m.index }];
      }
      return [];
    });
  }

  /** A move in words: "the e6 pawn simply takes it", "if your king takes back", "the king steps to b8". */
  function told(part: string, better: boolean): Found[] {
    if (/\bcastled?\b/.test(part) && played!.san.startsWith('O-O')) return [{ from: [], move: played!, at: part.search(/\bcastle/) }];
    const takes = TAKES.exec(part);
    const verb = takes ?? GOES.exec(part);
    if (!verb) return [];
    const it = /^(?:(?:and|but|so|then|now|because) )*it\b/i.test(part);
    // After the better move "it" is that move once more.
    if (it && better) return [];
    const [before, after] = [part.slice(0, verb.index), part.slice(verb.index)];
    const side: Side | undefined = /\byou(?:r)?\b/i.test(before) ? about.side : /\bBlack\b/.test(before) ? 'black' : /\bWhite\b/.test(before) ? 'white' : undefined;
    const mover = before.match(new RegExp(`\\b(?:${ROLES})\\b`, 'g'))?.at(-1);
    const from = /\b[a-h][1-8]\b/.exec(before)?.[0] ?? /\b([a-h])-pawn/.exec(before)?.[1];
    const to = /\b[a-h][1-8]\b/.exec(after)?.[0];
    const [, file, piece] = /with the (?:([a-h])-)?(\w+)/.exec(after) ?? [];
    const taken = new RegExp(`\\b(${ROLES})s?\\b`).exec(after.replace(/with the .*/, ''))?.[1];
    const back = /\b(?:back|recaptures?)\b/.test(after);
    const yours = /\b(?:yours|White[’']s|Black[’']s)[.,]?$/.test(after);
    const passing = /\ben passant\b/.test(after);
    const pointed = /\b(?:it|there|her|him)\b/.test(after);
    if (!takes && !to) return [];
    for (const place of places()) {
      const fen = fenAfter(place);
      if (side && turnOf(fen) !== side) continue;
      const pieces = new Map(piecesOf(fen).map((p) => [p.square as string, p.role as string]));
      const last = place.at(-1);
      const lastTaken = last && piecesOf(last.fenBefore).find((p) => p.square === last.uci.slice(2, 4))?.role;
      const next = known[place.length];
      const fits = legalMoves(fen).filter((uci) => {
        const [f, t] = [uci.slice(0, 2), uci.slice(2, 4)];
        const [role, on] = [pieces.get(f), pieces.get(t)];
        const aside = role === 'pawn' && !on && f[0] !== t[0];
        if ((piece ?? mover) && role !== (piece ?? mover)) return false;
        if ((file ?? from) && !f.startsWith((file ?? from)!)) return false;
        if (passing) return aside;
        if (!!takes !== (!!on || aside) || (to && t !== to)) return false;
        if (back && t !== last?.uci.slice(2, 4)) return false;
        if (taken && on && on !== taken) return false;
        if (yours && !taken && on !== mover && on !== lastTaken) return false;
        return !!(to || taken || back || yours) || (pointed && uci === next);
      });
      const inLine = fits.find((uci) => known.includes(uci));
      // Taken without its square: true of the board as it stands, or of a move in the Engine's line.
      if (!to && place !== line && !inLine) continue;
      const uci = fits.length === 1 && (!it || inLine) ? fits[0] : inLine;
      if (uci) return [{ from: place, move: playUci(fen, uci)!, at: verb.index }];
    }
    return [];
  }
}
