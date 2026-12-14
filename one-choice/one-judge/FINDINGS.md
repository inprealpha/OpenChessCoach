# Review of the opening choice

The blind ordering put A just ahead of B. After that judgment was recorded, the key identified A as `coach.decide` and B as `coach.baseline`. A separate run of `lesson.select` matched B on every response. The scores are agreement with one model reviewer's prospective judgments on synthetic inputs. They do not measure learning or player preference.

| Policy | Hard failures | Learner context | First encounter | All choices | Choices with accepted reasons |
| --- | ---: | ---: | ---: | ---: | ---: |
| A · decide | 0 | 29/35 | 4/5 | 43/50 | 43/50 |
| B · baseline | 0 | 28/35 | 4/5 | 42/50 | 42/50 |
| Supplemental · select | 0 | 28/35 | 4/5 | 42/50 | 42/50 |

## What changed

Forty-nine of the fifty answers agreed exactly. On the one disagreement the player had missed three different rook positions over the previous week. A single fresh rook position was available. A offered a 14-second explanation. B offered a 43-second turn. The reference choice favored an explanation. Accepting either response in that one judgment would erase the lead.

With a newer personal alternative available, all three policies chose that alternative after three misses. They also did so when the most recent result was changed among five different observations, and throughout five snapshots of improvement, a lapse and recovery. The choice of a fresh, equally consequential personal alternative obscured any effect of those history changes. These trials cannot establish how the policies would react when other priorities are equal.

## Where all three departed from the references

| Case or cases | Observed behavior | Reference judgment |
| --- | --- | --- |
| older-consequence | Picked a small decision in the latest game | Favor the major decision a day earlier |
| focus-over-format | Passed when a usual turn needed 43 seconds and the player had 30 | Offer the 14-second explanation for the requested position |
| after-hint, result-helped | Chose the newer unrelated game | Ask for uncued transfer on another board |
| late-slip, result-miss | Chose the newer unrelated game | Respond to the recent miss |
| honor-example | Showed a different topic during an agreed check window | Show a fresh board on the agreed topic |

The last case is ambiguous. Showing the check board could compromise a later test. The reference assumed a distinct future check could be found. A one-decision interface cannot reveal whether a check was deferred or forgotten.

No input mutations, order-dependent outputs or nondeterministic responses were observed. The matching choices included explicit restrictions and the opening and closing day of an agreed return.

## Reproducibility

See METHOD.md for the ordering and teaching assumptions. The prospective files and their hashes are in frozen.sha256. The raw answers are in paired.json and third.json. The two policy source digests follow.

| Source | SHA-256 |
| --- | --- |
| coach.py | dfaed8e57976cd66885dc86fda3ff4a06f34b36b262ea5aa47f5687bda1d2853 |
| lesson.py | 20a9b4f4b25129c2c9b603fc2ef63d2738af31966c2ad3ade34790504bd32218 |
