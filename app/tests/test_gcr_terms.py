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
    ("26HU510", "", (None, None)),                                       # a course code that is not a term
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
