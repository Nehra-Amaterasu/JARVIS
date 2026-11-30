"""Which subject a paper belongs to, and the counts that say how ready his store is (wave EW11 B2, R-65 and R-66).

    load_manifest()                                   -> (manifest or None, fault sentence)  the Classroom manifest, read only
    classroom_file(manifest, paper)                   -> the Classroom file record a paper came from, or None
    counts(store, subjects, manifest)                 -> R-65 {papers, without_subject, ..., by_subject, courses, shelved}
    propose(store, subjects, manifest, apply, use_model, model, limit) -> R-66 {items, counts, courses}

A paper is linked to its Classroom file by the file record's `paper_id` (written by the hand-off to the paper desk, G-13 and
the end of a sync), and failing that by the SHA-256 of the fetched original, which is the hash the desk files the paper
under. The course is that record's `course`; its subject is the course's `subject` in the manifest (G-07 sets it).

The subject rules, in order, each saying which one spoke (measured 28 Nov: rules alone find 3 of the 72 papers without one):
  course  the Classroom course its file came from, when that course is mapped to one of his subjects
  code    a subject's course code (letters and digits only, at least 4) in the title, the file name or the first questions
  name    a subject's full name, as words, in the same places; a one-word name only in the title or file name, because a
          word such as "Signals" turns up inside questions of other subjects
  model   only with use_model: the model chooses among his subject ids or "none" from the title and the first 600
          characters of the paper, and nothing else is sent
A model pick is dropped (counted in dropped_by_code, wave EW14 W3) when the paper's title or file name holds a course code
of a shape his own codes have (code_shapes: as many letters then as many digits) and every such code is foreign (none of
his subjects', or another subject's than the one picked; the picked subject's code among them keeps it); a suggestion on file is checked by the same rule on every R-66 call and, with
apply, removed (kept beside as subject_suggestion_dropped with the code that contradicted it).
Two subjects matched by the same rule is no proposal. With apply, course and code and name are written as the subject
(subject_source "rule", subject_rule naming the rule); a model pick only as subject_suggestion (with subject_suggestion_model)
for him to press. A paper that has a subject is never touched: whatever set it, he chose or kept it.

R-66 also proposes each paper's role (prep.role_by_rule: a solution or a question bank from its title and file name;
written as role with role_source "rule", never over a role on file), and records a solution's paper (`solution_of`, with
solution_of_source "rule") when exactly one paper of the same subject names the same exam in its title (prep.exam_key)
and no year on them differs. Nothing more is done with the pair in this wave. R-65 answers solutions separately: their
papers and items are in no other count, because they are answers, not questions.
"""
from __future__ import annotations

import re
from collections import Counter
from typing import Callable, Optional

from . import next as pnext
from .prep import ROLES, Model, ask, counts_as_question, exam_key, is_shelved, role_by_rule, role_of
from .store import NOT_PRINTED, Store

OPENING = 600
FIRST_QUESTIONS = 3
MIN_CODE = 4                   # a two- or three-character code ("EC") matches inside ordinary words
NOT_THIS_TERM = "not this term"
MAX_PAPERS = 200


def _norm(s: str) -> str:
    return re.sub(r"[^a-z0-9]", "", str(s or "").lower())


def _words(s: str) -> str:
    return " ".join(re.findall(r"[a-z0-9]+", str(s or "").lower()))


def load_manifest() -> tuple[Optional[dict], str]:
    """The Classroom manifest as the sync wrote it, read only. (None, sentence) when there is none or it is damaged."""
    from ..ww_gcr import sync as gsync
    try:
        m = gsync.GcrStore().manifest()
    except gsync.ManifestError as e:
        return None, str(e)
    except OSError as e:
        return None, f"The Classroom manifest could not be read ({type(e).__name__})."
    return m, ""


def _subject_ids(subjects: list[dict]) -> dict[str, dict]:
    return {str(s["id"]).lower(): s for s in subjects if s.get("id")}


def classroom_file(manifest: Optional[dict], paper: dict) -> Optional[dict]:
    if not manifest:
        return None
    files = manifest.get("files") or {}
    by_id = [r for r in files.values() if isinstance(r, dict) and r.get("paper_id") == paper["id"]]
    if by_id:
        return by_id[0]
    sha = paper.get("sha256")
    if sha:
        by_sha = [r for r in files.values() if isinstance(r, dict) and r.get("sha256") == sha]
        if by_sha:
            return by_sha[0]
    return None


def course_subject(manifest: Optional[dict], rec: Optional[dict]) -> str:
    if not manifest or not rec:
        return ""
    c = (manifest.get("courses") or {}).get(rec.get("course")) or {}
    return str(c.get("subject") or "").lower()


def _by_text(subjects: dict[str, dict], short: str, long: str) -> tuple[str, str, list[str]]:
    """(subject id, rule, every id that matched) from a code or a name; ("", "", ids) when none or more than one."""
    for rule in ("code", "name"):
        hits = []
        for sid, s in subjects.items():
            if rule == "code":
                code = _norm(s.get("code"))
                if len(code) >= MIN_CODE and (code in _norm(short) or code in _norm(long)):
                    hits.append(sid)
            else:
                name = _words(s.get("name"))
                if not name:
                    continue
                pat = re.compile(r"\b" + re.escape(name) + r"\b")
                where = f"{_words(short)} | {_words(long)}" if len(name.split()) >= 2 else _words(short)
                if pat.search(where):
                    hits.append(sid)
        if len(hits) == 1:
            return hits[0], rule, hits
        if hits:
            return "", rule, hits
    return "", "", []


def _first_text(store: Store, pid: str) -> str:
    return " ".join(str(q.get("text") or "") for q in store.list_questions(paper_id=pid)[:FIRST_QUESTIONS])


def _opening(store: Store, paper: dict) -> str:
    """The first 600 characters of the paper: its first page's text layer when the original PDF is on file, else its first
    questions. This, with the title, is all the model is shown."""
    sha = str(paper.get("sha256") or "")
    p = store.paths.originals / f"{sha}.pdf"
    if sha and re.fullmatch(r"[0-9a-f]{64}", sha) and p.is_file():
        try:
            from .ingest import read_pdf_text
            text = read_pdf_text(p.read_bytes(), 1, 1)
            if text.strip():
                return re.sub(r"\s+", " ", text).strip()[:OPENING]
        except Exception:
            pass
    return re.sub(r"\s+", " ", _first_text(store, paper["id"])).strip()[:OPENING]


# ------------------------------------------------------------------ W3 a suggestion that names another course
def code_shapes(subjects: dict[str, dict]) -> set[tuple[int, int]]:
    """The shapes of his course codes, as (letters, digits): "ABC501" is (3, 3). Only a code written as letters then
    digits gives a shape; a code-shaped token elsewhere is read only in one of these shapes, so "2023", "CIE2" or "unit5"
    are not codes unless his own codes look like them."""
    out = set()
    for s in subjects.values():
        m = re.fullmatch(r"([a-z]+)(\d+)", _norm(s.get("code")))
        if m:
            out.add((len(m.group(1)), len(m.group(2))))
    return out


def code_tokens(text: str, shapes: set[tuple[int, int]]) -> set[str]:
    """Every code-shaped token in a title or file name, normalised ("ABC-501" and "abc 501" are "abc501"). A token is
    bounded: no letter before its letters ("XABC501" is not ABC501) and no digit after its digits ("ABC5012")."""
    low = str(text or "").lower()
    out = set()
    for n_letters, n_digits in shapes:
        for m in re.finditer(rf"(?<![a-z])([a-z]{{{n_letters}}})[ _-]?(\d{{{n_digits}}})(?!\d)", low):
            out.add(m.group(1) + m.group(2))
    return out


def code_conflict(paper: dict, suggested: str, subjects: dict[str, dict]) -> str:
    """"" when the paper's title and file name name no course code, or name the suggested subject's code among others
    (the right code is there, so the pick stands: 29 Nov review); else the first code there, every one of which is
    foreign (another of his subjects, or a course of none of his). Measured 28 Nov: 3 of the 27 model suggestions on
    file put a first-year course under a fifth-semester subject, and each named its own code."""
    shapes = code_shapes(subjects)
    if not shapes:
        return ""
    owner = {_norm(s.get("code")): sid for sid, s in subjects.items() if _norm(s.get("code"))}
    toks = sorted(code_tokens(f"{paper.get('title') or ''} {paper.get('filename') or ''}", shapes))
    if not toks or any(owner.get(t) == suggested for t in toks):
        return ""
    return toks[0]


# ------------------------------------------------------------------ R-65
def counts(store: Store, subjects: list[dict], manifest: Optional[dict], fault: str = "") -> dict:
    """One read of the papers and one of the questions a call: it read each paper's file several times before (W5)."""
    names = {sid: str(s.get("name") or sid) for sid, s in _subject_ids(subjects).items()}
    every = store.list_papers()
    by_pid: dict[str, list[dict]] = {}
    for q in store.list_questions():
        by_pid.setdefault(q["paper_id"], []).append(q)
    # a shelved paper (R-87, a course of an earlier term) is in no count below, only in `shelved` (wave EW15 S1)
    shelf = [p for p in every if is_shelved(p)]
    shelved = {"papers": len(shelf), "questions": sum(1 for p in shelf for q in by_pid.get(p["id"], [])
                                                      if counts_as_question(q, p, include_shelved=True))}
    every = [p for p in every if not is_shelved(p)]
    sols = [p for p in every if role_of(p) == "solution"]
    papers = [p for p in every if role_of(p) != "solution"]
    # what counts as a question: every item of a paper, and of a solution sheet only the questions split out of it (R-86)
    split = {p["id"]: [q for q in by_pid.get(p["id"], []) if q.get("origin") == "solution"] for p in sols}
    counted = {p["id"]: by_pid.get(p["id"], []) for p in papers} | split
    by: dict[str, dict] = {}
    blank = {"papers": 0, "questions": 0, "pending": 0, "accepted": 0, "with_marks": 0, "tagged": 0, "sheet_ready_topics": 0}

    def add(row: dict, qs: list[dict]) -> None:
        for q in qs:
            row["questions"] += 1
            row["pending"] += q.get("status") == "pending"
            row["accepted"] += q.get("status") == "accepted"
            row["with_marks"] += q.get("marks") is not None
            row["tagged"] += q.get("unit") is not None and bool(str(q.get("topic") or "").strip())

    for sid in names:
        by[sid] = {"subject": sid, "name": names[sid], **blank}
    total = {k: 0 for k in blank}
    for p in every:
        sid = str(p.get("subject") or "")
        if not sid:
            if role_of(p) != "solution" or split[p["id"]]:
                add(total, counted[p["id"]])
            continue
        if role_of(p) == "solution" and not split[p["id"]]:
            continue
        row = by.setdefault(sid, {"subject": sid, "name": names.get(sid, sid), **blank})
        row["papers"] += role_of(p) != "solution"          # a solution sheet is not a paper, even with questions split out
        add(row, counted[p["id"]])
    papers_of = {}
    for p in every:
        papers_of.setdefault(str(p.get("subject") or ""), []).append(p["id"])
    for sid, row in by.items():
        # a topic can stand on an evening sheet when it has 3 accepted questions with text and marks (next.MIN_QUESTIONS);
        # the same rows store.bank_for gives, counted from the read above
        per = Counter((q["unit"], q["topic"]) for pid in papers_of.get(sid, []) for q in by_pid.get(pid, [])
                      if q.get("status") == "accepted" and str(q.get("text") or "").strip() and q.get("marks") is not None
                      and q.get("unit") is not None and q.get("topic"))
        row["sheet_ready_topics"] = sum(1 for n in per.values() if n >= pnext.MIN_QUESTIONS)
        for k in blank:
            total[k] += row[k] if k != "papers" else 0
    total["papers"] = len(papers)
    loose = [p for p in papers if not p.get("subject")]
    banks = [p for p in papers if role_of(p) == "question_bank"]
    kept = [q for qs in counted.values() for q in qs if q.get("status") != "rejected"]
    from_sol = [q for qs in split.values() for q in qs]
    extra = {
        "solutions": {"papers": len(sols),
                      "items": sum(1 for p in sols for q in by_pid.get(p["id"], []) if q.get("origin") != "solution"),
                      "paired": sum(1 for p in sols if p.get("solution_of"))},
        "question_banks": len(banks),
        "not_questions": sum(1 for q in kept if q.get("not_question") is True),
        # questions of a bank that print no marks: accepted ones say "not printed", the rest are still pending
        "marks_not_printed": sum(1 for p in banks for q in by_pid.get(p["id"], [])
                                 if q.get("marks") is None and q.get("status") != "rejected"),
        "accepted_unmarked": sum(1 for q in kept if q.get("status") == "accepted" and q.get("marks_source") == NOT_PRINTED),
        # questions split out of solution sheets (R-86), so the Prepare screen can say how many came this way
        "from_solutions": len(from_sol),
        "from_solutions_accepted": sum(1 for q in from_sol if q.get("status") == "accepted"),
        # split before its sheet was paired with a paper on file: the same question may now stand twice. Nothing is
        # deleted (R-86 no longer splits a paired sheet); the count lets a screen show the overlap
        "split_and_paired": sum(len(split[p["id"]]) for p in sols
                                if p.get("solution_of") and p["solution_of"] in {x["id"] for x in every})}
    if manifest is None:
        courses = {"mapped": None, "unmapped": None, "state": "fault" if fault else "waiting",
                   "reason": fault or "No Classroom sync on file."}
    else:
        cs = manifest.get("courses") or {}
        mapped = sum(1 for c in cs.values() if isinstance(c, dict) and c.get("subject"))
        courses = {"mapped": mapped, "unmapped": len(cs) - mapped, "state": "live", "reason": ""}
    return {**total, "without_subject": len(loose), "by_subject": sorted(by.values(), key=lambda r: r["subject"]),
            "courses": courses, "shelved": shelved, **extra}


# ------------------------------------------------------------------ R-66
def _course_rows(subjects: dict[str, dict], manifest: Optional[dict]) -> list[dict]:
    out = []
    for cid, c in sorted(((manifest or {}).get("courses") or {}).items()):
        if not isinstance(c, dict) or c.get("subject"):
            continue
        title = " ".join(str(c.get(k) or "") for k in ("name", "section"))
        sid, rule, hits = _by_text(subjects, title, "")
        out.append({"id": cid, "name": str(c.get("name") or ""), "suggestion": sid or NOT_THIS_TERM, "rule": rule if sid else "",
                    "matched": hits if not sid else []})
    return out


def _roles(store: Store, apply: bool) -> list[dict]:
    """A role for each paper with none on file, when the rule finds one. A role on file (his, or the rule's of an earlier
    call) stands."""
    out = []
    for p in store.list_papers():
        if p.get("role") in ROLES:
            continue
        r = role_by_rule(p.get("title"), p.get("filename"))
        if not r:
            continue
        row = {"paper": p["id"], "title": p.get("title") or "", "role": r, "written": False}
        if apply and store.get_paper(p["id"]).get("role") not in ROLES:       # he may have chosen one while this ran
            store.update_paper(p["id"], {"role": r, "role_source": "rule"})
            row["written"] = True
        out.append(row)
    return out


def _pairs(store: Store, proposed: dict[str, str], apply: bool) -> list[dict]:
    """A solution and the one paper of its subject that names the same exam in its title. With apply false the subjects
    and roles this call would write count as written, so the answer says what apply would do."""
    papers = store.list_papers()

    def subj(p):
        return str(p.get("subject") or proposed.get(p["id"], ""))

    def role(p):
        return role_of(p) if p.get("role") in ROLES else (role_by_rule(p.get("title"), p.get("filename")) or "paper")

    out = []
    for s in papers:
        if role(s) != "solution" or s.get("solution_of") or not subj(s):
            continue
        key = exam_key(s.get("title"))
        if not key:
            continue
        match = [p for p in papers if p["id"] != s["id"] and role(p) == "paper" and subj(p) == subj(s)
                 and exam_key(p.get("title")) == key
                 and (p.get("year") is None or s.get("year") is None or p.get("year") == s.get("year"))]
        if len(match) != 1:
            continue                                     # none, or two papers of that exam: not guessed
        row = {"solution": s["id"], "paper": match[0]["id"], "exam": key, "written": False}
        if apply and not store.get_paper(s["id"]).get("solution_of"):
            store.update_paper(s["id"], {"solution_of": match[0]["id"], "solution_of_source": "rule"})
            row["written"] = True
        out.append(row)
    return out


def propose(store: Store, subjects: list[dict], manifest: Optional[dict], *, apply: bool, use_model: bool, model: Model,
            limit: int = MAX_PAPERS, stop: Optional[Callable[[], bool]] = None,
            progress: Optional[Callable[[int], None]] = None) -> dict:
    """R-66. `stop` (the job's R-74) is looked at before each paper without a subject, `progress` told after each."""
    if not isinstance(apply, bool) or not isinstance(use_model, bool):
        raise ValueError("Apply and use_model are true or false.")
    if isinstance(limit, bool) or not isinstance(limit, int) or not 1 <= limit <= MAX_PAPERS:
        raise ValueError(f"The limit is between 1 and {MAX_PAPERS}.")
    subs = _subject_ids(subjects)
    listing = "\n".join(f"{sid}: {s.get('name') or sid}" for sid, s in subs.items())
    tally = Counter()
    items = []
    asked = 0
    stopped = False
    roles = _roles(store, apply)
    for p in store.list_papers():
        if p.get("subject"):
            tally["has_subject"] += 1
            continue
        if stop is not None and stop():
            stopped = True
            break
        item = {"paper": p["id"], "title": p.get("title") or "", "subject": "", "rule": "", "written": "", "reason": ""}
        sid = course_subject(manifest, classroom_file(manifest, p))
        rule = "course" if sid in subs else ""
        if not rule:
            sid, rule, hits = _by_text(subs, f"{p.get('title') or ''} {p.get('filename') or ''}", _first_text(store, p["id"]))
            if hits and not sid:
                item["reason"] = f"The {rule} of more than one subject is on it ({', '.join(hits)}); left for you."
                rule = ""
        kept = str(p.get("subject_suggestion") or "")
        stale = ""
        tok = code_conflict(p, kept, subs) if kept else ""
        if tok:
            # a suggestion on file that the paper's own course code contradicts (W3): removed with apply, and the same
            # model is not asked again, because it would be shown the same title and opening
            stale, kept = kept, ""
            tally["dropped_by_code"] += 1
            item["dropped_by_code"] = {"subject": stale, "code": tok}
            item["reason"] = f"The suggestion {stale} was dropped: the paper names the course {tok.upper()}, not {stale}'s."
            if apply:
                store.update_paper(p["id"], {"subject_suggestion": "", "subject_suggestion_model": "",
                                             "subject_suggestion_dropped": stale, "subject_suggestion_dropped_code": tok})
                item["written"] = "suggestion removed"
        if not sid and use_model and model.mode != "off" and kept in subs and p.get("subject_suggestion_model") == model.name:
            sid, rule = kept, "model"                    # this model was asked before: its pick is on file, not asked twice
        elif stale and p.get("subject_suggestion_model") == model.name:
            pass
        elif not sid and is_shelved(p):
            # a paper of a course of an earlier term (R-87): the rules above still run, so one that names a subject's own
            # code comes back with it, but the model is not asked: 47 such papers were 47 calls on his store (29 Nov)
            tally["shelved"] += 1
            item["reason"] = "Shelved: a course of an earlier term; the model is not asked about it."
        elif not sid and use_model and model.mode != "off" and asked < limit and subs:
            asked += 1
            ans = ask("subject_pick", {"title": str(p.get("title") or "")[:200], "opening": _opening(store, p),
                                       "subjects": listing, "subject_ids": ",".join(subs)}, model)
            if ans is None:
                tally["model_failed"] += 1
                item["reason"] = "The model did not answer in the shape asked; nothing changed."
            elif ans["subject"] == "none":
                item["reason"] = "The model found none of your subjects in it."
            elif not ans["subject"]:
                tally["model_dropped"] += 1
                item["reason"] = "The model named a subject that is not one of yours; dropped."
            else:
                tok = code_conflict(p, ans["subject"], subs)
                if tok:
                    if not stale:                        # one paper counts once, however many picks were dropped
                        tally["dropped_by_code"] += 1
                    item["dropped_by_code"] = {"subject": ans["subject"], "code": tok}
                    item["reason"] = (f"The model ({model.name}) suggested {ans['subject']}; dropped, because the paper names "
                                      f"the course {tok.upper()}, not {ans['subject']}'s.")
                else:
                    sid, rule = ans["subject"], "model"
        if sid and rule:
            item.update(subject=sid, rule=rule)
            tally[rule] += 1
            if rule == "model":
                item["reason"] = f"The model ({model.name}) suggests {sid}; it waits for your press."
                if apply and (p.get("subject_suggestion") != sid or p.get("subject_suggestion_model") != model.name):
                    store.update_paper(p["id"], {"subject_suggestion": sid, "subject_suggestion_model": model.name})
                if apply:
                    item["written"] = "suggestion"
            else:
                item["reason"] = {"course": "Its Classroom course is mapped to this subject.",
                                  "code": "The subject's course code is on it.", "name": "The subject's name is on it."}[rule]
                if apply:
                    fresh = store.get_paper(p["id"])
                    if not fresh.get("subject"):         # he may have chosen one while this ran
                        store.update_paper(p["id"], {"subject": sid, "subject_source": "rule", "subject_rule": rule})
                        item["written"] = "subject"
        else:
            tally["none"] += 1
            item["reason"] = item["reason"] or "No rule found a subject."
        items.append(item)
        if progress is not None:
            progress(1)
    proposed = {it["paper"]: it["subject"] for it in items if it["subject"] and it["rule"] in ("course", "code", "name")}
    return {"items": items, "counts": {k: tally.get(k, 0) for k in ("course", "code", "name", "model", "none", "has_subject",
                                                                      "model_failed", "model_dropped", "dropped_by_code",
                                                                      "shelved")},
            "asked": asked, "courses": _course_rows(subs, manifest), "roles": roles,
            "role_counts": {r: sum(1 for x in roles if x["role"] == r) for r in ("question_bank", "solution")},
            "pairs": _pairs(store, proposed, apply), "stopped": stopped}
