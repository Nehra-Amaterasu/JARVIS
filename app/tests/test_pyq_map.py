"""Wave EW16 S2: the topic map of a subject and his description of the paper (ww_pyq/topic_map.py; R-94 and R-95 in
routes_ww_pyq_map.py). The order inside a unit is counted from the papers on file, a model's draft is never a paper
that set a topic, his own word for a topic is read from the plan store, and the pattern stays his description.

Every subject, paper, question and note here is invented; the store is a Store under tmp_path and the plan a fake.
"""
from __future__ import annotations

import json
import re
from types import SimpleNamespace

import pytest
from fastapi import FastAPI
from starlette.testclient import TestClient

from jarvis_app import routes_ww_pyq_map as R
from jarvis_app.security import Guard
from jarvis_app.server import create_app
from jarvis_app.ww_pyq import store as store_mod
from jarvis_app.ww_pyq import topic_map
from jarvis_app.ww_pyq.store import Store
from test_pyq_prep import SUBJECTS, add_q, envelope, paper

P = "/api/mission/pyq"
ASK = "Explain the invented idea of {} in a few lines of plain words, with one made-up example."


class Plan:
    def __init__(self):
        self.state = {}

    def academics(self):
        subs = json.loads(json.dumps(SUBJECTS))
        subs[0]["exam_date"] = "2031-03-20"
        return {"subjects": subs}

    def load(self, today=None):
        return self.state


@pytest.fixture()
def env(tmp_path, monkeypatch):
    st = Store(tmp_path / "pyq")
    monkeypatch.setattr(store_mod, "default_store", lambda: st)
    app = FastAPI()
    plan = Plan()
    R.register(app, SimpleNamespace(plan=plan), SimpleNamespace(publish=lambda *a, **k: None))
    with TestClient(app) as c:
        yield SimpleNamespace(c=c, st=st, plan=plan)


def seed(env) -> dict:
    """signals, unit 1: aliasing set as a 7 by two papers; sampling theorem as a 7 by one and as a 2 by the other.
    Unit 2: window design set once with 4 marks; low pass filter only drafted by the model."""
    st = env.st
    p1, p2 = paper(st, "Invented test one", "signals"), paper(st, "Invented test two", "signals")
    q = [add_q(st, p1, ASK.format("aliasing"), marks=7, unit=1, topic="aliasing"),
         add_q(st, p2, ASK.format("aliasing again"), marks=10, unit=1, topic="aliasing"),
         add_q(st, p1, ASK.format("sampling"), marks=7, unit=1, topic="sampling theorem"),
         add_q(st, p2, ASK.format("sampling in short"), marks=2, unit=1, topic="sampling theorem"),
         add_q(st, p1, ASK.format("windows"), marks=4, unit=2, topic="window design"),
         add_q(st, p1, ASK.format("a drafted filter"), marks=2, unit=2, topic="low pass filter", origin="model-draft")]
    st.update_questions(q, {"status": "accepted"}, "hand")
    wrong = add_q(st, p2, ASK.format("a wrong filter"), marks=7, unit=2, topic="low pass filter")
    st.update_questions([wrong], {"status": "accepted", "flag": "wrong"}, "hand")
    add_q(st, p2, ASK.format("a waiting filter"), marks=7, unit=2, topic="low pass filter")          # pending: not counted
    return {"p1": p1, "p2": p2}


def get(env, path, **params):
    r = env.c.get(f"{P}/{path}", params=params)
    assert r.status_code == 200, r.text
    envelope(r.json())
    return r.json()


def test_the_docstring_lists_every_mounted_route_and_no_other():
    app = create_app(Guard(8777, "t" * 32, extra_hosts=["testserver"]), autostart_aankhen="off", features=["ww_pyq_map"])
    mounted = {(m, r.path) for r in app.routes if getattr(r, "path", "") in ("/api/mission/pyq/map", "/api/mission/pyq/pattern")
               for m in (getattr(r, "methods", None) or ()) if m != "HEAD"}
    rows = set(re.findall(r"^\s{2,}(GET|POST|PUT|PATCH|DELETE)\s+(/api/[^\s?]+)", R.__doc__, re.M))
    assert mounted == rows and len(rows) == 3


def test_marks_are_read_to_the_nearest_slot_the_larger_on_a_tie():
    slots = [2, 5, 7]
    assert [topic_map.slot_of(m, slots) for m in (1, 2, 3, 4, 5, 6, 7, 10, 2.5)] == ["2", "2", "2", "5", "5", "7", "7", "7", "2"]
    assert topic_map.slot_of(None, slots) == "other" and topic_map.slot_of(True, slots) == "other"


def test_the_order_in_a_unit_is_counted_from_the_papers_on_file(env):
    seed(env)
    j = get(env, "map", subject="signals")
    u1, u2 = j["units"]
    assert [(t["topic"], t["order"], t["counted"]) for t in u1["topics"]] == [("aliasing", 1, True), ("sampling theorem", 2, True)]
    assert u1["topics"][0]["why"] == {"set_as": {"7": 2, "5": 0, "2": 0, "other": 0}, "papers": 2, "drafted": 0}
    assert u1["topics"][1]["why"]["set_as"] == {"7": 1, "5": 0, "2": 1, "other": 0}
    assert [(s["marks"], s["choice"], s["candidates"]) for s in u1["slots"]] == [
        (7, True, ["1|aliasing", "1|sampling theorem"]), (5, True, []), (2, False, ["1|sampling theorem"])]
    # a 4-mark question is the 5-mark kind; a topic the model only drafted for follows, though the syllabus lists it first
    assert [(t["topic"], t["counted"], t["why"]["set_as"]["5"], t["why"]["drafted"]) for t in u2["topics"]] == [
        ("window design", True, 1, 0), ("low pass filter", False, 0, 1)]
    assert u2["topics"][1]["has"] == {"questions": 0, "drafts": 1, "note": False, "answers": False}
    assert j["totals"] == {"topics": 4, "counted": 3, "papers": 2,
                           "by_state": {"none": 4, "started": 0, "practised": 0, "completed": 0, "mastered": 0}}
    assert "3 of 4 topics were set by a paper on file" in j["reason"] and "You have marked no topic yet." in j["reason"]
    assert j["exam"]["date"] == "2031-03-20" and isinstance(j["exam"]["days_left"], int)


def test_a_made_variant_is_not_a_paper_that_set_a_topic(env):
    """The review of 30 Nov: an accepted variant (origin "template") raised `counted`, `papers` and the slot order."""
    ids = seed(env)
    before = get(env, "map", subject="signals")
    v = add_q(env.st, ids["p1"], ASK.format("a made variant of a filter"), marks=7, unit=2, topic="low pass filter", origin="template")
    env.st.update_questions([v], {"status": "accepted"}, "hand")
    after = get(env, "map", subject="signals")
    assert after["totals"] == before["totals"] and after["units"] == before["units"]
    assert get(env, "pattern", subject="signals")["seen"]["marks"] == {"7": 2, "10": 1, "2": 1, "4": 1}


def test_his_word_for_a_topic_is_read_from_the_plan_and_old_words_still_read(env):
    seed(env)
    env.plan.state = {"exam_prep": {"signals": {"topics": {"1|aliasing": {"state": "learned", "date": "2031-01-02"},
                                                           "2|window design": {"state": "practised", "date": "2031-01-03"},
                                                           "1|sampling theorem": {"state": "nonsense"}}}}}
    j = get(env, "map", subject="signals")
    got = {t["key"]: (t["state"], t["state_at"]) for u in j["units"] for t in u["topics"]}
    assert got["1|aliasing"] == ("completed", "2031-01-02") and got["2|window design"] == ("practised", "2031-01-03")
    assert got["1|sampling theorem"][0] == "none"
    assert j["totals"]["by_state"] == {"none": 2, "started": 0, "practised": 1, "completed": 1, "mastered": 0}
    assert "You marked 1 practised, 1 completed." in j["reason"]


def test_a_note_on_file_shows_and_a_flagged_or_unreadable_one_does_not(env):
    seed(env)
    d = env.st.root / "notes"
    d.mkdir()
    (d / "signals.json").write_text(json.dumps({"topics": {
        "1|aliasing": {"note": "Invented note.", "practice": [{"marks": 2, "question": "q", "answer": "a"}]},
        "1|sampling theorem": {"note": "Invented note.", "practice": [], "flag": "wrong"}}}), encoding="utf-8")
    j = get(env, "map", subject="signals")
    has = {t["key"]: t["has"] for u in j["units"] for t in u["topics"]}
    assert (has["1|aliasing"]["note"], has["1|aliasing"]["answers"]) == (True, True)
    assert (has["1|sampling theorem"]["note"], has["2|window design"]["note"]) == (False, False)
    (d / "signals.json").write_text("{ not json", encoding="utf-8")
    assert not any(t["has"]["note"] for u in get(env, "map", subject="signals")["units"] for t in u["topics"])


def test_the_pattern_is_his_description_and_what_papers_print_stands_beside_it(env):
    seed(env)
    j = get(env, "pattern", subject="signals")
    assert j["pattern"]["set_by"] == "default" and j["pattern"]["total"] == 70 and j["pattern"]["units"] == 5
    assert [s["marks"] for s in j["pattern"]["slots"]] == [2, 5, 7]
    assert j["seen"] == {"papers": 2, "marks": {"7": 2, "10": 1, "2": 1, "4": 1}, "printed_totals": {}}     # no draft, no flagged one
    assert "not saved by you yet" in j["reason"]
    bad = {"units": 5, "slots": [{"marks": 2}, {"marks": 10, "choice": True}], "total": 70}
    r = env.c.put(f"{P}/pattern", json=bad)
    assert r.status_code == 400 and "add up to 60" in r.json()["detail"]
    for body in ({"units": 0, "slots": [{"marks": 2}]}, {"units": 5, "slots": []}, {"units": 5, "slots": [{"marks": 2}, {"marks": 2}]},
                 {"units": 5}, {"units": 5, "slots": [{"marks": 2, "choice": "yes"}]}, {"units": 5, "slots": [{"marks": 2}], "x": 1}):
        assert env.c.put(f"{P}/pattern", json=body).status_code == 400, body
    r = env.c.put(f"{P}/pattern", json={**bad, "total": 60})
    assert r.status_code == 200 and r.json()["pattern"]["set_by"] == "you" and r.json()["reason"].startswith("As you described the paper")
    u1 = get(env, "map", subject="signals")["units"][0]                 # the map counts in his slots now: 7 and 10 are the 10
    assert u1["topics"][0]["why"]["set_as"] == {"10": 2, "2": 0, "other": 0}


def test_the_refusals_and_a_subject_without_units(env):
    assert env.c.get(f"{P}/map").status_code == 400
    assert env.c.get(f"{P}/map", params={"subject": "nowhere"}).status_code == 404
    assert env.c.get(f"{P}/pattern", params={"subject": "nowhere"}).status_code == 404
    j = get(env, "map", subject="empty")
    assert j["state"] == "waiting" and j["units"] == [] and "no unit list yet" in j["reason"]
    j = get(env, "map", subject="circuits")                             # units, no paper: syllabus order, said so
    assert j["state"] == "live" and j["totals"]["counted"] == 0 and "No paper on file set a topic" in j["reason"]
    assert j["exam"] is None


def test_days_left_is_counted_from_the_day_given():
    sub = {"id": "signals", "name": "Signals", "exam_date": "2031-03-20", "units": SUBJECTS[0]["units"]}
    m = topic_map.build(sub, [], [], {}, {}, topic_map.load(SimpleNamespace(root="Z:/nowhere")), today="2031-03-10")
    assert m["exam"] == {"date": "2031-03-20", "days_left": 10}
