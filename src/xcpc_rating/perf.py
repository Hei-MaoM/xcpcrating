"""Shared performance-rating mechanism.

These pure, numpy-vectorized functions recover each team's performance rating
``R*`` from a field of pre-contest team strengths and the realized standings --
one definition of "what level a team played at this contest":

1. **Normalized LSE** (:func:`lse_aggregate`): average Elo odds, then convert
   back to the individual rating scale.
2. **Seeds** (:func:`compute_seeds`): the classic Elo pairwise expected rank.
3. **Performance ratings** (:func:`compute_performances`): solve
   ``g(R) = sqrt(seed * actual_rank)`` per team via a safeguarded Newton solve.

No state is held here; callers persist samples however they wish.
"""

import math

import numpy as np

INITIAL_RATING = 1500.0
ELO_SCALE = 400.0
PERF_LOW = -2000.0
PERF_HIGH = 6000.0
BISECTION_ITERS = 60
# A ghost team (no members) stands in for a prior-strength squad of three
# rookies; its LSE strength is fixed and never persisted.
GHOST_TEAM_SIZE = 3
# Champion-performance loss budget: the rating R at which beating the *entire*
# field is a coin flip satisfies prod_j (1 - P_loss_j) = 1/2, i.e. exactly
# sum_j -ln(1 - P_loss_j) = ln 2. (The small-p first-order form sum_j P_loss_j
# = ln 2 over-spends the budget when one opponent dominates: with a single
# equal opponent it would place the champion *below* them, where the exact form
# correctly returns "level with the best opponent".) See champion_performance.
CHAMPION_LOSS_BUDGET = math.log(2.0)


def lse_aggregate(member_strengths, *, normalized: bool = True) -> float:
    """Return the rating of the mean Elo odds, or their sum for legacy replays.

    The normalized result is between the weakest and strongest member ratings.
    Callers with a custom prior (e.g. the player ladder) supply their own ghosts.
    """
    if len(member_strengths) == 0:
        member_strengths = [INITIAL_RATING] * GHOST_TEAM_SIZE
    peak = float(max(member_strengths))
    odds = math.fsum(10.0 ** ((float(s) - peak) / ELO_SCALE) for s in member_strengths)
    if normalized:
        odds /= len(member_strengths)
    return peak + ELO_SCALE * math.log10(odds)


def _rank_curve(values, inverse_odds, counts, *, derivative=False):
    """Evaluate the Elo curve with one exponent per row, in bounded batches."""
    ranks = np.empty(len(values))
    if derivative:
        slopes = np.empty(len(values))
    for start in range(0, len(values), 256):
        sl = slice(start, start + 256)
        odds = np.power(10., values[sl] / ELO_SCALE)
        prob = 1. / (1. + odds[:, None] * inverse_odds)
        ranks[sl] = .5 + (prob * counts).sum(axis=1)
        if derivative:
            slopes[sl] = -(math.log(10.) / ELO_SCALE) * (prob * (1. - prob) * counts).sum(axis=1)
    return (ranks, slopes) if derivative else ranks


def _opponents(ratings):
    field, counts = np.unique(ratings, return_counts=True)
    return np.power(10., -field / ELO_SCALE), counts.astype(float)


def compute_seeds(team_ratings) -> np.ndarray:
    """Expected ranks under the Elo logistic curve, including the 0.5 correction."""
    ratings = np.asarray(team_ratings, dtype=float)
    return _rank_curve(ratings, *_opponents(ratings))


def _solve_performances(targets: np.ndarray, ratings: np.ndarray) -> np.ndarray:
    """Bracket on a shared grid, refine with Newton, bisect on unsafe steps."""
    opponents = _opponents(ratings)
    grid = np.linspace(PERF_LOW, PERF_HIGH, 257)
    ranks = _rank_curve(grid, *opponents)
    right = np.searchsorted(-ranks, -targets).clip(1, len(grid) - 1)
    lo, hi = grid[right - 1], grid[right]
    result = np.interp(-targets, -ranks, grid)
    active = np.flatnonzero((targets < ranks[0]) & (targets > ranks[-1]))
    for _ in range(BISECTION_ITERS):
        if not len(active):
            break
        x = result[active]
        value, slope = _rank_curve(x, *opponents, derivative=True)
        diff = value - targets[active]
        step = diff / np.minimum(slope, -1e-30)
        lo[active] = np.where(diff > 0, x, lo[active])
        hi[active] = np.where(diff > 0, hi[active], x)
        candidate = x - step
        bounded = (candidate >= lo[active]) & (candidate <= hi[active])
        result[active] = np.where(bounded, candidate, .5 * (lo[active] + hi[active]))
        active = active[np.abs(step) > 1e-10]
    return result


def champion_performance(team_ratings, champion_index: int,
                         top_k: int | None = None) -> float:
    """Right-censored champion performance: "beating this whole field = 50%".

    The geometric-mean target of :func:`compute_performances` leaks a team's
    *own* pre-contest rating into its own performance via the seed: a strong
    favourite has ``seed ~= 1``, so winning forces the solved ``R*`` up to a
    level that beats every opponent with near-certainty (field-top + 1500..1900)
    -- a rich-get-richer feedback that inflates the whole top of the scale. But a
    win is a *right-censored* observation: it only proves a lower bound, and the
    statistically honest location for that bound is the level at which winning
    the contest outright was a coin flip.

    So for a rank-1 team this solves, over the *opponents only* (its own rating
    is excluded entirely -- no self-leak),

        prod_{j != i} (1 - P(R loses to r_j)) = 1/2
        <=>  sum_{j != i} -ln(1 - P(R loses to r_j)) = ln 2

    The left side of the log form is strictly decreasing in ``R``, so bisection
    on the same ``[PERF_LOW, PERF_HIGH]`` bracket converges. Properties: with a
    single equal opponent the solution is exactly that opponent's rating
    (beating one equal team once proves parity, no more); when one rival
    dominates the field it sits at/just above that rival ("about as good as the
    best of them"); over a flat field it grows with field size roughly as
    ``r + 400*log10(N / ln 2)``. Consumed for rank-1 teams only on the
    non-cf-pure path; the default cf-pure solve leaves every rank untouched.

    ``top_k`` (optional) restricts the opponent pool to the K strongest
    opponents: "winning this contest" is then read as "beating its title
    contenders", so the certified bound tracks the head of the field rather
    than growing another ``+400*log10(N)`` margin from sweeping a long tail of
    weak teams (the field-size inflation the tier system exists to fight).

    A field with no opponents (single-team contest) degenerately returns the
    team's own rating.
    """
    ratings = np.asarray(team_ratings, dtype=float)
    opponents = np.delete(ratings, champion_index)
    if opponents.size == 0:
        return float(ratings[champion_index])
    if top_k is not None and opponents.size > top_k:
        opponents = np.sort(opponents)[-top_k:]
    low, high = PERF_LOW, PERF_HIGH
    for _ in range(BISECTION_ITERS):
        mid = 0.5 * (low + high)
        loss = 1.0 / (1.0 + np.power(10.0, (mid - opponents) / ELO_SCALE))
        spent = float(-np.log1p(-loss).sum())  # sum_j -ln(1 - p_j), exact form
        # Budget decreasing in R: above ln 2 means R is still too weak.
        if spent > CHAMPION_LOSS_BUDGET:
            low = mid
        else:
            high = mid
    return 0.5 * (low + high)


def compute_performances(team_ratings, ranks) -> np.ndarray:
    """Recover each team's performance rating ``R*`` from the standings.

    Given the pre-contest team strengths ``team_ratings`` and the realized
    ``ranks``, compute each team's seed, form the per-team geometric-mean target
    ``m_i = sqrt(seed_i * rank_i)``, and invert ``g(R_i) = m_i`` for the
    performance rating ``R*_i``. ``R*_i`` is the level team ``i`` actually played
    at this contest -- one performance sample for each of its members.
    """
    ratings = np.asarray(team_ratings, dtype=float)
    actual_ranks = np.asarray(ranks, dtype=float)
    seeds = compute_seeds(ratings)
    targets = np.sqrt(seeds * actual_ranks)  # geometric mean m_i
    return _solve_performances(targets, ratings)
