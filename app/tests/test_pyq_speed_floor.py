"""The speed floor of the study screens (wave EW14 W5): no read route opens a question file twice in one call.

Why: on the owner's store (89 papers, 889 questions, measured 28 Nov 2026) a list that found each question by reading
every question file again took 1.8 to 2.2 s a page, and the screens ask for several at once. Store._read_text keeps
the text of a file it has read while the file is unchanged, so a second read no longer opens the file, but it still
parses and normalises every row of it again: the floor here is the number of Store._questions_of calls per paper and
request, which must be at most one. The store is 90 papers and 900 questions of invented text in a tmp dir, two
subjects, tags on most, some accepted, levels on some, one evening sheet. Nothing reads the real data folder, the
network or a model.

The ledger route also kept his Classroom notes between calls: a second call opens no note file, a changed note is seen.
"""
from __future__ import annotations

import hashlib
import json
import os
import shutil
from collections import Counter
from datetime import date, timedelta
from pathlib import Path
from types import SimpleNamespace

import pytest
from fastapi import FastAPI
from starlette.testclient import TestClient

from jarvis_app import germoney as g
from jarvis_app import (routes_ww_pyq, routes_ww_pyq_answers, routes_ww_pyq_ladder, routes_ww_pyq_ledger,
                        routes_ww_pyq_patterns, routes_ww_pyq_prep, routes_ww_pyq_tonight)
from jarvis_app.ww_pyq import store as store_mod
from jarvis_app.ww_pyq.store import Store

B = "/api/mission/pyq"
PAPERS, PER_PAPER = 90, 10
FIX = Path(__file__).resolve().parents[1] / "ui" / "src" / "__tests__" / "fixtures" / "mission-bank"
UNITS = [{"n": 1, "title": "Sampling", "topics": ["sampling theorem", "aliasing"], "exam_weight": "high"},
         {"n": 2, "title": "Circuits", "topics": ["time constant"], "exam_weight": "med"},
         {"n": 3, "title": "Filters", "topics": ["low pass filter"], "exam_weight": "low"}]
TOPICS = [(u["n"], t) for u in UNITS for t in u["topics"]]
ACADEMICS = {"semester": None, "plan": {}, "calendar": {}, "rescue": None, "unresolved": [],
             "subjects": [{"id": "signals", "name": "Signals", "kind": "current", "question_bank": [], "units": UNITS},
                          {"id": "maths", "name": "Maths", "kind": "current", "question_bank": [], "units": UNITS}]}
TODAY = date.today()


def make_plan(tmp_path):
    bdir = tmp_path / "bankfiles"
    bdir.mkdir(exist_ok=True)
    for n in g.BANK_FILES:
        shutil.copy(FIX / n, bdir / n)
    loaded = g.load_bank(bdir)
    return g.Plan(g.KVStore(tmp_path / "kv", tmp_path / "bk"), bank_loader=lambda: loaded,
                  academics_loader=lambda: json.loads(json.dumps(ACADEMICS)),
                  apps=g.Applications(calendar=tmp_path / "no-calendar.json", store=tmp_path / "apps.json"))


def fill(st: Store) -> None:
    """90 invented papers of 10 questions: two in three are signals, the rest maths; a few are text-layer papers, one in
    nine a solution sheet. Seven of each ten questions are tagged, six accepted, and one in five of those has a level."""
    accept, tags = [], {}
    for n in range(PAPERS):
        subject = "maths" if n % 3 == 2 else "signals"
        meta = {"sha256": hashlib.sha256(f"invented paper {n}".encode()).hexdigest(), "title": f"Invented paper {n}",
                "kind": "pdf", "method": "text-layer" if n % 2 else "ocr", "subject": subject, "year": 2015 + n % 10,
                "pages": 1, "total_marks": 50}
        if n % 9 == 8:
            meta["role"] = "solution"
        pid = st.add_paper(meta)
        ids = st.add_questions(pid, [{"text": f"Explain invented idea {n}.{k} about the topic in a few lines of words.",
                                      "text_status": "verified", "marks": 5, "section": "A", "type": "short"}
                                     for k in range(PER_PAPER)])
        for k, qid in enumerate(ids):
            if k < 7:
                tags.setdefault(TOPICS[(n + k) % len(TOPICS)], []).append(qid)
            if k < 6 and meta.get("role") != "solution":
                accept.append(qid)
    for (u, t), ids in tags.items():
        st.update_questions(ids, {"unit": u, "topic": t}, "hand")
    st.update_questions(accept, {"status": "accepted"}, "hand")
    st.update_questions(accept[::5], {"level": 1}, "hand")
    st.update_questions(accept[1::5], {"level": 2}, "hand")


@pytest.fixture(scope="module")
def built(tmp_path_factory):
    """The store and plan, built once for the module (900 questions take a few seconds to write)."""
    tmp = tmp_path_factory.mktemp("floor")
    st = Store(tmp / "pyq")
    fill(st)
    return tmp, st


@pytest.fixture()
def env(built, monkeypatch, tmp_path):
    tmp, st = built
    monkeypatch.setattr(store_mod, "default_store", lambda: st)
    (tmp_path / "inputs.json").write_text(json.dumps({"exams": [
        {"id": "cie-sig", "subject": "signals", "title": "Signals mid", "date": (TODAY + timedelta(days=4)).isoformat(),
         "kind": "cie", "max": 20}]}), encoding="utf-8")
    monkeypatch.setenv("JARVIS_ENGINE_INPUTS", str(tmp_path / "inputs.json"))
    from jarvis_app import paths
    monkeypatch.setattr(paths, "DATA", tmp_path / "data")      # no Classroom notes: the gcr folder is empty
    plan = make_plan(tmp_path)
    svc, bus = SimpleNamespace(plan=plan), SimpleNamespace(publish=lambda *a, **k: None)
    app = FastAPI()
    for mod in (routes_ww_pyq, routes_ww_pyq_patterns, routes_ww_pyq_tonight, routes_ww_pyq_ledger, routes_ww_pyq_prep,
                routes_ww_pyq_ladder, routes_ww_pyq_answers):
        mod.register(app, svc, bus)
    reads: Counter = Counter()
    real = Store._questions_of

    def counted(self, pid):
        reads[pid] += 1
        return real(self, pid)

    monkeypatch.setattr(Store, "_questions_of", counted)
    with TestClient(app) as c:
        yield c, st, reads


def floor(c, reads, path, **params):
    """GET path once; the answer, and the most times one question file was read in that call."""
    reads.clear()
    r = c.get(f"{B}{path}", params=params)
    assert r.status_code == 200, r.text
    return r.json(), max(reads.values(), default=0)


def sheet_id(c) -> str:
    j = c.post(f"{B}/tonight/build", json={"subject": "signals"}).json()
    assert j["state"] == "live", j
    return j["sheet"]["id"]


@pytest.mark.parametrize("path,params", [
    ("/papers", {}), ("/papers", {"subject": "signals"}),
    ("/questions", {"limit": 500}), ("/questions", {"held": "1", "limit": 500}), ("/questions", {"subject": "signals", "held": "0"}),
    ("/coverage", {"subject": "signals"}),
    ("/patterns", {"subject": "signals"}), ("/practise-next", {"subject": "signals", "gap_minutes": 1440}),
    ("/ledger", {"subject": "signals"}),
    ("/ladder", {"subject": "signals"}),
])
def test_a_read_route_reads_each_question_file_at_most_once(env, path, params):
    c, st, reads = env
    _, most = floor(c, reads, path, **params)
    assert most <= 1, f"{path} {params}: one question file read {most} times in one call"


def test_the_evening_sheet_routes_read_each_question_file_at_most_once(env):
    c, st, reads = env
    reads.clear()
    sid = sheet_id(c)                                              # R-57 the build itself
    assert max(reads.values(), default=0) <= 1, f"R-57 build read one question file {max(reads.values())} times"
    reads.clear()
    assert c.post(f"{B}/tonight/build", json={"subject": "signals"}).status_code == 200      # R-57 on a sheet built
    assert max(reads.values(), default=0) <= 1
    for path in ("/tonight", f"/tonight/sheets/{sid}", f"/tonight/sheets/{sid}/answers"):     # R-55, R-85, R-78
        _, most = floor(c, reads, path)
        assert most <= 1, f"{path}: one question file read {most} times in one call"


def test_r65_prep_counts_reads_each_question_file_at_most_once(env):
    c, st, reads = env
    _, most = floor(c, reads, "/prep")
    assert most <= 1, f"/prep: one question file read {most} times in one call"


@pytest.mark.parametrize("body", [{}, {"apply": True}, {"subject": "maths", "apply": True}])     # every sheet is maths'
def test_r86_reads_each_question_file_at_most_once(env, body):
    # the sheets of this store have no answer marker, so an apply writes nothing and the shared store stays as built;
    # a sheet that is written is read once more by add_questions itself (test_pyq_solutions counts that case)
    c, st, reads = env
    reads.clear()
    r = c.post(f"{B}/prep/solutions", json=body)
    assert r.status_code == 200, r.text
    assert r.json()["papers"] == 10 and r.json()["written"] == 0
    most = max(reads.values(), default=0)
    assert most <= 1, f"R-86 {body}: one question file read {most} times in one call"


@pytest.mark.parametrize("body", [{}, {"apply": True}])
def test_r87_reads_each_question_file_at_most_once(env, monkeypatch, body):
    # every paper of this store has a subject, so an apply writes nothing and the shared store stays as built; the
    # manifest names every paper's file under a course without a subject, so each paper is looked at by the rule
    c, st, reads = env
    files = {f"f{i}": {"course": "c-old", "sha256": p["sha256"]} for i, p in enumerate(st.list_papers())}
    from jarvis_app.ww_pyq import assign
    monkeypatch.setattr(assign, "load_manifest", lambda: ({"courses": {"c-old": {"name": "Invented old course"}},
                                                           "files": files}, ""))
    reads.clear()
    r = c.post(f"{B}/prep/shelve", json=body)
    assert r.status_code == 200, r.text
    assert r.json()["shelved"] == 0 and r.json()["standing"] == 0
    most = max(reads.values(), default=0)
    assert most <= 1, f"R-87 {body}: one question file read {most} times in one call"


def test_the_store_really_has_the_floor_s_size(env):
    c, st, _ = env
    assert len(st.list_papers()) == PAPERS and len(st.list_questions()) == PAPERS * PER_PAPER
    assert len(st.list_questions(status="accepted")) > 400


# ------------------------------------------------------------------ R-60's notes, kept until a note file changes
def _notes(root: Path, text: str) -> Path:
    note = root / "notes" / "n1.md"
    note.parent.mkdir(parents=True, exist_ok=True)
    note.write_text(text, encoding="utf-8")
    m = {"courses": {"c1": {"subject": "signals"}},
         "files": {"f1": {"course": "c1", "note": "notes/n1.md", "note_state": "live", "title": "Invented notes"}}}
    (root / "manifest.json").write_text(json.dumps(m), encoding="utf-8")
    return note


def test_the_ledger_opens_no_note_file_twice_and_sees_a_changed_note(env, monkeypatch):
    c, st, _ = env
    from jarvis_app import paths
    routes_ww_pyq_ledger._NOTES.clear()
    root = Path(paths.DATA) / "gcr"
    note = _notes(root, "An invented paragraph of notes that says what aliasing is when a signal is sampled too slowly.")
    first = c.get(f"{B}/ledger", params={"subject": "signals"}).json()
    alias = next(i for i in first["items"] if i["topic"] == "aliasing")
    assert alias["notes"] == 1 and alias["note_files"] == ["f1"]
    opened = Counter()
    real = Path.read_text

    def counted(self, *a, **k):
        opened[self.name] += 1
        return real(self, *a, **k)

    monkeypatch.setattr(Path, "read_text", counted)
    again = c.get(f"{B}/ledger", params={"subject": "signals"}).json()
    assert again["items"] == first["items"]
    assert opened["n1.md"] == 0 and opened["manifest.json"] == 0, dict(opened)
    # the note changes (another process, a later sync): the next call reads it again and counts what it says now
    note.write_text("An invented paragraph of notes about the time constant of a circuit charging through a resistor.",
                    encoding="utf-8")
    os.utime(note, ns=(note.stat().st_atime_ns, note.stat().st_mtime_ns + 1_000_000))
    changed = c.get(f"{B}/ledger", params={"subject": "signals"}).json()
    assert opened["n1.md"] >= 1
    assert next(i for i in changed["items"] if i["topic"] == "aliasing")["notes"] == 0
    assert next(i for i in changed["items"] if i["topic"] == "time constant")["notes"] == 1
    routes_ww_pyq_ledger._NOTES.clear()
