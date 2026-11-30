"""Papers of an earlier term are shelved, not reviewed (wave EW15 S1, R-87).

    decide(paper, manifest)              -> (shelve: bool, course name)   the rule for one paper
    shelve(store, manifest, apply)       -> {shelved, unshelved, standing, questions, by_course, unmatched, ...}

The rule, from what was measured on his store on 29 Nov: every one of his 89 papers is a Classroom file (the same
sha256), and the 47 without a subject all sit in courses of earlier terms. So a paper is shelved exactly when it has no
subject, its file is found in the Classroom manifest (assign.classroom_file: by the record's paper_id, else by sha256),
and that file's course is listed in the manifest with no subject. Nothing else shelves it:
  * a course marked `include: false` is not a reason. Three courses of this term carry `include: false` and a subject,
    and their papers must stay on the desk; the subject is what tells a course of now from one of an earlier term;
  * a paper with no match in the manifest, or whose course is not listed, is never shelved by rule;
  * a paper with a subject (by hand, by rule or by the model's suggestion he pressed) is never shelved.
A paper the rule shelved earlier and that no longer meets it (a subject was set, the course was mapped since) is
unshelved. The mark is `shelved: true` with `shelved_reason` (roles.SHELVED_REASON), `shelved_course` and
`shelved_source: "rule"`; nothing is deleted, and roles.is_shelved is the one test the counted views use.

A damaged manifest changes nothing (state fault), and so does a manifest with no file in it: a sync that has not run
yet must not unshelve 47 papers that were shelved on the last good one. The store is read once a call.
"""
from __future__ import annotations

from typing import Optional

from .assign import classroom_file
from .roles import SHELVED_REASON, counts_as_question, is_shelved
from .store import Store

SOURCE = "rule"
_CLEAR = {"shelved": False, "shelved_reason": "", "shelved_course": "", "shelved_source": ""}


def decide(paper: dict, manifest: Optional[dict]) -> tuple[bool, str]:
    """(shelve, the course's name) for one paper by the rule above."""
    if str(paper.get("subject") or "").strip() or not manifest:
        return False, ""
    rec = classroom_file(manifest, paper)
    if rec is None:
        return False, ""
    course = (manifest.get("courses") or {}).get(rec.get("course"))
    if not isinstance(course, dict) or str(course.get("subject") or "").strip():
        return False, ""
    return True, str(course.get("name") or rec.get("course") or "")


def shelve(store: Store, manifest: Optional[dict], apply: bool) -> dict:
    """R-87. With apply false it answers what it would write and writes nothing; a second apply writes nothing."""
    if not isinstance(apply, bool):
        raise ValueError("apply is true or false.")
    papers = store.list_papers()
    by_pid: dict[str, list[dict]] = {}
    for q in store.list_questions():                   # once a call: every question file read at most once
        by_pid.setdefault(q["paper_id"], []).append(q)
    out = {"shelved": 0, "unshelved": 0, "standing": 0, "questions": 0, "by_course": [], "unmatched": 0,
           "applied": apply, "papers": []}
    if manifest is None or not (manifest.get("files") or {}):
        out["no_manifest"] = manifest is None
        return out
    groups: dict[str, dict] = {}
    for p in papers:
        want, course = decide(p, manifest)
        was = p.get("shelved") is True
        by_rule = p.get("shelved_source") in (None, "", SOURCE)        # only the rule's own mark is the rule's to undo
        n = sum(1 for q in by_pid.get(p["id"], []) if counts_as_question(q, p, include_shelved=True))
        if not want and not str(p.get("subject") or "").strip() and classroom_file(manifest, p) is None:
            out["unmatched"] += 1
        change = None
        if want and not (was and p.get("shelved_course") == course and p.get("shelved_reason") == SHELVED_REASON):
            change = {"shelved": True, "shelved_reason": SHELVED_REASON, "shelved_course": course, "shelved_source": SOURCE}
            out["shelved"] += 0 if was else 1
        elif not want and was and by_rule:
            change = dict(_CLEAR)
            out["unshelved"] += 1
        if change is not None:
            out["papers"].append({"paper": p["id"], "title": p.get("title") or "", "course": course,
                                  "shelved": change["shelved"], "questions": n})
            if apply:
                store.update_paper(p["id"], change)
        stands = want or (was and not by_rule and is_shelved(p))
        if stands:
            g = groups.setdefault(course or str(p.get("shelved_course") or ""), {"course": course or str(p.get("shelved_course") or ""),
                                                                                  "papers": 0, "questions": 0})
            g["papers"] += 1
            g["questions"] += n
            out["standing"] += 1
            out["questions"] += n
    out["by_course"] = sorted(groups.values(), key=lambda g: (-g["papers"], g["course"]))
    return out
