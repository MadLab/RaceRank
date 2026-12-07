# Build a RaceRank leaderboard from Jolpica F1 results

This example turns the first three Formula 1 races of 2024 into a RaceRank
leaderboard. Download one results response per round, then run the script to
print the top ten drivers and a prediction backtest. It needs Node.js 20 or newer.

```sh
mkdir f1-rankings
cd f1-rankings
npm init -y
npm install github:MadLab/RaceRank#v0.1.0
curl -fsSLo jolpica-f1.mjs https://raw.githubusercontent.com/MadLab/RaceRank/v0.1.0/examples/jolpica-f1.mjs
for round in 1 2 3; do
  curl -fsSLo "round-$round.json" "https://api.jolpi.ca/ergast/f1/2024/$round/results/?limit=100"
done
node jolpica-f1.mjs round-1.json round-2.json round-3.json
```

The [example script](../examples/jolpica-f1.mjs) maps each race date, stable
`Driver.driverId`, and numeric classification to the [RaceRank event format](format.md).
It excludes rows with non-numeric `positionText`, such as unclassified drivers.
For a different racing series, build the same `date`, `class`, and `finish` fields
using your own results and classification policy.

The leaderboard is a skill estimate that accounts for rating uncertainty. The
backtest compares earlier ratings with later finishing orders and counts only
pairs who already had a result. A coin-flip baseline has log loss of approximately
0.693 and Brier score of 0.25. The three-round example scored 272 pairs, with log
loss of 0.549 and a Brier score of 0.181. For a season analysis, use more rounds
and cache the fetched responses to avoid repeated API calls. Formula 1 data comes
from [Jolpica F1](https://github.com/jolpica/jolpica-f1)
via its [results endpoint](https://github.com/jolpica/jolpica-f1/blob/main/docs/endpoints/results.md).

For a longer evaluation across rating models, RaceRank Lab warms up the ratings,
tunes parameters on earlier race days, and measures predictions on later days.
[RaceRank Lab benchmark protocol](https://github.com/MadLab/RaceRank-Lab/blob/main/reports/01-model-comparison.md#what-we-held-fixed)
