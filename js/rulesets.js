// Written by tools/sync.mjs from rulesets/*.json: edit those files, not this one.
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
   "speed_weight": 1,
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
   "weight": 1,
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
  },
  "reading": {
   "shared_races": "own_class",
   "names": {
    "main": "^(.*?)\\s*\\b([A-Z])(\\d*)-Main$",
    "bracket": "^(.*?)\\s*\\b1/(\\d+)\\s*(?:Final|\\((?:Odd|Even)\\))$",
    "heat": "^(.*?)\\s*\\((?:Heat|Round) \\d+(?:/\\d+)?\\)$"
   },
   "finish": {
    "mains": "one_order",
    "legs": "points_page",
    "missed_leg_extra": 1,
    "legs_tie": "laps",
    "bumped_up_no_start": "higher_main",
    "points_page_order": "page",
    "points": "flag",
    "points_lower_better": "auto",
    "untimed_main": "grid",
    "final_results_page": true,
    "main_and_knockout": "main_first",
    "did_not_qualify": "non_starters",
    "did_not_qualify_order": [
     "site_ranking",
     "speed"
    ],
    "non_starters": "after_starters",
    "non_starter_order": [
     "grid",
     "speed",
     "site_ranking",
     "fastest_lap"
    ],
    "no_mains": "site_best_run",
    "min_racers": 2
   },
   "speed": {
    "single_lap_fallback": true,
    "site_ranking_fallback": true,
    "two_cars": "each_car"
   },
   "laps": {
    "own_pace_share": 0.25,
    "own_pace_min_laps": 6,
    "own_pace_floor": 0.6,
    "field_pace_min_laps": 8,
    "bad_read_own": 0.75,
    "bad_read_own_2": 0.85,
    "bad_read_field_2": 0.9,
    "first_lap_min": 0.9,
    "short_lap": 0.6,
    "typical_share": 0.25,
    "typical_min_racers": 2,
    "typical_min_laps": 8,
    "fragment_own": 0.4,
    "after_fragment": 0.9,
    "practice_stop_cap": 3
   },
   "missed_loops": {
    "count": true,
    "tolerance": 0.08,
    "share": 0.4,
    "min_laps": 5,
    "max_multiple": 3,
    "steady_laps": 2,
    "field_match": 0.25,
    "min_other_racers": 2
   },
   "checks": {
    "names_in_message": 5,
    "not_a_racer": {
     "business_words": [
      "hobby",
      "hobbies",
      "hobbyshop",
      "shop",
      "store",
      "tienda",
      "raceway",
      "speedway",
      "rental",
      "rentals",
      "alquiler",
      "transponder",
      "transponders",
      "unknown",
      "desconocido",
      "guest",
      "invitado",
      "demo",
      "ltd",
      "inc",
      "llc"
     ],
     "weak_words": [
      "club",
      "track",
      "pista",
      "team",
      "equipo",
      "racing",
      "rc",
      "house",
      "casa",
      "test",
      "prueba",
      "school",
      "escuela"
     ],
     "weak_needed": 2,
     "stand_in": "^(car|driver|racer|piloto|carro|auto|kart|transponder|tx|#)\\s*\\d+$|^\\d+$",
     "own_word_min_letters": 4,
     "same_as_track_min_letters": 6
    },
    "same_racer": {
     "ways": [
      "accents",
      "spacing",
      "order",
      "short_first",
      "extra_word",
      "letters"
     ],
     "family_words": [
      "jr",
      "sr",
      "ii",
      "iii",
      "hijo",
      "padre",
      "junior",
      "senior"
     ],
     "short_first_min": 3,
     "one_letter_min": 6,
     "two_letters_min": 12,
     "letters_min_word": 3
    }
   }
  }
 }
};
