"""Read the public archive in RAM. No account, game or position records written."""
import collections
import hashlib
import io
import re
import sys
import urllib.request
import zstandard
import chess

URL = "https://database.lichess.org/standard/lichess_db_standard_rated_{month}.pgn.zst"
SHA_JANUARY = "aa40b3671fa3cf1072eb182892cd90b0e1e003a4a5943492f64b77e7f3fd1635"
PREFIX_SHA = {
    "2013-02": "b6e7ab7b43efbda5dc42b3856fe0edc407eb5f50cce3154360dffe863e72118d",
    "2013-03": "0c3ca08ce2b056ab7774e32fa517262e604947920ad190b2ec6c24bc7d042e71",
    "2013-04": "dc80b84b5ac15835083de3fec15a1ad404046dc7a0797ed6ab7499503a9b1c30",
    "2013-05": "e7e259935906a173a4e4ab4bab4bab614fb54431191c040f8127beec4004260f",
    "2013-07": "9136f3827e2871b7cb1b0ec4bc25e782f39ad1159509bb8a44084b27c26b86f0",
    "2014-01": "b2156a4be20af11d356bc13360e5f8d5deed311adc55ba9b80ab0f24e9e59769"
}
HEADER = re.compile(r'^\[(White|Black|WhiteElo|BlackElo|UTCDate|TimeControl|FEN|Variant) "([^"]*)"\]')
NOISE = re.compile(r"\{[^}]*\}|\d+\.+|\$\d+")
SAN = re.compile(r"^[a-hKQRBNO]")


def get_data(month):
    url = URL.format(month=month)
    primary = month == "2013-01"
    headers = {} if primary else {"Range": "bytes=0-5242879"}
    request = urllib.request.Request(url, headers=headers)
    with urllib.request.urlopen(request, timeout=90) as stream:
        compressed = stream.read() if primary else stream.read(5242880)
    if primary and len(compressed) != 17761302:
        raise ValueError("Archive size changed or file incomplete")
    digest = hashlib.sha256(compressed).hexdigest()
    if primary and digest != SHA_JANUARY:
        raise ValueError("Source archive differs from published run")
    if not primary and month in PREFIX_SHA and digest != PREFIX_SHA[month]:
        raise ValueError("Source prefix differs from published run")
    return compressed, digest


def stream(data):
    with zstandard.ZstdDecompressor().stream_reader(io.BytesIO(data)) as reader:
        headers, moves = {}, []
        for line in io.TextIOWrapper(reader, encoding="utf-8"):
            if line.startswith("[Event "):
                if moves:
                    yield headers, " ".join(moves)
                headers, moves = {}, []
            elif line.startswith("["):
                m = HEADER.match(line)
                if m:
                    headers[m.group(1)] = m.group(2)
            elif line.strip():
                moves.append(line.strip())
        if moves:
            yield headers, " ".join(moves)


def legal_actions(board):
    return tuple(sorted(sys.intern(m.uci()) for m in board.legal_moves))


def friction(board):
    side = board.turn
    mirror = 0 if side else 56
    rank = 0 if side else 7
    # Candidate readiness and obstacles for king- and queen-side castling.
    out = [int(board.is_check()), int(board.has_kingside_castling_rights(side)),
           int(board.has_queenside_castling_rights(side))]
    for sq in (chess.F1, chess.G1, chess.B1, chess.C1, chess.D1):
        out.extend((int(board.piece_at(sq ^ mirror) is not None),
                    int(board.is_attacked_by(not side, sq ^ mirror))))
    k = board.king(side)
    out.extend((int(k == (chess.E1 ^ mirror)), chess.square_file(k), abs(chess.square_rank(k) - rank)))
    for color in (side, not side):
        flip = 0 if color else 56
        for sq in range(16):
            out.append(int(board.color_at(sq ^ flip) == color))
        for sq in (chess.C4, chess.D4, chess.E4, chess.F4, chess.C3, chess.D3, chess.E3,
                   chess.F3, chess.B5, chess.G5, chess.B4, chess.G4):
            p = board.piece_at(sq ^ flip)
            out.extend([int(p is not None and p.color == color and p.piece_type == chess.PAWN),
                        int(p is not None and p.color == color and p.piece_type in [chess.KNIGHT, chess.BISHOP])])
    return bytes(out)


class Positions:
    def __init__(self):
        self.prefix = {(): chess.Board()}
        self.pos = {}
        self.moves = {}
        self.keys = {}
        self.legal = []
        self.features = []

    def lookup(self, prefix):
        if prefix not in self.prefix:
            board = self.lookup(prefix[:-1]).copy(stack=False)
            mv = board.push_san(prefix[-1])
            self.moves[prefix] = sys.intern(mv.uci())
            self.prefix[prefix] = board
        return self.prefix[prefix]

    def decision(self, prefix):
        if prefix not in self.pos:
            board = self.lookup(prefix)
            key = board.fen(en_passant="legal").rsplit(" ", 2)[0]
            if key not in self.keys:
                self.keys[key] = len(self.keys)
                self.legal.append(legal_actions(board))
                self.features.append(friction(board))
            self.pos[prefix] = self.keys[key]
        return self.pos[prefix]

    def parse(self, moves):
        opening = tuple(moves[:8])
        self.lookup(opening)
        states = [self.decision(opening[:i]) for i in (0, 1, 6, 7)]
        choices = [self.moves[opening[:i+1]] for i in (0, 1, 6, 7)]
        return states, choices

    def release(self):
        self.prefix.clear()
        self.pos.clear()
        self.moves.clear()
        self.keys.clear()


def parse(month="2013-01", IDs=None, positions=None, windows=False):
    primary = month == "2013-01"
    compressed, digest = get_data(month)
    reasons = collections.Counter()
    IDs = {} if IDs is None else IDs
    positions = Positions() if positions is None else positions
    # Tuples contain an in-memory player index, never an account name.
    history = collections.defaultdict(list)
    for h, raw in stream(compressed):
        if not primary and reasons["seen"] >= 20000:
            break
        reasons["seen"] += 1
        try:
            if "FEN" in h or h.get("Variant", "Standard") != "Standard":
                reasons["variant"] += 1
                continue
            year, mon, day = map(int, h["UTCDate"].split("."))
            if f"{year:04d}-{mon:02d}" != month or day < 1 or day > 31:
                reasons["date"] += 1
                continue
            if primary and windows and day > 14:
                continue
            speed, extra = map(int, h["TimeControl"].split("+"))
            duration = speed + 40 * extra
            if not (60 <= duration <= 2700):
                reasons["clock"] += 1
                continue
            pace = 0 if duration < 180 else 1 if duration < 480 else 2
            pair = tuple(h[p].casefold() for p in ("White", "Black"))
            ratings = tuple(int(h[p + "Elo"]) for p in ("White", "Black"))
            if set(pair) & {"anonymous", "?", ""} or pair[0] == pair[1]:
                reasons["identity"] += 1
                continue
            if not primary and not any(player in IDs for player in pair):
                continue
            if "(" in raw or ")" in raw:
                reasons["annotated"] += 1
                continue
            san = [x for x in NOISE.sub(" ", raw).split() if SAN.match(x)]
            if len(san) < 16:
                reasons["short"] += 1
                continue
            states, choices = positions.parse(san)
            for side in (0, 1):
                if not primary and pair[side] not in IDs:
                    continue
                player = IDs.setdefault(pair[side], len(IDs))
                castle_prior = any(move.startswith("O-O") for move in san[side:6:2])
                castle = any(move.startswith("O-O") for move in san[6+side:16:2])
                history[day].append((player, side, ratings[side], pace, states[side],
                                     choices[side], states[side+2], choices[side+2],
                                     None if castle_prior else int(castle)))
            reasons["eligible"] += 1
        except (ValueError, KeyError, IndexError, AssertionError):
            reasons["malformed"] += 1
    reasons["accounts_in_RAM"] = len(IDs)
    reasons["distinct_positions"] = len(positions.legal)
    reasons["train_games"] = sum(len(history[d]) // 2 for d in range(1, 15))
    reasons["test_games"] = sum(len(history[d]) // 2 for d in range(15, 32))
    if not primary and reasons["seen"] < 20000:
        raise ValueError("The sampled archive segment was too short")
    if not windows:
        positions.release()
    reasons["source_sha256"] = digest
    return history, positions, dict(reasons)


if __name__ == "__main__":
    h, p, stats = parse()
    print(stats)
    print([len(h[d]) for d in range(1,32)])
