"""Wave EW16 S4: a revision note and model answers for each syllabus topic (ww_pyq/topic_notes.py, R-96 to R-99 in
routes_ww_pyq_notes.py).

Every store is a Store under tmp_path; the subject and the notes are invented; the model is a fake that answers from the
prompt it is given, and the switch of the outside model (ww_claude_cli) is a fake. Nothing calls the network or a model.
"""
from __future__ import annotations

import json
import re
from types import SimpleNamespace

import pytest
from fastapi import FastAPI
from starlette.testclient import TestClient

import jarvis_app.routes_ww_pyq_drafts as RD
import jarvis_app.routes_ww_pyq_notes as R
from jarvis_app.ww_pyq import drafts, prep, settings, topic_notes
from jarvis_app.ww_pyq import store as store_mod
from jarvis_app.ww_pyq.store import Store

B = "/api/mission/pyq"
FORBIDDEN = re.compile(r"important|likely|expected|probability|chance|forecast|predict|on track|will be asked", re.I)
UNITS = [{"n": 1, "title": "Sampling", "topics": ["sampling theorem", "aliasing"]},
         {"n": 2, "title": "Filters", "topics": ["window design"]}]
SUBJECT = {"id": "signals", "name": "Signals", "units": UNITS}
NOTE = ("# Unit 1\n\nThe sampling theorem states that a band-limited signal can be rebuilt from its samples when the sampling "
        "rate is more than twice the highest frequency present in the signal.\n\nAliasing appears when the rate is too low, and "
        "high frequencies fold back onto low ones in the sampled spectrum of the signal.\n")
NOTES = [{"file_id": "f1", "title": "Unit 1 notes", "text": NOTE}]


def good_note(topic):
    return (f"{topic.capitalize()}: the rule that ties a signal to its samples.\n1. State the condition.\n2. Give the reason.\n"
            "3. Show one case.\nFormula: fs > 2 fm\nDraw: the spectrum before and after sampling, label fm and fs.\n"
            "Common slip: taking fs equal to 2 fm as enough.")


def item(marks, numeric=False):
    if marks == 2:
        a = "It is the least rate that keeps the signal whole. It equals twice the highest frequency."
    elif marks == 5:
        a = "1. State the condition. 2. Explain the band limit. 3. Show the spectrum. 4. Note the guard band. 5. Conclude."
    else:
        a = ("State the theorem for a band-limited signal (2). Prove it through the spectrum of the sampled signal, "
             "showing the copies at multiples of fs (3). Sketch the spectrum with fm and fs labelled (1). "
             "Conclude on the least rate (1).")
    if numeric:
        a = "fm = 4 kHz, so fs = 2 x 4 = 8 kHz, and the period Ts = 1/8000 = 0.125 ms."
    return {"marks": marks, "question": f"Answer this {marks}-mark question on the topic in full.", "answer": a,
            "numeric": numeric}


class Model:
    """Answers a full, well-shaped note for the topic of the prompt; records what it was asked. `shape` changes the answer."""

    def __init__(self, shape=None, fail=False):
        self.calls, self.shape, self.fail = [], shape, fail

    def __call__(self, system, user):
        topic = re.search(r"^Topic: (.*)$", user, re.M).group(1)
        slots = [int(m) for m in re.findall(r"(\d+) marks", re.search(r"^Slots of the paper: (.*)$", user, re.M).group(1))]
        passages = user.split("Passages from the student's notes:\n", 1)[1]
        self.calls.append({"topic": topic, "slots": slots, "passages": passages, "system": system})
        if self.fail:
            raise ConnectionError("down")
        d = {"note": good_note(topic), "practice": [item(m) for m in slots], "skill": f"Can state and apply the {topic}.",
             "search": [f"{topic} labelled diagram", f"{topic} spectrum sketch"]}
        if self.shape:
            d = self.shape(d) or d
        return "Here it is:\n" + json.dumps(d)


class FakePlan:
    def __init__(self, subjects=None):
        self.subjects = subjects or [SUBJECT]

    def academics(self):
        return {"subjects": json.loads(json.dumps(self.subjects))}


def fake_cli(mode="local", name="fake:test-model"):
    return SimpleNamespace(mode_for=lambda st: mode, provider_for=lambda st: None, name_for=lambda st: name)


@pytest.fixture()
def env(tmp_path, monkeypatch):
    st = Store(tmp_path / "pyq")
    monkeypatch.setattr(store_mod, "default_store", lambda: st)
    monkeypatch.setattr(prep, "_cli", lambda: fake_cli())
    monkeypatch.setattr(RD, "notes_of", lambda subject: NOTES if subject == "signals" else [])
    app = FastAPI()
    R.register(app, SimpleNamespace(plan=FakePlan([SUBJECT, {"id": "maths", "name": "Maths", "units": UNITS}])),
               SimpleNamespace(publish=lambda *a, **k: None))
    model = Model()
    app.state.pyq_prep_provider = model
    with TestClient(app) as c:
        yield SimpleNamespace(c=c, st=st, app=app, model=model, mp=monkeypatch)


def envelope(j):
    assert j["state"] in ("live", "waiting", "planned", "fault") and j["reason"] and j["source"], j
    assert not FORBIDDEN.search(json.dumps(j)), json.dumps(j)


def run(env, status=200, **body):
    r = env.c.post(f"{B}/prep/notes", json={"subject": "signals", "apply": True, **body})
    assert r.status_code == status, r.text
    j = r.json()
    if status == 200:
        envelope(j)
    return j


def listed(env, **q):
    r = env.c.get(f"{B}/notes", params={"subject": "signals", **q})
    assert r.status_code == 200, r.text
    envelope(r.json())
    return r.json()


def on_disk(env, subject="signals"):
    p = env.st.root / "notes" / f"{subject}.json"
    return json.loads(p.read_text(encoding="utf-8"))["topics"] if p.exists() else {}


# ------------------------------------------------------------------ the route table
def test_every_route_is_in_the_docstring_and_no_other(env):
    doc = R.__doc__
    for rid in ("R-96", "R-97", "R-98", "R-99"):
        assert rid in doc
    rows = set(re.findall(r"^\s{2,}(GET|POST|PUT|PATCH|DELETE)\s+(/api/\S+)", doc, re.M))
    defined = {(m, r.path) for r in env.app.routes for m in getattr(r, "methods", ())
               if m != "HEAD" and r.path.startswith("/api/")}
    assert rows == defined and len(rows) == 5


def test_the_prompt_is_a_system_and_a_user_part_that_forbids_saying_what_a_paper_sets():
    system, user = topic_notes.ww_counsel.load_prompt(topic_notes.TASK).split("\n---\n", 1)
    assert "JSON" in system and "Never say or hint what a paper will set" in system and "Draw:" in system
    for f in ("{{subject}}", "{{unit}}", "{{unit_title}}", "{{topic}}", "{{slots}}", "{{passages}}"):
        assert f in user


# ------------------------------------------------------------------ R-99
def test_the_policy_is_off_by_default_and_takes_only_a_boolean(env):
    j = env.c.get(f"{B}/prep/notes-policy").json()
    envelope(j)
    assert j["policy"] == {"without_passage": False} and topic_notes.MODEL_ALONE in j["reason"]
    assert env.c.put(f"{B}/prep/notes-policy", json={"without_passage": "yes"}).status_code == 400
    assert env.c.put(f"{B}/prep/notes-policy", json={"without_passage": True, "x": 1}).status_code == 400
    j = env.c.put(f"{B}/prep/notes-policy", json={"without_passage": True}).json()
    assert j["policy"] == {"without_passage": True} and j["reason"].startswith("On:")
    assert prep.policy(env.st) == {"auto_accept": False}          # R-69's file is not touched


# ------------------------------------------------------------------ R-96
def test_without_apply_nothing_is_asked_and_the_counts_say_what_would_be(env):
    j = run(env, apply=False)
    assert env.model.calls == [] and on_disk(env) == {}
    assert (j["topics"], j["without_note"], j["with_passage"], j["no_passage"], j["would_ask"], j["written"]) == (3, 3, 2, 1, 2, 0)
    assert "would go to the model" in j["reason"] and "skipped" in j["reason"]


def test_a_run_writes_one_note_a_topic_named_in_his_notes_and_skips_the_rest(env):
    j = run(env)
    assert [c["topic"] for c in env.model.calls] == ["sampling theorem", "aliasing"]   # window design: no passage, never asked
    assert (j["written"], j["from_notes"], j["model_alone"], j["no_passage"], j["failed"], j["left"]) == (2, 2, 0, 1, 0, 0)
    assert "wrote 2 notes for 2 topics: 2 from your notes and 0 from the model alone" in j["reason"]
    assert "band-limited" in env.model.calls[0]["passages"] and env.model.calls[0]["slots"] == [2, 5, 7]
    rec = on_disk(env)["1|sampling theorem"]
    assert rec["origin"] == "model-note" and rec["model"] == "fake:test-model" and rec["basis"] == "your notes"
    assert rec["passages"] == ["Unit 1 notes"] and NOTE[:30] not in json.dumps(rec)     # file names, never their text
    assert rec["unchecked"] is True and rec["flag"] is None and rec["links"] == [] and rec["made"]
    assert [p["marks"] for p in rec["practice"]] == [2, 5, 7] and rec["skill"].startswith("Can ")
    assert len(rec["search"]) == 2 and "Draw:" in rec["note"] and "Common slip:" in rec["note"]
    assert run(env)["asked"] == 0 and len(env.model.calls) == 2                       # a second run asks nothing again


def test_the_list_is_in_syllabus_order_and_every_item_says_who_wrote_it(env):
    assert listed(env)["state"] == "waiting"
    run(env)
    j = listed(env)
    assert [i["key"] for i in j["items"]] == ["1|sampling theorem", "1|aliasing"]
    assert all(i["label"] == topic_notes.FROM_NOTES for i in j["items"])
    assert "2 notes for 2 of 3 topics" in j["reason"] and "2 not checked by you" in j["reason"]
    assert [i["key"] for i in listed(env, key="1|aliasing")["items"]] == ["1|aliasing"]
    assert listed(env, unit=2)["state"] == "waiting"
    assert env.c.get(f"{B}/notes", params={"subject": "nope"}).status_code == 404


def test_with_the_switch_on_a_topic_without_passage_gets_a_note_labelled_as_the_models_alone(env):
    env.c.put(f"{B}/prep/notes-policy", json={"without_passage": True})
    j = run(env)
    assert (j["written"], j["from_notes"], j["model_alone"], j["no_passage"]) == (3, 2, 1, 1)
    assert topic_notes.MODEL_ALONE in j["reason"]
    assert env.model.calls[-1]["passages"].startswith("None: the student's notes do not name this topic.")
    rec = on_disk(env)["2|window design"]
    assert rec["basis"] == "the model alone" and rec["passages"] == []
    item_ = listed(env, unit=2)["items"][0]
    assert item_["label"] == topic_notes.MODEL_ALONE
    assert topic_notes.MODEL_ALONE in listed(env)["reason"]


def test_units_limit_the_run_and_bad_bodies_are_400(env):
    j = run(env, units=[2])
    assert (j["topics"], j["no_passage"], j["asked"]) == (1, 1, 0)
    assert run(env, 400, units=[9])["detail"]
    assert run(env, 400, units="1")["detail"]
    assert run(env, 400, max_calls=0)["detail"] and run(env, 400, max_calls=61)["detail"]
    assert run(env, 400, apply="yes")["detail"] and run(env, 400, colour="red")["detail"]
    assert run(env, 404, subject="nope")["detail"]
    j = run(env, max_calls=1)
    assert (j["asked"], j["written"], j["left"]) == (1, 1, 1) and "left for the next run" in j["reason"]


def test_a_second_model_job_or_a_preparation_run_is_409(env):
    drafts._busy.acquire()
    try:
        assert run(env, 409)["detail"]
    finally:
        drafts._busy.release()
    env.app.state.pyq_prep_job = SimpleNamespace(running=lambda: True)
    assert run(env, 409)["detail"]
    assert run(env, apply=False)["would_ask"] == 2                           # a dry run is never held up
    env.app.state.pyq_prep_job = None
    env.app.state.pyq_ocr = SimpleNamespace(running=lambda: True)
    assert run(env, 409)["detail"]


def test_a_failed_call_writes_nothing_and_is_counted(env):
    env.model.fail = True
    j = run(env)
    assert (j["asked"], j["failed"], j["written"]) == (2, 2, 0) and on_disk(env) == {}
    assert "2 calls of the model failed and wrote nothing" in j["reason"]


def test_the_model_off_or_rules_only_is_planned_and_asks_nothing(env):
    settings.save(env.st, True)
    j = run(env)
    assert j["state"] == "planned" and "rules only is on" in j["reason"] and env.model.calls == []
    settings.save(env.st, False)
    env.mp.setattr(prep, "_cli", lambda: fake_cli(mode="off"))
    j = run(env)
    assert j["state"] == "planned" and "the model is off" in j["reason"] and env.model.calls == []


def test_claude_is_named_when_his_notes_leave_this_pc(env):
    env.mp.setattr(prep, "_cli", lambda: fake_cli(mode="claude", name="claude-cli:haiku"))
    j = run(env)
    assert "The text of your notes on 2 topics left this PC for Claude (claude-cli:haiku)" in j["reason"]


def test_a_subject_with_no_notes_on_file_says_only_he_can_add_them(env):
    j = run(env, subject="maths", apply=False)
    assert j["no_passage"] == 3 and "No notes of Maths are on file" in j["reason"] and "only you can add them" in j["reason"]


def test_a_notes_file_that_cannot_be_read_is_never_rewritten(env):
    p = env.st.root / "notes" / "signals.json"
    p.parent.mkdir(parents=True)
    p.write_text("{broken", encoding="utf-8")
    j = run(env)
    assert j["state"] == "fault" and "cannot be read" in j["reason"] and env.model.calls == []
    assert p.read_text(encoding="utf-8") == "{broken"
    assert listed(env)["state"] == "fault"
    r = env.c.patch(f"{B}/notes", json={"subject": "signals", "key": "1|aliasing", "set": {"flag": "wrong"}})
    assert r.json()["state"] == "fault" and p.read_text(encoding="utf-8") == "{broken"


def test_the_slots_come_from_pattern_json_and_a_broken_one_falls_back(env):
    (env.st.root / "pattern.json").write_text(json.dumps({"units": 5, "slots": [{"marks": 3, "per_unit": 1, "choice": False},
                                                                             {"marks": 10, "per_unit": 1, "choice": True}],
                                                          "total": 65}), encoding="utf-8")
    assert topic_notes.slots_of(env.st)[0] == [{"marks": 3, "per_unit": 1, "choice": False},
                                               {"marks": 10, "per_unit": 1, "choice": True}]
    (env.st.root / "pattern.json").write_text(json.dumps({"slots": [{"marks": "seven"}]}), encoding="utf-8")
    slots, source = topic_notes.slots_of(env.st)
    assert [s["marks"] for s in slots] == [2, 5, 7] and source == "your words of 30 Nov"
    (env.st.root / "pattern.json").write_text("[1, 2", encoding="utf-8")
    assert [s["marks"] for s in topic_notes.slots_of(env.st)[0]] == [2, 5, 7]


# ------------------------------------------------------------------ what the model sends, kept or refused
def test_parts_that_do_not_fit_are_dropped_and_the_note_is_kept(env):
    def shape(d):
        d["practice"][2]["answer"] = "A long answer with no marks beside its steps, which a 7-mark answer must show."
        d["practice"].append(item(2))                                    # a second item for the same slot
        d["skill"] = "Knows the theorem."
        d["search"].append("https://example.com/diagram")
    env.model.shape = shape
    j = run(env, max_calls=1)
    rec = on_disk(env)["1|sampling theorem"]
    assert [p["marks"] for p in rec["practice"]] == [2, 5] and rec["skill"] == "" and len(rec["search"]) == 2
    assert j["dropped"] == 4 and "4 parts were dropped" in j["reason"]


def test_a_note_with_a_forecast_word_or_a_strange_key_fails_the_call(env):
    env.model.shape = lambda d: {**d, "note": d["note"] + "\nThis topic is important and will be asked."}
    j = run(env, max_calls=1)
    assert (j["failed"], j["written"]) == (1, 0) and on_disk(env) == {}
    env.model.shape = lambda d: {**d, "chance": 0.8}
    assert run(env, max_calls=1)["failed"] == 1
    env.model.shape = lambda d: {**d, "note": " ".join(["word"] * 301)}
    assert run(env, max_calls=1)["failed"] == 1 and on_disk(env) == {}


def test_a_word_in_his_notes_is_no_licence_for_the_model(env):
    """The review of 30 Nov: his passages were part of the allowed words, so one line of notes beginning "Important:"
    let the model write that word in the note and the answers."""
    marked = NOTE.replace("The sampling theorem states", "Important: the sampling theorem states")
    env.mp.setattr(RD, "notes_of", lambda subject: [{"file_id": "f1", "title": "Unit 1 notes", "text": marked}])
    env.model.shape = lambda d: {**d, "note": d["note"] + "\nThis is the important step."}
    j = run(env, max_calls=1)
    assert "Important" in env.model.calls[0]["passages"]                 # the passage did reach the model
    assert (j["failed"], j["written"]) == (1, 0) and on_disk(env) == {}


def test_a_word_of_the_topic_itself_is_not_a_forecast():
    slots = [dict(s) for s in topic_notes.DEFAULT_SLOTS]
    data = {"note": good_note("expected value") + "\nThe expected value is the mean of X weighted by p(x).", "practice": []}
    assert topic_notes.check(data, slots, "expected value of a random variable") is not None
    assert topic_notes.check(data, slots, "sampling theorem") is None


def test_a_numerical_must_show_its_steps():
    slots = [{"marks": 2, "per_unit": 1, "choice": False}]
    base = {"note": good_note("sampling theorem")}
    ok = topic_notes.check({**base, "practice": [item(2, numeric=True)]}, slots, "sampling")
    assert ok[0]["practice"][0]["numeric"] is True and ok[1] == 0
    bad = {**item(2, numeric=True), "answer": "The rate is 8 kHz because it is twice the highest frequency."}
    got = topic_notes.check({**base, "practice": [bad]}, slots, "sampling")
    assert got[0]["practice"] == [] and got[1] == 1


# ------------------------------------------------------------------ R-98
def patch(env, status=200, **set_):
    r = env.c.patch(f"{B}/notes", json={"subject": "signals", "key": "1|aliasing", "set": set_})
    assert r.status_code == status, r.text
    if status == 200:
        envelope(r.json())
    return r.json()


def test_a_flag_keeps_the_note_listed_and_his_own_words_clear_unchecked(env):
    run(env)
    j = patch(env, flag="wrong")
    assert j["item"]["flag"] == "wrong" and "still listed" in j["reason"]
    assert [i["flag"] for i in listed(env)["items"]] == [None, "wrong"] and "1 flagged wrong" in listed(env)["reason"]
    assert patch(env, flag=None)["item"]["flag"] is None
    j = patch(env, note="Aliasing: frequencies above fs/2 fold back. Draw: folded spectrum.")
    assert j["item"]["unchecked"] is False and j["item"]["edited"] is True and j["item"]["label"] == topic_notes.EDITED
    # his words check the note, not the model's practice answers under it (review, 30 Nov)
    assert j["item"]["practice_unchecked"] is True and "still the model's and not checked" in j["reason"]
    assert all(i["practice_unchecked"] is True for i in listed(env)["items"]) and "Every practice question" in listed(env)["reason"]
    assert on_disk(env)["1|aliasing"]["note"].startswith("Aliasing: frequencies")
    assert patch(env, 400, flag="right")["detail"] and patch(env, 400, note="  ")["detail"]
    assert patch(env, 400, colour="red")["detail"]
    r = env.c.patch(f"{B}/notes", json={"subject": "signals", "key": "2|window design", "set": {"flag": "wrong"}})
    assert r.status_code == 404


def test_links_are_checked(env):
    run(env)
    j = patch(env, links=[{"url": "https://example.org/a.png", "title": "Spectrum before and after sampling"}])
    assert j["item"]["links"] == [{"url": "https://example.org/a.png", "title": "Spectrum before and after sampling",
                                   "found_by": "you", "checked": False}]
    assert patch(env, 400, links=[{"url": "ftp://example.org/a", "title": "x"}])["detail"]
    assert patch(env, 400, links=[{"url": "javascript:alert(1)", "title": "x"}])["detail"]
    assert patch(env, 400, links=[{"url": "https://example.org", "title": "t" * 121}])["detail"]
    assert patch(env, 400, links=[{"url": f"https://example.org/{i}", "title": "x"} for i in range(9)])["detail"]
    assert patch(env, 400, links=[{"url": "https://example.org", "title": "x", "rank": 1}])["detail"]
    assert patch(env, links=[])["item"]["links"] == []
