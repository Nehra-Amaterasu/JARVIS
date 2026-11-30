"""Tonight: the evening practice sheet the app builds by itself, and the marks he types back (N01, R-55 to R-59).

    load_settings(store) / save_settings(store, changes)     tonight/settings.json  {on, hour, count, horizon_days}
    sheet_id(date, subject) / check_sheet_id(sid)           "<date>-<subject>"; a bad id is a KeyError (404), never a path
    load_sheet / save_sheet / list_sheets                   sheets/<id>.json under the pyq store (the shared shape below)
    recent_question_ids(store, subject, before, n=3)        the questions of the last three earlier sheets of a subject
    choose(picks, accepted, exclude, count, salt, standing) one question a topic, in the counted order of R-17, of the
                                                            level he stands on there first (ladder.order_for_sheet)
    make_sheet(...) / why_of(pick, days_left, stands)       the stored sheet and the printed terms that chose each item
    levels_now(store, sheet)                                the level of each question of a sheet now, one store read
    apply_marks(sheet, rows, at, levels)                    marks he typed: checked, and a second mark replaces the first
    write_marks(plan, sheet, kept, day)                     the one writer of R-58's and R-84's marks into the plan
    clock_step(store, now, build, remind)                   the clock: at most one sheet and one reminder a day

The sheet file is read by the ledger (N02), so its shape is fixed by the plan (9.0, 27 Nov; `level` added by wave EW14,
28 Nov) and nothing else goes in it:

    {id, date, subject, built_at, items: [{n, question_id, marks, unit, topic, topic_key, level}],
     marks: [{question_id, got, max, minutes or null, at, level}]}

A sheet or mark written before EW14 has no `level` key; readers take that as "not stamped", not as "no level".

The printed terms of each item (`why`) live beside it in tonight/why/<id>.json, outside sheets/, so a reader that globs
sheets/*.json meets only sheets. The order of topics is not computed here: the route passes the picks of
ww_pyq.next.practise_next (R-17) and this module only walks them. Which question of a topic stands on the sheet is a
sha256 of the sheet id and the question id, so the same day and subject always draw the same question (no clock, no
random state, no hash()). No number here is a guess: marks are the ones he typed, counts are counts.
"""
from __future__ import annotations

import hashlib
import json
import re
import threading
from datetime import date, datetime
from pathlib import Path
from typing import Any, Callable, Optional

from . import ladder
from .blueprint import write_json_atomic
from .store import NOT_PRINTED

SHEETS = "sheets"
DIR = "tonight"
DEFAULTS = {"on": False, "hour": "19:00", "count": 6, "horizon_days": 21}
COUNT_MIN, COUNT_MAX = 3, 12          # fewer than 3 is not a sheet; 12 questions is about an evening at 3 minutes a mark
HORIZON_MIN, HORIZON_MAX = 1, 60      # past 60 days a paper is next semester, not tonight
RECENT_SHEETS = 3                     # a question does not come back while it stood on one of the last 3 sheets
MAX_MINUTES = 600                     # ten hours on one question is a typo
OUT_OF_MAX = 100                      # his own maximum for a question whose marks are not printed; a paper's whole is 100
RETRY_S = 600                         # a day with nothing to set is looked at again every 10 min, not on every 30 s look:
                                      # each try recomputes R-17's order over the whole bank
_SHEET_ID = re.compile(r"^(\d{4}-\d{2}-\d{2})-([a-z0-9][a-z0-9_-]{0,39})$")
_SUBJECT = re.compile(r"^[a-z0-9][a-z0-9_-]{0,39}$")
_HOUR = re.compile(r"^([01]\d|2[0-3]):([0-5]\d)$")
_LOCK = threading.RLock()             # every read-modify-write of a sheet, the settings and the clock


def _plural(n: int, one: str, many: str) -> str:
    return f"{n} {one if n == 1 else many}"


def _g(x: Any) -> str:
    return format(float(x), "g")


def _root(store) -> Path:
    return Path(store.root)


def _read(path: Path) -> Optional[dict]:
    try:
        d = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None
    return d if isinstance(d, dict) else None


# ------------------------------------------------------------------ dates and ids
def check_date(value: Any) -> str:
    if not isinstance(value, str) or not re.fullmatch(r"\d{4}-\d{2}-\d{2}", value):
        raise ValueError("Give the date like 2026-11-27.")
    try:
        return date.fromisoformat(value).isoformat()
    except ValueError:
        raise ValueError("Give the date like 2026-11-27.") from None


def sheet_id(day: str, subject: str) -> str:
    day = check_date(day)
    if not isinstance(subject, str) or not _SUBJECT.match(subject):
        raise ValueError("This subject's id cannot name a sheet.")
    return f"{day}-{subject}"


def check_sheet_id(sid: Any) -> str:
    """An id that reaches a path: anything but <date>-<subject> is an unknown sheet (404)."""
    if not isinstance(sid, str) or not _SHEET_ID.match(sid):
        raise KeyError("No such sheet.")
    try:
        date.fromisoformat(sid[:10])
    except ValueError:
        raise KeyError("No such sheet.") from None
    return sid


# ------------------------------------------------------------------ settings
def _settings_path(store) -> Path:
    return _root(store) / DIR / "settings.json"


def load_settings(store) -> dict:
    d = _read(_settings_path(store)) or {}
    out = dict(DEFAULTS)
    if isinstance(d.get("on"), bool):
        out["on"] = d["on"]
    if isinstance(d.get("hour"), str) and _HOUR.match(d["hour"]):
        out["hour"] = d["hour"]
    for k, lo, hi in (("count", COUNT_MIN, COUNT_MAX), ("horizon_days", HORIZON_MIN, HORIZON_MAX)):
        v = d.get(k)
        if isinstance(v, int) and not isinstance(v, bool) and lo <= v <= hi:
            out[k] = v
    return out


def _whole(v: Any, what: str, lo: int, hi: int) -> int:
    if isinstance(v, bool) or not isinstance(v, int) or not lo <= v <= hi:
        raise ValueError(f"The {what} is a whole number from {lo} to {hi}.")
    return v


def save_settings(store, changes: Any) -> dict:
    if not isinstance(changes, dict) or not changes:
        raise ValueError("Send any of on, hour, count and horizon_days.")
    unknown = set(changes) - set(DEFAULTS)
    if unknown:
        raise ValueError("Send only on, hour, count and horizon_days.")
    new = {}
    if "on" in changes:
        if not isinstance(changes["on"], bool):
            raise ValueError("On is true or false.")
        new["on"] = changes["on"]
    if "hour" in changes:
        if not isinstance(changes["hour"], str) or not _HOUR.match(changes["hour"]):
            raise ValueError("Give the hour like 19:00.")
        new["hour"] = changes["hour"]
    if "count" in changes:
        new["count"] = _whole(changes["count"], "number of questions", COUNT_MIN, COUNT_MAX)
    if "horizon_days" in changes:
        new["horizon_days"] = _whole(changes["horizon_days"], "horizon", HORIZON_MIN, HORIZON_MAX)
    with _LOCK:
        cur = _read(_settings_path(store)) or {}
        write_json_atomic(_settings_path(store), {**cur, **new})
    return load_settings(store)


# ------------------------------------------------------------------ sheets on disk
def _sheet_path(store, sid: str) -> Path:
    return _root(store) / SHEETS / f"{check_sheet_id(sid)}.json"


def _why_path(store, sid: str) -> Path:
    return _root(store) / DIR / "why" / f"{check_sheet_id(sid)}.json"


def load_sheet(store, sid: str) -> dict:
    d = _read(_sheet_path(store, sid))
    if d is None or d.get("id") != sid or not isinstance(d.get("items"), list):
        raise KeyError("No such sheet.")
    d.setdefault("marks", [])
    return d


def find_sheet(store, sid: str) -> Optional[dict]:
    try:
        return load_sheet(store, sid)
    except KeyError:
        return None


def save_sheet(store, sheet: dict, why: Optional[dict] = None) -> dict:
    with _LOCK:
        write_json_atomic(_sheet_path(store, sheet["id"]), sheet)
        if why is not None:
            write_json_atomic(_why_path(store, sheet["id"]), why)
    return sheet


def load_why(store, sid: str) -> dict:
    return _read(_why_path(store, sid)) or {}


def list_sheets(store, subject: Optional[str] = None) -> list[dict]:
    """Sheets on file, newest date first."""
    out = []
    for f in (_root(store) / SHEETS).glob("*.json"):
        try:
            check_sheet_id(f.stem)
        except KeyError:
            continue
        s = find_sheet(store, f.stem)
        if s is None or (subject and s.get("subject") != subject):
            continue
        out.append(s)
    return sorted(out, key=lambda s: (s.get("date") or "", s["id"]), reverse=True)


def recent_question_ids(store, subject: str, before: str, n: int = RECENT_SHEETS) -> set:
    """The questions of the last n sheets of the subject dated before `before` (the sheet being built is not one)."""
    earlier = [s for s in list_sheets(store, subject) if (s.get("date") or "") < before][:n]
    return {it.get("question_id") for s in earlier for it in s.get("items") or [] if it.get("question_id")}


def unmarked(sheet: dict) -> int:
    done = {m.get("question_id") for m in sheet.get("marks") or []}
    return sum(1 for it in sheet.get("items") or [] if it.get("question_id") not in done)


# ------------------------------------------------------------------ building
def _draw(salt: str, qid: str) -> str:
    return hashlib.sha256(f"{salt}|{qid}".encode("utf-8")).hexdigest()


def can_stand(q: dict) -> bool:
    """Marks on file, or a question-bank question accepted with its marks not printed (wave EW11): he gives out_of
    when he marks it (R-58)."""
    return q.get("marks") is not None or q.get("marks_source") == NOT_PRINTED


def choose(picks: list[dict], accepted: dict, exclude: set, count: int, salt: str,
           standing: Optional[dict] = None) -> list[tuple[dict, dict]]:
    """Walk the picks of R-17 in their order and take one question of each topic that is accepted, can stand (marks, or
    marks not printed), did not stand on the last sheets and is not on this one yet. `standing` maps a topic key to the
    level he stands on there (ladder.stands_on; None or absent: no ladder): the candidates are put in
    ladder.order_for_sheet's order and the draw is among the first group of that order only (his level, else the
    nearest below, else above, else the unlabelled), so a question of another level stands only when his has none left.
    `salt` is the sheet id: the same id, the same draw."""
    chosen: list[tuple[dict, dict]] = []
    taken: set = set()
    for p in picks:
        if len(chosen) >= count:
            break
        cands = [accepted[qid] for qid in p.get("question_ids") or []
                 if qid in accepted and qid not in exclude and qid not in taken and can_stand(accepted[qid])]
        if not cands:
            continue
        level = (standing or {}).get(p.get("key"))
        ordered = ladder.order_for_sheet(cands, level)
        first = ladder.sheet_group(ordered[0], level)
        group = [q["id"] for q in ordered if ladder.sheet_group(q, level) == first]
        qid = min(group, key=lambda q: (_draw(salt, q), q))
        taken.add(qid)
        chosen.append((p, accepted[qid]))
    return chosen


NO_PAPER_REASON = "no paper on file set this topic; its questions are on file all the same"
MIN_COUNTED = 3                                  # next.MIN_QUESTIONS, said in a reason; next imports patterns, not this


def uncounted_picks(topics: list[dict], by_topic: dict, counted: set, set_in: Optional[dict] = None) -> list[dict]:
    """Picks for the syllabus topics R-17 did not put in its order (fewer than 3 questions a paper set, no marks, or no
    paper on file ever set them: a topic whose only questions were drafted from his notes has k = 0 and no marks
    weight) but which have an accepted question. They follow the counted picks, never lead them, in syllabus order
    with the heavier units first; every counted term is null, so the sheet says nothing was counted instead of
    inventing a weight. `set_in` is {topic key: (k, N)} from the patterns: the reason says "no paper set this topic"
    only when k is 0, else how many papers set it and that it is not in the counted order. Measured 30 Nov: three of
    his eight subjects hold 17 to 24 note files against 0 to 3 papers, so without this their drafts never stood."""
    set_in = set_in or {}
    rank = {"high": 0, "med": 1, "low": 2}
    out = []
    for i, t in enumerate(topics):
        ids = [q["id"] for q in by_topic.get(t["key"]) or []]
        if not ids or t["key"] in counted:
            continue
        w = {"high": 3, "med": 2, "low": 1}.get(t.get("weight", "med"), 2)
        k, n = set_in.get(t["key"]) or (0, 0)
        why = NO_PAPER_REASON if not k else (f"set in {k} of {n} papers on file; not in the counted order "
                                             f"(it needs {MIN_COUNTED} questions with marks that a paper set)")
        out.append((rank.get(t.get("weight", "med"), 1), i, {
            "key": t["key"], "unit": t["unit"], "topic": t["topic"], "gain": None, "counted": False,
            "terms": {"marks_weight": None, "seen_share": None, "proficiency": None, "measured": False,
                      "minutes": None, "syllabus_weight": w},
            "question_ids": ids, "reason": why}))
    return [p for _, _, p in sorted(out, key=lambda r: (r[0], r[1]))]


def why_of(pick: dict, days_left: Optional[int], stands: Optional[tuple] = None) -> dict:
    """The printed terms of R-17 that put this topic on the sheet, the days to the paper, and the level he stands on
    in the topic with the ladder's sentence (`stands` is ladder.stands_on's (level, sentence); None: no ladder read)."""
    t = pick.get("terms") or {}
    level, sentence = stands if stands is not None else (None, "")
    # measured as R-17 has it: false while the topic has fewer than MIN_ATTEMPTS marks, so a screen can say the
    # proficiency printed is the neutral default and not his own
    return {"days_left": days_left, "marks_weight": t.get("marks_weight"), "share": t.get("seen_share"),
            "proficiency": t.get("proficiency"), "measured": t.get("measured") is True,
            "syllabus_weight": t.get("syllabus_weight"), "stands_on": level, "ladder": sentence,
            # false: the topic is on the sheet from the syllabus, no paper on file set it (uncounted_picks)
            "counted": pick.get("counted") is not False, "reason": pick.get("reason") or ""}


def _level_of(q: dict) -> Optional[int]:
    v = q.get("level")
    return v if isinstance(v, int) and not isinstance(v, bool) and 1 <= v <= 5 else None


def make_sheet(sid: str, day: str, subject: str, chosen: list[tuple[dict, dict]], built_at: str) -> dict:
    """The stored sheet. Each item keeps `level`, the level its question had when the sheet was built (null: none)."""
    items = []
    for n, (p, q) in enumerate(chosen, 1):
        m = None if q.get("marks") is None else float(q["marks"])        # null: marks not printed, out_of comes with his mark
        items.append({"n": n, "question_id": q["id"], "marks": None if m is None else int(m) if m == int(m) else m,
                      "unit": p.get("unit"), "topic": p.get("topic") or "", "topic_key": p.get("key") or "",
                      "level": _level_of(q),
                      # a question the model drafted from his notes that nobody checked (EW15 S3): the ledger reads this
                      # off the item, so a wrong question can be told from a wrong answer
                      "unchecked": q.get("unchecked") is True})
    return {"id": sid, "date": day, "subject": subject, "built_at": built_at, "items": items, "marks": []}


def levels_now(store, sheet: dict) -> dict:
    """{question id: level} of the sheet's questions as they stand now, read in one pass over the store (one read of
    each question file); a question gone since the build keeps the level its item was built with."""
    want = {it["question_id"]: it.get("level") for it in sheet.get("items") or [] if it.get("question_id")}
    now = {q["id"]: _level_of(q) for q in store.list_questions() if q["id"] in want}
    return {qid: now[qid] if qid in now else want[qid] for qid in want}


# ------------------------------------------------------------------ marks
def _number(v: Any, what: str) -> float:
    if isinstance(v, bool) or not isinstance(v, (int, float)) or v != v:
        raise ValueError(f"{what} is a number.")
    return float(v)


def keeps(rows: list) -> dict:
    """{question_id: out_of} of the marks he asked to keep as the question's own marks (`keep: true`, R-58). Call it
    only on rows apply_marks has passed."""
    return {r["question_id"]: r["out_of"] for r in rows if r.get("keep") is True}


def apply_marks(sheet: dict, rows: Any, at: str, levels: Optional[dict] = None) -> tuple[dict, list[dict]]:
    """Check every mark before any is kept: a question on this sheet, `got` from 0 to its marks, minutes from 0 to 600
    or none. A question whose marks are not printed (its item's marks null) needs `out_of`, his own number from 1 to 100,
    and `got` is from 0 to that; `keep` (true or false) may only come with out_of, and a question that prints its
    marks takes neither. The kept row holds out_of as its max, so the ledger and proficiency read got over max as for
    any other. A question marked again replaces its earlier mark. With `levels` ({question id: level}, levels_now) each
    kept row carries `level`, the level of its question when it was marked (null: none), so a later relabel does not
    rewrite what he did. Returns the new sheet and the kept rows."""
    if not isinstance(rows, list) or not rows:
        raise ValueError("Send the marks as {items: [{question_id, got, minutes?, out_of?, keep?}]}.")
    if len(rows) > COUNT_MAX:
        raise ValueError(f"A sheet holds at most {COUNT_MAX} questions.")
    on_sheet = {it["question_id"]: it for it in sheet.get("items") or []}
    kept, seen = [], set()
    for r in rows:
        if not isinstance(r, dict) or set(r) - {"question_id", "got", "minutes", "out_of", "keep"}:
            raise ValueError("Each mark is {question_id, got, minutes?, out_of?, keep?}.")
        qid = r.get("question_id")
        if not isinstance(qid, str) or qid not in on_sheet:
            raise ValueError("That question is not on this sheet.")
        if qid in seen:
            raise ValueError("A question is marked once in one post.")
        seen.add(qid)
        printed = on_sheet[qid].get("marks")
        if printed is None:
            if "out_of" not in r:
                raise ValueError("This question's marks are not printed: give out_of, your own number from 1 to 100.")
            mx = _number(r["out_of"], "Out of")
            if not 1 <= mx <= OUT_OF_MAX:
                raise ValueError(f"Out of is a number from 1 to {OUT_OF_MAX}.")
            if "keep" in r and not isinstance(r["keep"], bool):
                raise ValueError("Keep is true or false.")
        else:
            if "out_of" in r or "keep" in r:
                raise ValueError("This question prints its marks; out_of and keep are for one whose marks are not printed.")
            mx = float(printed)
        got = _number(r.get("got"), "Got")
        if not 0 <= got <= mx:
            raise ValueError(f"Marks for a {_g(mx)}-mark question are from 0 to {_g(mx)}.")
        minutes = r.get("minutes")
        if minutes is not None:
            minutes = _number(minutes, "Minutes")
            if not 0 <= minutes <= MAX_MINUTES:
                raise ValueError(f"Minutes are from 0 to {MAX_MINUTES}.")
            minutes = int(minutes) if minutes == int(minutes) else minutes
        row = {"question_id": qid, "got": int(got) if got == int(got) else got,
               "max": int(mx) if mx == int(mx) else mx, "minutes": minutes, "at": at}
        if levels is not None:
            row["level"] = levels.get(qid)
        kept.append(row)
    marks = [m for m in sheet.get("marks") or [] if m.get("question_id") not in seen] + kept
    order = {it["question_id"]: it["n"] for it in sheet.get("items") or []}
    marks.sort(key=lambda m: order.get(m.get("question_id"), 0))
    return {**sheet, "marks": marks}, kept


def write_marks(plan, sheet: dict, kept: list[dict], day: str) -> dict:
    """The one writer of R-58's and R-84's marks into the plan: the topic's list in paper_marks (what R-17's proficiency
    reads), tagged origin "sheet" and the sheet id so a second post for a question replaces its own entry instead of
    counting twice, oldest first, 40 kept; R-27's rows are never touched. The entry keeps the mark's `level` when it has
    one. Returns the proficiency of the topics touched. The caller holds _LOCK."""
    from .. import ww_generator
    sid = sheet["id"]
    by_q = {it["question_id"]: it for it in sheet["items"]}
    with plan._lock:
        state = plan.load(day)
        pm = state.setdefault("paper_marks", {}).setdefault(sheet["subject"], {})
        for m in kept:
            lst = pm.setdefault(by_q[m["question_id"]]["topic_key"], [])
            lst[:] = [e for e in lst if not (e.get("sheet") == sid and e.get("q") == m["question_id"])]
            e = {"date": day, "got": m["got"], "max": m["max"], "q": m["question_id"], "origin": "sheet", "sheet": sid}
            if "level" in m:
                e["level"] = m["level"]
            lst.append(e)
            del lst[:-40]
        plan.save(state)
        states = ((state.get("exam_prep") or {}).get(sheet["subject"]) or {}).get("topics") or {}
        keys = sorted({by_q[m["question_id"]]["topic_key"] for m in kept})
        prof = ww_generator.proficiency(states, pm, keys)
    return {k: prof.get(k) for k in keys}


# ------------------------------------------------------------------ the clock
def _clock_path(store) -> Path:
    return _root(store) / DIR / "clock.json"


def reminder_text(n: int, subject_name: str, days_left: Optional[int]) -> str:
    paper = ("" if days_left is None else ", paper today" if days_left == 0
             else f", paper in {_plural(days_left, 'day', 'days')}")
    return f"Tonight's sheet: {_plural(n, 'question', 'questions')}, {subject_name}{paper}"


def _since(iso: Any, now: datetime) -> Optional[float]:
    try:
        return (now - datetime.fromisoformat(str(iso))).total_seconds()
    except ValueError:
        return None


def _not_handled(store, before: dict, day: str, now: datetime) -> None:
    """Nothing was reminded for `day`: give the day back, with the time of the try, so a later look tries again."""
    with _LOCK:
        write_json_atomic(_clock_path(store), {"day": before.get("day"), "at": before.get("at"), "waiting": day,
                                               "tried": now.isoformat(timespec="seconds")})


def clock_step(store, now: datetime, build: Callable[[str], Optional[dict]], remind: Callable[[str], Any]) -> Optional[dict]:
    """One look at the clock. Off: nothing at all. On and past `hour` on a day not handled yet: the day is written as
    handled first (so a crash after it can never give a second reminder), then the sheet is built and, when there
    is one, one reminder is raised. When the build gives nothing or fails, no reminder went out, so the day is given
    back and tried again RETRY_S later: a question accepted at 19:05 still gives tonight's sheet (review, 27 Nov).
    `build(day)` answers {sheet, subject_name, days_left} or None (nothing to set); `remind(text)` hands the line to
    the app's reminder service. Returns what was done, or None."""
    s = load_settings(store)
    if not s["on"]:
        return None
    h, m = (int(x) for x in s["hour"].split(":"))
    if (now.hour, now.minute) < (h, m):
        return None
    day = now.date().isoformat()
    with _LOCK:
        before = _read(_clock_path(store)) or {}
        if before.get("day") == day:
            return None
        ago = _since(before.get("tried"), now) if before.get("waiting") == day else None
        if ago is not None and 0 <= ago < RETRY_S:
            return None
        write_json_atomic(_clock_path(store), {"day": day, "at": now.isoformat(timespec="seconds")})
    try:
        made = build(day)
    except Exception:
        _not_handled(store, before, day, now)
        raise
    if not made or not (made.get("sheet") or {}).get("items"):
        _not_handled(store, before, day, now)
        return {"day": day, "sheet": None, "reminded": False}
    text = reminder_text(len(made["sheet"]["items"]), made.get("subject_name") or made["sheet"]["subject"], made.get("days_left"))
    remind(text)
    return {"day": day, "sheet": made["sheet"]["id"], "reminded": True, "text": text}
