"""Synthetic desktop-authoritative player memory. Ordinary local SQLite, no network.
Trust, pairing and authentication are simulated at the host boundary.
"""
from dataclasses import dataclass, asdict
import hashlib
import hmac
import json
import sqlite3

SCHEMA = """
PRAGMA foreign_keys=ON;
PRAGMA secure_delete=ON;
PRAGMA journal_mode=DELETE;
CREATE TABLE IF NOT EXISTS state(
    row_id INTEGER PRIMARY KEY CHECK(row_id=1), revision INTEGER, paused INTEGER, busy INTEGER, locked INTEGER
);
INSERT OR IGNORE INTO state VALUES (1,0,0,0,0);
CREATE TABLE IF NOT EXISTS moments(
    ref TEXT PRIMARY KEY,
    day INTEGER NOT NULL,
    clock TEXT NOT NULL,
    cue TEXT NOT NULL,
    result TEXT NOT NULL CHECK(result IN ('miss','clean')),
    source TEXT NOT NULL CHECK(source IN ('game','probe')),
    novel INTEGER NOT NULL,
    unprompted INTEGER NOT NULL,
    verified INTEGER NOT NULL,
    shared INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS by_cue ON moments(cue,clock,day DESC,ref);
CREATE INDEX IF NOT EXISTS latest ON moments(day DESC,ref);
CREATE TABLE IF NOT EXISTS reports(
    ref TEXT UNIQUE REFERENCES moments(ref) ON DELETE CASCADE,
    disposition TEXT NOT NULL, note TEXT NOT NULL
);
CREATE VIRTUAL TABLE IF NOT EXISTS terms USING fts5(note);
CREATE TRIGGER IF NOT EXISTS report_add AFTER INSERT ON reports
BEGIN
 INSERT INTO terms(rowid,note) VALUES(NEW.rowid, NEW.note);
END;
CREATE TRIGGER IF NOT EXISTS report_drop AFTER DELETE ON reports
BEGIN
 DELETE FROM terms WHERE rowid=OLD.rowid;
END;
CREATE TABLE IF NOT EXISTS retired(digest BLOB PRIMARY KEY);
CREATE TABLE IF NOT EXISTS brief(
    cue TEXT, clock TEXT, today INTEGER, revision INTEGER, payload TEXT,
    PRIMARY KEY(cue,clock,today)
);
"""

CUES = {"fork", "pin", "safety", "rook", "tempo", "deflection"}
CLOCKS = {"rapid", "blitz", "slow"}
METHODS = ("none", "recent32", "indexed", "cached")


class Denied(Exception):
    pass


class Conflict(Exception):
    pass


@dataclass(frozen=True)
class Moment:
    ref: str
    day: int
    clock: str = "rapid"
    cue: str = "fork"
    result: str = "miss"
    source: str = "game"
    novel: int = 1
    unprompted: int = 1
    verified: int = 1
    shared: int = 1


@dataclass(frozen=True)
class Grant:
    vault: str
    revision: int
    expires: int
    view: str = "desktop"
    authenticated: bool = True
    purpose: str = "postgame"


@dataclass(frozen=True)
class Pending:
    grant: Grant
    payload: str


def compact(x):
    return json.dumps(x, separators=(",", ":"), ensure_ascii=True, sort_keys=True)


def classify_first(rows, cue, clock):
    """Original one-record-per-day rule retained for the adversarial comparison."""
    dedup = {}
    for r in rows:
        dedup.setdefault(r["day"], r)
        if len(dedup) == 6:
            break
    return summarize(list(dedup.values()), cue, clock, {}, set())


def classify(rows, cue, clock):
    """A mixed day supplies a contrast, never a clean retest or an unambiguous miss."""
    by_day = {}
    for r in rows:
        day = r["day"]
        if day not in by_day and len(by_day) == 6:
            break
        by_day.setdefault(day, []).append(r)
    evidence, mixed, multiple = [], {}, set()
    for day, group in by_day.items():
        if len(group)>1:
            multiple.add(day)
        best = {}
        for r in group:
            # When observations agree, a game is stronger evidence of unaided play.
            old = best.get(r["result"])
            if old is None or (old["source"]=="probe" and r["source"]=="game"):
                best[r["result"]] = r
        if len(best)==1:
            evidence.append(next(iter(best.values())))
        else:
            mixed[day] = [best["miss"],best["clean"]]
    return summarize(evidence, cue, clock, mixed, multiple)


def summarize(evidence, cue, clock, mixed, multiple):
    def source(r):
        return {k:r[k] for k in ("ref","day","result","source")}
    misses = [r for r in evidence if r["result"] == "miss"]
    latest = max([r["day"] for r in misses] + list(mixed), default=None)
    later = [r for r in evidence if latest is not None and r["day"] > latest]
    if mixed and (not evidence or max(mixed)>evidence[0]["day"]):
        action = "compare"
    elif not evidence:
        action = "unknown"
    elif not misses:
        action = "monitor"
    elif len(misses) < 2 or len(evidence) < 3:
        action = "probe"
    elif len(later) >= 2 and any(r["source"] == "game" for r in later):
        action = "space"
    elif later:
        action = "check_transfer"
    else:
        action = "practice"
    out = {"cue": cue, "clock": clock, "action": action, "window_days": 84,
           "days": len(evidence), "misses": len(misses), "clean_since": len(later),
           "sources": [source(r) for r in evidence]}
    if mixed:
        out["mixed_dates"] = [[source(r) for r in pair] for pair in mixed.values()]
    if action!="compare" and misses and misses[0]["disposition"] and misses[0]["day"] not in multiple:
        out["player_report"] = {"ref": misses[0]["ref"], "statement": misses[0]["disposition"]}
    return out


class Vault:
    def __init__(self, file, profile, pepper):
        self.profile = profile
        self.pepper = pepper
        # The optional host adapter checks the identity of an already-open file before use.
        self.c = file if isinstance(file, sqlite3.Connection) else sqlite3.connect(file)
        self.c.row_factory = sqlite3.Row
        self.c.executescript(SCHEMA)
        if sqlite3.sqlite_version_info >= (3, 42):
            self.c.execute("INSERT INTO terms(terms,rank) VALUES('secure-delete',1)")
        self.c.commit()
        self.reads = 0

    @property
    def revision(self):
        return self.c.execute("SELECT revision FROM state").fetchone()[0]

    def digest(self, ref):
        return hmac.new(self.pepper, ref.encode("ascii"), hashlib.sha256).digest()

    def mutate(self, expected, op):
        with self.c:
            self.c.execute("BEGIN IMMEDIATE")
            if self.revision != expected:
                raise Conflict("stale revision")
            changed = op()
            if changed:
                self.c.execute("DELETE FROM brief")
                self.c.execute("UPDATE state SET revision=revision+1")
        return bool(changed)

    def ingest(self, moments, expected, *, trusted=False):
        if not trusted:
            raise Denied("only a verified importer can attest decision outcomes")

        def op():
            changed = False
            for m in moments:
                if m.clock not in CLOCKS or m.cue not in CUES or not m.ref.isalnum() or len(m.ref) > 32:
                    raise Denied("unsupported input")
                if self.c.execute("SELECT 1 FROM retired WHERE digest=?", (self.digest(m.ref),)).fetchone():
                    raise Conflict("withdrawn source")
                current = self.c.execute("SELECT * FROM moments WHERE ref=?", (m.ref,)).fetchone()
                event = asdict(m)
                if current:
                    if dict(current) != event:
                        raise Conflict("conflicting copy of source")
                    continue
                self.c.execute("INSERT INTO moments VALUES(?,?,?,?,?,?,?,?,?,?)", tuple(event.values()))
                changed = True
            return changed
        return self.mutate(expected, op)

    def report(self, ref, disposition, note, expected, *, user=False):
        if not user or disposition not in {"saw_it", "did_not_see", "unsure"}:
            raise Denied("only a player can report their thought process")

        def op():
            self.c.execute("DELETE FROM reports WHERE ref=?", (ref,))
            self.c.execute("INSERT INTO reports VALUES(?,?,?)", (ref, disposition, note))
            return True
        return self.mutate(expected, op)

    def withdraw_report(self, ref, expected, *, user=False):
        if not user:
            raise Denied("player authorization required")
        return self.mutate(expected, lambda: self.c.execute(
            "DELETE FROM reports WHERE ref=?", (ref,)).rowcount)

    def allow_coaching(self, ref, allow, expected, *, user=False):
        if not user:
            raise Denied("player authorization required")
        return self.mutate(expected, lambda: self.c.execute(
            "UPDATE moments SET shared=? WHERE ref=? AND shared<>?",
            (int(bool(allow)), ref, int(bool(allow)))).rowcount)

    def retag(self, ref, cue, expected, *, trusted=False):
        if not trusted or cue not in CUES:
            raise Denied("analysis authority required")

        def op():
            # Do not carry a report about the old cue into a different lesson.
            if self.c.execute("SELECT 1 FROM reports WHERE ref=?", (ref,)).fetchone():
                raise Conflict("an explicit decision about the attached report is required")
            return self.c.execute("UPDATE moments SET cue=? WHERE ref=? AND cue<>?",
                                  (cue, ref, cue)).rowcount
        return self.mutate(expected, op)

    def withdraw(self, ref, expected, *, user=False):
        if not user:
            raise Denied("player authorization required")

        def op():
            n = self.c.execute("DELETE FROM moments WHERE ref=?", (ref,)).rowcount
            if n:
                self.c.execute("INSERT INTO retired VALUES(?)", (self.digest(ref),))
            return n
        return self.mutate(expected, op)

    def preference(self, field, value, expected, *, user=False):
        if not user or field not in {"paused", "busy", "locked"}:
            raise Denied("trusted host or player required")
        return self.mutate(expected, lambda: self.c.execute(
            f"UPDATE state SET {field}=? WHERE {field}<>?", (int(bool(value)), int(bool(value)))).rowcount)

    def gate(self, grant, now, *, purpose="postgame"):
        state = self.c.execute("SELECT * FROM state").fetchone()
        if (not grant.authenticated or grant.vault != self.profile or grant.revision != state["revision"]
                or grant.view not in {"desktop", "paired_phone"} or grant.purpose != purpose
                or purpose not in {"postgame","probe"}
                or grant.expires <= now or state["busy"] or state["locked"]):
            raise Denied("no current review grant")
        return state

    def scan(self, cue, clock, today, method):
        if method == "none":
            return []
        self.reads += 1
        recent = ("(SELECT * FROM moments WHERE day<=? ORDER BY day DESC,ref LIMIT 32)"
                  if method == "recent32" else "moments")
        args = ([today] if method == "recent32" else []) + [cue, clock, today - 83, today]
        sql = f"""SELECT m.ref,m.day,m.result,m.source,r.disposition
          FROM {recent} AS m LEFT JOIN reports AS r ON r.ref=m.ref
          WHERE m.cue=? AND m.clock=? AND m.day BETWEEN ? AND ?
          AND m.verified=1 AND m.shared=1 AND m.unprompted=1 AND m.novel=1
          ORDER BY m.day DESC,m.ref"""
        return self.c.execute(sql, args)

    def prepare(self, grant, now, cue, clock, today, method="indexed"):
        if method not in METHODS or cue not in CUES or clock not in CLOCKS:
            raise Denied("unsupported retrieval")
        with self.c:
            self.c.execute("BEGIN IMMEDIATE" if method == "cached" else "BEGIN")
            state = self.gate(grant, now)
            if state["paused"]:
                return Pending(grant, compact({"action": "paused"}))
            if grant.view == "paired_phone":
                # A public exercise requested by topic needs no private lookup.
                return Pending(grant, compact({"action": "generic_exercise", "topic": cue}))
            cache_key = "v2/" + cue
            if method == "cached":
                old = self.c.execute("SELECT payload FROM brief WHERE cue=? AND clock=? AND today=? AND revision=?",
                                     (cache_key, clock, today, grant.revision)).fetchone()
                if old:
                    return Pending(grant, old[0])
            payload = compact(classify(self.scan(cue, clock, today, method), cue, clock))
            if method == "cached":
                self.c.execute("INSERT OR REPLACE INTO brief VALUES(?,?,?,?,?)",
                               (cache_key, clock, today, grant.revision, payload))
            return Pending(grant, payload)

    def deliver(self, pending, now):
        self.gate(pending.grant, now)
        content = json.loads(pending.payload)
        if pending.grant.view == "paired_phone":
            # No reports or timestamps. A selected topic can still reveal an interest.
            return ({"action": "paused"} if content["action"] == "paused"
                    else {"action": "generic_exercise", "topic": content["topic"]})
        return content

    def close(self):
        self.c.close()
