"""Questions out of solution sheets (wave EW14 W4, R-86).

    split_by_rule(text)                     -> (question, answer, "", "line"|"inline") at the first answer marker, or
                                               ("", "", why, "") when the rule cannot split it
    model_split(text, model)                -> the model's (question, answer) checked against the item, or why it is dropped
    split(store, paper, subject, subjects, apply, use_model, model, limit, stop, progress) -> R-86's counts and rows

Why: a solution sheet gave no questions (EW11: its items are answers), so a subject with only solution sheets had nothing
to practise (28 Nov: 2 of his 9 subjects had questions, one had only solution sheets). Most items of such a sheet print the
question and then its answer, so the part before the first answer marker is the question that was set.

  * The marker word is Sol, Soln, Solution, Ans or Answer, in any case. It counts only where the cut is near certain:
      line    at the start of a line (only spaces before it on its line), the strongest evidence; a bare "Answer any two
              of the following" there is still an instruction of the paper and does not count;
      inline  at a sentence start (after . ? ! ) or ] and a space) AND directly followed by ":", ".", "-" or a closed
              number ("Ans 2:", "Sol 1)", "Ans. 3.").
    A marker word followed by an ordinary word ("Answer with reference to losses", "Solution B is then heated",
    "Solution of the equation is") is not a marker (review, 29 Nov: each of those was cut as if it were). A number is
    taken with the marker only when punctuation closes it and no digit follows that punctuation, so "Ans 25 V across R2"
    and "Answer 3.5 A flows" keep 25 and 3.5 in the answer (both lost their first digits before). Such an item, with no
    valid marker, goes to the model path or stays unsplit.
  * By rule only when the part before the marker is over 40 characters (prep.MIN_TEXT, the length acceptance trusts) and
    reads as a question by prep's own checks (prep.looks_unasked, and an asking verb or a question mark: prep._ASKING), and
    something follows the marker. The question is everything before the marker, so it begins at the item's start.
  * The model returns the two parts; both must be found in the item letter for letter once spaces are folded, the question
    first and beginning at the item's start (after any label such as "Q1." or "2(b)"), the answer after it, the question
    over 40 characters, or the split is dropped and counted. It is checked twice, in ww_counsel._check_solution_split and
    here, so the model cannot invent a question or reword one. An item longer than ww_counsel sends a field (MAX_SEND) is
    not sent at all, because the model would see it cut, and counts in too_long. An item the model found no question in,
    or whose split was dropped, is marked `split_tried: <model name>` and not sent to that model again (already_tried).
  * With apply the question becomes a new pending question on the same paper: origin "solution", split_source "rule" or
    the model's name, split_marker "line", "inline" or "model" (acceptance by rule takes only "line", prep.why_not_trusted),
    split_of the item's id, its marks only when printed at the end of the question part (segment.read_marks, the reader
    the segmenter uses), the answer kept as answer_text with answer_source "solution sheet". No crop is copied: the item's
    crop shows the answer too. The item itself is not changed but for split_tried, and is still never counted.
  * A sheet paired with a paper on file (`solution_of` names a paper in the store, R-66) is not split and counts in
    `paired_skipped`: its questions already stand on the paper it answers, so a split would put the same question twice
    on one evening sheet and count its marks weight twice in the patterns. Its answers wait for the key wave. A sheet
    paired with no paper, or with one not on file, is split. A split made before a pairing is never deleted: R-65 counts
    such questions in `split_and_paired` so a screen can show the overlap.
  * One read of the store a call: one list_questions over every file, and the ids it saw are handed to add_questions
    (`taken`) so a write does not read every file again; one store write a paper (add_questions), never one a question:
    on a store of 89 papers and 889 questions one write a question is what stopped the app answering (27 Nov). A call
    that writes holds a module lock, and a second one meanwhile is 409, so two calls never split one item twice.
"""
from __future__ import annotations

import re
import threading
from typing import Any, Callable, Collection, Optional

from .. import ww_counsel
from . import api
from .prep import _ASKING, MIN_TEXT, Model, ask, looks_unasked, role_of
from .segment import guess_type, read_marks
from .store import Store

MAX_LIMIT = 100
DEFAULT_LIMIT = 20            # one model call an item; a route that waits stops at 20, the job (R-72) takes the rest
MAX_SEND = ww_counsel.MAX_INPUT
ANSWER_SOURCE = "solution sheet"
ORIGIN = "solution"
_WRITING = threading.Lock()   # one writing call at a time: the read-then-write of a sheet is not split twice

_WORD = re.compile(r"\b(?:sol(?:ution|n)?|ans(?:wer)?)\b", re.I)
# punctuation right after the word: "Sol:", "Ans.", "Answer -"
_PUNCT = re.compile(r"[ \t]*[:.\-–]")
# a number closed by punctuation that no digit follows: "2:", "1)", "3.", "4(b):"; never the "3." of "3.5 A"
_CLOSED_NUMBER = re.compile(r"[ \t]*(?:no\.?[ \t]*)?\d{1,2}(?:[ \t]*\([a-z]\))?[ \t]*[:.)\-–](?!\d)", re.I)
# a sentence ends before the marker: . ? ! ) or ] and then a space
_SENTENCE_END = re.compile(r"[.?!)\]]\s+$")
# a bare "Answer any two of the following" opening a line is an instruction of the paper, not an answer
_INSTRUCTION = re.compile(r"\s*(?:any|all|the|following|each|both|briefly|only|these|them|in|question|questions)\b", re.I)
# a label before the question: "Q1.", "Q.2", "3)", "2(b)", "(a)", "Question 4:"
_LABEL = re.compile(r"^(?:q(?:uestion)?\.?\s*)?(?:\d{1,2}|[ivx]{1,4})?\s*(?:\([a-z0-9]{1,4}\))?\s*[.):\-]?\s*", re.I)


def fold(text: Any) -> str:
    return re.sub(r"\s+", " ", str(text or "")).strip()


def _line_start(text: str, start: int) -> bool:
    """Only spaces before the marker on its line, and a line before it (the item's own start is not a cut)."""
    before = text[:start]
    head, sep, line = before.rpartition("\n")
    return bool(sep) and not line.strip() and bool(head.strip())


def _tail(text: str, end: int) -> int:
    """Where the answer starts after the marker word ending at `end`, or -1 when nothing closes the marker."""
    pos, closed = end, False
    m = _PUNCT.match(text, pos)
    if m:
        pos, closed = m.end(), True
    m = _CLOSED_NUMBER.match(text, pos)
    if m:
        pos, closed = m.end(), True
    return pos if closed else -1


def reads_as_question(q: str) -> bool:
    """Over 40 characters and asking: prep's own checks, not a second list."""
    return len(q) > MIN_TEXT and not looks_unasked(q) and ("?" in q or bool(_ASKING.search(q)))


def split_by_rule(text: Any) -> tuple[str, str, str, str]:
    """(question, answer, "", marker) at the first marker that counts, marker "line" or "inline"; or ("", "", why, "")
    with why "no marker" or "not a question"."""
    t = str(text or "")
    for m in _WORD.finditer(t):
        cut = _tail(t, m.end())
        if _line_start(t, m.start()):
            if cut < 0:
                if _INSTRUCTION.match(t, m.end()):
                    continue                          # "Answer any two of the following"
                cut = m.end()
            kind = "line"
        elif cut >= 0 and _SENTENCE_END.search(t[:m.start()]):
            kind = "inline"
        else:
            continue                                  # "Answer with", "Solution B", "Solution of": not a marker
        q, a = fold(t[:m.start()]), fold(t[cut:])
        if not a or not reads_as_question(q):
            return "", "", "not a question", ""
        return q, a, "", kind
    return "", "", "no marker", ""


def _starts_item(item: str, qi: int) -> bool:
    """The question begins where the item begins, after any label: a model's cut from the middle is not the question."""
    return qi == 0 or qi <= _LABEL.match(item).end()


def model_split(text: str, model: Model) -> tuple[str, str, str]:
    """(question, answer, "") from the model, or ("", "", why): "failed" (no answer in the shape asked), "none" (it found no
    question in the item) or "dropped" (a part it gave is not in the item, out of order, does not begin the item, or the
    question is too short)."""
    item = fold(text)
    ans = ask("solution_split", {"item": item}, model)
    if ans is None:
        return "", "", "failed"
    if ans.get("dropped"):
        return "", "", "none" if ans["dropped"] == "none" else "dropped"
    q, a = fold(ans.get("question")), fold(ans.get("answer"))
    # checked again here, against the item we hold, not the text the model was sent
    qi = item.find(q) if q else -1
    ai = item.find(a, qi + len(q)) if qi >= 0 and a else -1
    if qi < 0 or ai < 0 or len(q) <= MIN_TEXT or not _starts_item(item, qi):
        return "", "", "dropped"
    return q, a, ""


def _draft(item: dict, q: str, a: str, source: str, marker: str) -> dict:
    marks = read_marks(q)
    d = {"label": item.get("label") or "", "kind": "question", "text": q, "text_status": item.get("text_status") or "unverified",
         "page": item.get("page") or 0, "crop": None, "marks": marks, "marks_source": "printed" if marks is not None else "missing",
         "type": guess_type(q), "section": item.get("section") or "", "origin": ORIGIN, "split_source": source,
         "split_marker": marker, "split_of": item["id"], "answer_text": a, "answer_source": ANSWER_SOURCE}
    if item.get("ocr_confidence") is not None:
        d["ocr_confidence"] = item["ocr_confidence"]  # a split of an OCR item stays OCR text: never accepted by rule
    return d


def _check(apply: Any, use_model: Any, limit: Any) -> None:
    if not isinstance(apply, bool) or not isinstance(use_model, bool):
        raise ValueError("Apply and use_model are true or false.")
    if limit is not None and (isinstance(limit, bool) or not isinstance(limit, int) or not 1 <= limit <= MAX_LIMIT):
        raise ValueError(f"The limit is between 1 and {MAX_LIMIT}.")


def split(store: Store, *, paper: Optional[str] = None, subject: Optional[str] = None,
          subjects: Optional[Collection[str]] = None, apply: bool, use_model: bool, model: Model,
          limit: Optional[int] = DEFAULT_LIMIT, stop: Optional[Callable[[], bool]] = None,
          progress: Optional[Callable[[int], None]] = None, total: Optional[Callable[[int], None]] = None) -> dict:
    """R-86 over the solution sheets asked for (one paper, a subject's, several subjects' for the job, or all). `limit`
    bounds the items sent to the model in one call (None: all, for the job); the rule has no limit. With apply false
    nothing is written and the model is not asked: `would_ask` says how many items it would be sent. A writing call
    while another runs is api.Busy (409)."""
    _check(apply, use_model, limit)
    if not apply:
        return _split(store, paper, subject, subjects, False, use_model, model, limit, stop, progress, total)
    if not _WRITING.acquire(blocking=False):
        raise api.Busy("Solution sheets are being split by another call; try again when it has finished.")
    try:
        return _split(store, paper, subject, subjects, True, use_model, model, limit, stop, progress, total)
    finally:
        _WRITING.release()


def _split(store, paper, subject, subjects, apply, use_model, model, limit, stop, progress, total) -> dict:
    papers = store.list_papers()
    by_id = {p["id"]: p for p in papers}
    if paper is not None:
        p = by_id.get(paper) if isinstance(paper, str) else None
        if p is None:
            store.get_paper(paper)                    # 404 for an unknown or hostile id
        if role_of(p) != "solution":
            raise ValueError("That paper is not a solution sheet; only a solution sheet is split.")
        sheets = [p]
    else:
        want = set(subjects) if subjects is not None else ({subject} if subject is not None else None)
        sheets = [p for p in papers if role_of(p) == "solution" and (want is None or p.get("subject") in want)]
    # a sheet paired with a paper on file is not split (see the module's docstring: the same question twice)
    paired = [p for p in sheets if p.get("solution_of") and p["solution_of"] in by_id]
    sheets = [p for p in sheets if p not in paired]
    ids = {p["id"] for p in sheets}
    by_paper: dict[str, list[dict]] = {pid: [] for pid in ids}
    taken: set = set()
    for q in store.list_questions():                  # the one read of the store: every file once
        taken.add(q["id"])
        if q["paper_id"] in ids:
            by_paper[q["paper_id"]].append(q)
    if total is not None:
        total(sum(1 for qs in by_paper.values() for q in qs if q.get("origin") != ORIGIN))
    out = {"papers": len(sheets) + len(paired), "paired_skipped": len(paired), "items": 0, "split_by_rule": 0,
           "split_by_model": 0, "no_marker": 0, "not_a_question": 0, "dropped": 0, "model_none": 0, "model_failed": 0,
           "too_long": 0, "already_split": 0, "already_tried": 0, "no_text": 0, "written": 0, "asked": 0, "would_ask": 0,
           "stopped": False, "model_name": ""}
    rows: list[dict] = []
    tried: list[str] = []
    by_model = use_model and model.mode != "off"
    if by_model:
        out["model_name"] = model.name
    for p in sheets:
        qs = by_paper[p["id"]]
        done = {q.get("split_of") for q in qs if q.get("origin") == ORIGIN and q.get("split_of")}
        drafts: list[dict] = []
        for item in qs:
            if item.get("origin") == ORIGIN:
                continue                              # a question split out earlier, not an item of the sheet
            out["items"] += 1
            text = str(item.get("text") or "")
            if item["id"] in done or not text.strip():
                out["already_split" if item["id"] in done else "no_text"] += 1
                if progress is not None:
                    progress(1)
                continue
            row = {"paper": p["id"], "item": item["id"], "by": "", "question": "", "result": ""}
            q, a, why, kind = split_by_rule(text)
            if not why:
                row.update(by="rule", question=q, result="split", marker=kind)
                out["split_by_rule"] += 1
                drafts.append(_draft(item, q, a, "rule", kind))
            elif not by_model:
                out["no_marker" if why == "no marker" else "not_a_question"] += 1
                row["result"] = why
            elif item.get("split_tried") == model.name:
                out["already_tried"] += 1
                row["result"] = "this model was asked before and gave no split"
            elif len(fold(text)) > MAX_SEND:
                out["too_long"] += 1
                row["result"] = "too long to send"
            elif not apply or (limit is not None and out["asked"] >= limit):
                out["would_ask"] += 1
                row["result"] = "would ask the model" if not apply else "left for the next call"
            elif stop is not None and stop():
                out["stopped"] = True
                break
            else:
                out["asked"] += 1
                q, a, why = model_split(text, model)
                if why:
                    key = {"failed": "model_failed", "none": "model_none", "dropped": "dropped"}[why]
                    out[key] += 1
                    if why != "failed":
                        tried.append(item["id"])      # a refusal is remembered; a call that failed may be asked again
                    row["result"] = {"failed": "the model did not answer in the shape asked",
                                     "none": "the model found no question in it",
                                     "dropped": "the model's parts are not in the item as written; dropped"}[why]
                else:
                    row.update(by=model.name, question=q, result="split", marker="model")
                    out["split_by_model"] += 1
                    drafts.append(_draft(item, q, a, model.name, "model"))
            rows.append(row)
            if progress is not None:
                progress(1)
        if apply and drafts:
            # under _WRITING no other R-86 call writes, so the read above still holds; `taken` spares a read of every file
            new = store.add_questions(p["id"], drafts, taken=taken)
            taken.update(new)
            out["written"] += len(new)
        if out["stopped"]:
            break
    if apply and tried:
        # one pass for the whole call, after every sheet: each file it touches is saved once
        store.update_questions(tried, {"split_tried": model.name}, "rule")
    return {**out, "rows": rows}
