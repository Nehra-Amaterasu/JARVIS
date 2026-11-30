"""Well Wisher engines: each one a pure function over data, with tests.

    engine(inputs: dict, today: str, **data) -> dict

* pure: no file, clock, network or plan-state writes inside an engine; the same
  arguments give the same answer, and the arguments are never mutated
  (app/tests/test_mission_engines.py checks both for every registered engine);
* every answer carries {"engine", "version", "status"}; status is "ok", or
  "not_built" for an engine that so far only has its interface, which then says
  what data it `needs`;
* the System advises: engines rank and explain, they never change the plan.

The registry (ENGINE_TABLE below) names every engine and the file that holds it.
Each engine file exports ENGINE, an EngineSpec (ww_base.py): name, version, the
function, and a schema for the input sections and data it reads. run() checks the
inputs against that schema first. Adding an engine is one file + one line in
ENGINE_TABLE (docs/well-wisher-v1.md, "Adding an engine").

Built: goal_ladder, evidence (this file), career (ww_career.py), money (ww_money.py),
personality (ww_personality.py), insight (ww_insight.py), learning (ww_learning.py), body (ww_body.py), proof (ww_proof.py),
exams (ww_exams.py), sessions (ww_sessions.py), director (ww_director.py: merges the others).
today_three() composes Today's 3 contracts from the goal ladder, career and personality.

Inputs come from data/notes/well-wisher/engine-inputs.json (private, git-ignored),
else from the fictional engine-inputs.example.json next to this file. Only
load_inputs() touches the disk.
"""
from __future__ import annotations

import importlib
import json
import os
import re
import threading
import time
import uuid
from datetime import date
from pathlib import Path
from typing import Any, Callable, Optional

from . import ww_base
from .ww_base import EngineSpec, check, urgency as _urgency

EXAMPLE = Path(__file__).with_name("engine-inputs.example.json")
_DATE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
INPUTS_SCHEMA = 2


# ------------------------------------------------------------------ inputs (the one place with I/O)
def inputs_path() -> Path:
    env = os.environ.get("JARVIS_ENGINE_INPUTS")
    if env:
        return Path(env)
    return Path(__file__).resolve().parents[2] / "data" / "notes" / "well-wisher" / "engine-inputs.json"


def load_inputs(path: Optional[Path] = None) -> dict:
    """The private inputs if present and readable, else the fictional example. The
    answer says which (`source`), so a screen never passes the example off as his."""
    p = path or inputs_path()
    for src, f in (("private", p), ("example", EXAMPLE)):
        try:
            # utf-8-sig: Windows tools (PowerShell, Notepad) often save with a BOM; plain utf-8 would reject it.
            raw = json.loads(f.read_text(encoding="utf-8-sig"))
        except (OSError, ValueError):
            continue
        out = normalize_inputs(raw)
        out["source"] = src
        return out
    return {**normalize_inputs({}), "source": "none"}


# Sections Settings may rewrite, and the JSON type each must be.
EDITABLE = {"exams": list, "study": dict, "deadlines": list, "habits": list, "profile": dict, "goals": list,
            "skills": list, "money": dict, "week": dict, "rules": dict, "income_experiments": list,
            "work_repos": list, "life": dict, "timetable": dict, "attendance_rule": dict, "subjects": list,
            "day": dict}

# E-02 (wave EW16): his day. Defaults from his own words of 30 Nov: he wakes after 10:00 and studies
# late, so 10:00 to 01:00 the next day; a sprint is 25 minutes (a task over 25 minutes is split).
DAY_DEFAULT = {"wake": "10:00", "sleep": "01:00", "sprint_minutes": 25}
DAY_KINDS = ("study", "class", "practical", "exam", "other")
_HHMM = re.compile(r"^([01]\d|2[0-3]):[0-5]\d$")
# Two writes of the inputs file once met on Windows (UI requests 22 and 30: WinError 5 on os.replace
# while another handle held the file). The contract's bound: 5 tries, 50 ms apart.
_REPLACE_TRIES = 5
_REPLACE_PAUSE_S = 0.05
_SAVE_LOCK = threading.Lock()


def replace_with_retry(tmp: Path, target: Path, tries: int = _REPLACE_TRIES, pause: float = _REPLACE_PAUSE_S) -> None:
    """os.replace, tried again on a PermissionError up to `tries` times; the last error is raised."""
    for i in range(tries):
        try:
            os.replace(tmp, target)
            return
        except PermissionError:
            if i == tries - 1:
                raise
            time.sleep(pause)

EXAM_KINDS = ("end_sem", "backlog", "cie", "other")
DAYS = ("mon", "tue", "wed", "thu", "fri", "sat", "sun")
CLASS_KINDS = ("lecture", "lab", "tutorial", "other")


def raw_inputs(path: Optional[Path] = None) -> dict:
    """His private file as written (not normalized), for Settings to show and edit."""
    p = path or inputs_path()
    try:
        raw = json.loads(p.read_text(encoding="utf-8-sig"))
        return raw if isinstance(raw, dict) else {}
    except (OSError, ValueError):
        return {}


def save_section(section: str, value: Any, path: Optional[Path] = None, today: Optional[str] = None) -> dict:
    """Replace one section of the private inputs file (the second place with I/O).
    Unknown sections and wrong types are refused; the rest of the file is kept as it
    was. The first save of a day keeps a copy (engine-inputs.json.bak-YYYYMMDD).
    Answers the normalized inputs and what normalization dropped, so Settings can
    show 'saved, but this line was ignored: ...'."""
    if section not in EDITABLE:
        raise ValueError(f"{section} is not a section Settings can edit")
    if not isinstance(value, EDITABLE[section]):
        raise ValueError(f"{section} must be a {EDITABLE[section].__name__}")
    p = path or inputs_path()
    # One writer at a time: two saves of different sections once read the same file and the
    # second wrote over the first's section.
    with _SAVE_LOCK:
        raw = raw_inputs(p)
        before = normalize_inputs(raw)["warnings"]
        raw[section] = value
        norm = normalize_inputs(raw)
        p.parent.mkdir(parents=True, exist_ok=True)
        day = (today or date.today().isoformat()).replace("-", "")
        bak = p.with_name(f"{p.name}.bak-{day}")
        if p.exists() and not bak.exists():
            bak.write_bytes(p.read_bytes())
        # a name no other writer shares (the store's lesson: two writers once met on one '.tmp')
        tmp = p.with_name(f".{p.name}.{uuid.uuid4().hex[:8]}.tmp")
        try:
            tmp.write_text(json.dumps(raw, indent=1, ensure_ascii=False), encoding="utf-8")
            replace_with_retry(tmp, p)
        finally:
            tmp.unlink(missing_ok=True)
    return {"saved": section, "inputs": {**norm, "source": "private"},
            "dropped": [w for w in norm["warnings"] if w not in before]}


def _d(v: Any) -> Optional[str]:
    if isinstance(v, str) and _DATE.match(v):
        try:
            date.fromisoformat(v)
            return v
        except ValueError:
            return None
    return None


def _month_or_date(v: Any) -> Optional[str]:
    """'2027-01' -> '2027-01-01'; a date stays a date; anything else is None."""
    if isinstance(v, str) and re.fullmatch(r"\d{4}-\d{2}", v) and 1 <= int(v[5:]) <= 12:
        return v + "-01"
    return _d(v)


def _num(v: Any, lo: float, hi: float, dflt: float) -> float:
    try:
        x = float(v)
    except (TypeError, ValueError):
        return dflt
    return max(lo, min(hi, x))


def _opt_num(v: Any) -> Optional[float]:
    if isinstance(v, bool):
        return None
    try:
        return float(v)
    except (TypeError, ValueError):
        return None


def _range(v: Any) -> Optional[list[float]]:
    """A number or [low, high] -> [low, high]; anything else None."""
    if isinstance(v, list) and len(v) == 2 and all(_opt_num(x) is not None for x in v):
        lo, hi = sorted(float(x) for x in v)
        return [lo, hi]
    x = _opt_num(v)
    return [x, x] if x is not None else None


def _ids(v: Any) -> list[str]:
    return [str(x) for x in v if isinstance(x, (str, int))] if isinstance(v, list) else []


def _strs(v: Any, cap: int = 30) -> list[str]:
    if isinstance(v, str):
        v = [v]
    return [str(x)[:200] for x in v if isinstance(x, str) and x.strip()][:cap] if isinstance(v, list) else []


def _slug(s: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", s.lower()).strip("-")[:40] or "x"


# Skill levels written as words map onto the 0..5 scale the ladder uses.
LEVEL_WORDS = {"none": 0, "beginner": 1, "weak": 1, "basic": 2, "fair": 2, "good": 3, "strong": 4, "expert": 5}
# A deadline or goal without a kind gets one from its words (first match wins).
KIND_WORDS = [
    ("exam", re.compile(r"\b(exams?|internals?|end-?sem|mid-?sem|midterms?|backlogs?|quiz|cie|see)\b", re.I)),
    ("gsoc", re.compile(r"\b(gsoc|summer of code)\b", re.I)),
    ("ms", re.compile(r"\b(ms|m\.?sc|masters?|master's|admissions?|universit(y|ies)|graduate school)\b", re.I)),
    ("income", re.compile(r"\b(income|salary|package|ctc|comp|compensation|inr/yr|per year)\b", re.I)),
    ("internship", re.compile(r"\b(intern(ship)?s?|summer|fellowships?|research (programme|program)|offer|stipend)\b", re.I)),
    ("application", re.compile(r"\b(applications?|apply|programme|program|scholarships?)\b", re.I)),
]


def infer_kind(*texts: str) -> str:
    t = " ".join(x for x in texts if x)
    return next((k for k, rx in KIND_WORDS if rx.search(t)), "other")


def normalize_inputs(raw: Any) -> dict:
    """Tolerant cleaning: unknown keys are ignored, bad items dropped with a warning.

    Two shapes of goals are read: life goals (id, title, five_year, years: the ladder's
    tree) and flat goals (id, horizon, metric|title, target, deadline). Deadlines may
    come without an id (one is made from the title and date) and as `item` instead of
    `title`. Skill levels may be words (LEVEL_WORDS)."""
    raw = raw if isinstance(raw, dict) else {}
    warn: list[str] = []
    life_src = list(raw.get("life_goals") or [])
    flat_src = []
    for g in raw.get("goals") or []:                 # old files kept life goals under "goals"
        (life_src if isinstance(g, dict) and ("years" in g or "five_year" in g) else flat_src).append(g)
    goals = []
    for g in life_src:
        if not isinstance(g, dict) or not g.get("id") or not g.get("title"):
            warn.append("a life goal without id/title dropped")
            continue
        fy = [{"id": str(x["id"]), "title": str(x.get("title") or x["id"]), "by": _d(x.get("by"))}
              for x in g.get("five_year") or [] if isinstance(x, dict) and x.get("id")]
        years = []
        for y in g.get("years") or []:
            if not isinstance(y, dict) or not isinstance(y.get("year"), int):
                continue
            ms = [{"id": str(m["id"]), "title": str(m.get("title") or m["id"]), "by": _d(m.get("by")), "skills": _ids(m.get("skills")),
                   "done": bool(m.get("done")), "five_year": str(m["five_year"]) if m.get("five_year") else None}
                  for m in y.get("milestones") or [] if isinstance(m, dict) and m.get("id")]
            years.append({"year": y["year"], "milestones": ms})
        goals.append({"id": str(g["id"]), "title": str(g["title"]), "why": str(g.get("why") or ""), "five_year": fy,
                      "years": sorted(years, key=lambda y: y["year"])})
    flat = []
    for g in flat_src:
        title = (g.get("title") or g.get("metric")) if isinstance(g, dict) else None
        if not isinstance(g, dict) or not g.get("id") or not title:
            warn.append("a goal without id/metric dropped")
            continue
        target = g.get("target")
        flat.append({"id": str(g["id"]), "title": str(title)[:200], "horizon": str(g.get("horizon") or "other"),
                     "target": target if isinstance(target, (int, float, str)) and not isinstance(target, bool) else None,
                     "deadline": _d(g.get("deadline")), "skills": _ids(g.get("skills")), "done": bool(g.get("done")),
                     "kind": str(g.get("kind") or infer_kind(str(title), str(g.get("id"))))})
    deadlines, seen = [], set()
    for x in raw.get("deadlines") or []:
        title = (x.get("title") or x.get("item") or x.get("id")) if isinstance(x, dict) else None
        if isinstance(x, dict) and title and _d(x.get("date")):
            did = str(x.get("id") or f"dl-{_slug(str(title))}-{x['date']}")
            if did in seen:
                warn.append(f"deadline {did} twice: the second dropped")
                continue
            seen.add(did)
            deadlines.append({"id": did, "title": str(title)[:200], "date": x["date"],
                              "kind": str(x.get("kind") or infer_kind(str(title))), "skills": _ids(x.get("skills"))})
        else:
            warn.append("a deadline without a title/date dropped")
    skills = {}
    for s in raw.get("skills") or []:
        if isinstance(s, dict) and s.get("id"):
            lv = s.get("level")
            level = LEVEL_WORDS.get(lv.strip().lower(), 0) if isinstance(lv, str) else _num(lv, 0, 5, 0)
            skills[str(s["id"])] = {"id": str(s["id"]), "name": str(s.get("name") or s["id"]), "level": float(level),
                                    "target": _num(s.get("target"), 0, 5, 3), "weight": _num(s.get("weight"), 0, 1, 0.5)}
    exps = []
    for x in raw.get("income_experiments") or []:
        if not isinstance(x, dict) or not x.get("id"):
            warn.append("an income experiment without an id dropped")
            continue
        prob = _opt_num(x.get("probability"))
        exps.append({"id": str(x["id"]), "type": str(x.get("type") or "side"), "status": str(x.get("status") or "planned"),
                     "start": _month_or_date(x.get("start")), "review_after_weeks": int(_num(x.get("review_after_weeks"), 1, 52, 4)),
                     "inr_total": _range(x.get("inr_total")), "inr_per_month": _range(x.get("inr_per_month")),
                     "inr_per_hour": _range(x.get("inr_per_hour") if x.get("inr_per_hour") is not None else x.get("inr_per_hour_assumed")),
                     "usd_per_hour_ref": _opt_num(x.get("usd_per_hour_ref")),
                     "probability": max(0.0, min(1.0, prob)) if prob is not None else None,
                     "assumption": str(x["assumption"])[:200] if x.get("assumption") else None,
                     "metric": str(x["metric"])[:200] if x.get("metric") else None,
                     "baseline": x.get("baseline") if isinstance(x.get("baseline"), dict) else None})
    habits = [{"id": str(h["id"]), "target": str(h.get("target") or ""), "days": str(h.get("days") or ""),
               "opt_in": h.get("opt_in") is not False} for h in raw.get("habits") or [] if isinstance(h, dict) and h.get("id")]
    rr = raw.get("rules") if isinstance(raw.get("rules"), dict) else {}
    rules = {"max_open_projects": int(_num(rr.get("max_open_projects"), 1, 3, 3)),     # 3 is a hard ceiling
             "never_shame": True,                                                     # not switchable
             "advice_only_health_money": True,
             "recovery_after_days": int(_num(rr.get("recovery_after_days"), 1, 30, 2)),
             "sprint_minutes": int(_num(rr.get("sprint_minutes"), 10, 120, 45))}
    pr = raw.get("profile") if isinstance(raw.get("profile"), dict) else {}
    profile = {"traits": _strs(pr.get("traits")), "weak_points": _strs(pr.get("weak_points")), "prefers": _strs(pr.get("prefers")),
               "scores": {str(k): float(v) for k, v in (pr.get("scores") or {}).items() if _opt_num(v) is not None}
               if isinstance(pr.get("scores"), dict) else {},
               # A GitHub username is letters, digits and single hyphens, at most 39 characters.
               "github": gh if isinstance(gh := pr.get("github"), str) and re.fullmatch(r"[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})", gh) else None}
    mr = raw.get("money") if isinstance(raw.get("money"), dict) else {}
    ma = mr.get("assumptions") if isinstance(mr.get("assumptions"), dict) else {}
    ret = _opt_num(ma.get("annual_return_pct"))
    fx = _opt_num(ma.get("usd_inr"))
    budget = _opt_num(mr.get("monthly_budget"))
    money = {"monthly_budget": budget if budget is not None and budget >= 0 else None,
             "assumptions": {"annual_return_pct": ret if ret is not None and -50 <= ret <= 50 else None,
                             "usd_inr": fx if fx is not None and fx > 0 else None}}
    week = raw.get("week") if isinstance(raw.get("week"), dict) else {}
    exams, eseen = [], set()
    for x in raw.get("exams") or []:
        if not isinstance(x, dict) or not x.get("subject") or not _d(x.get("date")):
            warn.append("an exam without subject/date dropped")
            continue
        eid = str(x.get("id") or f"{_slug(str(x['subject']))}-{x['date']}")
        if eid in eseen:
            warn.append(f"exam {eid} twice: the second dropped")
            continue
        eseen.add(eid)
        hm = {k: x[k] if isinstance(x.get(k), str) and re.fullmatch(r"([01]\d|2[0-3]):[0-5]\d", x[k]) else None
              for k in ("start", "end")}
        units = sorted({int(u) for u in x.get("units") or [] if isinstance(u, (int, float)) and not isinstance(u, bool) and 1 <= u <= 10})
        mx = _num(x.get("max"), 1, 200, 20)
        tgt = _opt_num(x.get("target"))
        # The paper's pattern, read off a real past paper: sections with how many questions
        # are set, how many he must attempt, and the marks each carries. Optional.
        pattern = []
        for sec in x.get("pattern") or []:
            if not isinstance(sec, dict):
                continue
            q, att, mk = (_opt_num(sec.get(k)) for k in ("questions", "attempt", "marks"))
            if q is None or mk is None or q < 1 or mk <= 0:
                continue
            pattern.append({"name": str(sec.get("name") or f"Section {len(pattern) + 1}")[:40], "questions": int(q),
                            "attempt": int(att) if att is not None and 1 <= att <= q else int(q), "marks": mk})
        exams.append({"id": eid, "subject": str(x["subject"])[:60], "title": str(x.get("title") or x["subject"])[:120],
                      "code": str(x.get("code") or "")[:20], "date": x["date"], **hm, "units": units,
                      "may_miss": bool(x.get("may_miss")),
                      "kind": x["kind"] if x.get("kind") in EXAM_KINDS else "other",
                      "approx": bool(x.get("approx")),
                      # "medium" is his word for normal (coordinator, 30 Nov)
                      "difficulty": {"medium": "normal"}.get(x.get("difficulty"), x.get("difficulty"))
                      if x.get("difficulty") in ("easy", "normal", "medium", "hard") else "normal",
                      # the exam plan's rule f: his own weight on a paper, low x0.6, high x1.4
                      "priority": x["priority"] if x.get("priority") in ("low", "normal", "high") else "normal",
                      "max": mx, "target": max(0.0, min(mx, tgt)) if tgt is not None else None,
                      # rule d of the exam plan: a thin daily thread for a far-off weak subject, minutes a day
                      "floor_minutes": int(_num(x.get("floor_minutes"), 0, 300, 0)),
                      "pattern": pattern[:8], "pattern_source": str(x.get("pattern_source") or "")[:120]})
    sr = raw.get("study") if isinstance(raw.get("study"), dict) else {}
    # Defaults: the 3-hour library block + a 60-minute evening (sprint plan, 2026-10-25);
    # weekends a little more; the evening after a paper, about 2.5 hours.
    study = {"weekday_minutes": int(_num(sr.get("weekday_minutes"), 0, 900, 240)),
             "weekend_minutes": int(_num(sr.get("weekend_minutes"), 0, 900, 300)),
             "exam_evening_minutes": int(_num(sr.get("exam_evening_minutes"), 0, 600, 150)),
             # Building (JARVIS, Aankhen, Well Wisher) per day: capped in exam week until study is logged.
             "build_cap_exam": int(_num(sr.get("build_cap_exam"), 0, 900, 60)),
             "build_cap": int(_num(sr.get("build_cap"), 0, 900, 180))}
    repos = []
    for r in raw.get("work_repos") or []:
        if isinstance(r, dict) and isinstance(r.get("path"), str) and r["path"].strip():
            repos.append({"path": r["path"].strip()[:300], "name": str(r.get("name") or Path(r["path"].strip()).name)[:40],
                          "url": r["url"] if isinstance(r.get("url"), str) and r["url"].startswith("https://") else None})
        else:
            warn.append("a work repo without a path dropped")
    lr = raw.get("life") if isinstance(raw.get("life"), dict) else {}
    counters = [{"id": str(c["id"])[:30], "name": str(c.get("name") or c["id"])[:40],
                 "want": c["want"] if c.get("want") in ("less", "more", "yes") else "less"}
                for c in lr.get("counters") or [] if isinstance(c, dict) and c.get("id")][:20]
    # The weekly class grid, typed once: each slot is a day, a start and end time and a
    # subject id (academics.json). Attendance is tapped per slot, so the grid is the list
    # of what can be tapped today; it never counts a class on its own.
    tr = raw.get("timetable") if isinstance(raw.get("timetable"), dict) else {}
    slots, sseen = [], set()
    for s in tr.get("slots") or []:
        if not isinstance(s, dict) or str(s.get("day", "")).lower()[:3] not in DAYS or not s.get("subject"):
            warn.append("a timetable slot without day/subject dropped")
            continue
        hm = {k: s[k] if isinstance(s.get(k), str) and re.fullmatch(r"([01]\d|2[0-3]):[0-5]\d", s[k]) else None
              for k in ("start", "end")}
        if not hm["start"]:
            warn.append("a timetable slot without a start time dropped")
            continue
        day = str(s["day"]).lower()[:3]
        sid = str(s.get("id") or f"{day}-{hm['start'].replace(':', '')}-{_slug(str(s['subject']))}")
        if sid in sseen:
            continue
        sseen.add(sid)
        slots.append({"id": sid, "day": day, **hm, "subject": str(s["subject"])[:60],
                      "kind": s["kind"] if s.get("kind") in CLASS_KINDS else "lecture",
                      "title": str(s.get("title") or "")[:80], "room": str(s.get("room") or "")[:30]})
    timetable = {"section": str(tr.get("section") or "")[:20], "room": str(tr.get("room") or "")[:30],
                 "valid_from": tr["valid_from"] if _d(tr.get("valid_from")) else None,
                 "slots": sorted(slots, key=lambda s: (DAYS.index(s["day"]), s["start"]))[:80]}
    # The college's attendance rule. 75 % per subject is the common Indian rule; until he
    # confirms the real one (threshold, per subject or overall, condonation), it is flagged.
    ar = raw.get("attendance_rule") if isinstance(raw.get("attendance_rule"), dict) else {}
    rule = {"threshold": _num(ar.get("threshold"), 0.5, 1.0, 0.75),
            "scope": ar["scope"] if ar.get("scope") in ("per_subject", "overall") else "per_subject",
            "confirmed": bool(ar.get("confirmed")), "note": str(ar.get("note") or "")[:200]}
    # Subjects he types himself (an exam not in academics.json, or a unit list of his own): id,
    # name, units with topics. Plan.academics() merges them, a typed id replacing the file's units.
    subjects = []
    for sub in raw.get("subjects") or []:
        if not isinstance(sub, dict) or not sub.get("id"):
            warn.append("a subject without an id dropped")
            continue
        units = []
        for i, u in enumerate(sub.get("units") or []):
            if not isinstance(u, dict):
                continue
            topics = [str(t)[:80] for t in u.get("topics") or [] if isinstance(t, str) and t.strip()][:40]
            n = u.get("n")
            n = int(n) if isinstance(n, (int, float)) and not isinstance(n, bool) and 1 <= n <= 10 else i + 1   # a unit number outside 1..10 is a typo: the position wins
            units.append({"n": n, "title": str(u.get("title") or f"Unit {n}")[:80],
                          "exam_weight": u["exam_weight"] if u.get("exam_weight") in ("high", "med", "low") else "med", "topics": topics})
        subjects.append({"id": _slug(str(sub["id"]))[:60], "name": str(sub.get("name") or sub["id"])[:120], "code": str(sub.get("code") or "")[:20],
                         "units": units[:10], "question_bank": [q for q in sub.get("question_bank") or [] if isinstance(q, dict) and q.get("question")][:500]})
    dr = raw.get("day") if isinstance(raw.get("day"), dict) else {}
    fixed = []
    for f in dr.get("fixed") or []:
        ok = isinstance(f, dict) and _d(f.get("date")) and isinstance(f.get("start"), str) and _HHMM.match(f["start"]) \
            and (f.get("end") is None or (isinstance(f.get("end"), str) and _HHMM.match(f["end"]))) \
            and isinstance(f.get("text"), str) and 1 <= len(f["text"].strip()) <= 300
        if not ok:
            warn.append("a fixed row of the day without a date, a start, an end or a text dropped")
            continue
        row = {"date": f["date"], "start": f["start"], "end": f.get("end"), "text": f["text"].strip(),
               "kind": f["kind"] if f.get("kind") in DAY_KINDS else "other"}
        if row["end"] is not None and row["end"] <= row["start"]:
            # an end before the start crosses midnight: kept as two rows, each said so, never dropped unseen
            nxt = date.fromordinal(date.fromisoformat(row["date"]).toordinal() + 1).isoformat()
            fixed.append({**row, "end": "23:59"})
            if row["end"] > "00:00":
                fixed.append({**row, "date": nxt, "start": "00:00"})
            warn.append(f"fixed row \"{row['text'][:40]}\" on {row['date']} ends after midnight: kept as two rows, "
                        f"to 23:59 and from 00:00 on {nxt}")
            continue
        fixed.append(row)
    day_in = {"wake": dr["wake"] if isinstance(dr.get("wake"), str) and _HHMM.match(dr["wake"]) else DAY_DEFAULT["wake"],
              "sleep": dr["sleep"] if isinstance(dr.get("sleep"), str) and _HHMM.match(dr["sleep"]) else DAY_DEFAULT["sleep"],
              "sprint_minutes": int(_num(dr.get("sprint_minutes"), 10, 60, DAY_DEFAULT["sprint_minutes"])),
              "fixed": sorted(fixed, key=lambda f: (f["date"], f["start"]))[:200]}
    return {"schema": INPUTS_SCHEMA, "life": {"counters": counters}, "life_goals": goals, "day": day_in, "goals": sorted(flat, key=lambda g: (g["deadline"] or "9999", g["id"])),
            "timetable": timetable, "attendance_rule": rule, "subjects": subjects[:30],
            "deadlines": sorted(deadlines, key=lambda x: (x["date"], x["id"])), "skills": skills,
            "income_experiments": exps, "habits": habits, "rules": rules, "profile": profile, "money": money,
            "week": {"capacity_minutes": int(_num(week.get("capacity_minutes"), 0, 6000, 600))},
            "exams": sorted(exams, key=lambda e: (e["date"], e["start"] or "", e["id"])), "study": study,
            "work_repos": repos[:10], "warnings": warn}


# ------------------------------------------------------------------ 1. goal ladder
def quarter_end(today: str) -> str:
    d = date.fromisoformat(today)
    q_last_month = ((d.month - 1) // 3 + 1) * 3
    nxt = date(d.year + (q_last_month == 12), q_last_month % 12 + 1, 1)
    return date.fromordinal(nxt.toordinal() - 1).isoformat()


def _days(a: str, b: str) -> int:
    return ww_base.days_between(a, b)


def urgency(days_left: Optional[int]) -> float:
    """1.0 when due within a week, falling to 0.1 at ten weeks; overdue is 0 (it's gone)."""
    return _urgency(days_left)


_TOK = re.compile(r"[a-z0-9]{4,}")
_STOPTOK = {"with", "from", "into", "that", "this", "example", "closes", "close", "start", "starts", "date", "each", "test", "part"}


def _tokens(s: str) -> set[str]:
    return set(_TOK.findall((s or "").lower())) - _STOPTOK


def link_strength(c: dict, r: dict) -> float:
    """How directly a contract serves a rung: its node is a listed skill (1), an exam
    contract for an exam (1), or they share a word (0.6). 0: no link."""
    nid = c.get("node_id")
    if nid and nid in r["skills"]:
        return 1.0
    if r.get("kind") == "exam" and (c.get("source") == "academics" or c.get("branch") == "academics"):
        return 1.0
    words = _tokens(" ".join(str(c.get(k) or "") for k in ("title", "node_name", "branch")).replace("_", " "))
    return 0.6 if words & _tokens(r["title"]) else 0.0


def goal_ladder(inputs: dict, today: str, candidates: Optional[list[dict]] = None, done: Optional[set] = None, n: int = 3) -> dict:
    """Life goals -> 5-year -> this year -> this quarter -> this week -> today's n contracts.

    candidates: contracts the plan engine offers today (each with a key, title,
    minutes and node_id). Each pick says which rung it serves, so "why this today"
    is a chain up to a life goal. Without candidates it proposes plain skill
    sessions. `done`: contract keys already finished (skipped)."""
    done = done or set()
    q_end = quarter_end(today)
    wk_end = date.fromordinal(date.fromisoformat(today).toordinal() + 6).isoformat()
    year = date.fromisoformat(today).year
    skills = inputs.get("skills") or {}
    rungs: list[dict] = []                         # every open milestone/deadline with its chain up
    five, this_year = [], []
    for g in inputs.get("life_goals") or []:
        fy_by = {x["id"]: x for x in g["five_year"]}
        five += [{**x, "life_goal": g["id"]} for x in g["five_year"]]
        for y in g["years"]:
            for m in y["milestones"]:
                if m["done"] or (m["by"] and m["by"] < today):
                    continue
                chain = [{"rung": "life", "id": g["id"], "title": g["title"]}]
                if m["five_year"] in fy_by:
                    chain.append({"rung": "five_year", "id": m["five_year"], "title": fy_by[m["five_year"]]["title"]})
                chain.append({"rung": "year", "id": m["id"], "title": m["title"], "year": y["year"]})
                r = {"id": m["id"], "title": m["title"], "by": m["by"], "skills": m["skills"], "kind": "milestone", "chain": chain,
                     "year": y["year"]}
                rungs.append(r)
                if y["year"] == year or (m["by"] and m["by"][:4] == str(year)):
                    this_year.append(r)
    for g in inputs.get("goals") or []:            # flat goals: a rung each, at their own horizon
        if g["done"] or not g["deadline"] or g["deadline"] < today:
            continue
        r = {"id": g["id"], "title": g["title"], "by": g["deadline"], "skills": g["skills"], "kind": g["kind"],
             "chain": [{"rung": g["horizon"], "id": g["id"], "title": g["title"]}], "year": int(g["deadline"][:4])}
        rungs.append(r)
        if g["deadline"][:4] == str(year):
            this_year.append(r)
    for dl in inputs.get("deadlines") or []:
        if dl["date"] >= today:
            rungs.append({"id": dl["id"], "title": dl["title"], "by": dl["date"], "skills": dl["skills"], "kind": dl["kind"],
                          "chain": [{"rung": "deadline", "id": dl["id"], "title": dl["title"]}], "year": int(dl["date"][:4])})
    # the quarter: what is due by its end; if nothing is, the nearest open milestone, so the quarter is never empty
    quarter = [r for r in rungs if r["by"] and r["by"] <= q_end]
    if not quarter:
        dated = sorted((r for r in rungs if r["by"]), key=lambda r: (r["by"], r["id"]))
        quarter = dated[:1]
    quarter.sort(key=lambda r: (r["by"] or "9999", r["id"]))
    # the week: deadlines inside it, plus one skill step per quarter item (the biggest gap first)
    week = []
    for r in quarter:
        gaps = sorted(((skills[s]["target"] - skills[s]["level"]) * skills[s]["weight"], s) for s in r["skills"] if s in skills)
        gaps = [x for x in gaps if x[0] > 0]
        step = gaps[-1][1] if gaps else (r["skills"][0] if r["skills"] else None)
        week.append({"serves": r["id"], "title": (f"{skills[step]['name'] if step in skills else step}: one step for {r['title']}"
                                                  if step else r["title"]), "skill": step, "due": r["by"],
                     "in_week": bool(r["by"] and r["by"] <= wk_end)})

    def value(skill: Optional[str], r: dict, strength: float) -> float:
        s = skills.get(skill) if skill else None
        gap = max(0.0, (s["target"] - s["level"])) / 5 if s else 0.2
        return urgency(_days(today, r["by"]) if r["by"] else None) * (0.5 + (s["weight"] if s else 0.5)) * (0.5 + gap) * strength

    def score_skill(skill: Optional[str]) -> tuple[float, Optional[dict]]:
        best, why = 0.0, None
        for r in quarter or rungs:
            if skill and skill in r["skills"]:
                v = value(skill, r, 1.0)
                if v > best:
                    best, why = v, r
        return round(best, 4), why

    def score_contract(c: dict) -> tuple[float, Optional[dict]]:
        best, why = 0.0, None
        for r in quarter or rungs:
            strength = link_strength(c, r)
            if strength:
                v = value(c.get("node_id") if c.get("node_id") in r["skills"] else None, r, strength)
                if v > best:
                    best, why = v, r
        return round(best, 4), why

    picks = []
    if candidates:
        scored = []
        for c in candidates:
            if c.get("done") or c.get("key") in done:
                continue
            s, r = score_contract(c)
            scored.append((-s, c.get("key") or "", c, r, s))
        scored.sort(key=lambda x: (x[0], x[1]))
        seen_nodes: set = set()
        for pass_ in (0, 1):                         # first one per node (variety), then fill
            for _, key, c, r, s in scored:
                if len(picks) >= n or any(p["key"] == key for p in picks):
                    continue
                if pass_ == 0 and c.get("node_id") in seen_nodes:
                    continue
                seen_nodes.add(c.get("node_id"))
                picks.append({"key": key, "title": c.get("title"), "minutes": c.get("minutes"), "score": s,
                              "node_id": c.get("node_id"), "branch": c.get("branch"), "source": c.get("source"),
                              "success_check": c.get("success_check"),
                              "serves": r["id"] if r else None, "chain": (r["chain"] if r else []),
                              "why": f"Serves {r['title']} (due {r['by']})" if r else "Keeps the plan moving; serves no dated goal"})
    else:
        for w in week:
            if len(picks) >= n or not w["skill"]:
                continue
            s, _ = score_skill(w["skill"])
            r = next(x for x in quarter if x["id"] == w["serves"])    # the rung this step was made for
            picks.append({"key": f"ladder/{w['skill']}/{today}", "title": w["title"], "minutes": 45, "score": s, "serves": w["serves"],
                          "node_id": w["skill"], "branch": None, "source": "ladder", "success_check": None,
                          "chain": r["chain"] if r else [], "why": f"Serves {r['title']} (due {r['by']})" if r else w["title"]})
    return {"engine": "goal_ladder", "version": 2, "status": "ok", "date": today,
            "life_goals": [{"id": g["id"], "title": g["title"], "why": g["why"]} for g in inputs.get("life_goals") or []],
            "goals": [{"id": g["id"], "title": g["title"], "horizon": g["horizon"], "deadline": g["deadline"], "kind": g["kind"]}
                      for g in inputs.get("goals") or []],
            "five_year": five, "year": {"year": year, "milestones": this_year},
            "quarter": {"ends": q_end, "items": quarter}, "week": {"ends": wk_end, "items": week,
                                                                  "capacity_minutes": (inputs.get("week") or {}).get("capacity_minutes", 600)},
            "today": picks, "source": inputs.get("source")}


# ------------------------------------------------------------------ 2. evidence
# kind -> (what must be present, how XP is computed). No rule, or a missing field: 0 XP.
EVIDENCE_RULES: dict[str, tuple[tuple[str, ...], Callable[[dict], int], str]] = {
    "contract": (("key",), lambda a: int(a.get("xp") or 0), "a finished contract: its bank XP"),
    "log": (("minutes",), lambda a: min(60, 10 * (int(a["minutes"]) // 30)) or 5, "time logged: 10 per half hour, at most 60"),
    "learning": (("what",), lambda a: (min(60, 10 * (int(a.get("minutes") or 0) // 30)) or 5) + (5 if a.get("files") else 0),
                 "a learning entry: time, +5 with a file"),
    "commit": (("url",), lambda a: 15, "a commit with its link"),
    "test_passed": (("name",), lambda a: 20, "a test or quiz passed"),
    "cert": (("url",), lambda a: 150, "a certificate with its link"),
    "project": (("url",), lambda a: 200, "a project shipped with its link"),
    "reps": (("sets",), lambda a: 10, "a quest session with the numbers"),
    "money_saved": (("amount",), lambda a: 10, "money saved, logged with the amount"),
}


def _present(a: dict, field: str) -> bool:
    v = a.get(field)
    if field == "url":                             # a link, or the plan's record that one was given
        return (isinstance(v, str) and bool(re.match(r"^https?://", v.strip()))) or a.get("verified") is True
    if field in ("minutes", "amount"):
        try:
            return float(v) > 0
        except (TypeError, ValueError):
            return False
    if field == "sets":
        return isinstance(v, list) and any(isinstance(x, (int, float)) and x > 0 for x in v)
    return bool(v)


def evidence(inputs: dict, today: str, actions: Optional[list[dict]] = None) -> dict:
    """The ledger: each action's XP by its rule, or 0 with the reason. No action, no XP;
    an action without its evidence (no link, no minutes, no numbers), no XP."""
    ledger, rejected, total = [], [], 0
    for i, a in enumerate(actions or []):
        if not isinstance(a, dict):
            rejected.append({"i": i, "reason": "not an action record"})
            continue
        kind = str(a.get("kind") or "")
        rule = EVIDENCE_RULES.get(kind)
        if rule is None:
            rejected.append({"i": i, "kind": kind, "reason": "no rule: nothing logged that XP could stand for"})
            continue
        missing = [f for f in rule[0] if not _present(a, f)]
        if missing:
            rejected.append({"i": i, "kind": kind, "reason": f"missing evidence: {', '.join(missing)}"})
            continue
        xp = max(0, int(rule[1](a)))
        total += xp
        ledger.append({"i": i, "kind": kind, "date": a.get("date"), "xp": xp, "rule": rule[2]})
    return {"engine": "evidence", "version": 1, "status": "ok", "date": today, "xp": total, "ledger": ledger, "rejected": rejected,
            "rules": {k: {"needs": list(v[0]), "rule": v[2]} for k, v in EVIDENCE_RULES.items()}}


def actions_from_plan(st: dict) -> list[dict]:
    """The plan's events (and money-log savings) as action records for the evidence engine (pure)."""
    out = []
    for e in st.get("events") or []:
        k = e.get("kind")
        if k == "contract":
            out.append({"kind": "contract", "key": e.get("key"), "xp": e.get("xp"), "date": e.get("date")})
        elif k == "log":
            out.append({"kind": "log", "minutes": e.get("minutes"), "date": e.get("date")})
        elif k == "learning":
            out.append({"kind": "learning", "what": e.get("note"), "minutes": e.get("minutes"), "files": e.get("verified"), "date": e.get("date")})
        elif k == "quest":
            out.append({"kind": "reps", "sets": e.get("sets"), "date": e.get("date")})
        elif k in ("cert", "ship", "project"):
            out.append({"kind": "cert" if k == "cert" else "project", "verified": e.get("verified") is True, "date": e.get("date")})
        elif k == "xp":
            out.append({"kind": "game_xp", "xp": e.get("xp"), "date": e.get("date")})
    for m in ((st.get("money") or {}).get("entries") or []):
        if m.get("kind") == "saving":
            out.append({"kind": "money_saved", "amount": m.get("amount"), "date": m.get("date")})
    return out


# ------------------------------------------------------------------ interfaces only
def _not_built(name: str, needs: list[str], plan: str) -> Callable[..., dict]:
    def engine(inputs: dict, today: str, **data: Any) -> dict:
        return {"engine": name, "version": 0, "status": "not_built", "date": today, "needs": needs, "plan": plan}
    engine.__name__ = name
    engine.__doc__ = f"{name} engine (interface only). Needs: {', '.join(needs)}. {plan}"
    return engine



_LOCAL = {
    "goal_ladder": EngineSpec("goal_ladder", 2, goal_ladder, "Life goals down to this week; ranks today's offered contracts by the rung they serve.",
                              ("life goals or dated goals", "deadlines", "skills"),
                              {"life_goals": {"type": "list"}, "goals": {"type": "list"},
                               "deadlines": {"type": "list", "items": {"type": "dict", "required": {"id": {"type": "str"}, "date": {"type": "date"}}}},
                               "skills": {"type": "dict"}},
                              {"candidates": {"type": "list", "items": {"type": "dict"}}, "n": {"type": "int"}}),
    "evidence": EngineSpec("evidence", 1, evidence, "No action, no XP: each action's XP by its rule, or 0 with the reason.",
                           ("logged actions",), {}, {"actions": {"type": "list"}}),
}

# ------------------------------------------------------------------ the registry: one line per engine
# (name, module holding its ENGINE spec; "" = defined in this file). The order is the order the screens list them.
ENGINE_TABLE: list[tuple[str, str]] = [
    ("goal_ladder", ""),
    ("evidence", ""),
    ("career", "ww_career"),
    ("money", "ww_money"),
    ("personality", "ww_personality"),
    ("body", "ww_body"),
    ("learning", "ww_learning"),
    ("insight", "ww_insight"),
    ("proof", "ww_proof"),
    ("exams", "ww_exams"),
    ("sessions", "ww_sessions"),
    ("director", "ww_director"),
    ("study", "ww_study"),
    ("life", "ww_life"),
    ("trees", "ww_trees"),
    ("attendance", "ww_attendance"),
]


def _load_registry() -> dict[str, EngineSpec]:
    out: dict[str, EngineSpec] = {}
    for name, mod in ENGINE_TABLE:
        spec = importlib.import_module(f".{mod}", __package__).ENGINE if mod else _LOCAL[name]
        if spec.name != name:
            raise RuntimeError(f"engine table says {name}, {mod or 'ww_engines'} registers {spec.name}")
        out[name] = spec
    return out


REGISTRY: dict[str, EngineSpec] = _load_registry()
ENGINES: dict[str, Callable[..., dict]] = {k: v.fn for k, v in REGISTRY.items()}
career = ENGINES["career"]
money = ENGINES["money"]
personality = ENGINES["personality"]
insight = ENGINES["insight"]


def validate(name: str, inputs: dict, data: Optional[dict] = None) -> list[str]:
    """Schema problems for running engine `name` on these inputs and data (empty: fine)."""
    spec = REGISTRY[name]
    probs = []
    if not isinstance(inputs, dict):
        return ["inputs: expected dict"]
    for sec, sch in spec.inputs.items():
        if sec not in inputs:
            probs.append(f"inputs: missing {sec}")
        else:
            probs += check(inputs[sec], sch, f"inputs.{sec}")
    for k, v in (data or {}).items():
        if k not in spec.data:
            probs.append(f"data: {name} takes no {k}")
        elif v is not None:
            probs += check(v, spec.data[k], f"data.{k}")
    return probs[:20]


def run(name: str, inputs: dict, today: str, **data: Any) -> dict:
    """Run one engine by name after checking its inputs; a bad input is an answer, not a crash."""
    if name not in REGISTRY:
        raise KeyError(f"no engine {name}")
    spec = REGISTRY[name]
    probs = validate(name, inputs, data)
    if not ww_base.is_date(today):
        probs.append("today: expected a date")
    if probs:
        return {"engine": name, "version": spec.version, "status": "invalid_input", "date": today, "problems": probs}
    out = spec.fn(inputs, today, **{k: v for k, v in data.items() if v is not None})
    out.setdefault("version", spec.version)
    return out


def describe() -> list[dict]:
    return [REGISTRY[n].describe() for n, _ in ENGINE_TABLE]


# ------------------------------------------------------------------ Today's 3: goal ladder + career + personality
def today_three(inputs: dict, today: str, candidates: Optional[list[dict]] = None, done: Optional[set] = None,
                nodes: Optional[list[dict]] = None, applications: Optional[list[dict]] = None,
                open_projects: Optional[list[dict]] = None, active_days: Optional[list[str]] = None) -> dict:
    """Today's contracts, chosen in three steps, each saying what it added:
      1. the goal ladder scores every open candidate by the dated goal it serves;
      2. career adds the score of the top career actions to a candidate on a node they ask for;
      3. personality sets how many (3, or 2 after a gap), keeps one per node,
         puts the shortest first after a gap, and writes each one's framing."""
    cands = [c for c in candidates or [] if isinstance(c, dict) and not c.get("done") and c.get("key") not in (done or set())]
    lad = goal_ladder(inputs, today, candidates=cands, done=done, n=max(3, len(cands)))
    car = career(inputs, today, nodes=nodes, applications=applications)
    per = personality(inputs, today, contracts=cands, open_projects=open_projects, active_days=active_days)
    boost: dict[str, tuple[float, dict]] = {}
    for a in car["actions"][:3]:
        for x in a["asks"]:
            if x["id"] not in boost or boost[x["id"]][0] < a["score"]:
                boost[x["id"]] = (a["score"], a)
    rows = []
    for p in lad["today"]:
        b = boost.get(p.get("node_id") or "")
        why = [p["why"]]
        if b:
            why.append(f"Career: {b[1]['title']} asks for it ({b[1]['days_left']} days left)")
        rows.append({**p, "score": round(p["score"] + (b[0] if b else 0.0), 4), "why_lines": why,
                     "engines": ["goal_ladder"] + (["career"] if b else [])})
    rows.sort(key=lambda r: (-r["score"], r["key"]))
    picks, nodes_used = [], set()
    for pass_ in (0, 1):
        for r in rows:
            if len(picks) >= per["n_today"] or r in picks:
                continue
            if pass_ == 0 and r.get("node_id") and r["node_id"] in nodes_used:
                continue
            nodes_used.add(r.get("node_id"))
            picks.append(r)
    recovery = per["gap"]["mode"] == "recovery"
    if recovery:
        picks.sort(key=lambda r: int(r.get("minutes") or 45))
    from .ww_personality import frame
    out = []
    for i, r in enumerate(picks):
        f = frame(r, per["style"], inputs.get("rules", {}).get("sprint_minutes", 45), short=recovery and i == 0)
        out.append({"key": r["key"], "title": r["title"], "minutes": f["minutes"], "score": r["score"], "serves": r.get("serves"),
                    "chain": r.get("chain", []), "why": " · ".join(r["why_lines"]), "frame": f["frame"],
                    "engines": r["engines"] + ["personality"]})
    return {"date": today, "mode": per["gap"]["mode"], "n": per["n_today"], "picks": out,
            "welcome_back": per["gap"]["say"], "cap": per["cap"], "career_next": car["next"],
            "rules_applied": per["rules_applied"], "source": inputs.get("source"),
            "versions": {k: REGISTRY[k].version for k in ("goal_ladder", "career", "personality")}}
