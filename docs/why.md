# Why each rule is the way it is

Read this before changing a rule. Each number in `rulesets/default.json` is here for a reason. To change one, run the prediction test (`node bin/racerank.mjs backtest`, or `npx racerank backtest` where RaceRank is installed) with both rule sets and keep the one that predicts better.

## RaceRank Lab studies

RaceRank Lab runs comparisons on the same race results in chronological order. Start with the [model comparison](https://github.com/MadLab/RaceRank-Lab/blob/main/reports/01-model-comparison.md) for Glicko-2, Elo and OpenSkill. The [rule sensitivity study](https://github.com/MadLab/RaceRank-Lab/blob/main/reports/02-rule-sensitivity.md) tests individual settings and records which questions need different data or measures.

## Results

- **Speed counts, not only the finish.** A finishing order carries luck: crashes, breakdowns, traffic. Lap times show pace. Using both gives each event two honest signals.
- **Best 3 laps in a row, the same rule everywhere.** Tracks rank qualifying in different ways. One rule for every track keeps results comparable. Three laps in a row guard against a timing glitch, such as a missed loop reading that makes one lap impossibly fast. A single lap is the fallback when nobody has three.
- **Everyone who started gets a place.** Breakdowns happen at any point of a race. Any cut-off, such as "finished 80 % of the race", is arbitrary. A pilot who quits has still raced.
- **A non-starter has no finishing result in the rating.** A car can break before the start. Placing them last would say they lost to everyone in a race they never ran. They keep their speed result. They still score championship points, because they took part.
- **Groups fixed before the race are separate results.** Pilots in different fixed groups never raced each other. Mains connected on the day, with bump-ups, stay one order, because the day's speed linked them.

The Lab tested learning from separate mains versus a class-wide result. Both variants predicted the same published class-wide finishes. [Class-wide and separate-main results](https://github.com/MadLab/RaceRank-Lab/blob/main/reports/02-rule-sensitivity.md#race-structure-and-practice)

## Reading a race day

`readRaceDay` follows these rules (settings in the rule set's `reading` section). Each one is there because a real club race day needed it.

**Laps** (`reading.laps`). A timing loop can miss a car, read it twice, or read a cut. So a lap only counts toward the speed order when it looks like a real lap:

- A lap under 60 % of the field's typical lap (`short_lap`, `typical_share`) is nobody's lap: a double reading.
- A lap under 75 % of the racer's own pace, and faster than the field's best pace, is a double read or a cut (`bad_read_own`). Under 85 % of their own pace and under 90 % of the field's is too (`bad_read_own_2`, `bad_read_field_2`).
- The first lap must be at least 90 % of the racer's pace (`first_lap_min`): a start from the grid or the pits can make it a partial lap.
- A fragment (under 40 % of the racer's pace) splits one lap in two, so the next lap goes too when it is short as well (`fragment_own`, `after_fragment`).
- A racer's own pace is the fast quarter of their laps, once they have 6 laps, without laps under 60 % of their middle lap (`own_pace_*`). With too few laps to tell, every lap that isn't far too short counts.
- On a practice night, laps over 3 times the field's pace are stops, not laps, and stay out of a racer's own pace (`practice_stop_cap`).

**Missed loops** (`reading.missed_loops`). When a loop keeps missing one car, some of its laps read at an exact 2 or 3 times its normal lap. When that happens on at least 40 % of a racer's laps, within 8 % (`share`, `tolerance`), and the racer's normal lap matches the field's, the missed laps are counted back in and the racer re-placed by laps. One slow lap is a crash, not a missed loop.

**The speed order** (`reading.speed`, `results.speed_run_laps`). Best 3 real laps in a row from any race of the day. Racers who never ran 3 in a row come after, by their best real lap (`single_lap_fallback`). A class with no lap times at all uses the timing site's own ranking, but only if it matches the starting grid of the mains (`site_ranking_fallback`): a ranking that didn't set the grid measures something else. A racer in two cars gets each car's best run (`two_cars`).

**The finishing order** (`reading.finish`).

- Mains connected by bump-ups are one order: A-Main, then B-Main (`mains`). A racer bumped up is placed by the higher main. One who was bumped up but didn't start it is placed last there with the laps of their lower main (`bumped_up_no_start`): they earned the spot.
- A main run in legs follows its points page (`legs`, `points_page_order`). A page whose order contradicts its own points is flagged for a person (`points`); nothing is guessed. A pair of racers counts against the page only when every reading of its points agrees: the points column and, when the page shows each leg's points, their total. On LiveRC the column isn't always the total: on some pages it is the first leg's points only, on others the best legs after dropping the worst. A tie on points is no contradiction: the order between tied racers is the tie-break. Whether fewer points is better is read from the legs, where 1st place's points show it (`points_lower_better: "auto"`): some clubs give the winner the most. With no points page, the order is the total of places over the legs, a missed leg counting as the field plus one (`missed_leg_extra`), ties by laps (`legs_tie`).
- A main uploaded twice: a mostly empty copy is a false start and is left out; two full copies are flagged.
- A main with no laps at all wasn't timed: its racers go by their starting spot, which the heats set (`untimed_main`). A lower main with no laps under a timed one wasn't run.
- Knockout rounds: the final's order, then each earlier round's racers who went no further, by laps and time.
- A class with both a main and knockout rounds is flagged: the two don't say how they go together. The timing site's Final Results page is followed when it matches the race pages (everyone it places in a race ran in it, in that race's order). Otherwise the main comes first, as before, or the knockout (`main_and_knockout`). A Final Results page that doesn't match isn't used for that class at all: it once listed racers who ran in no race of the day.
- Laps scored by hand (laps with no time) are placed by laps within their main.
- Racers who made no main, when the timing site's Final Results page lists them with laps, come right after the mains as finishers, in that page's order (`final_results_page`): the site placed them from the day's qualifying, so they raced, and its order is the event's own.
- Other racers who ran the heats but made no main, and racers who didn't start the main, come after the starters (`did_not_qualify`, `non_starters`): by their best starting spot, then their speed, then the timing site's ranking, then their fastest lap (`non_starter_order`). They don't go into the events' finishing order (see Results above). A racer with no laps all day is left out.
- A night of timed rounds with no mains: ranked by the timing site's best 3 laps in a row (`no_mains`), or by our own best 3 when the site has none, or by laps when there are no times (flagged).
- A main shared by two classes: each class's order holds only its own racers (`shared_races`).
- A class with fewer than 2 racers gives no order (`min_racers`).

**Things to check** (`reading.checks`). Each check says what we did, what we suggest and what else an organizer can answer; nothing is guessed silently and nothing is merged.

- A row named like a shop, club or track isn't a racer: one business word (`business_words`: hobby, shop, raceway...), two weaker ones (`weak_words`: club, team, racing...), a weaker one with a word of the track's or organizer's name, a stand-in like "Car 12" (`stand_in`), or the track's or organizer's own name: the whole name at any length, or one inside the other only when the shorter has at least `same_as_track_min_letters` letters (6), so a track called "RC" doesn't flag "Marc Rivera". Timing sites list the shop's own transponder as a racer.
- Two names on one day that look like one racer: only accents differ, only spaces, the same words in another order, a short first name, one extra word (not Jr, Sr...: `family_words`), or 1 letter different (names of 6+ letters) or 2 (12+), never in an initial ("Alex M." and "Alex V." are two people). Suggested "same", unless both ran in one race.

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
- **In championships, visitors don't score but count in the field.** Beating a strong visitor still earns the place's points.

## Practice nights

- **A practice night counts, but short slow runs don't.** A fast lap proves speed even in a short run. A slow time from someone who barely ran says nothing: it was a test or a shakedown. So only runs that are both short and in the slower half are left out. People can use practice as practice without being hurt.

The Lab tested how much classified practice finishes help later forecasts. The short-run rule needs lap-level measurements. [Practice-weight results](https://github.com/MadLab/RaceRank-Lab/blob/main/reports/02-rule-sensitivity.md#race-structure-and-practice)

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
- **Shown between 10 % and 90 %, rounded toward 50.** The display uses whole percentages and keeps even the strongest forecasts within those bounds.

The Lab measured the effect of pulling probabilities toward 50% and compared displayed percentages with unrounded probabilities. See the browser chart for calibration across models. [Probability-rule results](https://github.com/MadLab/RaceRank-Lab/blob/main/reports/02-rule-sensitivity.md#prediction-probabilities) · [Calibration chart](https://madlab.github.io/RaceRank-Lab/)

---

RaceRank is open source, made by [Robert Gentel](https://github.com/robertgentel) at [MadLab](https://madlab.com).
