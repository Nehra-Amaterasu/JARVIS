"""X-01 (wave EW16): XP back to 0 on his word; only the number moves. Made-up data only."""
import copy
import json
import shutil
from pathlib import Path

import pytest
from starlette.testclient import TestClient

from jarvis_app import germoney as g
from jarvis_app.security import Guard
from jarvis_app.server import create_app

FIX = Path(__file__).resolve().parents[1] / "ui" / "src" / "__tests__" / "fixtures" / "mission-bank"
TOKEN = "t" * 32
TODAY = "2026-12-01"


@pytest.fixture()
def plan(tmp_path, monkeypatch):
    d = tmp_path / "bank"
    d.mkdir()
    for n in g.BANK_FILES:
        shutil.copy(FIX / n, d / n)
    bank = g.load_bank(d)
    monkeypatch.setenv("JARVIS_ENGINE_INPUTS", str(tmp_path / "none.json"))
    apps = g.Applications(calendar=tmp_path / "no-calendar.json", store=tmp_path / "apps.json")
    return g.Plan(g.KVStore(tmp_path / "kv", tmp_path / "bk"), bank_loader=lambda: bank,
                  academics_loader=lambda: {"subjects": []}, apps=apps)


def test_reset_sets_zero_keeps_the_old_value_and_touches_nothing_else(plan):
    plan.log(60, "study", note="made-up session", today=TODAY)
    plan.add_xp(250, "made-up", today=TODAY)
    before = plan.load(TODAY)
    st_before = copy.deepcopy({k: before[k] for k in ("nodes", "contracts", "life", "habits", "exam_prep", "paper_marks")})
    events_before = len(before["events"])
    r = plan.xp_reset("reset", today=TODAY)
    assert r == {"xp": 0, "was": before["xp"], "level": g.level_info(0)} and r["was"] > 0
    after = plan.load(TODAY)
    assert after["xp"] == 0 and len(after["events"]) == events_before + 1
    ev = after["events"][-1]
    assert ev["kind"] == "xp_reset" and ev["was"] == r["was"] and "xp" not in ev
    assert {k: after[k] for k in st_before} == st_before
    assert any(e["kind"] == "log" for e in after["events"])          # the log stays
    assert plan.wins(after, TODAY)["xp"] == sum(int(e.get("xp") or 0) for e in before["events"]
                                                if e.get("date") == TODAY and e["kind"] != "migrate")


@pytest.mark.parametrize("word", [None, "", "Reset", "yes", True, 1])
def test_anything_but_the_word_is_refused(plan, word):
    plan.add_xp(100, "made-up", today=TODAY)
    with pytest.raises(ValueError):
        plan.xp_reset(word, today=TODAY)
    assert plan.load(TODAY)["xp"] == 100


def test_the_route(tmp_path, monkeypatch):
    d = tmp_path / "bank"
    d.mkdir()
    for n in g.BANK_FILES:
        shutil.copy(FIX / n, d / n)
    monkeypatch.setenv("JARVIS_MISSION_BANK", str(d))
    monkeypatch.setenv("JARVIS_ENGINE_INPUTS", str(tmp_path / "none.json"))
    monkeypatch.setattr(g, "ACADEMICS", tmp_path / "no-academics.json")
    app = create_app(Guard(8777, TOKEN, extra_hosts=["testserver"]), autostart_aankhen="off", features=["mission"])
    with TestClient(app) as c:
        c.headers.update({"X-Jarvis-Token": TOKEN})
        c.app.state.svc.kv = g.KVStore(tmp_path / "kv", tmp_path / "bk")
        c.app.state.svc.plan.kv = c.app.state.svc.kv
        c.post("/api/mission/xp", json={"amount": 120, "reason": "made-up"})
        assert c.post("/api/mission/xp/reset", json={"confirm": "no"}).status_code == 400
        assert c.post("/api/mission/xp/reset").status_code == 400
        r = c.post("/api/mission/xp/reset", json={"confirm": "reset"}).json()
        assert r["xp"] == 0 and r["was"] >= 120 and r["level"]["level"] == 1
        assert json.loads(c.app.state.svc.kv.get(g.PLAN_KEY))["xp"] == 0
