// Written by tools/sync.py from racerank/rulesets/*.json: edit those files, not this one.
export const RULESETS = {
 "classic-points": {
  "name": "Classic points (25-18-15...)",
  "championship": {
   "points_table": [
    25,
    18,
    15,
    12,
    10,
    8,
    6,
    4,
    2,
    1
   ],
   "per_pilot_beaten": 0,
   "podium_bonus": [],
   "fastest_lap_point": 1,
   "counted": "all"
  }
 },
 "default": {
  "name": "RaceRank default",
  "rating": {
   "starting_rating": 1500,
   "starting_rd": 200,
   "starting_volatility": 0.06,
   "tau": 0.5,
   "max_rd": 350,
   "max_volatility": 0.15,
   "speed_weight": 1.0,
   "age_half_life_years": 4,
   "newcomer_at_class_average": true,
   "leaderboard_rd_multiplier": 3,
   "missed_race_fade": {
    "points_per_race": 3,
    "max_points": 150
   }
  },
  "results": {
   "speed_run_laps": 3
  },
  "practice": {
   "weight": 1.0,
   "short_run_share": 0.25
  },
  "championship": {
   "points_table": [],
   "per_pilot_beaten": 1,
   "podium_bonus": [
    20,
    10,
    5
   ],
   "fastest_lap_point": 1,
   "min_field": 3,
   "counted": "half_plus_one",
   "max_counted": 10
  },
  "awards": {
   "min_races": 6,
   "min_field": 3,
   "rookie_years": 3,
   "rookie_races_before": 24,
   "rookie_share_points": 50,
   "rookie_max_winners": 3,
   "improved_share_points": 50,
   "improved_max_winners": 2
  },
  "predict": {
   "pull": 1.1,
   "pull_per_100_uncertainty": 0.6,
   "pull_from_uncertainty": 60,
   "shown_min": 10,
   "shown_max": 90
  },
  "forecast": {
   "simulations": 1500,
   "seed": 7919
  }
 }
};
