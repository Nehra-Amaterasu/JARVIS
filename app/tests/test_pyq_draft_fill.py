"""Wave EW15 S3: questions drafted from his notes for topics short of questions, standing unchecked when the policy is on
(ww_pyq/draft_fill.py, R-89 to R-91 in routes_ww_pyq_drafts.py, the job step `drafts`, `flag` on R-07, drafts in
patterns.py and ledger.py).

Every store is a Store under tmp_path; the notes are invented; the model is a counting fake that answers from the prompt
it is given, and the switch of the outside model (ww_claude_cli) is a fake. Nothing calls the network or a real model.
"""
from __future__ import annotations

import json
import re
from types import SimpleNamespace

import pytest
from fastapi import FastAPI
from starlette.testclient import TestClient

import jarvis_app.routes_ww_pyq as RQ
import jarvis_app.routes_ww_pyq_drafts as R
from jarvis_app.ww_pyq import draft_fill, drafts, ledger, patterns, prep, settings, tonight
from jarvis_app.ww_pyq import store as store_mod
from jarvis_app.ww_pyq.store import Store

B = "/api/mission/pyq/prep"
FORBIDDEN = re.compile(r"important|likely|expected|probability|chance|forecast|predict|on track|will be asked", re.I)
UNITS = [{"n": 1, "title": "Sampling", "topics": ["sampling theorem", "aliasing"], "exam_weight": "high"},
         {"n": 2, "title": "Filters", "topics": ["window design"], "exam_weight": "low"}]
SUBJECT = {"id": "signals", "name": "Signals", "code": "ZX4101", "units": UNITS}
NOTE = ("# Unit 1\n\nThe sampling theorem states that a band-limited signal can be rebuilt from its samples when the sampling "
        "rate is more than twice the highest frequency present in the signal.\n\nAliasing appears when the rate is too low, and "
        "high frequencies fold back onto low ones in the sampled spectrum of the signal.\n")
NOTES = [{"file_id": "f1", "title": "Unit 1 notes", "text": NOTE}]


class Model:
    """Answers three questions naming the topic of the prompt; records the topic and level it was asked."""

    def __init__(self, fail=False, extra=None):
        self.calls, self.fail, self.extra = [], fail, extra or []

    def __call__(self, system, user):
        topic = re.search(r"^Topic: (.*)$", user, re.M).group(1)
        level = re.search(r"^Level of each question: (\S+?)(?:,|$)", user, re.M).group(1)
        count = int(re.search(r"^Number of questions: (\d+)$", user, re.M).group(1))
        self.calls.append({"topic": topic, "level": level, "count": count})
        if self.fail:
            raise ConnectionError("down")
        qs = self.extra + [f"Describe in your own words what {topic} means for a recorded signal, case {i}." for i in range(count)]
        return json.dumps({"questions": qs})


class FakePlan:
    def academics(self):
        return {"subjects": [json.loads(json.dumps(SUBJECT))]}


def fake_cli(mode="local", name="fake:test-model"):
    return SimpleNamespace(mode_for=lambda st: mode, provider_for=lambda st: None, name_for=lambda st: name)


def paper(st, title, year=2024):
    return st.add_paper({"title": title, "subject": "signals", "kind": "pdf", "method": "text-layer", "year": year})


def standing(st, pid, text, topic="sampling theorem", unit=1, marks=5, level=None, accept=True):
    qid = st.add_questions(pid, [{"text": text, "marks": marks, "marks_source": "printed", "text_status": "verified"}])[0]
    ch = {"unit": unit, "topic": topic, "tag_source": "rule"}
    if level:
        ch.update(level=level, level_source="rule")
    st.update_question(qid, ch, "rule")
    if accept:
        st.update_question(qid, {"status": "accepted"})
    return qid


@pytest.fixture()
def env(tmp_path, monkeypatch):
    st = Store(tmp_path / "pyq")
    monkeypatch.setattr(store_mod, "default_store", lambda: st)
    monkeypatch.setattr(prep, "_cli", lambda: fake_cli())
    monkeypatch.setattr(R, "notes_of", lambda subject: NOTES if subject == "signals" else [])
    app = FastAPI()
    bus = SimpleNamespace(publish=lambda *a, **k: None)
    R.register(app, SimpleNamespace(plan=FakePlan()), bus)
    RQ.register(app, SimpleNamespace(plan=FakePlan()), bus)
    model = Model()
    app.state.pyq_draft_provider = model
    with TestClient(app) as c:
        yield SimpleNamespace(c=c, st=st, app=app, model=model, mp=monkeypatch)


def envelope(j):
    assert j["state"] in ("live", "waiting", "planned", "fault") and j["reason"] and j["source"], j
    assert not FORBIDDEN.search(json.dumps(j)), json.dumps(j)


def run(env, **body):
    r = env.c.post(f"{B}/drafts", json={"apply": True, **body})
    assert r.status_code == 200, r.text
    j = r.json()
    envelope(j)
    return j


def drafted(st):
    return [q for q in st.list_questions() if q.get("origin") == "model-draft"]


# ------------------------------------------------------------------ the route table
def test_the_docstring_lists_the_new_routes():
    for row in ("GET    /api/mission/pyq/prep/drafts-policy", "PUT    /api/mission/pyq/prep/drafts-policy",
                "POST   /api/mission/pyq/prep/drafts ", "POST   /api/mission/pyq/prep/drafts/unaccept"):
        assert row in R.__doc__


def test_the_policy_is_off_by_default_and_takes_only_a_boolean(env):
    j = env.c.get(f"{B}/drafts-policy").json()
    envelope(j)
    assert j["policy"] == {"drafts_stand": False}
    assert env.c.put(f"{B}/drafts-policy", json={"drafts_stand": "yes"}).status_code == 400
    assert env.c.put(f"{B}/drafts-policy", json={"drafts_stand": True, "x": 1}).status_code == 400
    assert env.c.put(f"{B}/drafts-policy", json={"drafts_stand": True}).json()["policy"] == {"drafts_stand": True}
    assert prep.policy(env.st) == {"auto_accept": False}          # R-69's file is not touched
    prep.set_policy(env.st, True)                                 # and writing R-69 whole keeps this one
    assert draft_fill.policy(env.st) == {"drafts_stand": True}


# ------------------------------------------------------------------ which topics, at which level
def test_a_topic_with_three_standing_questions_is_skipped_and_one_without_notes_gets_nothing(env):
    pid = paper(env.st, "Test one")
    for i in range(3):
        standing(env.st, pid, f"State the sampling theorem for band limited signals, part {i}.")
    j = run(env)
    assert [c["topic"] for c in env.model.calls] == ["aliasing"]         # window design has no passage: never asked
    assert (j["topics_short"], j["topics_with_notes"], j["no_passage"]) == (2, 1, 1)
    assert j["left"] == 0 and j["failed"] == 0


def test_the_level_asked_is_the_lowest_with_no_standing_question(env):
    pid = paper(env.st, "Test one")
    standing(env.st, pid, "Define the sampling theorem for band limited signals.", level=1)
    standing(env.st, pid, "Explain aliasing in a sampled spectrum of a signal.", topic="aliasing", level=2)
    standing(env.st, pid, "Define aliasing for a sampled signal and its spectrum.", topic="aliasing", level=1)
    run(env)
    asked = {c["topic"]: (c["level"], c["count"]) for c in env.model.calls}
    assert asked == {"sampling theorem": ("2", 2), "aliasing": ("3", 1)}


# ------------------------------------------------------------------ policy off and on
def test_with_the_policy_off_drafts_wait_pending_as_r50_keeps_them(env):
    j = run(env)
    assert j["drafted"] == 6 and j["accepted"] == 0 and j["policy_on"] is False
    assert drafted(env.st) == [] and env.st.list_papers() == []
    rows = drafts.list_drafts(env.st, "signals")
    assert len(rows) == 6 and {d["status"] for d in rows} == {"pending"} and all(d["sources"] for d in rows)
    assert "wait for your review" in j["reason"]
    env.model.calls.clear()
    assert run(env)["drafted"] == 0 and env.model.calls == []        # pending drafts fill the topic: none piled on


def test_with_the_policy_on_a_draft_stands_labelled_tagged_and_levelled(env):
    draft_fill.set_policy(env.st, True)
    pid = paper(env.st, "Test one")
    standing(env.st, pid, "Define the sampling theorem for band limited signals.", marks=4, level=1)
    standing(env.st, pid, "Explain aliasing in a sampled spectrum of a signal.", topic="aliasing", marks=10, level=2)
    j = run(env)
    assert j["accepted"] == j["drafted"] == 4 and "not checked" in j["reason"]
    qs = drafted(env.st)
    assert len(qs) == 4
    paper_ids = {q["paper_id"] for q in qs}
    assert len(paper_ids) == 1
    dp = env.st.get_paper(paper_ids.pop())
    assert dp["title"] == drafts.DRAFTS_TITLE and dp["source_note"] == drafts.DRAFTS_NOTE
    for q in qs:
        assert (q["status"], q["accepted_by"], q["status_by"]) == ("accepted", "policy", "policy")
        assert (q["unchecked"], q["draft_model"], q["origin"]) == (True, "fake:test-model", "model-draft")
        assert q["tag_source"] == "draft" and q["unit"] == 1 and q["topic"] in ("sampling theorem", "aliasing")
        # the lowest empty level of each topic, and the median printed marks at that level in the subject
        want = {"sampling theorem": (2, 10), "aliasing": (1, 4)}[q["topic"]]
        assert (q["level"], q["marks"]) == want and (q["level_source"], q["level_model"]) == ("model", "fake:test-model")
        assert q["marks_source"] == "assumed" and q["draft_sources"] == [{"file_id": "f1", "title": "Unit 1 notes"}]
        assert tonight.can_stand(q) and draft_fill.stands(q, dp)
    recs = drafts.list_drafts(env.st, "signals")
    assert {d["status"] for d in recs} == {"accepted"} and {d["question_id"] for d in recs} == {q["id"] for q in qs}


def test_marks_fall_back_to_the_subject_median_then_two():
    q = lambda m, lv, origin="paper", src="printed": {"marks": m, "level": lv, "origin": origin, "marks_source": src, "status": "accepted"}
    assert draft_fill.assumed_marks([q(5, 1), q(7, 1), q(10, 2)], 2)[0] == 10
    assert draft_fill.assumed_marks([q(5, 1), q(7, 1), q(10, 2)], 3)[0] == 7
    assert draft_fill.assumed_marks([q(9, 3, "model-draft"), q(4, 3, src="assumed")], 3)[0] == 2


def test_a_copy_of_an_existing_question_of_the_topic_is_dropped(env):
    draft_fill.set_policy(env.st, True)
    pid = paper(env.st, "Test one")
    standing(env.st, pid, "Describe in your own words what aliasing means for a recorded signal, case 0.", topic="aliasing")
    env.model.extra = ["  DESCRIBE in your own words what aliasing   means for a recorded signal, case 0."]
    j = run(env)
    texts = [q["text"] for q in drafted(env.st) if q["topic"] == "aliasing"]
    assert j["dropped"] >= 1 and len(texts) == len({t.lower() for t in texts})
    assert not any("case 0" in t.lower() and "aliasing" in t.lower() for t in texts)


def test_max_calls_stops_and_says_how_many_topics_are_left(env):
    j = run(env, max_calls=1)
    assert len(env.model.calls) == 1 and j["left"] == 1 and "left for the next run" in j["reason"]
    assert env.c.post(f"{B}/drafts", json={"apply": True, "max_calls": 0}).status_code == 400
    assert env.c.post(f"{B}/drafts", json={"apply": True, "max_calls": 201}).status_code == 400


def test_apply_false_asks_nothing_and_counts_what_would_be_asked(env):
    j = env.c.post(f"{B}/drafts", json={}).json()
    envelope(j)
    assert env.model.calls == [] and j["would_ask"] == 2 and j["left"] == 2


def test_a_failed_call_keeps_nothing_and_is_counted(env):
    env.model.fail = True
    j = run(env)
    assert j["failed"] == 2 and j["drafted"] == 0 and drafts.list_drafts(env.st) == []


def test_one_model_job_at_a_time_is_409(env):
    assert drafts._busy.acquire(blocking=False)
    try:
        assert env.c.post(f"{B}/drafts", json={"apply": True}).status_code == 409
    finally:
        drafts._busy.release()
    env.app.state.pyq_prep_job = SimpleNamespace(running=lambda: True)
    assert env.c.post(f"{B}/drafts", json={"apply": True}).status_code == 409
    assert env.c.post(f"{B}/drafts/unaccept", json={}).status_code == 409


def test_planned_under_rules_only_and_nothing_is_asked(env):
    settings.save(env.st, True)
    j = env.c.post(f"{B}/drafts", json={"apply": True}).json()
    envelope(j)
    assert j["state"] == "planned" and "rules only" in j["reason"] and env.model.calls == []


def test_the_answer_says_his_notes_left_this_pc_when_the_model_is_claude(env):
    env.mp.setattr(prep, "_cli", lambda: fake_cli("claude", "claude-cli:haiku"))
    j = run(env)
    assert "left this PC for Claude (claude-cli:haiku)" in j["reason"] and j["model"] == "claude-cli:haiku"


# ------------------------------------------------------------------ R-90
def test_unaccept_returns_only_what_the_policy_accepted(env):
    draft_fill.set_policy(env.st, True)
    run(env)
    qs = drafted(env.st)
    mine = qs[0]["id"]
    env.st.update_question(mine, {"status": "accepted"}, "hand")        # he accepted this one himself
    j = env.c.post(f"{B}/drafts/unaccept", json={"subject": "signals"}).json()
    envelope(j)
    assert j["returned"] == len(qs) - 1
    after = {q["id"]: q for q in drafted(env.st)}
    assert after[mine]["status"] == "accepted"
    assert all(q["status"] == "pending" and q["accepted_by"] == "" for k, q in after.items() if k != mine)
    env.model.calls.clear()
    run(env)
    assert env.model.calls == []                       # the returned drafts wait for him: the topics are not drafted again


# ------------------------------------------------------------------ patterns and the ledger
def test_a_draft_adds_nothing_to_n_k_or_marks_weight_and_is_counted_as_drafted(env):
    pid = paper(env.st, "Test one")
    standing(env.st, pid, "Define the sampling theorem for band limited signals.")
    standing(env.st, pid, "Explain aliasing in a sampled spectrum of a signal.", topic="aliasing")
    before = patterns.compute_patterns(env.st.list_questions(subject="signals"), env.st.list_papers("signals"))
    draft_fill.set_policy(env.st, True)
    run(env)
    after = patterns.compute_patterns(env.st.list_questions(subject="signals"), env.st.list_papers("signals"))
    assert after["n_papers"] == before["n_papers"] == 1 and after["n_questions"] == before["n_questions"] == 2
    assert after["n_drafted"] == 4 and len(after["papers"]) == 1
    b, a = {t["key"]: t for t in before["topics"]}, {t["key"]: t for t in after["topics"]}
    for key in b:
        assert (a[key]["k"], a[key]["n"], a[key]["marks_weight"], a[key]["typical_marks"]) == \
               (b[key]["k"], b[key]["n"], b[key]["marks_weight"], b[key]["typical_marks"])
        assert a[key]["drafted"] == 2 and len(a[key]["questions"]) == 3
    assert "written by the model from your notes, not checked" in after["sentence"]
    assert not FORBIDDEN.search(after["sentence"])


def test_a_topic_only_drafts_stand_in_is_listed_with_k_zero():
    qs = [{"id": "q-d1", "paper_id": "p-d", "status": "accepted", "unit": 2, "topic": "window design", "marks": 2,
           "origin": "model-draft", "unchecked": True}]
    ps = patterns.compute_patterns(qs, [{"id": "p-d", "title": "Drafts", "kind": "hand"}])
    assert ps["n_papers"] == 0 and ps["n_questions"] == 0 and ps["n_drafted"] == 1
    t = ps["topics"][0]
    assert (t["k"], t["drafted"], t["questions"], t["marks_weight"]["mean"]) == (0, 1, ["q-d1"], None)


def test_a_question_flagged_wrong_counts_in_no_pattern(env):
    pid = paper(env.st, "Test one")
    a = standing(env.st, pid, "Define the sampling theorem for band limited signals.")
    j = env.c.patch("/api/mission/pyq/questions", json={"ids": [a], "set": {"flag": "wrong"}}).json()
    q = j["items"][0]
    assert (q["flag"], q["flag_by"]) == ("wrong", "hand") and not draft_fill.stands(q, env.st.get_paper(pid))
    assert patterns.compute_patterns(env.st.list_questions(), env.st.list_papers())["n_questions"] == 0
    assert env.c.patch("/api/mission/pyq/questions", json={"ids": [a], "set": {"flag": "odd"}}).status_code == 400
    q = env.c.patch("/api/mission/pyq/questions", json={"ids": [a], "set": {"flag": None}}).json()["items"][0]
    assert (q["flag"], q["flag_by"]) == (None, "") and draft_fill.stands(q, env.st.get_paper(pid))


def test_a_mark_on_a_drafted_question_is_marked_unchecked_in_the_ledger():
    qs = [{"id": "q-d1", "origin": "model-draft", "unchecked": True}, {"id": "q-p1", "origin": "paper"}]
    rows = [{"question_id": "q-d1", "topic_key": "1|aliasing", "got": 1, "max": 2, "at": "2026-11-30", "source": "sheet",
             "source_id": "s", "minutes": None},
            {"question_id": "q-p1", "topic_key": "1|aliasing", "got": 2, "max": 2, "at": "2026-11-30", "source": "sheet",
             "source_id": "s", "minutes": None}]
    marked = ledger.mark_unchecked(rows, qs)
    assert marked[0]["unchecked"] is True and "unchecked" not in marked[1] and "unchecked" not in rows[0]
    topics = [{"key": "1|aliasing", "unit": 1, "topic": "aliasing", "weight": "high"}]
    led = ledger.build_ledger(topics, qs, [], [], rows)
    assert led["items"][0]["unchecked_attempts"] == 1
    sheet = {"subject": "signals", "id": "s", "date": "2026-11-30",
             "items": [{"question_id": "q-d1", "topic_key": "1|aliasing", "marks": 2, "unchecked": True}],
             "marks": [{"question_id": "q-d1", "got": 1, "max": 2, "at": "2026-11-30"}]}
    got, _ = ledger.sheet_rows([{"file": "s.json", "sheet": sheet}], "signals")
    assert got[0]["unchecked"] is True


# ------------------------------------------------------------------ the job step
def test_the_job_step_drafts_runs_after_tags_and_before_levels(env):
    assert prep.STEPS.index("tags") < prep.STEPS.index("drafts") < prep.STEPS.index("levels")
    assert prep.check_steps(["levels", "drafts"]) == ["drafts", "levels"]
    draft_fill.set_policy(env.st, True)
    job = prep.PrepJob()
    md = prep.Model("local", env.model, "fake:test-model")
    job.start(env.st, ["drafts"], subjects=[SUBJECT], use_model=True, model=md, manifest=None, counts=lambda: {})
    j = job.wait(30)
    assert j["status"] == "done", j
    res = j["results"]["drafts"]
    assert (res["drafted"], res["accepted"], res["no_passage"], res["model"]) == (6, 6, 1, "fake:test-model")
    job2 = prep.PrepJob()
    job2.start(env.st, ["drafts"], subjects=[SUBJECT], use_model=False, model=md, manifest=None, counts=lambda: {})
    j2 = job2.wait(30)
    assert j2["status"] == "done" and any("planned" in n for n in j2["notes"])


# ------------------------------------------------------------------ the review of 30 Nov
def test_two_drafts_beside_one_real_question_do_not_make_a_counted_topic(env):
    from jarvis_app.ww_pyq import next as pnext
    pid = paper(env.st, "Test one")
    standing(env.st, pid, "Define the sampling theorem for band limited signals.")
    draft_fill.set_policy(env.st, True)
    run(env)
    ps = patterns.compute_patterns(env.st.list_questions(subject="signals"), env.st.list_papers("signals"))
    t = next(t for t in ps["topics"] if t["topic"] == "sampling theorem")
    assert len(t["questions"]) == 3 and t["drafted"] == 2
    assert pnext.practise_next(ps, {}, 10_000) == []                 # one question a paper set is not three


def test_the_policy_turned_off_during_a_run_keeps_the_rest_pending(env):
    draft_fill.set_policy(env.st, True)
    real, seen = draft_fill.policy, []

    def once(st):
        seen.append(1)
        return real(st) if len(seen) == 1 else {"drafts_stand": False}
    env.mp.setattr(draft_fill, "policy", once)
    j = run(env)
    assert j["drafted"] > 0 and j["accepted"] == 0 and j["policy_on"] is False
    assert drafted(env.st) == []
    assert {d["status"] for d in drafts.list_drafts(env.st, "signals")} == {"pending"}


def test_a_draft_he_edited_is_checked_and_r90_leaves_it(env):
    draft_fill.set_policy(env.st, True)
    run(env)
    qs = drafted(env.st)
    assert all(q["text_status"] == "unverified" for q in qs)         # nobody read the model's words
    mine = qs[0]["id"]
    env.st.update_question(mine, {"text": "Define aliasing and say when a sampled spectrum shows it."}, "hand")
    env.st.update_question(qs[1]["id"], {"level": 3}, "hand")        # a level alone is not a reading
    after = {q["id"]: q for q in drafted(env.st)}
    assert after[mine]["unchecked"] is False and after[mine]["text_status"] == "verified"
    assert after[qs[1]["id"]]["unchecked"] is True
    assert env.c.get(f"{B}/drafts-policy").json()["standing"] == len(qs) - 1
    assert env.c.post(f"{B}/drafts/unaccept", json={}).json()["returned"] == len(qs) - 1
    assert {q["id"]: q["status"] for q in drafted(env.st)}[mine] == "accepted"
    draft_fill.set_policy(env.st, False)
    j = env.c.get(f"{B}/drafts-policy").json()
    envelope(j)
    assert j["standing"] == 0 and j["reason"] == "Off: new drafts wait for your review."


def test_r90_is_409_while_the_model_drafts(env):
    assert drafts._busy.acquire(blocking=False)
    try:
        assert env.c.post(f"{B}/drafts/unaccept", json={}).status_code == 409
    finally:
        drafts._busy.release()


def test_a_drafts_file_that_cannot_be_read_is_not_rewritten(env):
    p = drafts._path(env.st, "signals")
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text("{ not json", encoding="utf-8")
    j = run(env)
    assert j["drafted"] == 0 and j["failed"] > 0
    assert p.read_text(encoding="utf-8") == "{ not json"


def test_a_flagged_draft_sent_back_does_not_hold_its_topic(env):
    draft_fill.set_policy(env.st, True)
    run(env)
    for q in [q for q in drafted(env.st) if q["topic"] == "aliasing"]:
        env.st.update_question(q["id"], {"flag": "wrong"}, "hand")
    env.c.post(f"{B}/drafts/unaccept", json={})
    env.model.calls.clear()
    run(env)
    assert [c["topic"] for c in env.model.calls] == ["aliasing"]
