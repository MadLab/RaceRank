# Planned RaceRank presets by discipline

RaceRank can offer tuned presets for RC, FPV, and sim racing through its existing rule-set interface. Each preset would give a league a starting point that reflects how its races are run. The shared RaceRank engine would apply the selected settings, with room for local club overrides.

## Candidates to study

| Preset | Race structure | Settings to test |
| --- | --- | --- |
| RC Racing | Qualifying, split mains, and multi-leg finals | How much qualifying counts, when to learn from each main separately, and how to use the final’s official aggregate order |
| FPV Racing | Qualifiers, heats, elimination brackets, and finals | How to handle advancement, compare pilots who ran different rounds, and represent withdrawals and incomplete runs |
| Sim Racing | Classes, split grids, and classified finishes | Which results belong in the same rating pool, how field size affects updates, and how to use retirements and penalties |

Record each league’s official finishing rules first. Study input rules and rating settings separately. For example, hold the RaceRank model constant when testing the value of qualifying. Then hold the interpreted results constant when comparing a tuned RaceRank variant with the default and standard Glicko-2.

## Validation and rollout

1. Start with RC. Replay representative real leagues and compare candidates to the current default on the same later races. Check whether the results hold across multiple leagues and chronological windows. Report prediction accuracy, log loss, and changes to the leaderboard, with counts for the races tested.
2. Repeat for FPV and sim racing once suitable histories are available. Treat a split or division as a separate rating pool where its format warrants it. Publish the experiment and aggregate results in [RaceRank Lab](https://madlab.github.io/RaceRank-Lab/).
3. Add a named, versioned rule set when the evidence supports a useful starting point for that discipline. Keep the generic default available. Record the preset and any overrides with each league’s results. Let leagues review a replay before opting into a newer preset so an update does not silently recalculate historical standings.

The existing [rule-sensitivity study](https://github.com/MadLab/RaceRank-Lab/blob/main/reports/02-rule-sensitivity.md) and [rolling Glicko study](https://github.com/MadLab/RaceRank-Lab/blob/main/reports/05-glicko-rolling.md) provide starting points for the experiments. For configuring a league today, see the [RaceRank rule guide](why.md).
