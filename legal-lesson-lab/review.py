"""Find a relevant postgame drill from completed standard games on this machine."""

from __future__ import annotations

import argparse
import datetime as dt
import hashlib
from pathlib import Path

import chess
import chess.pgn

from coach import BASE, packet, play, read_studies, role, sq, verify
from engine import Engine
from exact import adjudicate, legal_uci, material, threat_if_idle
from ideas import PLAN_FILE, parse_plans
from memory import Ledger
from retrieval import library, normalized, proofs
from transfer import certify_game


class QuietReader(chess.pgn.GameBuilder):
    def handle_error(self, error):
        self.game.errors.append(error)


def first_position(game, side):
    b = game.board()
    found = None
    key = hashlib.sha256()
    for m in game.mainline_moves():
        if m not in b.legal_moves:
            raise ValueError("The game contains an unplayable move")
        key.update(m.uci().encode())
        if (
            found is None
            and b.turn == side
            and 6 <= b.ply() <= 100
            and b.occupied.bit_count() >= 10
            and not b.is_check()
            and threat_if_idle(b)
            and material(b, side) >= -3
        ):
            danger = adjudicate(b)
            losses = sum(bool(v) for v in danger.values())
            if len(danger) >= 4 and 0 < losses < len(danger):
                found = b.copy(stack=2), m
        b.push(m)
    return key.hexdigest(), found


def latest(stream, color=None, account=None, automatic=False):
    """Replay one player's games oldest first. Retain only a bounded cue ledger."""
    book = Ledger(parse_plans(PLAN_FILE.read_text())[0])
    final = None
    previous_date = 0
    used = 0
    while True:
        game = chess.pgn.read_game(stream, Visitor=QuietReader)
        if game is None:
            break
        h = game.headers
        if (
            h.get("Result") not in ("1-0", "0-1", "1/2-1/2")
            or game.errors
            or h.get("Variant", "Standard") != "Standard"
            or "FEN" in h
        ):
            continue
        if account is not None:
            matches = [
                s
                for s, n in ((chess.WHITE, "White"), (chess.BLACK, "Black"))
                if h.get(n, "").casefold() == account.casefold()
            ]
            if len(matches) != 1:
                continue
            side = matches[0]
        elif color is not None:
            side = color
        else:
            raise ValueError("Supply the player or color")
        date = h.get("UTCDate", h.get("Date", ""))
        try:
            day = dt.datetime.strptime(date, "%Y.%m.%d").date().toordinal()
        except ValueError:
            if automatic:
                raise ValueError("Automatic mode needs a complete game date") from None
            day = previous_date
        if day < previous_date and automatic:
            raise ValueError("Supply games oldest first")
        day = max(day, previous_date)
        previous_date = day
        used += 1
        final = None
        game_key, position = first_position(game, side)
        if not position:
            continue
        b, m = position
        result = book.ingest(day, game_key, b, m)
        if result != "matched":
            continue
        if automatic and book.issue(day) is None:
            continue
        final = position
    return final, book.digest(previous_date), used


def drill(position, engine):
    b, m = position
    bank, seen = library()
    # Prefer a second game, so recall cannot solve the exercise by itself.
    if normalized(b) in seen:
        bank = {
            i: v
            for i, v in bank.items()
            if normalized(verify(read_studies()[i]).source) != normalized(b)
        }
    option = next(
        (
            (i, check, step, g)
            for w, check, step, g in proofs(b, m)
            for i, v in bank.items()
            if v.key(3) == w.key(3)
        ),
        None,
    )
    if option is None:
        return None
    ident, check, step, guard = option
    history = b.copy(stack=2)
    their = history.pop()
    prior = history.pop()
    record = dict(origin=history.fen(), prior=prior.uci(), reply=their.uci(), capture=m.uci())
    try:
        fixture = certify_game(record, engine)
    except ValueError:
        return None
    last = b.copy()
    last.push(m)
    finish = last.san(check)
    last.push(check)
    lesson = verify(read_studies()[ident])
    solution = b.san(legal_uci(b, fixture["defense"]))
    text = (
        f"{b.variation_san([m])} allowed {finish}. "
        f"The {role(last, guard)} controls {sq(step.to_square)}.\n"
        f"One defense is {solution}, checked at depths 12 and 15.\n"
        f"Study {ident} tests the same king decision in a different game."
    )
    return lesson, text


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("pgn", nargs="?", default=BASE / "examples" / "sample.pgn", type=Path)
    side = ap.add_mutually_exclusive_group()
    side.add_argument("--color", choices=("white", "black"))
    side.add_argument("--identify", action="store_true", help="Prompt for a local player name")
    ap.add_argument("--automatic", action="store_true", help="Require repeated evidence")
    ap.add_argument("--engine")
    action = ap.add_mutually_exclusive_group()
    action.add_argument("--play", action="store_true")
    action.add_argument("--packet", action="store_true", help="Print a short local question packet")
    args = ap.parse_args()
    account = input("Name in the PGN  ").strip() if args.identify else None
    if not account and not args.color and args.pgn != BASE / "examples" / "sample.pgn":
        ap.error("Choose --identify or one color for a same-player file")
    try:
        with args.pgn.open(encoding="utf-8-sig") as stream:
            position, state, n = latest(stream, args.color != "black", account, args.automatic)
    except ValueError as err:
        ap.error(str(err))
    if position is None:
        print("No lesson due for the latest eligible game.")
        return
    with Engine(args.engine) as sf:
        lesson = drill(position, sf)
    if lesson is None:
        print("No supported comparison for this decision.")
        return
    study, summary = lesson
    print(summary)
    if args.automatic:
        print(
            f"There were {state['matching']} matching choices in {state['opportunities']} recent chances."
        )
    if args.play:
        play(study)
    if args.packet:
        print(packet(study, input("Optional question without personal details  ")))


if __name__ == "__main__":
    main()
