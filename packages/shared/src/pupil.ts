// The pupil: a beginner that does exactly what the Player tells it, in the Player's own words, and shows where that helps and
// where it goes wrong. It asks whether what somebody believes about chess is true, and when not, instead of what they are weak at.
import type { AnsweredMove } from './protocol.ts';

/** So often the Player puts right what went wrong. Then the pupil has learnt it: with no end in sight, simulated players left in the middle. */
export const PUT_RIGHT = 3;

/** One of the pupil's turns, in a position from a real game. */
export interface PupilPlace {
  fen: string;
  /** The move that goes wrong, and the Engine's answer to it. */
  bad: AnsweredMove;
  /** What it played before it was told, where the rule cost it that; or what it plays now, where the rule saved it. */
  good: { uci: string; san: string };
  /** Where it is a turn of the Player's own, in which they played the good move themselves. */
  game?: { id: number; ply: number; against: string };
}

/** In how many of the pupil's turns what it was told saved it a mistake, and in how many it led to one. */
export interface PupilScore { saved: number; caused: number }

export interface Pupil {
  /** What they told it, in their own words: the rule, then what to do where it went wrong. */
  said: string[];
  /** What the pupil took from the last of it, as it says so itself, and what it couldn't. */
  understood: string;
  missing?: string;
  score: PupilScore;
  /** Before they put anything right. */
  first: PupilScore;
  /** Its turn from the last time once more, now that they put it right. */
  again?: { place: PupilPlace; san: string; uci: string; went: 'well' | 'same' | 'wrong' };
  /** Where the rule helped, told once. */
  helped?: PupilPlace;
  /** Where it goes wrong now. Without one the pupil has learnt it. */
  wrong?: PupilPlace;
}
