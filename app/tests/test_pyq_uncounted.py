"""The evening sheet takes topics no paper on file ever set (wave EW15): a topic whose only questions were drafted
from notes has no counted terms, so R-17 skips it; it must still reach the sheet, after the counted topics."""
from jarvis_app.ww_pyq import roles, tonight

TOPICS = [{"unit": 1, "topic": "Diodes", "key": "1|Diodes", "weight": "low"},
          {"unit": 2, "topic": "Amplifiers", "key": "2|Amplifiers", "weight": "high"},
          {"unit": 3, "topic": "Oscillators", "key": "3|Oscillators", "weight": "med"},
          {"unit": 4, "topic": "Filters", "key": "4|Filters", "weight": "high"}]


def _q(i):
    return {"id": f"q{i}", "marks": 5, "status": "accepted"}


def test_topics_without_a_pattern_follow_in_weight_then_syllabus_order():
    by_topic = {"1|Diodes": [_q(1)], "2|Amplifiers": [_q(2), _q(3)], "4|Filters": [_q(4)]}
    picks = tonight.uncounted_picks(TOPICS, by_topic, counted={"4|Filters"})
    assert [p["key"] for p in picks] == ["2|Amplifiers", "1|Diodes"]          # counted one and the empty one left out
    assert picks[0]["question_ids"] == ["q2", "q3"]


def test_an_uncounted_pick_prints_no_counted_term():
    p = tonight.uncounted_picks(TOPICS, {"1|Diodes": [_q(1)]}, counted=set())[0]
    assert p["counted"] is False and p["gain"] is None
    assert p["terms"]["marks_weight"] is None and p["terms"]["seen_share"] is None and p["terms"]["proficiency"] is None
    why = tonight.why_of(p, 9)
    assert why["counted"] is False and why["reason"] == tonight.NO_PAPER_REASON and why["marks_weight"] is None


def test_a_topic_a_paper_did_set_does_not_say_no_paper_set_it():
    by_topic = {"1|Diodes": [_q(1)], "2|Amplifiers": [_q(2)]}
    picks = tonight.uncounted_picks(TOPICS, by_topic, counted=set(), set_in={"1|Diodes": (2, 4), "2|Amplifiers": (0, 4)})
    why = {p["key"]: p["reason"] for p in picks}
    assert why["2|Amplifiers"] == tonight.NO_PAPER_REASON
    assert why["1|Diodes"].startswith("set in 2 of 4 papers on file; not in the counted order")


def test_choose_walks_counted_picks_first_then_the_uncounted():
    counted = {"key": "4|Filters", "unit": 4, "topic": "Filters", "terms": {}, "question_ids": ["q4"]}
    extra = tonight.uncounted_picks(TOPICS, {"1|Diodes": [_q(1)]}, counted={"4|Filters"})
    accepted = {"q1": _q(1), "q4": _q(4)}
    chosen = tonight.choose([counted] + extra, accepted, set(), 5, "s-test")
    assert [q["id"] for _, q in chosen] == ["q4", "q1"]


def test_a_sheet_item_says_when_its_question_was_never_checked():
    p = {"unit": 1, "topic": "Diodes", "key": "1|Diodes"}
    sheet = tonight.make_sheet("s1", "2026-12-01", "x", [(p, {**_q(1), "unchecked": True}), (p, _q(2))], "t")
    assert [it["unchecked"] for it in sheet["items"]] == [True, False]


def test_a_question_flagged_wrong_counts_nowhere():
    assert roles.counts_as_question({"flag": "wrong"}, {"role": "paper"}) is False
    assert roles.counts_as_question({"flag": None}, {"role": "paper"}) is True
