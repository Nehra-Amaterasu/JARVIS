"""Wave EW15 S2: his subjects for now (ww_pyq/focus.py, R-88 in routes_ww_pyq_focus.py) and the evening sheet that takes
the nearest paper among them (routes_ww_pyq_tonight.py, R-55 `passed_over`).

Every subject, paper and question is invented; the store and the plan live under tmp_path, the date sheet comes through
JARVIS_ENGINE_INPUTS. Nothing reads the real data directory, the network or a model.
"""
from __future__ import annotations

import re
from datetime import timedelta

import pytest
from starlette.testclient import TestClient

from jarvis_app import routes_ww_pyq_focus as R
from jarvis_app.security import Guard
from jarvis_app.server import create_app
from jarvis_app.ww_pyq import focus
from jarvis_app.ww_pyq import store as store_mod
from jarvis_app.ww_pyq.store import Store
from test_pyq_tonight import IN4, TODAY, TOKEN, bank, envelope, make_plan, write_exams

P = "/api/mission/pyq"
F = f"{P}/focus"
IN2 = (TODAY + timedelta(days=2)).isoformat()


@pytest.fixture()
def env(tmp_path, monkeypatch):
    disk = tmp_path / "disk-bank"
    disk.mkdir()
    monkeypatch.setenv("WW_BANK_DIR", str(disk))
    st = Store(tmp_path / "pyq")
    monkeypatch.setattr(store_mod, "default_store", lambda: st)
    # maths sits first, in two days, and has no question; signals in four days has a bank
    write_exams(tmp_path, [{"id": "cie-mat", "subject": "maths", "title": "Maths mid", "date": IN2, "kind": "cie", "max": 20},
                           {"id": "cie-sig", "subject": "signals", "title": "Signals mid", "date": IN4, "kind": "cie", "max": 20}])
    monkeypatch.setenv("JARVIS_ENGINE_INPUTS", str(tmp_path / "inputs.json"))
    app = create_app(Guard(8777, TOKEN, extra_hosts=["testserver"]), autostart_aankhen="off",
                     features=["ww_pyq_tonight", "ww_pyq_patterns", "ww_pyq_focus"])
    app.state.svc.plan = make_plan(tmp_path)
    with TestClient(app) as c:
        c.headers.update({"X-Jarvis-Token": TOKEN})
        yield c, st


def test_the_route_table_is_true():
    rows = set(re.findall(r"^\s{2,}(GET|POST|PUT|PATCH|DELETE)\s+(/api/\S+)", R.__doc__, re.M))
    assert rows == {("GET", F), ("PUT", F)}


def test_focus_starts_empty_is_checked_whole_and_says_who_set_it(env):
    c, st = env
    j = c.get(F).json()
    envelope(j)
    assert j["focus"]["subjects"] == [] and j["focus"]["set_by"] == "default" and "every subject" in j["reason"]
    assert {s["id"] for s in j["subjects"]} == {"signals", "maths"} and not any(s["in_focus"] for s in j["subjects"])
    for bad in ({"subjects": ["nope"]}, {"subjects": "signals"}, {"subjects": [3]}, {}, {"subjects": ["signals"], "order": "marks"},
                {"subjects": ["signals"], "colour": "red"}, {"subjects": ["x"] * 51}):
        r = c.put(F, json=bad)
        assert r.status_code == 400, bad
    assert not (st.root / focus.FILE).exists()                              # nothing was written
    j = c.put(F, json={"subjects": ["SIGNALS", "signals"]}).json()
    envelope(j)
    assert j["focus"]["subjects"] == ["signals"] and j["focus"]["set_by"] == "you" and j["focus"]["order"] == "date"
    assert [s["id"] for s in j["subjects"] if s["in_focus"]] == ["signals"]
    assert c.get(F).json()["focus"]["subjects"] == ["signals"]
    (st.root / focus.FILE).write_text("{not json", encoding="utf-8")         # a broken file is no focus, not a guess
    assert c.get(F).json()["focus"] == {"subjects": [], "order": "date", "set_by": "default", "updated": ""}


def test_the_sheet_takes_the_nearest_focus_paper_and_names_the_one_it_passed_over(env):
    c, st = env
    bank(st)
    c.put(f"{P}/tonight/settings", json={"on": True})
    j = c.get(f"{P}/tonight").json()                                         # no focus: maths is nearest, and has nothing
    assert j["state"] == "waiting" and "Maths" in j["reason"] and j["passed_over"] == [] and j["focus"] == []
    c.put(F, json={"subjects": ["signals"]})
    j = c.get(f"{P}/tonight").json()
    envelope(j)
    assert j["state"] == "live" and "Signals" in j["reason"] and j["focus"] == ["signals"]
    assert j["passed_over"] == [{"subject": "maths", "date": IN2, "days_left": 2, "why": "not in your focus"}]
    assert "Passed over, not in your focus: Maths in 2 days." in j["reason"]
    b = c.post(f"{P}/tonight/build", json={}).json()
    assert b["state"] == "live" and b["sheet"]["subject"] == "signals"


def test_a_focus_with_no_paper_ahead_passes_every_paper_over_and_a_named_subject_is_built_as_before(env):
    c, st = env
    bank(st)
    c.put(f"{P}/tonight/settings", json={"on": True})
    c.put(F, json={"subjects": ["maths"]})
    j = c.get(f"{P}/tonight").json()
    assert j["state"] == "waiting" and "Maths" in j["reason"]                # maths is the focus; it has no question
    assert j["passed_over"] == []                                            # maths comes first: nothing nearer skipped
    st_path = st.root / focus.FILE
    st_path.write_text('{"subjects": ["gone"], "set_by": "you"}', encoding="utf-8")   # an id no longer his
    j = c.get(f"{P}/tonight").json()
    assert j["focus"] == [] and j["passed_over"] == []                        # read as all, as before
    b = c.post(f"{P}/tonight/build", json={"subject": "signals"}).json()     # a chosen subject: built as before
    assert b["state"] == "live" and b["sheet"]["subject"] == "signals"


def test_a_focus_whose_subject_has_no_paper_ahead_passes_over_every_paper_in_the_horizon(env, tmp_path):
    c, st = env
    bank(st)
    c.put(f"{P}/tonight/settings", json={"on": True})
    write_exams(tmp_path, [{"id": "cie-sig", "subject": "signals", "title": "Signals mid", "date": IN4, "kind": "cie", "max": 20}])
    c.put(F, json={"subjects": ["maths"]})
    j = c.get(f"{P}/tonight").json()
    assert j["state"] == "waiting" and "among your focus subjects" in j["reason"]
    assert j["passed_over"] == [{"subject": "signals", "date": IN4, "days_left": 4, "why": "not in your focus"}]
    b = c.post(f"{P}/tonight/build", json={}).json()
    assert b["state"] == "waiting" and b["sheet"] is None
