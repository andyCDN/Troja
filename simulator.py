diff --git a/simulator.py b/simulator.py
new file mode 100644
index 0000000000000000000000000000000000000000..2c6f833017ab632154b48b4c0903b36e9aae2ceb
--- /dev/null
+++ b/simulator.py
@@ -0,0 +1,168 @@
+"""Reproducerbar simuleringsmotor för Hockeyettan Södra."""
+
+from __future__ import annotations
+
+from dataclasses import dataclass, replace
+from itertools import combinations
+
+import numpy as np
+
+TROJA = "Troja-Ljungby"
+
+
+@dataclass(frozen=True)
+class Team:
+    name: str
+    rating: float
+    uncertainty: float = 42.0
+
+
+@dataclass(frozen=True)
+class Game:
+    home: str
+    away: str
+    home_goals: int | None = None
+    away_goals: int | None = None
+    overtime: bool = False
+
+    @property
+    def played(self) -> bool:
+        return self.home_goals is not None and self.away_goals is not None
+
+
+@dataclass
+class Forecast:
+    points: np.ndarray
+    ranks: np.ndarray
+    team_names: list[str]
+
+    def team_index(self, name: str) -> int:
+        return self.team_names.index(name)
+
+    def probability(self, name: str, low: int, high: int) -> float:
+        rank = self.ranks[:, self.team_index(name)]
+        return float(np.mean((rank >= low) & (rank <= high)))
+
+
+DEFAULT_TEAMS = [
+    Team(TROJA, 1582, 50),
+    Team("Tingsryds AIF", 1570, 50),
+    Team("Karlskrona HK", 1558, 42),
+    Team("Mariestad BoIS", 1548, 42),
+    Team("Halmstad Hammers", 1534, 44),
+    Team("Borås HC", 1525, 45),
+    Team("Visby/Roma", 1518, 45),
+    Team("Tranås AIF", 1512, 43),
+    Team("Västerviks IK", 1505, 48),
+    Team("KRIF Hockey", 1498, 47),
+    Team("Mörrums GoIS", 1490, 48),
+    Team("Dalen HC", 1485, 48),
+    Team("Tyringe SoSS", 1478, 50),
+    Team("Grästorps IK", 1470, 54),
+    Team("Pantern IK", 1464, 55),
+    Team("Malmö Redhawks J20", 1458, 58),
+    Team("Alvesta SK", 1452, 55),
+    Team("Nässjö HC", 1445, 58),
+    Team("Hanhals IF", 1438, 60),
+    Team("Vimmerby HC", 1430, 60),
+]
+
+
+def double_round_robin(teams: list[Team]) -> list[Game]:
+    """Skapa exakt ett hemma- och bortamöte för varje lagpar."""
+    games: list[Game] = []
+    for first, second in combinations(teams, 2):
+        games.extend((Game(first.name, second.name), Game(second.name, first.name)))
+    return games
+
+
+def match_probabilities(home: Team, away: Team, home_advantage: float = 42) -> tuple[float, float, float]:
+    """Approximation av 3-vägsutfall, praktisk för presentation i UI."""
+    edge = home.rating + home_advantage - away.rating
+    draw = 0.19 * np.exp(-abs(edge) / 650)
+    decisive_home = 1 / (1 + 10 ** (-edge / 400))
+    return float((1 - draw) * decisive_home), float(draw), float((1 - draw) * (1 - decisive_home))
+
+
+def with_troja_adjustment(teams: list[Team], adjustment: float) -> list[Team]:
+    return [replace(team, rating=team.rating + adjustment) if team.name == TROJA else team for team in teams]
+
+
+def simulate_season(
+    teams: list[Team],
+    games: list[Game],
+    simulations: int = 20_000,
+    seed: int = 20260925,
+    sample_rating_uncertainty: bool = True,
+) -> Forecast:
+    """Simulera tabellen. Sortering använder poäng, segrar och målskillnad."""
+    if simulations < 1:
+        raise ValueError("simulations måste vara minst 1")
+    names = [team.name for team in teams]
+    index = {name: i for i, name in enumerate(names)}
+    if len(index) != len(teams):
+        raise ValueError("lagnamn måste vara unika")
+    rng = np.random.default_rng(seed)
+    base = np.array([team.rating for team in teams])
+    uncertainty = np.array([team.uncertainty for team in teams])
+    ratings = np.broadcast_to(base, (simulations, len(teams))).copy()
+    if sample_rating_uncertainty:
+        ratings += rng.normal(0, uncertainty, ratings.shape)
+
+    points = np.zeros((simulations, len(teams)), dtype=np.int16)
+    wins = np.zeros_like(points)
+    goal_diff = np.zeros_like(points)
+    for game in games:
+        hi, ai = index[game.home], index[game.away]
+        if game.played:
+            hg = np.full(simulations, game.home_goals, dtype=np.int16)
+            ag = np.full(simulations, game.away_goals, dtype=np.int16)
+        else:
+            edge = (ratings[:, hi] + 42 - ratings[:, ai]) / 400
+            home_rate = np.clip(2.75 * np.exp(edge * 0.55), 1.15, 5.2)
+            away_rate = np.clip(2.45 * np.exp(-edge * 0.55), 1.05, 4.9)
+            hg, ag = rng.poisson(home_rate), rng.poisson(away_rate)
+        draw = hg == ag
+        if game.played and game.overtime:
+            # Registrerade slutresultat innehåller det avgörande målet.
+            home_win = hg > ag
+            away_win = ag > hg
+            overtime = np.ones(simulations, dtype=bool)
+        else:
+            overtime = draw.copy()
+            shootout_home = rng.random(simulations) < 1 / (1 + 10 ** (-(ratings[:, hi] - ratings[:, ai]) / 400))
+            home_win = (hg > ag) | (draw & shootout_home)
+            away_win = ~home_win
+        regulation_home = home_win & ~overtime
+        regulation_away = away_win & ~overtime
+        points[:, hi] += regulation_home * 3 + (home_win & overtime) * 2 + (away_win & overtime)
+        points[:, ai] += regulation_away * 3 + (away_win & overtime) * 2 + (home_win & overtime)
+        wins[:, hi] += home_win
+        wins[:, ai] += away_win
+        goal_diff[:, hi] += hg - ag
+        goal_diff[:, ai] += ag - hg
+
+    # Lexikografisk tabellnyckel med minimalt slumpbrus för helt lika utfall.
+    score = points * 10_000 + wins * 100 + goal_diff + rng.random(points.shape) * 0.01
+    order = np.argsort(-score, axis=1)
+    ranks = np.empty_like(order)
+    rows = np.arange(simulations)[:, None]
+    ranks[rows, order] = np.arange(1, len(teams) + 1)
+    return Forecast(points=points, ranks=ranks, team_names=names)
+
+
+def points_requirement(forecast: Forecast, name: str, cut: int = 6) -> tuple[int, int]:
+    """Median och 80-percentil för poängen hos sista lag över strecket."""
+    cutoff_points = np.sort(forecast.points, axis=1)[:, -cut]
+    return int(np.median(cutoff_points)), int(np.quantile(cutoff_points, 0.8))
+
+
+def promotion_probability(forecast: Forecast, name: str) -> float:
+    """En transparent slutspelsapproximation villkorad på grundserieplats."""
+    rank = forecast.ranks[:, forecast.team_index(name)]
+    stage_factor = np.select(
+        [rank <= 2, rank <= 6, rank <= 10],
+        [0.23, 0.15, 0.07],
+        default=0.0,
+    )
+    return float(np.mean(stage_factor))
