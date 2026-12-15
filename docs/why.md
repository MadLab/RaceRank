# Why each rule is the way it is

See [the default settings](../js/defaults.js). Test changes against later races in RaceRank Lab.

## RaceRank Lab studies

RaceRank Lab runs comparisons on the same race results in chronological order. Start with the [model comparison](https://github.com/MadLab/RaceRank-Lab/blob/main/reports/01-model-comparison.md) for Glicko-2, Elo and OpenSkill. The [rule sensitivity study](https://github.com/MadLab/RaceRank-Lab/blob/main/reports/02-rule-sensitivity.md) tests individual settings and records which questions need different data or measures.

## Ratings

- **Each rating period uses one starting state.** Simultaneous orders share a period, so reordering divisions cannot change ratings, newcomer starting values or attendance. Sequential legs use separate periods. A later leg can share the earlier leg's attendance.
- **Calendar weeks measure inactivity.** Weeks run from Monday to Sunday. Uncertainty grows for each idle week between updates, even when an entire class is idle. For example, returning four weeks later adds three idle weeks before the next Glicko-2 update. A leaderboard includes the latest week through its cutoff.
- **Bigger fields count more, but not in proportion.** If every head-to-head counted in full, one 40-car race would be worth 39 games and outweigh months of club racing. √(n − 1) keeps big races important but not overwhelming.
- **Results lose half their weight every 4 years.** Chosen with the prediction test: shorter half-lives forgot too much, longer ones kept pilots at levels they no longer race at.
- **Newcomers start at 200 uncertainty, not 350.** With more, a couple of early wins against a small field launched a newcomer near the top.
- **Newcomers start at the rating pool's recent local average.** The mean includes local competitors last rated at most 52 calendar weeks ago. All newcomers in the same period share this mean. If the pool has no recent locals, or the setting is disabled, the configured starting rating applies.
- **Volatility is capped.** One freak result shouldn't make a rating swing for months afterwards.

The Lab varied field weights, starting uncertainty and ratings, age weights, and the volatility cap one at a time. The model comparison describes the tested rating models separately. [Rating-rule results](https://github.com/MadLab/RaceRank-Lab/blob/main/reports/02-rule-sensitivity.md#rating-updates) · [Model comparison setup](https://github.com/MadLab/RaceRank-Lab/blob/main/reports/01-model-comparison.md#what-we-held-fixed)

## Reading ratings

The rating estimates skill. Uncertainty describes how precise that estimate is. A league can subtract a multiple of uncertainty when ordering its leaderboard. Changing that choice leaves the ratings and predictions intact.

## Visitors

- **Visitors are rated one way.** Locals compare only against other locals. Visitors face everyone, with the same calendar adjustment for every opponent. If the only competitors are a visitor and one local, the visitor receives a result and the local has no local comparison to count.

## Predictions

- **Chances are pulled toward 50 %.** When checked against real results, raw chances ran overconfident: 85 to 90 % predicted, about 84 % happened, and far worse for pilots with few races.

The Lab measured the effect of pulling probabilities toward 50% and compared displayed percentages with unrounded probabilities. See the browser chart for calibration across models. [Probability-rule results](https://github.com/MadLab/RaceRank-Lab/blob/main/reports/02-rule-sensitivity.md#prediction-probabilities) · [Calibration chart](https://madlab.github.io/RaceRank-Lab/)

---

RaceRank is open source, made by [Robert Gentel](https://github.com/robertgentel) at [MadLab](https://madlab.com).
