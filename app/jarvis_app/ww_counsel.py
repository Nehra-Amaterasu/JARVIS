"""Counsel: the model jobs Well Wisher needs, done by whatever model is at hand.

    counsel(task, fields, provider=None) -> dict

Built so the System keeps working without any one vendor:
  * the prompts are files in prompts/<task>.md, read at call time, so he can edit
    them with no code change and see exactly what is asked;
  * the provider is one function text -> text. Default: Ollama on this laptop
    (JARVIS's own brain). Optional: any OpenAI-style chat endpoint named in the
    environment (COUNSEL_API_URL, COUNSEL_API_KEY, COUNSEL_MODEL), for a free tier
    or pay-per-use key. Keys live in the environment or the OS keychain, never in
    a file of this repo;
  * every task asks for JSON and validates it; a model that rambles gives
    {"status": "unparsed", "raw": ...}, never a crash, and the UI says so;
  * no provider at all is an answer too ("no model reachable").

Tasks (each with its own prompt file and output check):
  grade_explain   his explanation of a concept against its summary -> score 0-3, missing points
  quiz_from_text  a sheet section -> three recall questions with short answers
  parse_day       a sentence about the day + his counter ids -> counts per counter
  summarise       any text (a reel caption, an article) -> five lines + three questions
  question_drafts passages of his notes -> exam questions only (R-50)
  variant_descriptive  one of his questions -> new wordings of it, text only (R-29)
  rubric_points   one of his questions and its marks -> the points a marker looks for (R-32)
  subject_pick    a paper's title and opening -> one of his subject ids or "none" (R-66)
  tag_topics      up to 20 of his questions and one subject's topic list -> a topic id or "none" each (R-68)
  level_pick      up to 20 of his questions -> a level 1 to 5 each (R-75)
  answer_check    his answer and a question's rubric points -> met or not per point, with his words quoted (R-83)
  solution_split  one item of a solution sheet -> the question part and the answer part, both copied from it (R-86)
"""
from __future__ import annotations

import json
import os
import re
import unicodedata
import urllib.request
from pathlib import Path
from typing import Callable, Optional

PROMPTS = Path(__file__).with_name("prompts")
OLLAMA = "http://127.0.0.1:11434"
DEFAULT_MODEL = "qwen3:4b-instruct-2507-q4_K_M"
TASKS = ("grade_explain", "quiz_from_text", "parse_day", "summarise", "question_drafts", "variant_descriptive", "rubric_points",
         "subject_pick", "tag_topics",
         "level_pick", "answer_check",
         "solution_split")
MAX_INPUT = 12000

Provider = Callable[[str, str], str]      # (system, user) -> model text


# ------------------------------------------------------------------ providers
def ollama_provider(model: Optional[str] = None, url: str = OLLAMA, timeout: float = 90.0) -> Provider:
    model = model or os.environ.get("JARVIS_BRAIN_MODEL") or DEFAULT_MODEL

    def run(system: str, user: str) -> str:
        body = json.dumps({"model": model, "stream": False, "format": "json",
                           "messages": [{"role": "system", "content": system}, {"role": "user", "content": user}],
                           "options": {"temperature": 0.2}}).encode("utf-8")
        req = urllib.request.Request(f"{url}/api/chat", data=body, headers={"Content-Type": "application/json"})
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return json.loads(r.read().decode("utf-8"))["message"]["content"]
    return run


def api_provider(url: str, key: str, model: str, timeout: float = 60.0) -> Provider:
    """An OpenAI-style /chat/completions endpoint (Gemini's and most free tiers speak it)."""
    def run(system: str, user: str) -> str:
        body = json.dumps({"model": model, "temperature": 0.2,
                           "messages": [{"role": "system", "content": system}, {"role": "user", "content": user}]}).encode("utf-8")
        req = urllib.request.Request(url.rstrip("/") + "/chat/completions", data=body,
                                     headers={"Content-Type": "application/json", "Authorization": f"Bearer {key}"})
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return json.loads(r.read().decode("utf-8"))["choices"][0]["message"]["content"]
    return run


def default_provider(environ: Optional[dict] = None) -> tuple[Optional[Provider], str]:
    """The provider to use, and its name: the API from the environment if set, else Ollama."""
    env = environ if environ is not None else os.environ
    url, key = env.get("COUNSEL_API_URL"), env.get("COUNSEL_API_KEY")
    if url and key:
        return api_provider(url, key, env.get("COUNSEL_MODEL") or "gemini-flash-lite-latest"), "api"
    return ollama_provider(env.get("JARVIS_BRAIN_MODEL")), "ollama"


# ------------------------------------------------------------------ prompts and parsing
def load_prompt(task: str) -> str:
    return (PROMPTS / f"{task}.md").read_text(encoding="utf-8")


def fill(template: str, fields: dict) -> str:
    out = template
    for k, v in fields.items():
        out = out.replace("{{" + k + "}}", str(v)[:MAX_INPUT])
    return out


def extract_json(text: str) -> Optional[dict]:
    """The first JSON object in a model answer, fences and chatter tolerated."""
    m = re.search(r"\{.*\}", text or "", re.S)
    if not m:
        return None
    try:
        v = json.loads(m.group(0))
        return v if isinstance(v, dict) else None
    except ValueError:
        return None


def _clean_int(v, lo: int, hi: int) -> Optional[int]:
    try:
        n = int(round(float(v)))
    except (TypeError, ValueError):
        return None
    return n if lo <= n <= hi else None


# What a drafted question may never carry: the model writes questions and nothing that grades, answers or forecasts.
_DRAFT_BANNED_KEYS = ("answer", "answers", "solution", "solutions", "key", "grade", "score", "marks", "marking", "probability", "likelihood", "topic", "topics")
_DRAFT_BANNED_TEXT = re.compile(r"^\s*(?:answer|ans|solution|sol|marking scheme|hint)\s*[:.\-]", re.I)


def _check_drafts(data: dict, fields: dict) -> Optional[dict]:
    """{"questions": [text]} from the model's answer, or None. An answer that brings anything but questions (an answer,
    a solution, a grade, marks it made up, a probability, a topic of its own) is refused whole, not trimmed: a model that
    did not keep to the task once is not trusted for the rest of that answer."""
    if set(data) - {"questions"} or not isinstance(data.get("questions"), list):
        return None
    out = []
    for q in data["questions"]:
        if isinstance(q, dict):
            if any(k.lower() in _DRAFT_BANNED_KEYS for k in q) or set(q) - {"text", "question"}:
                return None
            q = q.get("text") or q.get("question")
        if not isinstance(q, str):
            return None
        q = re.sub(r"\s+", " ", q).strip()
        if _DRAFT_BANNED_TEXT.match(q) or re.search(r"\b(?:answer|solution)\s*:", q, re.I):
            return None
        if 15 <= len(q) <= 600 and re.search(r"[A-Za-z]{3}", q):
            out.append(q)
    return {"questions": out[:5]} if out else None


# A forecast is never the model's to make (plan 9.2.5): words that say how often or how surely something is set are
# refused in any text it writes, as is a mark count it put into the wording itself ("(5 marks)", "[5 M]").
_FORECAST = re.compile(r"\b(?:probab\w*|likel\w*|chance\w*|predict\w*|forecast\w*|expected|important\w*|frequently asked|sure to (?:come|appear))\b", re.I)
_MARKS_IN_TEXT = re.compile(r"[\(\[]\s*\d+(?:\.\d+)?\s*(?:marks?|m)\s*[\)\]]", re.I)
# an answer after other words, with or without a colon ("Final answer: 8 kHz", "the answer is 8 kHz")
_ANSWER_IN_TEXT = re.compile(r"\b(?:answer|solution|key)\s*:|\banswer\s+(?:is|=)", re.I)
_ZERO_WIDTH = re.compile(r"[­​-‏⁠﻿]")


def _plain(text: str) -> str:
    """The text the checks read (the stored text is left as written): NFKC folds full-width letters and colons to ASCII
    and zero-width marks are dropped, so "Ａｎｓｗｅｒ：" or "Ans​wer:" cannot slip past an ASCII pattern (review, 27 Nov)."""
    return _ZERO_WIDTH.sub("", unicodedata.normalize("NFKC", text))
_VARIANT_BANNED_KEYS = _DRAFT_BANNED_KEYS + ("unit", "difficulty", "chance", "confidence", "numbers", "value", "values")


def _check_variants(data: dict, fields: dict) -> Optional[dict]:
    """{"variants": [text]} from the model's answer, or None. Refused whole, as for drafts, when it brings anything but the
    wording of a question: an answer or key (a descriptive variant carries no key at all, so a number it computed can never
    pose as one), a grade, marks of its own, a topic or unit of its own, or a forecast word."""
    if set(data) - {"variants"} or not isinstance(data.get("variants"), list):
        return None
    # a word the original question itself uses ("the expected value of X", "the probability of error") is its subject, not a forecast
    own = {w.lower() for w in _FORECAST.findall(str(fields.get("stem") or ""))}
    out = []
    for v in data["variants"]:
        if isinstance(v, dict):
            if any(str(k).lower() in _VARIANT_BANNED_KEYS for k in v) or set(v) - {"text", "question"}:
                return None
            v = v.get("text") or v.get("question")
        if not isinstance(v, str):
            return None
        v = re.sub(r"\s+", " ", v).strip()
        p = _plain(v)
        if (_DRAFT_BANNED_TEXT.match(p) or _ANSWER_IN_TEXT.search(p)
                or any(w.lower() not in own for w in _FORECAST.findall(p)) or _MARKS_IN_TEXT.search(p)):
            return None
        if 15 <= len(v) <= 600 and re.search(r"[A-Za-z]{3}", v):
            out.append(v)
    return {"variants": out[:3]} if out else None


_RUBRIC_BANNED_KEYS = ("answer", "answers", "solution", "solutions", "key", "grade", "score", "probability", "likelihood",
                       "topic", "topics", "total", "student", "awarded")


def _check_rubric(data: dict, fields: dict) -> Optional[dict]:
    """{"points": [{text, marks}]} with 1 to 6 points, or None. The points may add up to something other than the question's
    marks: that is not refused here but shown to him with the difference (ww_pyq/rubric.py), because a split he can fix by
    hand is still a draft worth reading. What is refused whole: a point with no marks or marks over the question's, a full
    answer or a grade, anything that scores a student, and a forecast word."""
    if set(data) - {"points"} or not isinstance(data.get("points"), list) or not 1 <= len(data["points"]) <= 6:
        return None
    try:
        total = float(fields.get("marks"))
    except (TypeError, ValueError):
        return None
    own = {w.lower() for w in _FORECAST.findall(str(fields.get("stem") or ""))}
    out = []
    for p in data["points"]:
        if not isinstance(p, dict) or set(p) - {"text", "marks"} or any(str(k).lower() in _RUBRIC_BANNED_KEYS for k in p):
            return None
        text, marks = p.get("text"), p.get("marks")
        if not isinstance(text, str) or isinstance(marks, bool) or not isinstance(marks, (int, float)):
            return None
        text = re.sub(r"\s+", " ", text).strip()
        if not 3 <= len(text) <= 300 or not 0 < marks <= total:
            return None
        p = _plain(text)
        if (_DRAFT_BANNED_TEXT.match(p) or _ANSWER_IN_TEXT.search(p) or any(w.lower() not in own for w in _FORECAST.findall(p))
                or re.search(r"\b(?:the student|you) (?:scored|got|gets|earned)\b", p, re.I)):
            return None
        out.append({"text": text, "marks": round(float(marks), 2)})
    return {"points": out}


def _ids(value) -> list[str]:
    return [x for x in str(value or "").split(",") if x]


def _check_subject_pick(data: dict, fields: dict) -> Optional[dict]:
    """{"subject": id | "none"} from the model's answer, or None. Any key but "subject" refuses the answer whole (a model
    that adds a reason or a score has not kept to the task). A pick that is not one of his subject ids is not refused but
    dropped: {"subject": "", "dropped": what it said}, so the caller counts it and writes nothing (R-66)."""
    if set(data) != {"subject"} or not isinstance(data["subject"], str):
        return None
    v = data["subject"].strip()
    if v.lower() == "none":
        return {"subject": "none"}
    allowed = {a.lower(): a for a in _ids(fields.get("subject_ids"))}
    if v.lower() in allowed:
        return {"subject": allowed[v.lower()]}
    return {"subject": "", "dropped": v[:60]}


def _check_tag_topics(data: dict, fields: dict) -> Optional[dict]:
    """{"tags": [{q, topic}]} from the model's answer, or None. Refused whole when it brings anything but a question id and
    a topic id per row (a reason, a score, a unit of its own), names a question it was not given, or names one twice. A topic
    that is not one of the subject's own ids is dropped row by row ({"topic": "", "dropped": ...}), never written (R-68).
    Each row may also say `question: true|false` (wave EW11: solution sheets had been read as questions, 9 of 34 items
    were questions); it is kept only as a real true or false, and a row without it is read as not judged."""
    if set(data) != {"tags"} or not isinstance(data["tags"], list):
        return None
    qids, tids = set(_ids(fields.get("question_ids"))), set(_ids(fields.get("topic_ids")))
    out, seen = [], set()
    for row in data["tags"]:
        if not isinstance(row, dict) or set(row) not in ({"q", "topic"}, {"q", "topic", "question"}):
            return None
        q, topic = row["q"], row["topic"]
        if not isinstance(q, str) or not isinstance(topic, str):
            return None
        if "question" in row and not isinstance(row["question"], bool):
            return None
        q, topic = q.strip().upper(), topic.strip()
        if q not in qids or q in seen:
            return None
        seen.add(q)
        if topic.lower() == "none":
            r = {"q": q, "topic": "none"}
        elif topic.upper() in tids:
            r = {"q": q, "topic": topic.upper()}
        else:
            r = {"q": q, "topic": "", "dropped": topic[:60]}
        if "question" in row:
            r["question"] = row["question"]
        out.append(r)
    return {"tags": out}


_ANSWER_QUOTE_MAX = 600          # the prompt asks for at most 40 words, about 250 characters; past 600 it copied the answer


def _check_answer_check(data: dict, fields: dict) -> Optional[dict]:
    """{"points": [{n, met, quote}]} with exactly one row for each of the n_points rubric points, or None. Refused whole
    when it brings anything but n, met and quote (a score, marks, a total, a grade), names a point twice or one that does
    not exist, or leaves one out: a model that did not keep to the task once is not trusted for the rest of that answer.
    Whether a quote is really in his answer is not checked here but by the caller (ww_pyq/answers.py), against his full
    text; a met point with no quote comes back as it is and the caller sets it to not met."""
    try:
        n_points = int(fields.get("n_points"))
    except (TypeError, ValueError):
        return None
    if set(data) != {"points"} or not isinstance(data["points"], list) or len(data["points"]) != n_points:
        return None
    out, seen = [], set()
    for row in data["points"]:
        if not isinstance(row, dict) or not {"n", "met"} <= set(row) or set(row) - {"n", "met", "quote"}:
            return None
        n, met, quote = row["n"], row["met"], row.get("quote")
        if isinstance(n, bool) or not isinstance(n, int) or not 1 <= n <= n_points or n in seen or not isinstance(met, bool):
            return None
        if quote is not None and (not isinstance(quote, str) or len(quote) > _ANSWER_QUOTE_MAX):
            return None
        seen.add(n)
        out.append({"n": n, "met": met, "quote": quote.strip() if isinstance(quote, str) and quote.strip() else None})
    return {"points": sorted(out, key=lambda r: r["n"])}


def _check_level_pick(data: dict, fields: dict) -> Optional[dict]:
    """{"picks": [{id, level}], "dropped": n} from the model's answer, or None. Refused whole when it brings anything but
    an id and a level per row (a reason, a score, a topic of its own): a model that did not keep to the task once is not
    trusted for the rest of that answer. Row by row, an id it was not sent and a level that is not a whole number 1 to 5
    are dropped and counted. An id named twice with the same level is kept once; named with two levels, every row of it
    is dropped (the model did not decide). A dropped question stays without a level (R-75)."""
    if set(data) != {"picks"} or not isinstance(data["picks"], list):
        return None
    qids = set(_ids(fields.get("question_ids")))
    by_id: dict[str, list[int]] = {}
    dropped = 0
    for row in data["picks"]:
        if not isinstance(row, dict) or set(row) != {"id", "level"}:
            return None
        qid, level = row["id"], row["level"]
        qid = qid.strip().upper() if isinstance(qid, str) else ""
        if isinstance(level, float) and level.is_integer():
            level = int(level)
        if qid not in qids or isinstance(level, bool) or not isinstance(level, int) or not 1 <= level <= 5:
            dropped += 1
            continue
        by_id.setdefault(qid, []).append(level)
    out = []
    for qid, levels in by_id.items():
        if len(set(levels)) > 1:
            dropped += len(levels)
            continue
        dropped += len(levels) - 1
        out.append({"id": qid, "level": levels[0]})
    return {"picks": out, "dropped": dropped}


_SPLIT_MIN_QUESTION = 40        # ww_pyq/prep.MIN_TEXT: acceptance trusts nothing of 40 characters or fewer


def _fold(text: str) -> str:
    return re.sub(r"\s+", " ", text).strip()


def _check_solution_split(data: dict, fields: dict) -> Optional[dict]:
    """{"question", "answer"} copied from the item, or None. Refused whole when it brings anything but the two parts (a
    reason, marks, a topic) or a part that is not words. Not refused but dropped ({"question": "", "answer": "",
    "dropped": why}) when either part is not found in the item letter for letter after spaces are folded (case counts), the
    answer does not come after the question, or the question is 40 characters or fewer: so the model can only cut the
    item, never write a question of its own (R-86). Both parts empty is its way of saying the item holds no question."""
    if set(data) != {"question", "answer"} or not isinstance(data["question"], str) or not isinstance(data["answer"], str):
        return None
    q, a, item = _fold(data["question"]), _fold(data["answer"]), _fold(str(fields.get("item") or ""))
    if not q and not a:
        return {"question": "", "answer": "", "dropped": "none"}
    qi = item.find(q) if q else -1
    if qi < 0:
        return {"question": "", "answer": "", "dropped": "the question is not in the item as written"}
    if not a or item.find(a, qi + len(q)) < 0:
        return {"question": "", "answer": "", "dropped": "the answer is not after the question in the item"}
    if len(q) <= _SPLIT_MIN_QUESTION:
        return {"question": "", "answer": "", "dropped": f"the question is {_SPLIT_MIN_QUESTION} characters or fewer"}
    return {"question": q, "answer": a}


def check_output(task: str, data: dict, fields: dict) -> Optional[dict]:
    """The validated answer for a task, or None when the model's JSON has the wrong shape."""
    if task == "solution_split":
        return _check_solution_split(data, fields)
    if task == "answer_check":
        return _check_answer_check(data, fields)
    if task == "subject_pick":
        return _check_subject_pick(data, fields)
    if task == "tag_topics":
        return _check_tag_topics(data, fields)
    if task == "level_pick":
        return _check_level_pick(data, fields)
    if task == "question_drafts":
        return _check_drafts(data, fields)
    if task == "variant_descriptive":
        return _check_variants(data, fields)
    if task == "rubric_points":
        return _check_rubric(data, fields)
    if task == "grade_explain":
        score = _clean_int(data.get("score"), 0, 3)
        missing = [str(x)[:200] for x in data.get("missing") or [] if str(x).strip()][:5]
        if score is None:
            return None
        return {"score": score, "missing": missing, "note": str(data.get("note") or "")[:300]}
    if task == "quiz_from_text":
        qs = []
        for q in data.get("questions") or []:
            if isinstance(q, dict) and q.get("q") and q.get("a"):
                qs.append({"q": str(q["q"])[:300], "a": str(q["a"])[:300]})
        return {"questions": qs[:3]} if qs else None
    if task == "parse_day":
        ids = set(fields.get("counter_ids", "").split(","))
        counts = {}
        for k, v in (data.get("counts") or {}).items():
            n = _clean_int(v, 0, 500)
            if k in ids and n is not None:
                counts[k] = n
        items = [{"kind": str(i.get("kind"))[:20], "text": str(i.get("text"))[:200]} for i in data.get("items") or []
                 if isinstance(i, dict) and i.get("kind") and i.get("text")][:10]
        return {"counts": counts, "items": items} if counts or items else None
    if task == "summarise":
        lines = [str(x)[:300] for x in data.get("summary") or [] if str(x).strip()][:5]
        qs = [str(x)[:300] for x in data.get("questions") or [] if str(x).strip()][:3]
        return {"summary": lines, "questions": qs} if lines else None
    return None


# ------------------------------------------------------------------ the engine
def counsel(task: str, fields: dict, provider: Optional[Provider] = None, provider_name: str = "given") -> dict:
    if task not in TASKS:
        raise KeyError(f"no counsel task {task}")
    if not isinstance(fields, dict):
        raise ValueError("fields must be an object")
    if provider is None:
        provider, provider_name = default_provider()
    system, user = load_prompt(task).split("\n---\n", 1)
    user = fill(user, fields)
    base = {"engine": "counsel", "version": 1, "task": task, "provider": provider_name}
    try:
        raw = provider(system.strip(), user.strip())
    except Exception as e:                      # a model that is down is an answer, not a crash
        return {**base, "status": "no_model", "error": f"{type(e).__name__}: {e}"[:200],
                "say": "No model reachable. Start Ollama (Connect → Brain) or set COUNSEL_API_URL and COUNSEL_API_KEY."}
    data = extract_json(raw)
    out = check_output(task, data, fields) if data else None
    if out is None:
        return {**base, "status": "unparsed", "raw": (raw or "")[:1000],
                "say": "The model answered, but not in the shape asked. The raw answer is kept."}
    return {**base, "status": "ok", **out}
