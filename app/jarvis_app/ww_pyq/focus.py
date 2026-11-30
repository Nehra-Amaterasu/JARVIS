"""His subjects for now (wave EW15 S2, R-88): the ones the evening sheet and the preparation run work for.

    load(store)                      -> {"subjects": [id], "order": "date", "set_by": "you" | "default", "updated": str}
    save(store, subjects, known, order="date") -> the stored focus
    active(store, known)             -> [id]   the focus subjects that are still his, in his order; [] means all

Why it exists: on 29 Nov he said the subjects that matter now are his three backlog subjects and five of this term's,
not all nine, and the sheet had been taking whichever paper came first on the date sheet. Empty means every subject
with a paper ahead, as before. `order` is "date" only: among the focus subjects the sheet takes the paper nearest in
date; no other order is offered yet, so no other is accepted.

The file is pyq/focus.json beside settings.json and prep.json, written through a temporary file and a replace. A file
that does not parse reads as no focus (all subjects), never as a focus nobody chose. An id that is no longer one of his
subjects (the plan changed) is dropped when read through `active`, and kept on file until he saves again.
"""
from __future__ import annotations

import json
import threading
from pathlib import Path
from typing import Any

from .blueprint import write_json_atomic

FILE = "focus.json"
ORDERS = ("date",)
MAX_SUBJECTS = 50                # he has nine; fifty is room, not a tuned number
_LOCK = threading.Lock()


def _path(store) -> Path:
    return Path(store.root) / FILE


def load(store) -> dict:
    try:
        d = json.loads(_path(store).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        d = None
    if not isinstance(d, dict) or not isinstance(d.get("subjects"), list):
        return {"subjects": [], "order": "date", "set_by": "default", "updated": ""}
    subs = [s for s in d["subjects"] if isinstance(s, str) and s]
    return {"subjects": list(dict.fromkeys(subs))[:MAX_SUBJECTS], "order": "date",
            "set_by": "you" if d.get("set_by") == "you" else "default", "updated": str(d.get("updated") or "")}


def save(store, subjects: Any, known: list[str], order: Any = "date") -> dict:
    """Checked whole before anything is written: a list of his subject ids (any case), each once."""
    from datetime import datetime
    if order not in ORDERS:
        raise ValueError("The order is \"date\": the nearest paper first.")
    if not isinstance(subjects, list) or len(subjects) > MAX_SUBJECTS or not all(isinstance(s, str) for s in subjects):
        raise ValueError(f"Give the focus as a list of up to {MAX_SUBJECTS} of your subject ids, or [] for all.")
    mine = {k.lower() for k in known}
    want = list(dict.fromkeys(s.strip().lower() for s in subjects))
    bad = [s for s in want if s not in mine]
    if bad:
        raise ValueError(f"Not one of your subjects: {bad[0][:40]}.")
    with _LOCK:
        write_json_atomic(_path(store), {"subjects": want, "order": order, "set_by": "you",
                                         "updated": datetime.now().isoformat(timespec="seconds")})
    return load(store)


def active(store, known: list[str]) -> list[str]:
    mine = {k.lower() for k in known}
    return [s for s in load(store)["subjects"] if s in mine]
