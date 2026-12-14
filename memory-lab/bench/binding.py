"""Synthetic host adapter. One process, serialized writers and trusted files.
The registry is volatile to make its separate role visible. There is no encryption here.
"""
import argparse
from dataclasses import dataclass, replace
import hmac
import json
from pathlib import Path
import secrets
import sqlite3
import tempfile
from vault import Vault, Denied, Grant, Moment


@dataclass
class Binding:
    incarnation:str
    key:bytes
    revision:int

    def marker(self,identity):
        message=json.dumps(["v1",identity,self.incarnation],separators=(",",":")).encode()
        return hmac.digest(self.key,message,"sha256")


class Host:
    """Simulates a trusted store outside the candidate database."""
    def __init__(self):
        self.active={}

    def create(self,identity,file):
        if identity in self.active or file.exists():
            raise Denied("This example permits new installations only")
        binding=Binding(secrets.token_hex(16),secrets.token_bytes(32),0)
        db=sqlite3.connect(file)
        try:
            with db:
                db.execute("CREATE TABLE scope(marker BLOB NOT NULL)")
                db.execute("INSERT INTO scope VALUES(?)",(binding.marker(identity),))
            vault=BoundVault(db,identity,self,binding)
            self.active[identity]=binding
            return vault
        except BaseException:
            db.close()
            raise

    def open(self,identity,file):
        if identity not in self.active:
            raise Denied("No authorized binding")
        expected=self.active[identity]
        db=sqlite3.connect(file.resolve().as_uri()+"?mode=rw",uri=True)
        try:
            row=db.execute("SELECT marker FROM scope").fetchall()
            state=db.execute("SELECT revision FROM state WHERE row_id=1").fetchone()
            if len(row)!=1 or not hmac.compare_digest(row[0][0],expected.marker(identity)):
                raise Denied("Different vault")
            if not state or state[0]!=expected.revision:
                raise Denied("Store and authority disagree. Recovery required")
            return BoundVault(db,identity,self,expected)
        except BaseException:
            db.close()
            raise


class BoundVault(Vault):
    def __init__(self,db,identity,host,binding):
        self.identity=identity
        self.host=host
        self.binding=binding
        super().__init__(db,binding.incarnation,binding.key)

    def current(self):
        if self.host.active.get(self.identity) is not self.binding or self.revision!=self.binding.revision:
            raise Denied("Superseded installation or inconsistent revision")

    def gate(self,grant,now,*,purpose="postgame"):
        self.current()
        return super().gate(grant,now,purpose=purpose)

    def mutate(self,expected,op):
        self.current()
        changed=super().mutate(expected,op)
        if changed:
            self.binding.revision+=1
        self.current()
        return changed

    def grant(self):
        # Pretend the desktop has authenticated the owner.
        self.current()
        return Grant(self.profile,self.revision,30)


def exercise(folder):
    result={}
    def denied(name,op):
        try:
            op()
        except Denied:
            result[name]=True
            return
        raise AssertionError(name)

    def pending(v,g):
        return v.prepare(g,0,"fork","rapid",9)

    def insert(v):
        v.ingest([Moment("sample",5)],v.revision,trusted=True)

    # The bare storage class assumes its caller selects the right database.
    first=folder/"plain.sqlite"
    v=Vault(first,"first",secrets.token_bytes(32))
    insert(v)
    v.close()
    v=Vault(first,"second",secrets.token_bytes(32))
    answer=v.deliver(pending(v,Grant("second",v.revision,30)),0)
    assert answer["days"]==1
    result["unbound_wrong_file_exposed_days"]=answer["days"]
    v.close()

    host=Host()
    original=folder/"one.sqlite"
    archive=folder/"archive.sqlite"
    a=host.create("first",original)
    b=host.create("second",folder/"two.sqlite")
    insert(a)
    insert(b)
    old=pending(a,a.grant())
    denied("misrouted_file_rejected",lambda:host.open("second",original))
    denied("cross_profile_answer_rejected",lambda:b.deliver(old,0))
    other=Host()
    other.active["first"]=replace(host.active["first"],key=secrets.token_bytes(32))
    denied("incorrect_key_rejected",lambda:other.open("first",original))

    copy=sqlite3.connect(archive)
    a.c.backup(copy)
    copy.close()
    a.withdraw("sample",a.revision,user=True)
    denied("old_snapshot_rejected",lambda:host.open("first",archive))
    # The old file still has plaintext. Access control does not erase it.
    copy=sqlite3.connect(archive)
    result["raw_backup_rows_after_withdrawal"]=copy.execute("SELECT count(*) FROM moments").fetchone()[0]
    assert result["raw_backup_rows_after_withdrawal"]==1
    copy.close()
    reopened=host.open("first",original)
    assert reopened.deliver(pending(reopened,reopened.grant()),0)["days"]==0
    result["current_file_reopened_after_withdrawal"]=True
    reopened.close()
    # Simulate a crash between the local transaction and updating the trusted store.
    lagging=Host()
    lagging.active["first"]=replace(host.active["first"],revision=a.revision-1)
    denied("unresolved_commit_rejected",lambda:lagging.open("first",original))

    del host.active["first"]
    denied("retired_installation_read_rejected",lambda:a.grant())
    denied("retired_installation_write_rejected",lambda:insert(a))
    c=host.create("first",folder/"three.sqlite")
    insert(c)
    assert c.revision==old.grant.revision
    denied("same_revision_replacement_rejects_old_answer",lambda:c.deliver(old,0))
    denied("replacement_rejects_old_file",lambda:host.open("first",original))
    a.close()
    b.close()
    c.close()
    return {"synthetic":True,"results":result}


if __name__=="__main__":
    p=argparse.ArgumentParser()
    p.add_argument("--out",type=Path,default=Path("binding-results.json"))
    args=p.parse_args()
    with tempfile.TemporaryDirectory(dir=".") as d:
        text=json.dumps(exercise(Path(d)),indent=2)+"\n"
    print(text)
    args.out.write_text(text)
