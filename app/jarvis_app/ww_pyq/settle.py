"""The desk settled by rule, so he reviews no list (wave EW16 S1; R-92 and R-93 in routes_ww_pyq_prep.py).

On 30 Nov he wrote that he will not review what the reader pulled, that the questions holding his progress should
simply be set aside, and that an accept changed nothing on his screen. On a copy of his store that day 387 questions
waited: 79 lacked only their marks, 119 lacked a unit and topic, and 189 were not questions a paper set (91 items of
solution sheets, 54 of 40 characters or fewer, 40 with no asking, 4 slides). One question without marks in a batch
made R-07 refuse the whole batch ("Give its marks first."), which is the accept that changed nothing.

The rule, on every waiting question a paper or a solution sheet holds (a draft from his notes is the drafts switch's,
R-89, and is not touched here):

    the rule of R-70 would take it          -> accepted, as R-70 does
    it lacks only its marks                 -> accepted with marks_source "not read" (store.NOT_READ); he gives out_of
                                               when he marks it, as for a bank's question
    it lacks a unit and topic, or a subject -> left waiting for the step that gives one (tags, subjects), not for him
    anything else                           -> set aside: status rejected, `set_aside` the reason in R-06's words

Every write is by "rule" and carries `settled` ("taken" or "aside"), so R-93 returns exactly these to waiting and
leaves whatever he has touched since (status_by "hand"). A question set aside earlier that the rule would take now
(its paper got a subject, a role, a new reading) is taken on the next run. Nothing is deleted.
"""
from __future__ import annotations

from collections import Counter
from typing import Optional

from .prep import why_not_trusted
from .roles import is_shelved, role_of
from .store import NOT_PRINTED, NOT_READ, Store

NO_MARKS = "no marks"
WAITS = ("no unit and topic", "no subject")       # another step's work, never his
ORIGINS = ("paper", "solution")                   # a model's draft or a made variant has a desk and a switch of its own


UNTAGGED = ("wait", "settle")
NO_TOPIC = "no unit and topic"


def _plan(store: Store, sid: Optional[str], untagged: str = "wait") -> dict:
    papers = {p["id"]: p for p in store.list_papers(sid) if not is_shelved(p)}
    take, unprinted, unread, back, waits, aside = [], [], [], 0, Counter(), {}
    unit_only = 0
    for q in store.list_questions():
        paper = papers.get(q.get("paper_id"))
        if paper is None or q.get("origin", "paper") not in ORIGINS:
            continue
        was_aside = q.get("status") == "rejected" and q.get("status_by") == "rule" and q.get("settled") == "aside"
        if q.get("status") != "pending" and not was_aside:
            continue
        why = why_not_trusted({**q, "status": "pending"}, paper)
        # after the tagging step has had its turn (untagged "settle"): on his store 118 questions still waited on
        # 1 Dec, the model placed 1 of them, and 47 knew their unit (40 of one unit's question bank). A question that
        # knows its unit is taken as a question of that unit, its topic left empty; one that knows neither is set aside
        if why == NO_TOPIC and untagged == "settle" and not was_aside:
            if q.get("unit") is None:
                aside.setdefault(NO_TOPIC, []).append(q["id"])
                continue
            unit_only += 1
            why = NO_MARKS if q.get("marks") is None and role_of(paper) != "question_bank" else ""
        if why in ("", NO_MARKS):
            back += was_aside
            if q.get("marks") is not None:
                take.append(q["id"])
            else:                                 # a bank prints none; a paper printed them and the reader missed them
                (unread if why == NO_MARKS else unprinted).append(q["id"])
        elif was_aside:
            continue                              # still not a question: it stays where the rule put it
        elif why in WAITS:
            waits[why] += 1
        else:
            aside.setdefault(why, []).append(q["id"])
    return {"take": take, "unprinted": unprinted, "unread": unread, "back": back, "waits": dict(waits), "aside": aside,
            "unit_only": unit_only}


def settle(store: Store, sid: Optional[str] = None, apply: bool = False, untagged: str = "wait") -> dict:
    """R-92. With apply false it answers what it would do and writes nothing. `untagged` "settle" also settles what
    still has no topic (after the tagging step ran): a unit alone is enough to take it, neither sets it aside."""
    if untagged not in UNTAGGED:
        raise ValueError("untagged is wait or settle.")
    with store._lock:
        p = _plan(store, sid, untagged)
        if apply:
            taken = {"status": "accepted", "accepted_by": "rule", "settled": "taken", "set_aside": ""}
            if p["take"]:
                store.update_questions(p["take"], taken, "rule")
            if p["unprinted"]:
                store.update_questions(p["unprinted"], {"marks_source": NOT_PRINTED, **taken}, "rule")
            if p["unread"]:
                store.update_questions(p["unread"], {"marks_source": NOT_READ, **taken}, "rule")
            for why, ids in p["aside"].items():
                store.update_questions(ids, {"status": "rejected", "settled": "aside", "set_aside": why}, "rule")
    return {"taken": len(p["take"]) + len(p["unprinted"]) + len(p["unread"]), "marks_not_read": len(p["unread"]),
            "marks_not_printed": len(p["unprinted"]), "brought_back": p["back"], "unit_only": p["unit_only"],
            "aside": {why: len(ids) for why, ids in p["aside"].items()}, "waits": p["waits"], "applied": bool(apply)}


def undo(store: Store, sid: Optional[str] = None) -> dict:
    """R-93: everything the rule settled and he has not touched since goes back to waiting."""
    with store._lock:
        papers = {p["id"] for p in store.list_papers(sid)}
        ids, unread = [], []
        for q in store.list_questions():
            if q.get("paper_id") not in papers or q.get("settled") not in ("taken", "aside") or q.get("status_by") != "rule":
                continue
            # the store clears `settled` on any hand write; these marks also catch a write made by a build of the app
            # older than that rule, which is what runs on his PC until he restarts it
            if "hand" in (q.get("marks_source"), q.get("tag_source"), q.get("level_source"), q.get("flag_by")):
                continue
            (unread if q.get("marks_source") == NOT_READ else ids).append(q["id"])
        back = {"status": "pending", "accepted_by": "", "settled": "", "set_aside": ""}
        if ids:
            store.update_questions(ids, back, "rule")
        if unread:
            store.update_questions(unread, {**back, "marks_source": "missing"}, "rule")
    return {"returned": len(ids) + len(unread)}


def sentence(r: dict) -> str:
    """One sentence for the screen, from the counts alone."""
    did = r.get("applied")
    aside = r.get("aside") or {}
    n_aside, n_waits = sum(aside.values()), sum((r.get("waits") or {}).values())
    parts = [f"{'Took' if did else 'Would take'} {r['taken']} question{'' if r['taken'] == 1 else 's'} by rule"]
    notes = []
    if r.get("marks_not_read"):
        notes.append(f"{r['marks_not_read']} with marks not read from the paper")
    if r.get("marks_not_printed"):
        notes.append(f"{r['marks_not_printed']} with marks not printed")
    if r.get("brought_back"):
        notes.append(f"{r['brought_back']} brought back from set aside")
    if r.get("unit_only"):
        notes.append(f"{r['unit_only']} with a unit and no topic, kept as questions of the unit")
    if notes:
        parts[0] += " (" + ", ".join(notes) + ")"
    if n_aside:
        why = ", ".join(f"{n} {k}" for k, n in sorted(aside.items(), key=lambda kv: -kv[1]))
        parts.append(f"{'set' if did else 'would set'} {n_aside} aside as not a question to practise ({why})")
    text = " and ".join(parts) + "."
    if n_waits:
        text += f" {n_waits} wait for a unit and topic or a subject from the preparation steps, none for you."
    else:
        text += " Nothing waits for you."
    return text + (" Undo returns all of it to waiting." if did and (r["taken"] or n_aside) else "")
