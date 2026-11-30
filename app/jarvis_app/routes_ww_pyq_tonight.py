"""/api/mission/pyq/tonight: the evening practice sheet the app builds by itself, and the marks he types back (ww_pyq/tonight.py).

    GET    /api/mission/pyq/tonight                   R-55 today's sheet, earlier sheets awaiting marks, the settings, the papers ahead
    PUT    /api/mission/pyq/tonight/settings          R-56 {on?, hour? "HH:MM", count? 3 to 12, horizon_days? 1 to 60}
    POST   /api/mission/pyq/tonight/build             R-57 {date?, subject?}: the sheet of a day, each item with its text and why
    GET    /api/mission/pyq/tonight/sheets/{sid}      R-85 one stored sheet as R-57 answers it; 404 unknown or malformed; builds nothing
    POST   /api/mission/pyq/tonight/{sid}/marks       R-58 {items: [{question_id, got, minutes?, out_of?, keep?}]}: kept in the sheet and the plan
    GET    /api/mission/pyq/tonight/{sid}/print       R-59 the sheet as A4 HTML through the print set of R-25

The subject is the paper nearest in date on his date sheet (ww_engines inputs, the rows ww_exams reads) unless he names
one; with a focus (R-88, ww_pyq/focus.py) it is the nearest paper among the focus subjects, and R-55 answers
`focus` and `passed_over` [{subject, date, days_left, why: "not in your focus"}] for each nearer paper of another
subject (every one in the horizon when no focus subject has a paper ahead). The topics follow the counted order of R-17 (ww_pyq.next.practise_next with the same terms, over every topic, not a
gap), one accepted question a topic, none that stood on the last three sheets of the subject. Within a topic the
question is of the level he stands on there (ladder.stands_on over the same questions and marks as R-76, then
ladder.order_for_sheet: that level, the nearest below, then above, unlabelled last); each item carries `level` and its
why carries `stands_on` and the ladder's sentence. A build reads the store once. A sheet once built is kept as it is,
so the same day and subject always answer the same sheet. Marks go where R-27 sends them, the plan's paper_marks list
of the topic, tagged origin "sheet" and the sheet id so a second post for a question replaces the first instead of
counting twice (tonight.write_marks, the one writer R-84 shares); that list is what R-17's proficiency reads, so the
order moves with them. Each mark keeps `level`, its question's level when it was marked. They are not added to
attempts.jsonl or exam_prep papers: those hold generated papers, and the ledger reads sheets from their files.

The clock rides on the app's reminder scheduler (routes_reminders, which sorts first and leaves svc.reminder_scheduler):
its once-a-second tick also looks at this clock, at most every 30 seconds, and the reminder is raised through
svc.reminders like any other. No thread or task of its own. Off means nothing is built and nothing is raised; one day
never gets two reminders (tonight.clock_step writes the day before it reminds). Every JSON answer is the
{state, reason, source, ...} envelope of ww_pyq/api.py.
"""
from __future__ import annotations

import time
from datetime import date, datetime
from typing import Any, Optional

from fastapi import Body, FastAPI, HTTPException
from fastapi.responses import HTMLResponse
from starlette.concurrency import run_in_threadpool

from . import routes_ww_pyq_ladder as ladder_routes
from . import ww_generator
from .ww_pyq import api, focus, ladder, next as pnext, patterns, printset, tag, tonight
from .ww_pyq.roles import counts_as_question
from .ww_pyq import store as store_mod

SOURCE = "your papers on file and your date sheet"
SOURCE_MARKS = "the marks you typed"
_ALL_MINUTES = 10 ** 9           # the whole counted order of R-17, not the topics of one gap
_CLOCK_EVERY_S = 30.0            # the scheduler ticks every second; once in 30 s is plenty for a sheet set by the minute
_LETTERS = "ABCDEFGHIJKL"        # one print section per marks value; a sheet holds at most 12 questions
NOT_PRINTED_NOTE = "marks not printed"
ASSUMED_NOTE = "marks assumed from your papers' printed marks"     # a draft's marks (draft_fill.assumed_marks)
UNCHECKED_NOTE = "written by the model from your notes, not checked"
_UNPRINTED = "__marks-not-printed__"   # stands for a null marks value through the print set, then is replaced by the note
NOT_IN_FOCUS = "not in your focus"     # the one reason R-55 gives for a nearer paper the sheet passed over (R-88)


def _store():
    return store_mod.default_store()


def _plural(n: int, one: str, many: str) -> str:
    return f"{n} {one if n == 1 else many}"


def _g(x: Any) -> str:
    return format(float(x), "g")


def exams_of() -> list[dict]:
    """The date sheet he typed in Settings (the exam rows ww_exams reads: id, subject, title, date, start)."""
    from . import ww_engines
    try:
        return list(ww_engines.load_inputs().get("exams") or [])
    except Exception:              # a broken inputs file must not take the sheet down; it reads as no paper ahead
        return []


def register(app: FastAPI, svc, bus) -> None:
    def publish(text: str) -> None:
        try:
            bus.publish("mission", "update", text[:140])
        except Exception:
            pass

    def plan():
        p = getattr(svc, "plan", None)
        if p is None:
            raise HTTPException(503, "The plan store is not up yet.")
        return p

    def subjects() -> list[dict]:
        return (plan().academics() or {}).get("subjects") or []

    def subject_of(name: Any) -> dict:
        if not isinstance(name, str) or not name.strip():
            raise ValueError("Say which subject.")
        want = name.strip().lower()
        for s in subjects():
            if str(s.get("id") or "").lower() == want:
                return s
        raise KeyError("No such subject.")

    def name_of(sub: dict) -> str:
        return str(sub.get("name") or sub.get("id") or "")

    def papers_ahead(day: str, horizon: Optional[int]) -> list[dict]:
        """Exam rows from `day` on, within the horizon when one is given, nearest first."""
        d0 = date.fromisoformat(day)
        out = []
        for e in exams_of():
            try:
                left = (date.fromisoformat(str(e.get("date") or "")) - d0).days
            except ValueError:
                continue
            if left < 0 or (horizon is not None and left > horizon):
                continue
            out.append({"subject": str(e.get("subject") or "").lower(), "title": str(e.get("title") or e.get("id") or ""),
                        "date": str(e["date"]), "days_left": left, "_start": str(e.get("start") or ""), "_id": str(e.get("id") or "")})
        out.sort(key=lambda r: (r["date"], r["_start"], r["_id"]))
        return out

    def public(rows: list[dict]) -> list[dict]:
        return [{k: v for k, v in r.items() if not k.startswith("_")} for r in rows]

    def days_left_for(subject_id: str, day: str) -> Optional[int]:
        return next((r["days_left"] for r in papers_ahead(day, None) if r["subject"] == subject_id), None)

    def accepted_of(papers: list[dict], questions: list[dict]) -> dict:
        # a question prints from its words or its page crop; one with neither cannot stand on a sheet. Marks on file, or
        # marks not printed (a question bank's, wave EW11). A solution's items and an item judged not a question never
        # stand: the counted order leaves them out already (patterns), and so does this. Rows already read: a build
        # reads the store once (wave EW14 W5).
        # one filter for every counted view (roles.counts_as_question): a question split out of a solution sheet stands,
        # the sheet's own items and notes do not
        by_id = {p["id"]: p for p in papers}
        return {q["id"]: q for q in questions
                if q.get("status") == "accepted" and tonight.can_stand(q) and counts_as_question(q, by_id.get(q["paper_id"]))
                and q.get("not_question") is not True
                and (str(q.get("text") or "").strip() or (q.get("crop") or {}).get("png"))}

    def standing_of(st, sid: str, papers: list[dict], questions: list[dict], keys: list[str]) -> dict:
        """{topic key: (level or None, sentence)} for the topics of the counted order: ladder.stands_on over the topic's
        accepted questions and the ledger's marks, the same inputs as R-76. The setting is read once a build."""
        pct = ladder.load_settings(st)["pass_percent"]
        by_q = ladder_routes.questions_by_topic(papers, questions)
        by_a, _ = ladder_routes.marks_by_topic(st, sid)
        return {k: ladder.stands_on(ladder.rows_for_topic(by_q.get(k, []), by_a.get(k, [])), pct) for k in keys}

    def counted_order(st, sub: dict, sid: str, papers: list[dict], questions: list[dict]) -> tuple[list[dict], dict]:
        """R-17 as routes_ww_pyq_patterns computes it: the same patterns, proficiency, attempts and syllabus weights."""
        ps = patterns.compute_patterns(questions, papers)
        keys = [t["key"] for t in ps["topics"]]
        saved = plan().load() or {}
        states = ((saved.get("exam_prep") or {}).get(sid) or {}).get("topics") or {}
        marks = (saved.get("paper_marks") or {}).get(sid) or {}
        prof = ww_generator.proficiency(states, marks, keys)
        attempts = {k: len(marks.get(k) or []) for k in keys}
        weights = {t["key"]: {"high": 3, "med": 2, "low": 1}.get(t.get("weight", "med"), 2) for t in tag.topics_of(sub)}
        return pnext.practise_next(ps, prof, _ALL_MINUTES, attempts=attempts, weights=weights), ps

    def answer_of(st, sheet: dict, questions: Optional[list[dict]] = None) -> dict:
        """The stored sheet with each item's words, its crop reference and the terms that chose it. The questions are
        found in one pass over the store (or in the rows the caller read): a get_question per item read every question
        file until it hit, 12 items times 90 files on a store of his size (wave EW14 W5)."""
        why = tonight.load_why(st, sheet["id"])
        got = {m["question_id"]: m for m in sheet.get("marks") or []}
        want = {it["question_id"] for it in sheet.get("items") or []}
        rows = questions if questions is not None and want <= {q["id"] for q in questions} else st.list_questions()
        by_id = {q["id"]: q for q in rows if q["id"] in want}
        items = []
        for it in sheet.get("items") or []:
            qid = it["question_id"]
            q = by_id.get(qid) or {}               # deleted since: the row stays, its words are gone
            try:
                crop = f"/api/mission/pyq/crops/{qid}" if q and st.crop_path_of(q) is not None else None
            except (ValueError, OSError):
                crop = None
            w = why.get(qid)
            if isinstance(w, dict) and "measured" not in w:
                # a sheet built before why carried measured: the stored proficiency is R-17's default exactly when the
                # topic was unmeasured, so a measured 0.5 reads as unmeasured, never the other way round; a missing or
                # null term is no measurement at all
                p = w.get("proficiency")
                real = isinstance(p, (int, float)) and not isinstance(p, bool)
                w = {**w, "measured": real and p != pnext.UNMEASURED}
            if isinstance(w, dict) and "stands_on" not in w:
                # a sheet built before the ladder chose (wave EW14): it says so, it does not guess a level afterwards
                w = {**w, "stands_on": None, "ladder": "Built before the sheet used the ladder."}
            # the level the item was built with; a sheet from before EW14 has none stored, so the question's today
            level = it["level"] if "level" in it else tonight._level_of(q) if q else None
            # origin and text_status come from the question, so a model draft, a variant or OCR text is marked on the
            # sheet; added to the answer only, the sheet file keeps its shared shape
            items.append({**it, "level": level, "text": str(q.get("text") or ""), "crop": crop, "why": w,
                          "origin": q.get("origin") or ("paper" if q else None), "text_status": q.get("text_status"),
                          # a draft's marks are the median of the subject's printed marks, not printed on any paper
                          "marks_source": q.get("marks_source"), "unchecked": q.get("unchecked") is True if q else it.get("unchecked") is True,
                          "mark": got.get(qid), "marks_note": NOT_PRINTED_NOTE if it.get("marks") is None
                          else ASSUMED_NOTE if q.get("marks_source") == "assumed" else ""})
        return {**sheet, "items": items, "unmarked": tonight.unmarked(sheet)}

    def passed_note(passed: list[dict]) -> str:
        if not passed:
            return ""
        names = {str(x.get("id") or "").lower(): name_of(x) for x in subjects()}
        rows = ", ".join(f"{names.get(r['subject'], r['subject'])} in {_plural(r['days_left'], 'day', 'days')}" for r in passed[:3])
        more = f" and {len(passed) - 3} more" if len(passed) > 3 else ""
        return f" Passed over, not in your focus: {rows}{more}."

    def choice(st, day: str, horizon: int) -> tuple[list[dict], list[dict], list[str]]:
        """(the papers ahead of his subjects that the sheet may take, nearest first; the nearer ones passed over; the
        focus). With a focus (R-88) only its subjects' papers may be taken, and every paper of another subject that
        comes before the first of them (or every one, when none of them has a paper ahead) is passed over and says why."""
        known = {str(x.get("id") or "").lower() for x in subjects()}
        mine = [r for r in papers_ahead(day, horizon) if r["subject"] in known]
        want = focus.active(st, sorted(known))
        if not want:
            return mine, [], []
        took = [r for r in mine if r["subject"] in want]
        first = took[0]["date"] if took else None
        passed = [{"subject": r["subject"], "date": r["date"], "days_left": r["days_left"], "why": NOT_IN_FOCUS}
                  for r in mine if r["subject"] not in want and (first is None or r["date"] <= first)]
        return took, passed, want

    def build(day: str, subject: Any = None) -> tuple[str, str, Optional[dict], Optional[dict], Optional[int]]:
        """(state, reason, sheet answer, subject, days_left). Nothing is written unless a sheet is made."""
        st = _store()
        s = tonight.load_settings(st)
        if subject is None:
            ahead, _, want = choice(st, day, s["horizon_days"])
            if not ahead:
                among = " among your focus subjects" if want else ""
                return ("waiting", f"No paper{among} on the date sheet in the next {_plural(s['horizon_days'], 'day', 'days')}.",
                        None, None, None)
            subject = ahead[0]["subject"]
        sub = subject_of(subject)
        sid_subject = str(sub["id"]).lower()
        sid = tonight.sheet_id(day, sid_subject)
        left = days_left_for(sid_subject, day)
        old = tonight.find_sheet(st, sid)
        if old is not None:
            return "live", f"The sheet of {day}: {_plural(len(old['items']), 'question', 'questions')}, {name_of(sub)}.", answer_of(st, old), sub, left
        # the store once a build: the papers, the subject's questions, and from them the accepted, the counted order
        # and the ladder (it was three reads of every question file, and one more per item for the answer)
        papers = st.list_papers(sid_subject)
        questions = st.list_questions(subject=sid_subject)
        accepted = accepted_of(papers, questions)
        if not accepted:
            return "waiting", f"No accepted question for {name_of(sub)} yet.", None, sub, left
        picks, ps = counted_order(st, sub, sid_subject, papers, questions)
        # then the syllabus topics not in the counted order but which have a question (his notes' drafts): after the
        # counted ones, with null terms and a reason that says whether any paper set the topic
        set_in = {t["key"]: (int(t.get("k") or 0), int(t.get("n") or 0)) for t in ps.get("topics") or []}
        picks = picks + tonight.uncounted_picks(tag.topics_of(sub), ladder_routes.questions_by_topic(papers, questions),
                                                {p.get("key") for p in picks}, set_in)
        if not picks:
            return "waiting", f"No topic of {name_of(sub)} has {pnext.MIN_QUESTIONS} reviewed questions yet.", None, sub, left
        standing = standing_of(st, sid_subject, papers, questions, [p.get("key") for p in picks])
        recent = tonight.recent_question_ids(st, sid_subject, day)
        chosen = tonight.choose(picks, accepted, recent, s["count"], sid, {k: v[0] for k, v in standing.items()})
        if not chosen:
            return ("waiting", f"Every question of the counted topics stood on the last {tonight.RECENT_SHEETS} sheets of {name_of(sub)}.",
                    None, sub, left)
        sheet = tonight.make_sheet(sid, day, sid_subject, chosen, datetime.now().isoformat(timespec="seconds"))
        why = {q["id"]: tonight.why_of(p, left, standing.get(p.get("key"))) for p, q in chosen}
        tonight.save_sheet(st, sheet, why)
        publish(f"tonight's sheet built: {len(chosen)} questions")
        short = "" if len(chosen) >= s["count"] else f" {_plural(len(chosen), 'topic', 'topics')} had a question to give."
        return ("live", tonight.reminder_text(len(chosen), name_of(sub), left) + "." + short,
                answer_of(st, sheet, questions), sub, left)

    def today() -> str:
        return date.today().isoformat()

    # ------------------------------------------------------------------ R-55
    @app.get("/api/mission/pyq/tonight")
    async def get_tonight():
        def work():
            st = _store()
            s = tonight.load_settings(st)
            day = today()
            ahead = papers_ahead(day, s["horizon_days"])
            known = {str(x.get("id") or "").lower(): x for x in subjects()}
            mine, passed, want = choice(st, day, s["horizon_days"])
            every = tonight.list_sheets(st)            # once a call, not once a question asked of it
            sheet = next((x for x in every if x.get("date") == day
                          and (not mine or x.get("subject") == mine[0]["subject"])), None)
            if sheet is None:
                sheet = next((x for x in every if x.get("date") == day), None)
            waiting_rows = [{"id": x["id"], "date": x["date"], "subject": x["subject"], "unmarked": tonight.unmarked(x)}
                            for x in every if (x.get("date") or "") < day and tonight.unmarked(x)]
            body = {"sheet": answer_of(st, sheet) if sheet else None, "awaiting_marks": waiting_rows, "settings": s,
                    "next_papers": public(ahead), "focus": want, "passed_over": passed}
            if not s["on"]:
                return api.ok("planned", f"The evening sheet is off. Switch it on and one is built at {s['hour']} each day.", SOURCE, **body)
            if not mine:
                among = " among your focus subjects" if want else ""
                return api.ok("waiting", f"No paper{among} on the date sheet in the next {_plural(s['horizon_days'], 'day', 'days')}."
                              + passed_note(passed), SOURCE, **body)
            sub = known[mine[0]["subject"]]
            if sheet is None and not accepted_of(st.list_papers(mine[0]["subject"]),
                                                 st.list_questions(subject=mine[0]["subject"], status="accepted")):
                return api.ok("waiting", f"No accepted question for {name_of(sub)} yet." + passed_note(passed), SOURCE, **body)
            if sheet is None:
                return api.ok("live", f"Tonight's sheet is built at {s['hour']}: {name_of(sub)}, paper in "
                                      f"{_plural(mine[0]['days_left'], 'day', 'days')}." + passed_note(passed), SOURCE, **body)
            reason = tonight.reminder_text(len(sheet["items"]), name_of(known.get(sheet["subject"]) or {"id": sheet["subject"]}),
                                           days_left_for(sheet["subject"], day)) + "."
            if waiting_rows:
                reason += f" {_plural(len(waiting_rows), 'earlier sheet is', 'earlier sheets are')} waiting for marks."
            return api.ok("live", reason + passed_note(passed), SOURCE, **body)
        return await run_in_threadpool(api.guard, work)

    # ------------------------------------------------------------------ R-56
    @app.put("/api/mission/pyq/tonight/settings")
    async def put_settings(body: dict = Body(...)):
        def work():
            s = tonight.save_settings(_store(), body)
            if not s["on"]:
                return api.ok("planned", "The evening sheet is off: nothing is built and nothing reminds you.", "your settings", settings=s)
            return api.ok("live", f"Each day at {s['hour']}: {s['count']} questions for the paper nearest in date within "
                                  f"{_plural(s['horizon_days'], 'day', 'days')}.", "your settings", settings=s)
        return await run_in_threadpool(api.guard, work)

    # ------------------------------------------------------------------ R-57
    @app.post("/api/mission/pyq/tonight/build")
    async def post_build(body: dict = Body(default_factory=dict)):
        def work():
            if not isinstance(body, dict) or set(body) - {"date", "subject"}:
                raise ValueError("Send {date?, subject?}.")
            day = tonight.check_date(body["date"]) if body.get("date") is not None else today()
            subject = body.get("subject")
            if subject is not None and not isinstance(subject, str):
                raise ValueError("Say which subject.")
            state, reason, sheet, _, _ = build(day, subject)
            return api.ok(state, reason, SOURCE, sheet=sheet)
        return await run_in_threadpool(api.guard, work)

    # ------------------------------------------------------------------ R-85
    @app.get("/api/mission/pyq/tonight/sheets/{sid}")
    async def get_sheet(sid: str):
        def work():
            tonight.check_sheet_id(sid)                # a malformed id is an unknown sheet: 404, no path is built
            st = _store()
            sheet = tonight.load_sheet(st, sid)        # reads only; a missing sheet is 404, never built here
            left = tonight.unmarked(sheet)
            reason = (f"The sheet of {sheet['date']}: {_plural(len(sheet['items']), 'question', 'questions')}, "
                      + (f"{left} still unmarked." if left else "every question marked."))
            return api.ok("live", reason, SOURCE, sheet=answer_of(st, sheet))
        return await run_in_threadpool(api.guard, work)

    # ------------------------------------------------------------------ R-58
    @app.post("/api/mission/pyq/tonight/{sid}/marks")
    async def post_marks(sid: str, body: dict = Body(...)):
        def work():
            tonight.check_sheet_id(sid)
            p = plan()
            st = _store()
            if not isinstance(body, dict) or set(body) != {"items"}:
                raise ValueError("Send the marks as {items: [{question_id, got, minutes?, out_of?, keep?}]}.")
            with tonight._LOCK:
                sheet = tonight.load_sheet(st, sid)
                new, kept = tonight.apply_marks(sheet, body["items"], datetime.now().isoformat(timespec="seconds"),
                                                tonight.levels_now(st, sheet))
                keep = tonight.keeps(body["items"])
                # the one writer R-84 also goes through (tonight.write_marks): where R-27 writes, tagged so a second
                # post replaces its own entry; it answers the proficiency of the topics touched
                prof = tonight.write_marks(p, sheet, kept, today())
                keys = sorted(prof)
                tonight.save_sheet(st, new)
            # keep: his out_of becomes the question's own marks, set by hand (marks_source "hand"); the sheet's item stays
            # as it was built, its mark row holds the same number as max
            remembered, lost = [], []
            for qid, out_of in keep.items():
                try:
                    st.update_question(qid, {"marks": out_of}, "hand")
                    remembered.append(qid)
                except (KeyError, ValueError):
                    lost.append(qid)                       # gone since the sheet was built: the mark itself is kept
            got_sum, max_sum = sum(m["got"] for m in kept), sum(m["max"] for m in kept)
            left = tonight.unmarked(new)
            publish(f"sheet marks saved: {_g(got_sum)} of {_g(max_sum)}")
            reason = (f"Saved marks for {_plural(len(kept), 'question', 'questions')}: {_g(got_sum)} of {_g(max_sum)}."
                      + (f" {_plural(left, 'question is', 'questions are')} still unmarked." if left else " Every question is marked.")
                      + (f" Your out of is kept as the marks of {_plural(len(remembered), 'question', 'questions')}." if remembered else "")
                      + (f" {_plural(len(lost), 'question is', 'questions are')} no longer on file, so its out of was not kept."
                         if lost else ""))
            return api.ok("live", reason, SOURCE_MARKS, sheet=answer_of(st, new), saved=len(kept),
                          total={"got": got_sum, "max": max_sum}, marked_by="you", proficiency={k: prof.get(k) for k in keys},
                          kept_marks=remembered)
        return await run_in_threadpool(api.guard, work)

    # ------------------------------------------------------------------ R-59
    @app.get("/api/mission/pyq/tonight/{sid}/print")
    async def get_print(sid: str):
        def work():
            tonight.check_sheet_id(sid)
            st = _store()
            sheet = tonight.load_sheet(st, sid)
            ans = answer_of(st, sheet)
            try:
                title = name_of(subject_of(sheet["subject"]))
            except (KeyError, ValueError, HTTPException):
                title = sheet["subject"]
            sections: list[dict] = []
            for it in ans["items"]:
                # a question whose marks are not printed has its own section; its marks never pass through float()
                mk = _UNPRINTED if it["marks"] is None else it["marks"]
                sec = next((x for x in sections if (x["marks"] == mk if mk == _UNPRINTED or x["marks"] == _UNPRINTED
                                                    else float(x["marks"]) == float(mk))), None)
                if sec is None:
                    sec = {"name": _LETTERS[len(sections)], "marks": mk, "slots": []}
                    sections.append(sec)
                words = it["text"] + (f" [{UNCHECKED_NOTE}]" if it.get("unchecked") and it["text"] else "")
                sec["slots"].append({"n": it["n"], "source": "hand", "question_id": it["question_id"], "text": words,
                                     "has_crop": it["crop"] is not None, "marks": mk})
            for sec in sections:
                sec["attempt"] = sec["set"] = len(sec["slots"])
            unprinted = sum(1 for it in ans["items"] if it["marks"] is None)
            header = "Practice sheet from your bank. Not an official paper."
            if unprinted:
                header += (f" {_plural(unprinted, 'question prints', 'questions print')} no marks: give your own out of "
                           "when you mark it; the total counts only printed marks.")
            drafted = sum(1 for it in ans["items"] if it.get("unchecked"))
            assumed = sum(1 for it in ans["items"] if it.get("marks_source") == "assumed" and it["marks"] is not None)
            if drafted:
                header += (f" {_plural(drafted, 'question was', 'questions were')} written by the model from your notes "
                           "and not checked; each says so.")
            if assumed:
                header += (f" The marks of {_plural(assumed, 'question', 'questions')} are assumed from your papers' "
                           "printed marks and are left out of the total.")
            paper = {"id": sheet["id"], "title": f"Tonight, {sheet['date']}: {title}", "seed": None, "header": header,
                     "total_marks": sum(float(it["marks"]) for it in ans["items"]
                                        if it["marks"] is not None and it.get("marks_source") != "assumed"),
                     "duration_min": None, "made": sheet.get("built_at"), "sections": sections}
            html = printset.render_print(paper, "paper", store=st)
            html = (html.replace(f"{_UNPRINTED} marks each", NOT_PRINTED_NOTE)
                    .replace(f"[{_UNPRINTED}]", f"[{NOT_PRINTED_NOTE}]").replace(_UNPRINTED, NOT_PRINTED_NOTE))
            # the print set's footer names a generated paper's seed; a sheet has none, so the line names the sheet
            return html.replace("<footer>Seed . Paper ", "<footer>Sheet ", 1)
        html = await run_in_threadpool(api.guard, work)
        return HTMLResponse(html)

    # ------------------------------------------------------------------ the clock
    def clock_build(day: str) -> Optional[dict]:
        state, _, sheet, sub, left = build(day)
        if state != "live" or not sheet:
            return None
        return {"sheet": sheet, "subject_name": name_of(sub) if sub else sheet["subject"], "days_left": left}

    def clock_look(now_ts: float) -> Optional[dict]:
        rs = getattr(svc, "reminders", None)
        if getattr(svc, "plan", None) is None or rs is None:
            return None                            # nothing to build from, or nowhere to remind: the day is not used up
        return tonight.clock_step(_store(), datetime.fromtimestamp(now_ts), clock_build,
                                  lambda text: rs.create(text=text, kind="reminder", due=rs.clock(), origin="tonight"))

    app.state.pyq_tonight_clock = clock_look
    sched = getattr(svc, "reminder_scheduler", None)
    if sched is None:
        return                                     # no scheduler mounted (a test app): the clock is callable, not wired
    # registered again on the same scheduler (a second app in one process): wrap the scheduler's own tick, not the
    # earlier wrapper, so the clock is looked at once per tick however many times the routes were registered
    inner = getattr(sched.tick, "_tonight_inner", sched.tick)
    last = [float("-inf")]

    def tick(now: Optional[float] = None):
        t = sched.clock() if now is None else now
        if not 0 <= t - last[0] < _CLOCK_EVERY_S:
            last[0] = t
            try:
                clock_look(t)
            except Exception as e:                 # the reminders must outlive a bad sheet
                try:
                    bus.publish("mission", "error", f"Tonight's sheet could not be built: {e}"[:140])
                except Exception:
                    pass
        return inner(now)

    tick._tonight_inner = inner
    sched.tick = tick
