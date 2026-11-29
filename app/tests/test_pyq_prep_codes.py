"""Wave EW14 W3, a model suggestion that names another course (ww_pyq/assign.py, R-66).

Invented codes only: his subjects are ABC501 and ABC502; ABC102 stands for a first-year course that is none of his. The
model is a fake that answers by title; nothing here reads the real data, the network or a model.
"""
from __future__ import annotations

import json
import re
from types import SimpleNamespace

import pytest
from fastapi import FastAPI
from starlette.testclient import TestClient

from jarvis_app import routes_ww_pyq_prep as R
from jarvis_app.ww_pyq import assign, prep
from jarvis_app.ww_pyq import store as store_mod
from jarvis_app.ww_pyq.store import Store

B = "/api/mission/pyq/prep"
FORBIDDEN = re.compile(r"important|likely|expected|probability|chance|forecast|predict|on track|will be asked", re.I)
SUBJECTS = [{"id": "signals", "name": "Signals", "code": "ABC501", "units": []},
            {"id": "circuits", "name": "Network Circuits", "code": "ABC-502", "units": []},
            {"id": "lab", "name": "Lab Work", "code": "", "units": []}]
SUBS = {s["id"]: s for s in SUBJECTS}


class FakePlan:
    def academics(self):
        return {"subjects": json.loads(json.dumps(SUBJECTS))}


class Picker:
    def __init__(self, by_title):
        self.by_title, self.calls = by_title, []

    def __call__(self, system, user):
        self.calls.append(user)
        title = re.search(r"^Title: (.*)$", user, re.M).group(1)
        return json.dumps({"subject": self.by_title.get(title, "none")})


@pytest.fixture()
def env(tmp_path, monkeypatch):
    st = Store(tmp_path / "pyq")
    monkeypatch.setattr(store_mod, "default_store", lambda: st)
    monkeypatch.setattr(prep, "_cli", lambda: SimpleNamespace(mode_for=lambda s: "local", provider_for=lambda s: None,
                                                              name_for=lambda s: "fake:test-model"))
    monkeypatch.setattr(assign, "load_manifest", lambda: ({"courses": {}, "files": {}}, ""))
    app = FastAPI()
    R.register(app, SimpleNamespace(plan=FakePlan()), SimpleNamespace(publish=lambda *a, **k: None))
    model = Picker({"ABC102 CIE2 2023": "signals", "ABC501 and ABC502 combined": "signals", "Mystery CIE2 2023 unit5": "signals",
                    "Sem5 test": "lab", "ABC102 and ABC103 combined": "signals"})
    app.state.pyq_prep_provider = model
    with TestClient(app) as c:
        yield SimpleNamespace(c=c, st=st, model=model)


def paper(st, title, subject="", **extra):
    pid = st.add_paper({"title": title, "subject": subject, "kind": "pdf", "method": "text-layer", "filename": f"{title}.pdf"})
    if extra:
        st.update_paper(pid, extra)
    return pid


def test_the_shapes_come_from_his_own_codes_and_noise_never_reads_as_a_code():
    shapes = assign.code_shapes(SUBS)
    assert shapes == {(3, 3)}                                   # "ABC-502" is letters then digits once folded; "" gives none
    assert assign.code_tokens("CIE2 2023 unit5 sem5 AB501 ABCD501 ABC5012 XABC501 Q1 2023-24", shapes) == set()
    assert assign.code_tokens("abc 501_notes ABC-502 (ABC102).pdf", shapes) == {"abc501", "abc502", "abc102"}
    assert assign.code_shapes({"x": {"code": "EC"}, "y": {"code": "501"}, "z": {"code": ""}}) == set()


def test_code_conflict_names_the_first_code_that_is_not_the_suggested_subjects():
    assert assign.code_conflict({"title": "ABC501 CIE2 2023", "filename": ""}, "signals", SUBS) == ""      # the right code
    assert assign.code_conflict({"title": "CIE2 2023 unit5", "filename": "scan_2023.pdf"}, "signals", SUBS) == ""   # no code
    assert assign.code_conflict({"title": "Old paper", "filename": "ABC102_cie.pdf"}, "signals", SUBS) == "abc102"  # none of his
    assert assign.code_conflict({"title": "ABC-502 test", "filename": ""}, "signals", SUBS) == "abc502"    # another subject's
    assert assign.code_conflict({"title": "ABC501 test", "filename": ""}, "lab", SUBS) == "abc501"         # one with no code
    assert assign.code_conflict({"title": "ABC102", "filename": ""}, "signals", {"x": {"code": "EC"}}) == ""   # no shape: silent
    # two codes: the suggested subject's among them keeps it; all foreign drops it (the first in order is named)
    assert assign.code_conflict({"title": "ABC501 and ABC502", "filename": ""}, "signals", SUBS) == ""
    assert assign.code_conflict({"title": "ABC102 with ABC501", "filename": ""}, "signals", SUBS) == ""
    assert assign.code_conflict({"title": "ABC502 and ABC102", "filename": ""}, "signals", SUBS) == "abc102"


def test_a_model_pick_against_the_papers_code_is_dropped_and_counted(env):
    ids = {"wrong": paper(env.st, "ABC102 CIE2 2023"), "foreign": paper(env.st, "ABC102 and ABC103 combined"),
           "right": paper(env.st, "ABC501 and ABC502 combined"), "nocode": paper(env.st, "Mystery CIE2 2023 unit5")}
    j = env.c.post(f"{B}/subjects", json={"use_model": True, "apply": True}).json()
    assert not FORBIDDEN.search(json.dumps(j))
    by = {r["paper"]: r for r in j["items"]}
    assert j["counts"]["dropped_by_code"] == 2 and j["counts"]["model"] == 2
    assert by[ids["wrong"]]["subject"] == "" and by[ids["wrong"]]["dropped_by_code"] == {"subject": "signals", "code": "abc102"}
    assert by[ids["foreign"]]["subject"] == "" and by[ids["foreign"]]["dropped_by_code"]["code"] == "abc102"
    assert (by[ids["right"]]["subject"], by[ids["right"]]["rule"]) == ("signals", "model")      # its own code is there
    assert (by[ids["nocode"]]["subject"], by[ids["nocode"]]["rule"]) == ("signals", "model")    # noise in the title: kept
    assert "subject_suggestion" not in env.st.get_paper(ids["wrong"])
    assert env.st.get_paper(ids["nocode"])["subject_suggestion"] == "signals"
    assert "2 suggestions were dropped" in j["reason"]


def test_a_suggestion_on_file_is_checked_again_and_removed_only_with_apply(env):
    stale = paper(env.st, "ABC102 Physics", subject_suggestion="signals", subject_suggestion_model="older:model")
    fine = paper(env.st, "Sem5 test", subject_suggestion="lab", subject_suggestion_model="older:model")
    mine = paper(env.st, "ABC102 kept by him", "circuits")
    before = json.loads((env.st.root / "papers.json").read_text(encoding="utf-8"))
    j = env.c.post(f"{B}/subjects", json={}).json()
    assert j["counts"]["dropped_by_code"] == 1 and "nothing was written" in j["reason"]
    assert json.loads((env.st.root / "papers.json").read_text(encoding="utf-8")) == before
    j = env.c.post(f"{B}/subjects", json={"apply": True}).json()
    row = {r["paper"]: r for r in j["items"]}[stale]
    assert j["counts"]["dropped_by_code"] == 1 and row["written"] == "suggestion removed"
    p = env.st.get_paper(stale)
    assert (p["subject"], p["subject_suggestion"], p["subject_suggestion_model"]) == ("", "", "")
    assert (p["subject_suggestion_dropped"], p["subject_suggestion_dropped_code"]) == ("signals", "abc102")
    assert env.st.get_paper(fine)["subject_suggestion"] == "lab"                 # no code on it: it stands
    assert env.st.get_paper(mine)["subject"] == "circuits"                       # his choice is never touched
    assert mine not in {r["paper"] for r in j["items"]} and env.model.calls == []
    assert env.c.post(f"{B}/subjects", json={"apply": True}).json()["counts"]["dropped_by_code"] == 0   # nothing left to drop


def test_the_same_model_is_not_asked_again_after_its_pick_was_dropped(env):
    pid = paper(env.st, "ABC102 CIE2 2023", subject_suggestion="signals", subject_suggestion_model="fake:test-model")
    j = env.c.post(f"{B}/subjects", json={"use_model": True, "apply": True}).json()
    assert j["counts"]["dropped_by_code"] == 1 and env.model.calls == [] and env.st.get_paper(pid)["subject_suggestion"] == ""
