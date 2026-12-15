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
    "newcomer_at_class_average": true
  },
  "practice": {
    "weight": 1
  },
  "predict": {
    "pull": 1.1,
    "pull_per_100_uncertainty": 0.6,
    "pull_from_uncertainty": 60
  }
};
