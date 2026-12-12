"""Frozen single-player inference. No fitting, preview rosters or saved replay state."""
from collections import defaultdict
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
import json
from math import exp, fsum, isfinite
from pathlib import Path

from ..perf import lse_aggregate
from . import blend_features as features
from .base import PlayerRating
from .incremental import INITIAL_EXPECT, UNRATED_CONTESTS, IncrementalEngine

DEFAULT_MODEL = Path(__file__).with_name('blend_v2.json')
POLICIES = ('full', 'none', 'exp5', 'exp10', 'smooth20')
# Order is part of the fitted model. Missing block retains idle_years, while
# explicit 'core' zeros it even though the two have identical dimensionality.
BLOCKS = {
    'core': (),
    'rank': (0, 1, 3, 4, 6, 7, 8, 10, 11, 13),
    'tier': (14, 15, 16, 17, 18, 19, 21, 22, 23, 24, 25, 26, 28, 29, 30, 31, 32, 33),
    'shape': (35, 37, 38, 39, 40, 41),
    'both': (0, 1, 3, 7, 8, 10, 14, 16, 17, 18, 21, 23, 24, 25, 28, 30, 31, 32, 35, 38, 39, 40),
}
CONTEXT = {'solved': (0, 1, 2, 3), 'team': (4, 5, 6, 7, 8), 'field': (9, 10, 11), 'all': tuple(range(12))}


def _number(x, field):
    if type(x) not in (int, float) or not isfinite(x):
        raise ValueError(f'{field} must be a finite number')
    return float(x)


def _retention(n, policy):
    if policy == 'full':
        return 1.
    if policy == 'none':
        return 0.
    if policy == 'smooth20':
        t = min(n, 20) / 20
        return (1 - t) ** 2 * (1 + 2 * t)
    return exp(-n / (5 if policy == 'exp5' else 10))


@dataclass(frozen=True, slots=True)
class _Component:
    mix: float
    width: float
    policy: str
    share: float
    w: tuple[float, ...]
    block: str | None
    context: str | None

    @classmethod
    def parse(cls, raw):
        if not isinstance(raw, dict):
            raise ValueError('expected a JSON object')
        mix = _number(raw.get('mix'), 'mix')
        width = _number(raw.get('width'), 'width')
        share = _number(raw.get('share'), 'share')
        if width < 0 or mix < 0 or not 0 <= share <= 1:
            raise ValueError('expected width >= 0, mix >= 0 and 0 <= share <= 1')
        policy, block, context = raw.get('policy'), raw.get('block'), raw.get('context')
        if policy not in POLICIES:
            raise ValueError(f'unknown policy {policy!r}')
        if block not in (None, *BLOCKS):
            raise ValueError(f'unknown block {block!r}')
        if context not in (None, *CONTEXT):
            raise ValueError(f'unknown context {context!r}')
        n = 18 + len(BLOCKS.get(block, ())) + len(CONTEXT.get(context, ()))
        w = raw.get('w')
        if not isinstance(w, (list, tuple)) or len(w) != n:
            raise ValueError(f'expected {n} weights in w for block={block!r}, context={context!r}')
        return cls(mix, width, policy, share, tuple(_number(x, 'w') for x in w), block, context)

    def score(self, parts, n, trend, context):
        raw, form = parts
        row = list(raw)
        row[1] *= _retention(n, self.policy)
        if n:
            form += 70. * (row[1] - raw[1])
        if self.block is not None:
            row[3] = 0.
            row.extend(trend[i] for i in BLOCKS[self.block])
        if self.context is not None:
            row.extend(context[i] for i in CONTEXT[self.context])
        history = round(INITIAL_EXPECT + fsum(x * w for x, w in zip(row, self.w, strict=True)), 2)
        form = round(form, 2)
        if self.share == .5:
            return round((history + form) / 2, 2)
        return round((1 - self.share) * history + self.share * form, 2)


BEIJING = timezone(timedelta(hours=8))


def day_start(at: datetime) -> datetime:
    if at.tzinfo is None:
        raise ValueError('start_at must include a timezone')
    return at.astimezone(BEIJING).replace(hour=0, minute=0, second=0, microsecond=0)


def team_rating(values) -> float | None:
    known = [x for x in values if x is not None]
    return lse_aggregate(known) if known else None


class BlendRatingEngine(IncrementalEngine):
    """Keep the latent ladder separate from the published time-dependent score."""

    name = 'blend-v2'

    def __init__(self, *, official_only=False):
        super().__init__(official_only=official_only)
        model = json.loads(DEFAULT_MODEL.read_bytes())
        self._components = tuple(_Component.parse(c) for c in model['components'])
        self._widths = tuple(dict.fromkeys(c.width for c in self._components))
        self._history = defaultdict(list)
        self._schools = defaultdict(list)
        self._context = defaultdict(list)
        self._school_cache = {}
        self._ratings = {}
        self._cache_time = None
        self.cutoff = None

    def process_contest(self, contest) -> None:
        at = contest.start_at
        if self._now is not None and at < self._now:
            raise ValueError('Replay contests chronologically')
        self.cutoff = day_start(at) + timedelta(days=1)
        super().process_contest(contest)
        self._now = at
        self._ratings.clear()
        self._school_cache.clear()
        if contest.id in UNRATED_CONTESTS:
            return
        teams = [t for t in contest.teams if self._counts(t)]
        tier = features.observation_tier(contest)
        rows = list(features.observations(teams, tier, at))
        features.add_context(rows, self._history, self._context)
        for team, result in rows:
            for member in team.members:
                self._history[member.key].append(result)
            for org in {m.org for m in team.members}:
                self._schools[org].append(result)

    def rating(self, key: str, cutoff: datetime | None = None) -> float | None:
        cutoff = cutoff or self.cutoff
        if cutoff is None:
            return None
        if cutoff.tzinfo is None or (self._now is not None and cutoff <= self._now):
            raise ValueError('Only replay contests strictly before the requested cutoff')
        if cutoff != self._cache_time:
            self._ratings.clear()
            self._school_cache.clear()
            self._cache_time = cutoff
        if key in self._ratings:
            return self._ratings[key]
        player = self._players.get(key)
        if player is None:
            return None
        org = player['org']
        if org not in self._school_cache:
            self._school_cache[org] = features.prior(self._schools.get(org, ()), cutoff, 500, 12.)[0]
        school = self._school_cache[org]
        base = round(float(player['expect']), 2)
        history = self._history.get(key, ())
        parts = {w: features.parts(base, school, history, cutoff, w) for w in self._widths}
        trend = features.trend(history, cutoff)
        context = features.contextual(self._context.get(key, ()), cutoff)
        score = round(sum(c.mix * c.score(parts[c.width], len(history), trend, context)
                          for c in self._components), 2)
        self._ratings[key] = score
        return score

    def predict_scores(self, contest) -> list[float | None]:
        return [team_rating(self.rating(m.key, contest.start_at) for m in t.members)
                if self._counts(t) else None for t in contest.teams]

    def leaderboard(self, min_contests: int = 1) -> list[PlayerRating]:
        rows = [PlayerRating(key, p['display_name'], p['org'], self.rating(key), p['played'],
                             extra={'expect': p['expect']})
                for key, p in self._players.items() if p['played'] >= min_contests]
        return sorted(rows, key=lambda row: (-row.rating, row.key))
