"""Questions drafted from his notes for the topics short of questions, standing without his review (wave EW15 S3).

    policy(store) / set_policy(store, on)      -> {"drafts_stand": bool}   R-89, off unless he turns it on
    stands(q, paper)                           -> bool   whether a question can stand on an evening sheet
    assumed_marks(questions, level)            -> (marks, basis)   the marks a draft is given, and from what
    fill(store, subjects, apply, model, ...)   -> dict   R-91 and the job step `drafts` (R-72)
    unaccept(store, subject)                   -> {"returned"}   R-90

Why it exists: three of his exam subjects hold 17 to 24 note files against 0 to 3 papers (measured 29 Nov), so their
practice questions can only come from his notes, and he said he will not review hundreds of drafts. So:
  * For each syllabus topic with fewer than STAND_MIN (3) questions that can stand on a sheet (accepted, counted as a
    question by roles.counts_as_question, with words, with marks or marks not printed, not flagged wrong), the topic's
    passages are found in his notes with drafts.passages (the rule R-50 uses). No passage: nothing is drafted and the
    topic counts in `no_passage`; the model never writes from what it knows instead of from his notes.
  * ONE model call a topic, for at most 3 questions (as many as the topic is short), at the lowest level 1 to 5 that no
    standing question of the topic has (levels.py has the five). The task and its checker are R-50's (question_drafts):
    an answer that brings an answer, a grade or marks of its own is refused whole. Every kept draft names the notes its
    passage came from (`draft_sources`), and a draft whose text is an existing question of the topic (case and spaces
    folded) is dropped, as is one that copies the notes (drafts.COPY_AT), which is kept on file rejected as R-50 does.
  * With the policy on, each draft is written as an ACCEPTED question on the per-subject paper "Drafts" (the paper R-52
    puts accepted drafts on) with origin "model-draft", accepted_by and status_by "policy", unchecked true and
    draft_model the model's name: "written by the model from your notes, not checked" follows from those fields alone.
    Its unit and topic are the topic's (tag_source "draft"), its level the one asked for (level_source "model",
    level_model the name, as levels.py writes a model's level; the rule of levels.py may later replace it, being the
    more certain). With the policy off, drafts are kept pending in the drafts file exactly as R-50 keeps them.
  * Marks: an evening sheet and the ledger divide by a question's marks (got of max), so a question without marks can
    stand on no sheet. A draft has none of its own, so it is given the median printed marks of the subject's questions
    at its level, else the median of the subject's printed marks, else 2 (DEFAULT_MARKS: the smallest short-answer marks
    on his papers), with marks_source "assumed" so every screen can say the marks were not printed.
  * A topic already holding pending drafts (in the drafts file, or questions R-90 sent back) is short by that many less,
    so a second run does not pile drafts on a topic he has not looked at yet.
  * Limits: one model job at a time (drafts._busy, shared with R-50; 409 when taken), `max_calls` model calls a run
    (40 unless the run says otherwise, 1 to MAX_CALLS), and `left` says how many topics with notes were not asked. The
    store is read once a call and written once a subject (one add and one acceptance write), never once a question.
"""
from __future__ import annotations

import json
from collections import Counter
from datetime import datetime
from pathlib import Path
from statistics import median
from typing import Any, Callable, Optional

from . import api, drafts, segment, settings, tag
from .blueprint import write_json_atomic
from .roles import counts_as_question
from .store import NOT_PRINTED

POLICY_FILE = "drafts-policy.json"     # beside prep.json (R-69); prep.set_policy rewrites that file whole, so not in it
STAND_MIN = 3                          # fewer standing questions than this and a topic is short (plan 9.0, 30 Nov)
PER_CALL = 3                           # at most this many questions asked of one call
DEFAULT_CALLS = 40
MAX_CALLS = 200
DEFAULT_MARKS = 2.0
LEVELS = (1, 2, 3, 4, 5)
ORIGIN = "model-draft"
BY = "policy"
COUNTS = ("topics_short", "topics_with_notes", "drafted", "accepted", "no_passage", "failed", "left", "dropped")


def _plural(n: int, one: str, many: str) -> str:
    return f"{n} {one if n == 1 else many}"


def _now() -> str:
    return datetime.now().astimezone().isoformat(timespec="seconds")


def _fold(text: Any) -> str:
    return " ".join(str(text or "").lower().split())


# ------------------------------------------------------------------ R-89
def _policy_path(store) -> Path:
    return Path(store.root) / POLICY_FILE


def policy(store) -> dict:
    """Off when the file is missing or broken: drafts stand only on his word."""
    try:
        d = json.loads(_policy_path(store).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        d = {}
    return {"drafts_stand": isinstance(d, dict) and d.get("drafts_stand") is True}


def set_policy(store, on: Any) -> dict:
    if not isinstance(on, bool):
        raise ValueError("drafts_stand is true or false.")
    with store._lock:
        write_json_atomic(_policy_path(store), {"drafts_stand": on})
    return policy(store)


# ------------------------------------------------------------------ what stands
def stands(q: dict, paper: Optional[dict]) -> bool:
    """Whether a question can stand on an evening sheet: accepted, a question (not a solution sheet's or notes' item),
    with words, with marks (or marks not printed, as tonight.can_stand takes it), and not flagged wrong by him.
    The flag is checked here because roles.counts_as_question does not yet know it (EW15 report)."""
    return (q.get("status") == "accepted" and counts_as_question(q, paper) and q.get("not_question") is not True
            and q.get("flag") != "wrong" and bool(str(q.get("text") or "").strip())
            and (q.get("marks") is not None or q.get("marks_source") == NOT_PRINTED))


def _printed(q: dict) -> bool:
    return q.get("marks") is not None and q.get("origin") != ORIGIN and q.get("marks_source") not in ("assumed", "missing")


def assumed_marks(questions: list[dict], level: Optional[int]) -> tuple[float, str]:
    """(marks, basis): the median printed marks of the subject's questions at the level, else of all its questions,
    else DEFAULT_MARKS. `basis` says which, so the reason can print it."""
    printed = [q for q in questions if q.get("status") != "rejected" and _printed(q)]
    at = [float(q["marks"]) for q in printed if q.get("level") == level]
    if at:
        return float(median(at)), f"the median printed marks of level {level}"
    if printed:
        return float(median(float(q["marks"]) for q in printed)), "the median printed marks of the subject"
    return DEFAULT_MARKS, f"{DEFAULT_MARKS:g}, no marks printed in the subject"


def _key(unit: Any, topic: Any) -> tuple:
    return unit, str(topic or "").strip().lower()


def _short_topics(subject: dict, questions: list[dict], papers: dict, on_file: list[dict]) -> list[dict]:
    """The subject's topics short of standing questions, each with what it needs: how many, at which level, and the
    texts a new draft must not repeat."""
    stand, levels, texts, waiting = Counter(), {}, {}, Counter()
    for q in questions:
        k = _key(q.get("unit"), q.get("topic"))
        if q.get("status") != "rejected":
            texts.setdefault(k, set()).add(_fold(q.get("text")))
        if stands(q, papers.get(q.get("paper_id"))):
            stand[k] += 1
            if q.get("level") in LEVELS:
                levels.setdefault(k, set()).add(q["level"])
        elif q.get("status") == "pending" and q.get("origin") == ORIGIN and q.get("flag") != "wrong":
            waiting[k] += 1                              # sent back by R-90: he has not looked at it yet
    for d in on_file:
        k = _key(d.get("unit"), d.get("topic"))
        texts.setdefault(k, set()).add(_fold(d.get("text")))
        if d.get("status") == "pending":
            waiting[k] += 1
    titles = {u.get("n"): str(u.get("title") or "") for u in subject.get("units") or []}
    out = []
    for t in tag.topics_of(subject):
        k = _key(t["unit"], t["topic"])
        if stand[k] >= STAND_MIN:
            continue
        need = min(PER_CALL, STAND_MIN - stand[k] - waiting[k])
        free = [n for n in LEVELS if n not in levels.get(k, set())]
        out.append({"unit": t["unit"], "topic": t["topic"], "unit_title": titles.get(t["unit"], ""), "standing": stand[k],
                    "need": need, "level": free[0] if free else None, "texts": texts.get(k, set())})
    return out


def _default_notes(subject: str) -> list[dict]:
    from .. import routes_ww_pyq_drafts                    # read at call time, so a test's stand-in is the one used
    return routes_ww_pyq_drafts.notes_of(subject)


# ------------------------------------------------------------------ R-91 and the step `drafts`
def fill(store, subjects: list[dict], *, apply: bool, model, notes_of: Optional[Callable[[str], list[dict]]] = None,
         max_calls: Any = DEFAULT_CALLS, busy: Callable[[], bool] = lambda: False,
         stop: Optional[Callable[[], bool]] = None, progress: Optional[Callable[[int], None]] = None,
         total: Optional[Callable[[int], None]] = None) -> dict:
    """`subjects` are subject records of the plan (the job's list, or the one the route names; a focus list of ids is
    turned into these records by the caller). `model` is a prep.Model. With apply false, or the model off (or rules
    only), no call is made and the counts say what would be asked. Raises api.Busy when another model job drafts or
    the paper desk reads."""
    if not isinstance(apply, bool):
        raise ValueError("apply is true or false.")
    if isinstance(max_calls, bool) or not isinstance(max_calls, int) or not 1 <= max_calls <= MAX_CALLS:
        raise ValueError(f"max_calls is a whole number from 1 to {MAX_CALLS}.")
    notes_of = notes_of or _default_notes
    on = policy(store)["drafts_stand"]
    model_on = model.mode != "off" and not settings.rules_only(store)
    out = {k: 0 for k in COUNTS}
    out.update(model=model.name if model_on else "", provider=model.mode, policy_on=on, asked=0, stopped=False, by_subject={},
               rules_only=settings.rules_only(store), model_on=model_on)
    papers = {p["id"]: p for p in store.list_papers()}                     # the store, read once this call
    by_subject: dict[str, list[dict]] = {}
    for q in store.list_questions():
        by_subject.setdefault(str((papers.get(q["paper_id"]) or {}).get("subject") or ""), []).append(q)
    taken = {q["id"] for qs in by_subject.values() for q in qs}
    queue = []                                         # (sid, subject, topic plan, passage, sources)
    for s in subjects:
        sid = str(s["id"]).lower()
        mine = by_subject.get(sid, [])
        short = [t for t in _short_topics(s, mine, papers, drafts.list_drafts(store, sid)) if t["need"] > 0]
        row = {"topics_short": len(short), "topics_with_notes": 0, "no_passage": 0, "drafted": 0, "accepted": 0, "failed": 0}
        out["topics_short"] += len(short)
        notes = notes_of(sid) if short else []
        for t in short:
            text, sources = drafts.passages(notes, t["topic"], t["unit_title"])
            if not text or not sources:
                row["no_passage"] += 1                 # no passage of his notes: nothing is drafted
                continue
            row["topics_with_notes"] += 1
            queue.append((sid, s, t, text, sources))
        out["no_passage"] += row["no_passage"]
        out["topics_with_notes"] += row["topics_with_notes"]
        out["by_subject"][sid] = row
    if total is not None:
        total(min(len(queue), max_calls))
    if not apply or not model_on:
        out["left"] = len(queue)
        out["would_ask"] = min(len(queue), max_calls) if model_on else 0
        return out
    if busy():
        raise api.Busy("The paper desk or OCR is reading; draft when it has finished.")
    if not drafts._busy.acquire(blocking=False):
        raise api.Busy("The model is already drafting; wait for it.")
    try:
        sent = 0
        for sid in dict.fromkeys(x[0] for x in queue):
            if out["stopped"] or sent >= max_calls:
                break
            items = [x for x in queue if x[0] == sid]
            qdicts, records = [], []
            for _, s, t, text, sources in items:
                if sent >= max_calls:
                    break
                if stop is not None and stop():
                    out["stopped"] = True
                    break
                sent += 1
                out["asked"] += 1
                r = drafts.ask_model(topic=t["topic"], count=t["need"], marks=None, text=text, provider=model.provider,
                                     provider_name=model.name, level=t["level"])
                if progress is not None:
                    progress(1)
                if r.get("status") != "ok":
                    out["by_subject"][sid]["failed"] += 1
                    out["failed"] += 1                 # the model was down or broke the shape: nothing kept
                    continue
                marks, basis = assumed_marks(by_subject.get(sid, []), t["level"])
                seen = set(t["texts"])
                for qtext in r["questions"][:t["need"]]:
                    f = _fold(qtext)
                    if f in seen:
                        out["dropped"] += 1            # an existing question of the topic, or this call's twice
                        continue
                    seen.add(f)
                    d = drafts.new_draft(subject=sid, unit=t["unit"], topic=t["topic"], text=qtext,
                                         marks=marks if on else None, sources=sources, passage=text, now=_now(),
                                         level=t["level"], model=model.name, by="fill")
                    records.append(d)
                    if d["status"] != "pending":
                        out["dropped"] += 1            # a copy of the notes: kept on file rejected, as R-50 does
                        continue
                    out["drafted"] += 1
                    out["by_subject"][sid]["drafted"] += 1
                    if on:
                        qdicts.append(_question(qtext, t, marks, basis, model.name, sources, d["id"]))
            _write(store, sid, papers, by_subject.get(sid, []), qdicts, records, taken, out)
        out["left"] = len(queue) - out["asked"]
    finally:
        drafts._busy.release()
    return out


def _question(text: str, t: dict, marks: float, basis: str, name: str, sources: list[dict], did: str) -> dict:
    # "unverified": nobody read these words; R-07 makes them verified when he types over them
    return {"kind": "question", "text": text.strip(), "text_status": "unverified", "crop": None, "page": 0, "marks": marks,
            "marks_source": "assumed", "marks_basis": basis, "type": segment.guess_type(text), "section": "",
            "choice_group": "", "co": "", "bl": None, "parts": [], "origin": ORIGIN, "source_question": "",
            "unit": t["unit"], "topic": t["topic"], "tag_source": "draft", "level": t["level"],
            "level_source": "model" if t["level"] else "none", "level_model": name if t["level"] else "",
            "unchecked": True, "draft_model": name, "draft_sources": sources, "draft_id": did, "accepted_by": BY}


def _write(store, sid: str, papers: dict, mine: list[dict], qdicts: list[dict], records: list[dict], taken: set,
           out: dict) -> None:
    """One subject's drafts: the questions in one add and one acceptance (the store takes no accepted question in an
    add), then the drafts file in one write, each accepted record naming its question. `mine` is the subject's
    questions as read at the start of the call, so the labels need no second read."""
    path = drafts._path(store, sid)
    if records and path.exists():
        # a drafts file that is there but cannot be read (locked by a sync tool, or damaged) must not be rewritten with
        # this run's records alone: drafts._load answers [] for it and every earlier record would go
        try:
            if not isinstance(json.loads(path.read_text(encoding="utf-8")), list):
                raise ValueError("not a list")
        except (OSError, ValueError):
            out["by_subject"][sid]["failed"] += len(records)
            out["failed"] += len(records)
            out["drafted"] -= sum(1 for d in records if d["status"] == "pending")
            out["by_subject"][sid]["drafted"] = 0
            return
    # his switch is read again for each subject: turned off during a run, the rest of the run keeps its drafts pending
    if qdicts and not policy(store)["drafts_stand"]:
        qdicts = []
        out["policy_on"] = False
    if qdicts:
        pid = drafts.drafts_paper(store, sid, [p for p in papers.values() if p.get("subject") == sid])
        n0 = sum(1 for q in mine if q.get("paper_id") == pid)
        for i, q in enumerate(qdicts, 1):
            q["label"] = f"d{n0 + i}"
        ids = store.add_questions(pid, qdicts, taken=taken)
        taken.update(ids)
        store.update_questions(ids, {"status": "accepted"}, BY)
        by_draft = {q["draft_id"]: qid for q, qid in zip(qdicts, ids)}
        for d in records:
            if d["id"] in by_draft:
                d.update(status="accepted", question_id=by_draft[d["id"]], accepted_by=BY)
        out["accepted"] += len(ids)
        out["by_subject"][sid]["accepted"] += len(ids)
    if records:
        with drafts._file_lock:
            rows = drafts._load(store, sid)
            drafts._save(store, sid, rows + records)


# ------------------------------------------------------------------ R-90
def standing(store) -> int:
    """How many questions the policy accepted and nobody checked still stand (R-89 says it, R-90 returns them)."""
    return sum(1 for q in store.list_questions(status="accepted")
               if q.get("accepted_by") == BY and q.get("status_by") == BY and q.get("unchecked") is True)


def unaccept(store, subject: Optional[str] = None) -> dict:
    """Every question the policy accepted goes back to pending; one he accepted himself (status_by "hand", even after
    the policy had accepted it once) is not touched."""
    if drafts._busy.locked():
        raise api.Busy("The model is drafting; stop it or wait, then return the drafts.")   # else the run accepts more after
    ids = [q["id"] for q in store.list_questions(status="accepted", subject=subject or None)
           if q.get("accepted_by") == BY and q.get("status_by") == BY and q.get("unchecked") is True]
    if ids:
        store.update_questions(ids, {"status": "pending", "accepted_by": ""}, BY)
    return {"returned": len(ids)}


# ------------------------------------------------------------------ the sentence
def reason(r: dict, apply: bool) -> str:
    """One sentence of counts. Words that forecast are never used: this restates what was counted and written."""
    s = (f"{_plural(r['topics_short'], 'topic has', 'topics have')} fewer than {STAND_MIN} questions that can stand on a "
         f"sheet; {r['topics_with_notes']} {'is' if r['topics_with_notes'] == 1 else 'are'} in your notes and "
         f"{r['no_passage']} {'is' if r['no_passage'] == 1 else 'are'} not, so nothing is drafted for "
         f"{'it' if r['no_passage'] == 1 else 'them'}.")
    if not r["model_on"]:
        s += (" Drafting is planned: rules only is on." if r["rules_only"] else " Drafting is planned: the model is off.")
        return s
    if not apply:
        return s + f" With apply, {_plural(r.get('would_ask', 0), 'topic', 'topics')} would go to the model, one call each."
    s += f" The model ({r['model']}) wrote {_plural(r['drafted'], 'question', 'questions')} from your notes"
    if r["policy_on"]:
        s += (f"; {r['accepted']} {'stands' if r['accepted'] == 1 else 'stand'} on your sheets as written by the model from "
              "your notes, not checked.")
    else:
        s += "; they wait for your review."
    if r["dropped"]:
        s += f" {_plural(r['dropped'], 'draft was', 'drafts were')} dropped as a copy of a question or of your notes."
    if r["failed"]:
        s += f" {_plural(r['failed'], 'call', 'calls')} of the model failed and kept nothing."
    if r["left"]:
        s += f" {_plural(r['left'], 'topic is', 'topics are')} left for the next run."
    return s + claude_note(r)


def claude_note(r: dict) -> str:
    """Said whenever his notes went to Claude, as R-86 says it for solution sheets."""
    if r.get("asked") and r.get("provider") == "claude":
        return (f" The text of your notes on {_plural(r['asked'], 'topic', 'topics')} left this PC for Claude "
                f"({r['model']}) and counts against your Claude usage.")
    return ""
