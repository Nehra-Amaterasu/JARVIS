"""/api/mission/pyq/prep: preparing his question store for the loop (ww_pyq/assign.py, ww_pyq/prep.py; wave EW11, B2 to B5).

    GET    /api/mission/pyq/prep                   R-65 the counts by subject: papers, without_subject, questions, pending, accepted, with_marks, tagged, sheet_ready_topics, courses; solutions apart
    POST   /api/mission/pyq/prep/subjects          R-66 {apply?, use_model?, limit?} a subject for each paper without one, naming the rule that spoke; each paper's role
    POST   /api/mission/pyq/prep/reread            R-67 {papers?, apply?} a paper read again with today's reader, before and after; 409 while the desk reads
    POST   /api/mission/pyq/prep/tags              R-68 {subject, apply?, use_model?, limit?} rule tags first, then the model's picks in batches of 20
    GET    /api/mission/pyq/prep/policy            R-69 {auto_accept}, off by default
    PUT    /api/mission/pyq/prep/policy            R-69 {auto_accept: bool}
    POST   /api/mission/pyq/prep/accept            R-70 {subject} accepts only the questions safe to trust without his eye, when the policy is on
    POST   /api/mission/pyq/prep/unaccept          R-71 {subject} every question accepted by rule goes back to pending
    POST   /api/mission/pyq/prep/levels            R-75 {subject, apply?, use_model?, limit?} a level 1 to 5 on each question: rule first, then the model in batches of 20
    POST   /api/mission/pyq/prep/solutions         R-86 {paper?, subject?, apply?, use_model?, limit?} the question part of each solution-sheet item, split at its answer marker
    POST   /api/mission/pyq/prep/shelve            R-87 {apply?} papers of courses of an earlier term shelved by rule: {shelved, unshelved, by_course: [{course, papers, questions}]}
    POST   /api/mission/pyq/prep/settle            R-92 {subject?, apply?} the waiting questions settled by rule, none left for him: {taken, marks_not_read, marks_not_printed, brought_back, aside, waits, applied}
    POST   /api/mission/pyq/prep/settle/undo       R-93 {subject?} what the rule settled and he has not touched goes back to waiting: {returned}
    POST   /api/mission/pyq/prep/run               R-72 {steps: "all" or [shelve|subjects|reread|solutions|tags|drafts|levels|accept], subjects?, use_model?} the steps in one background job
    GET    /api/mission/pyq/prep/run               R-73 {status, step, done, total, counts_before, counts_now, seconds, failures, sentences} of that job
    DELETE /api/mission/pyq/prep/run               R-74 stops it after the batch or paper in hand

Every step is reversible and every value names who set it: "rule", or "model" with the model's name. Nothing overwrites what he
set by hand. With apply false (the default) a step answers what it would do and writes nothing. use_model false, or the model
switched off (ww_claude_cli, or rules only), means no model is called at all. A test sets app.state.pyq_prep_provider to stand
in for the model. The subjects and their syllabus come from the plan store (svc.plan); an unknown subject is 404, a missing
one 400, a plan that is not up yet 503. Every answer is the {state, reason, source, ...} envelope of ww_pyq/api.py.

R-87 (wave EW15 S1, ww_pyq/shelve.py): a paper without a subject whose Classroom file's course has no subject is shelved
(`shelved`, `shelved_reason` "a course of an earlier term", `shelved_course`, `shelved_source` "rule"); `include: false`
on a course is not a reason. A shelved paper and its questions are in none of R-65's counts, only in `shelved`
{papers, questions}; the model is not asked a subject for one (R-66 `counts.shelved`). A damaged manifest is fault and
changes nothing; no sync on file is waiting and changes nothing.

The job (R-72): a model batch of 20 took 30 to 50 s and reading 89 papers again 510 s on his store (28 Nov), so a screen
cannot wait on those steps. One run at a time, on a thread of its own (app.state.pyq_prep_job), the steps in the order
shelve, subjects, reread, solutions, tags, drafts, levels, accept (prep.ORDER),
each with apply on; `steps: "all"` is every one of them (wave EW15 S4, one press). With no `subjects` the run works for
his focus (R-88, routes_ww_pyq_focus.py) when he has one, else for every subject; the subjects step always chooses among
all his subjects. R-73's `sentences` [{step, sentence}] says in one sentence what each finished step did, from its own
counts. 409 while it, the paper desk (app.state.pyq_ingest) or
OCR (app.state.pyq_ocr) runs, and the steps that write (R-66, R-68, R-75, R-86 and R-87 with apply, R-67, R-70, R-71) are 409
while it runs; R-86 with use_model is 409 then too, because the run may be asking the model.
R-75 (wave EW13) and R-86 (wave EW14) answer `planned` when the model was asked for and is off or rules only is on: the rule
part still runs. When the provider is Claude, R-86 says that the items' text left this PC.
A failed model batch is counted in `failures` and leaves its questions as they were; R-74 stops after the batch or the
paper in hand, so no paper is half replaced.

R-92 and R-93 (wave EW16 S1, ww_pyq/settle.py): he will not review a list (30 Nov), so the rule settles the desk. A
waiting question R-70 would take is accepted; one that lacks only its marks is accepted with marks_source "not read";
one that lacks a unit and topic or a subject waits for the step that gives one (`waits`), not for him; anything else
is set aside (status rejected by "rule", `settled: "aside"`, `set_aside` the reason in R-06's words). A model draft is
not touched. With no subject every subject is settled; apply false writes nothing. Both are 409 while a run goes.
`untagged: "settle"` (the default is "wait") is for after the tagging step: a waiting question that knows its unit and
no topic is taken as a question of that unit (`unit_only` counts them), and one that knows neither is set aside.
"""
from __future__ import annotations

from typing import Optional

from fastapi import Body, FastAPI, HTTPException
from starlette.concurrency import run_in_threadpool

from .ww_pyq import api, assign, focus, levels, prep, settings, settle, shelve, solutions
from .ww_pyq import store as store_mod

SOURCE = "your papers on file"
SOURCE_RUN = "the preparation run on this PC"
SOURCE_SHELVE = "rule on your Classroom courses: a course with no subject is of an earlier term"
SOURCE_SETTLE = "rule: what R-70 would take, or lacks only its marks, stands; what is not a question a paper set is set aside"


def _store():
    return store_mod.default_store()


def _plural(n: int, one: str, many: str) -> str:
    return f"{n} {one if n == 1 else many}"


def _keys(body: dict, allowed: set) -> dict:
    if not isinstance(body, dict):
        raise ValueError("Send an object.")
    extra = set(body) - allowed
    if extra:
        raise ValueError(f"Not a field of this step: {', '.join(sorted(map(str, extra)))[:120]}.")
    return body


def _flag(body: dict, key: str) -> bool:
    v = body.get(key, False)
    if not isinstance(v, bool):
        raise ValueError(f"{key} is true or false.")
    return v


def register(app: FastAPI, svc, bus) -> None:
    app.state.pyq_prep_job = prep.PrepJob(bus)

    def plan():
        p = getattr(svc, "plan", None)
        if p is None:
            raise HTTPException(503, "the plan store is not up yet")
        return p

    def subjects() -> list[dict]:
        return list((plan().academics() or {}).get("subjects") or [])

    def subject_of(name) -> dict:
        if not isinstance(name, str) or not name.strip():
            raise ValueError("Say which subject.")
        want = name.strip().lower()
        for s in subjects():
            if str(s.get("id") or "").lower() == want:
                return s
        raise KeyError("No such subject.")

    def model():
        return prep.model_for(_store(), getattr(app.state, "pyq_prep_provider", None))

    def counts() -> dict:
        subs = subjects()                                # 503 before anything else is read
        m, fault = assign.load_manifest()
        return assign.counts(_store(), subs, m, fault)

    def counts_reason(c: dict) -> str:
        ready = sum(r["sheet_ready_topics"] for r in c["by_subject"])
        s = (f"{_plural(c['questions'], 'question', 'questions')} on {_plural(c['papers'], 'paper', 'papers')}: "
             f"{c['accepted']} accepted, {c['with_marks']} with marks, {c['tagged']} with a topic, "
             f"{c['without_subject']} {'paper' if c['without_subject'] == 1 else 'papers'} without a subject; "
             f"{_plural(ready, 'topic is', 'topics are')} ready for an evening sheet.")
        sol = c.get("solutions") or {}
        if sol.get("papers"):
            s += f" {_plural(sol['papers'], 'solution sheet', 'solution sheets')} with {sol['items']} items {'is' if sol['papers'] == 1 else 'are'} counted apart."
        if c.get("from_solutions"):
            s += f" {_plural(c['from_solutions'], 'question was', 'questions were')} read out of solution sheets."
        if c.get("not_questions"):
            s += f" {_plural(c['not_questions'], 'item is', 'items are')} not a question."
        sh = c.get("shelved") or {}
        if sh.get("papers"):
            s += (f" {_plural(sh['papers'], 'paper', 'papers')} with {_plural(sh['questions'], 'question', 'questions')} "
                  f"{'is' if sh['papers'] == 1 else 'are'} shelved, from courses of an earlier term, and counted in none of these.")
        return s

    def desk_busy() -> bool:
        return any(j is not None and j.running() for j in (getattr(app.state, "pyq_ingest", None), getattr(app.state, "pyq_ocr", None)))

    def job():
        return app.state.pyq_prep_job

    def not_while_running() -> None:
        if job().running():
            raise api.Busy("A preparation run is going; wait for it or stop it.")

    # ------------------------------------------------------------------ R-65
    @app.get("/api/mission/pyq/prep")
    async def prep_counts():
        def work():
            c = counts()
            if not c["papers"] and not c["solutions"]["papers"]:
                return api.ok("waiting", "No paper on file yet.", SOURCE, counts=c)
            return api.ok("live", counts_reason(c), SOURCE, counts=c)
        return await run_in_threadpool(api.guard, work)

    # ------------------------------------------------------------------ R-87
    @app.post("/api/mission/pyq/prep/shelve")
    async def prep_shelve(body: dict = Body(default={})):
        def work():
            apply = _flag(_keys(body, {"apply"}), "apply")
            if apply:
                not_while_running()
            m, fault = assign.load_manifest()
            r = shelve.shelve(_store(), m, apply)
            extra = {k: r[k] for k in ("shelved", "unshelved", "by_course", "standing", "questions", "unmatched", "papers",
                                       "applied")}
            if r.get("no_manifest") is True:
                return api.ok("fault", (fault or "The Classroom manifest could not be read.") + " No paper was shelved or brought back.",
                              SOURCE_SHELVE, **extra)
            if r.get("no_manifest") is False:
                return api.ok("waiting", "No Classroom sync on file, so no paper is shelved.", SOURCE_SHELVE, **extra)
            did, back = ("Shelved", "brought back") if apply else ("Would shelve", "would bring back")
            reason = (f"{did} {_plural(r['shelved'], 'paper', 'papers')} of a course of an earlier term and {back} "
                      f"{r['unshelved']}; {_plural(r['standing'], 'paper', 'papers')} with "
                      f"{_plural(r['questions'], 'question', 'questions')} {'stands' if r['standing'] == 1 else 'stand'} shelved"
                      f"{' after this' if not apply else ''}, from {_plural(len(r['by_course']), 'course', 'courses')}.")
            if not apply and (r["shelved"] or r["unshelved"]):
                reason += " Nothing was written."
            if r["unmatched"]:
                reason += (f" {_plural(r['unmatched'], 'paper', 'papers')} without a subject {'is' if r['unmatched'] == 1 else 'are'} "
                           "not in the manifest and stay on the desk.")
            return api.ok("live", reason, SOURCE_SHELVE, **extra)
        return await run_in_threadpool(api.guard, work)

    # ------------------------------------------------------------------ R-66
    @app.post("/api/mission/pyq/prep/subjects")
    async def prep_subjects(body: dict = Body(default={})):
        def work():
            b = _keys(body, {"apply", "use_model", "limit"})
            apply, use_model = _flag(b, "apply"), _flag(b, "use_model")
            if apply:
                not_while_running()
            m, fault = assign.load_manifest()
            md = model() if use_model else prep.OFF
            r = assign.propose(_store(), subjects(), m, apply=apply, use_model=use_model, model=md,
                               limit=b.get("limit", assign.MAX_PAPERS))
            k = r["counts"]
            found = k["course"] + k["code"] + k["name"]
            reason = (f"{'Set' if apply else 'Would set'} a subject on {_plural(found, 'paper', 'papers')} by rule "
                      f"({k['course']} by course, {k['code']} by code, {k['name']} by name)")
            if use_model:
                reason += (f"; the model suggests one for {k['model']}" if md.mode != "off" else "; the model is off")
            reason += f"; {k['none']} still without one."
            if k["dropped_by_code"]:
                reason += (f" {_plural(k['dropped_by_code'], 'suggestion was', 'suggestions were')} dropped because the paper "
                           f"names the course code of another subject or of none of yours"
                           + ("." if apply else "; nothing was written."))
            rc = r["role_counts"]
            if rc["question_bank"] or rc["solution"]:
                reason += (f" By its title, {_plural(rc['question_bank'], 'paper is a question bank', 'papers are question banks')} "
                           f"and {_plural(rc['solution'], 'paper is a solution sheet', 'papers are solution sheets')}.")
            if r["pairs"]:
                reason += f" {_plural(len(r['pairs']), 'solution names', 'solutions name')} the exam of one paper of {'its' if len(r['pairs']) == 1 else 'their'} subject."
            if fault:
                reason += " The Classroom manifest could not be read, so no course rule was used."
            return api.items(r["items"], "live", reason, "rule on titles, codes and your Classroom courses",
                             counts=k, courses=r["courses"], model=md.name if use_model else "", asked=r["asked"],
                             roles=r["roles"], role_counts=rc, pairs=r["pairs"])
        return await run_in_threadpool(api.guard, work)

    # ------------------------------------------------------------------ R-67
    @app.post("/api/mission/pyq/prep/reread")
    async def prep_reread(body: dict = Body(default={})):
        def work():
            b = _keys(body, {"papers", "apply"})
            apply = _flag(b, "apply")
            not_while_running()
            rows = prep.reread(_store(), b.get("papers"), apply, desk_busy)
            n = sum(1 for r in rows if r["changed"])
            reason = (f"{'Replaced' if apply else 'Reading again would change'} {_plural(n, 'paper', 'papers')} of {len(rows)}"
                      + ("." if apply else "; nothing was written."))
            return api.items(rows, "live", reason, "today's reader on your originals", changed=n)
        return await run_in_threadpool(api.guard, work)

    # ------------------------------------------------------------------ R-68
    @app.post("/api/mission/pyq/prep/tags")
    async def prep_tags(body: dict = Body(...)):
        def work():
            b = _keys(body, {"subject", "apply", "use_model", "limit"})
            sub = subject_of(b.get("subject"))
            apply, use_model = _flag(b, "apply"), _flag(b, "use_model")
            limit = b.get("limit", prep.DEFAULT_LIMIT)
            if limit is None:
                raise ValueError(f"The limit is between 1 and {prep.MAX_LIMIT}.")
            if apply:
                not_while_running()
            md = model() if use_model else prep.OFF
            r = prep.tag_subject(_store(), sub, apply=apply, use_model=use_model, limit=limit, model=md)
            state, reason = r.pop("state"), r.pop("reason")
            return api.ok(state, reason, "rule on the syllabus words" + (f", then {md.name}" if r["model_name"] else ""),
                          subject=str(sub["id"]).lower(), **r)
        return await run_in_threadpool(api.guard, work)

    # ------------------------------------------------------------------ R-75
    @app.post("/api/mission/pyq/prep/levels")
    async def prep_levels(body: dict = Body(...)):
        def work():
            b = _keys(body, {"subject", "apply", "use_model", "limit"})
            sub = subject_of(b.get("subject"))
            apply, use_model = _flag(b, "apply"), _flag(b, "use_model")
            limit = b.get("limit", prep.DEFAULT_LIMIT)
            if limit is None:
                raise ValueError(f"The limit is between 1 and {prep.MAX_LIMIT}.")
            if apply:
                not_while_running()
            st = _store()
            md = model() if use_model else prep.OFF
            r = levels.level_subject(st, sub, apply=apply, use_model=use_model, limit=limit, model=md)
            state, reason = r.pop("state"), r.pop("reason")
            if use_model and md.mode == "off" and state == "live":
                state = "planned"
                reason += (" The model part is planned: rules only is on." if settings.rules_only(st)
                           else " The model part is planned: the model is off.")
            return api.ok(state, reason, "rule on the asking verbs and given values" + (f", then {md.name}" if r["model_name"] else ""),
                          subject=str(sub["id"]).lower(), **r)
        return await run_in_threadpool(api.guard, work)

    # ------------------------------------------------------------------ R-86
    @app.post("/api/mission/pyq/prep/solutions")
    async def prep_solutions(body: dict = Body(default={})):
        def work():
            b = _keys(body, {"paper", "subject", "apply", "use_model", "limit"})
            apply, use_model = _flag(b, "apply"), _flag(b, "use_model")
            pid = b.get("paper")
            if pid is not None and not isinstance(pid, str):
                raise ValueError("Say which paper by its id.")
            sid = str(subject_of(b["subject"])["id"]).lower() if b.get("subject") is not None else None
            limit = b.get("limit", solutions.DEFAULT_LIMIT)
            if limit is None:
                raise ValueError(f"The limit is between 1 and {solutions.MAX_LIMIT}.")
            if apply or use_model:
                not_while_running()
            st = _store()
            md = model() if use_model else prep.OFF
            r = solutions.split(st, paper=pid, subject=sid, apply=apply, use_model=use_model, model=md, limit=limit)
            rows = r.pop("rows")
            did = "Wrote" if apply else "Would write"
            n = r["split_by_rule"] + r["split_by_model"]
            reason = (f"{_plural(r['items'], 'item', 'items')} on {_plural(r['papers'], 'solution sheet', 'solution sheets')}: "
                      f"{r['split_by_rule']} split by rule and {r['split_by_model']} by the model; "
                      f"{did.lower()} {r['written'] if apply else n} as pending questions read out of a solution sheet.")
            if r["no_marker"] or r["not_a_question"]:
                reason += (f" {r['no_marker']} {'has' if r['no_marker'] == 1 else 'have'} no answer marker and "
                           f"{r['not_a_question']} no question before it the rule can trust.")
            if r["dropped"]:
                reason += f" {_plural(r['dropped'], 'split of the model was', 'splits of the model were')} dropped: not in the item as written."
            if r["too_long"]:
                reason += f" {_plural(r['too_long'], 'item is', 'items are')} too long to send to the model."
            if r["would_ask"]:
                reason += (f" {r['would_ask']} would be sent to the model." if not apply
                           else f" {r['would_ask']} {'is' if r['would_ask'] == 1 else 'are'} left for the next call (limit {limit}).")
            if r["paired_skipped"]:
                one = r["paired_skipped"] == 1
                reason += (f" {_plural(r['paired_skipped'], 'solution sheet was', 'solution sheets were')} not split: "
                           f"{'its' if one else 'their'} questions are already on the paper {'it answers' if one else 'they answer'}, "
                           f"and {'its' if one else 'their'} answers wait for the key wave.")
            if r["already_split"]:
                reason += f" {_plural(r['already_split'], 'item was', 'items were')} split before and {'is' if r['already_split'] == 1 else 'are'} skipped."
            if r["already_tried"]:
                reason += (f" {_plural(r['already_tried'], 'item was', 'items were')} not sent again: this model gave no "
                           "split for it before.")
            state = "live" if r["papers"] else "waiting"
            if not r["papers"]:
                reason = "No solution sheet on file" + (" for this subject." if sid else ".")
            if use_model and md.mode == "off":
                state = "planned" if state == "live" else state
                reason += (" The model part is planned: rules only is on." if settings.rules_only(st)
                           else " The model part is planned: the model is off.")
            if r["asked"] and md.mode == "claude":
                reason += (f" The text of {_plural(r['asked'], 'item', 'items')} left this PC for Claude ({md.name}) and "
                           "counts against your Claude usage.")
            # `items` is the count of items the contract names, so the rows go under `rows`
            return api.ok(state, reason, "rule on the answer markers" + (f", then {md.name}" if r["model_name"] else ""),
                          subject=sid, paper=pid, rows=rows, **r)
        return await run_in_threadpool(api.guard, work)

    # ------------------------------------------------------------------ R-69
    def policy_answer() -> dict:
        p = prep.policy(_store())
        return api.ok("live", "Questions safe to trust may be accepted by rule; each says so." if p["auto_accept"]
                      else "Off: nothing enters the bank without your review.", "your settings", policy=p)

    @app.get("/api/mission/pyq/prep/policy")
    async def prep_policy_get():
        return await run_in_threadpool(api.guard, policy_answer)

    @app.put("/api/mission/pyq/prep/policy")
    async def prep_policy_put(body: dict = Body(...)):
        def work():
            if not isinstance(body, dict) or set(body) != {"auto_accept"}:
                raise ValueError("Send {auto_accept: true or false}.")
            prep.set_policy(_store(), body["auto_accept"])
            return policy_answer()
        return await run_in_threadpool(api.guard, work)

    # ------------------------------------------------------------------ R-70, R-71
    @app.post("/api/mission/pyq/prep/accept")
    async def prep_accept(body: dict = Body(...)):
        def work():
            sid = str(subject_of(_keys(body, {"subject"}).get("subject"))["id"]).lower()
            not_while_running()
            before = counts()
            r = prep.accept(_store(), sid)
            after = counts()
            if not r["on"]:
                return api.ok("planned", "Acceptance by rule is off; only you can turn it on.", "your settings",
                              accepted=0, held={}, unmarked=0, counts=after, before=before)
            held = sum(r["held"].values())
            reason = (f"Accepted {_plural(r['accepted'], 'question', 'questions')} by rule; {held} left for your review. "
                      + (f"{r['unmarked']} of them {'is' if r['unmarked'] == 1 else 'are'} from a question bank or a solution "
                         "sheet: marks not printed. "
                         if r["unmarked"] else "")
                      + counts_reason(after))
            return api.ok("live", reason, "rule: text layer, over 40 characters, subject, marks (a question bank prints "
                          "none), unit and topic", accepted=r["accepted"], held=r["held"], unmarked=r["unmarked"],
                          counts=after, before=before)
        return await run_in_threadpool(api.guard, work)

    @app.post("/api/mission/pyq/prep/unaccept")
    async def prep_unaccept(body: dict = Body(...)):
        def work():
            sid = str(subject_of(_keys(body, {"subject"}).get("subject"))["id"]).lower()
            not_while_running()
            before = counts()
            r = prep.unaccept(_store(), sid)
            after = counts()
            return api.ok("live", f"Returned {_plural(r['returned'], 'question', 'questions')} accepted by rule to pending. "
                          + counts_reason(after), "rule", returned=r["returned"], counts=after, before=before)
        return await run_in_threadpool(api.guard, work)

    # ------------------------------------------------------------------ R-72 to R-74
    # ------------------------------------------------------------------ R-92, R-93 the desk settled by rule
    def settle_subject(body: dict) -> Optional[str]:
        name = body.get("subject")
        return None if name in (None, "") else str(subject_of(name)["id"]).lower()

    @app.post("/api/mission/pyq/prep/settle")
    async def prep_settle(body: dict = Body(default={})):
        def work():
            b = _keys(body or {}, {"subject", "apply", "untagged"})
            sid, apply = settle_subject(b), _flag(b, "apply")
            if apply:
                not_while_running()
            before = counts()
            r = settle.settle(_store(), sid, apply, b.get("untagged", "wait"))
            after = counts() if apply else before
            return api.ok("live", settle.sentence(r), SOURCE_SETTLE, **r, counts=after, before=before)
        return await run_in_threadpool(api.guard, work)

    @app.post("/api/mission/pyq/prep/settle/undo")
    async def prep_settle_undo(body: dict = Body(default={})):
        def work():
            sid = settle_subject(_keys(body or {}, {"subject"}))
            not_while_running()
            before = counts()
            r = settle.undo(_store(), sid)
            n = r["returned"]
            return api.ok("live", f"Returned {_plural(n, 'question', 'questions')} the rule had settled to waiting."
                          if n else "Nothing the rule settled is left to return.", SOURCE_SETTLE,
                          returned=n, counts=counts(), before=before)
        return await run_in_threadpool(api.guard, work)

    def run_answer(stopping: bool = False) -> dict:
        j = job().info()
        if j is None:
            return api.ok("waiting", "No preparation run yet.", SOURCE_RUN, run=None, **_fields(None))
        extra = {"run": j, **_fields(j)}
        if j["status"] == "running":
            if stopping:
                return api.ok("waiting", "Stopping after the batch or paper in hand.", SOURCE_RUN, **extra)
            where = f" {j['done']} of {j['total']} {j['unit']}" if j["unit"] else ""
            return api.ok("live", f"Step {j['step']}:{where} done, {j['seconds']:g} s so far.", SOURCE_RUN, **extra)
        if j["status"] == "failed":
            return api.ok("fault", j.get("error") or "The run did not finish.", SOURCE_RUN, **extra)
        b, n = j["counts_before"] or {}, j["counts_now"] or {}
        text = (f"{'Stopped during' if j['status'] == 'stopped' else 'Finished'} {', '.join(j['steps'])} in {j['seconds']:g} s: "
                f"accepted {b.get('accepted', 0)} to {n.get('accepted', 0)}, with a topic {b.get('tagged', 0)} to "
                f"{n.get('tagged', 0)}, papers without a subject {b.get('without_subject', 0)} to {n.get('without_subject', 0)}; "
                f"{_plural(j['failures'], 'failure', 'failures')}.")
        if j["notes"]:
            text += " " + " ".join(j["notes"][:3])
        return api.ok("live", text, SOURCE_RUN, **extra)

    @app.post("/api/mission/pyq/prep/run")
    async def prep_run_start(body: dict = Body(...)):
        def work():
            b = _keys(body, {"steps", "subjects", "use_model"})
            steps = prep.check_steps(b.get("steps"))
            use_model = _flag(b, "use_model")
            want = b.get("subjects")
            every = subjects()
            mine = focus.active(_store(), [str(s["id"]).lower() for s in every if s.get("id")]) if want is None else []
            if want is None:
                # his focus (R-88) when he has one, else every subject of his; a run he names subjects for takes those
                subs = [s for sid in mine for s in every if str(s.get("id") or "").lower() == sid] if mine else every
            else:
                if not isinstance(want, list) or not want or len(want) > prep.MAX_JOB_SUBJECTS:
                    raise ValueError(f"Give up to {prep.MAX_JOB_SUBJECTS} subject ids.")
                subs = [subject_of(x) for x in dict.fromkeys(want)]          # 400 for a non-string, 404 for an unknown one
            if desk_busy():
                raise api.Busy("The paper desk or OCR is reading; start the run when it has finished.")
            not_while_running()
            m, _ = assign.load_manifest()
            job().start(_store(), steps, subjects=subs, use_model=use_model, model=model() if use_model else prep.OFF,
                        manifest=m, counts=counts, busy=desk_busy, every_paper=want is None and not mine,
                        all_subjects=every)
            return run_answer()
        return await run_in_threadpool(api.guard, work)

    @app.get("/api/mission/pyq/prep/run")
    async def prep_run_status():
        return await run_in_threadpool(api.guard, run_answer)

    @app.delete("/api/mission/pyq/prep/run")
    async def prep_run_stop():
        def work():
            if not job().stop():
                raise ValueError("No preparation run is going.")
            return run_answer(stopping=True)
        return await run_in_threadpool(api.guard, work)


def _fields(j) -> dict:
    """R-73's named fields at the top of the answer, beside the whole record in `run`; `sentences` (wave EW15 S4) is one
    plain sentence a finished step, from that step's own counts (prep.sentence_of)."""
    keys = ("status", "step", "done", "total", "counts_before", "counts_now", "seconds", "failures")
    out = {k: (j or {}).get(k) for k in keys} if j else {k: None for k in keys}
    out["sentences"] = prep.sentences(j)
    return out
