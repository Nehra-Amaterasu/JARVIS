// The registered face of `study.library` under shell v2 (package C03): the Classroom shelf first, then the Manual Intake desk, with the
// classic Library one press away, so the concept of the day, the study node and the findings keep their home. With the shell flag
// off the classic frame renders ww/study/Library.tsx exactly as before; this file is never read there.
import { lazy, Suspense, useState } from 'react'
import { Segmented } from '../../../shared/kit'
import { lookV3Enabled } from '../../../shell/v3'
import { ClassroomShelf } from '../classroom/ClassroomShelf'
import { IntakeDesk } from './IntakeDesk'

const Classic = lazy(() => import('../Library').then((m) => ({ default: m.Library })))
const CLASSIC_FALLBACK = <p className="ik-sheet-note">Opening the library</p>

// The Classroom shelf is the first face and the one the place opens on (package Y, 30 Nov). Its four steps (connect, sync, read,
// send to the paper desk) are how material reaches the Library at all; as the third face behind a switch, a new user opened the
// place on an empty Intake ledger and had to find the word "Classroom" in a segmented switch to learn there was anything to connect
// (owner's review, 28 Nov: "A new user would not understand the Library"). Intake (lists and calendar files he brings by hand) and
// the classic Library (concept, node, findings) are one press away, as before.
type Face = 'intake' | 'library' | 'classroom'
export const FACES = [{ id: 'classroom' as const, label: 'Classroom' }, { id: 'intake' as const, label: 'Intake' }, { id: 'library' as const, label: 'Library' }]
export const FIRST_FACE: Face = 'classroom'

export default function IntakeDeskView() {
  const [face, setFace] = useState<Face>(FIRST_FACE)
  const switcher = <Segmented<Face> variant="choice" label="Library face" value={face} onChange={setFace} options={FACES} />
  if (face === 'classroom') return <ClassroomShelf extra={switcher} />
  if (face === 'library' && lookV3Enabled()) {
    // under the v3 look the classic Library draws its own three trays; the face switch rides at the head of the first one
    return <Suspense fallback={CLASSIC_FALLBACK}><Classic lead={switcher} /></Suspense>
  }
  if (face === 'library') {
    return (
      <div className="ik-classic" data-face="library">
        <div className="ik-classic-bar">{switcher}</div>
        <Suspense fallback={<p className="ik-sheet-note">Opening the library</p>}><Classic /></Suspense>
      </div>
    )
  }
  return <IntakeDesk extra={switcher} onShelf={() => setFace('classroom')} />
}
