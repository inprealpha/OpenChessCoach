"""A local demonstration. Human dialogue and model decisions in demo are fixtures."""
import argparse
from datetime import date
from secrets import choice
from geometry import ROOT, after, board, examine, likely_reply, parse, rescue
from practice import CARDS, Notebook


def diagram(b):
    print("\n".join(f"{rank}  {row}" for rank, row in zip(range(8, 0, -1), str(b).splitlines())))
    print("   a b c d e f g h   " + ("White" if b.turn else "Black") + " to move")


def lesson(ask=input, say=print):
    b = board(ROOT)
    fix = rescue(b, "Rxa7")
    line = ask("What did you expect after Rxa7? Enter the full line, direct, or clock. ").strip()
    if line == "direct":
        say(fix.show())
        return
    if line == "clock":
        say("Understood. We can leave this one out of your practice.")
        return
    if not line or line in {"stop", "skip"}:
        return
    proof = examine(b, line)
    say(proof.text)
    if proof.kind == "legal" or proof.ply == 1 and proof.kind == "unverified":
        return
    if parse(b, line.split()[0]) != parse(b, "Rxa7"):
        return
    move = ask("Can we still get your rook to a7 one move later? Try a first move, or say show. ").strip()
    if move in {"stop", "skip"}:
        return
    if move == "clock":
        say("Understood. We can leave this one out of your practice.")
        return
    if move != "show":
        try:
            chosen = parse(b, move)
        except ValueError:
            chosen = None
        if chosen != parse(b, fix.prep):
            if move:
                say(examine(b, move).text)
            return
        claim = examine(b, move)
        if claim.kind in {"not-check", "not-mate"}:
            say(claim.text)
        p = after(b, chosen)
        # Synthetic policy. Rank opponent moves only after the learner chooses.
        prediction = likely_reply(p, {"b8a7": .72, "e8e1": .28})
        if prediction == fix.recapture:
            response = ask(f"If {prediction}, then Rxa7 Re1. Your reply, or mate? ").strip()
            if response in {"stop", "skip", "clock"}:
                return
            escape = "K" + fix.flight
            if response.lower() in {"mate", escape.lower()}:
                lead = "Exactly." if response.lower() == escape.lower() else f"This time {escape} works."
                say(f"{lead} {fix.flight} was empty both times. {prediction} drew the {fix.controller} "
                    f"away from {fix.flight}. You can keep the rook capture one move later.")
                return
            if response not in {"show", ""}:
                say(examine(b, f"{fix.prep} {prediction} Rxa7 Re1 {response}").text)
    say(fix.show())


def demo():
    print("Composed exercise. Dialogue and Maia weights are simulated. Chess facts are computed.")
    diagram(board(ROOT))
    print("Player — I wanted my rook to win the queen. Was the whole idea wrong?")
    script = iter(["Rxa7 Bxa7 Qxa7", "Qxa7", "mate"])

    def scripted(prompt):
        response = next(script)
        print("Coach —", prompt.rstrip(), "\nPlayer —", response)
        return response

    lesson(scripted, lambda t: print("Coach —", t))
    print("\nAlternate player calculations on the same board")
    for line in ("Rxa7+", "Rxa7 Re1 Kh2", "Qxa7 Re1 Rxe1"):
        print(line, "→", examine(board(ROOT), line).text)
    print("\nSimulated later sessions, no disk writes")
    book = Notebook()
    for i, (card, answer) in enumerate(zip(CARDS, ["mate", "Ka2"]), 1):
        print(f"Session {i} —", card.prompt(), answer, "→", book.try_card(card, str(i), answer))
    print(book.summary())


def review(args):
    book = Notebook(args.book)
    unseen = [c for c in CARDS if c.family not in book.rows]
    if not unseen:
        print("These four exercises have been seen.", book.summary())
        return
    card = choice(unseen)
    diagram(board(card.fen))
    first = None
    if args.scan:
        first = input(f"After {card.plan}, what reply would you look at first? ").strip()
        if first in {"skip", "stop"}:
            return
    response = input(card.prompt() + " ").strip()
    if response in {"skip", "stop"}:
        return
    print(book.try_card(card, args.session, response, first))
    print(book.summary())


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    sub = cli.add_subparsers(required=True, dest="action")
    sub.add_parser("demo")
    sub.add_parser("play")
    line = sub.add_parser("line")
    line.add_argument("moves")
    line.add_argument("--fen", default=ROOT)
    drill = sub.add_parser("review")
    drill.add_argument("--book", help="Optional private JSON to remember first attempts")
    drill.add_argument("--session", default=date.today().isoformat(), help="Visit label, defaults to today's date")
    drill.add_argument("--scan", action="store_true", help="Ask for the opponent's move first")
    args = cli.parse_args()
    try:
        if args.action == "demo":
            demo()
        elif args.action == "play":
            print("Composed exercise. Opponent move ranking is simulated. Type stop to end.")
            diagram(board(ROOT))
            lesson()
        elif args.action == "line":
            print(examine(board(args.fen), args.moves).text)
        else:
            review(args)
    except (ValueError, OSError, EOFError) as error:
        cli.error(str(error))
