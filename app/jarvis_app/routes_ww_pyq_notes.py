"""/api/mission/pyq: a revision note and model answers for each syllabus topic (ww_pyq/topic_notes.py, wave EW16 S4).

    POST   /api/mission/pyq/prep/notes          R-96 {subject, apply?, max_calls?, units?} one model call a topic with no note
    GET    /api/mission/pyq/notes               R-97 ?subject=&unit=&key= the notes on file, in syllabus order
    PATCH  /api/mission/pyq/notes               R-98 {subject, key, set {flag "wrong"|null, note?, links?}}
    GET    /api/mission/pyq/prep/notes-policy   R-99 {without_passage}, off by default
    PUT    /api/mission/pyq/prep/notes-policy   R-99 {without_passage: bool}: on means a topic your notes do not name gets
                                                a note written by the model alone, labelled so

A note is what he reads the night before a paper, laid out as an exam answer, with one practice question and model answer
for each slot of the paper (pattern.json when R-95 has written it, else 2, 5 and 7 marks), a "Can ..." sentence for a
skill node and two phrases to search a diagram with. Every record says who wrote it (origin "model-note", the model's
name, `basis` "your notes" or "the model alone", unchecked until he types his own words) and every item R-97 answers
carries `label`, the words a screen prints beside it; a note is never shown as his own notes or as checked.

R-96 uses the model the preparation run would (prep.model_for, so the Claude switch and rules only both hold); when that
is Claude the answer says his notes' text left this PC. With apply false (the default) nothing is asked and the counts
say what would be. One model job at a time: 409 while R-50, R-91 or another R-96 holds the model, while the paper desk or
OCR reads, and with apply while a preparation run goes. `planned` when the model is off or rules only is on; `fault` when
the subject's notes file cannot be read (it is never written over). A test sets app.state.pyq_prep_provider to stand in
for the model. Every answer is the {state, reason, source, ...} envelope of ww_pyq/api.py.
"""
from __future__ import annotations

from typing import Optional

from fastapi import Body, FastAPI, HTTPException
from starlette.concurrency import run_in_threadpool

from .ww_pyq import api, prep, tag, topic_notes
from .ww_pyq import store as store_mod

SOURCE = "the model, from your notes"
SOURCE_LIST = "notes the model wrote for your topics"


def register(app: FastAPI, svc, bus) -> None:
    def store():
        return store_mod.default_store()

    def subject_of(name) -> dict:
        p = getattr(svc, "plan", None)
        if p is None:
            raise HTTPException(503, "the plan store is not up yet")
        if not isinstance(name, str) or not name.strip():
            raise ValueError("Say which subject.")
        want = name.strip().lower()
        for s in (p.academics() or {}).get("subjects") or []:
            if str(s.get("id") or "").lower() == want:
                return s
        raise KeyError("No such subject.")

    def keys(body, allowed: set) -> dict:
        if not isinstance(body, dict):
            raise ValueError("Send an object.")
        extra = set(body) - allowed
        if extra:
            raise ValueError(f"Not a field of this call: {', '.join(sorted(map(str, extra)))[:120]}.")
        return body

    def run_going() -> None:
        job = getattr(app.state, "pyq_prep_job", None)
        if job is not None and job.running():
            raise api.Busy("A preparation run is going; wait for it or stop it.")

    def desk_busy() -> bool:
        return any(j is not None and j.running() for j in (getattr(app.state, "pyq_ingest", None), getattr(app.state, "pyq_ocr", None)))

    def name_of(sub: dict) -> str:
        return str(sub.get("name") or sub.get("id"))

    @app.post("/api/mission/pyq/prep/notes")
    async def notes_make(body: dict = Body(...)):
        def work():
            b = keys(body, {"subject", "apply", "max_calls", "units"})
            sub = subject_of(b.get("subject"))
            apply = b.get("apply", False)
            if not isinstance(apply, bool):
                raise ValueError("apply is true or false.")
            if apply:
                run_going()
            st = store()
            md = prep.model_for(st, getattr(app.state, "pyq_prep_provider", None))
            r = topic_notes.make(st, sub, apply=apply, model=md, max_calls=b.get("max_calls", topic_notes.DEFAULT_CALLS),
                                 units=b.get("units"), busy=desk_busy)
            if r["unreadable"]:
                state = "fault"
            elif not r["model_on"]:
                state = "planned"
            else:
                state = "live" if r["without_note"] else "waiting"
            if r["without_note"] or r["unreadable"]:
                text = topic_notes.reason(r, apply, name_of(sub))
            elif not r["topics"]:
                text = f"0 syllabus topics of {name_of(sub)} are on file, so no note can be written; only you can add the syllabus."
            else:
                text = f"Every one of the {r['topics']} topics asked for has a note; nothing to write."
            return api.ok(state, text, SOURCE + (f" ({r['model']})" if r["model"] else ""),
                          **{k: r[k] for k in topic_notes.COUNTS}, model=r["model"], without_passage=r["without_passage"],
                          slots=r["slots"], slots_source=r["slots_source"])
        return await run_in_threadpool(api.guard, work)

    @app.get("/api/mission/pyq/notes")
    async def notes_list(subject: Optional[str] = None, unit: Optional[int] = None, key: Optional[str] = None):
        def work():
            sub = subject_of(subject)
            try:
                rows = topic_notes.items(store(), sub, unit, key)
            except topic_notes.Unreadable as e:
                return api.items([], "fault", str(e), SOURCE_LIST)
            topics = len(tag.topics_of(sub))
            if not rows:
                why = (f"No note is on file for {name_of(sub)}" + (f" unit {unit}" if unit is not None else "")
                       + (" for that topic" if key else "") + f" (0 of {topics} topics); POST /prep/notes writes them.")
                return api.items([], "waiting", why, SOURCE_LIST)
            return api.items(rows, "live", topic_notes.list_reason(rows, topics, name_of(sub)), SOURCE_LIST)
        return await run_in_threadpool(api.guard, work)

    @app.patch("/api/mission/pyq/notes")
    async def notes_patch(body: dict = Body(...)):
        def work():
            b = keys(body, {"subject", "key", "set"})
            sub = subject_of(b.get("subject"))
            try:
                rec = topic_notes.update(store(), sub, b.get("key"), b.get("set"))
            except topic_notes.Unreadable as e:
                return api.ok("fault", str(e), SOURCE_LIST)
            said = []
            if "note" in b["set"]:
                said.append("your own words now stand as the note, checked by you; its practice questions and answers "
                            "are still the model's and not checked")
            if "flag" in b["set"]:
                said.append("flagged wrong; it is still listed with its flag" if rec["flag"] == "wrong" else "the flag is cleared")
            if "links" in b["set"]:
                said.append(f"{len(rec['links'])} {'link' if len(rec['links']) == 1 else 'links'} kept")
            return api.ok("live", "Saved: " + "; ".join(said) + ".", SOURCE_LIST, item=rec)
        return await run_in_threadpool(api.guard, work)

    def policy_answer() -> dict:
        p = topic_notes.policy(store())
        if p["without_passage"]:
            return api.ok("live", "On: a topic your notes do not name gets a note written by the model alone, and every screen "
                          f"that shows it says \"{topic_notes.MODEL_ALONE}\".", "your settings", policy=p)
        return api.ok("live", "Off: a topic your notes do not name gets no note; it is counted and skipped. On would let the "
                      f"model write it alone, labelled \"{topic_notes.MODEL_ALONE}\".", "your settings", policy=p)

    @app.get("/api/mission/pyq/prep/notes-policy")
    async def notes_policy_get():
        return await run_in_threadpool(api.guard, policy_answer)

    @app.put("/api/mission/pyq/prep/notes-policy")
    async def notes_policy_put(body: dict = Body(...)):
        def work():
            if not isinstance(body, dict) or set(body) != {"without_passage"}:
                raise ValueError("Send {without_passage: true or false}.")
            topic_notes.set_policy(store(), body["without_passage"])
            return policy_answer()
        return await run_in_threadpool(api.guard, work)
