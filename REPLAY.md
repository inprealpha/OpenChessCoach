# Replaying the field notes

[Topic index](INDEX.md) · [Data sources](PROVENANCE.md) · [Publication boundaries](BOUNDARIES.md)

Use a clean copy with Python 3.12 and assertions enabled. Run the following in the release root. The first command checks the SHA-256 inventory, chapter manifests, JSON records, local Markdown targets and headings. The second adds selected comparisons from published counts. Both use only the standard library and contact no external service.

```sh
python3 -B verify.py --strict
python3 -B verify.py --tables
```

The [runner](verify.py) reads the files named in [SHA256SUMS](SHA256SUMS). Strict mode also flags extra files outside Git metadata. The manifest does not cover itself. A checksum can detect an accidental change relative to this copy of the manifest. Authenticity depends on the publication revision.

## Full offline checks

Install Node 24 and the three pinned packages in [the longitudinal requirements](longitudinal/requirements.txt). The installation step can need a package index. Keep the environment outside the release. With dependencies installed the run is local.

```sh
python3 -m venv ../field-notes-env
. ../field-notes-env/bin/activate
python3 -m pip install -r longitudinal/requirements.txt
python3 -B verify.py --full
```

The longer run adds [four check evasions and ten worked positions](boards/README.md), the exercise trees, recorded worksheet scores, simulations and selected unit tests. It also checks the [repeated opening move](real-fork-audit/README.md) across three sets of stored engine scores. It reruns the 2014 arithmetic and synthetic tests. It cannot regenerate account-clustered intervals from totals alone. The [2014 archive replay](longitudinal/REPLAY.md) describes that separate check. The [exhibit runner](exhibits/check.py) and [supplementary runner](field-checks/check.py) also work individually.

| Question | Where to look |
|---|---|
| Can I recompute the paired selection intervals? | [Eight clocked windows](selection/clocked/REPRODUCE.md), [January](selection/january/REPRODUCE.md) and [matching](matching/README.md) preserve counts or moments. Repeating the original search takes additional inputs. |
| Can I reproduce every engine score? | [Counterplay](countertest/REPRODUCE.md), [opening choices](testbed/REPLAY.md) and [opening rehearsal](opening-thesis/replication.md) separate legal replay from optional engine runs. Scores can depend on build, budget and history. |
| Can I repeat the user study? | No learners received the interventions. The [worksheet](personal-protocol/REPRODUCE.md) contains recorded model replies to authored questions. [Teaching-policy experiments](teaching-policy/METHODS.md) use simulated responses. |
| Can I recreate the predictive models? | [Memory experiments](memory-lab/reproduce.md) and [Coach Studio](coach-studio/MEASUREMENTS.md#sources-and-limits) give separate instructions. Their original games, weights and executables are external. |

## History-dependent replays

The [intent study](intent/METHODS.md) and [transfer solver](transfer/README.md) need exact game histories for repetitions, sampling or engine lookup. The release includes 205 timing diagrams, 379 placements and 144 transfer diagrams. Earlier moves are omitted. The [standard-library solver summary](transfer/counts.py) runs on these diagrams without any downloads.

To reconstruct the three inputs, supply the original [public CSV](selection/rebuild/README.md#pinned-inputs) with unchanged bytes and install `chess==1.11.2`. The first command verifies inputs in memory. The second creates a new local working copy outside this tree. Choose an unused directory that will remain private.

```sh
python3 -B restore_inputs.py /path/to/games.csv
python3 -B restore_inputs.py /path/to/games.csv --write ../private-replay
(cd ../private-replay/intent && python3 -B src/verify.py)
(cd ../private-replay/transfer && python3 -B counts.py)
```

The [reconstruction script](restore_inputs.py) uses the original cohort recipe. It matches legal prefixes to positions and recorded row checksums, restores timing keys used for randomized controls and verifies [three complete file hashes](input-checks.json). The public labels alone cannot reproduce the keyed controls. Run history-dependent commands inside the restored copy. A fresh engine run, the optional selection rebuild and the transfer JavaScript checks have separate prerequisites in each chapter. For the [transfer comparison](transfer/revisions.md#replay-both-versions), use 0b778b9 to match the original observations and a601abe for the stricter rule. Keep all restored inputs and grades out of any shared directory.

## Other studies

Chapter-specific rebuilds can require a pinned checkout, a model, native engine, tablebases or public game files. Some write new results or fetch dependencies. Inspect the chapter's instructions first and use a disposable private copy. Separate environments may be necessary. In particular the [inquiry appendix](inquiry/README.md) records a different chess-library version from the full checks above. Earlier browser, model and timing runs are historical observations.

## Additional checks with the application

Run `python3 -B check_denominators.py` from the top directory to check the population counts against the stored inputs. These three further comparisons use Node 24 and a separate checkout of the app. Their chapters identify the revisions, inputs and commands.

- [Goal recall](goal-recall/README.md) replays 450 in-memory calls with a fake Coach.
- [Practice cadence](cadence/README.md) tests the scheduling and hint functions in 30 cases with five rules and six daily workloads of 1, 2, 3, 4, 6 or 72 boards.
- [Returns in games](real-returns/README.md) requires the original public January archive. Keep temporary output files outside the release when using the strict inventory check.
