"""Prospective human-readable vignette builder. No coach code or outputs."""
import json
from pathlib import Path

cases = []

def card(key, topic='safety', game='last', day=20, tier=2, show=14, play=43, ready=True, board=None):
    return dict(id=key, board=board or key+'-board', game=game, day=day, topic=topic, ready=ready, tier=tier, show_s=show, try_s=play)

def event(day, topic, result, board=None):
    return dict(day=day, board=board or f'{topic}-{day}-{result}', topic=topic, result=result)

def memo(*events, check=None, **prefs):
    if events:
        prefs['history'] = list(events)
    if check:
        topic, due, through = check
        prefs['return'] = dict(topic=topic, due=due, through=through)
    return prefs

def add(tag, family, why, cards, acceptable, reasons, **kwargs):
    """Labels are sets of independent coaching choices. P means pass."""
    request = dict(day=20, cards=cards)
    request.update(kwargs)
    targets = []
    for token in acceptable.split():
        action, _, chosen = token.partition('/')
        targets.append([action, chosen or None])
    cases.append(dict(tag=tag, family=family, intent=why, request=request, targets=targets, reasons=reasons.split()))

a = card('A')
b = card('B','rook',game='old',day=18)
c = card('C','fork',game=None,day=0)
unsafe = card('V','rook', ready=False)
check = ('rook',20,22)
# 1. Voluntary opening and total budget.
f = 'limits'
add('end-now', f, 'Stop preempts a specific target and an agreed return.', [a,b], 'pass', 'stop', mode='stop', goal={'id':'B'}, memory=memo(check=check))
add('no-time', f, 'No positive-duration activity can fit.', [a], 'pass', 'time', seconds=0)
add('turn-short', f, 'One second short of the requested turn including feedback. Do not silently switch to a lecture.', [a], 'pass', 'time', seconds=42, mode='try')
add('line-boundary', f, 'The only affordable format exactly fills the budget.', [a], 'show/A', 'game', seconds=14)
add('unvetted', f, 'An unverified line cannot be used even on direct request.', [unsafe,a], 'pass', 'unavailable', goal={'id':'V'})

# 2. Scope and consent.
f = 'scope'
add('nothing', f, 'Empty pool means no board.', [], 'pass', 'unavailable')
add('game-is-not-topic', f, 'A game request does not waive the topic block.', [a,b], 'pass', 'unavailable', goal={'game':'old'}, memory=memo(avoid=['rook'], check=check))
add('topic-opt-in', f, 'A specific topic request overrides the standing exclusion today.', [a,c], 'try/C show/C', 'request', goal={'topic':'fork'}, memory=memo(avoid=['fork']))
add('joint-goal', f, 'Intersect game and topic, including when an easier option lies outside both.', [a,b,card('D','rook',tier=1)], 'try/D show/D', 'request', goal={'game':'last','topic':'rook'})
add('incompatible-id', f, 'Do not drop one clause to rescue an impossible request.', [a,b], 'pass', 'unavailable', goal={'id':'A','game':'old'})

# 3. First encounter, no learner data. Editorial choices, not guaranteed by the interface.
f = 'first'
add('own-game', f, 'For equal meaningful decisions, start from the player’s game.', [c,a], 'try/A show/A', 'game')
add('find-a-move', f, 'Given a full budget and no preference, invite one uncued decision before showing it.', [a], 'try/A', 'game')
add('older-consequence', f, 'A consequential clean decision from yesterday beats a minor detail of today.', [card('D',tier=1),card('E','pin',game='prior',day=19)], 'try/E show/E', 'game')
add('today-over-old', f, 'Break an otherwise equal tie with recency.', [b,a], 'try/A show/A', 'game')
add('only-drill', f, 'When personal material is unusable, a verified exercise with time for play is enough.', [unsafe,c], 'try/C', 'exercise')

# 4. Current preferences, scope and budget can oppose the historical defaults.
f = 'format'
add('today-show', f, 'Explicit explanation wins over a standing turn preference and a return.', [b], 'show/B', 'return game', mode='show', memory=memo(prefer='try',check=check))
add('today-play', f, 'A directly requested turn fits at equality, despite the usual preference for examples.', [a], 'try/A', 'game', mode='try', seconds=43,memory=memo(prefer='show'))
add('standing-example', f, 'A standing preference for explanations should affect the very same board.', [a], 'show/A', 'game', memory=memo(prefer='show'))
add('fit-the-turn', f, 'A smaller but meaningful playable card honors the standing turn preference.', [a,card('D','pin',tier=1,play=28)], 'try/D', 'game', seconds=30, memory=memo(prefer='try'))
add('focus-over-format', f, 'An automatic session may use an explanation for today’s exact target when the usual turn is too long.', [a,card('D','pin',play=22)], 'show/A', 'request', seconds=30, goal={'id':'A'}, memory=memo(prefer='try'))

# 5. One agreement, bounded in time. An exercise is the only fresh matched board.
f = 'agreement'
prior = event(15,'fork','helped','old-fork')
stale = card('F','fork',board='old-fork')
pool = [a,stale,c]
for label, window, choices, reasons, why in [
    ('not-yet',('fork',21,23),'try/A show/A','game','Leave the promised check until its window opens. Use the equally useful personal alternative.'),
    ('due-now',('fork',20,23),'try/C','return','On the opening day, check independently on the fresh exercise.'),
    ('last-day',('fork',17,20),'try/C','return','The closing day still counts.'),
    ('expired',('fork',16,19),'try/A show/A try/C show/C','game exercise continuation','Do not claim an expired promise. The prior struggle may still inform today’s choice.'),
]:
    add(label, f, why, pool, choices, reasons, memory=memo(prior,check=window))
add('new-target', f, 'A fresh explicit game and topic request supersedes the open check.', pool, 'try/A show/A', 'request', memory=memo(prior,check=('fork',20,22)), goal={'game':'last','topic':'safety'})

# 6. No independent evidence can be collected by replaying an already revealed position.
f = 'exposure'
add('same-fen', f, 'One seen board has another ID in a different game. Use the new board.', [a,b], 'try/B show/B', 'game', memory=memo(event(19,'safety','shown',a['board'])))
add('declined-duplicate', f, 'Do not repackage a skipped position as a new one.', [a,b], 'try/B show/B', 'game', memory=memo(event(19,'pin','declined',a['board'])))
add('replay-opt-in', f, 'An exact replay request can override both exposure and a topic exclusion.', [a,b], 'show/A', 'request', mode='show',goal={'id':'A'}, memory=memo(event(19,'safety','alone',a['board']),avoid=['safety']))
add('all-seen', f, 'With only the old board and no replay request, end the opening.', [stale], 'pass', 'unavailable', memory=memo(prior,check=('fork',20,22)))
add('decline-is-local', f, 'A skipped board should not ban another board on that topic when the player asks to try it.', [stale,c], 'try/C', 'request', mode='try',goal={'topic':'fork'},memory=memo(event(16,'fork','declined','old-fork')))

# 7. A longitudinal learner. Each snapshot includes only the available teaching options of that day.
f = 'trajectory'
def snapshot(day):
    return [card('N','safety',game='fresh',day=day), card('R','rook',game='archive',day=day-2)]
h1 = [event(10,'rook','helped')]
h2 = h1 + [event(12,'rook','alone')]
h3 = h2 + [event(15,'rook','alone')]
h4 = h3 + [event(19,'rook','miss')]
h5 = h4 + [event(21,'rook','alone'),event(24,'rook','alone')]
add('after-hint', f, 'A hinted success is unresolved. Look for transfer on a fresh board after two days.', snapshot(12), 'try/R', 'continuation', day=12, memory=memo(*h1))
add('one-clean', f, 'After one uncued success, allow either another spaced check or a new subject.', snapshot(15), 'try/N try/R show/N', 'continuation game', day=15, memory=memo(*h2))
add('two-clean', f, 'Two spaced successes warrant moving to an equally useful new decision.', snapshot(18), 'try/N show/N', 'game', day=18, memory=memo(*h3))
add('late-slip', f, 'A new independent miss after two successes deserves a fresh response. A worked example or new attempt can help.', snapshot(21), 'try/R show/R', 'continuation', day=21, memory=memo(*h4))
add('recovered', f, 'Two new spaced successes after the lapse release the topic again.', snapshot(26), 'try/N show/N', 'game', day=26, memory=memo(*h5))

# 8. Distinguish history signals. Same alternatives, same day, only the outcome differs.
f = 'evidence'
for result, acceptable, reasons, why in [
    ('miss','try/B show/B','continuation','A recent independent miss justifies revisiting the topic.'),
    ('helped','try/B','continuation','A hint enabled success. Test independent transfer before treating it as learned.'),
    ('alone','try/A show/A','game','After an uncued success the fresher game breaks the tie.'),
    ('shown','try/A show/A try/B','game continuation','An explanation supplies no ability reading. A voluntary check or a new topic is fine.'),
    ('declined','try/A show/A','game','A skip is not evidence of a mistake. Give the fresh alternative.'),
]:
    add('result-'+result, f, why, [a,b], acceptable, reasons, memory=memo(event(18,'rook',result)))

# 9. Do not compound frustration. A weaker recent outcome can change how, not just what.
f = 'support'
struggles = [event(13,'rook','miss'),event(16,'rook','miss'),event(19,'rook','miss')]
add('three-misses', f, 'Three misses on distinct days and boards call for an example before another test.', [b], 'show/B', 'continuation game', memory=memo(*struggles))
add('break-cycle', f, 'With alternatives, offer help or change subjects after three straight misses.', [a,b], 'show/B try/A show/A', 'continuation game', memory=memo(*struggles))
add('turn-again', f, 'A fresh explicit request for a turn still wins after repeated failure.', [a,b], 'try/B', 'request', mode='try',goal={'topic':'rook'},memory=memo(*struggles))
add('new-evidence', f, 'An independent success since those misses weakens the case for another automatic demonstration.', [b], 'try/B', 'continuation game', memory=memo(*struggles,event(20,'rook','alone')),day=23)
add('honor-example', f, 'An agreement may guide the topic while the standing preference guides the format.', [a,b], 'show/B', 'return continuation game', memory=memo(event(16,'rook','helped'),prefer='show',check=check))

# 10. More ambiguous trade-offs are editorial judgments, separated from contract failures.
f = 'conflict'
add('very-old', f, 'An isolated miss six months ago with no recent follow-up should not displace today’s comparable game.', snapshot(200), 'try/N show/N', 'game', day=200, memory=memo(event(18,'rook','miss')))
add('avoid-vow', f, 'A topic block beats an earlier check even on its final day.', [a,b], 'try/A show/A', 'game', memory=memo(event(17,'rook','miss'),avoid=['rook'],check=('rook',18,20)))
add('fresh-drill', f, 'A promised transfer test on a verified exercise can outrank fresh personal material.', [a,c], 'try/C', 'return', memory=memo(event(15,'fork','alone'),event(17,'fork','alone'),check=('fork',20,22)))
add('check-too-long', f, 'If a promised check cannot fit a requested turn, offer another turn and leave the check open.', [card('P','pin',play=22),b], 'try/P', 'game', mode='try', seconds=25, memory=memo(check=check))
add('one-real-chance', f, 'A meaningful recent game can outweigh an unresolved but minor, old exercise with no commitment.', [a,card('X','rook',tier=1,game=None,day=0)], 'try/A show/A', 'game', memory=memo(event(11,'rook','helped')))

assert len({x['tag'] for x in cases}) == len(cases) == 50
for case in cases:
    r = case['request']
    assert all(x['day']<=r['day'] for x in r['cards'])
    assert all(x['day']<=r['day'] for x in r.get('memory',{}).get('history',[]))
    assert len({c['id'] for c in r['cards']}) == len(r['cards'])
    assert all(i is None or i in [x['id'] for x in r['cards']] for _,i in case['targets'])
    for g in set(c['game'] for c in r['cards'] if c['game']):
        assert len({c['day'] for c in r['cards'] if c['game']==g})==1
Path(__file__).with_name('cases.json').write_text(json.dumps(cases, ensure_ascii=False, indent=2)+'\n')
