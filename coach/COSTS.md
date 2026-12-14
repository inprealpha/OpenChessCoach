# Votes, work and timing

[Findings](README.md) · [Methods and checks](METHODS.md) · [Raw measurements](data/work.jsonl)

## Resolution and preference

Each row reports passing votes, questions with unanimous passes, judge flags for serious errors, preference credit and outright first choices. A judge can prefer one incomplete answer over another. Rounds 1–3 share a preference across tied leaders. In round 4 each tie counts separately.

| Round | Method | Pass votes | Unanimous | Error flags | Preference credit | Sole first |
|---|---|---:|---:|---:|---:|---:|
| 1 | Board | 21/24 | 7/8 | 0 | 0 | 0 |
| 1 | Brief | 19/24 | 6/8 | 0 | 2 | 2 |
| 1 | Curated | 24/24 | 8/8 | 0 | 13.5 | 13 |
| 1 | Lines | 24/24 | 8/8 | 0 | 7.5 | 7 |
| 1 | Verbatim | 21/24 | 7/8 | 0 | 1 | 1 |
| 2 | Board | 29/36 | 9/12 | 3 | 1 | 0 |
| 2 | Brief | 30/36 | 10/12 | 3 | 7.5 | 7 |
| 2 | Lines | 35/36 | 11/12 | 1 | 13 | 10 |
| 2 | Intent | 36/36 | 12/12 | 0 | 14.5 | 13 |
| 3 | Base | 56/64 | 13/16 | 0 | 7.17 | 3 |
| 3 | Cue | 63/64 | 15/16 | 0 | 15.33 | 6 |
| 3 | Counts | 63/64 | 15/16 | 0 | 16.67 | 4 |
| 3 | List | 63/64 | 15/16 | 0 | 24.83 | 15 |
| 4 | Base | 52/64 | 13/16 | 8 | 24 | 24 |
| 4 | Revision | 53/64 | 13/16 | 4 | 20 | 20 |

There were 1/24, 6/36, 36/64 and 20/64 tied ballots respectively. Eight round 3 ballots tied all four methods. R3-08 contained only two distinct texts across four methods. In round 4 the four panels' base/revision/tie counts were 6/5/5, 6/3/7, 4/5/7 and 8/7/1. By question, base led on preferences nine times and revision six, with one tie. No recorded spoiler flag was positive. Only three prompts requested hints, all within Why questions.

There were 49 distinct starting positions using the first four FEN fields. R1-01 and R1-08 intentionally repeated a board for a hint. R4-13 repeats R1-06 and R4-05 repeats R3-15. Related positions also cross rounds. Playing `Nxd5` in R1-06 gives R2-09, and `Ke7` in R2-04 gives R3-10. R1-02 occurs in one public app fixture and R4-06 in three. Novel wording offers limited protection against familiar positions.

## Information costs in the trials

All sizes are UTF-8 bytes summed over one method in one round. Compact JSON is used for structured records. Packet includes the question. Exchange counts the query and result once, including refusals. Output measures text alone for rounds 1–2 and the whole structured reply for rounds 3–4. Words count whitespace-separated items in answer text. These measurements exclude provider wrappers, repeated conversation history, hidden processing, billing rules and transport.

| Round | Method | Packet | Exchange | Answered / attempted | Output | Words |
|---|---|---:|---:|---:|---:|---:|
| 1 | Board | 1,980 | 0 | 0/0 | 1,391 | 247 |
| 1 | Brief | 13,772 | 0 | 0/0 | 1,402 | 256 |
| 1 | Curated | 3,128 | 0 | 0/0 | 1,510 | 273 |
| 1 | Lines | 2,612 | 7,601 | 18/19 | 1,548 | 273 |
| 1 | Verbatim | — | 0 | 0/0 | 1,739 | 322 |
| 2 | Board | 3,701 | 0 | 0/0 | 3,258 | 590 |
| 2 | Brief | 17,839 | 0 | 0/0 | 3,082 | 567 |
| 2 | Lines | 3,701 | 10,496 | 27/27 | 3,135 | 575 |
| 2 | Intent | 3,701 | 98,964 | 90/97 | 3,275 | 590 |

Common instructions, bespoke tool guidance and preparation are excluded here. The curated and copied contrasts cost work to prepare. The first round lacks a complete search count for initial evidence. Lines ran 17 searches in round 1 and 26 in round 2. The round 2 brief logged 45 analysis requests over 31 distinct boards. Intent made 72 inspections and 25 structured tests. Its nine scout requests ran eight searches totaling 64,044 nodes. Seven requests failed across inspections and tests, including overlong lines, ambiguous or illegal notation and a malformed starting position. The recorded structured exchanges include original request text and timing metadata. Smaller search counts can coexist with much larger prompts.

| Round | Method | Answered / attempted | New search keys | Guide once | Guide per question | Output | Words |
|---|---|---:|---:|---:|---:|---:|---:|
| 3 | Base | 37/38 | 53 | 79,844 | 274,289 | 5,489 | 561 |
| 3 | Cue | 38/40 | 55 | 81,621 | 279,711 | 5,099 | 491 |
| 3 | Counts | 39/39 | 59 | 89,117 | 292,397 | 5,246 | 509 |
| 3 | List | 41/42 | 56 | 100,094 | 306,554 | 4,962 | 515 |
| 4 | Base | 41/42 | 64 | 88,380 | 282,825 | 5,407 | 611 |
| 4 | Revision | 42/43 | 59 | 95,022 | 291,462 | 4,722 | 493 |

Both guide columns include **all** packets and exchanges. They differ in whether the instructions and schema count once per batch or afresh for each answer. A key combines FEN, depth and requested number of candidate lines. New keys are distinct within a case, excluding initial keys, summed over cases. Add 46 initial keys per method in round 3 or 49 in round 4. These are requests for analysis that can hit a cache. In round 4 both methods logged 79 additional lookups before deduplication. The revision repeated exact questions on 09 and 12. One round 3 counts response on 02 reported one question left after its third accepted call. Serial replay gives zero. No case exceeded the budget.

## Hold the questions fixed

Changing what the model sees can change what it asks. Three paired measurements separate some of those effects.

1. **Rule evidence.** Reusing the 38 round 3 baseline calls, packet and exchange sizes excluding guides were 66,881 bytes for base, 72,861 for counts and 81,728 for the legal list. On the list method's own calls, origin maps cost 9,482 bytes, including 2,192 for identical maps repeated within a question. Keeping only king moves and captures would take 2,676 bytes for that field. It would lose quiet knight arrivals on R3-01 and the evidence that a pawn cannot advance on R3-16.
2. **Scripted app.** Five [fixed depth-10 workloads](data/matched.jsonl) used real local Stockfish and a scripted Coach on BASE and INTERMEDIATE. Both answered eight of nine questions and made 20 searches including seven through the tool. The combined input grew from 82,661 to 84,933 bytes, 2.75%. That measure omits the study's 43-byte schema introduction. After `Bxf3` in S-03, only one of 42 legal moves recaptures, yet the guard stripped an ungraded `Qxf3` and its arrow. S-04 asked about that move on two branches. Both grades were Blunder. After `Bxf3` the queen goes for a bishop, after `gxf3` for a pawn. Seven more [scripted pin checks](data/pins.jsonl) on PIN produced nine answers and six refusals. The files preserve observations. The board script rechecks legality and totals without launching the app.
3. **Final code.** The optional matched replay sends every logged round 3 and 4 query to the plain app on BASE and FIX with a persistent service per case and a fresh guide per answer. Across 159 round 3 calls there was one new refusal. Search lookups changed from 407 to 406 and input bytes from 1,104,992 to 1,139,573. Across 85 round 4 calls, acceptance was unchanged. Lookups fell from 221 to 217 and bytes rose from 565,286 to 582,819. Among jointly accepted calls, rankings, authorized moves and search keys matched. One tool result changed a false exchange into a promotion. Initial briefs also changed. No new free-form answer was produced.

## Local timing only

```sh
node timing.mjs /path/to/BASE /path/to/FIX
```

[Timing code](timing.mjs) · [Recorded laps](data/timing.json)

After removing refusals and one changed acceptance, 118 distinct board-query pairs remained. Each ran as a first question with a new service against in-memory analyses. Two warm-up laps per build preceded 12 paired laps with shuffled requests and alternating order on a shared Linux host, Node 24.22.3. Each lap fetched 220 recorded analyses. Median process CPU time per call across laps was 4.36 ms on BASE and 5.37 ms on FIX. The median within-pair difference was +0.89 ms. Wall time was noisy. The per-lap 95th percentiles ranged from 36 to 92 ms and 38 to 191 ms respectively. This isolates local tool work. Engine search, model inference, startup and the time a player waits require separate measurements.
