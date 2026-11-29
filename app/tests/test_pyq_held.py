"""R-06 says what acceptance by rule held back (wave EW14 W2): `held` on each pending question, `held=1|0`, `held_counts`.

Every paper and question here is invented. The reasons are the ones prep.why_not_trusted gives (R-70), word for word:
a test pins the set to prep.py so a change there fails here, loudly, before a screen prints a reason it does not know.
"""
from __future__ import annotations

import ast
import hashlib
import inspect
import textwrap
from collections import Counter

import pytest
from fastapi import FastAPI
from starlette.testclient import TestClient

from jarvis_app import routes_ww_pyq as R
from jarvis_app.ww_pyq import prep
from jarvis_app.ww_pyq.store import Store

P = "/api/mission/pyq"
LONG = "Explain, with a neat sketch, how an invented signal is sampled and what the sampling theorem says about it."


def _paper(st, n, **meta):
    return st.add_paper({"sha256": hashlib.sha256(f"invented {n}".encode()).hexdigest(), "title": f"Invented paper {n}",
                         "kind": "pdf", "method": "text-layer", "subject": "signals", "pages": 1, **meta})


def _q(**kw):
    return {"text": LONG, "text_status": "verified", "marks": 5, "unit": 1, "topic": "aliasing", **kw}


@pytest.fixture()
def env(tmp_path, monkeypatch):
    st = Store(tmp_path / "pyq")
    paper = _paper(st, 1)
    ids = st.add_questions(paper, [
        _q(),                                                  # the rule would take it
        _q(text="Explain aliasing in brief, please."),          # 34 characters
        _q(not_question=True),
        _q(marks=None),
        _q(unit=None, topic=""),
        _q(text_status="unverified"),                          # OCR text
        _q(), _q()])                                           # accepted and rejected below
    st.update_question(ids[6], {"status": "accepted"})
    st.update_question(ids[7], {"status": "rejected"})
    # a plain item of a solution sheet, and a question split out of one at an inline marker (wave EW14 W4)
    sol = st.add_questions(_paper(st, 2, role="solution"), [_q(), _q(origin="solution", split_marker="inline")])
    notes = st.add_questions(_paper(st, 3, role="notes"), [_q()])
    nosub = st.add_questions(_paper(st, 4, subject=""), [_q()])
    monkeypatch.setattr(R, "_store", lambda: st)
    app = FastAPI()
    R.register(app, None, None)
    want = {ids[0]: "", ids[1]: "40 characters or fewer", ids[2]: "not a question", ids[3]: "no marks",
            ids[4]: "no unit and topic", ids[5]: "not from a text layer", ids[6]: None, ids[7]: None,
            sol[0]: "a solution sheet", sol[1]: "split from a solution sheet", notes[0]: "notes, not a paper",
            nosub[0]: "no subject"}
    return TestClient(app), st, want


def test_every_question_carries_held_and_pending_ones_say_the_first_reason(env):
    c, st, want = env
    j = c.get(f"{P}/questions", params={"limit": 500}).json()
    assert j["state"] == "live" and j["total"] == len(want)
    assert {q["id"]: q["held"] for q in j["items"]} == want
    assert j["held_counts"] == {r: 1 for r in R.HELD_REASONS}
    assert set(want.values()) - {"", None} == set(R.HELD_REASONS)        # the store above meets every reason once


def test_held_1_and_0_filter_and_total_and_counts_follow_the_filter(env):
    c, st, want = env
    j = c.get(f"{P}/questions", params={"held": "1", "limit": 500}).json()
    assert j["total"] == 9 and {q["held"] for q in j["items"]} == set(R.HELD_REASONS)
    assert sum(j["held_counts"].values()) == 9
    j = c.get(f"{P}/questions", params={"held": "0"}).json()
    assert j["total"] == 1 and [q["held"] for q in j["items"]] == [""] and j["held_counts"] == {}
    # the counts are over the whole filter, not one page
    j = c.get(f"{P}/questions", params={"held": "1", "limit": 2, "offset": 1}).json()
    assert len(j["items"]) == 2 and j["total"] == 9 and sum(j["held_counts"].values()) == 9
    # held with another filter: accepted questions carry null, so none is held
    j = c.get(f"{P}/questions", params={"held": "1", "status": "accepted"}).json()
    assert j["total"] == 0 and j["items"] == [] and j["held_counts"] == {}
    j = c.get(f"{P}/questions", params={"subject": "signals", "held": "1"}).json()
    assert j["total"] == 8 and "no subject" not in j["held_counts"]
    for bad in ("2", "yes", "true"):
        assert c.get(f"{P}/questions", params={"held": bad}).status_code == 400, bad


def test_one_call_reads_the_papers_once_and_each_question_file_once(env, monkeypatch):
    c, st, _ = env
    reads, papers = Counter(), Counter()
    real_q, real_p = Store._questions_of, Store.list_papers

    def q(self, pid):
        reads[pid] += 1
        return real_q(self, pid)

    def p(self, *a, **k):
        papers["n"] += 1
        return real_p(self, *a, **k)

    def never(*a, **k):
        raise AssertionError("a store lookup per question")

    monkeypatch.setattr(Store, "_questions_of", q)
    monkeypatch.setattr(Store, "list_papers", p)
    monkeypatch.setattr(Store, "crop_path", never)
    monkeypatch.setattr(Store, "get_question", never)
    monkeypatch.setattr(Store, "get_paper", never)
    assert c.get(f"{P}/questions", params={"held": "1"}).status_code == 200
    assert papers["n"] == 1 and max(reads.values()) == 1


def _returned_reasons() -> set:
    """Every string prep.why_not_trusted can return, read from its source (an f-string evaluated with prep's names)."""
    tree = ast.parse(textwrap.dedent(inspect.getsource(prep.why_not_trusted)))
    out = set()
    for node in ast.walk(tree):
        if isinstance(node, ast.Return) and node.value is not None:
            # eval of an expression from this repo's own prep.py (a string or an f-string of its constants), never input
            out.add(eval(compile(ast.Expression(node.value), "<why_not_trusted>", "eval"), vars(prep)))
    return out


def test_the_nine_reasons_are_exactly_the_ones_prep_returns_for_a_pending_question():
    # if prep.why_not_trusted gains, loses or rewords a reason, R-06 and the screen must change with it
    assert _returned_reasons() - {"", "not pending"} == set(R.HELD_REASONS)
    assert len(R.HELD_REASONS) == 9 and prep.MIN_TEXT == 40
    assert R.HELD_REASONS[:2] == ("a solution sheet", "split from a solution sheet")    # in prep's order
