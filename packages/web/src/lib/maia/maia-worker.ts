// Runs Maia-3 beside the page, so the board never waits for it. The first message is the model file;
// each one after it asks for the chances of every move in a position.
import { maiaChances, type MaiaQuestion } from '@chess-coach/shared/maia/maia';
import { MaiaNetwork } from '@chess-coach/shared/maia/network';
import { unpackWeights } from '@chess-coach/shared/maia/weights';

export interface Asked {
  id: number;
  question: MaiaQuestion;
}
export interface Answered {
  id: number;
  /** Each legal move with its chance, the likeliest first; none when Maia-3 failed. */
  chances?: [uci: string, chance: number][];
}

let network: MaiaNetwork;

self.onmessage = ({ data }: MessageEvent<ArrayBuffer | Asked>) => {
  if (data instanceof ArrayBuffer) {
    network = new MaiaNetwork(unpackWeights(data));
    return;
  }
  let answer: Answered = { id: data.id };
  try {
    answer = { id: data.id, chances: [...maiaChances(network, data.question)] };
  } catch {
    // Said by its missing chances.
  }
  self.postMessage(answer);
};
