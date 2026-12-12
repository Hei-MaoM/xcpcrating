"""Pre-event observations shared by History, Form, trend and context."""
from collections import Counter, defaultdict
from datetime import datetime
from itertools import groupby
from math import fsum, log1p, sqrt
from statistics import NormalDist
from typing import NamedTuple

from ..tier import classify_tier
from .incremental import INITIAL_EXPECT as INITIAL

# Performance center, spread, sample weight. Online qualifiers use the regional
# ladder step but have their own observation scale.
TIERS = {
    'online': (0., 1., 1.),
    'regional': (.8, .85, 1.3),
    'final': (1.6, .75, 1.5),
    'invitational': (.25, .85, .7),
    'provincial': (-.1, .85, .6),
}
_NORMAL = NormalDist()


class Result(NamedTuple):
    at: datetime
    tier: str
    z: float
    score: float
    weight: float


def observation_tier(contest):
    tier = classify_tier(contest)
    return 'online' if tier == 'regional' and 'preliminary' in contest.id else tier


def observations(teams, tier, at):
    center, scale, weight = TIERS[tier]
    start = 0
    for _, tied in groupby(teams, key=lambda t: t.rank):
        block = list(tied)
        z = _NORMAL.inv_cdf(1 - (start + len(block) / 2) / len(teams))
        result = Result(at, tier, z, center + scale * z, weight)
        for team in block:
            yield team, result
        start += len(block)


def prior(history, at, days, mass):
    total = 0.
    for r in history:
        w = r.weight * 2 ** (-(at - r.at).days / days)
        total += r.score * w
        mass += w
    return total / mass, mass


def add_context(rows, history, context):
    """Compute every profile before writing any new performance to history."""
    if not rows:
        return
    at, tier = rows[0][1][:2]
    mu, scale, weight = TIERS[tier]
    profiles = {}
    for team, _ in rows:
        for m in team.members:
            value, mass = prior(history.get(m.key, ()), at, 200, .5)
            profiles[m.key] = value, 1. - .5 / mass
    n = len(rows)
    avg = sum(t.solved for t, _ in rows) / n
    std = max(.5, sqrt(sum((t.solved - avg) ** 2 for t, _ in rows) / n))
    groups = Counter(t.solved for t, _ in rows)
    center = defaultdict(float)
    for team, r in rows:
        center[team.solved] += r.z / groups[team.solved]
    field = sum(max((profiles[m.key][0] for m in team.members), default=0.)
                for team, _ in rows) / n
    for team, r in rows:
        solved = (team.solved - avg) / std
        for m in team.members:
            me, confidence = profiles[m.key]
            peers = [profiles[p.key] for p in team.members if p.key != m.key]
            best = max((v for v, _ in peers), default=0.)
            known = sum(p for _, p in peers) / max(1, len(peers))
            values = (mu + scale * solved, scale * (r.z - center[team.solved]),
                      solved - r.z, max(0., solved - 1.4), r.score * known, best, known,
                      (r.score - best) * known, max(0., best - me) * confidence,
                      field, field * r.score, field - mu)
            context[m.key].append((at, weight, values))


def contextual(rows, cutoff):
    totals, mass = [0.] * 12, .5
    for at, base, values in rows:
        w = base * 2 ** (-((cutoff - at).total_seconds() / 86400) / 180)
        mass += w
        for i, value in enumerate(values):
            totals[i] += value * w
    return tuple(value / mass for value in totals)


def trend(history, cutoff):
    # Seven statistics per horizon: short, long, three tier groups, asymmetric.
    stats = [[0.] * 6 for _ in range(6)]
    for r in history:
        elapsed = (cutoff - r.at).total_seconds() / 86400
        tier = 2 if r.tier == 'online' else 3 if r.tier in ('regional', 'final') else 4
        s = r.score
        for i, half in ((0, 60), (1, 365), (tier, 180), (5, 150)):
            w = r.weight * 2 ** (-elapsed / half)
            if i == 5 and s < 0:
                w *= .4
            a = stats[i]
            a[0] += w
            a[1] += w * s
            a[2] += w * s * s
            a[3] += w * max(s - 1.5, 0.)
            a[4] += w * max(s - .5, 0.)
            a[5] += w * min(s, 0.)
    features = []
    for total, value, sq, upper, mid, below in stats:
        mass = total + .35
        mean = value / mass
        features.extend((mean, log1p(total), total / mass, sqrt(max(0., (sq + .12) / mass - mean * mean)),
                         upper / mass, mid / mass, below / mass))
    return features


def _survival(elapsed, width):
    if not width:
        return float(elapsed.days < 120)
    offset = elapsed.total_seconds() / 86400 - 120
    if offset <= -width:
        return 1.
    if offset >= width:
        return 0.
    t = .5 * (1 - offset / width)
    return t * t * (3 - 2 * t)


def parts(base, school, history, cutoff, width):
    """Return 18 History features and the unrounded Form for a shared window."""
    first = ((base - INITIAL) / 400, school)
    n = len(history)
    if not n:
        return first + (0.,) * 16, base

    # History accumulates oldest first. Keep separate denominators for Form.
    recent, downside, mass = 0., 0., .25
    old, old_mass = 0., .5
    regional, reg_mass, reg_count = 0., .5, 0
    for r in history:
        elapsed = cutoff - r.at
        w = r.weight * 2 ** (-elapsed.days / 180)
        recent += w * r.score
        downside += w * min(r.z, 0.)
        mass += w
        if r.tier != 'online' or not _survival(elapsed, width):
            old += w * r.score
            old_mass += w
        if r.tier in ('regional', 'final'):
            regional += w * r.score
            reg_mass += w
            reg_count += 1

    total, form_mass = 0., .25
    earlier, earlier_mass = 0., .5
    candidates = []
    for i, r in enumerate(reversed(history)):
        elapsed = cutoff - r.at
        days = elapsed.days
        w = r.weight * .9 ** i * 2 ** (-days / 150)
        adjustment = 220 if r.tier == 'online' else 30 if r.tier == 'regional' else 0
        total += w * (300 * r.score + adjustment - 120 * min(days / 250, 1) - 55 * min(r.z, 0))
        form_mass += w
        p = _survival(elapsed, width) if r.tier == 'online' else 0.
        if p:
            candidates.append((p, r, w))
        else:
            earlier += w * r.score
            earlier_mass += w

    fixed = INITIAL + 1.075 * (base - INITIAL) + total / form_mass + 70 * school
    experience = log1p(n)
    # Each slice has one common window for all qualifiers. Integrate the
    # nonlinear peak and mean within each slice, dropping oldest results first.
    slices = []
    lower = 0.
    while True:
        count = len(candidates)
        upper = candidates[-1][0] if count else 1.
        if upper > lower:
            zs = [r.z for _, r, _ in reversed(candidates)]
            mean = sum(zs) / count if count else 0.
            upside = max(zs) - mean if count else 0.
            change = mean - old / old_mass if 0 < count < n else 0.
            scores = [r.score for _, r, _ in candidates]
            peak = max(scores) - sum(scores) / count if count else 0.
            form = (fixed + 45 * peak + 50 * experience
                    - 80 * earlier / earlier_mass - 25 * count)
            values = (old / old_mass, mean, upside, count, float(bool(count)), change, form)
            slices.append(tuple((upper - lower) * x for x in values))
        if upper == 1.:
            break
        lower, r, w = candidates.pop()
        earlier += w * r.score
        earlier_mass += w
        w = r.weight * 2 ** (-(cutoff - r.at).days / 180)
        old += w * r.score
        old_mass += w

    old_form, mean, upside, count, has, change, form = map(fsum, zip(*slices))
    age = min((cutoff - history[-1].at).days / 365, 2.)
    span = min((history[-1].at - history[0].at).days / 365, 4.)
    features = first + (experience, age, span, recent / mass, downside / mass, old_form,
                        mean, upside, count, has, regional / reg_mass, log1p(reg_count),
                        reg_count / n, change, history[-1].score, 1.)
    return features, form
