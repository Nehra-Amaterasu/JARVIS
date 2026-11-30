"""/api/mission/pyq/map and /pattern: every topic of a subject in the paper's order, and his description of the paper
(ww_pyq/topic_map.py; wave EW16 S2).

    GET    /api/mission/pyq/map?subject=           R-94 {subject, exam, pattern, units: [{n, title, topics, slots}], totals}
    GET    /api/mission/pyq/pattern?subject=       R-95 {pattern: {units, slots, total, set_by, updated}, seen: {papers, marks, printed_totals}}
    PUT    /api/mission/pyq/pattern                R-95 {units, slots: [{marks, per_unit, choice}], total?}

R-94: a topic is {key, topic, state, state_at, order, counted, why {set_as {"7": k, "5": k, "2": k, "other": k}, papers,
drafted}, has {questions, drafts, note, answers}}. `state` is his own word (none, started, practised, completed,
mastered), set through POST /api/mission/exams/{subject}/topic and read here from the plan store; nothing in this file
sets it. `order` is counted from the papers on file (topic_map.build) and `counted` false means no paper on file set
the topic, so it stands in syllabus order. A unit's `slots` name at most three topics for each kind of question, the
ones most papers set in that slot; an empty list means no paper on file set that kind in the unit. `has.note` and
`has.answers` say whether a note written by the model is on file (R-97). An unknown subject is 404, a missing one 400,
a plan that is not up yet 503.

R-95: the pattern is his description (default: 5 units, each a 2, a 5 and a 7 with a choice on the 5 and the 7, 70 in
all; `set_by` "default" until he saves one). `seen` is what the accepted questions of his papers print, for one subject
or all; it is shown beside his description and never replaces it. A total that the slots do not add up to is 400.
Every answer is the {state, reason, source, ...} envelope of ww_pyq/api.py. Nothing here says what a paper will set.
"""
from __future__ import annotations

from datetime import date
from typing import Optional

from fastapi import Body, FastAPI, HTTPException, Query
from starlette.concurrency import run_in_threadpool

from .ww_pyq import api, topic_map
from .ww_pyq import store as store_mod

SOURCE = "your syllabus, your papers on file and what you marked"
SOURCE_PATTERN = "your description of the paper; beside it, what your papers on file print"


def _store():
    return store_mod.default_store()


def register(app: FastAPI, svc, bus) -> None:
    def plan():
        p = getattr(svc, "plan", None)
        if p is None:
            raise HTTPException(503, "The plan store is not up yet.")
        return p

    def subject_of(name) -> dict:
        if not isinstance(name, str) or not name.strip():
            raise ValueError("Say which subject.")
        want = name.strip().lower()
        for s in (plan().academics() or {}).get("subjects") or []:
            if str(s.get("id") or "").lower() == want:
                return s
        raise KeyError("No such subject.")

    def states_of(sid: str) -> dict:
        """His marks on topics, from the plan state; {} when the plan cannot give its state (a test's stand-in)."""
        load = getattr(plan(), "load", None)
        if not callable(load):
            return {}
        try:
            st = load(date.today().isoformat()) or {}
        except Exception:                                     # the map still answers, every topic "none", and says so
            return {}
        rec = (st.get("exam_prep") or {}).get(sid) or {}
        return rec.get("topics") if isinstance(rec.get("topics"), dict) else {}

    @app.get("/api/mission/pyq/map")
    async def get_map(subject: Optional[str] = Query(None)):
        def work():
            sub = subject_of(subject)
            sid, st = str(sub["id"]).lower(), _store()
            m = topic_map.build(sub, st.list_papers(sid), st.list_questions(subject=sid), states_of(str(sub["id"])),
                                topic_map.note_keys(st, sid), topic_map.load(st))
            return api.ok("live" if m["totals"]["topics"] else "waiting", topic_map.sentence(m), SOURCE, **m)
        return await run_in_threadpool(api.guard, work)

    def pattern_answer(subject: Optional[str]) -> dict:
        st = _store()
        sid = None if subject in (None, "") else str(subject_of(subject)["id"]).lower()
        p = topic_map.load(st)
        seen = topic_map.seen(st.list_papers(sid), st.list_questions(subject=sid) if sid else st.list_questions())
        slots = ", ".join(f"{s['per_unit']} of {s['marks']} mark{'' if s['marks'] == 1 else 's'}"
                          + (" with a choice" if s["choice"] else "") for s in p["slots"])
        who = "As you described the paper" if p["set_by"] == "you" else "The paper as you described it on 30 Nov, not saved by you yet"
        text = f"{who}: {p['units']} units, each {slots}; {p['total']} marks in all."
        if seen["papers"]:
            printed = ", ".join(f"{n} of {m}" for m, n in sorted(seen["marks"].items(), key=lambda kv: -kv[1])[:6])
            text += (f" The {seen['papers']} paper{'' if seen['papers'] == 1 else 's'} on file print these marks beside their "
                     f"accepted questions: {printed}.")
        else:
            text += " No paper on file has an accepted question to compare it with."
        return api.ok("live", text, SOURCE_PATTERN, pattern=p, seen=seen)

    @app.get("/api/mission/pyq/pattern")
    async def get_pattern(subject: Optional[str] = Query(None)):
        return await run_in_threadpool(api.guard, lambda: pattern_answer(subject))

    @app.put("/api/mission/pyq/pattern")
    async def put_pattern(body: dict = Body(...)):
        def work():
            topic_map.save(_store(), body)
            try:
                bus.publish("mission", "update", "paper pattern saved")
            except Exception:
                pass
            return pattern_answer(None)
        return await run_in_threadpool(api.guard, work)
