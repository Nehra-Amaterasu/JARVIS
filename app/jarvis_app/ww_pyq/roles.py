"""What a paper is, and whether an item on it counts as a question (waves EW11, EW14 W4 and EW15 S1).

    role_of(paper)                 -> "paper", "question_bank", "solution" or "notes"
    is_shelved(paper)              -> bool   a paper of a course of an earlier term, left out of every counted view
    counts_as_question(q, paper)   -> bool   the one test every counted view uses

Kept apart from prep.py so that patterns.py (and anything else that counts) can use it without importing the
preparation pipeline; prep.py re-exports every name here, so `from .prep import role_of` keeps working.
"""
from __future__ import annotations

from typing import Optional

ROLES = ("paper", "question_bank", "solution", "notes")
HELD_ROLES = ("solution", "notes")              # their items are not questions he was set
SPLIT_ORIGIN = "solution"                        # a question split out of a solution sheet's item (ww_pyq/solutions.py)
SHELVED_REASON = "a course of an earlier term"   # the one reason the rule shelves a paper (R-87, ww_pyq/shelve.py)


def role_of(paper: Optional[dict]) -> str:
    """The paper's role; one with none on file is a paper."""
    r = (paper or {}).get("role")
    return r if r in ROLES else "paper"


def is_shelved(paper: Optional[dict]) -> bool:
    """Whether a paper is shelved: marked so (R-87 writes it from the Classroom course of its file) and without a subject.
    A subject from any source wins over the mark, so a subject set by hand or by rule brings the paper back at once,
    before the next R-87 call clears the mark (measured 29 Nov: all 47 of his 89 papers without a subject sat in
    courses of earlier terms)."""
    p = paper or {}
    return p.get("shelved") is True and not str(p.get("subject") or "").strip()


def counts_as_question(q: dict, paper: Optional[dict], include_shelved: bool = False) -> bool:
    """Whether an item may be tagged, levelled, accepted and counted as a question set to him. An item of a solution
    sheet or of notes does not; a question split out of a solution sheet (origin "solution", R-86) does, because it is
    the question part of the item and nothing else. An item of a shelved paper does not, unless the caller counts the
    shelved ones on purpose (R-65's `shelved` count, R-87's by_course)."""
    if q.get("flag") == "wrong":                     # he said a drafted question is wrong (R-07): off every counted view
        return False
    if not include_shelved and is_shelved(paper):
        return False
    role = role_of(paper)
    if role == "solution":
        return q.get("origin") == SPLIT_ORIGIN
    return role not in HELD_ROLES
