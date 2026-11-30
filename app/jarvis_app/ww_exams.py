"""Exams engine: the papers ahead, how ready he says he is for each, and where the
study minutes between now and the last paper go, by a rule he can read.

    exams(inputs, today, subjects=None, prep=None) -> dict

inputs["exams"]: [{id, subject, title, code, date, start, end, units, may_miss, max,
floor_minutes}] (the date sheet, typed in Settings); inputs["study"]: minutes he can study
on a weekday, a weekend day, and the evening of an exam day; inputs["day"]: {wake, sleep,
sprint_minutes, fixed: [{date, start, end, text, kind}]}; inputs["timetable"]: the class grid.
subjects: the academics.json subjects (id, name, units: [{n, title, topics, exam_weight}]).
prep: the plan state's record {subject: {"topics": {key: {"state", "date"}},
"minutes": [{date, minutes}], "papers": [{date, score, max}]}}.

Topic states (wave EW16, E-01): none, started, practised, completed, mastered. A stored
"learned" reads as "completed" and "solid" as "mastered" (canon_state), so every tap made
before 30 Nov 2026 keeps its meaning.

Three answers, each with how it was made:
  * coverage per paper: from his own taps, weighted by the unit's exam weight. It is a
    self-report, so it is never called a score; the only measured number is a timed
    practice paper's marks, shown next to it.
  * the block plan (RULE below, printed in `reason`, one `why` sentence a day): study is
    placed only between wake and sleep, around his fixed rows, his classes (until the first
    paper) and the papers themselves, in sprints of `sprint_minutes` (25 by default) with a
    5-minute pause after each.
  * a range: coverage on the day if he follows half of the plan, and all of it. A range
    with its assumption stated, never a promise.

Topic estimates (minutes to first learn one): 45 for a high-weight unit, 35 medium,
25 low; a started topic still needs 70 % of that, a practised one 40 %, and a completed
one 40 % to become mastered (a closed-book redo). A timed practice paper with marking is
80 minutes. These are planning guesses written here so they can be argued with, not
measurements. Pure.
"""
from __future__ import annotations

import math
from datetime import date
from typing import Optional

from .ww_base import EngineSpec, add_days, days_between, plural

LEARN_MIN = {"high": 45, "med": 35, "low": 25}
WEIGHT = {"high": 3, "med": 2, "low": 1}
# E-01: the five words he taps. Credit for coverage: completed keeps the 0.6 "learned" had and
# mastered the 1.0 of "solid", so a coverage figure read before the rename does not move.
CREDIT = {"none": 0.0, "started": 0.2, "practised": 0.4, "completed": 0.6, "mastered": 1.0}
TOPIC_STATES = tuple(CREDIT)
LEGACY_STATES = {"learned": "completed", "solid": "mastered"}
STATES = TOPIC_STATES
DONE_STATES = ("completed", "mastered")       # rule c: a topic in these is no longer open
LEARN_LEFT = {"none": 1.0, "started": 0.7, "practised": 0.4}   # share of the learn time still needed
SOLIDIFY = 0.4            # share of the learn time a completed topic still needs to be mastered
PAPER_MIN = 80            # one timed practice paper (60) + marking it (20)
GAP_OVERHEAD = 60         # between two papers: travel, lunch, settling in
GAP_CAP = 150
PRE_PAPER = 30            # a short look at the 2-mark list before a paper that starts at 10:00 or later
REST_AFTER = 90           # rule b: the rest after a paper before study starts again (owner, 30 Nov)
TRAVEL_BEFORE = 60        # no study in the hour before a paper starts
PAUSE = 5                 # after each sprint: 25 + 5 is the usual sprint rhythm
MAX_SUBJECTS = 3          # rule d: at most 3 subjects on one day
MIN_SPRINTS = 2           # rule d: no block under 2 sprints when a day is split
OPEN_FLOOR = 0.15         # rule c: a finished subject still keeps 15 % of its marks open, so it gets a pass
OWN_DUE_FREE_DAYS = 2     # rule c: fewer free days than this after the paper before, and it is due on that paper's date
# Rule f, his own settings (coordinator, 30 Nov): an easy paper's weight is cut and a hard one raised; on his
# store the paper he calls easy took 16 h while a 40-topic subject took under 9 before this.
DIFF_WEIGHT = {"easy": 0.6, "normal": 1.0, "hard": 1.3}
PRIORITY_WEIGHT = {"low": 0.6, "normal": 1.0, "high": 1.4}
# Rule g, turns: within a factor of 2 of the cap's last place, nobody waits over 2 days without a block.
TURN_FACTOR = 2.0
TURN_WAIT = 2
CLASS_MINUTES = 60        # a timetable slot typed without an end
ASSUMED_PAPER = ("10:00", "13:00")   # a paper typed without a time: the common morning sitting, said so in `why`
KIND_LABEL = {"cie": "CIE", "end_sem": "End-sem", "backlog": "Backlog", "other": "Other"}
DAY_NAMES = ("mon", "tue", "wed", "thu", "fri", "sat", "sun")

RULE = ("a. The day before a paper belongs to that paper; when two papers fall on consecutive days, the day before "
        "the first is split between both by open marks. "
        "b. On a paper's day, the time after the paper and a rest of 90 minutes goes to the next paper. "
        "c. Every other day is split among the papers still ahead by open marks over the days until each is due, "
        "times your settings (f). "
        "Open marks are the paper's total times the share of its syllabus topics not yet completed or mastered, at "
        "least 15 % of the total. A paper is due on its own date, except that a paper with fewer than 2 free days "
        "after the paper before it is due on that earlier paper's date, so it is ready before the run starts. "
        "d. At most 3 subjects on one day and no block under 2 sprints; a floor of minutes a day typed for a paper "
        "keeps a thin daily thread for it. "
        "e. Each block names a subject and a unit, the unit with the most open topics first. "
        "f. Your settings on an exam row weigh in: difficulty easy x0.6, hard x1.3; priority low x0.6, high x1.4. "
        "g. Turns: when more papers are ahead than fit in a day, a paper whose weight is within a factor of 2 of "
        "the last one chosen does not wait more than 2 days without a block; the one that has waited longest goes first. "
        "Study sits only between wake and sleep, around fixed rows, classes and the papers.")


def topic_key(unit: int, topic: str) -> str:
    return f"{unit}|{topic}"


def canon_state(s: object) -> Optional[str]:
    """His word for a topic, or None for a word that is not one: the two old words read as the new ones."""
    s = str(s or "")
    s = LEGACY_STATES.get(s, s)
    return s if s in CREDIT else None


def _minutes(hhmm: Optional[str]) -> Optional[int]:
    if not hhmm:
        return None
    h, m = hhmm.split(":")
    return int(h) * 60 + int(m)


def _hm(m: int) -> str:
    m %= 1440
    return f"{m // 60:02d}:{m % 60:02d}"


def _paper_topics(paper: dict, subject: Optional[dict], rec: dict) -> list[dict]:
    units = (subject or {}).get("units") or []
    scope = set(paper.get("units") or []) or {u.get("n") for u in units}
    states = rec.get("topics") or {}
    out = []
    for u in units:
        if u.get("n") not in scope:
            continue
        w = str(u.get("exam_weight") or "med")
        w = w if w in WEIGHT else "med"
        for t in u.get("topics") or []:
            k = topic_key(int(u["n"]), str(t))
            s = canon_state((states.get(k) or {}).get("state", "none")) or "none"
            out.append({"key": k, "unit": int(u["n"]), "unit_title": str(u.get("title") or ""), "topic": str(t),
                        "weight": w, "state": s})
    return out


# His own read of a subject (Settings): an easy paper's topics take less time to learn.
DIFFICULTY = {"easy": 0.7, "normal": 1.0, "hard": 1.3}


def _open_by_unit(topics: list[dict]) -> dict[int, int]:
    out: dict[int, int] = {}
    for t in topics:
        if t["state"] not in DONE_STATES:
            out[t["unit"]] = out.get(t["unit"], 0) + 1
    return out


def _work_items(topics: list[dict], paper_done: bool, difficulty: str = "normal") -> list[dict]:
    """What is left, in the order it should be done (rule e): open topics, the unit with the
    most open topics first (heavier units first on a tie), then a timed paper, then turning
    completed topics into mastered ones."""
    k = DIFFICULTY.get(difficulty, 1.0)
    learn = {w: round(m * k / 5) * 5 for w, m in LEARN_MIN.items()}
    opn = _open_by_unit(topics)
    order = lambda t: (-opn.get(t["unit"], 0), -WEIGHT[t["weight"]], t["unit"])
    unseen = sorted((t for t in topics if t["state"] in LEARN_LEFT), key=order)
    items = [{"kind": "learn", "title": t["topic"], "unit": t["unit"],
              "minutes": max(5, round(learn[t["weight"]] * LEARN_LEFT[t["state"]] / 5) * 5)} for t in unseen]
    if not paper_done and topics:
        items.append({"kind": "paper", "title": "Timed practice paper, then mark it and log the lost marks", "unit": None,
                      "minutes": PAPER_MIN})
    items += [{"kind": "solid", "title": f"Redo closed book: {t['topic']}", "unit": t["unit"],
               "minutes": round(learn[t["weight"]] * SOLIDIFY)}
              for t in sorted((t for t in topics if t["state"] == "completed"), key=lambda t: (-WEIGHT[t["weight"]], t["unit"]))]
    return items


def _coverage(topics: list[dict]) -> Optional[float]:
    tot = sum(WEIGHT[t["weight"]] for t in topics)
    if not tot:
        return None
    return round(sum(WEIGHT[t["weight"]] * CREDIT[t["state"]] for t in topics) / tot, 3)


def _paper_ts(p: dict) -> tuple[str, int]:
    return p["date"], _minutes(p.get("start")) or 0


# ------------------------------------------------------------------ rule c: open marks and due dates
def open_marks(p: dict, topics: list[dict]) -> tuple[float, float]:
    """(open marks, open share). No topic list: the whole paper is open, since nothing says otherwise."""
    total = float(p.get("max") or 20)
    share = (sum(1 for t in topics if t["state"] not in DONE_STATES) / len(topics)) if topics else 1.0
    share = max(OPEN_FLOOR, share)
    return round(total * share, 2), round(share, 3)


def due_dates(papers: list[dict]) -> dict[str, tuple[str, str]]:
    """{paper id: (due date, why)} over papers in time order. A paper with fewer than 2 free days
    after the one before it takes that paper's due date, so a run of close papers is due at its start."""
    out: dict[str, tuple[str, str]] = {}
    prev = None
    for p in sorted(papers, key=_paper_ts):
        if prev is not None:
            free = days_between(prev["date"], p["date"]) - 1
            if free < OWN_DUE_FREE_DAYS:
                d, _ = out[prev["id"]]
                out[p["id"]] = (d, f"{plural(max(0, free), 'free day')} after {prev['title']}, so it is due with it on {d}")
                prev = p
                continue
        out[p["id"]] = (p["date"], "due on its own date")
        prev = p
    return out


def _split(n: int, cands: list[tuple[str, float]], floors: Optional[dict[str, int]] = None,
           ordered: bool = False) -> list[tuple[str, int]]:
    """n sprints among candidates (id, weight), rule d: at most 3 subjects, at least 2 sprints each,
    floors first. A day that holds fewer than 2 sprints gives them all to the first candidate.
    `ordered`: the candidates come already in the order they are chosen in (rule f, turns); the
    sprints are still shared by weight."""
    floors = floors or {}
    if not ordered:
        cands = sorted(cands, key=lambda c: (-c[1], c[0]))
    if n <= 0 or not cands:
        return []
    if n < MIN_SPRINTS:
        return [(cands[0][0], n)]
    chosen = cands[:MAX_SUBJECTS]
    for fid in sorted((c for c in cands if c[0] in floors and c not in chosen), key=lambda c: -c[1]):
        swap = next((c for c in reversed(chosen) if c[0] not in floors), None)
        if swap is None:
            break
        chosen[chosen.index(swap)] = fid
    mins = lambda c: max(MIN_SPRINTS, floors.get(c[0], 0))
    while chosen and sum(mins(c) for c in chosen) > n:
        drop = next((c for c in reversed(chosen) if c[0] not in floors), chosen[-1])
        chosen.remove(drop)
    if not chosen:
        return [(cands[0][0], n)]
    tot = sum(c[1] for c in chosen) or 1.0
    target = {c[0]: n * c[1] / tot for c in chosen}
    alloc = {c[0]: max(mins(c), math.floor(target[c[0]])) for c in chosen}
    while sum(alloc.values()) > n:
        k = max((c[0] for c in chosen if alloc[c[0]] > mins(c)), key=lambda k: (alloc[k] - target[k], k))
        alloc[k] -= 1
    while sum(alloc.values()) < n:
        k = max(target, key=lambda k: (target[k] - alloc[k], -target[k]))
        alloc[k] += 1
    return sorted(((k, v) for k, v in alloc.items() if v > 0), key=lambda kv: (-target[kv[0]], kv[0]))


# ------------------------------------------------------------------ time: between wake and sleep, around what is fixed
def _day_cfg(inputs: dict) -> dict:
    d = inputs.get("day") or {}
    wake = _minutes(d.get("wake")) if d.get("wake") else 600
    sleep = _minutes(d.get("sleep")) if d.get("sleep") else 60
    if sleep <= wake:
        sleep += 1440                 # 01:00 is after midnight, the same night
    return {"wake": wake, "sleep": sleep, "sprint": int(d.get("sprint_minutes") or 25), "fixed": d.get("fixed") or []}


def _paper_span(p: dict) -> tuple[int, int, bool]:
    s, e = _minutes(p.get("start")), _minutes(p.get("end"))
    assumed = s is None
    if s is None:
        s, e = _minutes(ASSUMED_PAPER[0]), _minutes(ASSUMED_PAPER[1])
    if e is None or e <= s:
        e = s + 180
    return s, e, assumed


def _busy(d: str, cfg: dict, timetable: dict, classes_until: Optional[str], todays: list[dict]) -> list[tuple[int, int]]:
    out = []
    for f in cfg["fixed"]:
        if f.get("date") == d and f.get("start"):
            s = _minutes(f["start"])
            e = _minutes(f.get("end")) if f.get("end") else s + 60
            out.append((s, e if e > s else s + 60))
    # Classes only until the first paper: from then on there are only exams (owner, 30 Nov).
    if classes_until and d < classes_until:
        vf = (timetable or {}).get("valid_from")
        wd = DAY_NAMES[date.fromisoformat(d).weekday()]
        if not vf or vf <= d:
            for s in (timetable or {}).get("slots") or []:
                if s.get("day") == wd and s.get("start"):
                    a = _minutes(s["start"])
                    b = _minutes(s.get("end")) if s.get("end") else a + CLASS_MINUTES
                    out.append((a, b if b > a else a + CLASS_MINUTES))
    for p in todays:
        s, e, _ = _paper_span(p)
        out.append((s - TRAVEL_BEFORE, e))
    return sorted(out)


def _free(lo: int, hi: int, busy: list[tuple[int, int]]) -> list[tuple[int, int]]:
    out, cur = [], lo
    for s, e in busy:
        if e <= cur or s >= hi:
            continue
        if s > cur:
            out.append((cur, min(s, hi)))
        cur = max(cur, e)
    if cur < hi:
        out.append((cur, hi))
    return [w for w in out if w[1] > w[0]]


def _fits(windows: list[tuple[int, int]], sprint: int) -> int:
    return sum((b - a + PAUSE) // (sprint + PAUSE) for a, b in windows)


def _place(windows: list[tuple[int, int]], alloc: list[tuple[str, int]], sprint: int) -> list[dict]:
    """Lay the sprints into the free windows in order; a subject's sprints stay one block unless a
    window ends under it, then the rest continues in the next window."""
    out, wi = [], 0
    cur = windows[0][0] if windows else 0
    for pid, n in alloc:
        while n > 0 and wi < len(windows):
            a, b = windows[wi]
            cur = max(cur, a)
            room = (b - cur + PAUSE) // (sprint + PAUSE)
            if room <= 0:
                wi += 1
                continue
            k = min(n, room)
            out.append({"paper": pid, "sprints": k, "start": cur, "end": cur + k * sprint + (k - 1) * PAUSE})
            cur += k * (sprint + PAUSE)
            n -= k
    return out


# ------------------------------------------------------------------ the plan by the rule
def _segments(papers: list[dict], today: str, study: dict, cfg: dict, timetable: dict, logged_today: int) -> list[dict]:
    """The stretches from today to the last paper, each with its budget, its free windows and
    whom it belongs to (`rule` a, b or c; `targets` for a and b)."""
    by_day: dict[str, list[dict]] = {}
    for p in papers:
        by_day.setdefault(p["date"], []).append(p)
    dates = sorted(by_day)
    first, last = dates[0], dates[-1]
    out, d = [], today
    while d <= last:
        todays = sorted(by_day.get(d, []), key=lambda p: _minutes(p.get("start")) or 0)
        busy = _busy(d, cfg, timetable, first, todays)
        weekend = date.fromisoformat(d).weekday() >= 5
        if not todays:
            budget = study["weekend_minutes" if weekend else "weekday_minutes"]
            nxt = add_days(d, 1)
            seg = {"date": d, "lo": cfg["wake"], "hi": cfg["sleep"], "budget": budget, "light": False}
            if nxt in by_day:
                targets = list(by_day[nxt]) + list(by_day.get(add_days(d, 2), []))
                seg.update(rule="a", targets=targets, reserved=True,
                           label=f"Day before {' and '.join(p['title'] for p in by_day[nxt])}")
            else:
                seg.update(rule="c", targets=None, reserved=False, label="Weekend day" if weekend else "Study day")
            out.append(seg)
        else:
            spans = [(p, *_paper_span(p)) for p in todays]
            p0, s0, _, _ = spans[0]
            if s0 >= 10 * 60:
                out.append({"date": d, "lo": cfg["wake"], "hi": s0 - TRAVEL_BEFORE, "budget": PRE_PAPER, "light": True,
                            "rule": "b", "targets": [p0], "reserved": True, "label": f"Before {p0['title']}"})
            for (a, _, ae, _), (b, bs, _, _) in zip(spans, spans[1:]):
                m = max(0, min(GAP_CAP, (bs - ae) - GAP_OVERHEAD))
                if m:
                    # the hour of overhead is the travel hour before b, which _busy already holds
                    out.append({"date": d, "lo": ae, "hi": bs, "budget": m, "light": False,
                                "rule": "b", "targets": [b], "reserved": True, "label": f"Gap before {b['title']}"})
            later = [x for x in dates if x > d]
            if later and study["exam_evening_minutes"]:
                end = max(e for _, _, e, _ in spans)
                out.append({"date": d, "lo": end + REST_AFTER, "hi": cfg["sleep"], "budget": study["exam_evening_minutes"],
                            "light": False, "rule": "b", "targets": list(by_day[later[0]]), "reserved": True,
                            "label": "After the paper"})
        for seg in out:
            if seg["date"] == d and "windows" not in seg:
                seg["windows"] = _free(seg["lo"], seg["hi"], busy)
        d = add_days(d, 1)
    if logged_today:
        first_today = next((s for s in out if s["date"] == today), None)
        if first_today:
            first_today["budget"] = max(0, first_today["budget"] - logged_today)
    return out


def factor_of(p: dict) -> tuple[float, list[str]]:
    """His own settings on the exam row as one factor, and the words that name each one not 1.0."""
    d = DIFF_WEIGHT.get(str(p.get("difficulty") or "normal"), 1.0)
    pr = PRIORITY_WEIGHT.get(str(p.get("priority") or "normal"), 1.0)
    words = []
    if d != 1.0:
        words.append(f"x{d:g} for difficulty {p.get('difficulty')}")
    if pr != 1.0:
        words.append(f"x{pr:g} for priority {p.get('priority')}")
    return d * pr, words


def _plan(segs: list[dict], papers: list[dict], marks: dict[str, float], due: dict[str, tuple[str, str]],
          cfg: dict, floors: dict[str, int], today: str) -> list[dict]:
    sprint = cfg["sprint"]
    fac = {p["id"]: factor_of(p)[0] for p in papers}
    fwords = {p["id"]: factor_of(p)[1] for p in papers}
    last_block = {p["id"]: add_days(today, -1) for p in papers}      # rule f counts waiting from today
    for seg in segs:
        cap = min(seg["budget"] // sprint, _fits(seg["windows"], sprint))
        free = sum(b - a for a, b in seg["windows"])
        seg["minutes"] = min(seg["budget"], free)
        seg["turns"] = {}
        if seg["rule"] in ("a", "b"):
            cands = [(p["id"], round(marks[p["id"]] * fac[p["id"]], 3)) for p in seg["targets"]]
            alloc = _split(cap, cands)
            seg["weights"] = {pid: w for pid, w in cands}
        else:
            ahead = [p for p in papers if p["date"] > seg["date"]]
            left = {p["id"]: max(1, days_between(seg["date"], due[p["id"]][0])) for p in ahead}
            cands = [(p["id"], round(marks[p["id"]] * fac[p["id"]] / left[p["id"]], 3)) for p in ahead]
            seg["days_left"] = left
            fl = {p["id"]: max(MIN_SPRINTS, math.ceil(floors[p["id"]] / sprint)) for p in ahead if floors.get(p["id"])}
            # Rule f, turns (review of 30 Nov: three papers took every day while two due with the third got
            # nothing until 3 days before): among papers whose weight is within a factor of 2 of the cap's
            # last place, the one that has waited longest goes first, waiting counted to at most 2 days.
            ranked = sorted(cands, key=lambda c: (-c[1], c[0]))
            k = max(1, min(MAX_SUBJECTS, len(ranked), cap // MIN_SPRINTS))
            if ranked and len(ranked) > k:
                bar = ranked[k - 1][1] / TURN_FACTOR
                wait = {pid: max(0, days_between(last_block[pid], seg["date"]) - 1) for pid, _ in ranked}
                pool = [c for c in ranked if c[1] >= bar]
                order = sorted(pool, key=lambda c: (-min(wait[c[0]], TURN_WAIT), -c[1], c[0]))
                order += [c for c in ranked if c not in order]
                top = {c[0] for c in ranked[:k]}
                seg["turns"] = {c[0]: wait[c[0]] for c in order[:k] if c[0] not in top}
                alloc = _split(cap, order, fl, ordered=True)
            else:
                alloc = _split(cap, cands, fl)
            seg["weights"] = dict(cands)
        seg["placed"] = _place(seg["windows"], alloc, sprint)
        seg["fwords"] = {pid: fwords[pid] for pid in seg["weights"] if fwords.get(pid)}
        for pl in seg["placed"]:
            last_block[pl["paper"]] = max(last_block.get(pl["paper"], seg["date"]), seg["date"])
    return segs


def _why(seg: dict, titles: dict[str, str], marks: dict[str, float], assumed: list[str]) -> str:
    names = lambda ids: " and ".join(titles[i] for i in ids)
    if seg["rule"] == "a":
        ids = [p["id"] for p in seg["targets"]]
        s = f"The day before {names([p['id'] for p in seg['targets'] if p['date'] == seg['targets'][0]['date']])}: "
        s += "this day is that paper's." if len(ids) == 1 else \
            "split between " + ", ".join(f"{titles[i]} ({marks[i]:g} open marks)" for i in ids) + " by open marks."
    elif seg["rule"] == "b":
        ids = [p["id"] for p in seg["targets"]]
        if seg["label"].startswith("After"):
            s = f"After the paper and a rest of {REST_AFTER} minutes, the time goes to {names(ids)}, the next paper."
        else:
            s = f"{seg['label']}: this stretch belongs to {names(ids)}."
    else:
        top = sorted(seg["weights"].items(), key=lambda kv: -kv[1])[:4]
        s = ("Split among the papers ahead by open marks over the days until each is due: "
             + ", ".join(f"{titles[k]} {marks[k]:g} marks over {plural(seg['days_left'][k], 'day')}" for k, _ in top)
             + f"; at most {MAX_SUBJECTS} subjects.")
        for pid, n in ((k, v) for k, v in (seg.get("turns") or {}).items() if v > 0):
            s += f" {titles[pid]} has its turn: no block for {plural(n, 'day')}."
    placed = {pl["paper"] for pl in seg["placed"]}
    fw = [f"{titles[pid]} {', '.join(w)}" for pid, w in (seg.get("fwords") or {}).items() if pid in placed]
    if fw:
        s += " Your settings on the exam rows: " + "; ".join(fw) + "."
    if not seg["placed"]:
        s += " No sprint fits: no free time is left between wake and sleep after fixed rows, classes and papers." \
            if seg["budget"] else " No study minutes are left for this stretch."
    if assumed:
        s += f" Time of {', '.join(assumed)} not typed: {ASSUMED_PAPER[0]} to {ASSUMED_PAPER[1]} assumed."
    return s


def _fill(segs: list[dict], items: dict[str, list[dict]], titles: dict[str, str], subjects: dict[str, str],
          units: dict[str, dict[int, str]], opn: dict[str, dict[int, int]], sprint: int, marks: dict[str, float],
          papers: list[dict]) -> list[dict]:
    """Turn sprints into named work, in time order, so each block says what to do and names its unit."""
    queue = {pid: [dict(x) for x in v] for pid, v in items.items()}
    days: dict[str, dict] = {}
    by_day: dict[str, list[dict]] = {}
    for p in papers:
        by_day.setdefault(p["date"], []).append(p)
    for seg in segs:
        # an empty short look before a paper says nothing worth a line on every paper day (review, 30 Nov)
        if seg["minutes"] <= 0 or (seg.get("light") and not seg["placed"]):
            continue
        blocks = []
        for pl in seg["placed"]:
            pid, mins = pl["paper"], pl["sprints"] * sprint
            focus, budget = [], mins
            q = queue.get(pid) or []
            while budget > 0 and q:
                it = q[0]
                take = min(budget, it["minutes"])
                focus.append({"kind": it["kind"], "title": it["title"], "unit": it["unit"], "minutes": take})
                it["minutes"] -= take
                budget -= take
                if it["minutes"] <= 0:
                    q.pop(0)
            if budget > 0:
                focus.append({"kind": "revise", "title": "Revise: 2-mark list, formula sheet, error log", "unit": None, "minutes": budget})
            unit = next((f["unit"] for f in focus if f["unit"] is not None), None)
            if unit is None and opn.get(pid):
                unit = max(opn[pid], key=lambda u: (opn[pid][u], -u))
            ut = units.get(pid, {}).get(unit, "") if unit is not None else ""
            text = f"{titles[pid]}: unit {unit}{' ' + ut if ut else ''}" if unit is not None else f"{titles[pid]}: revise"
            blocks.append({"paper": pid, "title": titles[pid], "minutes": mins, "sprints": pl["sprints"],
                           "start": _hm(pl["start"]), "end": _hm(pl["end"]), "after_midnight": pl["start"] >= 1440,
                           "ref": {"subject": subjects[pid], "unit": unit}, "text": text[:300], "focus": focus})
        day = days.setdefault(seg["date"], {"date": seg["date"], "slots": [], "rules": [], "why": ""})
        assumed = [p["title"] for p in by_day.get(seg["date"], []) if _paper_span(p)[2]] if seg["rule"] == "b" else []
        why = _why(seg, titles, marks, assumed)
        day["slots"].append({"label": seg["label"], "minutes": seg["minutes"], "light": bool(seg.get("light")),
                             "reserved": bool(seg.get("reserved")), "rule": seg["rule"], "why": why, "blocks": blocks})
        if seg["rule"] not in day["rules"]:
            day["rules"].append(seg["rule"])
        day["why"] = (day["why"] + " " + why).strip() if why not in day["why"] else day["why"]
    return list(days.values())


def exams(inputs: dict, today: str, subjects: Optional[list[dict]] = None, prep: Optional[dict] = None) -> dict:
    subs = {s.get("id"): s for s in subjects or [] if isinstance(s, dict)}
    prep = prep or {}
    study = {"weekday_minutes": 240, "weekend_minutes": 300, "exam_evening_minutes": 150, **(inputs.get("study") or {})}
    cfg = _day_cfg(inputs)
    papers = sorted((p for p in inputs.get("exams") or [] if p.get("date", "") >= today), key=_paper_ts)
    base = {"engine": "exams", "version": 2, "status": "ok", "date": today, "study": study, "reason": RULE,
            "day": {"wake": _hm(cfg["wake"]), "sleep": _hm(cfg["sleep"]), "sprint_minutes": cfg["sprint"]}}
    if not papers:
        return {**base, "papers": [], "days": [], "risks": [], "groups": [],
                "say": "No papers ahead. Type the date sheet into Settings and the plan builds itself."}
    rows, work, items, titles, marks, opn, units, sub_of = [], {}, {}, {}, {}, {}, {}, {}
    logged_today = 0
    for p in papers:
        rec = prep.get(p["subject"]) or {}
        topics = _paper_topics(p, subs.get(p["subject"]), rec)
        scores = [x for x in rec.get("papers") or [] if x.get("max")]
        its = _work_items(topics, bool(scores), p.get("difficulty", "normal"))
        items[p["id"]], titles[p["id"]], sub_of[p["id"]] = its, p["title"], p["subject"]
        marks[p["id"]], share = open_marks(p, topics)
        opn[p["id"]] = _open_by_unit(topics)
        units[p["id"]] = {int(u["n"]): str(u.get("title") or "") for u in (subs.get(p["subject"]) or {}).get("units") or []}
        work[p["id"]] = sum(x["minutes"] for x in its)
        logged = sum(int(m.get("minutes") or 0) for m in rec.get("minutes") or [])
        logged_today += sum(int(m.get("minutes") or 0) for m in rec.get("minutes") or [] if m.get("date") == today)
        last = scores[-1] if scores else None
        s_m, e_m = _minutes(p.get("start")), _minutes(p.get("end"))
        counts = {s: sum(1 for t in topics if t["state"] == s) for s in TOPIC_STATES}
        counts.update(learned=counts["completed"], solid=counts["mastered"])    # the old words, for readers of before 30 Nov
        rows.append({**p, "days_left": days_between(today, p["date"]), "subject_known": p["subject"] in subs,
                     "kind": p.get("kind") or "other", "approx": bool(p.get("approx")),
                     "duration_min": (e_m - s_m) if s_m is not None and e_m is not None and e_m > s_m else None,
                     "coverage": _coverage(topics), "topics": topics, "work_minutes": work[p["id"]],
                     "logged_minutes": logged, "open_marks": marks[p["id"]], "open_share": share,
                     "settings_factor": round(factor_of(p)[0], 3),
                     "paper_score": {"score": last["score"], "max": last["max"], "date": last["date"],
                                     "on_target": (last["score"] / last["max"] >= p["target"] / (p.get("max") or 20))
                                     if p.get("target") is not None else None} if last else None,
                     "counts": counts})
    # Papers he may not sit make no paper days and get no block: their day, gap and evening go to
    # the papers he can sit. Only when every paper is detained does the plan treat them all.
    sittable = [p for p in papers if not p.get("may_miss")] or papers
    due = due_dates(sittable)
    floors = {p["id"]: int(p.get("floor_minutes") or 0) for p in sittable}
    segs = _plan(_segments(sittable, today, study, cfg, inputs.get("timetable") or {}, logged_today),
                 sittable, marks, due, cfg, floors, today)
    days = _fill(segs, items, titles, sub_of, units, opn, cfg["sprint"], marks, sittable)
    planned = {p["id"]: 0 for p in papers}
    for d in days:
        for s in d["slots"]:
            for b in s["blocks"]:
                planned[b["paper"]] += b["minutes"]
    risks = []
    for r in rows:
        w, m = r["work_minutes"], planned[r["id"]]
        cov = r["coverage"] or 0.0
        dd = due.get(r["id"])
        r["due"], r["due_reason"] = (dd if dd else (None, "a paper you may not sit gets no block while one you can sit is ahead"))
        def proj(frac: float) -> float:
            # Planned minutes do the work in order; coverage rises with the learn and solid items done.
            if not w:
                return cov
            return round(min(1.0, cov + (1 - cov) * min(1.0, frac * m / w)), 2)
        r["planned_minutes"] = m
        r["forecast"] = {"half_plan": proj(0.5), "full_plan": proj(1.0),
                         "assumption": "Coverage on the day if you do half of the planned minutes, or all of them, "
                                       "in the order shown. Your own taps, not a measured score."}
    short = [(r, r["work_minutes"] - r["planned_minutes"]) for r in rows
             if r["topics"] and not r["may_miss"] and r["work_minutes"] > r["planned_minutes"]]
    parked = [r["title"] for r in rows if r["may_miss"]]
    if parked:
        risks.append(f"Parked (may not sit): {', '.join(parked)}. They get no block while a paper you can sit is ahead.")
    # Several exams at once (end-sems, backlog papers, a CIE) are one pool for the minutes,
    # but each group gets its own row so Study can switch between them.
    groups = []
    for kind in ("cie", "end_sem", "backlog", "other"):
        g = [r for r in rows if r["kind"] == kind]
        if g:
            groups.append({"kind": kind, "label": KIND_LABEL[kind], "count": len(g), "ids": [r["id"] for r in g],
                           "first": g[0]["date"], "last": g[-1]["date"], "next": g[0]["id"],
                           "work_minutes": sum(r["work_minutes"] for r in g),
                           "planned_minutes": sum(r["planned_minutes"] for r in g)})
    approx = [r["title"] for r in rows if r["approx"]]
    if approx:
        risks.append(f"Dates marked approx ({len(approx)} of {len(rows)}): from a tentative circular. Check the final "
                     f"date sheet before planning the last days around them.")
    if short:
        total = sum(x for _, x in short)
        risks.append(f"About {plural(max(1, round(total / 60)), 'hour')} more work than free time, across "
                     f"{', '.join(r['title'] for r, _ in short)}. The unit with the most open topics comes first in every "
                     f"block, so what is left over at the end is the smaller units.")
    for r in rows:
        if not r["topics"]:
            risks.append(f"{r['title']}: no unit list for it yet, so there is nothing to plan. Its blocks are revision until you add one.")
    same_day: dict[str, list[str]] = {}
    for r in rows:
        same_day.setdefault(r["date"], []).append(r["title"])
    for d, ts in same_day.items():
        if len(ts) > 1:
            risks.append(f"{date.fromisoformat(d).strftime('%a %d %b')}: {' and '.join(ts)} on one day, so the day before is shared.")
    nxt = rows[0]
    tail = f" in {plural(nxt['days_left'], 'day')}" if nxt["days_left"] else " today"
    cov = f"{round((nxt['coverage'] or 0) * 100)} % covered by your taps" if nxt["coverage"] is not None else "no topics yet"
    first = next((b for d in days for s in d["slots"] for b in s["blocks"] if d["date"] == today), None)
    say = f"Next paper: {nxt['title']}{tail}, {cov}."
    if first and first["focus"]:
        say += f" Today starts with {first['title']}: {first['focus'][0]['title']}."
    return {**base, "papers": rows, "days": days, "risks": risks[:6], "say": say, "groups": groups,
            "estimates": {"learn_minutes": LEARN_MIN, "solidify_share": SOLIDIFY, "paper_minutes": PAPER_MIN,
                          "learn_left": LEARN_LEFT, "sprint_minutes": cfg["sprint"], "pause_minutes": PAUSE},
            "rule": RULE}


_EXAM = {"type": "dict", "required": {"id": {"type": "str"}, "subject": {"type": "str"}, "title": {"type": "str"},
                                       "date": {"type": "date"}, "units": {"type": "list", "items": {"type": "int"}}}}
ENGINE = EngineSpec(
    name="exams", version=2, fn=exams,
    about="Papers ahead: coverage from your taps, a block plan to the last paper by a printed rule, and a range.",
    needs=("the date sheet (Settings)", "the units each paper covers", "academics.json topics", "your topic taps",
           "your day: wake, sleep, fixed rows"),
    inputs={"exams": {"type": "list", "items": _EXAM}, "study": {"type": "dict"}, "day": {"type": "dict"},
            "timetable": {"type": "dict"}},
    data={"subjects": {"type": "list", "items": {"type": "dict"}}, "prep": {"type": "dict"}},
)
