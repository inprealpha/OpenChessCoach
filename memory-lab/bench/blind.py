"""Synthetic two-probe host test with CC0 legal mate positions.
Assumes a trusted serialized host. It has no network, UI or model invocation.
"""
import argparse
from dataclasses import replace
import gzip
import itertools
import json
from pathlib import Path
import secrets
import tempfile
import chess
from binding import Host
from vault import Denied, Conflict


def key(fen):
    # Conservative exclusion for assessment. Never use this to grade a move.
    b=chess.Board(fen)
    if b.castling_rights or b.has_legal_en_passant():
        raise ValueError("This fixture supports no castling or legal en passant")
    if b.turn==chess.BLACK:
        b=b.mirror()
    return min(b.board_fen(),b.transform(chess.flip_horizontal).board_fen())


def fixtures():
    found={}
    raw=json.loads(gzip.decompress(Path(__file__).with_name("cases.json.gz").read_bytes()))
    for fen,line,tags,_ in raw:
        if "mateIn1" not in tags.split():
            continue
        b=chess.Board(fen)
        b.push_uci(line.split()[0])
        if b.castling_rights or b.has_legal_en_passant():
            continue
        mates=[]
        for m in list(b.legal_moves):
            b.push(m)
            if b.is_checkmate():
                mates.append(m.uci())
            b.pop()
        if len(mates)==1:
            assert mates[0]==line.split()[1]
            found[key(b.fen())]=(b.fen(),mates[0])
        if len(found)==4:
            return tuple(found.values())
    raise ValueError("Missing independent legal fixtures")


class Pair:
    """One reserved pair. Statements about assignment and answers stay in this process."""
    def __init__(self,vault):
        self.v=vault
        self.db=vault.c
        self.db.executescript("""
          CREATE TABLE IF NOT EXISTS comparison(
            singleton INTEGER PRIMARY KEY CHECK(singleton=1),lesson_day INTEGER,status TEXT);
          CREATE TABLE IF NOT EXISTS assessment(
            ordinal INTEGER PRIMARY KEY, arm TEXT UNIQUE, nonce TEXT UNIQUE,
            fen TEXT, normalized TEXT UNIQUE, solution TEXT, reply TEXT);
        """)

    def access(self,grant,day):
        state=self.v.gate(grant,day,purpose="probe")
        if state["paused"]:
            raise Denied("Paused")
        info=self.db.execute("SELECT lesson_day,status FROM comparison").fetchone()
        if not info:
            raise Denied("No comparison")
        return info

    def start(self,grant,day,probes,known,assignment,order):
        # The host has separately locked the materials and assignments for the experiment.
        if self.v.gate(grant,day,purpose="probe")["paused"] or grant.view!="desktop":
            raise Denied("Desktop only")
        def write():
            if self.db.execute("SELECT 1 FROM comparison").fetchone():
                raise Conflict("The existing assignment must be honored")
            keys={key(fen) for fen,_ in probes}
            if len(keys)!=2 or keys.intersection(key(fen) for fen in known):
                raise Conflict("Duplicate or exposed board")
            self.db.execute("INSERT INTO comparison VALUES(1,?,'waiting')",(day,))
            for ordinal in (0,1):
                i=ordinal^order
                fen,answer=probes[i]
                self.db.execute("INSERT INTO assessment VALUES(?,?,?,?,?,?,NULL)",
                                (ordinal,"AB"[i^assignment],secrets.token_hex(16),fen,key(fen),answer))
            return True
        self.v.mutate(grant.revision,write)

    def candidates(self,verified_boards):
        # Internal filter only. The model cannot submit arbitrary probes to this query.
        reserved={x[0] for x in self.db.execute("SELECT normalized FROM assessment")}
        return [f for f in verified_boards if key(f) not in reserved]

    def require_open(self,grant,day):
        lesson,status=self.access(grant,day)
        if status!="waiting" or not 4<=day-lesson<=10:
            raise Denied("Probe outside its window or no longer available")

    def prompt(self,grant,day):
        self.require_open(grant,day)
        x=self.db.execute("SELECT nonce,fen FROM assessment WHERE reply IS NULL ORDER BY ordinal LIMIT 1").fetchone()
        if not x:
            raise Denied("No open probe")
        return {"nonce":x[0],"position":x[1],"question":"Find mate in one."}

    def submit(self,grant,day,nonce,move):
        self.require_open(grant,day)
        def write():
            row=self.db.execute("SELECT fen,reply FROM assessment WHERE nonce=?",(nonce,)).fetchone()
            if not row:
                raise Denied("Unassigned")
            if row[1] is not None:
                if row[1]==move:
                    return False
                raise Conflict("First attempt already recorded")
            if self.prompt(grant,day)["nonce"]!=nonce:
                raise Denied("Out of order")
            b=chess.Board(row[0])
            if chess.Move.from_uci(move) not in b.legal_moves:
                raise ValueError("Illegal move")
            self.db.execute("UPDATE assessment SET reply=? WHERE nonce=?",(move,nonce))
            if not self.db.execute("SELECT 1 FROM assessment WHERE reply IS NULL").fetchone():
                self.db.execute("UPDATE comparison SET status='complete'")
            return True
        return self.v.mutate(grant.revision,write)

    def reveal(self,grant,day):
        _,status=self.access(grant,day)
        if status!="complete":
            raise Denied("No feedback before both replies")
        return [tuple(x) for x in self.db.execute(
            "SELECT fen,reply,solution FROM assessment ORDER BY ordinal")]

    def score(self,grant,day):
        # The scorer is internal. The participant-facing reveal omits the assignment.
        if grant.view!="desktop":
            raise Denied("Desktop only")
        self.reveal(grant,day)
        return tuple(x[0] for x in self.db.execute(
            "SELECT reply=solution FROM assessment ORDER BY arm"))

    def close_unknown(self,grant,day):
        self.access(grant,day)
        def write():
            return self.db.execute(
                "UPDATE comparison SET status='unknown' WHERE status='waiting'").rowcount
        return self.v.mutate(grant.revision,write)

    def help(self,grant,day):
        question=self.prompt(grant,day)
        self.close_unknown(grant,day)
        # A requested answer is available once the comparison no longer contributes a score.
        return self.db.execute("SELECT solution FROM assessment WHERE nonce=?",(question["nonce"],)).fetchone()[0]

    def exposure(self,grant,day,fen):
        # Trusted host calls this before disclosing an item in a separate lesson or review.
        _,status=self.access(grant,day)
        if status=="waiting" and self.db.execute(
                "SELECT 1 FROM assessment WHERE normalized=?",(key(fen),)).fetchone():
            return self.close_unknown(grant,day)
        return False

    def withdraw(self,grant,day):
        self.access(grant,day)
        def write():
            self.db.execute("DELETE FROM assessment")
            self.db.execute("DELETE FROM comparison")
            return True
        return self.v.mutate(grant.revision,write)


def block(failure,fn):
    try:
        fn()
    except failure:
        return 1
    raise AssertionError("Expected rejection")


def run(folder):
    status={}
    data=fixtures()
    probes=data[:2]
    known=[x[0] for x in data[2:]]
    host=Host()
    file=folder/"pair.sqlite"
    v=host.create("teacher",file)
    a=Pair(v)
    def desktop():
        return replace(v.grant(),purpose="probe")
    def phone():
        return replace(v.grant(),view="paired_phone",purpose="probe")
    def enroll():
        a.start(desktop(),1,probes,known,0,0)

    board=chess.Board(probes[0][0])
    equivalent=[board.fen(),board.mirror().fen(),board.transform(chess.flip_horizontal).fen()]
    board.fullmove_number+=20
    equivalent.append(board.fen())
    status["seen_or_equivalent_rejected"]=sum(
        block(Conflict,lambda:a.start(desktop(),1,probes,[f],0,0)) for f in equivalent)
    status["states_exercised"]=0
    status["public_prompt_variants_per_board"]=0
    payloads={}
    for assign,order,first,second in itertools.product((0,1),repeat=4):
        a.start(desktop(),1,probes,known,assign,order)
        block(Denied,lambda:v.prepare(desktop(),7,"fork","rapid",7))
        block(Denied,lambda:a.prompt(v.grant(),7))
        assert a.candidates(equivalent+[probes[1][0]]+known)==known
        block(Conflict,enroll)
        block(Denied,lambda:a.prompt(phone(),4))
        block(Denied,lambda:a.prompt(phone(),12))
        expected=[None,None]
        for turn,correct in enumerate((first,second)):
            q=a.prompt(phone(),7)
            assert set(q)=={"nonce","position","question"} and len(q["nonce"])==32
            public=(q["question"],len(q["nonce"]))
            assert payloads.setdefault(q["position"],public)==public
            index=turn^order
            assert probes[index][0]==q["position"]
            expected[index^assign]=correct
            b=chess.Board(q["position"])
            mate=probes[index][1]
            miss=next(m.uci() for m in b.legal_moves if m.uci()!=mate)
            move=mate if correct else miss
            other=miss if correct else mate
            old=phone()
            block(Denied,lambda:a.reveal(desktop(),7))
            block(ValueError,lambda:a.submit(phone(),7,q["nonce"],"0000"))
            assert a.prompt(desktop(),7)==q
            assert a.submit(old,7,q["nonce"],move)
            block(Denied,lambda:a.submit(old,7,q["nonce"],move))
            if turn==0:
                assert not a.submit(phone(),7,q["nonce"],move)
                block(Conflict,lambda:a.submit(phone(),7,q["nonce"],other))
                next_question=a.prompt(phone(),7)
                v.close()
                v=host.open("teacher",file)
                a=Pair(v)
                assert a.prompt(desktop(),7)==next_question
        assert a.score(desktop(),7)==tuple(expected)
        block(Denied,lambda:a.score(phone(),7))
        assert len(a.reveal(phone(),7))==2
        a.withdraw(desktop(),7)
        assert v.c.execute("SELECT count(*) FROM assessment").fetchone()[0]==0
        block(Denied,lambda:a.reveal(phone(),7))
        status["states_exercised"]+=1
    assert len(payloads)==2
    status["public_prompt_variants_per_board"]=1
    enroll()
    old=phone()
    assert a.help(old,7)==probes[0][1]
    block(Denied,lambda:a.score(desktop(),7))
    block(Denied,lambda:a.prompt(old,7))
    a.withdraw(desktop(),7)
    enroll()
    assert a.close_unknown(desktop(),12)
    block(Denied,lambda:a.score(desktop(),12))
    a.withdraw(desktop(),12)
    enroll()
    assert not a.exposure(desktop(),2,known[0])
    assert a.exposure(desktop(),2,equivalent[1])
    block(Denied,lambda:a.prompt(phone(),7))
    block(Denied,lambda:a.score(desktop(),7))
    a.withdraw(desktop(),7)
    v.close()
    status.update({"assistance_closes_as_unknown":True,"expiry_closes_as_unknown":True,
                   "other_review_exposure_closes_as_unknown":True,"review_and_probe_grants_separate":True,
                   "retry_keeps_assignment":True,"both_replies_required":True,
                   "withdrawal_clears_local_trial":True})
    return {"synthetic_protocol":True,"legal_public_boards":len(data),"checks":status}


if __name__=="__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("--out",type=Path,default=Path("blind-results.json"))
    args=parser.parse_args()
    with tempfile.TemporaryDirectory(dir=".") as folder:
        text=json.dumps(run(Path(folder)),indent=2)+"\n"
    print(text)
    args.out.write_text(text)
