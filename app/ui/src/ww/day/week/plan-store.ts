// The store a new plan row is added to (package W, 30 Nov). The Day port's `logs` member carries an op, a date, an id and a target
// date but no text, so "add a row to Tuesday" cannot travel through it (the same gap Close's plan store names). Moving, marking done
// and removing a row DO go through the port (`move`, `done`, `delete`); only the add needs this. Until the engine has a route for the
// day plan this null object answers WAITING with the reason, and every screen that adds says "Not saved" instead of pretending. The
// route it waits for is written in docs/research/_draft-W.md (requests for the engine lane). An adapter that fills `add` replaces it
// without a change to a view.
import { waiting } from '../adapters/types'
import type { LogResult, PortReply } from '../ports'

export interface NewPlanRow {
  date: string
  /** HH:MM when the line began with one ("16:00 revise"), else null. */
  time: string | null
  text: string
}

export interface WeekPlanStore {
  add(row: NewPlanRow): Promise<PortReply<LogResult>>
}

export const NO_PLAN_ROUTE = 'the day plan has no route in the engine yet, so nothing was saved'

export const NULL_WEEK_PLAN: WeekPlanStore = {
  add: async () => waiting(NO_PLAN_ROUTE),
}

export const WEEK_PLAN: WeekPlanStore = NULL_WEEK_PLAN

/** "16:00 revise the notes" -> 16:00 and the rest; "9.30 walk" -> 09:30; a line with no leading time keeps its words. */
export function parsePlanLine(line: string): { time: string | null; text: string } {
  const m = /^\s*(\d{1,2})[:.](\d{2})\s+(.+)$/.exec(line)
  if (m && Number(m[1]) < 24 && Number(m[2]) < 60) return { time: `${m[1].padStart(2, '0')}:${m[2]}`, text: m[3].trim() }
  return { time: null, text: line.trim() }
}
