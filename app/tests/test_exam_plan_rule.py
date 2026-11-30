"""The exam plan's rule (wave EW16, E-02 and the rule a to e in ww_exams.py). Made-up subjects and dates only."""
import copy

from jarvis_app import ww_engines
from jarvis_app.ww_base import no_shame
from jarvis_app.ww_exams import canon_state, due_dates, exams, open_marks, topic_key

TODAY = "2026-11-30"
DATES = ["2026-12-08", "2026-12-10", "2026-12-14", "2026-12-16", "2026-12-18", "2026-12-21",
         "2026-12-28", "2026-12-29", "2026-12-31"]
NAMES = ["Optics", "Botany", "Geology", "Acoustics", "Ceramics", "Zoology", "Topology", "Rhetoric", "Glaciology"]


def subject(i):
    return {"id": f"s{i}", "name": NAMES[i], "units": [
        {"n": 1, "title": "Basics", "exam_weight": "med", "topics": [f"t{i}a", f"t{i}b"]},
        {"n": 2, "title": "Methods", "exam_weight": "high", "topics": [f"t{i}c", f"t{i}d", f"t{i}e"]},
        {"n": 3, "title": "Cases", "exam_weight": "low", "topics": [f"t{i}f"]}]}


SUBJ = [subject(i) for i in range(9)]
SHEET = [{"id": f"p{i}", "subject": f"s{i}", "title": NAMES[i], "date": d, "start": "10:00", "end": "13:00",
          "units": [1, 2, 3], "max": 70} for i, d in enumerate(DATES)]


def done_all(i, state="completed"):
    return {f"s{i}": {"topics": {topic_key(u["n"], t): {"state": state} for u in SUBJ[i]["units"] for t in u["topics"]}}}


def run(sheet=SHEET, prep=None, today=TODAY, **raw):
    return exams(ww_engines.normalize_inputs({"exams": sheet, **raw}), today, subjects=SUBJ, prep=prep or {})


def blocks(day):
    return [b for s in day["slots"] for b in s["blocks"]]


# ------------------------------------------------------------------ the worked check of the contract
def test_due_dates_of_a_run_of_close_papers():
    due = due_dates(ww_engines.normalize_inputs({"exams": SHEET})["exams"])
    # the 10th has one free day (the 9th) after the 8th, so the same rule makes it due on the 8th
    assert due["p0"][0] == "2026-12-08" and due["p1"][0] == "2026-12-08" and due["p2"][0] == "2026-12-14"
    assert due["p3"][0] == "2026-12-14" and due["p4"][0] == "2026-12-14"     # 1 free day each before them
    assert due["p5"][0] == "2026-12-21"                                       # 2 free days after the 18th: its own date
    assert due["p6"][0] == "2026-12-28" and due["p7"][0] == "2026-12-28"     # the 29th is due on the 28th
    assert "1 free day" in due["p3"][1]
    r = run()
    assert {p["id"]: p["due"] for p in r["papers"]}["p7"] == "2026-12-28"


def test_the_days_before_the_8th_give_the_papers_due_on_the_14th_blocks():
    # the 8th and 10th mostly done, the 14th done, the 16th and 18th wholly open: their early due date pulls them in
    prep = {**done_all(0), **done_all(1), **done_all(2)}
    r = run(prep=prep)
    early = [d for d in r["days"] if d["date"] < "2026-12-08"]
    got = {b["paper"] for d in early for b in blocks(d)}
    assert {"p3", "p4"} <= got
    seventh = next(d for d in r["days"] if d["date"] == "2026-12-07")
    assert {b["paper"] for b in blocks(seventh)} == {"p0"} and "this day is that paper's" in seventh["why"]


def test_rule_a_splits_the_day_before_two_consecutive_papers_by_open_marks():
    r = run(prep=done_all(6))                      # the 28th done (15 % open), the 29th wholly open
    d27 = next(d for d in r["days"] if d["date"] == "2026-12-27")
    mins = {}
    for b in blocks(d27):
        mins[b["paper"]] = mins.get(b["paper"], 0) + b["minutes"]
    assert set(mins) == {"p6", "p7"} and mins["p7"] > mins["p6"]
    assert "split between" in d27["why"] and "open marks" in d27["why"]


def test_rule_b_after_a_paper_and_a_rest_the_time_goes_to_the_next_paper():
    r = run()
    d8 = next(d for d in r["days"] if d["date"] == "2026-12-08")
    after = next(s for s in d8["slots"] if s["label"] == "After the paper")
    assert {b["paper"] for b in after["blocks"]} == {"p1"}
    assert all(b["start"] >= "14:30" for b in after["blocks"])          # 13:00 end + 90 minutes rest
    assert "rest of 90 minutes" in after["why"]


def test_rule_c_at_most_three_subjects_and_no_block_under_two_sprints():
    r = run()
    for d in r["days"]:
        for s in d["slots"]:
            if s["rule"] == "c":
                assert len({b["paper"] for b in s["blocks"]}) <= 3
                per = {}
                for b in s["blocks"]:
                    per[b["paper"]] = per.get(b["paper"], 0) + b["sprints"]
                assert all(n >= 2 for n in per.values())


def test_open_marks_keep_a_floor_of_fifteen_percent():
    p = {"max": 70}
    done = [{"state": "mastered"}] * 4
    assert open_marks(p, done) == (10.5, 0.15)
    assert open_marks(p, [{"state": "none"}, {"state": "completed"}]) == (35.0, 0.5)
    assert open_marks(p, []) == (70.0, 1.0)


def test_a_floor_gives_a_far_weak_subject_a_daily_thread():
    sheet = copy.deepcopy(SHEET)
    sheet[8]["floor_minutes"] = 50
    r = run(sheet)
    c_days = [d for d in r["days"] if any(s["rule"] == "c" for s in d["slots"])]
    assert c_days and all("p8" in {b["paper"] for b in blocks(d)} for d in c_days)


def test_each_block_names_a_subject_and_the_unit_with_most_open_topics():
    r = run()
    first = blocks(r["days"][0])[0]
    assert first["ref"]["subject"].startswith("s") and first["ref"]["unit"] == 2    # unit 2 holds 3 of 6 topics
    assert first["text"].endswith("unit 2 Methods") and first["sprints"] * 25 == first["minutes"]


# ------------------------------------------------------------------ E-02: only between wake and sleep, around what is fixed
def test_study_sits_between_wake_and_sleep_around_fixed_rows_and_classes():
    day = {"wake": "11:00", "sleep": "23:00", "sprint_minutes": 25,
           "fixed": [{"date": "2026-12-01", "start": "12:00", "end": "16:00", "text": "External practical", "kind": "practical"}]}
    tt = {"slots": [{"day": "wed", "start": "11:00", "end": "14:00", "subject": "s1"}]}
    r = run(day=day, timetable=tt, study={"weekday_minutes": 600})
    tue = next(d for d in r["days"] if d["date"] == "2026-12-01")
    for b in blocks(tue):
        assert b["start"] >= "11:00" and b["end"] <= "23:00"
        assert b["end"] <= "12:00" or b["start"] >= "16:00"
    wed = next(d for d in r["days"] if d["date"] == "2026-12-02")
    assert all(b["start"] >= "14:00" for b in blocks(wed))                # a class until 14:00
    dec9 = next(d for d in r["days"] if d["date"] == "2026-12-09")          # a Wednesday after the first paper: no class
    assert min(b["start"] for b in blocks(dec9)) == "11:00"


def test_never_during_a_paper():
    r = run()
    for d in r["days"]:
        if d["date"] in DATES:
            for b in blocks(d):
                assert b["end"] <= "09:00" or b["start"] >= "13:00"


def test_day_defaults_and_bad_rows_are_dropped():
    n = ww_engines.normalize_inputs({})
    assert n["day"] == {"wake": "10:00", "sleep": "01:00", "sprint_minutes": 25, "fixed": []}
    n = ww_engines.normalize_inputs({"day": {"wake": "9", "sprint_minutes": 500, "fixed": [
        {"date": "2026-12-01", "start": "25:00", "end": "11:00", "text": "x"},
        {"date": "2026-12-01", "start": "12:00", "end": "13:00", "text": "ok", "kind": "weird"}]}})
    assert n["day"]["wake"] == "10:00" and n["day"]["sprint_minutes"] == 60
    assert n["day"]["fixed"] == [{"date": "2026-12-01", "start": "12:00", "end": "13:00", "text": "ok", "kind": "other"}]
    assert any("fixed row" in w for w in n["warnings"])


def test_a_fixed_row_across_midnight_is_kept_as_two_and_said_so():
    n = ww_engines.normalize_inputs({"day": {"fixed": [
        {"date": "2026-12-01", "start": "22:00", "end": "01:30", "text": "Night shift", "kind": "other"}]}})
    assert [(f["date"], f["start"], f["end"]) for f in n["day"]["fixed"]] == [
        ("2026-12-01", "22:00", "23:59"), ("2026-12-02", "00:00", "01:30")]
    assert any("ends after midnight" in w for w in n["warnings"])


def test_his_settings_weigh_in_and_the_why_says_so():
    sheet = copy.deepcopy(SHEET)
    sheet[3]["difficulty"], sheet[4]["difficulty"] = "easy", "hard"       # equal papers, both due on the 14th
    r = run(sheet)
    got = {p["id"]: p["planned_minutes"] for p in r["papers"]}
    assert got["p3"] < got["p4"]
    assert {p["id"]: p["settings_factor"] for p in r["papers"]}["p3"] == 0.6
    assert any("difficulty easy" in d["why"] and "Your settings" in d["why"] for d in r["days"])
    sheet[5]["priority"] = "high"
    n = ww_engines.normalize_inputs({"exams": sheet})["exams"]
    assert n[5]["priority"] == "high" and n[0]["priority"] == "normal"
    assert ww_engines.normalize_inputs({"exams": [{**SHEET[0], "difficulty": "medium"}]})["exams"][0]["difficulty"] == "normal"


def test_turns_no_paper_due_within_16_days_waits_over_2_days_in_the_first_8():
    r = run()
    due = {p["id"]: p["due"] for p in r["papers"]}
    near = [pid for pid, d in due.items() if d <= "2026-12-16"]
    assert len(near) >= 4
    first8 = [f"2026-11-30"] + [f"2026-12-0{i}" for i in range(1, 8)]
    served = {d["date"]: {b["paper"] for b in blocks(d)} for d in r["days"]}
    for pid in near:
        gap = 0
        for day in first8:
            gap = 0 if pid in served.get(day, set()) else gap + 1
            assert gap <= 2, (pid, day)
    assert any("its turn: no block for" in d["why"] for d in r["days"])
    assert ww_engines.normalize_inputs({"exams": [{**SHEET[0], "floor_minutes": 45}]})["exams"][0]["floor_minutes"] == 45


def test_the_rule_is_printed_and_every_sentence_is_plain():
    r = run()
    assert r["reason"].startswith("a. The day before a paper") and "15 %" in r["reason"]
    words = " ".join([r["reason"], r["say"]] + [d["why"] for d in r["days"]] + r["risks"]).lower()
    for bad in ("important", "likely", "expected", "probability", "chance", "predict", "on track", "will be asked"):
        assert bad not in words
    assert no_shame(words)


def test_legacy_words_read_as_the_new_ones():
    assert canon_state("learned") == "completed" and canon_state("solid") == "mastered"
    assert canon_state("practised") == "practised" and canon_state("expert") is None
    prep = {"s0": {"topics": {topic_key(1, "t0a"): {"state": "solid"}, topic_key(1, "t0b"): {"state": "learned"}}}}
    p = run(prep=prep)["papers"][0]
    assert p["counts"]["mastered"] == 1 and p["counts"]["completed"] == 1
    assert p["counts"]["solid"] == 1 and p["counts"]["learned"] == 1       # the old keys still answer
    assert p["open_marks"] == round(70 * 4 / 6, 2)


def test_still_pure_and_its_invariants_hold():
    from jarvis_app.ww_check import exams_invariants
    i = ww_engines.normalize_inputs({"exams": SHEET})
    before = copy.deepcopy(i)
    a = exams(i, TODAY, subjects=SUBJ)
    assert a == exams(copy.deepcopy(i), TODAY, subjects=copy.deepcopy(SUBJ)) and i == before
    assert exams_invariants(a) == []
