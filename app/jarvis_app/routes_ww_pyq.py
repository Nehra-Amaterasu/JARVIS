"""/api/mission/pyq: his own papers as a private review queue (store in ww_pyq/store.py).

    GET    /api/mission/pyq/papers?subject=&shelved=        R-01 papers on file with counts of their questions; shelved=1 only the shelved ones
    POST   /api/mission/pyq/papers                          R-02 type a paper in: {title, subject?, year?, exam_kind?, source_note?, questions?}
    GET    /api/mission/pyq/papers/{pid}                    R-03 one paper, its counts and which page pictures exist
    PATCH  /api/mission/pyq/papers/{pid}                    R-04 edit title, subject, year, exam_kind, source_note or role (paper, question_bank, solution, notes)
    DELETE /api/mission/pyq/papers/{pid}                    R-05 remove a paper with its questions and crops
    GET    /api/mission/pyq/questions?paper=&subject=&status=&held=&shelved=&limit=&offset=   R-06 questions in review or accepted, each pending one with what the rule held back
    PATCH  /api/mission/pyq/questions                       R-07 {ids, set}: accept, reject or correct questions (level 1 to 5 or null, flag "wrong" or null too), all or none
    GET    /api/mission/pyq/crops/{qid}                     R-08 the page crop of a question as image/png
    GET    /api/mission/pyq/coverage?subject=               R-09 what a subject has, against the floor for a pattern
    GET    /api/mission/pyq/folder                          R-10 the watched folder and the files in it not read yet
    PUT    /api/mission/pyq/folder                          R-11 {path}: choose the folder, or null to stop

Every JSON answer is {state, reason, source, ...} (ww_pyq/api.py); the screen prints `reason` as it is.
R-06 gives every pending question `held`: "" when acceptance by rule (R-70) would take it, else the first reason it
will not, one of HELD_REASONS word for word; accepted and rejected ones carry null. `held=1` answers only pending
questions with a reason, `held=0` only those the rule would take; `total` follows the filter and `held_counts`
{reason: n} counts the reasons over the whole filter, not one page. A question without marks cannot be accepted
("Give its marks first."), and a PATCH naming one unknown
id changes nothing. A shelved paper (wave EW15 S1: a course of an earlier term, roles.is_shelved, set by R-87) and its
questions are left out of R-01 and R-06, their `total` and `held_counts` too, unless the call says shelved=1, which
lists only them (R-06 for one paper by id lists its questions either way); giving a shelved paper a subject in R-04
brings it back. Nothing here predicts a paper or a result. The store is read at request time through
the module (ww_pyq.store.default_store) so a test can point it at a scratch folder.
"""
from __future__ import annotations

from collections import Counter
from typing import Any, Optional

from fastapi import Body, FastAPI, HTTPException, Query
from fastapi.responses import FileResponse
from starlette.concurrency import run_in_threadpool

from . import ww_bank_store
from .ww_pyq import api, folder
from .ww_pyq import store as store_mod
from .ww_pyq.roles import is_shelved
from .ww_pyq.schema import EXAM_KINDS, MAX_TEXT, Q_STATUSES, Q_TYPES

SOURCE = "your papers on file"
_PAPER_FIELDS = ("title", "subject", "year", "exam_kind", "source_note", "role")
# `level` (1 to 5 or null, wave EW13) is written with level_source "hand" by the store; no rule or model writes over it
# `flag` (wave EW15 S3): "wrong" or null, his mark that a question is wrong (a drafted one most of all); written with
# flag_by "hand", and a flagged question stands on no sheet and counts in no pattern
_Q_FIELDS = ("status", "text", "marks", "type", "unit", "topic", "section", "difficulty", "level", "flag")
_FLAGS = ("wrong", None)
_MAX_TYPED = 300           # questions typed into one paper; a bigger paper comes through the file reader
_MAX_IDS = 200


def _store():
    return store_mod.default_store()


# The reasons acceptance by rule (R-70, prep.why_not_trusted) gives for a pending question it will not take, in the
# order it checks them; R-06 prints them as `held` word for word (wave EW14 W2). A test pins this set to prep.py.
HELD_REASONS = ("a solution sheet", "split from a solution sheet", "notes, not a paper", "not from a text layer", "40 characters or fewer",
                "not a question", "no subject", "no marks", "no unit and topic")


def held_reason(q: dict, paper: dict) -> Optional[str]:
    """"" when acceptance by rule would take a pending question, else the first reason it will not; None for an
    accepted or rejected question (the rule has nothing left to decide)."""
    if q.get("status") != "pending":
        return None
    from .ww_pyq.prep import why_not_trusted
    return why_not_trusted(q, paper)


def _plural(n: int, one: str, many: str) -> str:
    return f"{n} {one if n == 1 else many}"


def _counts(qs: list[dict]) -> dict:
    return {"questions": len(qs), "pending": sum(q["status"] == "pending" for q in qs),
            "accepted": sum(q["status"] == "accepted" for q in qs),
            "rejected": sum(q["status"] == "rejected" for q in qs),
            "marks_missing": sum(1 for q in qs if q.get("marks") is None)}


def _shelved_flag(value: Optional[str]) -> bool:
    """R-01 and R-06 hide shelved papers and their questions (wave EW15 S1) unless asked: shelved=1 lists only them."""
    if value not in (None, "", "0", "1"):
        raise ValueError("shelved is 1 (only the shelved ones) or 0 (the rest, as by default).")
    return value == "1"


def _shelf_note(n: int) -> str:
    return f" {_plural(n, 'paper', 'papers')} of an earlier term {'is' if n == 1 else 'are'} shelved and not listed." if n else ""


def _subject(value: Optional[str]) -> Optional[str]:
    if value in (None, ""):
        return None
    return ww_bank_store.slug(value)               # ValueError -> 400 with its own sentence


def _typed_draft(i: int, row: Any) -> dict:
    if not isinstance(row, dict):
        raise ValueError(f"Question {i}: give its text and marks.")
    text = row.get("text")
    if not isinstance(text, str) or not text.strip():
        raise ValueError(f"Question {i} has no text.")
    if len(text) > MAX_TEXT:
        raise ValueError(f"Question {i}: a question is at most {MAX_TEXT} characters.")
    marks = row.get("marks")
    d = {"label": str(i), "text": text, "text_status": "verified", "marks": marks,
         "marks_source": "hand" if marks is not None else "missing",
         "type": row.get("type") or "unknown", "section": str(row.get("section") or "")}
    if d["type"] not in Q_TYPES:
        raise ValueError(f"Question {i}: that kind of question is not one I know.")
    if len(d["section"]) > 8:
        raise ValueError(f"Question {i}: a section is a short letter.")
    return d


def _folder_answer(st: dict) -> dict:
    if not st.get("path"):
        return api.ok("waiting", "No folder chosen.", "the folder you chose", folder=st)
    if not st.get("exists"):
        return api.ok("fault", "The folder is not there.", "the folder you chose", folder=st)
    n = len(st.get("pending_files") or [])
    if n:
        return api.ok("waiting", f"{_plural(n, 'file', 'files')} not read yet.", "the folder you chose", folder=st)
    return api.ok("live", "Nothing new in the folder.", "the folder you chose", folder=st)


def register(app: FastAPI, svc, bus) -> None:
    def publish(text: str) -> None:
        try:
            bus.publish("mission", "update", text[:140])
        except Exception:
            pass

    # ------------------------------------------------------------------ papers
    @app.get("/api/mission/pyq/papers")
    async def papers(subject: Optional[str] = None, shelved: Optional[str] = None):
        def work():
            s = _subject(subject)
            want = _shelved_flag(shelved)
            st = _store()
            by_paper: dict[str, list] = {}
            for q in st.list_questions(subject=s):
                by_paper.setdefault(q["paper_id"], []).append(q)
            every = st.list_papers(s)
            n_shelf = sum(1 for p in every if is_shelved(p))
            rows = [{**p, "counts": _counts(by_paper.get(p["id"], []))} for p in every if is_shelved(p) == want]
            if want:
                reason = (f"{_plural(len(rows), 'paper is', 'papers are')} shelved: courses of an earlier term."
                          if rows else "No paper is shelved.")
                return api.items(rows, "live" if rows else "waiting", reason, SOURCE, shelved=n_shelf)
            if not rows:
                return api.items(rows, "waiting", "No papers on file yet." + _shelf_note(n_shelf), SOURCE, shelved=n_shelf)
            return api.items(rows, "live", f"{_plural(len(rows), 'paper', 'papers')} on file." + _shelf_note(n_shelf), SOURCE,
                             shelved=n_shelf)
        return await run_in_threadpool(api.guard, work)

    @app.post("/api/mission/pyq/papers")
    async def add_paper(body: dict = Body(...)):
        def work():
            title = body.get("title")
            if not isinstance(title, str) or not title.strip():
                raise ValueError("Give the paper a title.")
            if len(title) > 200:
                raise ValueError("A title is at most 200 characters.")
            exam_kind = body.get("exam_kind") or "other"
            if exam_kind not in EXAM_KINDS:
                raise ValueError("That kind of exam is not one I know.")
            year = body.get("year")
            if year is not None and (isinstance(year, bool) or not isinstance(year, int) or not 1900 <= year <= 2200):
                raise ValueError("The year must be a whole year.")
            rows = body.get("questions") or []
            if not isinstance(rows, list) or len(rows) > _MAX_TYPED:
                raise ValueError(f"A typed paper holds up to {_MAX_TYPED} questions.")
            drafts = [_typed_draft(i, r) for i, r in enumerate(rows, 1)]
            st = _store()
            meta = {"kind": "hand", "method": "typed", "title": title.strip(), "subject": _subject(body.get("subject")) or "",
                    "exam_kind": exam_kind, "year": year, "pages": 0, "faults": [],
                    "source_note": str(body.get("source_note") or "manual drop-in")[:500]}
            pid = st.add_paper(meta)
            try:
                ids = st.add_questions(pid, drafts)
            except Exception:
                st.delete_paper(pid)                    # a half-saved paper would confuse the review list
                raise
            publish(f"paper added: {meta['title']}")
            return api.ok("live", f"Saved {_plural(len(ids), 'question', 'questions')} on this paper.", "what you typed",
                          paper=st.get_paper(pid), question_ids=ids)
        return await run_in_threadpool(api.guard, work)

    @app.get("/api/mission/pyq/papers/{pid}")
    async def paper(pid: str):
        def work():
            st = _store()
            p = st.get_paper(pid)
            qs = st.list_questions(paper_id=pid)
            pages = [{"n": n, "png": (st.paths.pages / pid / f"p{n:03d}.png").is_file()}
                     for n in range(1, int(p.get("pages") or 0) + 1)]
            extra = {"paper": p, "counts": _counts(qs), "pages": pages}
            if p.get("faults"):
                return api.ok("fault", "; ".join(str(f) for f in p["faults"]), SOURCE, **extra)
            return api.ok("live", f"{_plural(len(qs), 'question', 'questions')} on this paper.", SOURCE, **extra)
        return await run_in_threadpool(api.guard, work)

    @app.patch("/api/mission/pyq/papers/{pid}")
    async def patch_paper(pid: str, body: dict = Body(...)):
        def work():
            bad = [k for k in body if k not in _PAPER_FIELDS]
            if bad:
                raise ValueError(f"A paper's {bad[0]} cannot be changed here.")
            if not body:
                raise ValueError("Nothing to change.")
            changes = dict(body)
            if "role" in changes:
                from .ww_pyq.prep import ROLES
                if changes["role"] not in ROLES:
                    raise ValueError("A paper's role is paper, question_bank, solution or notes.")
                changes["role_source"] = "hand"          # the rule never writes over a role on file (wave EW11)
            if changes.get("subject"):
                # a subject he gives brings a shelved paper back (wave EW15 S1); the mark is cleared, not left to the
                # next R-87 call, so no screen shows it shelved and with a subject at once
                changes.update(shelved=False, shelved_reason="", shelved_course="", shelved_source="")
            p = _store().update_paper(pid, changes)
            return api.ok("live", "Paper updated.", SOURCE, paper=p)
        return await run_in_threadpool(api.guard, work)

    @app.delete("/api/mission/pyq/papers/{pid}")
    async def delete_paper(pid: str):
        def work():
            st = _store()
            st.get_paper(pid)                           # 404 before anything is counted
            qs = st.list_questions(paper_id=pid)
            crops = sum(1 for q in qs if st.crop_path_of(q) is not None)
            st.delete_paper(pid)
            publish("paper removed")
            return api.ok("live", f"Removed the paper and {_plural(len(qs), 'question', 'questions')}.", SOURCE,
                          removed={"questions": len(qs), "crops": crops})
        return await run_in_threadpool(api.guard, work)

    # ------------------------------------------------------------------ questions
    @app.get("/api/mission/pyq/questions")
    async def questions(paper: Optional[str] = None, subject: Optional[str] = None, status: Optional[str] = None,
                        held: Optional[str] = None, shelved: Optional[str] = None, limit: int = Query(100),
                        offset: int = Query(0)):
        def work():
            st = _store()
            if status in ("",):
                status_ = None
            else:
                status_ = status
            if held not in (None, "", "0", "1"):
                raise ValueError("held is 1 (only what the rule holds back) or 0 (only what it would take).")
            want = _shelved_flag(shelved)
            # one read of the store a call: the papers once, the questions once; the paper of each question is looked
            # up in hand (a store lookup per question read every question file again)
            papers = {p["id"]: p for p in st.list_papers()}
            rows = st.list_questions(paper_id=paper or None, status=status_, subject=_subject(subject))
            # a shelved paper's questions are left out, so `total` and `held_counts` leave them out too; asking for one
            # paper by its id is asking for it, so its questions are listed unless shelved is said either way
            if not (paper and shelved in (None, "")):
                rows = [q for q in rows if is_shelved(papers.get(q["paper_id"])) == want]
            for q in rows:
                q["held"] = held_reason(q, papers.get(q["paper_id"]) or {})
            if held in ("0", "1"):
                rows = [q for q in rows if q["held"] is not None and bool(q["held"]) == (held == "1")]
            total = len(rows)
            counts = dict(Counter(q["held"] for q in rows if q["held"]))
            lo, n = max(0, offset), max(1, min(limit, 500))
            page = [{**q, "has_crop": st.crop_path_of(q) is not None} for q in rows[lo:lo + n]]
            if not total:
                return api.items(page, "waiting", "No questions match.", SOURCE, total=0, held_counts=counts)
            reason = f"{_plural(total, 'question', 'questions')}."
            if counts:
                reason += f" The rule holds back {sum(counts.values())} of the pending ones; each says why."
            return api.items(page, "live", reason, SOURCE, total=total, held_counts=counts)
        return await run_in_threadpool(api.guard, work)

    @app.patch("/api/mission/pyq/questions")
    async def patch_questions(body: dict = Body(...)):
        def work():
            ids, changes = body.get("ids"), body.get("set")
            if not isinstance(ids, list) or not ids or not all(isinstance(i, str) for i in ids):
                raise ValueError("Give the ids of the questions to change.")
            if len(ids) > _MAX_IDS:
                raise ValueError(f"Change up to {_MAX_IDS} questions at once.")
            if not isinstance(changes, dict) or not changes:
                raise ValueError("Say what to set.")
            bad = [k for k in changes if k not in _Q_FIELDS]
            if bad:
                raise ValueError(f"A question's {bad[0]} cannot be set here.")
            if "status" in changes and changes["status"] not in Q_STATUSES:
                raise ValueError("Status is pending, accepted or rejected.")
            if "flag" in changes:
                if changes["flag"] not in _FLAGS:
                    raise ValueError('A flag is "wrong", or null to clear it.')
                changes = {**changes, "flag_by": "hand" if changes["flag"] else ""}
            rows = _store().update_questions(ids, changes, "hand")
            publish(f"{len(rows)} questions reviewed")
            return api.items(rows, "live", f"Changed {_plural(len(rows), 'question', 'questions')}.", SOURCE)
        return await run_in_threadpool(api.guard, work)

    @app.get("/api/mission/pyq/crops/{qid}")
    async def crop(qid: str):
        def work():
            try:
                p = _store().crop_path(qid)
            except KeyError:
                p = None
            if p is None:
                raise HTTPException(404, "No crop for this question.")
            return p
        p = await run_in_threadpool(work)
        return FileResponse(p, media_type="image/png")

    # ------------------------------------------------------------------ coverage and folder
    @app.get("/api/mission/pyq/coverage")
    async def coverage(subject: Optional[str] = None):
        def work():
            if not subject:
                raise ValueError("Say which subject.")
            cov = _store().coverage(subject)           # a shelved paper has no subject, and Store.coverage skips it too
            need_p = max(0, cov["floor_papers"] - cov["papers"])
            need_q = max(0, cov["floor_questions"] - cov["accepted"])
            if cov["floor_met"]:
                return api.ok("live", f"{_plural(cov['papers'], 'paper', 'papers')}, {cov['accepted']} reviewed questions.", SOURCE, coverage=cov)
            parts = ([f"{need_p} more {'paper' if need_p == 1 else 'papers'}"] if need_p else []) \
                + ([f"{need_q} more reviewed {'question' if need_q == 1 else 'questions'}"] if need_q else [])
            return api.ok("waiting", ", ".join(parts) + ".", SOURCE, coverage=cov)
        return await run_in_threadpool(api.guard, work)

    @app.get("/api/mission/pyq/folder")
    async def get_folder():
        return await run_in_threadpool(api.guard, lambda: _folder_answer(folder.scan(_store())))

    @app.put("/api/mission/pyq/folder")
    async def put_folder(body: dict = Body(...)):
        def work():
            if "path" not in body:
                raise ValueError("Give the folder as a full path, or null to stop watching.")
            return _folder_answer(folder.set_folder(_store(), body["path"]))
        return await run_in_threadpool(api.guard, work)
