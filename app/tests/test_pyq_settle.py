"""Wave EW16 S1: the desk settled by rule (ww_pyq/settle.py; R-92 and R-93 in routes_ww_pyq_prep.py), so he reviews no
list. What R-70 would take is accepted, what lacks only its marks is accepted as "not read", what lacks a unit and
topic waits for the tagging step, and what is not a question a paper set is set aside; one request undoes it.

Every paper and question here is invented; the store is a Store under tmp_path, the plan a fake. Nothing reads the real
data directory, the network or a model.
"""
from __future__ import annotations

from types import SimpleNamespace

import pytest
from fastapi import FastAPI
from starlette.testclient import TestClient

from jarvis_app import routes_ww_pyq, routes_ww_pyq_prep
from jarvis_app.routes_ww_pyq import HELD_REASONS
from jarvis_app.ww_pyq import assign, prep, settle, tonight
from jarvis_app.ww_pyq import store as store_mod
from jarvis_app.ww_pyq.store import NOT_PRINTED, NOT_READ, Store
from test_pyq_prep import FakePlan, add_q, envelope, fake_cli, paper

P = "/api/mission/pyq"
B = f"{P}/prep"
LONG = "Explain the invented idea of aliasing in a few lines of plain words, with one made-up example."


@pytest.fixture()
def env(tmp_path, monkeypatch):
    st = Store(tmp_path / "pyq")
    monkeypatch.setattr(store_mod, "default_store", lambda: st)
    monkeypatch.setattr(prep, "_cli", lambda: fake_cli())
    monkeypatch.setattr(assign, "load_manifest", lambda: ({"courses": {}, "files": {}}, ""))
    app = FastAPI()
    svc, bus = SimpleNamespace(plan=FakePlan()), SimpleNamespace(publish=lambda *a, **k: None)
    for mod in (routes_ww_pyq, routes_ww_pyq_prep):
        mod.register(app, svc, bus)
    with TestClient(app) as c:
        yield SimpleNamespace(c=c, st=st, app=app)


def seed(env) -> dict:
    """One paper of `signals` with a question of each fate, a solution sheet, a question bank, and a paper of `circuits`."""
    st = env.st
    p1 = paper(st, "Invented unit test one", "signals")
    sol = paper(st, "Invented unit test one solution", "signals")
    bank = paper(st, "Invented collection", "signals")
    assert env.c.patch(f"{P}/papers/{bank}", json={"role": "question_bank"}).status_code == 200
    assert env.c.patch(f"{P}/papers/{sol}", json={"role": "solution"}).status_code == 200
    other = paper(st, "Invented network test", "circuits")
    tag = {"unit": 1, "topic": "aliasing"}
    q = {
        "ok": add_q(st, p1, LONG, **tag),
        "nomarks": add_q(st, p1, LONG + " Second.", marks=None, **tag),
        "untagged": add_q(st, p1, LONG + " Third."),
        "short": add_q(st, p1, "Q1 (a)", **tag),
        "byhand": add_q(st, p1, LONG + " Fourth.", **tag),
        "draft": add_q(st, p1, LONG + " Fifth.", origin="model-draft", **tag),
        "solitem": add_q(st, sol, LONG + " Sixth.", **tag),
        "bank": add_q(st, bank, LONG + " Seventh.", marks=None, **tag),
        "other": add_q(st, other, "Explain the invented thevenin theorem in a few lines of plain words here.", unit=1,
                       topic="thevenin theorem"),
    }
    ids = {k: (v if isinstance(v, str) else v["id"]) for k, v in q.items()}
    st.update_questions([ids["byhand"]], {"status": "rejected"}, "hand")
    return {"papers": {"p1": p1, "sol": sol, "bank": bank, "other": other}, **ids}


def by_id(env) -> dict:
    return {q["id"]: q for q in env.st.list_questions()}


def post(env, path="settle", **body):
    r = env.c.post(f"{B}/{path}", json=body)
    assert r.status_code == 200, r.text
    envelope(r.json())
    return r.json()


def test_a_dry_run_counts_and_writes_nothing(env):
    ids = seed(env)
    before = by_id(env)
    j = post(env)
    assert j["applied"] is False and j["taken"] == 4 and j["marks_not_read"] == 1 and j["marks_not_printed"] == 1
    assert j["waits"] == {"no unit and topic": 1} and sum(j["aside"].values()) == 2
    assert set(j["aside"]) <= set(HELD_REASONS) and j["reason"].startswith("Would take 4 questions by rule")
    assert by_id(env) == before and ids["ok"] in before


def test_apply_settles_every_waiting_question_and_leaves_none_for_him(env):
    ids = seed(env)
    j = post(env, apply=True)
    q = by_id(env)
    for k in ("ok", "nomarks", "bank", "other"):
        assert (q[ids[k]]["status"], q[ids[k]]["status_by"], q[ids[k]]["accepted_by"], q[ids[k]]["settled"]) == (
            "accepted", "rule", "rule", "taken"), k
    assert q[ids["nomarks"]]["marks_source"] == NOT_READ and q[ids["nomarks"]]["marks"] is None
    assert q[ids["bank"]]["marks_source"] == NOT_PRINTED
    assert tonight.can_stand(q[ids["nomarks"]])                      # it may stand on a sheet; he gives out_of when he marks it
    for k, why in (("short", "40 characters or fewer"), ("solitem", "a solution sheet")):
        assert (q[ids[k]]["status"], q[ids[k]]["status_by"], q[ids[k]]["settled"], q[ids[k]]["set_aside"]) == (
            "rejected", "rule", "aside", why), k
    assert q[ids["untagged"]]["status"] == "pending" and "settled" not in q[ids["untagged"]]
    assert q[ids["draft"]]["status"] == "pending"                    # the drafts switch (R-89) decides a draft, not this rule
    assert q[ids["byhand"]]["status_by"] == "hand" and "settled" not in q[ids["byhand"]]
    assert j["applied"] is True and j["taken"] == 4 and j["counts"]["accepted"] == j["before"]["accepted"] + 4
    assert "none for you" in j["reason"] and "Undo returns all of it" in j["reason"]
    again = post(env, apply=True)                                    # a second run finds nothing new
    assert again["taken"] == 0 and again["aside"] == {} and again["waits"] == {"no unit and topic": 1}


def test_a_whole_accept_no_longer_dies_on_one_unmarked_question(env):
    """The fault he saw on 30 Nov: R-07 is all or none and answered 400 "Give its marks first." for the batch."""
    ids = seed(env)
    r = env.c.patch(f"{P}/questions", json={"ids": [ids["ok"], ids["nomarks"]], "set": {"status": "accepted"}})
    assert r.status_code == 400 and "marks" in r.json()["detail"]
    post(env, apply=True)
    q = by_id(env)
    assert q[ids["ok"]]["status"] == q[ids["nomarks"]]["status"] == "accepted"


def test_undo_returns_what_the_rule_settled_and_leaves_what_he_touched(env):
    ids = seed(env)
    post(env, apply=True)
    r = env.c.patch(f"{P}/questions", json={"ids": [ids["short"]], "set": {"status": "accepted"}})   # he takes one back himself
    assert r.status_code == 200, r.text
    j = post(env, "settle/undo")
    q = by_id(env)
    assert j["returned"] == 5 and "Returned 5 questions" in j["reason"]
    for k in ("ok", "nomarks", "bank", "other", "solitem"):
        assert q[ids[k]]["status"] == "pending" and q[ids[k]]["settled"] == "" and q[ids[k]]["set_aside"] == "", k
    assert q[ids["nomarks"]]["marks_source"] == "missing"
    assert (q[ids["short"]]["status"], q[ids["short"]]["status_by"]) == ("accepted", "hand")
    assert post(env, "settle/undo")["returned"] == 0


def test_undo_leaves_a_question_he_edited_without_changing_its_status(env):
    """The review of 30 Nov: "not touched" was judged by status_by alone, so marks he typed on a taken question, or a
    topic he changed, went back to waiting with it."""
    ids = seed(env)
    post(env, apply=True)
    assert env.c.patch(f"{P}/questions", json={"ids": [ids["nomarks"]], "set": {"marks": 7}}).status_code == 200
    assert env.c.patch(f"{P}/questions", json={"ids": [ids["ok"]], "set": {"topic": "sampling theorem"}}).status_code == 200
    q = by_id(env)
    assert q[ids["nomarks"]]["settled"] == "" and q[ids["ok"]]["settled"] == ""          # a hand write takes it from the rule
    env.st.update_questions([ids["bank"]], {"marks": 5}, "rule")                          # as a build older than that rule
    assert by_id(env)[ids["bank"]]["settled"] == "taken"                                  # would have left it: marked by hand
    j = post(env, "settle/undo")
    q = by_id(env)
    assert j["returned"] == 3                                                             # other, short, solitem
    for k in ("nomarks", "ok", "bank"):
        assert q[ids[k]]["status"] == "accepted", k
    assert (q[ids["nomarks"]]["marks"], q[ids["ok"]]["topic"]) == (7, "sampling theorem")


def test_a_question_set_aside_and_then_taken_by_him_drops_the_rule_s_reason(env):
    ids = seed(env)
    post(env, apply=True)
    assert env.c.patch(f"{P}/questions", json={"ids": [ids["short"]], "set": {"status": "accepted"}}).status_code == 200
    q = by_id(env)[ids["short"]]
    assert (q["status"], q["status_by"], q["settled"], q["set_aside"]) == ("accepted", "hand", "", "")


def test_after_the_tagger_what_still_has_no_topic_is_settled_too(env):
    """1 Dec, his store: 118 still waited, the model placed 1; 47 knew their unit. A unit alone keeps a question as one
    of that unit; neither unit nor topic sets it aside. Until then (the default) they wait and are nobody's to review."""
    ids = seed(env)
    p1 = ids["papers"]["p1"]
    unit_only = add_q(env.st, p1, LONG + " Eighth.", unit=2)
    unit_no_marks = add_q(env.st, p1, LONG + " Ninth.", marks=None, unit=2)
    first = post(env, apply=True)                  # the one that lacks its marks too is taken here: marks are asked first
    assert first["waits"] == {"no unit and topic": 2} and by_id(env)[unit_no_marks]["marks_source"] == NOT_READ
    j = post(env, apply=True, untagged="settle")
    q = by_id(env)
    assert (j["taken"], j["unit_only"], j["marks_not_read"], j["aside"], j["waits"]) == (1, 1, 0, {"no unit and topic": 1}, {})
    assert (q[unit_only]["status"], q[unit_only]["settled"], q[unit_only]["topic"]) == ("accepted", "taken", "")
    assert (q[ids["untagged"]]["status"], q[ids["untagged"]]["set_aside"]) == ("rejected", "no unit and topic")
    assert "1 with a unit and no topic, kept as questions of the unit" in j["reason"] and "Nothing waits for you." in j["reason"]
    assert env.c.post(f"{B}/settle", json={"untagged": "all"}).status_code == 400
    assert post(env, "settle/undo")["returned"] == 9                 # the six of the first run and these three


def test_a_question_set_aside_comes_back_when_the_rule_would_take_it(env):
    ids = seed(env)
    post(env, apply=True)
    sol = ids["papers"]["sol"]
    assert env.c.patch(f"{P}/papers/{sol}", json={"role": "paper"}).status_code == 200     # it was a paper after all
    j = post(env, apply=True)
    q = by_id(env)[ids["solitem"]]
    assert j["brought_back"] == 1 and j["taken"] == 1 and (q["status"], q["settled"], q["set_aside"]) == ("accepted", "taken", "")


def test_one_subject_only_and_the_refusals(env):
    ids = seed(env)
    j = post(env, subject="circuits", apply=True)
    q = by_id(env)
    assert j["taken"] == 1 and q[ids["other"]]["status"] == "accepted" and q[ids["ok"]]["status"] == "pending"
    assert env.c.post(f"{B}/settle", json={"subject": "nowhere"}).status_code == 404
    assert env.c.post(f"{B}/settle", json={"apply": "yes"}).status_code == 400
    assert env.c.post(f"{B}/settle", json={"everything": True}).status_code == 400
    env.app.state.pyq_prep_job.running = lambda: True
    assert env.c.post(f"{B}/settle", json={"apply": True}).status_code == 409
    assert env.c.post(f"{B}/settle/undo", json={}).status_code == 409
    assert env.c.post(f"{B}/settle", json={}).status_code == 200            # a dry run writes nothing, so it may answer


def test_the_sentence_reads_from_the_counts_alone():
    s = settle.sentence({"applied": True, "taken": 1, "marks_not_read": 1, "marks_not_printed": 0, "brought_back": 0,
                         "aside": {"a solution sheet": 3, "not a question": 2}, "waits": {}})
    assert s == ("Took 1 question by rule (1 with marks not read from the paper) and set 5 aside as not a question to practise "
                 "(3 a solution sheet, 2 not a question). Nothing waits for you. Undo returns all of it to waiting.")
