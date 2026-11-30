"""Wave EW16, part S3: topic states (E-01), the day plan (D-01 to D-04), the exam plan written into
it (E-03), today's study blocks from it, and the blocked replace. Made-up subjects and dates only."""
import copy
import json
import shutil
from pathlib import Path

import pytest
from starlette.testclient import TestClient

from jarvis_app import germoney as g
from jarvis_app import ww_engines
from jarvis_app.security import Guard
from jarvis_app.server import create_app

FIX = Path(__file__).resolve().parents[1] / "ui" / "src" / "__tests__" / "fixtures" / "mission-bank"
TOKEN = "t" * 32
TODAY = "2026-12-01"          # a Tuesday
SUBJ = [{"id": "alpha", "name": "Alpha", "kind": "current", "strategy": "", "units": [
    {"n": 1, "title": "One", "exam_weight": "high", "topics": ["a1", "a2", "a3"]},
    {"n": 2, "title": "Two", "exam_weight": "low", "topics": ["a4"]}]},
    {"id": "beta", "name": "Beta", "kind": "current", "strategy": "", "units": [{"n": 1, "title": "Uno", "exam_weight": "med", "topics": ["b1", "b2"]}]}]
SHEET = [{"id": "pa", "subject": "alpha", "title": "Alpha", "date": "2026-12-05", "start": "10:00", "end": "13:00", "max": 70},
         {"id": "pb", "subject": "beta", "title": "Beta", "date": "2026-12-09", "start": "10:00", "end": "13:00", "max": 70}]


def _bank(tmp_path):
    d = tmp_path / "bank"
    d.mkdir()
    for n in g.BANK_FILES:
        shutil.copy(FIX / n, d / n)
    return d


@pytest.fixture()
def plan(tmp_path, monkeypatch):
    bank = g.load_bank(_bank(tmp_path))
    p = tmp_path / "inputs.json"
    p.write_text(json.dumps({"exams": SHEET}), encoding="utf-8")
    monkeypatch.setenv("JARVIS_ENGINE_INPUTS", str(p))
    apps = g.Applications(calendar=tmp_path / "no-calendar.json", store=tmp_path / "apps.json")
    return g.Plan(g.KVStore(tmp_path / "kv", tmp_path / "bk"), bank_loader=lambda: bank,
                  academics_loader=lambda: {"subjects": copy.deepcopy(SUBJ)}, apps=apps)


# ------------------------------------------------------------------ E-01
def test_five_topic_words_one_event_each_and_the_old_words_still_taken(plan):
    for word in ("started", "practised", "completed", "mastered"):
        r = plan.exam_prep("topic", "alpha", {"key": "1|a1", "state": word}, today=TODAY)
        assert r["papers"][0]["counts"][word] == 1
    plan.exam_prep("topic", "alpha", {"key": "1|a2", "state": "solid"}, today=TODAY)
    plan.exam_prep("topic", "alpha", {"key": "1|a3", "state": "learned"}, today=TODAY)
    st = plan.load(TODAY)
    topics = st["exam_prep"]["alpha"]["topics"]
    assert topics["1|a2"]["state"] == "mastered" and topics["1|a3"]["state"] == "completed"
    evs = [e for e in st["events"] if e["kind"] == "topic"]
    assert len(evs) == 6 and evs[0]["was"] == "none" and evs[1]["was"] == "started" and evs[-1]["state"] == "completed"
    with pytest.raises(ValueError):
        plan.exam_prep("topic", "alpha", {"key": "1|a1", "state": "done"}, today=TODAY)


def test_a_stored_old_word_reads_as_the_new_one(plan):
    st = plan.load(TODAY)
    st["exam_prep"] = {"alpha": {"topics": {"1|a1": {"state": "learned"}, "1|a2": {"state": "solid"}}}}
    plan.save(st)
    p = plan.engine("exams", TODAY)["papers"][0]
    states = {t["key"]: t["state"] for t in p["topics"]}
    assert states["1|a1"] == "completed" and states["1|a2"] == "mastered"
    from jarvis_app import ww_generator
    prof = ww_generator.proficiency(st["exam_prep"]["alpha"]["topics"], {}, ["1|a1", "1|a2"])
    assert prof["1|a1"] == ww_generator.SEED_P["completed"] and prof["1|a2"] == ww_generator.SEED_P["mastered"]


# ------------------------------------------------------------------ D-01 to D-04
def test_add_list_patch_delete(plan):
    a = plan.day_plan_add({"date": "2026-12-02", "time": "18:00", "minutes": 50, "text": "Unit 1 of Alpha"})["row"]
    assert a["source"] == "hand" and a["status"] == "planned" and a["kind"] == "study" and a["ref"] is None
    plan.day_plan_add({"date": "2026-12-03", "text": "Lab record", "kind": "practical"})
    rows = plan.day_plan("2026-12-02", "2026-12-02", today=TODAY)["rows"]
    assert [r["id"] for r in rows] == [a["id"]]
    assert len(plan.day_plan(today=TODAY)["rows"]) == 2
    r = plan.day_plan_patch(a["id"], {"status": "done", "minutes": None})["row"]
    assert r["status"] == "done" and r["minutes"] is None and r["text"] == "Unit 1 of Alpha"
    assert plan.day_plan_delete(a["id"])["removed"]["id"] == a["id"]
    with pytest.raises(KeyError):
        plan.day_plan_delete(a["id"])
    with pytest.raises(KeyError):
        plan.day_plan_patch("d999", {"status": "done"})
    # the plan state never holds it: merge_plan_state would drop it
    assert "day_plan" not in plan.load(TODAY)


@pytest.mark.parametrize("body", [
    {"date": "2026-13-01", "text": "x"}, {"date": "02-12-2026", "text": "x"}, {"date": "2026-12-02", "text": ""},
    {"date": "2026-12-02", "text": "x" * 301}, {"date": "2026-12-02", "text": "x", "time": "7:00"},
    {"date": "2026-12-02", "text": "x", "time": "24:00"}, {"date": "2026-12-02", "text": "x", "minutes": 0},
    {"date": "2026-12-02", "text": "x", "minutes": 601}, {"date": "2026-12-02", "text": "x", "minutes": True},
    {"date": "2026-12-02", "text": "x", "kind": "party"},
])
def test_bad_values_are_refused(plan, body):
    with pytest.raises(ValueError):
        plan.day_plan_add(body)


def test_patch_refuses_a_bad_status_and_fields_it_does_not_change(plan):
    a = plan.day_plan_add({"date": "2026-12-02", "text": "x"})["row"]
    for body in ({"status": "maybe"}, {"source": "plan"}, {}, {"date": "tomorrow"}):
        with pytest.raises(ValueError):
            plan.day_plan_patch(a["id"], body)


# ------------------------------------------------------------------ E-03 and today
def test_start_writes_plan_rows_and_replaces_only_undone_plan_rows(plan):
    hand = plan.day_plan_add({"date": "2026-12-02", "time": "09:00", "text": "Hand row"})["row"]
    r = plan.exam_plan_start(3, today=TODAY)
    assert r["written"] > 0 and r["from"] == TODAY and r["to"] == "2026-12-03" and r["reason"].startswith("a.")
    rows = plan.day_plan(today=TODAY)["rows"]
    pr = [x for x in rows if x["source"] == "plan"]
    assert all(x["kind"] == "study" and x["ref"]["subject"] in ("alpha", "beta") and x["date"] <= "2026-12-04" for x in pr)
    assert all(x["minutes"] % 25 == 0 and x["time"] for x in pr)
    done = plan.day_plan_patch(pr[0]["id"], {"status": "done"})["row"]
    r2 = plan.exam_plan_start(today=TODAY)
    ids = {x["id"] for x in plan.day_plan(today=TODAY)["rows"]}
    assert hand["id"] in ids and done["id"] in ids
    assert r2["removed"] == len(pr) - 1 and r2["to"] == "2026-12-07"
    for bad in (0, 32, "7", True, 2.5):
        with pytest.raises(ValueError):
            plan.exam_plan_start(bad, today=TODAY)


def test_today_takes_its_study_blocks_from_the_plan_while_a_paper_is_ahead(plan):
    t = plan.today(TODAY)
    assert t["study"]["source"] == "exam_plan" and t["rotation_used"] is False
    assert "not yet written" in t["study"]["say"] and "rotation is kept and not used" in t["study"]["say"]
    assert all(b["id"] and b["label"] and b["minutes"] for b in t["study"]["blocks"])
    plan.exam_plan_start(2, today=TODAY)
    t = plan.today(TODAY)
    assert "rows the exam plan wrote" in t["study"]["say"]
    assert all(b["row"] for b in t["study"]["blocks"])
    assert plan.load(TODAY)["rotation"]                      # stored, not used


def test_after_the_last_paper_the_rotation_is_used_again(plan):
    t = plan.today("2026-12-12")
    assert t["study"] is None and t["rotation_used"] is True


def test_the_frozen_days_contracts_stay_listed_and_tickable_while_a_paper_is_ahead(plan):
    t = plan.today(TODAY)
    assert t["study"] is not None
    frozen = plan.load(TODAY)["days"][TODAY]
    assert t["blocks"] == frozen["blocks"]                      # the blocks are the frozen day's, untouched
    kinds = {b["kind"] for b in t["blocks"]}
    listed = [c for c in t["contracts"] if c["slot"] in kinds and not c["done"]]
    assert listed                                               # every screen can group them under a block
    r = plan.complete(listed[0]["key"], today=TODAY)
    assert r["ok"] and next(c for c in plan.today(TODAY)["contracts"] if c["key"] == listed[0]["key"])["done"]


def test_start_keeps_rows_he_edited_or_skipped_and_rows_past_its_last_day(plan):
    plan.exam_plan_start(7, today=TODAY)
    pr = [x for x in plan.day_plan(today=TODAY)["rows"] if x["source"] == "plan"]
    moved = plan.day_plan_patch(pr[0]["id"], {"time": "21:00", "text": "Moved by me"})["row"]
    skipped = plan.day_plan_patch(pr[1]["id"], {"status": "skipped"})["row"]
    assert moved["edited"] and moved["source"] == "plan"
    later = [x for x in pr if x["plan_day"] > "2026-12-02"]
    assert later
    r = plan.exam_plan_start(2, today=TODAY)                  # a short start after a long one
    ids = {x["id"] for x in plan.day_plan(today=TODAY)["rows"]}
    assert moved["id"] in ids and skipped["id"] in ids
    assert all(x["id"] in ids for x in later)                 # days 3 to 7 are not deleted unwritten
    assert r["to"] == "2026-12-02"


def test_a_start_late_in_the_day_writes_no_past_row_and_keeps_last_nights(plan):
    r = plan.exam_plan_start(2, today=TODAY, now="23:30")
    assert all(not (x["date"] == TODAY and x["time"] < "23:30") for x in r["rows"])
    assert r["past_left_out"] > 0 and "already past 23:30" in r["say"]
    # a row of last night after midnight (plan day yesterday) is not deleted by a start at 00:40
    v = json.loads(plan.kv.get(g.DAY_PLAN_KEY))
    v["rows"].append({"id": "d900", "date": TODAY, "time": "00:20", "minutes": 25, "text": "Night block", "kind": "study",
                      "status": "planned", "source": "plan", "ref": {"subject": "alpha", "unit": 1}, "plan_day": "2026-11-30"})
    plan.kv.set(g.DAY_PLAN_KEY, json.dumps(v))
    plan.exam_plan_start(2, today=TODAY, now="00:40")
    assert "d900" in {x["id"] for x in plan.day_plan(today=TODAY)["rows"]}
    with pytest.raises(ValueError):
        plan.exam_plan_start(2, today=TODAY, now="25:00")


@pytest.mark.parametrize("stored", ["{not json", "[1, 2]", '{"rows": "x"}'])
def test_an_unreadable_day_plan_is_never_written_over(plan, stored):
    plan.kv.set(g.DAY_PLAN_KEY, stored)
    got = plan.day_plan(today=TODAY)
    assert got["rows"] == [] and "cannot be read" in got["fault"]
    for write in (lambda: plan.day_plan_add({"date": "2026-12-02", "text": "x"}),
                  lambda: plan.day_plan_patch("d1", {"status": "done"}), lambda: plan.day_plan_delete("d1"),
                  lambda: plan.exam_plan_start(2, today=TODAY)):
        with pytest.raises(g.DayPlanUnreadable, match="Nothing was written"):
            write()
    assert plan.kv.get(g.DAY_PLAN_KEY) == stored


# ------------------------------------------------------------------ the blocked replace (UI requests 22 and 30)
def test_the_inputs_write_is_tried_again_when_the_first_replace_is_refused(tmp_path, monkeypatch):
    real, calls = ww_engines.os.replace, []

    def flaky(a, b):
        calls.append(1)
        if len(calls) == 1:
            raise PermissionError(5, "Access is denied")
        return real(a, b)
    monkeypatch.setattr(ww_engines.os, "replace", flaky)
    p = tmp_path / "e.json"
    ww_engines.save_section("day", {"wake": "11:00"}, p)
    assert len(calls) == 2 and json.loads(p.read_text(encoding="utf-8"))["day"] == {"wake": "11:00"}
    assert not list(tmp_path.glob("*.tmp"))


def test_the_inputs_write_gives_up_after_five_tries(tmp_path, monkeypatch):
    calls = []

    def blocked(a, b):
        calls.append(1)
        raise PermissionError(5, "Access is denied")
    monkeypatch.setattr(ww_engines.os, "replace", blocked)
    monkeypatch.setattr(ww_engines, "_REPLACE_PAUSE_S", 0.0)
    monkeypatch.setattr(ww_engines.replace_with_retry, "__defaults__", (5, 0.0))
    with pytest.raises(PermissionError):
        ww_engines.save_section("day", {}, tmp_path / "e.json")
    assert len(calls) == 5 and not list(tmp_path.glob("*.tmp"))


def test_the_key_store_write_is_tried_again_when_the_first_replace_is_refused(tmp_path, monkeypatch):
    real, calls = g.os.replace, []

    def flaky(a, b):
        calls.append(1)
        if len(calls) == 1:
            raise PermissionError(5, "Access is denied")
        return real(a, b)
    kv = g.KVStore(tmp_path / "kv", tmp_path / "bk")
    monkeypatch.setattr(g.os, "replace", flaky)
    kv.set(g.DAY_PLAN_KEY, "{}")
    assert len(calls) == 2 and kv.get(g.DAY_PLAN_KEY) == "{}"


# ------------------------------------------------------------------ the routes
@pytest.fixture()
def client(tmp_path, monkeypatch):
    monkeypatch.setenv("JARVIS_MISSION_BANK", str(_bank(tmp_path)))
    p = tmp_path / "inputs.json"
    p.write_text(json.dumps({"exams": SHEET}), encoding="utf-8")
    monkeypatch.setenv("JARVIS_ENGINE_INPUTS", str(p))
    monkeypatch.setattr(g, "ACADEMICS", tmp_path / "no-academics.json")
    app = create_app(Guard(8777, TOKEN, extra_hosts=["testserver"]), autostart_aankhen="off", features=["mission"])
    with TestClient(app) as c:
        c.headers.update({"X-Jarvis-Token": TOKEN})
        svc = c.app.state.svc
        svc.kv = g.KVStore(tmp_path / "kv", tmp_path / "bk")
        svc.plan.kv = svc.kv
        svc.plan._ac = lambda: {"subjects": copy.deepcopy(SUBJ)}
        yield c


def test_the_routes(client):
    c = client
    r = c.post("/api/mission/day/plan", json={"date": "2026-12-02", "text": "Hand row", "time": "18:00", "minutes": 50})
    assert r.status_code == 200 and set(r.json()["row"]) >= {"id", "date", "time", "minutes", "text", "kind", "status", "source", "ref"}
    rid = r.json()["row"]["id"]
    assert c.post("/api/mission/day/plan", json={"date": "2026-12-02", "text": ""}).status_code == 400
    assert c.get("/api/mission/day/plan?from=2026-12-02&to=2026-12-02").json()["rows"][0]["id"] == rid
    assert c.get("/api/mission/day/plan?from=bad").status_code == 400
    assert c.patch(f"/api/mission/day/plan/{rid}", json={"status": "done"}).json()["row"]["status"] == "done"
    assert c.patch("/api/mission/day/plan/nope", json={"status": "done"}).status_code == 404
    assert c.patch(f"/api/mission/day/plan/{rid}", json={"status": "half"}).status_code == 400
    assert c.delete(f"/api/mission/day/plan/{rid}").json()["ok"] and c.delete(f"/api/mission/day/plan/{rid}").status_code == 404
    s = c.post("/api/mission/exams/plan/start", json={"days": 2})
    assert s.status_code == 200 and set(s.json()) >= {"ok", "from", "to", "written", "removed", "rows", "reason"}
    assert c.post("/api/mission/exams/plan/start", json={"days": 40}).status_code == 400
    assert c.post("/api/mission/exams/plan/start").status_code == 200          # no body: 7 days
    e = c.post("/api/mission/exams/alpha/topic", json={"key": "1|a1", "state": "practised"})
    assert e.status_code == 200 and e.json()["papers"][0]["counts"]["practised"] == 1
    assert c.post("/api/mission/exams/alpha/topic", json={"key": "1|a1", "state": "solid"}).json()["papers"][0]["counts"]["mastered"] == 1
    assert c.post("/api/mission/exams/alpha/topic", json={"key": "1|a1", "state": "great"}).status_code == 400
    d = c.put("/api/mission/inputs/day", json={"value": {"wake": "10:30", "sleep": "00:30", "sprint_minutes": 25, "fixed": []}})
    assert d.status_code == 200 and d.json()["inputs"]["day"]["wake"] == "10:30"
    ex = c.get("/api/mission/exams").json()
    assert ex["day"]["wake"] == "10:30" and ex["reason"] and all(day["why"] for day in ex["days"])
    t = c.get("/api/mission/today").json()
    assert t["study"]["source"] == "exam_plan" and t["rotation_used"] is False
    c.app.state.svc.kv.set(g.DAY_PLAN_KEY, "{not json")
    assert c.post("/api/mission/day/plan", json={"date": "2026-12-02", "text": "x"}).status_code == 409
    assert "cannot be read" in c.get("/api/mission/day/plan").json()["fault"]
