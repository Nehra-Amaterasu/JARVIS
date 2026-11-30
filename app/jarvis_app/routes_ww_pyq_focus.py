"""/api/mission/pyq/focus: the subjects he works for now (ww_pyq/focus.py; wave EW15 S2).

    GET    /api/mission/pyq/focus                  R-88 {focus: {subjects, order, set_by, updated}, subjects: [{id, name, in_focus}]}
    PUT    /api/mission/pyq/focus                  R-88 {subjects: [id], order?: "date"}; [] means every subject with a paper ahead

The focus is read by the evening sheet (routes_ww_pyq_tonight.py: the nearest paper among these subjects; R-55 names
each nearer paper it passed over and why) and by the preparation run (R-72: its subjects when he names none). A sheet
for a subject he names (R-57 with `subject`) is built as before, focus or not. Ids are checked against his subjects in
the plan store: an unknown one is 400 and nothing is written; a plan that is not up yet is 503. Every answer is the
{state, reason, source, ...} envelope of ww_pyq/api.py; `set_by` says "you" once he saved one, "default" before.
"""
from __future__ import annotations

from fastapi import Body, FastAPI, HTTPException
from starlette.concurrency import run_in_threadpool

from .ww_pyq import api, focus
from .ww_pyq import store as store_mod

SOURCE = "your settings"


def _store():
    return store_mod.default_store()


def register(app: FastAPI, svc, bus) -> None:
    def subjects() -> list[dict]:
        p = getattr(svc, "plan", None)
        if p is None:
            raise HTTPException(503, "The plan store is not up yet.")
        return [s for s in ((p.academics() or {}).get("subjects") or []) if s.get("id")]

    def answer() -> dict:
        subs = subjects()
        known = [str(s["id"]).lower() for s in subs]
        f = focus.load(_store())
        now = focus.active(_store(), known)
        rows = [{"id": str(s["id"]).lower(), "name": str(s.get("name") or s["id"]), "in_focus": str(s["id"]).lower() in now}
                for s in subs]
        names = {r["id"]: r["name"] for r in rows}
        body = {"focus": {**f, "subjects": now}, "subjects": rows}
        if not now:
            return api.ok("live", "No focus chosen: the sheet and the run work for every subject with a paper ahead.",
                          SOURCE, **body)
        return api.ok("live", f"Your focus: {', '.join(names[s] for s in now)}. The sheet takes the nearest paper among them.",
                      SOURCE, **body)

    @app.get("/api/mission/pyq/focus")
    async def get_focus():
        return await run_in_threadpool(api.guard, answer)

    @app.put("/api/mission/pyq/focus")
    async def put_focus(body: dict = Body(...)):
        def work():
            if not isinstance(body, dict) or "subjects" not in body or set(body) - {"subjects", "order"}:
                raise ValueError("Send {subjects: [id], order?: \"date\"}.")
            known = [str(s["id"]).lower() for s in subjects()]
            focus.save(_store(), body["subjects"], known, body.get("order", "date"))
            try:
                bus.publish("mission", "update", "focus subjects saved")
            except Exception:
                pass
            return answer()
        return await run_in_threadpool(api.guard, work)
