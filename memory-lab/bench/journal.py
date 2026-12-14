"""Synthetic, English, author-labeled recall tasks. All notes are fictional."""
import argparse
import json
from pathlib import Path
import re
import sqlite3
import time
import numpy as np
from dense import Encoder

# Each row supplies a source, a keyword-rich query, an indirect query and a decoy.
ITEMS = [
    ("I quit playing bullet after midnight because I was losing sleep.",
     "Why did I quit bullet after midnight?",
     "What made me stop those very fast late-night games?",
     "The fast opening course expires at midnight."),
    ("I notice forks against my king only after I lift my finger from a piece.",
     "When do I notice forks against my king?",
     "Which double attack do I see just after letting go of the move?",
     "I enjoyed the double rook exercise about attacking an isolated pawn."),
    ("The analog clock at the club distracts me with its ticking sound.",
     "What distracts me about the analog clock?",
     "Which noise bothers me at over-the-board games?",
     "At home I play with white noise to block the traffic."),
    ("When my hands shake I put them under the table for one breath.",
     "What do I do when my hands shake?",
     "How do I steady myself physically before moving?",
     "I steady my calculation by starting with forcing moves."),
    ("I remember pawn endings better after setting them up on a wooden board.",
     "How do I remember pawn endings better?",
     "Which physical study aid helped me retain king and pawn positions?",
     "The pawn structure chapter in my study book was hard to retain."),
    ("I prefer explanations without arrows until I have tried the puzzle once.",
     "When do I want arrows during a puzzle?",
     "When should visual hints first appear during an exercise?",
     "I tried a visual exercise in imagining a knight on every square."),
    ("I missed the bishop on a long diagonal because I was focused on a rook trade.",
     "Why did I miss the bishop on a long diagonal?",
     "Which exchange drew my attention away from the distant attacker?",
     "The exchange sacrifice chapter drew my attention to a distant passed pawn."),
    ("I agreed to a draw because my last train was leaving soon.",
     "Why did I agree to a draw before my last train?",
     "What travel problem made me split the point?",
     "The travel set has magnetic pieces for solving problems."),
    ("I switched from the Sicilian to the Caro-Kann to avoid memorizing long lines.",
     "Why did I switch from Sicilian to Caro-Kann?",
     "Which reply to the king pawn reduced my theory workload?",
     "The French defense theory file starts with a king pawn reply."),
    ("I ask for one practical alternative after a mistake, even if there are many.",
     "How many practical alternatives do I want after a mistake?",
     "How many replacements should you show me for a bad move?",
     "Bad moves in the score sheet are marked in pencil for replacement."),
    ("I reserve Sunday mornings for reviewing losses with my sister.",
     "What do I reserve Sunday mornings for?",
     "When is my weekly game review with a family member?",
     "My weekly club game on Wednesday is open to any member."),
    ("On my phone I turn off sound so the coach does not wake the baby.",
     "Why is sound off on my phone?",
     "What is my reason for muting mobile lessons?",
     "My mobile phone runs out of storage when lessons include videos."),
    ("I played too fast because the opponent was visibly impatient.",
     "Why did an impatient opponent make me play too fast?",
     "Whose behavior made me rush my turns?",
     "I rush puzzle attempts during my lunch break."),
    ("I color the destination square yellow in my notebook when a knight retreats.",
     "What color do I use for a retreating knight's destination square?",
     "How do I mark where a horse moves backward on paper?",
     "I use graph paper to mark backward pawns."),
    ("I want the evaluation hidden until I have guessed who stands better.",
     "When should the evaluation stay hidden?",
     "Before revealing the score, what judgment do I want to make?",
     "I check the tournament score before pairing announcements."),
    ("I canceled my tournament entry because final exams overlapped the first round.",
     "Why did I cancel my tournament entry?",
     "Which school commitment forced my withdrawal from the event?",
     "My school chess club planned an event during the holidays."),
    ("The endgame video was too fast, so I slowed it to half speed.",
     "How did I slow the endgame video?",
     "What playback setting helped me follow the final phase lesson?",
     "The audio settings reset during playback of the opening lesson."),
    ("I wrote a reminder to inspect every check before grabbing a loose queen.",
     "What should I inspect before grabbing a loose queen?",
     "What do I need to examine before snatching the opponent's most valuable piece?",
     "Valuable pieces are worth examining in the queen versus rook chapter."),
    ("I lost track of whose turn it was while calculating a long variation.",
     "What did I lose track of while calculating a variation?",
     "What became confusing as I imagined several moves ahead?",
     "The exercise on imagining moves ahead begins with an exchange."),
    ("I prefer the board rotated so my own army is always at the bottom.",
     "How should the board be rotated?",
     "Where on the screen do I want my pieces to sit?",
     "The phone screen shows captured pieces along the side."),
    ("Five puzzles before breakfast is the maximum I can sustain.",
     "What is my maximum number of puzzles before breakfast?",
     "How large a training set can I manage first thing in the morning?",
     "My morning commute leaves enough time for a single training video."),
    ("I use the increment to record my move before starting the next calculation.",
     "How do I use the increment after a move?",
     "What do I do with the extra seconds awarded each turn?",
     "A lag spike cost me several extra seconds on my turn."),
    ("I decline takebacks online because I want tournament conditions.",
     "Why do I decline takebacks online?",
     "Why refuse requests to undo a move on the internet?",
     "The internet stopped working when I tried to request a pairing."),
    ("I learn opening plans by replaying games by strong players in that structure.",
     "How do I learn opening plans?",
     "What examples teach me strategy in the first stage of a game?",
     "The strategy manual has many examples from the final stage of games."),
    ("My coach asked me to keep a written list of candidate moves before analysis.",
     "What did my coach ask me to write before analysis?",
     "What did my teacher want me to put on paper before checking with software?",
     "The teacher records the league results on paper and in software."),
    ("I resigned because I counted the same enemy rook twice.",
     "Why did I resign after counting an enemy rook?",
     "What counting error caused me to give up the game?",
     "The game analysis software reported an error counting legal replies."),
    ("I avoid rated games on the bus because the connection drops in tunnels.",
     "Why do I avoid rated games on the bus?",
     "What makes competitive play unreliable during my commute?",
     "A noisy room makes my competitive play unreliable at the club."),
    ("I asked for German notation in printable worksheets for my study group.",
     "Which notation did I ask for in printable worksheets?",
     "What language should the printed exercise sheets use?",
     "The printed handouts at the language school use large letters."),
    ("I put a sticky note on the monitor to remind me to inspect threats.",
     "What does the sticky note on my monitor remind me to do?",
     "Which safety habit is prompted by the paper attached to my screen?",
     "I review king safety on paper to reduce screen time."),
    ("I checked the engine too early and spoiled the surprise of the winning move.",
     "What happened when I checked the engine early?",
     "How did looking at computer analysis ruin the enjoyment of solving?",
     "I enjoy solving positions away from my computer before analysis."),
    ("I prefer feedback on my decisions without comments about my intelligence.",
     "What kind of feedback do I prefer on decisions?",
     "Which personal trait should the coach avoid judging?",
     "I avoid judging a position by material alone."),
    ("I skip the second game of a match if my headache returns.",
     "When do I skip the second game of a match?",
     "Which recurring physical symptom makes me stop after one game?",
     "I stop one exercise early when there are recurring notation mistakes.")
]

UNKNOWN = [
    "What was the final score in my most recent team event?",
    "Which chess clock brand did I buy last month?",
    "Which opening did my sister choose as Black on Sunday?",
    "What is my current rapid rating?",
    "What is my coach's favorite defense?",
    "Why did I choose the London System?",
    "What color pen do I use for losses?",
    "What is the address of the club?",
    "What did the doctor say causes my headache?",
    "What date is my next tournament?",
    "Which subscription did my opponent recommend?",
    "How many moves were in my fastest win?",
    "How expensive was my wooden set?",
    "At what age did I learn the game?",
    "How many league games did I play this year?",
    "Which browser do I use to play online?"
]


def build():
    history = [t[i] for t in ITEMS for i in (0, 3)]
    known = [t[i] for i in (1, 2) for t in ITEMS]
    requests = known + UNKNOWN
    goals = [2 * i for i in range(len(ITEMS))] * 2 + [-1] * len(UNKNOWN)
    return history, requests, np.array(goals)


def keyword(history, requests):
    conn = sqlite3.connect(":memory:")
    conn.execute("create virtual table notes using fts5(text,tokenize='porter unicode61')")
    conn.executemany("insert into notes values (?)", ((x,) for x in history))
    conn.commit()
    scores = np.zeros((len(requests), len(history)))
    times = []
    stop = set("i me my we us a an the do does did is are was were will who how when what which for to in on at of and after before why from as so by".split())
    for i, text in enumerate(requests):
        start = time.perf_counter()
        tokens = sorted(set(re.findall("[a-z0-9]+", text.lower())) - stop)
        query = " OR ".join('"' + word + '"' for word in tokens)
        for row, rank in conn.execute("select rowid,rank from notes where notes match ?", (query,)):
            scores[i, row - 1] = -rank
        times.append(time.perf_counter() - start)
    return scores, times


def ranking(scores):
    return np.argsort(-scores, axis=1, kind="stable")


def evaluate(scores, gold, times=()):
    k = len(ITEMS)
    seen = len(gold) - len(UNKNOWN)
    ranked = ranking(scores)
    ranked[np.take_along_axis(scores, ranked, axis=1) <= 0] = -2
    matched = ranked == gold[:, None]
    top = scores.max(1)
    slices = {"direct": (0, k), "indirect": (k, seen), "unsupported": (seen, len(gold))}
    measures = {group: {"n": hi - lo, "top1": int(matched[lo:hi, 0].sum()),
                        "top3": int(matched[lo:hi, :3].any(1).sum()),
                        "offered": int((top[lo:hi] > 0).sum())}
                for group, (lo, hi) in slices.items()}
    if times:
        measures["query_ms"] = [round(float(np.percentile(times, q)) * 1000, 4) for q in (50, 95)]
    return measures


def run(model):
    history, requests, gold = build()
    n = len(history)
    fixed = np.tile(np.arange(1, n + 1), (len(requests), 1))
    results = {"none": evaluate(fixed * 0, gold), "last": evaluate(fixed, gold)}
    lexical, times = keyword(history, requests)
    results["fts"] = evaluate(lexical, gold, times)
    if model is None:
        return results
    encoder = Encoder(model)
    start = time.perf_counter()
    h = encoder(history)
    results["embedding_index_seconds"] = round(time.perf_counter() - start, 5)
    results["embedding_bytes"] = int(h.nbytes)
    dense, times = [], []
    for q in requests:
        start = time.perf_counter()
        dense.append((encoder([q]) @ h.T)[0])
        times.append(time.perf_counter() - start)
    dense = np.array(dense)
    results["dense"] = evaluate(dense, gold, times)

    def rrf(score):
        ranks = np.argsort(ranking(score), axis=1)
        return np.where((score > 0) & (ranks < 10), 1 / (61 + ranks), 0)

    results["reciprocal_rank_fusion"] = evaluate(rrf(lexical) + rrf(dense), gold)
    results["examples"] = [
        {"question": requests[i], "source": history[gold[i]],
         "dense_nearest": history[int(dense[i].argmax())],
         "lexical_nearest": (history[int(lexical[i].argmax())] if lexical[i].max() > 0 else None)}
        for i in range(len(ITEMS), len(ITEMS) * 2) if dense[i].argmax() != lexical[i].argmax()
    ][:3]
    results["unsupported_pair"] = {
        "query": requests[-8], "nearest": history[int(dense[-8].argmax())],
        "cosine": round(float(dense[-8].max()), 5)
    }
    return results


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("--model", type=Path)
    p.add_argument("--out", type=Path, default=Path("journal-results.json"))
    args = p.parse_args()
    results = run(args.model)
    output = json.dumps(results, indent=2) + "\n"
    args.out.write_text(output)
    print(output)
