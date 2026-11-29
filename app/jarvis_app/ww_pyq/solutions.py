"""Questions out of solution sheets (wave EW14 W4, R-86).

    split_by_rule(text)                     -> (question, answer) at the first answer marker, or ("", "", why) when the rule
                                               cannot split it
    model_split(text, model)                -> the model's (question, answer) checked against the item, or why it is dropped
    split(store, paper, subject, apply, use_model, model, limit, stop, progress) -> R-86's counts and rows

Why: a solution sheet gave no questions (EW11: its items are answers), so a subject with only solution sheets had nothing
to practise (28 Nov: 2 of his 9 subjects had questions, one had only solution sheets). Most items of such a sheet print the
question and then its answer, so the part before the first answer marker is the question that was set.

  * The marker: a line start or a sentence start (after . ? ! ) or ] and a space) of Sol, Soln, Solution, Ans or Answer, in
    any case, with or without a number, colon, dot or dash after it. A bare "Answer" followed by "any", "all", "the",
    "following" and the like is an instruction of the paper ("Answer any two"), not a marker, and does not split.
  * By rule only when the part before the marker is over 40 characters (prep.MIN_TEXT, the length acceptance trusts) and
    reads as a question by prep's own checks (prep.looks_unasked, and an asking verb or a question mark: prep._ASKING), and
    something follows the marker. Otherwise the item goes to the model, and only with use_model.
  * The model returns the two parts; both must be found in the item letter for letter once spaces are folded, the question
    before the answer, the question over 40 characters, or the split is dropped and counted. It is checked twice, in
    ww_counsel._check_solution_split and here, so the model cannot invent a question or reword one. An item longer than
    ww_counsel sends a field (MAX_SEND) is not sent at all, because the model would see it cut, and counts in too_long.
  * With apply the question becomes a new pending question on the same paper: origin "solution", split_source "rule" or
    the model's name, split_of the item's id, its marks only when printed at the end of the question part (segment.read_marks,
    the reader the segmenter uses), the answer kept as answer_text with answer_source "solution sheet". No crop is copied:
    the item's crop shows the answer too. The item itself is left exactly as it was and is still never counted.
  * A sheet paired with a paper on file (`solution_of` names a paper in the store, R-66) is not split and counts in
    `paired_skipped`: its questions already stand on the paper it answers, so a split would put the same question twice
    on one evening sheet and count its marks weight twice in the patterns. Its answers wait for the key wave. A sheet
    paired with no paper, or with one not on file, is split. A split made before a pairing is never deleted: R-65 counts
    such questions in `split_and_paired` so a screen can show the overlap.
  * One read of the store a call; one store write a paper (add_questions), never one a question: on a store of 89 papers
    and 889 questions one write a question is what stopped the app answering (27 Nov). An item already split (a question
    with its id in split_of) is skipped, and the paper is read again just before its write, so two calls never split one
    item twice.
"""
from __future__ import annotations

import re
from typing import Any, Callable, Optional

from .. import ww_counsel
from .prep import _ASKING, MIN_TEXT, Model, ask, looks_unasked, role_of
from .segment import guess_type, read_marks
from .store import Store

MAX_LIMIT = 100
DEFAULT_LIMIT = 20            # one model call an item; a route that waits stops at 20, the job (R-72) takes the rest
MAX_SEND = ww_counsel.MAX_INPUT
ANSWER_SOURCE = "solution sheet"
ORIGIN = "solution"

# the word, then an optional number ("Ans 2", "Solution 3(b)") and an optional colon, dot, dash or bracket
_MARKER = re.compile(r"\b(?:sol(?:ution|n)?|ans(?:wer)?)\b(?P<tail>[ \t]*(?:no\.?[ \t]*)?(?:\d{1,2}(?:[ \t]*\([a-z]\))?)?"
                     r"[ \t]*[:.\-–)]?)", re.I)
# a sentence ends before the marker: . ? ! ) or ] and then a space
_SENTENCE_END = re.compile(r"[.?!)\]]\s+$")
# a bare "Answer any two of the following" is an instruction of the paper, not an answer
_INSTRUCTION = re.compile(r"\s*(?:any|all|the|following|each|both|briefly|only|these|them|in|question|questions)\b", re.I)


def fold(text: Any) -> str:
    return re.sub(r"\s+", " ", str(text or "")).strip()


def _at_start(text: str, start: int) -> bool:
    before = text[:start]
    if not before.strip():
        return True
    line = before.rsplit("\n", 1)
    if len(line) == 2 and not line[1].strip():
        return True                                   # the marker opens a line
    return bool(_SENTENCE_END.search(before))


def reads_as_question(q: str) -> bool:
    """Over 40 characters and asking: prep's own checks, not a second list."""
    return len(q) > MIN_TEXT and not looks_unasked(q) and ("?" in q or bool(_ASKING.search(q)))


def split_by_rule(text: Any) -> tuple[str, str, str]:
    """(question, answer, "") at the first answer marker, or ("", "", why) with why "no marker" or "not a question"."""
    t = str(text or "")
    for m in _MARKER.finditer(t):
        if not _at_start(t, m.start()):
            continue
        tail = m.group("tail")
        if not tail.strip() and _INSTRUCTION.match(t, m.end()):
            continue                                  # "Answer any two of the following"
        q, a = fold(t[:m.start()]), fold(t[m.end():])
        if not a or not reads_as_question(q):
            return "", "", "not a question"
        return q, a, ""
    return "", "", "no marker"


def model_split(text: str, model: Model) -> tuple[str, str, str]:
    """(question, answer, "") from the model, or ("", "", why): "failed" (no answer in the shape asked), "none" (it found no
    question in the item) or "dropped" (a part it gave is not in the item, out of order, or the question is too short)."""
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
    if qi < 0 or ai < 0 or len(q) <= MIN_TEXT:
        return "", "", "dropped"
    return q, a, ""


def _draft(item: dict, q: str, a: str, source: str) -> dict:
    marks = read_marks(q)
    d = {"label": item.get("label") or "", "kind": "question", "text": q, "text_status": item.get("text_status") or "unverified",
         "page": item.get("page") or 0, "crop": None, "marks": marks, "marks_source": "printed" if marks is not None else "missing",
         "type": guess_type(q), "section": item.get("section") or "", "origin": ORIGIN, "split_source": source,
         "split_of": item["id"], "answer_text": a, "answer_source": ANSWER_SOURCE}
    if item.get("ocr_confidence") is not None:
        d["ocr_confidence"] = item["ocr_confidence"]  # a split of an OCR item stays OCR text: never accepted by rule
    return d


def _check(apply: Any, use_model: Any, limit: Any) -> None:
    if not isinstance(apply, bool) or not isinstance(use_model, bool):
        raise ValueError("Apply and use_model are true or false.")
    if limit is not None and (isinstance(limit, bool) or not isinstance(limit, int) or not 1 <= limit <= MAX_LIMIT):
        raise ValueError(f"The limit is between 1 and {MAX_LIMIT}.")


def split(store: Store, *, paper: Optional[str] = None, subject: Optional[str] = None, apply: bool, use_model: bool,
          model: Model, limit: Optional[int] = DEFAULT_LIMIT, stop: Optional[Callable[[], bool]] = None,
          progress: Optional[Callable[[int], None]] = None) -> dict:
    """R-86 over the solution sheets asked for (one paper, a subject's, or all). `limit` bounds the items sent to the
    model in one call (None: all, for the job); the rule has no limit. With apply false nothing is written and the model
    is not asked: `would_ask` says how many items it would be sent."""
    _check(apply, use_model, limit)
    papers = store.list_papers()
    if paper is not None:
        p = store.get_paper(paper)                    # 404 for an unknown or hostile id
        if role_of(p) != "solution":
            raise ValueError("That paper is not a solution sheet; only a solution sheet is split.")
        sheets = [p]
    else:
        sheets = [p for p in papers if role_of(p) == "solution" and (subject is None or p.get("subject") == subject)]
    # a sheet paired with a paper on file is not split (see the module's docstring: the same question twice)
    on_file = {p["id"] for p in papers}
    paired = [p for p in sheets if p.get("solution_of") and p["solution_of"] in on_file]
    sheets = [p for p in sheets if p not in paired]
    ids = {p["id"] for p in sheets}
    by_paper: dict[str, list[dict]] = {pid: [] for pid in ids}
    for q in (store.list_questions(paper_id=paper) if paper is not None else store.list_questions()):
        if q["paper_id"] in ids:
            by_paper[q["paper_id"]].append(q)
    out = {"papers": len(sheets) + len(paired), "paired_skipped": len(paired), "items": 0, "split_by_rule": 0, "split_by_model": 0, "no_marker": 0, "not_a_question": 0,
           "dropped": 0, "model_none": 0, "model_failed": 0, "too_long": 0, "already_split": 0, "no_text": 0, "written": 0,
           "asked": 0, "would_ask": 0, "stopped": False, "model_name": ""}
    rows: list[dict] = []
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
            q, a, why = split_by_rule(text)
            if not why:
                row.update(by="rule", question=q, result="split")
                out["split_by_rule"] += 1
                drafts.append(_draft(item, q, a, "rule"))
            elif not by_model:
                out["no_marker" if why == "no marker" else "not_a_question"] += 1
                row["result"] = why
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
                    row["result"] = {"failed": "the model did not answer in the shape asked",
                                     "none": "the model found no question in it",
                                     "dropped": "the model's parts are not in the item as written; dropped"}[why]
                else:
                    row.update(by=model.name, question=q, result="split")
                    out["split_by_model"] += 1
                    drafts.append(_draft(item, q, a, model.name))
            rows.append(row)
            if progress is not None:
                progress(1)
        if apply and drafts:
            # read again just before the one write of this paper: another call may have split an item meanwhile
            now = {q.get("split_of") for q in store.list_questions(paper_id=p["id"]) if q.get("origin") == ORIGIN}
            fresh = [d for d in drafts if d["split_of"] not in now]
            if fresh:
                store.add_questions(p["id"], fresh)
                out["written"] += len(fresh)
        if out["stopped"]:
            break
    return {**out, "rows": rows}
