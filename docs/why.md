# Why each rule is the way it is

Read this before changing a rule. Each number in `rulesets/default.json` is here for a reason. To change one, run the prediction test (`node bin/racerank.mjs backtest`, or `npx racerank backtest` where RaceRank is installed) with both rule sets and keep the one that predicts better.

## Results

- **Speed counts, not only the finish.** A finishing order carries luck: crashes, breakdowns, traffic. Lap times show pace. Using both gives each event two honest signals.
- **Best 3 laps in a row, the same rule everywhere.** Tracks rank qualifying in different ways. One rule for every track keeps results comparable. Three laps in a row guard against a timing glitch, such as a missed loop reading that makes one lap impossibly fast. A single lap is the fallback when nobody has three.
- **Everyone who started gets a place.** Breakdowns happen at any point of a race. Any cut-off, such as "finished 80 % of the race", is arbitrary. A pilot who quits has still raced.
- **A non-starter has no finishing result in the rating.** A car can break before the start. Placing them last would say they lost to everyone in a race they never ran. They keep their speed result. They still score championship points, because they took part.
- **Groups fixed before the race are separate results.** Pilots in different fixed groups never raced each other. Mains connected on the day, with bump-ups, stay one order, because the day's speed linked them.

## Ratings

- **One rating period is one week.** Glicko-2 updates in periods. A week holds a race day or a race weekend.
- **Bigger fields count more, but not in proportion.** If every head-to-head counted in full, one 40-car race would be worth 39 games and outweigh months of club racing. √(n − 1) keeps big races important but not overwhelming.
- **Results lose half their weight every 4 years.** Chosen with the prediction test: shorter half-lives forgot too much, longer ones kept pilots at levels they no longer race at.
- **Newcomers start at 200 uncertainty, not 350.** With more, a couple of early wins against a small field launched a newcomer near the top.
- **Newcomers start at the class's current average.** Classes differ in level. Starting everyone at 1500 places newcomers wrongly in a very strong or very weak class.
- **Volatility is capped.** One freak result shouldn't make a rating swing for months afterwards.

## The ranking list

- **Score = rating − 3 × uncertainty.** A pilot with a few lucky results can't top the list over pilots who have proved it many times. The margin shrinks as a pilot races more.
- **The margin always stays, even on race night.** If it disappeared for pilots who raced last, skipping one night would reshuffle the whole list.
- **A small fade for each race missed, with a cap.** The list should show who is racing now, but one missed night should barely move anyone. Coming back clears the fade at once.

## Visitors

- **Visitors are rated one way.** A pilot from outside the community who races here once says little about how the locals rank among themselves. So the locals are rated as if the visitor wasn't there, and the visitor gets their own rating and list.
- **In championships, visitors don't score but count in the field.** Beating a strong visitor still earns the place's points.

## Practice nights

- **A practice night counts, but short slow runs don't.** A fast lap proves speed even in a short run. A slow time from someone who barely ran says nothing: it was a test or a shakedown. So only runs that are both short and in the slower half are left out. People can use practice as practice without being hurt.

## Championships

- **One point per pilot beaten.** Series of very different sizes can be combined, and beating a big field is worth more.
- **A fixed podium bonus of 20, 10 and 5.** Tried as a share of the field or of the points, it either vanished in races of 3 or 4 pilots or needed a rule too long to explain.
- **Best half of the finals plus one count, at most 10.** Dropping results forgives a bad night or a missed one. Without the cap of 10, very long seasons are won by whoever races every week. With it, anyone with 10 good races can fight for the title.
- **Ties broken by wins, then places, as in Formula 1.** The points already paid for podiums, so a tie asks who won more. A head-to-head comes next, then results that didn't count.

## Season awards

- **One level per pilot and year, scored against rivals' ratings before each race.** Nobody's rating resets, so a win against a strong rival counts for more than a win against a weak one.
- **Driver of the Year and Overall Champion are different awards.** The fastest pilot of a year may skip the finals on purpose. Speed and championships are different honours.
- **Rookies are counted in races, not seasons.** Hobby racers don't run full seasons. Fewer than 24 earlier races is about three years of a regular's racing.
- **Nobody racing in the records' first year is a rookie.** The records can't show when those pilots started, so a club with two years of results would otherwise call everyone a rookie.
- **Rookie of the Year looks at the first 3 years.** Strong rookies are rare and tend to arrive together. A crowded year's runner-up gets another chance.
- **Most Improved compares with the pilot's best earlier season.** A rebound after one bad year shouldn't win it. Only a level never reached before counts.
- **Close calls are shared.** Within 50 points the difference is a coin flip, so Rookie of the Year and Most Improved can be shared. Driver of the Year and Overall Champion never are.

## Predictions

- **Chances are pulled toward 50 %.** When checked against real results, raw chances ran overconfident: 85 to 90 % predicted, about 84 % happened, and far worse for pilots with few races.
- **Shown between 10 % and 90 %, rounded toward 50.** Racing is never certain, and a softer number is closer to the truth.

---

RaceRank is open source, made by [Robert Gentel](https://github.com/robertgentel) at [MadLab](https://madlab.com).
