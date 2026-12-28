import { INITIAL_FEN, playLine, playSan } from '@chess-coach/shared/chess';
import { describe, expect, it } from 'vitest';
import { inSpeech, readAloud, voiceHere } from '../src/lib/read-aloud.ts';

/** From moves in notation: the position after `history`, then `played`, what follows it and the best line instead. */
function heard(text: string, history: string, played: string, replies: string, best: string, side: 'white' | 'black') {
  const line = (fen: string, sans: string) => sans.split(' ').filter(Boolean).map((san) => {
    const move = playSan(fen, san)!;
    fen = move.fenAfter;
    return move.uci;
  });
  const fen = playLine(INITIAL_FEN, line(INITIAL_FEN, history)).at(-1)!.fenAfter;
  const move = playSan(fen, played)!;
  // Each move in brackets, where the board plays it.
  return readAloud(text, { fen, uci: move.uci, side, replies: line(move.fenAfter, replies), best: line(fen, best) })
    .map(({ say, moves }) => moves.reduceRight((words, m) => `${words.slice(0, m.at)}[${m.move.san}]${words.slice(m.at)}`, say)).join(' ');
}
const trap = (text: string) => heard(text, 'e4 d5 Nc3 d4 Nb5 c5 Nf3 Nc6 Bc4', 'Bg4', 'Bxf7+ Kxf7 Ng5+ Ke8 Qxg4', 'a6 Na3 Nf6', 'black');

describe('the Coach’s words as they are said', () => {
  it('says notation in words', () => {
    expect(inSpeech('After 14... Nbd7, exd8=Q+ wins, and O-O-O?? loses.')).toBe('After knight from b to d7, e-pawn takes d8, becoming a queen with check wins, and castling queenside loses.');
    expect(inSpeech('If it takes, Qxc2# is checkmate.')).toBe('If it takes, queen takes c2 is checkmate.');
    // The end of a sentence isn't a move number.
    expect(inSpeech('It hits the bishop on g4. a6 was better.')).toBe('It hits the bishop on g4. a6 was better.');
  });

  it('plays each move at its word, also one that is only told', () => {
    expect(trap('White plays Bxf7+, and if your king takes back, Ng5+ checks you and opens the queen’s path to your loose bishop on g4. a6 was better: it attacks the knight on b5, and Bxf7+ then just loses a bishop for a pawn.'))
      .toBe('White plays [Bxf7+]bishop takes f7, and if your king [Kxf7]takes back, [Ng5+]knight to g5 checks you and opens the queen’s path to your loose bishop on g4. [a6]a6 was better: it attacks the knight on b5, and [Bxf7+]bishop takes f7 with check then just loses a bishop for a pawn.');
  });

  it('shows nothing where a square is only a place, a move can’t happen, or the words fit several', () => {
    expect(trap('Your bishop left c8 and attacks f3. Your king can’t take on f7. A pawn moves.')).not.toContain('[');
    expect(trap('White takes the pawn.')).toBe('White [Bxf7+]takes the pawn.');
    expect(heard('White takes the pawn.', 'e4 d5 Nc3 Nf6', 'e5', '', '', 'white')).toBe('White takes the pawn.');
  });
});

it('speaks only with a voice on this device, and not a Mac’s joke voices', () => {
  const v = (name: string, localService = true, lang = 'en-US', isDefault = false) => ({ name, lang, localService, default: isDefault, voiceURI: name });
  expect(voiceHere([v('Google US English', false), v('Microsoft Aria Online (Natural)', false, 'en-US', true)])).toBeUndefined();
  expect(voiceHere([v('Bad News'), v('Samantha')])?.name).toBe('Samantha');
  expect(voiceHere([v('Samantha'), v('Daniel', true, 'en-GB', true)])?.name).toBe('Daniel');
  // As an iPhone lists them.
  expect(voiceHere([v('Albert', true, 'en-US', true), v('Daniel', true, 'en-GB', true), v('Samantha', true, 'en-US', true)])?.name).toBe('Samantha');
  expect(voiceHere([v('Thomas', true, 'fr-FR', true)])).toBeUndefined();
});
