"""Counted patterns over the papers he has accepted, with their N and an honest interval.

    wilson(k, n, z=1.96)                              -> (low, high)    the Wilson score interval of k out of n
    compute_patterns(qs, papers, floor_papers, floor_questions) -> PatternSet
    quiet_topics(qs, papers, r=3)                     -> [topic key]    seen, but not in the last r papers

Everything here is a count of what is on file. A topic's k is the number of papers that set it, N
the number of papers with at least one accepted question; the interval says how far k / N can be
trusted with that few papers (Wilson, because it stays inside 0..1 and is honest at k = 0 and k = N,
where the plain normal interval is not). Nothing is a forecast: the sentence restates the counts.
A solution sheet is not a paper that was set: it is never one of the N and never adds to a k. The questions split out of
its items (wave EW14 W4) are counted questions of their topics (`questions`, typical marks, `from_solutions`), and the
sentence says how many there are and that they count in no paper (see _evidence). A sheet adds NO marks-weight entry:
marks weight is a share of one sitting's marks, and a sheet's only "total" would be the sum of its split questions, so
one split question would give its topic a weight of 1.0 (29 Nov review). R-86 splits only sheets NOT paired with a
paper on file (a paired sheet's questions already stand on that paper; a split would set the same question twice on one
evening sheet); a split made before a later pairing is kept and counted by R-65 as `split_and_paired`.

Only ACCEPTED questions that carry a unit and a topic are counted (a pending or rejected question
is not evidence, an untagged one has no topic); the untagged accepted ones are counted in
`n_untagged` so the screen can say how many are still waiting for a tag. The floor (3 papers and 20
counted questions, spec 20.7.9, assumptions to tune) is a flag, not a gate: below it the numbers
are still returned, with `provisional` true and what is still needed in `floor`.

A question the model drafted from his notes (origin "model-draft", wave EW15 S3) was never set either. It is listed under
its topic (`questions`) and counted in `drafted` per topic and `n_drafted` overall, and nothing else: it adds nothing to
N (the per-subject Drafts paper is not one of the N), to a k, to the years, pairs, families, quiet topics, the marks
weight, the assumed marks or the floor, and the sentence says it was written by the model from his notes, not checked,
and counts in no paper. A question he flagged wrong (`flag: "wrong"`, R-07) is left out of everything.

No clock is read: years_since is measured from the newest paper's year, so the same files give the
same answer on any day (the gate compares two runs).
"""
from __future__ import annotations

import math
from itertools import combinations
from statistics import median
from typing import Optional, TypedDict

from .. import ww_generator
from .families import Family, find_families
from .roles import counts_as_question
from .schema import FLOOR_PAPERS, FLOOR_QUESTIONS, PaperMeta, Question

DRAFT_ORIGIN = "model-draft"
PAIR_MIN_PAPERS = 4       # fewer papers than this: a pair of topics is chance co-occurrence, not a pattern
PAIR_MIN_SHARED = 3        # a pair is listed only when it shares at least this many papers
QUIET_R = 3


class TopicCount(TypedDict, total=False):
    key: str
    unit: int
    topic: str
    k: int
    n: int
    low: float
    high: float
    last_year: Optional[int]
    years_since: Optional[int]
    marks_weight: dict
    typical_marks: Optional[float]
    questions: list[str]


class PatternSet(TypedDict, total=False):
    n_papers: int
    n_questions: int
    n_untagged: int
    papers: list[dict]
    topics: list[TopicCount]
    pairs: list[dict]
    quiet: dict
    families: list[Family]
    sentence: str
    floor: dict
    provisional: bool


def wilson(k: int, n: int, z: float = 1.96) -> tuple[float, float]:
    if n <= 0:
        return 0.0, 1.0
    p = k / n
    denom = 1 + z * z / n
    centre = (p + z * z / (2 * n)) / denom
    half = z * math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / denom
    # at k = 0 the lower bound and at k = n the upper bound are exactly 0 and 1; float arithmetic lands a hair off
    return (0.0 if k <= 0 else max(0.0, centre - half)), (1.0 if k >= n else min(1.0, centre + half))


def _evidence(qs: list[Question], papers: list[PaperMeta]) -> tuple[list[Question], list[PaperMeta], set]:
    """What may count as a past question (wave EW11): a solution sheet's items are answers, never questions (in two such
    files of his only 9 of 34 items read like questions), and an item judged not a question (`not_question`, by rule or
    the model) is left out too. Both go before anything is counted, so k, N, the marks weight and the order of R-17
    never see them.

    A question split out of a sheet's item (origin "solution", wave EW14 W4, roles.counts_as_question) is kept: it adds to
    its topic's question list and typical marks. The sheet itself is NOT a paper that was set, so it is
    left out of the papers: it never adds to N, to a topic's k ("set in k of N papers"), to the years, pairs or quiet
    topics or the marks weight, and no sentence claims a paper for its questions. Returns (questions, papers, ids of the solution sheets)."""
    sheets = {p.get("id") for p in papers if p.get("role") == "solution"}
    by_id = {p.get("id"): p for p in papers}
    # a question he flagged wrong (R-07, wave EW15) is evidence of nothing and must stand on no sheet
    keep = [q for q in qs if q.get("not_question") is not True and q.get("flag") != "wrong"
            and (q.get("paper_id") not in sheets or counts_as_question(q, by_id.get(q.get("paper_id"))))]
    return keep, [p for p in papers if p.get("id") not in sheets], sheets


def _counted(qs: list[Question]) -> list[Question]:
    return [q for q in qs if q.get("status") == "accepted" and q.get("unit") is not None and q.get("topic")]


def is_draft(q: Question) -> bool:
    """A question the model wrote from his notes (drafts.py, draft_fill.py): never a question that was set in a paper."""
    return q.get("origin") == DRAFT_ORIGIN


def _key(q: Question) -> str:
    return ww_generator.topic_key(q["unit"], str(q["topic"]))


def _ordered(papers: list[PaperMeta]) -> list[PaperMeta]:
    """Oldest first: by year, a paper without a year before every dated one, then by when it was added."""
    return sorted(papers, key=lambda p: (p.get("year") is not None, p.get("year") or 0, p.get("added") or "", p.get("id") or ""))


def _with_accepted(qs: list[Question], papers: list[PaperMeta]) -> list[PaperMeta]:
    # a paper that holds only drafts (the per-subject "Drafts" paper) was never set: it is not one of the N
    have = {q.get("paper_id") for q in qs if q.get("status") == "accepted" and not is_draft(q)}
    return [p for p in papers if p.get("id") in have]


def quiet_topics(qs: list[Question], papers: list[PaperMeta], r: int = QUIET_R) -> list[str]:
    qs, papers, _ = _evidence(qs, papers)
    on_file = _ordered(_with_accepted(qs, papers))
    recent ={p["id"] for p in on_file[-min(r, len(on_file)):]} if on_file else set()
    seen_before, seen_recent = set(), set()
    ids = {p["id"] for p in on_file}
    for q in _counted(qs):
        if q.get("paper_id") not in ids or is_draft(q):
            continue
        (seen_recent if q["paper_id"] in recent else seen_before).add(_key(q))
    return sorted(seen_before - seen_recent)


def _plural(n: int, one: str, many: str) -> str:
    return f"{n} {one if n == 1 else many}"


def compute_patterns(qs: list[Question], papers: list[PaperMeta], floor_papers: int = FLOOR_PAPERS,
                     floor_questions: int = FLOOR_QUESTIONS) -> PatternSet:
    qs, papers, sheets = _evidence(qs, papers)
    on_file = _ordered(_with_accepted(qs, papers))
    ids = {p["id"] for p in on_file}
    N = len(on_file)                                       # papers only: a solution sheet is never one of the N
    # counted questions: those of the papers on file, and those split out of solution sheets (EW14 W4). A draft (EW15)
    # is listed under its topic and counted in `drafted`, never here: it adds nothing to N, k, years, pairs, families,
    # the quiet topics, the marks weight or the floor, because no paper ever set it
    drafted = [q for q in _counted(qs) if is_draft(q)]
    counted = [q for q in _counted(qs) if not is_draft(q) and (q.get("paper_id") in ids or q.get("paper_id") in sheets)]
    accepted_all = [q for q in qs if q.get("status") == "accepted" and not is_draft(q)
                    and (q.get("paper_id") in ids or q.get("paper_id") in sheets)]
    n_from_sheets = sum(1 for q in counted if q.get("paper_id") in sheets)
    years = {p["id"]: p.get("year") for p in on_file}
    newest = max((y for y in years.values() if y is not None), default=None)
    # A question bank prints no marks. Its questions still have to be weighed, or a topic taught only through the
    # teacher's question bank never reaches a sheet (28 Nov 2026, a copy of the real store: 94 accepted questions of one
    # subject, 0 topics ranked). Such a question counts as the median of the marks that ARE printed among the counted
    # questions (1 when none is), and every topic says on what basis it was weighed (`marks_basis`), so the assumption
    # is on the screen and not only in this file.
    printed = [float(q["marks"]) for q in counted if q.get("marks")]
    assumed = float(median(printed)) if printed else 1.0

    def _m(q) -> float:
        return float(q["marks"]) if q.get("marks") else assumed
    # the paper's own total when printed; else what its accepted questions add up to
    totals = {}
    for p in on_file:
        t = p.get("total_marks")
        totals[p["id"]] = float(t) if t else sum(_m(q) for q in accepted_all if q["paper_id"] == p["id"])

    by_topic: dict[str, list[Question]] = {}
    drafts_of: dict[str, list[Question]] = {}
    for q in counted:
        by_topic.setdefault(_key(q), []).append(q)
    for q in drafted:
        drafts_of.setdefault(_key(q), []).append(q)
        by_topic.setdefault(_key(q), [])
    topics: list[TopicCount] = []
    paper_sets: dict[str, set] = {}
    for key, rows in by_topic.items():
        mine = drafts_of.get(key, [])
        first = rows[0] if rows else mine[0]
        in_papers = sorted({q["paper_id"] for q in rows if q["paper_id"] in ids})       # k: papers set, never a sheet
        paper_sets[key] = set(in_papers)
        weights = []
        for pid in in_papers:                          # a sheet is not a sitting: it adds no marks-weight entry
            if totals.get(pid):
                weights.append(sum(_m(q) for q in rows if q["paper_id"] == pid) / totals[pid])
        lo, hi = wilson(len(in_papers), N)
        dated = [years[pid] for pid in in_papers if years.get(pid) is not None]
        last = max(dated) if dated else None
        n_printed = sum(1 for q in rows if q.get("marks"))
        basis = "printed" if rows and n_printed == len(rows) else "assumed" if n_printed == 0 else "mixed"
        # a topic only drafts stand in is weighed by the drafts' own marks, which are assumed (draft_fill.py says how)
        marks = [_m(q) for q in rows] if rows else [float(q["marks"]) for q in mine if q.get("marks")]
        topics.append({
            "key": key, "unit": first["unit"], "topic": str(first["topic"]), "k": len(in_papers), "n": N,
            "low": round(lo, 4), "high": round(hi, 4), "last_year": last,
            "years_since": (newest - last) if (last is not None and newest is not None) else None,
            "marks_weight": ({"mean": round(sum(weights) / len(weights), 4), "min": round(min(weights), 4), "max": round(max(weights), 4)}
                             if weights else {"mean": None, "min": None, "max": None}),
            "typical_marks": float(median(marks)) if marks else None,
            "marks_basis": basis, "assumed_marks": None if basis == "printed" else assumed,
            "questions": sorted(q["id"] for q in rows + mine),
            "from_solutions": sum(1 for q in rows if q["paper_id"] in sheets),
            "drafted": len(mine)})
    topics.sort(key=lambda t: (-t["k"], t["unit"], t["topic"]))

    pairs = []
    if N >= PAIR_MIN_PAPERS:
        for a, b in combinations(sorted(paper_sets), 2):
            shared = len(paper_sets[a] & paper_sets[b])
            if shared >= PAIR_MIN_SHARED:
                pairs.append({"a": a, "b": b, "k": shared, "n": N})
        pairs.sort(key=lambda p: (-p["k"], p["a"], p["b"]))

    fams = [f for f in find_families(counted, years) if len(f["question_ids"]) >= 2]
    quiet = {"r": min(QUIET_R, N), "topics": quiet_topics(qs, papers, QUIET_R)}
    need_p, need_q = max(0, floor_papers - N), max(0, floor_questions - len(counted))
    return {
        "n_papers": N, "n_questions": len(counted), "n_untagged": len(accepted_all) - len(counted),
        "n_from_solutions": n_from_sheets, "n_drafted": len(drafted),
        "papers": [{"id": p["id"], "year": p.get("year"), "title": str(p.get("title") or "")} for p in on_file],
        "topics": topics, "pairs": pairs, "quiet": quiet, "families": fams,
        "sentence": _sentence(N, len(counted), topics, quiet, fams, n_from_sheets, len(drafted)),
        "floor": {"papers": floor_papers, "questions": floor_questions, "papers_needed": need_p, "questions_needed": need_q},
        "provisional": bool(need_p or need_q)}


def _sentence(n_papers: int, n_q: int, topics: list[TopicCount], quiet: dict, fams: list[Family], n_sol: int = 0,
              n_drafted: int = 0) -> str:
    # questions read out of solution sheets are said apart: they are counted questions, never a paper that set a topic
    sol = (f" {_plural(n_sol, 'counted question was', 'counted questions were')} read out of solution sheets and "
           f"{'counts' if n_sol == 1 else 'count'} in no paper.") if n_sol else ""
    # and drafts the same way: what they are, in the words every screen uses, and that no paper set them
    if n_drafted:
        sol += (f" {_plural(n_drafted, 'question was', 'questions were')} written by the model from your notes, not "
                f"checked, and {'counts' if n_drafted == 1 else 'count'} in no paper.")
    if not topics:
        return "No accepted question carries a topic yet."
    top = topics[0]
    if not n_papers or not top["k"]:
        return f"No paper on file sets a counted topic; {_plural(n_q, 'counted question', 'counted questions')} in all." + sol
    s = (f"{_plural(n_papers, 'paper', 'papers')} on file with {_plural(n_q, 'counted question', 'counted questions')}; "
         f"{top['topic']} was set in {top['k']} of {top['n']}")
    if len(topics) > 1 and topics[1]["k"] == top["k"]:
        s += f", as were {_plural(sum(1 for t in topics if t['k'] == top['k']) - 1, 'other topic', 'other topics')}"
    s += "." + sol
    if quiet["topics"]:
        s += f" {_plural(len(quiet['topics']), 'topic', 'topics')} set before but not in the last {_plural(quiet['r'], 'paper', 'papers')}."
    if fams:
        s += f" {_plural(len(fams), 'question set', 'question sets')} came back with other numbers."
    return s
