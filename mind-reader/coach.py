"""Offline, deliberately narrow chess-coach dialogue. No API, network or automatic log.
Use 'python coach.py black' or 'python coach.py white'. See README.md for examples.
"""

import argparse, datetime, json, os, random, re, sys
from pathlib import Path
import chess
from repair import BLACK, WHITE, STUDIES, board, decode, forecast, notation, repair, takers, witness

ID = "chess-contrast-v1"
CARDS = {
    "black": {
        "claim": "After Bxf7+ Ke7 Nd5 I counted on ...Kd7.",
        "cue": "Where do both white knights finish? Which one, if either, covers d7?",
        "next": "Try an escape in a different check without naming the defender.",
    },
    "white": {
        "claim": "After ...Nxe5 I stopped at Qxg4 and expected the queen to survive the next move.",
        "cue": "Keep your exact line on the board. You are Black now. What would you play?",
        "next": "Test another apparent recapture, including a pinned defender.",
    },
}


def ask(s):
    answer = input(s + "\n> ").strip()
    if answer.lower() in ("quit", "exit"):
        raise EOFError
    return answer


def yes(s):
    return ask(s + " [y/N]").lower() in ("yes", "y")


def show(b):
    print()
    for rank, line in zip("87654321", str(b).splitlines()):
        print(f" {rank}  {line}")
    print("    a b c d e f g h\n")


def recall(b):
    while True:
        line = ask(
            "What did you picture then? Enter moves up to where you stopped,\n"
            "including any reply you thought was possible. Separate branches with |.\n"
            "Use ? if you do not remember."
        )
        if not line or line == "?":
            return []
        try:
            attempts = [forecast(b, x) for x in line.split("|") if x.strip()]
            return attempts
        except ValueError as e:
            print(e)


def first_move(b, allow=("?", "no", "mate")):
    while True:
        answer = ask("Your answer")
        if answer.lower() in allow or not answer:
            return answer.lower() or "?"
        try:
            return decode(b, answer)
        except ValueError as e:
            print(e)


def target_attempt(role, attempts):
    """Only route an exact reported line. A correct continuation defeats the hypothesis."""
    for b, m, tail in attempts:
        moves = [x.uci() for x in b.move_stack]
        if role == "white" and moves[9:12] == ["c6e5", "d1g4", "e5g4"]:
            return None
    for b, m, tail in attempts:
        moves = [x.uci() for x in b.move_stack]
        if role == "black" and moves[10:] == ["c4f7", "e8e7", "c3d5"] and m and m.uci() == "e7d7":
            return b
        if role == "white" and moves[9:] == ["c6e5", "d1g4"] and not m:
            return b
    return None


def explain_other(attempts):
    """No invention when the input is missing, supported, or outside the two worked cases."""
    if not attempts:
        print("We can study the position without making any claim about your earlier thinking.")
        return
    for b, m, tail in attempts:
        if m:
            facts = witness(b, m)
            if "attackers" in facts:
                print(
                    f'{m.uci()} would put your king on {facts["king"]} under attack from '
                    + ", ".join(facts["attackers"])
                    + "."
                )
            else:
                print(f"{m.uci()} is not legal in this position.")
            if tail:
                print("I stopped checking at that move.")
        elif b.is_checkmate():
            print(("Black" if b.turn else "White") + " delivers mate in this line.")
        elif b.fen() == board(WHITE + " dxe5 Qxg4").fen():
            print(
                "After the pawn recaptures on e5, Black cannot immediately take your queen on g4."
            )
        else:
            print("That continuation is legal. I cannot infer why you chose it from these moves.")
    print("No learning note from this line.")


def exercise(role):
    start = board(BLACK if role == "black" else WHITE)
    print("You played " + ("Black" if role == "black" else "White") + ". Here is the game so far.")
    print(notation(start))
    show(start)
    attempts = recall(start)
    b = target_attempt(role, attempts)
    if b is None:
        explain_other(attempts)
        if not yes("Try the worked variation as practice?"):
            return None
        b = board(STUDIES[0 if role == "black" else 2].source)
        print(
            "Try 6.Bxf7+ Ke7 7.Nd5. The proposed escape is ...Kd7."
            if role == "black"
            else "Try 5...Nxe5 from c6 and 6.Qxg4. Imagine the player stopped counting there."
        )
        eligible = False
    else:
        eligible = yes("Was this the assumption behind your move?\n“" + CARDS[role]["claim"] + "”")
        if not eligible:
            print("I will drop that reading of the move.")
            if not yes("Continue as practice?"):
                return None
    if role == "black":
        print("Rebuild the line from the first board. No need to defend the old answer.")
        answer = ask(
            "Where do both white knights finish? Which one, if either, covers d7?\n"
            "Give two squares and a third square for the attacker. Use ? to skip."
        )
        sq = re.findall(r"[a-h][1-8]", answer.lower())
        found = len(sq) == 3 and set(sq[:2]) == {"d5", "e5"} and sq[2] == "e5"
        skipped = answer in ("", "?")
        show(b)
        print(
            "The knight on d5 gave check. The other knight, on e5, covers d7.\n"
            "After 6.Bxf7+ Ke7 7.Nd5# there is no legal reply."
        )
        s = STUDIES[0]
        alt = repair(s)[1][0][1]
        print(
            "Now White played 5.Ng5 instead. Replay the same ...Bxd1, Bxf7+, ...Ke7, Nd5.\n"
            "Find a legal Black reply or say mate."
        )
        expected = chess.Move.from_uci("e7d7")
        proof = "Here ...Kd7 is the only legal move. The knight on g5 does not attack d7."
    else:
        print("Keep your exact line on the board. You are Black now. What would you play?")
        show(b)
        ans = first_move(b)
        found = ans == chess.Move.from_uci("e5g4")
        skipped = ans == "?"
        print("The knight from c6 now sits on e5. Black can play ...Nxg4 and take your queen.")
        s = STUDIES[2]
        alt = repair(s)[1][0][1]
        print(
            "Change just the recapture to 5...dxe5. White still plays 6.Qxg4.\n"
            "Can Black take the queen immediately? Give the move or say no."
        )
        expected = "no"
        proof = "The pawn on e5 attacks d4 and f4. Black has no legal capture on g4."
    show(alt)
    answer = first_move(alt)
    print(("Correct. " if answer == expected else "") + proof)
    print("This was coached practice. It does not establish a lasting habit.")
    if not eligible:
        print("Practice only. No note.")
        return None
    return {
        "format": ID,
        "episode": role,
        "date": datetime.date.today().isoformat(),
        "after_prompt": "retrieved" if found else "skipped" if skipped else "shown",
        "contrast": "matched" if answer == expected else "skipped" if answer == "?" else "other",
        "return_trial": None,
    }


def read_note(p):
    if p.is_symlink() or not p.is_file() or p.stat().st_size > 1024:
        raise ValueError("Expected a small note file from this demo.")
    x = json.loads(p.read_text(encoding="utf8"))
    if (
        not isinstance(x, dict)
        or set(x) != {"format", "episode", "date", "after_prompt", "contrast", "return_trial"}
        or x.get("format") != ID
        or x.get("episode") not in ("black", "white")
        or x["after_prompt"] not in ("retrieved", "shown", "skipped")
        or x["contrast"] not in ("matched", "skipped", "other")
        or not isinstance(x["date"], str)
        or not re.fullmatch(r"\d{4}-\d{2}-\d{2}", x["date"])
    ):
        raise ValueError("This is not a note created by this study.")
    datetime.date.fromisoformat(x["date"])
    ret = x["return_trial"]
    if ret is not None and (
        not isinstance(ret, dict)
        or set(ret) != {"when", "first", "second", "cue"}
        or ret["when"] not in ("same day", "later day")
        or any(ret[k] not in ("matched", "skipped", "other") for k in ("first", "second"))
        or ret["cue"] not in ("unused", "retrieved", "shown", "skipped")
    ):
        raise ValueError("Unexpected return trial.")
    return x


def inspect(data):
    card = CARDS[data["episode"]]
    print("\nOne confirmed recollection from " + data["date"])
    print("“" + card["claim"] + "”")
    print("The prompt was “" + card["cue"] + "”")
    message = {
        "retrieved": "You found the answer after this prompt.",
        "shown": "You saw the answer after trying a different idea.",
        "skipped": "You skipped this prompt.",
    }
    print(message[data["after_prompt"]])
    print(
        {
            "matched": "You solved the coached variation.",
            "skipped": "You skipped the coached variation.",
            "other": "You tried a different answer on the coached variation.",
        }[data["contrast"]]
    )
    trial = data["return_trial"]
    if trial is None:
        print("For a later session, " + card["next"][0].lower() + card["next"][1:])
    else:
        print(
            "You tried two diagrams "
            + ("that same day." if trial["when"] == "same day" else "on a later day.")
        )
        result = {
            "matched": "found the answer",
            "skipped": "passed",
            "other": "answered differently",
        }
        print(
            "You "
            + result[trial["first"]]
            + " on the first and "
            + result[trial["second"]]
            + " on the second."
        )
        if trial["cue"] != "unused":
            print(
                {
                    "retrieved": "You found the answer after a follow-up question.",
                    "skipped": "You skipped the follow-up question.",
                    "shown": "The coach demonstrated the move.",
                }[trial["cue"]]
            )
        print("These diagrams are now familiar. A different game would tell us more.")


def review(data, rng=None):
    if data["return_trial"] is not None:
        print("This pair has already been seen. No new trial from a replay.")
        inspect(data)
        return False
    role = data["episode"]
    s = STUDIES[4 if role == "black" else 3]
    probes = [board(s.source), repair(s)[1][0][1]]
    (rng or random.SystemRandom()).shuffle(probes)
    results = []
    records = []
    print("Two study diagrams. I will hold feedback until you have answered both.")
    for b in probes:
        show(b)
        if role == "black":
            print("Black to move. Play a legal move or say mate.")
            expected = "mate" if b.is_checkmate() else next(iter(b.legal_moves))
        else:
            print("Can Black take the white queen immediately? Give the move or say no.")
            moves = takers(b, chess.G4)
            expected = moves[0] if moves else "no"
        answer = first_move(b)
        records.append((b, answer, expected))
        results.append("matched" if answer == expected else "skipped" if answer == "?" else "other")
    if results == ["skipped", "skipped"]:
        print("Skipped. These diagrams have been seen. No score.")
    cue = "unused"
    if "other" in results:
        b, answer, expected = records[results.index("other")]
        show(b)
        if data["after_prompt"] == "retrieved":
            print("You found the answer after a cue once. Try a variation on it.")
            if role == "black":
                print(
                    "Trace the pieces that did not give the last check. Play a reply or say mate."
                )
            else:
                print(
                    "After the knight moves, whose king can a rook see? Give the capture or say no."
                )
            again = first_move(b)
            cue = "retrieved" if again == expected else "skipped" if again == "?" else "shown"
        else:
            cue = "shown"
            print("Here is the board proof.")
    for i, (b, answer, expected) in enumerate(records, 1):
        if role == "black":
            reason = (
                "The bishop on d3 guards h7. It is mate."
                if expected == "mate"
                else "The bishop on c4 leaves h7 free. ...Kh7 is the sole reply."
            )
        else:
            reason = (
                "The rook on e1 pins the knight to its king. ...Nxg4 is illegal."
                if expected == "no"
                else "The rook on f1 leaves the knight free. ...Nxg4 is legal."
            )
        print(f"{i}. {reason}")
    when = "same day" if data["date"] == datetime.date.today().isoformat() else "later day"
    data["return_trial"] = {"when": when, "first": results[0], "second": results[1], "cue": cue}
    inspect(data)
    return True


def write_new(path, data):
    with os.fdopen(os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600), "w") as f:
        json.dump(data, f, indent=2)
        f.write("\n")


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("action", choices=["black", "white", "review", "show", "forget"])
    cli.add_argument(
        "--note", type=Path, help="Opt-in personal JSON file. Omit for an in-memory run."
    )
    args = cli.parse_args()
    path = args.note
    if args.action in ("black", "white"):
        print(
            "Offline worked case. Enter chess notation or square pairs like e2e4.\n"
            "No engine hints. Use ? to skip, quit to stop. No chat transcript is saved."
        )
        if path and (path.exists() or path.is_symlink()):
            cli.error("Choose a new note path. Use review or show for an existing note.")
        data = exercise(args.action)
        if not data:
            return
        inspect(data)
        if path and yes("Save only this structured note locally at " + str(path) + "?"):
            write_new(path, data)
            print("Saved. Use review, show or forget with the same --note path.")
        elif yes("Try a different study in this session, without saving?"):
            review(data)
        return
    if not path:
        cli.error("This action requires --note PATH.")
    data = read_note(path)
    if args.action == "show":
        inspect(data)
    elif args.action == "review":
        if review(data) and yes("Save this practice result to the same note?"):
            prior = read_note(path)
            if prior != {**data, "return_trial": None}:
                raise ValueError("Note changed. No overwrite.")
            temp = path.with_name(path.name + ".updated")
            write_new(temp, data)
            os.replace(temp, path)
            print("Saved.")
    elif args.action == "forget":
        inspect(data)
        if yes("Delete this study note at " + str(path) + "?"):
            if read_note(path) != data:
                raise ValueError("Note changed. No deletion.")
            path.unlink()
            print("Local note removed.")


if __name__ == "__main__":
    try:
        main()
    except (EOFError, KeyboardInterrupt):
        print("\nStopped.")
    except (OSError, ValueError) as e:
        sys.exit(str(e))
