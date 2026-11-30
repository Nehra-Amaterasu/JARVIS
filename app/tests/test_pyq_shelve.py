"""Wave EW15 S1 and S4: papers of an earlier term are shelved by rule (ww_pyq/shelve.py, R-87 in routes_ww_pyq_prep.py,
roles.is_shelved), every counted view leaves them out unless asked, and R-72 runs every step at one press.

Every course, paper and question here is invented; the Classroom manifest is a dict the test fills, the store a Store under
tmp_path, the plan a fake and the model a counting fake. Nothing reads the real data directory, the network or a model.
"""
from __future__ import annotations

from types import SimpleNamespace

import pytest
from fastapi import FastAPI
from starlette.testclient import TestClient

from jarvis_app import routes_ww_pyq, routes_ww_pyq_focus, routes_ww_pyq_prep
from jarvis_app.ww_pyq import assign, prep, roles
from jarvis_app.ww_pyq import store as store_mod
from jarvis_app.ww_pyq.store import Store
from test_pyq_prep import SHA, FakePlan, Model, add_q, envelope, fake_cli, paper

P = "/api/mission/pyq"
B = f"{P}/prep"
REASON = "a course of an earlier term"


@pytest.fixture()
def env(tmp_path, monkeypatch):
    st = Store(tmp_path / "pyq")
    monkeypatch.setattr(store_mod, "default_store", lambda: st)
    monkeypatch.setattr(prep, "_cli", lambda: fake_cli())
    manifest = {"courses": {}, "files": {}}
    box = {"m": manifest, "fault": ""}
    monkeypatch.setattr(assign, "load_manifest", lambda: (box["m"], box["fault"]))
    app = FastAPI()
    svc, bus = SimpleNamespace(plan=FakePlan()), SimpleNamespace(publish=lambda *a, **k: None)
    for mod in (routes_ww_pyq, routes_ww_pyq_prep, routes_ww_pyq_focus):
        mod.register(app, svc, bus)
    model = Model()
    app.state.pyq_prep_provider = model
    with TestClient(app) as c:
        yield SimpleNamespace(c=c, st=st, app=app, model=model, manifest=manifest, box=box)


def seed(env) -> dict:
    """old: a file of an earlier course (no subject); now_off: a course of this term with include false and a subject;
    loose: a paper with no file in the manifest; mapped: a paper that has a subject though its course has none."""
    st, m = env.st, env.manifest
    ids = {"old": paper(st, "Invented old test", sha=SHA["a"]), "now_off": paper(st, "Invented current test", sha=SHA["b"]),
           "loose": paper(st, "Invented loose test", sha=SHA["c"]),
           "mapped": paper(st, "Invented mapped test", "signals", sha=SHA["d"])}
    for k in ids:
        add_q(st, ids[k], f"Explain the invented idea of the {k} paper in a few lines of plain words.")
        add_q(st, ids[k], f"State a second invented idea of the {k} paper without marks printed.", marks=None)
    m["courses"].update({"c-old": {"name": "Invented Course Of Last Year"},
                         "c-now": {"name": "Invented Course Of Now", "subject": "circuits", "include": False}})
    m["files"].update({"f1": {"course": "c-old", "sha256": SHA["a"]}, "f2": {"course": "c-now", "sha256": SHA["b"]},
                       "f4": {"course": "c-old", "sha256": SHA["d"]}})
    return ids


def shelve(env, apply=False):
    r = env.c.post(f"{B}/shelve", json={"apply": apply} if apply else {})
    assert r.status_code == 200, r.text
    envelope(r.json())
    return r.json()


# ------------------------------------------------------------------ the rule
def test_the_one_helper_says_shelved_only_without_a_subject():
    p = {"id": "p-x", "shelved": True, "subject": ""}
    assert roles.is_shelved(p) and not roles.is_shelved({**p, "subject": "signals"}) and not roles.is_shelved({"id": "p-y"})
    assert not roles.is_shelved({**p, "shelved": "yes"})                     # only true is true
    q = {"id": "q-1", "origin": "paper"}
    assert not roles.counts_as_question(q, p) and roles.counts_as_question(q, p, include_shelved=True)
    assert roles.counts_as_question(q, {**p, "shelved": False})
    assert prep.is_shelved is roles.is_shelved                                # re-exported for old imports


def test_r87_shelves_by_sha_only_a_paper_whose_course_has_no_subject(env):
    ids = seed(env)
    before = (env.st.root / "papers.json").read_text(encoding="utf-8")
    j = shelve(env)
    assert (j["shelved"], j["unshelved"], j["standing"], j["questions"]) == (1, 0, 1, 2)
    assert j["by_course"] == [{"course": "Invented Course Of Last Year", "papers": 1, "questions": 2}]
    assert [r["paper"] for r in j["papers"]] == [ids["old"]] and "Nothing was written" in j["reason"]
    assert (env.st.root / "papers.json").read_text(encoding="utf-8") == before            # dry: nothing written
    j = shelve(env, apply=True)
    assert (j["shelved"], j["standing"]) == (1, 1) and j["applied"] is True
    p = env.st.get_paper(ids["old"])
    assert (p["shelved"], p["shelved_reason"], p["shelved_course"], p["shelved_source"]) == \
        (True, REASON, "Invented Course Of Last Year", "rule")
    # include false with a subject is a course of now; no manifest match and a subject are never shelved
    for k in ("now_off", "loose", "mapped"):
        assert not roles.is_shelved(env.st.get_paper(ids[k])), k
    assert j["unmatched"] == 1
    again = shelve(env, apply=True)                                           # idempotent: nothing left to write
    assert (again["shelved"], again["unshelved"], again["standing"], again["papers"]) == (0, 0, 1, [])


def test_a_subject_by_hand_brings_a_shelved_paper_back_and_the_rule_does_not_shelve_it_again(env):
    ids = seed(env)
    shelve(env, apply=True)
    r = env.c.patch(f"{P}/papers/{ids['old']}", json={"subject": "signals"})
    assert r.status_code == 200, r.text
    p = env.st.get_paper(ids["old"])
    assert p["subject"] == "signals" and p["shelved"] is False and p["shelved_source"] == "" and not roles.is_shelved(p)
    j = shelve(env, apply=True)
    assert (j["shelved"], j["unshelved"], j["standing"]) == (0, 0, 0)


def test_a_course_mapped_since_unshelves_by_rule(env):
    ids = seed(env)
    shelve(env, apply=True)
    env.manifest["courses"]["c-old"]["subject"] = "signals"                  # he mapped the course in Classroom
    j = shelve(env, apply=True)
    assert (j["shelved"], j["unshelved"], j["standing"]) == (0, 1, 0)
    assert env.st.get_paper(ids["old"])["shelved"] is False


def test_no_sync_waits_and_a_damaged_manifest_is_a_fault_and_neither_unshelves(env):
    ids = seed(env)
    shelve(env, apply=True)
    env.box["m"] = {"courses": {}, "files": {}}
    j = shelve(env, apply=True)
    assert j["state"] == "waiting" and j["shelved"] == j["unshelved"] == 0
    env.box["m"], env.box["fault"] = None, "The Classroom manifest could not be parsed; set aside."
    j = shelve(env, apply=True)
    assert j["state"] == "fault" and "could not be parsed" in j["reason"]
    assert roles.is_shelved(env.st.get_paper(ids["old"]))
    assert env.c.post(f"{B}/shelve", json={"apply": "yes"}).status_code == 400
    assert env.c.post(f"{B}/shelve", json={"cook": True}).status_code == 400


# ------------------------------------------------------------------ the views
def test_r01_and_r06_hide_shelved_rows_unless_asked_and_count_without_them(env):
    ids = seed(env)
    shelve(env, apply=True)
    j = env.c.get(f"{P}/papers").json()
    assert ids["old"] not in {p["id"] for p in j["items"]} and j["count"] == 3 and j["shelved"] == 1
    assert "1 paper of an earlier term is shelved" in j["reason"]
    j = env.c.get(f"{P}/papers", params={"shelved": "1"}).json()
    assert [p["id"] for p in j["items"]] == [ids["old"]] and j["items"][0]["counts"]["questions"] == 2
    assert env.c.get(f"{P}/papers", params={"shelved": "x"}).status_code == 400
    j = env.c.get(f"{P}/questions").json()
    assert j["total"] == 6 and ids["old"] not in {q["paper_id"] for q in j["items"]}
    assert sum(j["held_counts"].values()) == 6                                 # every pending one, none of the shelf's
    j = env.c.get(f"{P}/questions", params={"shelved": "1"}).json()
    assert j["total"] == 2 and {q["paper_id"] for q in j["items"]} == {ids["old"]}
    assert set(j["held_counts"]) <= set(routes_ww_pyq.HELD_REASONS)          # the pinned reasons, no new one
    j = env.c.get(f"{P}/questions", params={"paper": ids["old"]}).json()       # asked for by id: listed
    assert j["total"] == 2
    j = env.c.get(f"{P}/questions", params={"paper": ids["old"], "shelved": "0"}).json()
    assert j["total"] == 0
    assert env.c.get(f"{P}/questions", params={"shelved": "2"}).status_code == 400


def test_r65_counts_leave_the_shelf_out_and_count_it_apart(env):
    seed(env)
    before = env.c.get(B).json()["counts"]
    shelve(env, apply=True)
    j = env.c.get(B).json()
    envelope(j)
    k = j["counts"]
    assert k["shelved"] == {"papers": 1, "questions": 2} and before["shelved"] == {"papers": 0, "questions": 0}
    assert (k["papers"], k["without_subject"], k["questions"]) == (before["papers"] - 1, before["without_subject"] - 1,
                                                                    before["questions"] - 2)
    assert "1 paper with 2 questions is shelved" in j["reason"]
    cov = env.c.get(f"{P}/coverage", params={"subject": "signals"}).json()["coverage"]
    assert (cov["papers"], cov["questions"]) == (1, 2)                       # the mapped paper only


def test_r66_does_not_ask_the_model_about_a_shelved_paper(env):
    ids = seed(env)
    shelve(env, apply=True)
    env.model.subject_by_title.update({"Invented old test": "signals", "Invented loose test": "signals"})
    j = env.c.post(f"{B}/subjects", json={"use_model": True}).json()
    envelope(j)
    asked = [u for _, u in env.model.calls]
    assert any("Invented loose test" in u for u in asked) and not any("Invented old test" in u for u in asked)
    by = {r["paper"]: r for r in j["items"]}
    assert j["counts"]["shelved"] == 1 and "Shelved" in by[ids["old"]]["reason"]


# ------------------------------------------------------------------ S4 one press
def test_all_is_every_step_there_is_in_the_one_order():
    assert prep.check_steps("all") == [s for s in prep.ORDER if s in prep.STEPS]
    assert prep.STEPS[0] == "shelve" and "shelve" in prep.check_steps(["tags", "shelve"])[:1]
    if not hasattr(prep.PrepJob, "_step_drafts"):                           # drafts is built on another branch
        assert "drafts" not in prep.check_steps("all")
    for bad in ("All", "tags", ["all"]):
        with pytest.raises(ValueError):
            prep.check_steps(bad)


def test_the_run_with_all_shelves_first_and_says_one_sentence_a_step(env):
    seed(env)
    r = env.c.post(f"{B}/run", json={"steps": "all"})
    assert r.status_code == 200, r.text
    job = env.app.state.pyq_prep_job.wait(60)
    assert job["status"] == "done", job
    assert job["steps"] == [s for s in prep.ORDER if s in prep.STEPS] and job["steps"][0] == "shelve"
    s = env.c.get(f"{B}/run").json()
    envelope(s)
    assert [x["step"] for x in s["sentences"]] == job["steps"]
    said = {x["step"]: x["sentence"] for x in s["sentences"]}
    assert said["shelve"].startswith("Shelved 1 paper of a course of an earlier term")
    assert said["accept"] == "Acceptance by rule is off, so nothing was accepted."
    assert all(x["sentence"].endswith(".") for x in s["sentences"])
    assert s["counts_before"]["shelved"]["papers"] == 0 and s["counts_now"]["shelved"]["papers"] == 1
    assert env.model.calls == []                                             # use_model was not asked for


def test_a_step_from_another_branch_speaks_its_own_sentence_or_says_it_finished():
    assert prep.sentence_of("drafts", {"sentence": "Drafted 3 questions from your notes."}) == "Drafted 3 questions from your notes."
    assert prep.sentence_of("later", {"done": 3}) == "The step later finished."
    assert prep.sentence_of("drafts", {"drafted": 3, "topics_short": 2, "accepted": 3, "no_passage": 1}) == (
        "Drafted 3 questions from your notes for 2 topics short of questions; 3 stand unchecked, 1 topics had no "
        "passage in your notes.")
    assert prep.sentences(None) == [] and prep.sentences({"steps": ["tags"], "results": {}}) == []


def test_the_run_works_for_his_focus_when_he_names_no_subject(env):
    assert env.c.put(f"{P}/focus", json={"subjects": ["circuits"]}).status_code == 200
    r = env.c.post(f"{B}/run", json={"steps": ["tags"]})
    assert r.status_code == 200, r.text
    job = env.app.state.pyq_prep_job.wait(60)
    assert job["subjects"] == ["circuits"]
    r = env.c.post(f"{B}/run", json={"steps": ["tags"], "subjects": ["signals"]})       # named: those, focus or not
    assert env.app.state.pyq_prep_job.wait(60)["subjects"] == ["signals"]
    assert env.c.put(f"{P}/focus", json={"subjects": []}).status_code == 200
    assert r.status_code == 200, r.text
    env.c.post(f"{B}/run", json={"steps": ["tags"]})
    assert env.app.state.pyq_prep_job.wait(60)["subjects"] == ["signals", "circuits", "empty"]
