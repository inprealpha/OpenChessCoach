"""Local CLI for a user-confirmed chess intention. No LLM or web dependency."""
from __future__ import annotations

import argparse
from dataclasses import replace
import json

import chess
import chess.engine

from exchange import compare
from plan import (
    AnyHomeMinor, Contact, Engine, ExactStep, Goal, HoldSquare, MATE, file_of, groups, least_cost_reply,
    ordinary, partitions, pawn_challenges, pawn_sources, price, propose, quiet,
    replay, shortlist, solve_together, sq, values,
)


def position(san):
    b=chess.Board()
    for move in san.split():
        if b.is_game_over():raise ValueError("History continues after the game ended")
        m=b.parse_san(move)
        if not m or m not in b.legal_moves:raise ValueError("An actual legal move is required")
        b.push(m)
    return b


def anatomy(b,target):
    """Facts after a proposal, opponent to move."""
    sources=pawn_sources(b,target,b.turn)
    captures={m.uci():b.san(m) for m in b.generate_legal_moves(to_mask=chess.BB_SQUARES[target])}
    cost=min((abs(file_of(s)-file_of(t)) for s in sources for t in sources[s]),default=None)
    return {
        "target":sq(target),
        "attacker":chess.COLOR_NAMES[b.turn],
        "legal_captures_now":captures,
        "pawn_attacks_now_including_pins":[sq(s) for s in b.attackers(b.turn,target)&b.pawns],
        "legal_pawn_challenges_now":[b.san(q) for q in pawn_challenges(b,target)],
        "pawn_immunity":"proved" if not sources else "not proved",
        "possible_origins_overestimate":{sq(s):[sq(t) for t in ts] for s,ts in sorted(sources.items())},
        "minimum_captures_lower_bound":cost,
    }


def availability(b, goals, replies=None):
    """An engine-free quantifier over the legal opponent choices."""
    counts = {name: 0 for name in goals}
    terminal = 0
    disagreements = []
    group_count = 0
    for q in list(b.legal_moves) if replies is None else replies:
        san = b.san(q)
        b.push(q)
        try:
            if b.is_game_over():
                terminal += 1
                continue
            buckets = partitions(b, goals.values())
            group_count += len(buckets)
            choices = {
                name: sum(len(moves) for sig, moves in buckets.items() if sig[i])
                for i, name in enumerate(goals)
            }
            for name, n in choices.items():
                counts[name] += int(n > 0)
            if min(choices.values()) == 0 < max(choices.values()):
                disagreements.append({"reply": san, "uci": q.uci(), "options": choices})
        finally:
            b.pop()
    return {
        "terminal_replies": terminal, "distinct_groups_across_replies": group_count,
        "available_after_this_many_live_replies": counts,
        "disagreement_count": len(disagreements),
        "unranked_legal_examples": disagreements[:3],
    }


def related_positions(b):
    """Legal same-move tests. Search history only when explicitly requested."""
    from twins import replace_push, sibling_options
    from restoration import options, restore
    root = b.copy()
    proposal = root.pop()
    if root.piece_type_at(proposal.from_square) != chess.KNIGHT or not quiet(root,proposal):
        raise ValueError("Related positions currently require a quiet knight move")
    first = [x for x in sibling_options(root,proposal) if x['level'] != x['base']]
    if first:
        choice = max(first, key=lambda x:(abs(x['level']-x['base']), x['index']))
        yield "different_push", replace_push(root,choice['index'])
    secondary = [x for x in options(root,proposal) if not x["control"]]
    if secondary:
        choice = max(secondary, key=lambda x:(min(x['i'],x['j']),x['i'],x['j']))
        yield "split_push", restore(root,choice['i'],choice['j'])


def related_facts(b,challenge=False):
    out = []
    for version, root in related_positions(b):
        m = root.parse_uci(b.peek().uci())
        view = {"kind": version, "root": root.fen(),
                "history_uci": [u.uci() for u in root.move_stack],
                "history_san": chess.Board().variation_san(root.move_stack),
                "proposal": m.uci(), "proposal_san": root.san(m)}
        root.push(m)
        view["after"] = root.fen()
        view["geometry"] = anatomy(root,m.to_square)
        if challenge:
            from witness import find
            view["pawn_test"]=find(root,m.to_square)
        out.append(view)
    return out


def query(san,played,instead=None,hold=None,backup=None,next_move=None,after=None):
    b=position(san)
    if b.is_game_over():
        raise ValueError("There is no live decision")
    root=b.fen()
    a=b.parse_san(played)
    if not a or a not in b.legal_moves:raise ValueError("Need a legal proposal")
    if sum(map(bool,(instead,hold,next_move)))!=1:
        raise ValueError("Choose a current alternative, a next step or a square")
    if backup and not hold:
        raise ValueError("A backup requires a square")
    goals={}
    labels={}
    header={"root":root,"history_uci":[m.uci() for m in b.move_stack],
            "side":chess.COLOR_NAMES[b.turn],"proposal":a.uci(),"proposal_san":b.san(a)}
    if next_move:
        b.push(a)
        step=chess.Move.from_uci(next_move)
        if not step or step.drop or b.color_at(step.from_square)!=(not b.turn):
            raise ValueError("Name a move by a friendly piece present after the proposal")
        goals["next"]=ExactStep(step,b.piece_type_at(step.from_square))
        labels["next"]="Play the exact move "+step.uci()+" on my next turn."
    elif instead:
        m=b.parse_san(instead)
        if not m or m not in b.legal_moves:raise ValueError("Need a legal alternative")
        g=propose(b,m)
        if not g and quiet(b,m) and b.piece_type_at(m.from_square)==chess.PAWN:
            g=Goal("advance",m.from_square,m.to_square,chess.PAWN)
        if not g:
            raise ValueError("No supported intention for the alternative. Clarify the next observable step.")
        if g.holds(b,a):
            raise ValueError("The proposal already fulfills this intention")
        header["immediate_alternative"]=dict(uci=m.uci(),san=b.san(m))
        goals["next"]=g
        labels["next"]="On my next turn, "+g.label()+"."
        if g.kind in ("space","lever","passed","advance") and g.src==a.from_square:
            goals["arrival"]=replace(g,src=a.to_square)
            labels["arrival"]="Reach "+sq(g.dst)+" with that same pawn via "+sq(a.to_square)+"."
        if g.kind=="develop":
            goals["any_minor"]=AnyHomeMinor()
            labels["any_minor"]="On my next turn, move any home-rank knight or bishop off the back rank."
        if g.kind=="lever":
            old=chess.BB_PAWN_ATTACKS[b.turn][g.dst] & b.pawns & b.occupied_co[not b.turn]
            goals["contact"]=Contact(g,old)
            labels["contact"]="Make that exact advance and still attack a pawn on "+"/".join(sq(s) for s in chess.SquareSet(old))+"."
        b.push(a)
    else:
        actor=b.turn
        b.push(a)
        target=chess.parse_square(hold)
        unit=b.piece_type_at(target)
        if b.color_at(target)!=actor or unit in (chess.PAWN,chess.KING):
            raise ValueError("The proposal must leave your nonpawn, nonking piece on the target")
        goals["keep"]=HoldSquare(target,unit)
        labels["keep"]=f"Keep this {chess.piece_name(unit)} on {hold} through the opponent's next two moves."
        if backup:
            helper=chess.parse_square(backup)
            if b.color_at(helper)!=actor or helper==target:
                raise ValueError("No distinct friendly backup there")
            goals["retake"]=HoldSquare(target,unit,helper)
            labels["retake"]=f"Also accept an immediate recapture from {backup} at the first exchange on {hold}."
        header["geometry"]=anatomy(b,target)
    if b.is_game_over():
        raise ValueError("The proposal ends the game")
    header["after"]=b.fen()
    header["conditional_goals"]=labels
    header["legal_reply_count"]=b.legal_moves.count()
    header["legal_scope"]="Availability includes losing moves. A legal option alone does not establish playing strength."
    if after:
        q=b.parse_san(after)
        if not q or q not in b.legal_moves:
            raise ValueError("The named defense must be legal after the proposal")
        header["specified_reply"]={"uci":q.uci(),"san":b.san(q)}
        header["availability"]=availability(b,goals,[q])
        b.push(q)
        try:
            if not b.is_game_over():
                header["specified_reply"]["legal_choices"]={
                    name:[b.san(m) for m in groups(b,goal)[0]] for name,goal in goals.items()
                }
        finally:
            b.pop()
    else:
        header["availability"]=availability(b,goals)
    return header,b,goals


def estimated_score(n):
    if abs(n)>MATE//2:
        return {"mate_for":"actor" if n>0 else "opponent"}
    return {"cp":n}


def example(b,rows,q,anchor):
    move=b.parse_uci(q)
    entry={"reply_uci":q,"reply":b.san(move),"quiet":quiet(b,move)}
    k,r,u=values(rows[q])
    if abs(u)>MATE//2 or (anchor is not None and abs(anchor)>MATE//2):
        entry["unsupported"]="Forced mate touches the comparison"
        return entry
    if anchor is not None:
        entry["opponent_cost_cp"]=u-anchor
    if abs(k)<MATE//2:
        entry["execution_cost_on_this_reply_cp"]=u-k
    b.push(move)
    try:
        entry["position"]=b.fen()
        for label,item in zip(["execute","decline"],rows[q]):
            if not item:
                entry[label]=None
                continue
            cp,pv,d=item
            line=[chess.Move.from_uci(s) for s in pv.split()]
            entry[label]={**estimated_score(cp),"depth":d,"uci":pv,"line":b.variation_san(line)}
        return entry
    finally:
        b.pop()


def answer(b,rows):
    t,q,c,v=price(rows)
    if abs(v)>MATE//2:
        return {"unsupported":"The ordinary comparison involves a forced mate."}
    result={"actor_anchor_cp":v,
            "hypothetical_premium_cp":{str(n):price(rows,n)[0] for n in (50,100,150)},
            "critical_at_100":example(b,rows,q,v),
            "ordinary":example(b,rows,ordinary(rows)[0],v)}
    threshold=least_cost_reply(rows)
    if threshold and threshold[0] < MATE//2:
        cost,defense=threshold
        result["least_concession_to_put_goal_50cp_below_anchor"]={
            "cost_cp":cost,"reply":b.san(b.parse_uci(defense)),"reply_uci":defense}
    # Show a quiet alternative only if economic cost is low and the intended
    # step can be executed within 20 cp of adapting on that exact branch.
    for u in ordinary(rows):
        k,r,free=values(rows[u])
        if u!=q and free-v<=30 and free-k<=20 and quiet(b,b.parse_uci(u)):
            result["possible_control"]=example(b,rows,u,v)
            break
    return result


def shared_reply(b,goals,result):
    """Compare goals against exactly the same defensive move."""
    first=next(iter(result.values()))
    t,q,_,v=price(first)
    m=b.parse_uci(q)
    shared={"reply":b.san(m),"reply_uci":q,
            "examples":{k:example(b,rows,q,v) for k,rows in result.items()}}
    b.push(m)
    try:
        shared["legal_actor_choices"]=b.legal_moves.count()
        shared["legal_executions"]={k:len(groups(b,g)[0]) for k,g in goals.items()}
    finally:
        b.pop()
    return shared


def root_check(b,eng,header,nodes):
    """Keep gross playing value separate from hypothetical commitment cost."""
    root=b.copy()
    played=root.pop()
    inputs={"unrestricted":None,"proposal":[played]}
    if "immediate_alternative" in header:
        inputs["immediate_alternative"]=[root.parse_uci(header["immediate_alternative"]["uci"])]
    return evaluate_roots(root,eng,inputs,nodes)


def evaluate_roots(root,eng,inputs,nodes):
    result={}
    for label,allowed in inputs.items():
        cp,pv,d=eng.search(root,nodes,moves=allowed,pvlen=5)[0]
        line=[chess.Move.from_uci(m) for m in pv.split()]
        result[label]={**estimated_score(cp),"depth":d,"uci":pv,"line":root.variation_san(line)}
    return result


def analyze(san,played,instead=None,hold=None,backup=None,mode="full",nodes=8192,related=False,next_move=None,after=None,test=None,challenge=False,lines=4):
    if lines not in (1,4,6,8) or (lines!=4 and (after or mode!="ordinary")):
        raise ValueError("The line count applies to ordinary mode without a named defense")
    header,b,goals=query(san,played,instead,hold,backup,next_move,after)
    if test:
        if not hold or not after:
            raise ValueError("Testing candidate continuations requires a square and a named defense")
        header["continuations"]=compare(b,header["specified_reply"]["uci"],test,chess.parse_square(hold))
    if challenge:
        if not hold or after:
            raise ValueError("Use --challenge with a posted knight before specifying a defense")
        from witness import find
        header["pawn_test"]=find(b,chess.parse_square(hold))
    if related:
        if not hold or b.peek().to_square!=chess.parse_square(hold):
            raise ValueError("Use --related with a knight landing on the named square")
        header["related_tests"]=related_facts(b,challenge)
    if mode=="facts":
        return header
    if mode not in ("full","short","ordinary") or nodes<384:
        raise ValueError("Use facts, full, ordinary or short mode and at least 384 nodes")
    if header["availability"]["terminal_replies"]:
        header["estimates_unavailable"]="A reply ends the game before the planned next turn."
        return header
    try:
        eng=Engine()
    except (OSError,chess.engine.EngineError):
        header["estimates_unavailable"]="The local engine could not start. Only the legal checks are available."
        return header
    try:
        header["root_checks"]=root_check(b,eng,header,nodes*2)
        for twin in header.get("related_tests",[]):
            peer=replay(" ".join(twin["history_uci"]))
            peer.push_uci(twin["proposal"])
            twin["root_checks"]=root_check(peer,eng,twin,nodes*2)
        replies=None
        if after:
            replies=[b.parse_uci(header["specified_reply"]["uci"])]
        elif mode=="ordinary":
            budget=384*header["availability"]["distinct_groups_across_replies"]
            candidates=eng.search(b,budget,k=lines)
            replies=[b.parse_uci(row[1]) for row in candidates]
        elif mode=="short":
            skim=solve_together(b,goals,eng,384)
            ids=set(q for rows in skim.values() for q in shortlist(rows))
            replies=[b.parse_uci(q) for q in sorted(ids)]
        result=solve_together(b,goals,eng,nodes,replies,pvlen=6)
        if test:
            defense=header["specified_reply"]["uci"]
            header["continuations"]=compare(b,defense,test,chess.parse_square(hold),eng,nodes)
            branch=b.copy()
            branch.push_uci(defense)
            checks={"unrestricted":None}
            checks.update({san:[branch.parse_san(san)] for san in header["continuations"]})
            header["continuation_checks"]=evaluate_roots(branch,eng,checks,nodes*2)
        header["search"]={"engine":eng.engine.id["name"],"mode":mode,
                          "evaluated_replies":len(next(iter(result.values()))),"nodes_per_group":nodes,
                          "selected_replies":[b.san(m) for m in replies] if replies else "all",
                          "nodes_per_root_check":nodes*2,"total_nodes":eng.nodes,"cold_calls":eng.calls}
        header["limits"]=[
            "Use root_checks for the original move's playing value.",
            "A blank execute or decline field means no such legal response in this branch.",
            "Every distinct move group receives a finite search. Scores and lines may change.",
            "Treat the intended goal as conditional until the player confirms it.",
        ]
        if after:
            q=header["specified_reply"]["uci"]
            header["estimates"]={name:example(b,rows,q,None) for name,rows in result.items()}
            header["limits"].append("Only the named opponent reply was tested against the plan.")
        else:
            header["estimates"]={name:answer(b,rows) for name,rows in result.items()}
            if len(goals)>1:
                header["same_defense"]=shared_reply(b,goals,result)
            header["limits"].append("The hypothetical premium ranks replies. It can be zero for a losing proposal.")
            if mode in ("ordinary","short"):
                header["limits"].append("The shortlist may omit replies. Absence of a counterexample is inconclusive.")
        if hold:
            header["limits"].append("The surviving-piece test counts even economically terrible captures.")
        base=header["root_checks"]["unrestricted"].get("cp")
        tested=header["root_checks"]["proposal"].get("cp")
        if base is not None and tested is not None:
            header["proposal_gap_cp"]=base-tested
            if base-tested>=100:
                header["limits"].append("The proposal trails the unrestricted search by at least 100 cp. Avoid endorsing it.")
        if not after and tested is not None:
            anchor=next(iter(header["estimates"].values())).get("actor_anchor_cp")
            if anchor is not None and abs(anchor-tested)>50:
                header["limits"].append("The direct and grouped searches differ by over 50 cp. Treat the estimates as unstable.")
        return header
    except (OSError,chess.engine.EngineError,TimeoutError,ValueError) as exc:
        for key in ("estimates","same_defense","search"):
            header.pop(key,None)
        header["estimates_unavailable"]="Grouped search did not finish. "+str(exc)
        return header
    finally:
        try:
            eng.close()
        except (OSError,chess.engine.EngineError,TimeoutError):
            pass


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--history",required=True,help="Space-separated SAN without move numbers")
    p.add_argument("--played",required=True)
    either=p.add_mutually_exclusive_group(required=True)
    either.add_argument("--instead")
    either.add_argument("--hold")
    either.add_argument("--next",dest="next_move",help="Exact next step in UCI, e.g. a3c2")
    p.add_argument("--backup")
    p.add_argument("--test",nargs="+",help="Your candidate replies in SAN after the named defense")
    p.add_argument("--after",help="Test only this specified defense in SAN")
    p.add_argument("--mode",choices=["facts","ordinary","short","full"],default="full",
                   help="Rules only, ordinary engine variations, goal-aware shortlist or all replies")
    p.add_argument("--lines",type=int,default=4,choices=(1,4,6,8),help="Number of ordinary engine replies")
    p.add_argument("--nodes",type=int,default=8192)
    p.add_argument("--related",action="store_true",help="Find controlled, legal pawn-position tests for a knight landing")
    p.add_argument("--challenge",action="store_true",help="Check permanent pawn immunity or find a cooperative legal capture")
    a=p.parse_args()
    try:
        print(json.dumps(analyze(a.history,a.played,a.instead,a.hold,a.backup,a.mode,a.nodes,a.related,a.next_move,a.after,a.test,a.challenge,a.lines),indent=2))
    except ValueError as exc:
        p.error(str(exc))


if __name__=="__main__":main()
