"""The topic map of a subject and his description of the paper (wave EW16 S2; R-94 and R-95 in routes_ww_pyq_map.py).

On 30 Nov he asked to see every topic of a subject, unit by unit, in the order that matters for the paper, and to mark
each one himself. He described the paper: 5 units, each setting one 2-mark, one 5-mark and one 7-mark question, with
a choice on the 5 and the 7, 70 marks in all. On his store that day one paper printed exactly those marks; the internal
papers print 1 and 4 marks and the older university papers 2, 7 and 10. So the description is kept as HIS words
(`pattern`, set_by "you" once he saves it) and what the papers print is answered beside it (`seen`), never instead.

The order inside a unit is counted, not judged: a topic that more papers on file set as the largest slot comes first,
then the next slot, then the syllabus order; a topic no paper set follows in syllabus order with `counted` false. A
question's marks are read to the nearest slot (the larger on a tie), so a 4-mark internal question counts as a 5 and a
10-mark one as a 7. A question drafted by the model from his notes is never a paper that set the topic: it is counted
apart in `drafted`. Nothing here says what a paper will set.
"""
from __future__ import annotations

import json
import threading
from collections import Counter
from datetime import date, datetime
from pathlib import Path
from typing import Any, Optional

from .. import ww_generator
from .blueprint import write_json_atomic
from .roles import counts_as_question, is_shelved, role_of
from .tag import topics_of

FILE = "pattern.json"
NOTES_DIR = "notes"                    # S4's file notes/<subject>.json, read here only to say what a topic already has
STATES = ("none", "started", "practised", "completed", "mastered")
OLD_STATES = {"learned": "completed", "solid": "mastered"}       # the two words the plan store kept before wave EW16
DEFAULT = {"units": 5, "total": 70,
           "slots": [{"marks": 2, "per_unit": 1, "choice": False}, {"marks": 5, "per_unit": 1, "choice": True},
                     {"marks": 7, "per_unit": 1, "choice": True}]}
MAX_CANDIDATES = 3                     # a slot names at most three topics: more is a list to review, which he will not do
DRAFT = "model-draft"
# only a question printed on a paper, or split out of its solution sheet, is a paper setting a topic; a made variant
# (origin "template") or any later kind is not (review, 30 Nov: accepted variants raised `counted` and the slot order)
SET_ORIGINS = ("paper", "solution")
_LOCK = threading.Lock()


# ------------------------------------------------------------------ R-95 his description of the paper
def _path(store) -> Path:
    return Path(store.root) / FILE


def _whole(v: Any, name: str, lo: int, hi: int) -> int:
    if isinstance(v, bool) or not isinstance(v, int) or not lo <= v <= hi:
        raise ValueError(f"{name} is a whole number from {lo} to {hi}.")
    return v


def check(body: Any) -> dict:
    if not isinstance(body, dict) or set(body) - {"units", "slots", "total"} or "units" not in body or "slots" not in body:
        raise ValueError("Send {units, slots: [{marks, per_unit, choice}], total?}.")
    units = _whole(body["units"], "units", 1, 12)
    slots = body["slots"]
    if not isinstance(slots, list) or not 1 <= len(slots) <= 6:
        raise ValueError("slots is a list of one to six kinds of question.")
    out = []
    for s in slots:
        if not isinstance(s, dict) or set(s) - {"marks", "per_unit", "choice"} or "marks" not in s:
            raise ValueError("A slot is {marks, per_unit, choice}.")
        choice = s.get("choice", False)
        if not isinstance(choice, bool):
            raise ValueError("choice is true or false.")
        out.append({"marks": _whole(s["marks"], "marks", 1, 100), "per_unit": _whole(s.get("per_unit", 1), "per_unit", 1, 10),
                    "choice": choice})
    if len({s["marks"] for s in out}) != len(out):
        raise ValueError("Two slots carry the same marks.")
    out.sort(key=lambda s: s["marks"])
    adds = units * sum(s["marks"] * s["per_unit"] for s in out)
    if body.get("total") is not None and body["total"] != adds:
        raise ValueError(f"The slots add up to {adds} marks, not {body['total']}.")
    return {"units": units, "slots": out, "total": adds}


def load(store) -> dict:
    try:
        d = json.loads(_path(store).read_text(encoding="utf-8"))
        return {**check({k: d[k] for k in ("units", "slots", "total") if k in d}), "set_by": "you", "updated": str(d.get("updated") or "")}
    except (OSError, ValueError, KeyError, TypeError):
        return {**json.loads(json.dumps(DEFAULT)), "set_by": "default", "updated": ""}


def save(store, body: Any) -> dict:
    p = check(body)
    with _LOCK:
        write_json_atomic(_path(store), {**p, "updated": datetime.now().isoformat(timespec="seconds")})
    return load(store)


def slot_of(marks: Any, slot_marks: list[int]) -> str:
    """The slot a question's marks are nearest to, the larger on a tie; "other" when it prints none."""
    if marks is None or isinstance(marks, bool) or not isinstance(marks, (int, float)) or not slot_marks:
        return "other"
    return str(min(sorted(slot_marks, reverse=True), key=lambda s: abs(s - marks)))


def _set_questions(papers: list[dict], questions: list[dict]):
    """(by paper id, [(question, paper)] for accepted questions a paper set): drafts and flagged ones left out."""
    by_id = {p["id"]: p for p in papers if not is_shelved(p)}
    rows = []
    for q in questions:
        paper = by_id.get(q.get("paper_id"))
        if paper is None or q.get("status") != "accepted" or q.get("not_question") is True:
            continue
        if not counts_as_question(q, paper):
            continue
        rows.append((q, paper))
    return by_id, rows


def seen(papers: list[dict], questions: list[dict]) -> dict:
    """What the papers on file print: how many accepted questions carry each mark, and the printed totals."""
    _, rows = _set_questions(papers, questions)
    marks, totals, used = Counter(), Counter(), set()
    for q, paper in rows:
        if q.get("origin", "paper") not in SET_ORIGINS or role_of(paper) != "paper":
            continue
        used.add(paper["id"])
        marks["none" if q.get("marks") is None else f"{q['marks']:g}"] += 1
    for p in papers:
        if p["id"] in used and p.get("total_marks") is not None:
            totals[f"{p['total_marks']:g}"] += 1
    return {"papers": len(used), "marks": dict(marks), "printed_totals": dict(totals)}


# ------------------------------------------------------------------ R-94 the map
def note_keys(store, sid: str) -> dict:
    """{topic key: {"note": bool, "answers": bool}} from S4's file; {} when it is missing or cannot be read."""
    try:
        d = json.loads((Path(store.root) / NOTES_DIR / f"{sid}.json").read_text(encoding="utf-8"))
        topics = d.get("topics") if isinstance(d, dict) else None
        return {str(k): {"note": bool(str(v.get("note") or "").strip()) and v.get("flag") != "wrong",
                         "answers": bool(v.get("practice")) and v.get("flag") != "wrong"}
                for k, v in (topics or {}).items() if isinstance(v, dict)}
    except (OSError, ValueError, AttributeError):
        return {}


def state_of(rec: Any) -> tuple[str, str]:
    s = str((rec or {}).get("state") or "none") if isinstance(rec, dict) else "none"
    s = OLD_STATES.get(s, s)
    return (s if s in STATES else "none"), (str(rec.get("date") or "") if isinstance(rec, dict) else "")


def build(subject: dict, papers: list[dict], questions: list[dict], states: dict, has_notes: dict, pattern: dict,
          today: Optional[str] = None) -> dict:
    slot_marks = sorted((s["marks"] for s in pattern["slots"]), reverse=True)            # the largest slot first
    _, rows = _set_questions(papers, questions)
    set_as: dict[str, dict[str, set]] = {}
    real, drafted = Counter(), Counter()
    set_papers = set()
    for q, paper in rows:
        if q.get("unit") is None or not str(q.get("topic") or "").strip():
            continue
        key = ww_generator.topic_key(q["unit"], q["topic"])
        if q.get("origin") == DRAFT:
            drafted[key] += 1
            continue
        if q.get("origin", "paper") not in SET_ORIGINS:
            continue
        real[key] += 1
        set_papers.add(paper["id"])
        set_as.setdefault(key, {}).setdefault(slot_of(q.get("marks"), slot_marks), set()).add(paper["id"])
    units, by_state, n_counted = [], Counter(), 0
    titles = {int(u["n"]): str(u.get("title") or "") for u in subject.get("units") or [] if u.get("n") is not None}
    by_unit: dict[int, list[dict]] = {}
    for i, t in enumerate(topics_of(subject)):
        k = t["key"]
        sets = {s: len(p) for s, p in (set_as.get(k) or {}).items()}
        state, at = state_of((states or {}).get(k))
        by_state[state] += 1
        n_set = len(set().union(*set_as[k].values())) if k in set_as else 0
        n_counted += bool(n_set)
        by_unit.setdefault(t["unit"], []).append({
            "key": k, "topic": t["topic"], "state": state, "state_at": at, "counted": bool(n_set), "_i": i,
            "why": {"set_as": {**{str(m): sets.get(str(m), 0) for m in slot_marks}, "other": sets.get("other", 0)},
                    "papers": n_set, "drafted": drafted.get(k, 0)},
            "has": {"questions": real.get(k, 0), "drafts": drafted.get(k, 0),
                    "note": bool((has_notes.get(k) or {}).get("note")), "answers": bool((has_notes.get(k) or {}).get("answers"))}})
    for n in sorted(by_unit):
        rows_u = by_unit[n]
        rows_u.sort(key=lambda r: (not r["counted"], *(-r["why"]["set_as"][str(m)] for m in slot_marks), r["_i"]))
        for order, r in enumerate(rows_u, 1):
            r["order"] = order
            del r["_i"]
        slots = []
        for s in sorted(pattern["slots"], key=lambda s: -s["marks"]):
            m = str(s["marks"])
            cand = sorted((r for r in rows_u if r["why"]["set_as"][m]), key=lambda r: (-r["why"]["set_as"][m], r["order"]))
            slots.append({"marks": s["marks"], "choice": s["choice"], "candidates": [r["key"] for r in cand[:MAX_CANDIDATES]]})
        units.append({"n": n, "title": titles.get(n, ""), "topics": rows_u, "slots": slots})
    exam = None
    d = str(subject.get("exam_date") or "")
    if d:
        try:
            left = (date.fromisoformat(d[:10]) - date.fromisoformat(today or date.today().isoformat())).days
            exam = {"date": d[:10], "days_left": left}
        except ValueError:
            exam = None
    total = sum(len(u["topics"]) for u in units)
    return {"subject": {"id": str(subject.get("id") or ""), "name": str(subject.get("name") or subject.get("id") or "")},
            "exam": exam, "pattern": pattern, "units": units,
            "totals": {"topics": total, "counted": n_counted, "papers": len(set_papers),
                       "by_state": {s: by_state.get(s, 0) for s in STATES}}}


def sentence(m: dict) -> str:
    t = m["totals"]
    if not t["topics"]:
        return "This subject has no unit list yet; type its units and topics in Setup."
    slots = ", then a ".join(str(s["marks"]) for s in sorted(m["pattern"]["slots"], key=lambda s: -s["marks"]))
    if t["counted"]:
        # `papers` counts question banks too: a bank's question is one his teacher set, with no marks beside it
        text = (f"Unit by unit, topics in the order {t['papers']} paper{'' if t['papers'] == 1 else 's'} and question "
                f"bank{'' if t['papers'] == 1 else 's'} on file set them: as a "
                f"{slots}. {t['counted']} of {t['topics']} topics were set by a paper on file; the rest follow in syllabus order.")
    else:
        text = f"No paper on file set a topic of this subject yet, so its {t['topics']} topics stand in syllabus order."
    b = t["by_state"]
    marked = [f"{b[s]} {s}" for s in STATES[1:] if b[s]]
    return text + (" You marked " + ", ".join(marked) + "." if marked else " You have marked no topic yet.")
