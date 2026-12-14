# Why each rule is the way it is

See [the default settings](../js/defaults.js). Test changes against later races in RaceRank Lab.

## RaceRank Lab studies

RaceRank Lab runs comparisons on the same race results in chronological order. Start with the [model comparison](https://github.com/MadLab/RaceRank-Lab/blob/main/reports/01-model-comparison.md) for Glicko-2, Elo and OpenSkill. The [rule sensitivity study](https://github.com/MadLab/RaceRank-Lab/blob/main/reports/02-rule-sensitivity.md) tests individual settings and records which questions need different data or measures.

## Ratings

- **One rating period is one week.** Glicko-2 updates in periods. A week holds a race day or a race weekend.
- **Bigger fields count more, but not in proportion.** If every head-to-head counted in full, one 40-car race would be worth 39 games and outweigh months of club racing. √(n − 1) keeps big races important but not overwhelming.
- **Results lose half their weight every 4 years.** Chosen with the prediction test: shorter half-lives forgot too much, longer ones kept pilots at levels they no longer race at.
- **Newcomers start at 200 uncertainty, not 350.** With more, a couple of early wins against a small field launched a newcomer near the top.
- **Newcomers start at the class's current average.** Classes differ in level. Starting everyone at 1500 places newcomers wrongly in a very strong or very weak class.
- **Volatility is capped.** One freak result shouldn't make a rating swing for months afterwards.

The Lab varied field weights, starting uncertainty and ratings, age weights, and the volatility cap one at a time. The model comparison describes the tested rating models separately. [Rating-rule results](https://github.com/MadLab/RaceRank-Lab/blob/main/reports/02-rule-sensitivity.md#rating-updates) · [Model comparison setup](https://github.com/MadLab/RaceRank-Lab/blob/main/reports/01-model-comparison.md#what-we-held-fixed)

## The ranking list

- **Score = rating − 3 × uncertainty.** A pilot with a few lucky results can't top the list over pilots who have proved it many times. The margin shrinks as a pilot races more.
- **The margin always stays, even on race night.** If it disappeared for pilots who raced last, skipping one night would reshuffle the whole list.
- **A small fade for each race missed, with a cap.** The list should show who is racing now, but one missed night should barely move anyone. Coming back clears the fade at once.

## Visitors

- **Visitors are rated one way.** A pilot from outside the community who races here once says little about how the locals rank among themselves. So the locals are rated as if the visitor wasn't there, and the visitor gets their own rating and list.

## Predictions

- **Chances are pulled toward 50 %.** When checked against real results, raw chances ran overconfident: 85 to 90 % predicted, about 84 % happened, and far worse for pilots with few races.
- **Shown between 10 % and 90 %, rounded toward 50.** The display uses whole percentages and keeps even the strongest forecasts within those bounds.

The Lab measured the effect of pulling probabilities toward 50% and compared displayed percentages with unrounded probabilities. See the browser chart for calibration across models. [Probability-rule results](https://github.com/MadLab/RaceRank-Lab/blob/main/reports/02-rule-sensitivity.md#prediction-probabilities) · [Calibration chart](https://madlab.github.io/RaceRank-Lab/)

---

RaceRank is open source, made by [Robert Gentel](https://github.com/robertgentel) at [MadLab](https://madlab.com).
