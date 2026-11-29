"""Wave EW14 W4, questions out of solution sheets (ww_pyq/solutions.py, R-86 in routes_ww_pyq_prep.py, the task
solution_split in ww_counsel.py, the step `solutions` of R-72).

Every store is a Store under tmp_path with invented papers and invented items; the plan is a fake with invented subjects,
and the model a fake provider that answers from the item it is sent. Nothing here reads the real data directory, the
network, the local model or the Claude tool.
"""
from __future__ import annotations

import json
import re
import threading
from collections import Counter
from types import SimpleNamespace

import pytest
from fastapi import FastAPI
from starlette.testclient import TestClient

from jarvis_app import routes_ww_pyq_prep as R
from jarvis_app import ww_counsel
from jarvis_app.ww_pyq import assign, levels, prep, settings, solutions
from jarvis_app.ww_pyq import store as store_mod
from jarvis_app.ww_pyq.store import Store

B = "/api/mission/pyq/prep"
FORBIDDEN = re.compile(r"important|likely|expected|probability|chance|forecast|predict|on track|will be asked", re.I)
UNITS = [{"n": 1, "title": "Sampling", "topics": ["sampling theorem", "aliasing"]},
         {"n": 2, "title": "Filters", "topics": ["low pass filter", "window design"]}]
SUBJECTS = [{"id": "signals", "name": "Signals", "code": "ZX4101", "units": UNITS},
            {"id": "circuits", "name": "Network Circuits", "code": "ZX4202", "units": []}]

Q_SAMPLING = "State and prove the sampling theorem; show the sampling rate needed for a band limited signal."
A_SAMPLING = "A signal limited to B hertz is fixed by samples taken at 2B per second or faster."
Q_BRIDGE = "Explain the working of a full wave bridge rectifier with a neat circuit diagram. (5)"
A_BRIDGE = "The bridge uses four diodes so that the load current flows one way in both half cycles."
NO_MARKER = ("Derive the expression for the ripple factor of a capacitor filter used after a rectifier. "
             "The ripple factor is one over four root three f C R for the capacitor filter.")


class FakePlan:
    def academics(self):
        return {"subjects": json.loads(json.dumps(SUBJECTS))}


class Splitter:
    """A fake provider for solution_split: answers by the first matching key found in the item it is sent."""

    def __init__(self, answers=None):
        self.answers = answers or {}
        self.calls = []

    def __call__(self, system, user):
        self.calls.append((system, user))
        item = user.split("The item:\n", 1)[1]
        for key, ans in self.answers.items():
            if key in item:
                return ans if isinstance(ans, str) else json.dumps(ans)
        return json.dumps({"question": "", "answer": ""})


def fake_cli(mode="local", name="fake:test-model"):
    return SimpleNamespace(mode_for=lambda st: mode, provider_for=lambda st: None, name_for=lambda st: name)


def add_item(st, pid, text, marks=None, **kw):
    d = {"text": text, "marks": marks, "marks_source": "printed" if marks is not None else "missing",
         "text_status": "verified", "kind": "question", **kw}
    return st.add_questions(pid, [d])[0]


def sheet(st, title="Signals CIE2 solution", subject="signals"):
    pid = st.add_paper({"title": title, "subject": subject, "kind": "pdf", "method": "text-layer", "filename": f"{title}.pdf"})
    st.update_paper(pid, {"role": "solution", "role_source": "rule"})
    return pid


@pytest.fixture()
def env(tmp_path, monkeypatch):
    st = Store(tmp_path / "pyq")
    monkeypatch.setattr(store_mod, "default_store", lambda: st)
    monkeypatch.setattr(prep, "_cli", lambda: fake_cli())
    monkeypatch.setattr(assign, "load_manifest", lambda: ({"courses": {}, "files": {}}, ""))
    app = FastAPI()
    R.register(app, SimpleNamespace(plan=FakePlan()), SimpleNamespace(publish=lambda *a, **k: None))
    model = Splitter()
    app.state.pyq_prep_provider = model
    with TestClient(app) as c:
        yield SimpleNamespace(c=c, st=st, app=app, model=model, mp=monkeypatch)


def envelope(j):
    assert j["state"] in ("live", "waiting", "planned", "fault") and isinstance(j["reason"], str) and j["reason"] and j["source"]
    assert not FORBIDDEN.search(json.dumps(j)), json.dumps(j)


# ------------------------------------------------------------------ the marker
@pytest.mark.parametrize("marker", ["Sol:", "Sol.", "Soln:", "Solution:", "SOLUTION -", "Ans:", "Ans 2:", "ans.", "Answer:",
                                    "answer 3 -", "Solution 4(b):", "Sol 1)", "Ans. 3."])
def test_every_closed_marker_splits_inline_at_a_sentence_start(marker):
    q, a, why, kind = solutions.split_by_rule(f"Q1. {Q_SAMPLING} {marker} {A_SAMPLING}")
    assert (why, kind) == ("", "inline") and q == f"Q1. {Q_SAMPLING}" and a == A_SAMPLING


def test_a_marker_at_a_line_start_and_after_printed_marks_splits_too():
    assert solutions.split_by_rule(f"{Q_SAMPLING}\n  Sol 1) {A_SAMPLING}") == (Q_SAMPLING, A_SAMPLING, "", "line")
    assert solutions.split_by_rule(f"{Q_SAMPLING}\nAns {A_SAMPLING}") == (Q_SAMPLING, A_SAMPLING, "", "line")
    assert solutions.split_by_rule(f"{Q_BRIDGE} Sol: {A_BRIDGE}") == (Q_BRIDGE, A_BRIDGE, "", "inline")


@pytest.mark.parametrize("text, answer", [
    ("Find the voltage across R2 in the circuit shown below.\nAns 25 V across R2 by KVL.", "25 V across R2 by KVL."),
    ("Find the current in the given network by mesh analysis.\nAnswer 3.5 A flows through the branch.",
     "3.5 A flows through the branch."),
    ("Find the current in the given network by mesh analysis. Answer: 3.5 A flows through the branch.",
     "3.5 A flows through the branch."),
    ("Find the voltage across R2 in the circuit shown below. Ans. 25 V across R2 by KVL.", "25 V across R2 by KVL.")])
def test_a_number_that_begins_the_answer_stays_in_the_answer(text, answer):
    assert solutions.split_by_rule(text)[1] == answer


@pytest.mark.parametrize("text", [
    "Explain the working principle of a single phase transformer in detail. Answer with reference to losses.",
    "Explain what happens when common salt is dissolved in water at room temperature. Solution B is then heated; "
    "find its molarity.",
    "Solve the given first order linear differential equation fully. Solution of the equation is y = Ae^x.",
    "Find the voltage across R2 in the circuit shown below. Ans 25 V across R2 by KVL."])
def test_a_marker_word_followed_by_an_ordinary_word_inline_is_not_a_marker(text):
    assert solutions.split_by_rule(text)[2] == "no marker"


def test_words_that_only_look_like_a_marker_do_not_split():
    for text in (f"Solve the circuit and explain each step of the method used here. {A_BRIDGE}",
                 f"Explain the resolution of the bridge and the absolute solution error in detail. {A_BRIDGE}",
                 f"Explain why the answer key of a bridge rectifier and its sol state matter in detail here.",
                 f"Answer any two of the following questions in brief: {Q_SAMPLING}",
                 f"Q3.\nAnswer any two of the following questions in brief: {Q_SAMPLING}"):
        assert solutions.split_by_rule(text)[2] == "no marker", text
    # a marker inside a sentence is not a sentence start
    assert solutions.split_by_rule(f"{Q_SAMPLING[:-1]} using the ans of part one {A_SAMPLING}")[2] == "no marker"


def test_a_question_part_too_short_or_not_asking_is_not_split_by_rule():
    assert solutions.split_by_rule(f"Define gain. Ans: {A_BRIDGE}")[2] == "not a question"
    assert solutions.split_by_rule("The bridge rectifier circuit of figure two with four diodes. Sol: " + A_BRIDGE)[2] == "not a question"
    assert solutions.split_by_rule(f"{Q_SAMPLING} Sol:")[2] == "not a question"          # nothing after the marker


# ------------------------------------------------------------------ the model's check (ww_counsel)
def test_the_checker_takes_only_parts_found_in_the_item_in_order():
    item = f"{Q_SAMPLING}   {A_SAMPLING}"
    ok = ww_counsel.check_output("solution_split", {"question": Q_SAMPLING, "answer": A_SAMPLING}, {"item": item})
    assert ok == {"question": Q_SAMPLING, "answer": A_SAMPLING}
    spaced = ww_counsel.check_output("solution_split", {"question": Q_SAMPLING.replace(" ", "\n  "), "answer": A_SAMPLING},
                                     {"item": item})
    assert spaced == {"question": Q_SAMPLING, "answer": A_SAMPLING}                         # spaces are folded, not letters
    for bad in ({"question": "Prove the sampling theorem for any signal you like here.", "answer": A_SAMPLING},
                {"question": Q_SAMPLING.lower(), "answer": A_SAMPLING},                    # case counts
                {"question": A_SAMPLING, "answer": Q_SAMPLING},                           # answer before question
                {"question": "State and prove the sampling theorem;", "answer": A_SAMPLING}):   # 40 characters or fewer
        r = ww_counsel.check_output("solution_split", bad, {"item": item})
        assert r["question"] == "" and r["dropped"], bad
    assert ww_counsel.check_output("solution_split", {"question": "", "answer": ""}, {"item": item})["dropped"] == "none"
    assert ww_counsel.check_output("solution_split", {"question": Q_SAMPLING, "answer": A_SAMPLING, "marks": 5},
                                   {"item": item}) is None
    assert ww_counsel.check_output("solution_split", {"question": 3, "answer": A_SAMPLING}, {"item": item}) is None
    assert ww_counsel.TASKS[-1] == "solution_split"


# ------------------------------------------------------------------ R-86 by rule
def seed(st):
    pid = sheet(st)
    ids = {"rule": add_item(st, pid, f"Q1. {Q_SAMPLING} Sol: {A_SAMPLING}"),
           "marks": add_item(st, pid, f"Q2. {Q_BRIDGE} Ans 2: {A_BRIDGE}"),
           "short": add_item(st, pid, f"Define gain. Ans: {A_BRIDGE}"),
           "none": add_item(st, pid, NO_MARKER),
           "picture": add_item(st, pid, "", text_status="none")}
    return pid, ids


def test_rule_split_writes_only_with_apply_and_a_second_call_writes_nothing(env):
    pid, ids = seed(env.st)
    before = {q["id"]: q for q in env.st.list_questions(paper_id=pid)}
    j = env.c.post(f"{B}/solutions", json={}).json()
    envelope(j)
    assert (j["items"], j["split_by_rule"], j["split_by_model"], j["no_marker"], j["not_a_question"], j["dropped"],
            j["written"], j["no_text"]) == (5, 2, 0, 1, 1, 0, 0, 1)
    assert len(env.st.list_questions(paper_id=pid)) == 5 and env.model.calls == []
    j = env.c.post(f"{B}/solutions", json={"apply": True}).json()
    envelope(j)
    assert j["written"] == 2 and "read out of a solution sheet" in j["reason"]
    new = [q for q in env.st.list_questions(paper_id=pid) if q.get("origin") == "solution"]
    by = {q["split_of"]: q for q in new}
    q = by[ids["rule"]]
    assert (q["text"], q["answer_text"], q["answer_source"], q["split_source"], q["split_marker"], q["status"]) == \
        (f"Q1. {Q_SAMPLING}", A_SAMPLING, "solution sheet", "rule", "inline", "pending")
    assert q["marks"] is None and q["crop"] is None and q["text_status"] == "verified"
    m = by[ids["marks"]]
    assert (m["marks"], m["marks_source"]) == (5, "printed")                    # printed in the question part, so kept
    after = {x["id"]: x for x in env.st.list_questions(paper_id=pid) if x["id"] in before}
    assert after == before                                                      # every item of the sheet as it was
    snap = (env.st.root / "questions" / f"{pid}.json").read_text(encoding="utf-8")
    j2 = env.c.post(f"{B}/solutions", json={"apply": True}).json()
    assert j2["written"] == 0 and j2["already_split"] == 2 and j2["items"] == 5
    assert (env.st.root / "questions" / f"{pid}.json").read_text(encoding="utf-8") == snap


def test_one_store_write_a_paper_never_one_a_question(env):
    pid, _ = seed(env.st)
    for i in range(6):
        add_item(env.st, pid, f"Q{i + 3}. Explain step {i} of the sampling of a band limited signal in detail. Sol: {A_SAMPLING}")
    for n in range(5):                                                       # other papers in the store
        other = env.st.add_paper({"title": f"Plain paper {n}", "subject": "signals", "kind": "pdf", "method": "text-layer"})
        add_item(env.st, other, f"Explain invented idea {n} about the topic in a few lines of words.", marks=5)
    calls, reads = [], Counter()
    real_add, real_read = Store.add_questions, Store._questions_of

    def add(self, p, d, taken=None):
        calls.append(len(d))
        return real_add(self, p, d, taken=taken)

    def read(self, p):
        reads[p] += 1
        return real_read(self, p)
    env.mp.setattr(Store, "add_questions", add)
    env.mp.setattr(Store, "_questions_of", read)
    env.mp.setattr(Store, "update_question", lambda *a, **k: pytest.fail("no question is updated"))
    j = env.c.post(f"{B}/solutions", json={"apply": True}).json()
    assert j["written"] == 8 and calls == [8]
    # every file read once; the sheet written is read once more, by add_questions itself under the store's lock
    assert reads[pid] == 2 and all(n == 1 for p, n in reads.items() if p != pid), dict(reads)


def test_paper_and_subject_filters_and_refusals(env):
    pid, _ = seed(env.st)
    other = sheet(env.st, "Circuits answer key", "circuits")
    add_item(env.st, other, f"{Q_BRIDGE} Sol: {A_BRIDGE}")
    plain = env.st.add_paper({"title": "Signals CIE2", "subject": "signals", "kind": "pdf", "method": "text-layer"})
    assert env.c.post(f"{B}/solutions", json={"subject": "circuits"}).json()["split_by_rule"] == 1
    assert env.c.post(f"{B}/solutions", json={"paper": pid}).json()["split_by_rule"] == 2
    assert env.c.post(f"{B}/solutions", json={}).json()["papers"] == 2
    assert env.c.post(f"{B}/solutions", json={"paper": plain}).status_code == 400          # not a solution sheet
    assert env.c.post(f"{B}/solutions", json={"paper": "p-nope"}).status_code == 404
    assert env.c.post(f"{B}/solutions", json={"paper": "../x"}).status_code == 404
    assert env.c.post(f"{B}/solutions", json={"subject": "nope"}).status_code == 404
    for bad in ({"apply": "yes"}, {"limit": 0}, {"limit": 101}, {"limit": None}, {"x": 1}, {"paper": 3}):
        assert env.c.post(f"{B}/solutions", json=bad).status_code == 400, bad
    j = env.c.post(f"{B}/solutions", json={"subject": "signals", "paper": other}).json()
    assert j["papers"] == 1                                                      # a paper named is the one split


def test_no_solution_sheet_waits(env):
    j = env.c.post(f"{B}/solutions", json={}).json()
    envelope(j)
    assert j["state"] == "waiting" and j["items"] == 0


# ------------------------------------------------------------------ R-86 with the model
def test_the_model_splits_only_what_it_copied_and_never_invents(env):
    pid = sheet(env.st)
    ids = {"copied": add_item(env.st, pid, NO_MARKER),
           "invented": add_item(env.st, pid, "Derive the gain of the amplifier stage drawn. The gain is minus g m R D here."),
           "swapped": add_item(env.st, pid, f"{Q_SAMPLING} {A_SAMPLING}"),
           "middle": add_item(env.st, pid, "Q5. The figure shows a capacitor charged from rest through a resistor. "
                                           "Derive the time constant of the RC circuit when charging. It is R times C."),
           "rule": add_item(env.st, pid, f"{Q_BRIDGE} Sol: {A_BRIDGE}")}
    q_copied = "Derive the expression for the ripple factor of a capacitor filter used after a rectifier."
    env.model.answers.update({
        "ripple factor": {"question": q_copied, "answer": "The ripple factor is one over four root three f C R for the capacitor filter."},
        "amplifier stage": {"question": "Derive the voltage gain of a common source amplifier with a resistive load.",
                            "answer": "The gain is minus g m R D here."},
        "sampling theorem": {"question": A_SAMPLING, "answer": Q_SAMPLING},
        # copied letter for letter, but cut from the middle of the item: the question must begin the item
        "time constant": {"question": "Derive the time constant of the RC circuit when charging.", "answer": "It is R times C."}})
    j = env.c.post(f"{B}/solutions", json={"use_model": True}).json()
    envelope(j)
    assert env.model.calls == [] and j["would_ask"] == 4 and j["split_by_rule"] == 1      # a look never asks the model
    j = env.c.post(f"{B}/solutions", json={"use_model": True, "apply": True}).json()
    envelope(j)
    assert (j["split_by_rule"], j["split_by_model"], j["dropped"], j["asked"], j["written"]) == (1, 1, 3, 4, 2)
    assert len(env.model.calls) == 4 and all(Q_BRIDGE not in u for _, u in env.model.calls)   # the rule's item is not sent
    by = {q["split_of"]: q for q in env.st.list_questions(paper_id=pid) if q.get("origin") == "solution"}
    assert set(by) == {ids["copied"], ids["rule"]}
    assert (by[ids["copied"]]["text"], by[ids["copied"]]["split_source"], by[ids["copied"]]["split_marker"]) == \
        (q_copied, "fake:test-model", "model")
    assert by[ids["rule"]]["split_source"] == "rule"
    # what the model refused is remembered on the item and not sent to the same model again
    for k in ("invented", "swapped", "middle"):
        assert env.st.get_question(ids[k])["split_tried"] == "fake:test-model"
    j = env.c.post(f"{B}/solutions", json={"use_model": True, "apply": True}).json()
    assert j["already_tried"] == 3 and j["asked"] == 0 and len(env.model.calls) == 4 and "not sent again" in j["reason"]
    env.mp.setattr(prep, "_cli", lambda: fake_cli(name="another:model"))
    j = env.c.post(f"{B}/solutions", json={"use_model": True, "apply": True}).json()
    assert j["already_tried"] == 0 and j["asked"] == 3                          # another model may still be asked


def test_a_failed_call_is_counted_and_an_item_too_long_is_not_sent(env):
    pid = sheet(env.st)
    add_item(env.st, pid, NO_MARKER)
    long_id = add_item(env.st, pid, "Explain the sampling theorem in words. " * 8)
    env.model.answers["ripple factor"] = "I cannot help with that."
    env.mp.setattr(solutions, "MAX_SEND", 200)
    j = env.c.post(f"{B}/solutions", json={"use_model": True, "apply": True}).json()
    assert (j["too_long"], j["model_failed"], j["asked"], j["written"]) == (1, 1, 1, 0)
    assert all("Explain the sampling theorem in words." not in u for _, u in env.model.calls)
    assert "too long to send" in j["reason"] and long_id


def test_limit_bounds_the_items_sent_in_one_call(env):
    pid = sheet(env.st)
    for i in range(5):
        add_item(env.st, pid, f"Derive result number {i} of the ripple factor of a capacitor filter. It is r over {i} here.")
    j = env.c.post(f"{B}/solutions", json={"use_model": True, "apply": True, "limit": 2}).json()
    assert j["asked"] == 2 and j["would_ask"] == 3 and len(env.model.calls) == 2 and "left for the next call" in j["reason"]


def test_the_model_part_is_planned_under_rules_only_and_claude_says_the_text_left(env):
    seed(env.st)
    settings.save(env.st, True)
    j = env.c.post(f"{B}/solutions", json={"use_model": True, "apply": True}).json()
    envelope(j)
    assert j["state"] == "planned" and "rules only" in j["reason"] and j["split_by_rule"] == 2 and env.model.calls == []
    settings.save(env.st, False)
    env.mp.setattr(prep, "_cli", lambda: fake_cli(mode="off"))
    j = env.c.post(f"{B}/solutions", json={"use_model": True}).json()
    assert j["state"] == "planned" and "the model is off" in j["reason"]
    env.mp.setattr(prep, "_cli", lambda: fake_cli(mode="claude", name="claude-cli:haiku"))
    j = env.c.post(f"{B}/solutions", json={"use_model": True, "apply": True}).json()
    envelope(j)
    assert j["asked"] == 2 and "left this PC for Claude (claude-cli:haiku)" in j["reason"]


def test_409_while_the_preparation_run_goes(env):
    seed(env.st)
    env.app.state.pyq_prep_job = SimpleNamespace(running=lambda: True)
    assert env.c.post(f"{B}/solutions", json={"apply": True}).status_code == 409
    assert env.c.post(f"{B}/solutions", json={"use_model": True}).status_code == 409
    assert env.c.post(f"{B}/solutions", json={}).status_code == 200              # a look by rule writes nothing


# ------------------------------------------------------------------ the split question in every counted view
def split_and_tag(env):
    pid = sheet(env.st)
    item = add_item(env.st, pid, f"{Q_SAMPLING}\nSol: {A_SAMPLING}")                         # a marker opening a line
    plain = add_item(env.st, pid, f"Q9. {Q_SAMPLING} Explain with a sketch as well.")       # no marker: stays an item
    env.c.post(f"{B}/solutions", json={"apply": True})
    split = next(q for q in env.st.list_questions(paper_id=pid) if q.get("split_of") == item)
    return pid, item, plain, split["id"]


def test_a_split_question_is_tagged_and_accepted_by_rule_and_the_items_are_not(env):
    pid, item, plain, sq = split_and_tag(env)
    j = env.c.post(f"{B}/tags", json={"subject": "signals", "apply": True}).json()
    assert j["rule"] == 1 and j["solution_items"] == 2
    q = env.st.get_question(sq)
    assert (q["unit"], q["topic"], q["tag_source"]) == (1, "sampling theorem", "rule")
    assert env.st.get_question(plain)["tag_source"] == "none" and env.st.get_question(item)["tag_source"] == "none"
    assert prep.why_not_trusted(env.st.get_question(plain), env.st.get_paper(pid)) == "a solution sheet"
    prep.set_policy(env.st, True)
    j = env.c.post(f"{B}/accept", json={"subject": "signals"}).json()
    envelope(j)
    assert j["accepted"] == 1 and j["unmarked"] == 1 and j["held"] == {"a solution sheet": 2}
    q = env.st.get_question(sq)
    assert (q["status"], q["accepted_by"], q["marks"], q["marks_source"]) == ("accepted", "rule", None, "not printed")
    assert env.st.get_question(item)["status"] == "pending" and env.st.get_question(plain)["status"] == "pending"


def test_a_split_question_of_ocr_text_is_still_not_trusted(env):
    pid = sheet(env.st)
    item = add_item(env.st, pid, f"{Q_SAMPLING} Sol: {A_SAMPLING}", text_status="unverified", ocr_confidence=0.8)
    env.c.post(f"{B}/solutions", json={"apply": True})
    sq = next(q for q in env.st.list_questions(paper_id=pid) if q.get("split_of") == item)
    assert sq["ocr_confidence"] == 0.8
    sq = {**sq, "split_marker": "line", "unit": 1, "topic": "aliasing"}
    assert prep.why_not_trusted(sq, env.st.get_paper(pid)) == "not from a text layer"


def test_only_a_cut_at_a_marker_opening_a_line_is_accepted_by_rule(env):
    pid = sheet(env.st)
    line = add_item(env.st, pid, f"{Q_SAMPLING}\nSol: {A_SAMPLING}")
    inline = add_item(env.st, pid, f"Q2. {Q_SAMPLING} Explain it once more. Sol: {A_SAMPLING}")
    env.c.post(f"{B}/solutions", json={"apply": True})
    by = {q["split_of"]: q for q in env.st.list_questions(paper_id=pid) if q.get("origin") == "solution"}
    assert (by[line]["split_marker"], by[inline]["split_marker"]) == ("line", "inline")
    env.c.post(f"{B}/tags", json={"subject": "signals", "apply": True})
    paper = env.st.get_paper(pid)
    assert prep.why_not_trusted(env.st.get_question(by[inline]["id"]), paper) == "split from a solution sheet"
    assert prep.why_not_trusted({**env.st.get_question(by[line]["id"]), "split_marker": "model"}, paper) == \
        "split from a solution sheet"
    assert prep.why_not_trusted(env.st.get_question(by[line]["id"]), paper) == ""
    prep.set_policy(env.st, True)
    j = env.c.post(f"{B}/accept", json={"subject": "signals"}).json()
    assert j["accepted"] == 1 and j["held"]["split from a solution sheet"] == 1
    assert env.st.get_question(by[inline]["id"])["status"] == "pending"


def test_two_writing_calls_at_once_split_an_item_once(env):
    pid, _ = seed(env.st)
    gate, entered = threading.Event(), threading.Event()
    real = Store.add_questions

    def slow(self, p, d, taken=None):
        entered.set()
        gate.wait(10)
        return real(self, p, d, taken=taken)
    env.mp.setattr(Store, "add_questions", slow)
    out = {}
    t = threading.Thread(target=lambda: out.setdefault("a", env.c.post(f"{B}/solutions", json={"apply": True})))
    t.start()
    assert entered.wait(10)
    second = env.c.post(f"{B}/solutions", json={"apply": True})
    gate.set()
    t.join(10)
    assert second.status_code == 409 and out["a"].status_code == 200 and out["a"].json()["written"] == 2
    assert sum(1 for q in env.st.list_questions(paper_id=pid) if q.get("origin") == "solution") == 2


def test_r65_counts_the_split_questions_apart_and_never_the_items(env):
    pid, item, plain, sq = split_and_tag(env)
    c = env.c.get(B).json()
    envelope(c)
    k = c["counts"]
    assert k["from_solutions"] == 1 and k["solutions"]["items"] == 2 and k["solutions"]["papers"] == 1
    assert k["questions"] == 1 and k["papers"] == 0
    by = {r["subject"]: r for r in k["by_subject"]}
    assert by["signals"]["questions"] == 1 and by["signals"]["papers"] == 0
    assert "1 question was read out of solution sheets" in c["reason"]


def test_a_split_question_is_levelled(env):
    pid, item, plain, sq = split_and_tag(env)
    sub = next(s for s in SUBJECTS if s["id"] == "signals")
    r = levels.level_subject(env.st, sub, apply=True, use_model=False, limit=None, model=prep.OFF)
    assert r["solution_items"] == 2                                              # the two items, not the split question
    expect = levels.rule_level(env.st.get_question(sq)["text"])
    assert expect is None or env.st.get_question(sq)["level"] == expect
    assert env.st.get_question(item)["level_source"] == "none" and env.st.get_question(plain)["level_source"] == "none"


def accept_split(env):
    pid, item, plain, sq = split_and_tag(env)
    env.c.post(f"{B}/tags", json={"subject": "signals", "apply": True})
    prep.set_policy(env.st, True)
    env.c.post(f"{B}/accept", json={"subject": "signals"})
    assert env.st.get_question(sq)["status"] == "accepted"
    # he accepts a plain item of the sheet by hand: it must still count nowhere
    env.st.update_question(plain, {"status": "accepted", "marks": 5, "unit": 1, "topic": "sampling theorem"})
    return pid, item, plain, sq


def test_the_ladder_stands_a_split_question_and_not_the_items(env):
    from jarvis_app import routes_ww_pyq_ladder as L
    pid, item, plain, sq = accept_split(env)
    by_q, _, _ = L.gather(env.st, "signals")
    ids = {q["id"] for rows in by_q.values() for q in rows}
    assert sq in ids and plain not in ids


def test_patterns_count_a_split_question_for_its_topic_but_never_the_sheet_as_a_paper(env):
    from jarvis_app.ww_pyq import patterns
    pid, item, plain, sq = accept_split(env)
    p1 = env.st.add_paper({"title": "Signals CIE1", "subject": "signals", "kind": "pdf", "method": "text-layer", "year": 2024,
                           "total_marks": 20})
    q1 = add_item(env.st, p1, "Explain aliasing of a sampled signal and how a guard band avoids it.", marks=5)
    env.st.update_question(q1, {"status": "accepted", "unit": 1, "topic": "sampling theorem"})
    ps = patterns.compute_patterns(env.st.list_questions(subject="signals"), env.st.list_papers("signals"))
    t = next(x for x in ps["topics"] if x["topic"] == "sampling theorem")
    assert (t["k"], t["n"], ps["n_papers"]) == (1, 1, 1)                        # the sheet is not one of the N, nor a k
    assert sq in t["questions"] and q1 in t["questions"] and plain not in t["questions"] and t["from_solutions"] == 1
    assert ps["n_questions"] == 2 and ps["n_from_solutions"] == 1 and [p["id"] for p in ps["papers"]] == [p1]
    # a sheet is not a sitting: only the paper gives a marks-weight entry, 5 of its 20 marks (the sheet's would be 1.0)
    assert t["marks_weight"] == {"mean": 0.25, "min": 0.25, "max": 0.25}
    assert "set in 1 of 1" in ps["sentence"] and "1 counted question was read out of solution sheets" in ps["sentence"]
    assert not FORBIDDEN.search(ps["sentence"])


def test_patterns_with_only_a_solution_sheet_claim_no_paper(env):
    from jarvis_app.ww_pyq import patterns
    accept_split(env)
    ps = patterns.compute_patterns(env.st.list_questions(subject="signals"), env.st.list_papers("signals"))
    t = next(x for x in ps["topics"] if x["topic"] == "sampling theorem")
    assert (ps["n_papers"], t["k"], t["n"], t["from_solutions"]) == (0, 0, 0, 1)
    assert ps["sentence"].startswith("No paper on file sets a counted topic") and "set in" not in ps["sentence"]
    assert "read out of solution sheets and counts in no paper" in ps["sentence"]
    assert t["marks_weight"] == {"mean": None, "min": None, "max": None}        # no sitting, so no weight


# ------------------------------------------------------------------ the step of the run
def test_the_run_takes_solutions_after_reread_and_before_tags(env):
    assert prep.check_steps(["accept", "tags", "solutions", "reread", "subjects", "levels"]) == \
        ["subjects", "reread", "solutions", "tags", "levels", "accept"]
    pid = sheet(env.st)
    item = add_item(env.st, pid, f"{Q_SAMPLING}\nSol: {A_SAMPLING}")
    add_item(env.st, pid, NO_MARKER)
    prep.set_policy(env.st, True)
    r = env.c.post(f"{B}/run", json={"steps": ["accept", "tags", "solutions"]})
    assert r.status_code == 200, r.text
    job = env.app.state.pyq_prep_job.wait(60)
    assert job["status"] == "done" and job["steps"] == ["solutions", "tags", "accept"] and job["failures"] == 0
    assert job["results"]["solutions"]["split_by_rule"] == 1 and job["results"]["solutions"]["no_marker"] == 1
    assert env.model.calls == []                                                 # rule only: the run has no use_model
    sq = next(q for q in env.st.list_questions(paper_id=pid) if q.get("split_of") == item)
    assert (sq["tag_source"], sq["status"], sq["accepted_by"]) == ("rule", "accepted", "rule")
    assert job["counts_now"]["from_solutions"] == 1 and job["counts_before"]["from_solutions"] == 0


def test_the_run_with_the_model_sends_what_the_rule_left(env):
    pid = sheet(env.st)
    add_item(env.st, pid, NO_MARKER)
    env.model.answers["ripple factor"] = {
        "question": "Derive the expression for the ripple factor of a capacitor filter used after a rectifier.",
        "answer": "The ripple factor is one over four root three f C R for the capacitor filter."}
    r = env.c.post(f"{B}/run", json={"steps": ["solutions"], "subjects": ["signals"], "use_model": True})
    assert r.status_code == 200, r.text
    job = env.app.state.pyq_prep_job.wait(60)
    assert job["status"] == "done" and job["results"]["solutions"]["split_by_model"] == 1
    assert job["done"] == job["total"] == 1


def test_the_run_makes_one_split_call_for_all_its_subjects(env, monkeypatch):
    sheet(env.st)
    sheet(env.st, "Circuits answer key", "circuits")
    calls = []
    real = solutions.split
    monkeypatch.setattr(solutions, "split", lambda *a, **k: calls.append(k.get("subjects")) or real(*a, **k))
    r = env.c.post(f"{B}/run", json={"steps": ["solutions"], "subjects": ["signals", "circuits"]})
    assert r.status_code == 200, r.text
    assert env.app.state.pyq_prep_job.wait(60)["status"] == "done"
    assert calls == [{"signals", "circuits"}]


# ------------------------------------------------------------------ a sheet paired with a paper on file
def a_paper(st, title="Signals CIE2"):
    return st.add_paper({"title": title, "subject": "signals", "kind": "pdf", "method": "text-layer"})


def test_a_sheet_paired_with_a_paper_on_file_is_not_split(env):
    p = a_paper(env.st)
    pid = sheet(env.st)
    env.st.update_paper(pid, {"solution_of": p, "solution_of_source": "rule"})
    add_item(env.st, pid, f"{Q_SAMPLING} Sol: {A_SAMPLING}")
    snap = (env.st.root / "questions" / f"{pid}.json").read_text(encoding="utf-8")
    for body in ({"apply": True}, {"paper": pid, "apply": True, "use_model": True}):
        r = env.c.post(f"{B}/solutions", json=body)
        assert r.status_code == 200, r.text
        j = r.json()
        envelope(j)
        assert (j["state"], j["paired_skipped"], j["written"], j["items"], j["split_by_rule"]) == ("live", 1, 0, 0, 0)
        assert "already on the paper it answers" in j["reason"] and "key wave" in j["reason"]
    assert (env.st.root / "questions" / f"{pid}.json").read_text(encoding="utf-8") == snap and env.model.calls == []


def test_a_sheet_paired_with_a_paper_not_on_file_or_none_is_split(env):
    gone = sheet(env.st, "Signals CIE1 solution")
    env.st.update_paper(gone, {"solution_of": "p-not-on-file"})
    add_item(env.st, gone, f"{Q_SAMPLING} Sol: {A_SAMPLING}")
    none = sheet(env.st, "Signals CIE3 solution")
    add_item(env.st, none, f"{Q_BRIDGE} Sol: {A_BRIDGE}")
    j = env.c.post(f"{B}/solutions", json={"apply": True}).json()
    assert (j["paired_skipped"], j["split_by_rule"], j["written"]) == (0, 2, 2)


def test_a_split_made_before_a_pairing_is_kept_and_counted_as_overlap(env):
    pid, item, plain, sq = split_and_tag(env)
    assert env.c.get(B).json()["counts"]["split_and_paired"] == 0
    p = a_paper(env.st)
    env.st.update_paper(pid, {"solution_of": p, "solution_of_source": "hand"})
    k = env.c.get(B).json()["counts"]
    assert k["split_and_paired"] == 1 and k["from_solutions"] == 1
    env.st.get_question(sq)                                                       # nothing was deleted
    j = env.c.post(f"{B}/solutions", json={"apply": True}).json()
    assert j["paired_skipped"] == 1 and j["written"] == 0


# ------------------------------------------------------------------ reading a split sheet again (R-67)
def split_sheet_on_file(env, tmp_path):
    from jarvis_app.ww_pyq import ingest
    from pyq_fixtures import BY_NAME, build_pdf
    path = build_pdf(BY_NAME["signals_basic"], tmp_path / "in")
    pid = ingest.ingest_pdf(path, store=env.st, meta={"title": "Signals CIE2 solution", "subject": "signals"})["paper"]["id"]
    env.st.update_paper(pid, {"role": "solution", "role_source": "rule"})
    items = env.st.list_questions(paper_id=pid)
    splits = env.st.add_questions(pid, [
        {"text": f"Split question number {n} read out of the item before it, invented.", "text_status": "verified",
         "origin": "solution", "split_source": "rule", "split_marker": "line", "split_of": items[n]["id"],
         "answer_text": "An invented answer.", "answer_source": "solution sheet"} for n in (0, 1)])
    return pid, items, splits


def old_text(st, pid, change_item=None):
    """What an older reader left: the items without marks, and one item's text read differently."""
    rows = st.list_questions(paper_id=pid)
    for q in rows:
        if q.get("origin") != "solution":
            q["marks"], q["marks_source"] = None, "missing"
            if q["id"] == change_item:
                q["text"] = q["text"] + " (read differently once)"
    st._save(st._qpath(pid), rows)


def test_a_split_sheet_whose_items_read_the_same_is_left_alone(env, tmp_path):
    pid, items, splits = split_sheet_on_file(env, tmp_path)
    snap = (env.st.root / "questions" / f"{pid}.json").read_text(encoding="utf-8")
    r = prep.reread(env.st, [pid], True)[0]
    assert r["changed"] is False and "same questions" in r["reason"] and r["questions_before"] == len(items)
    assert (env.st.root / "questions" / f"{pid}.json").read_text(encoding="utf-8") == snap


def test_reading_a_split_sheet_again_carries_the_splits_of_unchanged_items(env, tmp_path):
    pid, items, splits = split_sheet_on_file(env, tmp_path)
    old_text(env.st, pid, change_item=items[1]["id"])
    dry = prep.reread(env.st, [pid], False)[0]
    assert (dry["changed"], dry["splits_carried"], dry["splits_dropped"]) == (True, 1, 1)
    r = prep.reread(env.st, [pid], True)[0]
    assert (r["changed"], r["splits_carried"], r["splits_dropped"]) == (True, 1, 1) and "1 dropped" in r["reason"]
    now = env.st.list_questions(paper_id=pid)
    kept = [q for q in now if q.get("origin") == "solution"]
    assert [q["id"] for q in kept] == [splits[0]]                               # same id: no new split, no model call
    target = next(q for q in now if q["id"] == kept[0]["split_of"])
    assert target.get("origin") != "solution" and target["text"] == items[0]["text"] and target["id"] != items[0]["id"]
    assert len([q for q in now if q.get("origin") != "solution"]) == len(items)


def test_a_split_he_accepted_still_holds_the_sheet(env, tmp_path):
    pid, items, splits = split_sheet_on_file(env, tmp_path)
    old_text(env.st, pid)
    env.st.update_question(splits[0], {"status": "accepted", "marks": 5})
    r = prep.reread(env.st, [pid], True)[0]
    assert r["changed"] is False and "1 accepted" in r["reason"]
