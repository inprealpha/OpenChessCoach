// The Coach's words said aloud, with each move played on the board when it is heard.
// Only with a voice on this device: the others send the text to a company, and games stay here.
import type { PlayedMove } from '@chess-coach/shared/chess';
import { voiceHere, type SaidSentence } from './read-aloud.ts';
import { moveSeen } from './slide.ts';

const speech = globalThis.speechSynthesis as SpeechSynthesis | undefined;
let voice = $state.raw<SpeechSynthesisVoice | undefined>();
const lookForVoice = (): void => { voice = voiceHere(speech?.getVoices() ?? []); };
// Most browsers only have their voices a moment after they are asked.
speech?.addEventListener?.('voiceschanged', lookForVoice);
lookForVoice();

/** Measured on 60 of the Coach's texts, with the voices of a Mac, Windows and Linux. */
const LETTERS_A_SECOND = 14;

export interface Heard { fen: string; lastMove?: PlayedMove }

export class Listening {
  /** What the board shows while the Coach talks. Nothing: the screen's own position. */
  board = $state.raw<Heard | undefined>();
  on = $state(false);
  /** The device has a voice, and it didn't speak: no sound to play it on, for example. */
  failed = $state(false);
  /** Counts the starts and stops, so that what an earlier one still had to do is dropped. */
  #turn = 0;

  get possible(): boolean {
    return !!voice;
  }

  async start(sentences: readonly SaidSentence[], from: Heard): Promise<void> {
    if (!speech || !voice) return;
    this.stop();
    const turn = this.#turn;
    this.on = true;
    this.board = from;
    for (const sentence of sentences) {
      const heard = await this.#say(sentence, turn);
      if (turn !== this.#turn) return;
      if (!heard) {
        this.stop();
        this.failed = true;
        return;
      }
    }
    // The last move is looked at before the board goes back.
    await new Promise((seen) => setTimeout(seen, 1500));
    if (turn === this.#turn) this.stop();
  }

  stop(): void {
    this.#turn++;
    if (this.on) speech?.cancel();
    this.on = false;
    this.failed = false;
    this.board = undefined;
  }

  /** Whether it was said to its end. */
  #say({ say, moves }: SaidSentence, turn: number): Promise<boolean> {
    return new Promise((done) => {
      const words = new SpeechSynthesisUtterance(say);
      words.voice = voice!;
      words.lang = voice!.lang;
      const waiting = [...moves];
      const upTo = (letter: number): void => {
        if (turn !== this.#turn) return;
        while (waiting.length && waiting[0]!.at <= letter) void this.#play(waiting.shift()!.move, turn);
      };
      // Some voices don't say which word they are at: then the moves come at the pace of ordinary speech.
      let clock: ReturnType<typeof setTimeout>[] = [];
      const stopClock = (): void => { clock.forEach(clearTimeout); clock = []; };
      words.onstart = () => { clock = moves.map(({ at }) => setTimeout(() => upTo(at), (at / LETTERS_A_SECOND) * 1000)); };
      words.onboundary = (e) => { stopClock(); upTo(e.charIndex); };
      words.onend = () => { stopClock(); upTo(Infinity); done(true); };
      words.onerror = () => { stopClock(); done(false); };
      speech!.speak(words);
    });
  }

  /** The move on the board, from the position it is made in: where that isn't the one shown, it shows first. */
  async #play(move: PlayedMove, turn: number): Promise<void> {
    if (this.board?.fen === move.fenAfter) return;
    if (this.board?.fen !== move.fenBefore) {
      this.board = { fen: move.fenBefore };
      await moveSeen();
      if (turn !== this.#turn || (this.board as Heard | undefined)?.fen !== move.fenBefore) return;
    }
    this.board = { fen: move.fenAfter, lastMove: move };
  }
}
