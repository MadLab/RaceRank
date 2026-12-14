export const defaults = {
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
  "practice": {
    "weight": 1
  },
  "predict": {
    "pull": 1.1,
    "pull_per_100_uncertainty": 0.6,
    "pull_from_uncertainty": 60,
    "shown_min": 10,
    "shown_max": 90
  }
};
