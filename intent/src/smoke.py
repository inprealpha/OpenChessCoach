"""Optional live-engine integration checks at the documented budgets."""
from ask import analyze
from demo import PREFIX
from tempo import PREFIX as SECOND


def run():
    primary=analyze(PREFIX.format('e5'),'Nd5',hold='d5',backup='e4',mode='full',nodes=65536,related=True)
    assert "estimates" in primary,primary.get('estimates_unavailable')
    assert primary["search"]["evaluated_replies"]==35
    assert primary["estimates"]["keep"]["hypothetical_premium_cp"]["100"]>=primary["estimates"]["retake"]["hypothetical_premium_cp"]["100"]
    print("Two meanings",primary["same_defense"]["reply"],primary["same_defense"]["legal_executions"],primary["search"])
    for twin in primary["related_tests"]:
        print(twin["kind"],twin["geometry"]["legal_pawn_challenges_now"],twin["root_checks"])
    versions=analyze(PREFIX.format('e5'),'Nd5',hold='d5',backup='e4',after='Nf6',test=['Bg5','c4'],nodes=65536)
    costs={m:entry['estimates']['cost_to_opponent_of_taking_cp'] for m,entry in versions["continuations"].items()}
    assert costs["Bg5"]>costs["c4"]
    assert set(versions["continuation_checks"])=={"unrestricted","Bg5","c4"}
    print("Capture costs",costs)
    before="d4 d5 Nc3 c6 Bf4 Nd7 e4 dxe4 Nxe4"
    choices=analyze(before,'Nb6',instead="Ngf6",after="Qe2",nodes=65536)
    assert choices["search"]["evaluated_replies"]==1
    assert choices["estimates"]["next"]["reply"]=="Qe2"
    assert choices["estimates"]["next"]["execute"]["uci"].split()[0] in ("g8h6","g8f6")
    print("Conditional development",choices["estimates"])
    ordinary=analyze(before,'Nb6',instead="Ngf6",mode="ordinary")
    assert ordinary["search"]["evaluated_replies"]==4
    assert "estimates" in ordinary
    print("Ordinary four",ordinary["search"])
    broader=analyze(before,'Nb6',instead="Ngf6",mode="ordinary",lines=8)
    assert broader["search"]["evaluated_replies"]==8
    print("Ordinary eight",broader["search"])
    response=analyze(PREFIX.format("e5")+" Nd5 Nf6","c4",next_move="a3c2",after="b4",nodes=16384)
    assert response["estimates"]["next"]["execute"]["uci"].startswith("a3c2")
    print("Conditional escape",response["estimates"])
    short=analyze("e4 e5","d3",instead="d4",mode="short")
    assert short["estimates"]["next"]["critical_at_100"]["execute"] is None
    assert short["estimates"]["next"]["hypothetical_premium_cp"]["100"]==100
    assert short["search"]["evaluated_replies"]<=12
    print("Shortlist",short["search"])
    g4=analyze(SECOND,"Rg1",instead="g4",after="Nb6",nodes=65536)
    assert g4["estimates"]["next"]["execute"]["uci"].startswith("g2g4")
    print("Second case",g4["estimates"])


if __name__=="__main__":run()
