"""Wave EW16 S5: a course's term read from its own words, and G-06's order (this term's courses first, then the
higher term, then the name). Course names here are invented."""
from __future__ import annotations

import pytest

from jarvis_app.routes_ww_gcr import term_of
from test_gcr_routes import B, env, envelope, synced  # noqa: F401  (fixtures)


@pytest.mark.parametrize("name, section, want", [
    ("Invented Circuits", "5th Semester", (5, "section")),
    ("3rd sem-INVENTED-XYZ", "ZZ1-ABC-IV 204", (3, "name")),            # the name speaks first
    ("Invented Analog", "Sec A 3rd sem", (3, "section")),
    ("5ZX1 Invented Civics", "A", (5, "name")),
    ("Invented Lab", "ZZ1-ABC-IV 204", (4, "section")),
    ("Invented Maths", "Semester 4", (4, "section")),
    ("Invented Elective", "Sem-VI", (6, "section")),
    ("26ZQ510", "", (5, "name")),                                        # a code's hundreds digit is the semester
    ("ZQC_303", "IIIrd Sem", (3, "name")),
    ("Invented Devices", "4sem", (4, "section")),
    ("Invented Fabrication", "5 th", (5, "section")),
    ("Invented Circuit_5th_ZQ_ABCD", "5th ZQ", (5, "name")),
    ("Invented University Vth Semester ZQ", "", (5, "name")),
    ("Invented Vehicles- V sem", "ZQ-1", (5, "name")),
    ("ZQE", "2nd Year", (4, "section")),                                 # a year is taken as its later semester
    ("B.tech. I yr ZQE", "ZQE", (2, "name")),
    ("Invented Writing", "CSE & ZQE", (None, None)),
    ("Invented Club", "A", (None, None)),
    ("Invented Vision Course", "I think so", (None, None)),              # a lone I or V is a word, not a term
])
def test_the_term_is_read_from_the_name_then_the_section(name, section, want):
    t = term_of(name, section)
    assert (t["n"], t["source"]) == want


def test_the_course_list_puts_this_term_first_and_keeps_the_old_order_on_request(synced):
    c = synced.c
    j = c.get(f"{B}/courses").json()
    envelope(j)
    rows = j["items"]
    assert rows and all(set(r["term"]) == {"n", "source"} and isinstance(r["current"], bool) for r in rows)
    key = [(not r["current"], -(r["term"]["n"] or 0), r["name"].lower()) for r in rows]
    assert key == sorted(key) and "of this term first" in j["reason"]
    by_name = c.get(f"{B}/courses", params={"order": "name"}).json()["items"]
    assert [r["name"].lower() for r in by_name] == sorted(r["name"].lower() for r in rows)
    assert c.get(f"{B}/courses", params={"order": "newest"}).status_code == 400
