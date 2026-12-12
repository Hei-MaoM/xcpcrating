"""Predict school standings using each school's strongest official team per event."""
from __future__ import annotations

from typing import NamedTuple

from ..model import Contest
from .blend import day_start
from .blend_features import observations, observation_tier
from .incremental import UNRATED_CONTESTS

MU0 = 1500.
SCALE = 300.
PRIOR_MASS = .35
HISTORY_FLOOR = .10


def season(at):
    local = day_start(at)
    return local.year - int(local.month < 8)


def school_standings(contest: Contest) -> dict[str, int]:
    """Map each participating school to its best (smallest) official team rank.

    Only ``official`` & ``participated`` rostered teams count; a team's school is
    its members' shared org (the loader assigns every member of a row the row's
    organization). Teams with an empty org or no roster are ignored. A school that
    fielded several teams keeps its strongest result.
    """
    best: dict[str, int] = {}
    for team in contest.teams:
        if not (team.official and team.participated and team.members):
            continue
        org = team.members[0].org
        if not org or not org.strip():
            continue
        if org not in best or team.rank < best[org]:
            best[org] = team.rank
    return best


def rank_among_schools(best_ranks: list[int]) -> list[int]:
    """1224 competition ranks over per-school best-team ranks (smaller = better).

    Two schools whose best teams tied on contest rank share a school rank. The
    result is aligned to the input order, so it pairs with the schools' rating
    list for the performance solve.
    """
    order = sorted(range(len(best_ranks)), key=lambda i: best_ranks[i])
    ranks = [0] * len(best_ranks)
    prev_value = None
    current = 0
    for position, idx in enumerate(order):
        value = best_ranks[idx]
        if prev_value is None or value != prev_value:
            current = position + 1
        ranks[idx] = current
        prev_value = value
    return ranks


class SchoolStanding(NamedTuple):
    """One school's row on the leaderboard."""

    org: str
    rating: float
    contests: int


class SchoolResult(NamedTuple):
    """One school's result in one contest (a row of the 学校成绩 history)."""

    org: str
    team_rank: int      # best official team's rank among all teams
    school_rank: int    # this school's rank among schools (1224)
    school_count: int   # number of schools in the contest
    perf: float         # the school's performance this contest


class SchoolEngine:
    """Season-weighted best performances with a permanent component."""

    def __init__(self) -> None:
        self._schools: dict[str, dict] = {}

    def prior_rating(self) -> float:
        return MU0

    def rating(self, org: str) -> float:
        state = self._schools.get(org)
        return state['rating'] if state else MU0

    def score_contest(self, contest: Contest) -> list[SchoolResult]:
        if contest.id in UNRATED_CONTESTS:
            return []
        standings = school_standings(contest)
        if len(standings) < 2:
            return []
        teams = [t for t in contest.teams if t.official and t.participated]
        best = {}
        for team, obs in observations(teams, observation_tier(contest), contest.start_at):
            if team.members:
                best.setdefault(team.members[0].org, obs)

        results = []
        ranks = rank_among_schools(list(standings.values()))
        for (org, team_rank), rank in zip(standings.items(), ranks):
            obs = best[org]
            state = self._schools.setdefault(org, dict(
                contests=0, at=obs.at, total=0., mass=0., recent=0., recent_mass=0., rating=MU0,
            ))
            if obs.at < state['at']:
                raise ValueError('Replay contests chronologically')
            # The all-time component never decays. Halve only the recent component
            # for each season crossed since this school's last counted appearance.
            decay = .5 ** (season(obs.at) - season(state['at']))
            state['at'] = obs.at
            state['total'] += HISTORY_FLOOR * obs.weight * obs.score
            state['mass'] += HISTORY_FLOOR * obs.weight
            weight = (1 - HISTORY_FLOOR) * obs.weight
            state['recent'] = state['recent'] * decay + weight * obs.score
            state['recent_mass'] = state['recent_mass'] * decay + weight
            mass = PRIOR_MASS + state['mass'] + state['recent_mass']
            state['rating'] = MU0 + SCALE * (state['total'] + state['recent']) / mass
            state['contests'] += 1
            results.append(SchoolResult(org, team_rank, rank, len(standings), MU0 + SCALE * obs.score))
        return results

    def process_contest(self, contest: Contest) -> None:
        """Record one performance per participating school."""
        self.score_contest(contest)

    def leaderboard(self, min_contests: int = 1) -> list[SchoolStanding]:
        """All schools with ``>= min_contests`` games, ordered by rating desc.

        Ties on the (full-precision) rating fall back to the org name so the order
        is deterministic across runs.
        """
        rows = [
            SchoolStanding(org, state["rating"], state["contests"])
            for org, state in self._schools.items()
            if state["contests"] >= min_contests
        ]
        rows.sort(key=lambda row: (-row.rating, row.org))
        return rows
