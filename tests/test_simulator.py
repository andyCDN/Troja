import numpy as np
import pytest

from simulator import DEFAULT_TEAMS, TROJA, double_round_robin, match_probabilities, points_requirement, simulate_season, with_troja_adjustment


def test_schedule_is_double_round_robin():
    games = double_round_robin(DEFAULT_TEAMS)
    assert len(games) == 20 * 19
    assert all(sum(g.home == t.name or g.away == t.name for g in games) == 38 for t in DEFAULT_TEAMS)


def test_probabilities_sum_to_one_and_favor_stronger_home_team():
    home, away = DEFAULT_TEAMS[0], DEFAULT_TEAMS[-1]
    probabilities = match_probabilities(home, away)
    assert sum(probabilities) == pytest.approx(1)
    assert probabilities[0] > probabilities[2]


def test_simulation_is_reproducible_and_assigns_valid_ranks():
    forecast_a = simulate_season(DEFAULT_TEAMS, double_round_robin(DEFAULT_TEAMS), 150, seed=7)
    forecast_b = simulate_season(DEFAULT_TEAMS, double_round_robin(DEFAULT_TEAMS), 150, seed=7)
    assert np.array_equal(forecast_a.points, forecast_b.points)
    assert np.all(np.sort(forecast_a.ranks, axis=1) == np.arange(1, 21))
    assert np.all(forecast_a.points.sum(axis=1) >= 380 * 3 - 380)


def test_positive_troja_scenario_improves_top_six_probability():
    games = double_round_robin(DEFAULT_TEAMS)
    low = simulate_season(with_troja_adjustment(DEFAULT_TEAMS, -60), games, 2500, seed=9)
    high = simulate_season(with_troja_adjustment(DEFAULT_TEAMS, 60), games, 2500, seed=9)
    assert high.probability(TROJA, 1, 6) > low.probability(TROJA, 1, 6)
    low_bound, high_bound = points_requirement(high, TROJA)
    assert low_bound <= high_bound
