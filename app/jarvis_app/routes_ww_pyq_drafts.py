"""/api/mission/pyq: questions the local model drafts from his notes, and the switch that turns the model off (ww_pyq/drafts.py).

    POST   /api/mission/pyq/drafts/from-notes    R-50 {subject, topic, unit?, count?, marks?} asks the local model; drafts arrive pending
    GET    /api/mission/pyq/drafts               R-51 ?subject=&status= the drafts on file, newest first
    PATCH  /api/mission/pyq/drafts/{did}         R-52 {status: accepted|rejected, text?, marks?, unit?, topic?}
    GET    /api/mission/pyq/settings             R-35 {rules_only}
    PUT    /api/mission/pyq/settings             R-35 {rules_only: bool}: on means the model is never asked
    GET    /api/mission/pyq/prep/drafts-policy   R-89 {drafts_stand}, off by default
    PUT    /api/mission/pyq/prep/drafts-policy   R-89 {drafts_stand: bool}: on means a draft stands on sheets, labelled unchecked
    POST   /api/mission/pyq/prep/drafts          R-91 {subject?, apply?, max_calls?} drafts for every topic short of 3 standing questions
    POST   /api/mission/pyq/prep/drafts/unaccept R-90 {subject?} every question the policy accepted goes back to pending

The model only drafts: a draft is pending until he accepts it with marks, and the question it becomes says it was drafted by
the model. The notes it reads are his own (the Markdown notes of his Classroom files for that subject). R-50 asks the local
model on loopback (ww_counsel), so nothing leaves the PC. The order of topics is not asked of the model: that is R-17.
Every answer is the {state, reason, source, ...} envelope of ww_pyq/api.py.

EW15 S3 (ww_pyq/draft_fill.py): with the drafts policy on (R-89), R-91 and the job step `drafts` (R-72) write drafts as
accepted questions that say in their fields who wrote them (origin "model-draft", unchecked, draft_model, accepted_by
"policy"); off, they wait pending as R-50's do. R-91 uses the model the preparation run would (prep.model_for, so the
Claude switch and rules only both hold); when that is Claude the answer says his notes' text left this PC. With apply
false (the default) nothing is asked and the counts say what would be. One model job at a time: 409 while R-50, R-91 or
a preparation run drafts, while the paper desk or OCR reads, and R-91 with apply or R-90 while a preparation run goes.
`planned` when the model is off or rules only is on. A test sets app.state.pyq_draft_provider to stand in for the model.
"""
from __future__ import annotations

from typing import Optional

from fastapi import Body, FastAPI, HTTPException
from starlette.concurrency import run_in_threadpool

from .ww_pyq import api, draft_fill, drafts, prep, settings, tag
from .ww_pyq import store as store_mod

SOURCE = "the local model, from your notes"
SOURCE_FILL = "the model, from your notes"
MAX_NOTES = 400                    # notes of one subject read for passages: 617 notes are on file across 32 courses
MAX_NOTE_CHARS = 200_000


def notes_of(subject: str) -> list[dict]:
    """His Classroom notes of one subject: [{file_id, title, text}]. Read from the files the sync already wrote."""
    from .ww_gcr import sync as gsync
    store = gsync.GcrStore()
    try:
        m = store.manifest()
    except gsync.ManifestError:
        return []
    out = []
    for fid, r in m["files"].items():
        subj = (m["courses"].get(r.get("course"), {}) or {}).get("subject") or r.get("subject") or ""
        if str(subj).lower() != subject or not r.get("note") or r.get("note_state") != "live":
            continue
        try:
            text = (store.root / r["note"]).read_text(encoding="utf-8")[:MAX_NOTE_CHARS]
        except OSError:
            continue
        if text.startswith("---"):                              # the note's small header is not part of the notes
            end = text.find("\n---", 3)
            text = text[end + 4:] if end > 0 else text
        out.append({"file_id": fid, "title": r.get("title") or r.get("name") or "", "text": text})
        if len(out) >= MAX_NOTES:
            break
    return out


def _n(n: int) -> str:
    return f"{n} {'question' if n == 1 else 'questions'}"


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

    def ocr_running() -> bool:
        job = getattr(app.state, "pyq_ocr", None)
        return bool(job is not None and job.running())

    @app.post("/api/mission/pyq/drafts/from-notes")
    async def drafts_from_notes(body: dict = Body(...)):
        def work():
            sub = subject_of(body.get("subject"))
            sid = str(sub["id"]).lower()
            topic = body.get("topic")
            if not isinstance(topic, str) or not topic.strip():
                raise ValueError("Say which topic.")
            topics = tag.topics_of(sub)
            hit = [t for t in topics if t["topic"].strip().lower() == topic.strip().lower()
                   and (body.get("unit") is None or t["unit"] == body.get("unit"))]
            if not hit:
                raise ValueError("That topic is not in the syllabus of this subject.")
            t = hit[0]
            title = next((str(u.get("title") or "") for u in sub.get("units") or [] if u.get("n") == t["unit"]), "")
            r = drafts.draft_from_notes(store(), subject=sid, topic=t["topic"], unit=t["unit"], unit_title=title,
                                        count=body.get("count", 3), marks=body.get("marks"), notes=notes_of(sid),
                                        provider=getattr(app.state, "pyq_draft_provider", None), ocr_running=ocr_running)
            return api.items(r["items"], r["state"], r["reason"], SOURCE)
        return await run_in_threadpool(api.guard, work)

    @app.get("/api/mission/pyq/drafts")
    async def drafts_list(subject: Optional[str] = None, status: Optional[str] = None):
        def work():
            sid = str(subject_of(subject)["id"]).lower() if subject else None
            rows = drafts.list_drafts(store(), sid, status)
            if not rows:
                return api.items([], "waiting", "No draft on file.", SOURCE)
            n = sum(1 for d in rows if d["status"] == "pending")
            return api.items(rows, "live", f"{n} {'draft is' if n == 1 else 'drafts are'} waiting for your review.", SOURCE)
        return await run_in_threadpool(api.guard, work)

    @app.patch("/api/mission/pyq/drafts/{did}")
    async def drafts_decide(did: str, body: dict = Body(...)):
        def work():
            def topic_ok(unit, topic: str) -> bool:
                d = next((x for x in drafts.list_drafts(store()) if x["id"] == did), None)
                if d is None:
                    return True                                  # decide() answers 404 itself
                names = {(t["unit"], t["topic"].strip().lower()) for t in tag.topics_of(subject_of(d["subject"]))}
                return (unit, topic.strip().lower()) in names
            r = drafts.decide(store(), did, body, topic_ok)
            if r["question"] is not None:
                return api.ok("live", "Accepted: it is a question of your bank now, marked as drafted by the model.", SOURCE, **r)
            return api.ok("live", "Rejected: it stays on file as rejected.", SOURCE, **r)
        return await run_in_threadpool(api.guard, work)

    def settings_answer() -> dict:
        s = settings.load(store())
        return api.ok("live", "Rules only: the model is never asked." if s["rules_only"] else "The local model may draft; every draft waits for you.",
                      "your settings", settings=s)

    # ------------------------------------------------------------------ EW15 S3: R-89, R-91, R-90
    def subjects_all() -> list[dict]:
        p = getattr(svc, "plan", None)
        if p is None:
            raise HTTPException(503, "the plan store is not up yet")
        return list((p.academics() or {}).get("subjects") or [])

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

    def drafts_policy_answer() -> dict:
        p = draft_fill.policy(store())
        if p["drafts_stand"]:
            return api.ok("live", "Drafts stand on your sheets, each labelled as written by the model from your notes, not checked.",
                          "your settings", policy=p, standing=draft_fill.standing(store()))
        n = draft_fill.standing(store())
        still = f" {_n(n)} accepted before still {'stands' if n == 1 else 'stand'}; return them with one press." if n else ""
        return api.ok("live", "Off: new drafts wait for your review." + still, "your settings", policy=p, standing=n)

    @app.get("/api/mission/pyq/prep/drafts-policy")
    async def drafts_policy_get():
        return await run_in_threadpool(api.guard, drafts_policy_answer)

    @app.put("/api/mission/pyq/prep/drafts-policy")
    async def drafts_policy_put(body: dict = Body(...)):
        def work():
            if not isinstance(body, dict) or set(body) != {"drafts_stand"}:
                raise ValueError("Send {drafts_stand: true or false}.")
            draft_fill.set_policy(store(), body["drafts_stand"])
            return drafts_policy_answer()
        return await run_in_threadpool(api.guard, work)

    @app.post("/api/mission/pyq/prep/drafts")
    async def drafts_fill(body: dict = Body(default={})):
        def work():
            b = keys(body, {"subject", "apply", "max_calls"})
            apply = b.get("apply", False)
            if not isinstance(apply, bool):
                raise ValueError("apply is true or false.")
            subs = [subject_of(b["subject"])] if b.get("subject") is not None else subjects_all()
            if apply:
                run_going()
            st = store()
            md = prep.model_for(st, getattr(app.state, "pyq_draft_provider", None))
            r = draft_fill.fill(st, subs, apply=apply, model=md, max_calls=b.get("max_calls", draft_fill.DEFAULT_CALLS),
                                busy=desk_busy)
            state = "planned" if not r["model_on"] else "live" if r["topics_short"] else "waiting"
            text = draft_fill.reason(r, apply) if r["topics_short"] else f"Every topic has {draft_fill.STAND_MIN} questions that can stand on a sheet, or drafts waiting for you."
            return api.ok(state, text, SOURCE_FILL + (f" ({r['model']})" if r["model"] else ""),
                          **{k: r[k] for k in draft_fill.COUNTS}, model=r["model"], asked=r["asked"],
                          policy_on=r["policy_on"], would_ask=r.get("would_ask", 0), by_subject=r["by_subject"])
        return await run_in_threadpool(api.guard, work)

    @app.post("/api/mission/pyq/prep/drafts/unaccept")
    async def drafts_unaccept(body: dict = Body(default={})):
        def work():
            b = keys(body, {"subject"})
            sid = str(subject_of(b["subject"])["id"]).lower() if b.get("subject") is not None else None
            run_going()
            r = draft_fill.unaccept(store(), sid)
            return api.ok("live", f"Returned {_n(r['returned'])} the policy accepted to pending; any you accepted yourself "
                          "stays as it is.", "your drafts policy", **r)
        return await run_in_threadpool(api.guard, work)

    @app.get("/api/mission/pyq/settings")
    async def settings_get():
        return await run_in_threadpool(api.guard, settings_answer)

    @app.put("/api/mission/pyq/settings")
    async def settings_put(body: dict = Body(...)):
        def work():
            if set(body) != {"rules_only"}:
                raise ValueError("Send {rules_only: true or false}.")
            settings.save(store(), body["rules_only"])
            return settings_answer()
        return await run_in_threadpool(api.guard, work)
