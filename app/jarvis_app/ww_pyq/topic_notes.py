"""A revision note and model answers for each syllabus topic, written by the model (wave EW16 S4; routes R-96 to R-99).

    policy(store) / set_policy(store, on)        -> {"without_passage": bool}   R-99, off unless he turns it on
    slots_of(store)                               -> (slots, source)   the paper's slots, from pattern.json or his 30 Nov words
    check(data, slots, context)                   -> (record fields, dropped) or None   what the model sent, kept or refused
    make(store, subject, apply, model, ...)       -> dict   R-96
    items(store, subject, unit, key)              -> (records in syllabus order, readable)   R-97
    update(store, subject, key, changes)          -> record   R-98
    label(record)                                 -> the words every screen prints beside a note

Why it exists: he reads a note the night before a paper, and he said (30 Nov) he wants more than 50 of 70 in each of nine
papers while every reason to delay is taken away. A paper sets, in each of its 5 units, one 2-, one 5- and one 7-mark
question. So for each topic the model writes, in ONE call: a note laid out as an exam answer (definition, points in
order, formula or derivation steps, a "Draw:" line, a "Common slip:" line; at most 300 words, so it reads inside the 25
minutes he gives one task), one practice question with a model answer for each slot of the paper, one "Can ..." sentence
a skill-tree node can carry, and two phrases to search a diagram with.
  * The note rests on the passages of his notes that name the topic (drafts.passages, the rule R-50 and R-91 use, cut to
    drafts.MAX_PASSAGE characters). A topic his notes do not name gets a note only while R-99's switch `without_passage`
    is on; its record says basis "the model alone" and every answer that shows it prints MODEL_ALONE. Off, the topic is
    counted in `no_passage` and skipped.
  * What comes back is checked here (the shared ww_counsel table of tasks is not grown, because tests pin its last task):
    the note must be words, 300 words at most, with no forecast word; each practice item must carry one slot's marks, a
    question, and an answer sized to the marks; a 7-mark answer (any slot of 6 or more marks, the nearest-slot rule of
    R-94) must split its marks beside its steps and the split must add up; a numerical must show its steps. An item that
    does not fit is dropped and counted; a note that does not fit fails the whole call, which writes nothing.
  * Every record says who wrote it: origin "model-note", the model's name, unchecked true until he types his own words,
    flag null until he flags it "wrong". The passages are named by the note files they came from, never copied.
  * The file is notes/<subject>.json under the question store, {"topics": {key: record}}. Each written topic is merged into
    the file read again under a lock, so his edit through R-98 during a run is not overwritten; a file that is there but
    cannot be read is never rewritten (every earlier note would go), and the run says so and writes nothing.
  * One model job at a time: drafts._busy, the lock R-50 and R-91 hold (409 when taken).
"""
from __future__ import annotations

import json
import re
import threading
import unicodedata
from datetime import datetime
from pathlib import Path
from typing import Any, Callable, Optional
from urllib.parse import urlparse

from .. import ww_counsel
from . import api, drafts, settings, tag
from .blueprint import write_json_atomic

TASK = "topic_note"                     # prompts/topic_note.md
POLICY_FILE = "notes-policy.json"       # beside drafts-policy.json; prep.set_policy rewrites prep.json whole, so not in it
PATTERN_FILE = "pattern.json"           # written by R-95 (S2); read here only, and defensively
NOTES_DIR = "notes"
ORIGIN = "model-note"
YOUR_NOTES = "your notes"
MODEL_ALONE_BASIS = "the model alone"
MODEL_ALONE = "written by the model, not from your notes"
FROM_NOTES = "written by the model from your notes, not checked"
EDITED = "written by the model from your notes, then edited by you"
EDITED_ALONE = "written by the model, not from your notes, then edited by you"
DEFAULT_CALLS = 8                       # one press must finish while he waits: 8 calls of a 4B model take about 4 minutes
MAX_CALLS = 60                          # nine papers x 5 units, about 60 topics left in the largest subject on file
MAX_NOTE_WORDS = 300                    # read in a few minutes, well inside the 25-minute task he set himself
MAX_OWN_NOTE = 6000                     # characters of his own words a PATCH takes
MAX_LINKS = 8
MAX_LINK_TITLE = 120
MAX_SEARCH = 2
# his words of 30 Nov, the default R-95 keeps: each of 5 units sets a 2, a 5 and a 7, with a choice on the 5 and the 7
DEFAULT_SLOTS = [{"marks": 2, "per_unit": 1, "choice": False}, {"marks": 5, "per_unit": 1, "choice": True},
                 {"marks": 7, "per_unit": 1, "choice": True}]
COUNTS = ("topics", "have_note", "without_note", "with_passage", "no_passage", "would_ask", "asked", "written",
          "from_notes", "model_alone", "failed", "dropped", "left")
_SUBJECT = re.compile(r"^[a-z0-9][a-z0-9_-]{0,59}$")
# A forecast is never the model's to make: these words and phrases are refused in anything it writes, unless the single
# word is the subject matter itself (it stands in the topic, the unit's title, the subject's name or his passages:
# "expected value" in a probability paper).
_FORECAST = re.compile(r"\b(?:important\w*|likel\w*|expected|probab\w*|chances?|forecast\w*|predict\w*|on track|"
                       r"will be asked|will (?:come|appear)|sure to (?:come|appear)|frequently asked|most asked|"
                       r"repeatedly asked)\b", re.I)
_SPLIT = re.compile(r"[\(\[]\s*(\d+(?:\.\d+)?)\s*(?:m|marks?)?\s*[\)\]]", re.I)
_file_lock = threading.Lock()


class Unreadable(RuntimeError):
    """The subject's notes file is there but cannot be read: nothing is written over it."""


def _plural(n: int, one: str, many: str) -> str:
    return f"{n} {one if n == 1 else many}"


def _now() -> str:
    return datetime.now().astimezone().isoformat(timespec="seconds")


def _plain(text: str) -> str:
    # NFKC folds full-width letters, so "ｉｍｐｏｒｔａｎｔ" cannot pass the word check
    return unicodedata.normalize("NFKC", str(text))


# ------------------------------------------------------------------ R-99
def _policy_path(store) -> Path:
    return Path(store.root) / POLICY_FILE


def policy(store) -> dict:
    """Off when the file is missing or broken: a note from the model alone is written only on his word."""
    try:
        d = json.loads(_policy_path(store).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        d = {}
    return {"without_passage": isinstance(d, dict) and d.get("without_passage") is True}


def set_policy(store, on: Any) -> dict:
    if not isinstance(on, bool):
        raise ValueError("without_passage is true or false.")
    with store._lock:
        write_json_atomic(_policy_path(store), {"without_passage": on})
    return policy(store)


# ------------------------------------------------------------------ the paper's slots
def slots_of(store) -> tuple[list[dict], str]:
    """The slots of pattern.json when it is there and in shape, else his words of 30 Nov. Another part writes that file,
    so anything odd in it falls back to the default rather than failing a run."""
    try:
        d = json.loads((Path(store.root) / PATTERN_FILE).read_text(encoding="utf-8"))
        rows = d.get("slots") if isinstance(d, dict) else None
        out = []
        for s in rows or []:
            m = s.get("marks") if isinstance(s, dict) else None
            if isinstance(m, bool) or not isinstance(m, (int, float)) or not 0 < m <= 70:
                raise ValueError("a slot without marks")
            out.append({"marks": float(m) if m % 1 else int(m), "per_unit": s.get("per_unit", 1),
                        "choice": s.get("choice") is True})
        out = list({s["marks"]: s for s in out}.values())        # one practice item a slot's marks
        if out:
            return sorted(out, key=lambda s: s["marks"]), "your description of the paper"
    except (OSError, ValueError, AttributeError, TypeError):
        pass
    return [dict(s) for s in DEFAULT_SLOTS], "your words of 30 Nov"


def _slots_text(slots: list[dict]) -> str:
    return "; ".join(f"{s['marks']:g} marks" + (", with a choice" if s.get("choice") else "") for s in slots)


# ------------------------------------------------------------------ the check
def _forecast(text: str, context: str) -> bool:
    for m in _FORECAST.finditer(_plain(text)):
        w = m.group(0).lower()
        if " " in w or not re.search(r"\b" + re.escape(w) + r"\b", context):
            return True
    return False


def _words(text: str) -> int:
    return len(str(text).split())


def _answer_bounds(marks: float) -> tuple[int, int]:
    """Words an answer of these marks may hold: 2 marks is two or three lines, 5 about five points, 7 a full answer.
    Wide on purpose: a numerical's working runs long in words, and a short answer that is right should not be dropped."""
    if marks <= 3:
        return 3, 110
    if marks <= 5:
        return 12, 300
    return 25, 450


def _check_item(it: Any, want: set, context: str) -> Optional[dict]:
    if not isinstance(it, dict) or set(it) - {"marks", "question", "answer", "numeric"}:
        return None
    m, q, a, num = it.get("marks"), it.get("question"), it.get("answer"), it.get("numeric", False)
    if isinstance(m, bool) or not isinstance(m, (int, float)) or m not in want or not isinstance(num, bool):
        return None
    if not isinstance(q, str) or not isinstance(a, str):
        return None
    q, a = " ".join(q.split()), a.strip()
    lo, hi = _answer_bounds(m)
    if not 10 <= len(q) <= 600 or not lo <= _words(a) <= hi or _forecast(q, context) or _forecast(a, context):
        return None
    if m >= 6:                                   # the 7: marks split beside the steps, adding up (nearest-slot rule)
        split = [float(x) for x in _SPLIT.findall(a)]
        if len(split) < 2 or abs(sum(split) - m) > 0.01:
            return None
    if num and a.count("=") < 2:                 # a numerical shows its working, one equation a step
        return None
    return {"marks": m, "question": q, "answer": a, "numeric": num}


def check(data: Any, slots: list[dict], context: str) -> Optional[tuple[dict, int]]:
    """({note, practice, skill, search}, how many parts were dropped), or None when the note itself does not fit (the call
    then counts as failed and writes nothing). `context` is the lower-case text the topic's own words stand in."""
    if not isinstance(data, dict) or "note" not in data or set(data) - {"note", "practice", "skill", "search"}:
        return None
    note = data["note"]
    if not isinstance(note, str):
        return None
    note = "\n".join(line.rstrip() for line in note.strip().splitlines())
    if not 15 <= _words(note) <= MAX_NOTE_WORDS or not re.search(r"[A-Za-z]{3}", note) or _forecast(note, context):
        return None
    dropped = 0
    want = {s["marks"] for s in slots}
    practice, seen = [], set()
    raw = data.get("practice")
    for it in raw if isinstance(raw, list) else []:
        ok = _check_item(it, want - seen, context)
        if ok is None:
            dropped += 1
            continue
        seen.add(ok["marks"])
        practice.append(ok)
    if raw is not None and not isinstance(raw, list):
        dropped += 1
    skill = data.get("skill")
    if isinstance(skill, str):
        skill = " ".join(skill.split())
    if not (isinstance(skill, str) and skill.startswith("Can ") and 10 <= len(skill) <= 200
            and skill.count(". ") == 0 and not _forecast(skill, context)):
        dropped += 1 if data.get("skill") is not None else 0
        skill = ""
    search = []
    raw = data.get("search")
    for s in raw if isinstance(raw, list) else []:
        s = " ".join(s.split()) if isinstance(s, str) else ""
        if 3 <= len(s) <= 120 and "://" not in s and not _forecast(s, context) and s not in search and len(search) < MAX_SEARCH:
            search.append(s)
        else:
            dropped += 1
    return {"note": note, "practice": sorted(practice, key=lambda p: p["marks"]), "skill": skill, "search": search}, dropped


def _ask(fields: dict, model, slots: list[dict], context: str) -> Optional[tuple[dict, int]]:
    """One call of the task, the way ww_counsel.counsel makes it (prompt file split at "---", fields cut at MAX_INPUT,
    the first JSON object of the answer), with this module's check. None when the model is down or broke the shape."""
    if model.mode == "off":
        return None
    provider = model.provider
    if provider is None:
        provider, _ = ww_counsel.default_provider()
    system, user = ww_counsel.load_prompt(TASK).split("\n---\n", 1)
    try:
        raw = provider(system.strip(), ww_counsel.fill(user, fields).strip())
    except Exception:                            # a model that is down is a failed call, not a crash
        return None
    data = ww_counsel.extract_json(raw)
    return check(data, slots, context) if data else None


# ------------------------------------------------------------------ the file
def _path(store, subject: str) -> Path:
    if not _SUBJECT.match(subject or ""):
        raise KeyError("No such subject.")
    return Path(store.root) / NOTES_DIR / f"{subject}.json"


def load(store, subject: str) -> dict:
    """{key: record}. Missing file: {}. A file that is there but cannot be read raises Unreadable."""
    p = _path(store, subject)
    if not p.exists():
        return {}
    try:
        d = json.loads(p.read_text(encoding="utf-8"))
    except (OSError, ValueError) as e:
        raise Unreadable(f"The notes file of {subject} cannot be read ({type(e).__name__}); nothing was changed.")
    if not isinstance(d, dict) or not isinstance(d.get("topics"), dict):
        raise Unreadable(f"The notes file of {subject} is not in the shape kept; nothing was changed.")
    return {k: v for k, v in d["topics"].items() if isinstance(v, dict)}


def _merge(store, subject: str, key: str, record: dict, replace: bool = False) -> dict:
    """Read the file again and write one topic into it. A record that appeared since the run looked is kept unless
    `replace` (R-98's own edit)."""
    with _file_lock:
        topics = load(store, subject)
        if key in topics and not replace:
            return topics[key]
        topics[key] = record
        write_json_atomic(_path(store, subject), {"topics": topics})
    return record


def label(r: dict) -> str:
    alone = r.get("basis") == MODEL_ALONE_BASIS
    if r.get("edited"):
        return EDITED_ALONE if alone else EDITED
    return MODEL_ALONE if alone else FROM_NOTES


# ------------------------------------------------------------------ R-96
def _units(subject: dict, units: Any) -> Optional[set]:
    if units is None:
        return None
    if isinstance(units, int) and not isinstance(units, bool):
        units = [units]
    have = {u.get("n") for u in subject.get("units") or []}
    if not isinstance(units, list) or not units or any(isinstance(u, bool) or not isinstance(u, int) or u not in have
                                                      for u in units):
        raise ValueError("units is a list of this subject's unit numbers.")
    return set(units)


def _default_notes(subject: str) -> list[dict]:
    from .. import routes_ww_pyq_drafts                    # read at call time, so a test's stand-in is the one used
    return routes_ww_pyq_drafts.notes_of(subject)


def make(store, subject: dict, *, apply: Any, model, notes_of: Optional[Callable[[str], list[dict]]] = None,
         max_calls: Any = DEFAULT_CALLS, units: Any = None, busy: Callable[[], bool] = lambda: False) -> dict:
    """`subject` is the plan's subject record; `model` a prep.Model. With apply false, or the model off (or rules only),
    no call is made and the counts say what would be. Raises api.Busy while another model job drafts or the desk reads."""
    if not isinstance(apply, bool):
        raise ValueError("apply is true or false.")
    if isinstance(max_calls, bool) or not isinstance(max_calls, int) or not 1 <= max_calls <= MAX_CALLS:
        raise ValueError(f"max_calls is a whole number from 1 to {MAX_CALLS}.")
    want = _units(subject, units)
    sid = str(subject["id"]).lower()
    notes_of = notes_of or _default_notes
    alone_ok = policy(store)["without_passage"]
    rules = settings.rules_only(store)
    model_on = model.mode != "off" and not rules
    slots, slots_source = slots_of(store)
    out = {k: 0 for k in COUNTS}
    out.update(model=model.name if model_on else "", provider=model.mode, model_on=model_on, rules_only=rules,
               without_passage=alone_ok, slots=slots, slots_source=slots_source, unreadable="", note_files=0,
               asked_with_passage=0)
    try:
        have = load(store, sid)
    except Unreadable as e:
        have, out["unreadable"] = None, str(e)
    topics = [t for t in tag.topics_of(subject) if want is None or t["unit"] in want]
    titles = {u.get("n"): str(u.get("title") or "") for u in subject.get("units") or []}
    out["topics"] = len(topics)
    todo = [t for t in topics if have is None or t["key"] not in have]
    out["have_note"] = len(topics) - len(todo) if have is not None else 0
    out["without_note"] = len(todo)
    notes = notes_of(sid) if todo else []
    out["note_files"] = len(notes)
    queue = []
    for t in todo:
        text, sources = drafts.passages(notes, t["topic"], titles.get(t["unit"], ""))
        if text and sources:
            out["with_passage"] += 1
            queue.append((t, text, sources))
        else:
            out["no_passage"] += 1
            if alone_ok:
                queue.append((t, "", []))
    out["would_ask"] = min(len(queue), max_calls) if model_on and have is not None else 0
    if not apply or not model_on or have is None:
        out["left"] = len(queue)
        return out
    if busy():
        raise api.Busy("The paper desk or OCR is reading; write notes when it has finished.")
    if not drafts._busy.acquire(blocking=False):
        raise api.Busy("The model is already drafting; wait for it.")
    try:
        for t, text, sources in queue[:max_calls]:
            out["asked"] += 1
            if text:
                out["asked_with_passage"] += 1
            title = titles.get(t["unit"], "")
            # the topic, its unit and the subject only: his passages are NOT a licence (review, 30 Nov: one line of a
            # student's notes that begins "Important:" would let the model write that word in the note and the answers)
            context = " ".join((t["topic"], title, str(subject.get("name") or ""))).lower()
            fields = {"subject": subject.get("name") or sid, "unit": t["unit"], "unit_title": title or "not named",
                      "topic": t["topic"], "slots": _slots_text(slots),
                      "passages": text or "None: the student's notes do not name this topic."}
            got = _ask(fields, model, slots, context)
            if got is None:
                out["failed"] += 1                       # the model was down or broke the shape: nothing written
                continue
            body, dropped = got
            out["dropped"] += dropped
            rec = {"key": t["key"], "unit": t["unit"], "topic": t["topic"], **body, "links": [], "origin": ORIGIN,
                   "model": model.name, "basis": YOUR_NOTES if text else MODEL_ALONE_BASIS,
                   "passages": [s["title"] or s["file_id"] for s in sources], "unchecked": True, "flag": None,
                   # the practice questions and answers stay the model's even after he types his own note over the
                   # model's (review, 30 Nov): no route checks them, so this is never cleared
                   "practice_unchecked": True, "made": _now()}
            try:
                kept = _merge(store, sid, t["key"], rec)
            except Unreadable as e:                     # damaged while the run went: stop, write nothing more
                out["failed"] += 1
                out["unreadable"] = str(e)
                break
            if kept is not rec:
                continue                                 # a note arrived meanwhile; his or another run's is kept
            out["written"] += 1
            out["from_notes" if text else "model_alone"] += 1
        out["left"] = len(queue) - out["asked"]
    finally:
        drafts._busy.release()
    return out


# ------------------------------------------------------------------ R-97 and R-98
def items(store, subject: dict, unit: Any = None, key: Optional[str] = None) -> list[dict]:
    """The subject's notes in syllabus order (a note whose topic left the syllabus comes last), each with its label."""
    sid = str(subject["id"]).lower()
    have = load(store, sid)
    order = {t["key"]: i for i, t in enumerate(tag.topics_of(subject))}
    rows = sorted(have.values(), key=lambda r: (order.get(r.get("key"), len(order)), str(r.get("key"))))
    if unit is not None:
        rows = [r for r in rows if r.get("unit") == unit]
    if key is not None:
        rows = [r for r in rows if r.get("key") == key]
    return [{**r, "practice_unchecked": True, "label": label(r)} for r in rows]


def _links(value: Any) -> list[dict]:
    if not isinstance(value, list) or len(value) > MAX_LINKS:
        raise ValueError(f"links is a list of at most {MAX_LINKS}.")
    out = []
    for x in value:
        if not isinstance(x, dict) or set(x) - {"url", "title", "found_by", "checked"}:
            raise ValueError("A link is {url, title, found_by?, checked?}.")
        url, title = x.get("url"), x.get("title", "")
        p = urlparse(url) if isinstance(url, str) else None
        if p is None or p.scheme not in ("http", "https") or not p.netloc or len(url) > 2000 or any(c.isspace() for c in url):
            raise ValueError("A link's url starts with http:// or https://.")
        if not isinstance(title, str) or len(title) > MAX_LINK_TITLE:
            raise ValueError(f"A link's title is text of at most {MAX_LINK_TITLE} characters.")
        found_by, checked = x.get("found_by", "you"), x.get("checked", False)
        if not isinstance(found_by, str) or not 1 <= len(found_by) <= 40 or not isinstance(checked, bool):
            raise ValueError("found_by is a short text and checked is true or false.")
        out.append({"url": url, "title": title.strip(), "found_by": found_by, "checked": checked})
    return out


def update(store, subject: dict, key: Any, changes: Any) -> dict:
    """R-98: flag "wrong" or null; his own `note` words (checked by him, so unchecked false and edited true); `links`
    replaced whole. Raises KeyError for a topic with no note."""
    if not isinstance(key, str) or not key:
        raise ValueError("Say which topic (key).")
    if not isinstance(changes, dict) or not changes or set(changes) - {"flag", "note", "links"}:
        raise ValueError("set holds flag, note or links.")
    ch: dict = {}
    if "flag" in changes:
        if changes["flag"] not in ("wrong", None):
            raise ValueError('flag is "wrong" or null.')
        ch["flag"] = changes["flag"]
    if "note" in changes:
        n = changes["note"]
        if not isinstance(n, str) or not n.strip() or len(n) > MAX_OWN_NOTE:
            raise ValueError(f"note is your own words, at most {MAX_OWN_NOTE} characters.")
        ch.update(note=n.strip(), unchecked=False, edited=True, edited_at=_now())
    if "links" in changes:
        ch["links"] = _links(changes["links"])
    sid = str(subject["id"]).lower()
    with _file_lock:
        topics = load(store, sid)
        if key not in topics:
            raise KeyError("No note for this topic.")
        rec = {**topics[key], **ch}
        topics[key] = rec
        write_json_atomic(_path(store, sid), {"topics": topics})
    return {**rec, "practice_unchecked": True, "label": label(rec)}


# ------------------------------------------------------------------ the sentences
def missing_sentence(r: dict, subject_name: str) -> str:
    if r.get("without_note") and not r.get("note_files"):
        return (f" No notes of {subject_name} are on file, so no note can rest on yours; only you can add them "
                "(Classroom, then a sync).")
    return ""


def reason(r: dict, apply: bool, subject_name: str) -> str:
    """One sentence of counts. Words that forecast are never used: this restates what was counted and written."""
    if r["unreadable"]:
        return r["unreadable"]
    s = (f"{_plural(r['topics'], 'syllabus topic', 'syllabus topics')}: {r['have_note']} with a note, "
         f"{r['without_note']} without; of those, {r['with_passage']} {'is' if r['with_passage'] == 1 else 'are'} named "
         f"in your notes and {r['no_passage']} {'is' if r['no_passage'] == 1 else 'are'} not.")
    s += missing_sentence(r, subject_name)
    if r["no_passage"] and not r["without_passage"]:
        s += (f" {_plural(r['no_passage'], 'topic is', 'topics are')} skipped: writing without your notes is off "
              "(turn it on and each such note says it was written by the model, not from your notes).")
    if not r["model_on"]:
        return s + (" Writing notes is planned: rules only is on." if r["rules_only"]
                    else " Writing notes is planned: the model is off.")
    if not apply:
        return s + f" With apply, {_plural(r['would_ask'], 'topic', 'topics')} would go to the model, one call each."
    s += (f" The model ({r['model']}) wrote {_plural(r['written'], 'note', 'notes')} for "
          f"{_plural(r['written'], 'topic', 'topics')}: {r['from_notes']} from your notes and {r['model_alone']} from the "
          f"model alone ({MODEL_ALONE}); none is checked.")
    if r["failed"]:
        s += f" {_plural(r['failed'], 'call', 'calls')} of the model failed and wrote nothing."
    if r["dropped"]:
        s += f" {_plural(r['dropped'], 'part was', 'parts were')} dropped as not in the shape asked."
    if r["left"]:
        s += f" {_plural(r['left'], 'topic is', 'topics are')} left for the next run."
    return s + claude_note(r)


def claude_note(r: dict) -> str:
    """Said whenever his notes went to Claude, as draft_fill.claude_note says it."""
    if r.get("asked_with_passage") and r.get("provider") == "claude":
        return (f" The text of your notes on {_plural(r['asked_with_passage'], 'topic', 'topics')} left this PC for Claude "
                f"({r['model']}) and counts against your Claude usage.")
    if r.get("asked") and r.get("provider") == "claude":
        return f" The names of {_plural(r['asked'], 'topic', 'topics')} went to Claude ({r['model']})."
    return ""


def list_reason(rows: list[dict], topics: int, subject_name: str) -> str:
    alone = sum(1 for r in rows if r.get("basis") == MODEL_ALONE_BASIS)
    flagged = sum(1 for r in rows if r.get("flag") == "wrong")
    unchecked = sum(1 for r in rows if r.get("unchecked") is not False)
    s = (f"{_plural(len(rows), 'note', 'notes')} for {len(rows)} of {_plural(topics, 'topic', 'topics')} of "
         f"{subject_name}: {len(rows) - alone} {'rests' if len(rows) - alone == 1 else 'rest'} on your notes and {alone} "
         f"on the model alone")
    s += f" ({MODEL_ALONE})." if alone else "."
    s += (f" {unchecked} not checked by you; {flagged} flagged wrong. Every practice question and answer is the model's "
          "and not checked, also under a note you wrote yourself.")
    return s
