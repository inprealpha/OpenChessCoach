# How much should a chess coach remember?

A player expects the bishop to take back on a7. That line works. Black has a stronger option, a rook check that ends the game. The most useful thing the coach can remember in that moment is the reply the player expected. It tells the coach which two lines to put side by side.

**Start with a decision the player cares about. Check every move. Save a short, correctable record of what they tried and which help they used.** A future lesson can then ask a different question on a fresh board. These are design recommendations. None of these studies assigned lessons to human players or measured a gain in playing strength.

## Try it on a board

Open [Questions.pgn](Questions.pgn) in a chess analysis board that supports positions set up from FEN. Each opening comment gives the task. The matching [Answers.pgn](Answers.pgn) contains 29 annotated lines for the ten positions. Several exercises have more than one good answer. Use the variations to explore why. These are public teaching examples and should stay out of a later assessment.

| Read | Question | Finding |
|---|---|---|
| [1 · A lesson that follows the player](lessons.md) | Can the coach tell which question to ask? | Two runs of one model matched all 18 authored examples. A simple rule made three unwanted offers. A direct menu remains an untested alternative. |
| [2 · Rival explanations](explanations.md) | Does the player overlook pins or keep using the earlier board? | Targeted questions predicted scripted answers well until the scripts switched rules. A separate check caught overgeneralization. |
| [3 · Where history earns its keep](memory.md) | When is the extra record useful? | In one archive, counting moves on repeated boards added 451 correct forecasts. Adjusting forecasts on new boards added 216. The personal adjustment found 16 fewer flagged moves in 3,600 exercise slots. |
| [4 · What a pass means](evaluation.md) | Can a player succeed for another reason? | A solver that never saw the proposed move passed 65 of 144 exercises under the earlier rule and 60 under a stricter rule. In another replay, selecting accounts after two early mistakes made their later results look better. |
| [5 · Should the coach change how it teaches?](teaching.md) | What if the learner stops returning or the help works only briefly? | In constructed scenarios, conclusions reversed when weak attempts were less likely to be observed. A delayed comparison needs to count missing attempts. |

Read the [sources and methods](methods.md) before comparing samples. Several experiments reuse games. A board can establish a legal move. A model can estimate what someone might play. A learner comparison is still needed to establish whether the lesson helped.

## Check the evidence

Run the commands from this folder using Python 3.12. The first uses only the standard library.

```sh
python3 -B check.py
```

The [full replay](check.py) also verifies the PGNs, recomputes legal continuations, reruns the scripted learners, checks the paired shortlist intervals and regenerates all 143 teaching simulation rows. It needs the two versions in [requirements.txt](requirements.txt). With those installed it runs offline.

```sh
python3 -B check.py --full
```

The runner reads local files and uses temporary copies for regenerated tables. It leaves the evidence unchanged. The retained historical inputs are reduced observations and aggregates. The checks cannot recreate the source archives, engine searches, model sessions or raw forecasts. [Methods](methods.md) explains the checks available for each study.
