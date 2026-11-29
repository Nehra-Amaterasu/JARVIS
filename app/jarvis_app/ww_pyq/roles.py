"""What a paper is, and whether an item on it counts as a question (waves EW11 and EW14 W4).

    role_of(paper)                 -> "paper", "question_bank", "solution" or "notes"
    counts_as_question(q, paper)   -> bool   the one test every counted view uses

Kept apart from prep.py so that patterns.py (and anything else that counts) can use it without importing the
preparation pipeline; prep.py re-exports every name here, so `from .prep import role_of` keeps working.
"""
from __future__ import annotations

from typing import Optional

ROLES = ("paper", "question_bank", "solution", "notes")
HELD_ROLES = ("solution", "notes")              # their items are not questions he was set
SPLIT_ORIGIN = "solution"                        # a question split out of a solution sheet's item (ww_pyq/solutions.py)


def role_of(paper: Optional[dict]) -> str:
    """The paper's role; one with none on file is a paper."""
    r = (paper or {}).get("role")
    return r if r in ROLES else "paper"


def counts_as_question(q: dict, paper: Optional[dict]) -> bool:
    """Whether an item may be tagged, levelled, accepted and counted as a question set to him. An item of a solution
    sheet or of notes does not; a question split out of a solution sheet (origin "solution", R-86) does, because it is
    the question part of the item and nothing else."""
    role = role_of(paper)
    if role == "solution":
        return q.get("origin") == SPLIT_ORIGIN
    return role not in HELD_ROLES
