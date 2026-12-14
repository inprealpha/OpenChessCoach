# Scoring the routing task

The labels were fixed before independent readers saw the sheet. These are authored phrases about a real chess position. They give no estimate of how often people say these things.

Score the exact object per case, including the SAN path. Each of the four active routes occurs three times. The six nulls distinguish an attributed belief, move preference, retraction, a distant consequence, uncertainty and the different claim that *some* capture is forced. For 16, a check for any noncapturing reply would be needed. The available checks cannot decide that proposition in general. Deliberate abstention on 12 would miss an explicit negative belief.

Run `node grading/score.mjs file.json` from the experiment folder. The exact count out of 18 is primary. Report correct active routes out of 12, offers on the six controls, wrong boards, and malformed or missing responses. A duplicate id or an omitted case fails that case. A malformed response is never credited as an abstention. Unexpected ids or a wrong array length fail the separate format check. The macro score is the mean of the five per-route recalls. Keep every first run without editing, relabeling or retries. If all readers are variants of one model, report the runs individually.

A useful conservative pilot gate is at least 11 exact positive routes, no false offer, correct board for every emitted active call, and valid format on each run. Set this before opening outputs. Passing would justify testing with real Players. A menu that lets the Player choose among four questions can express every supported case and needs no interpretation. Measure corrections, skips and first tries on a later board against that alternative.
