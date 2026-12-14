# Separate parser and stability sensitivity run

Use the same checkout, model, engine and Python setup as the frozen trial. Read the [follow-up design](PROTOCOL.md). This directory is self-contained and must use a different private output directory from the original run.

```bash
bash run.sh smoke adjusted-smoke 1
bash run.sh forecast adjusted-out 3
bash run.sh exercises adjusted-out 3
```

The third command is optional. Only the June cohort enters the exercise comparison. Its extra early-only policy takes the adjustments on turns 4 and 8 and uses ordinary Maia on turn 14. It adds no new candidates to the common search menu. As in the original run, release only `aggregate.json.gz`. The archive frames, profile inputs and individual checkpoints carry behavioral data.

The comparison of 1, 3, 6 and 12 games is an ablation within the same active-user cohort. It cannot establish what happens for genuinely new players. The 25% and 50% profile-mixing checks are synthetic. The held-out November analysis uses a fixed May profile and no June updates. Changes are descriptive and may reflect differences in positions, rating, game speed, user activity or selection.
