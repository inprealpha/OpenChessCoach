// One decision per direction. A reciprocal pair can teach either move, depending on the game.
import { INITIAL_FEN, playLine, playUci, turnOf, type PlayedMove } from '@chess-coach/shared/chess';
import deck from './deck.json' with { type: 'json' };

type Card = (typeof deck.cards)[number];
export type Direction = Card['directions'][number] & {
  example?: { afterUsual?: string[]; afterHabit?: string[]; afterAdjustment?: string[] };
  otherCounters?: string[];
  usualWhy?: string;
  otherWhy?: Partial<Record<string, string>>;
};

function move(fen: string, uci: string): PlayedMove {
  const played = playUci(fen, uci);
  if (!played) throw new Error(`Illegal opening move ${uci} from ${fen}`);
  return played;
}

function build(card: Card, d: Direction) {
  const prefix = playLine(INITIAL_FEN, card.prefix);
  const parent = prefix.at(-1)!.fenAfter;
  const branch = (uci: string) => {
    const reply = move(parent, uci);
    return {
      reply,
      habit: move(reply.fenAfter, d.habit),
      shared: card.sharedAlternative ? move(reply.fenAfter, card.sharedAlternative) : undefined,
    };
  };
  const usual = branch(d.usualReply);
  const changed = branch(d.changedReply);
  const adjustment = move(changed.reply.fenAfter, d.adjustment);
  const afterHabit = playLine(changed.habit.fenAfter, d.example?.afterHabit ?? [d.counter]);
  return {
    id: `${card.key}-${d.habit}`,
    key: card.key,
    side: turnOf(usual.reply.fenAfter),
    turn: card.turn,
    question: card.question,
    cue: card.cue,
    usualWhy: d.usualWhy,
    why: d.why,
    adjust: d.adjust,
    otherWhy: d.otherWhy,
    pressure: d.pressure,
    prefix, usual, changed, adjustment,
    counter: afterHabit[0]!,
    afterHabit,
    afterUsual: playLine(usual.habit.fenAfter, d.example?.afterUsual ?? []),
    afterAdjustment: playLine(adjustment.fenAfter, d.example?.afterAdjustment ?? []),
    // Independent alternatives, never a sequence or an exhaustive list.
    otherSound: d.otherSound.map((uci) => move(changed.reply.fenAfter, uci)),
    otherCounters: (d.otherCounters ?? []).map((uci) => move(changed.habit.fenAfter, uci)),
    replyRate: d.counts.changed / d.counts.parent,
  };
}

export type Decision = ReturnType<typeof build>;
export const source = deck.source;
export const decisions = deck.cards.flatMap((card) => card.directions.map((d) => build(card, d)));
