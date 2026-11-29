// The node tray for everything that is not one of the authored skills (28 Nov review, items 5 and 6): the root, a tree and a branch open
// the same tray as a skill does, and say in words what they hold; his own skills open with their device-only note and the entries he
// logged (the count of dated entries is the only progress they show); "Add a skill" is a form in the same tray.
import { X } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Button, IconButton } from '../../shared/kit'
import { showsNumber, type LampState } from '../../shared/lamp'
import { LampWord } from '../left/LampWord'
import { DEVICE_ONLY, MINE_BRANCH, MINE_TREE, today, type CustomSkill, type NewSkill } from './custom'
import { MINE_NAME, type GNode, type Graph } from './graph'
import { STATE_WORD, earned, type Derived } from './ledger'
import type { TreeDef } from './model'

export interface Chip { id: string; name: string; word?: string; where?: string }

function Chips({ rows, onJump, label }: { rows: Chip[]; onJump: (id: string) => void; label: string }) {
  if (!rows.length) return null
  return (
    <ul className="nd-parts" aria-label={label}>
      {rows.map((r) => (
        <li key={r.id}>
          <button type="button" className="nd-chip ww-tap" onClick={() => onJump(r.id)}>
            {r.word && <span className="nd-chip-k">{r.word}</span>}{r.name}{r.where && <span className="nd-chip-where">{r.where}</span>}
          </button>
        </li>
      ))}
    </ul>
  )
}

function Head({ kicker, name, onClose }: { kicker: string; name: string; onClose: () => void }) {
  return (
    <header className="nd-head nd-head-plain">
      <p className="nd-kicker">{kicker}</p>
      <IconButton className="nd-close" label="Close (Esc)" size="sm" onClick={onClose}><X size={16} aria-hidden="true" /></IconButton>
      <div className="nd-title"><h3 className="nd-name">{name}</h3></div>
    </header>
  )
}

export interface GroupDrawerProps {
  node: GNode
  graph: Graph
  trees: TreeDef[]
  derived: ReadonlyMap<string, Derived>
  ledgerState: LampState
  reason: string
  onJump: (id: string) => void
  onClose: () => void
  /** Show only this tree (offered on a tree while the grove is on the canvas). */
  onScope?: (treeId: string) => void
  /** Open "Add a skill" with this branch chosen. */
  onAddHere?: (branchId: string) => void
}

export function GroupDrawer({ node, graph, trees, derived, ledgerState, reason, onJump, onClose, onScope, onAddHere }: GroupDrawerProps) {
  const counted = showsNumber(ledgerState)
  const tree = node.tree ? trees.find((t) => t.id === node.tree) ?? null : null
  const branch = tree && node.kind === 'branch' ? tree.branches.find((b) => b.id === node.id) ?? null : null
  const skills = node.kind === 'root' ? trees.flatMap((t) => t.nodes) : branch ? branch.nodes : tree ? tree.nodes : []
  const mastered = skills.filter((n) => earned(derived.get(n.id)?.state ?? 'locked')).length
  const isMine = node.tree === MINE_TREE
  const kicker = node.kind === 'root' ? 'ALL TEN TREES' : node.kind === 'tree' ? (isMine ? 'YOUR OWN SKILLS' : 'TREE') : (isMine ? 'YOUR OWN BRANCH' : 'BRANCH')
  const about = node.kind === 'root'
    ? `Everything you are growing: ${trees.length} trees, ${trees.reduce((s, t) => s + t.branches.length, 0)} branches and ${skills.length} skills, with the links between them.`
    : isMine ? 'The skills you added yourself that belong to no tree here. Kept on this device only.'
    : node.kind === 'tree' ? tree?.about ?? ''
    : branch ? `A branch of ${tree!.name}: ${branch.nodes.length} steps, from “${branch.nodes[0].name}” to “${branch.nodes[branch.nodes.length - 1].name}”. Each step opens when the one before it holds evidence.` : ''
  const parts: Chip[] = node.kind === 'branch' && branch
    ? [...branch.nodes.map((n) => ({ id: n.id, name: n.name, word: STATE_WORD[derived.get(n.id)?.state ?? 'locked'] })), ...node.children.filter((c) => graph.byId.get(c)?.kind === 'mine').map((c) => ({ id: c, name: graph.byId.get(c)!.name, word: 'YOURS' }))]
    : node.children.map((c) => ({ id: c, name: graph.byId.get(c)?.name ?? c, word: graph.byId.get(c)?.kind === 'mine' ? 'YOURS' : undefined }))
  return (
    <aside className="nd ww-insp" role="complementary" aria-label={`Details: ${node.name}`} data-kind={node.kind}>
      <Head kicker={kicker} name={node.name} onClose={onClose} />
      <p className="nd-what">{about}</p>
      {!isMine && skills.length > 0 && (
        <section className="nd-sec" aria-labelledby="gd-state">
          <h4 id="gd-state" className="nd-h">Where it stands <LampWord state={ledgerState} /></h4>
          <p className="nd-empty">{counted ? `${mastered} of ${skills.length} skills mastered.` : `${skills.length} skills. No evidence yet: ${reason}`}</p>
        </section>
      )}
      <section className="nd-sec" aria-labelledby="gd-parts">
        <h4 id="gd-parts" className="nd-h">{node.kind === 'branch' ? 'Steps' : node.kind === 'tree' ? 'Branches' : 'Trees'}</h4>
        <Chips rows={parts} onJump={onJump} label={node.kind === 'branch' ? 'Steps' : 'Parts'} />
      </section>
      <div className="nd-keys">
        {onScope && node.kind === 'tree' && <Button size="md" tone="primary" onClick={() => onScope(node.id)}>Show only {node.name}</Button>}
        {onAddHere && node.kind === 'branch' && <Button size="md" onClick={() => onAddHere(node.id)}>Add a skill here</Button>}
      </div>
    </aside>
  )
}

export interface CustomDrawerProps {
  skill: CustomSkill
  graph: Graph
  nameOf: (id: string) => string | null
  persisted: boolean
  onLog: (at: string, note: string) => void
  onUnlog: (index: number) => void
  onRemove: () => void
  onJump: (id: string) => void
  onClose: () => void
  now?: number
}

export function CustomDrawer({ skill, nameOf, persisted, onLog, onUnlog, onRemove, onJump, onClose, now }: CustomDrawerProps) {
  const [at, setAt] = useState(() => today(now))
  const [note, setNote] = useState('')
  const [arm, setArm] = useState(false)
  const [msg, setMsg] = useState('')
  useEffect(() => { setNote(''); setArm(false); setMsg('') }, [skill.id])
  const n = skill.log.length
  const where = skill.branch === MINE_BRANCH ? `${MINE_NAME}, a branch of your own` : nameOf(skill.branch) ?? skill.branch
  const submit = () => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(at)) { setMsg('Give the entry a date.'); return }
    onLog(at, note.trim() || 'Worked on it')
    setNote('')
    setMsg('Entry logged.')
  }
  return (
    <aside className="nd ww-insp" role="complementary" aria-label={`Your skill: ${skill.name}`} data-kind="mine">
      <Head kicker="YOUR OWN SKILL" name={skill.name} onClose={onClose} />
      <p className="nd-device" role="note">{DEVICE_ONLY}{persisted ? '' : ' This browser refused storage, so it will be gone when the page closes.'}</p>
      {skill.goal && <p className="nd-what"><b>Goal.</b> {skill.goal}</p>}
      <p className="nd-sub">In {where}{skill.created ? `, added ${skill.created}` : ''}.</p>
      {skill.parent && (
        <section className="nd-sec" aria-labelledby="cd-from">
          <h4 id="cd-from" className="nd-h">Grows from</h4>
          <Chips rows={[{ id: skill.parent, name: nameOf(skill.parent) ?? skill.parent }]} onJump={onJump} label="Grows from" />
        </section>
      )}
      {skill.links.length > 0 && (
        <section className="nd-sec" aria-labelledby="cd-links">
          <h4 id="cd-links" className="nd-h">Also uses</h4>
          <Chips rows={skill.links.map((id) => ({ id, name: nameOf(id) ?? id }))} onJump={onJump} label="Also uses" />
        </section>
      )}
      <section className="nd-sec" aria-labelledby="cd-prog">
        <h4 id="cd-prog" className="nd-h">Progress</h4>
        <p className="nd-count"><b>{n}</b> {n === 1 ? 'entry' : 'entries'} logged</p>
        <p className="nd-empty">Only what you log yourself counts here. Nothing is mastered for you and nothing is guessed.</p>
        <div className="nd-add" role="group" aria-label="Log an entry">
          <div className="nd-row">
            <label className="nd-field"><span>Date</span><input className="ww-input nd-input" type="date" value={at} onChange={(e) => setAt(e.target.value)} /></label>
            <label className="nd-field nd-grow"><span>What you did</span><input className="ww-input nd-input" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Published a post, pushed a repository…" onKeyDown={(e) => { if (e.key === 'Enter') submit() }} /></label>
          </div>
          <Button size="md" tone="primary" onClick={submit}>Log an entry</Button>
        </div>
        {msg && <p className="nd-msg" role="status">{msg}</p>}
        {n > 0 && (
          <ul className="nd-recs">
            {skill.log.map((e, i) => (
              <li key={`${e.at}-${i}`} className="nd-rec">
                <span className="nd-rec-main"><span className="nd-rec-detail">{e.note}</span><span className="nd-rec-at">{e.at}</span></span>
                <Button size="sm" grouped tone="quiet" onClick={() => onUnlog(i)} aria-label={`Delete the entry of ${e.at}`}>Delete</Button>
              </li>
            ))}
          </ul>
        )}
      </section>
      <div className="nd-keys">
        <Button size="md" tone={arm ? 'danger' : 'quiet'} onClick={() => { if (!arm) { setArm(true); return } onRemove() }} onBlur={() => setArm(false)}>{arm ? 'Confirm: delete this skill' : 'Delete this skill'}</Button>
      </div>
    </aside>
  )
}

export interface AddSkillProps {
  trees: TreeDef[]
  custom: readonly CustomSkill[]
  /** The branch chosen when the form opens. */
  initialBranch?: string
  persisted: boolean
  onAdd: (s: NewSkill) => void
  onCancel: () => void
}

export function AddSkill({ trees, custom, initialBranch, persisted, onAdd, onCancel }: AddSkillProps) {
  const [name, setName] = useState('')
  const [branch, setBranch] = useState(initialBranch ?? MINE_BRANCH)
  const [parent, setParent] = useState('')
  const [links, setLinks] = useState<string[]>([])
  const [pick, setPick] = useState('')
  const [goal, setGoal] = useState('')
  const [err, setErr] = useState('')
  useEffect(() => { if (initialBranch) setBranch(initialBranch) }, [initialBranch])
  const allSkills = useMemo(() => trees.flatMap((t) => t.nodes.map((n) => ({ id: n.id, name: n.name, where: `${t.name} / ${n.branch}`, tree: t.name }))), [trees])
  const nameOf = (id: string) => allSkills.find((s) => s.id === id)?.name ?? custom.find((c) => c.id === id)?.name ?? id
  const parents = useMemo(() => {
    const t = trees.find((x) => x.branches.some((b) => b.id === branch))
    const b = t?.branches.find((x) => x.id === branch)
    return [...(b?.nodes.map((n) => ({ id: n.id, name: n.name })) ?? []), ...custom.filter((c) => c.branch === branch).map((c) => ({ id: c.id, name: `${c.name} (yours)` }))]
  }, [trees, custom, branch])
  useEffect(() => { setParent('') }, [branch])
  const submit = () => {
    if (!name.trim()) { setErr('Give the skill a name.'); return }
    onAdd({ name: name.trim(), branch, parent: parent || null, links, goal: goal.trim() })
  }
  return (
    <form className="nd ww-insp nd-addskill" aria-label="Add a skill" onSubmit={(e) => { e.preventDefault(); submit() }}>
      <header className="nd-head nd-head-plain">
        <p className="nd-kicker">ADD A SKILL</p>
        <IconButton className="nd-close" label="Cancel (Esc)" size="sm" onClick={onCancel}><X size={16} aria-hidden="true" /></IconButton>
        <div className="nd-title"><h3 className="nd-name">Something you are doing</h3></div>
      </header>
      <p className="nd-device" role="note">{DEVICE_ONLY}{persisted ? '' : ' This browser refused storage, so it will be gone when the page closes.'}</p>
      <label className="nd-field"><span>Name</span>
        <input className="ww-input nd-input" value={name} onChange={(e) => { setName(e.target.value); setErr('') }} placeholder="Publishing a weekly post" aria-invalid={err ? true : undefined} autoFocus />
      </label>
      {err && <p className="nd-msg" role="alert">{err}</p>}
      <label className="nd-field"><span>Branch</span>
        <select className="ww-input nd-input" value={branch} onChange={(e) => setBranch(e.target.value)}>
          <option value={MINE_BRANCH}>{MINE_NAME}: a branch of your own</option>
          {trees.map((t) => <optgroup key={t.id} label={t.name}>{t.branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</optgroup>)}
        </select>
      </label>
      <label className="nd-field"><span>Grows from (optional)</span>
        <select className="ww-input nd-input" value={parent} onChange={(e) => setParent(e.target.value)}>
          <option value="">Nothing: it starts the branch</option>
          {parents.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      </label>
      <div className="nd-field"><span id="as-links">Also uses (optional)</span>
        <div className="nd-row">
          <select className="ww-input nd-input nd-grow" aria-labelledby="as-links" value={pick} onChange={(e) => setPick(e.target.value)}>
            <option value="">Choose a skill</option>
            {trees.map((t) => <optgroup key={t.id} label={t.name}>{t.nodes.map((n) => <option key={n.id} value={n.id}>{n.branch}: {n.name}</option>)}</optgroup>)}
            {custom.length > 0 && <optgroup label="Yours">{custom.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</optgroup>}
          </select>
          <Button size="md" disabledReason={pick ? undefined : 'Choose a skill first.'} onClick={() => { if (pick && !links.includes(pick)) setLinks([...links, pick]); setPick('') }}>Add the link</Button>
        </div>
        {links.length > 0 && (
          <ul className="nd-parts" aria-label="Links">
            {links.map((id) => <li key={id}><button type="button" className="nd-chip ww-tap" onClick={() => setLinks(links.filter((x) => x !== id))} aria-label={`Remove the link to ${nameOf(id)}`}>{nameOf(id)}<span className="nd-chip-where">remove</span></button></li>)}
          </ul>
        )}
      </div>
      <label className="nd-field"><span>Goal (optional, one sentence)</span>
        <input className="ww-input nd-input" value={goal} onChange={(e) => setGoal(e.target.value)} placeholder="Ship one piece a week until March" />
      </label>
      <div className="nd-keys">
        <Button size="md" tone="primary" type="submit">Add the skill</Button>
        <Button size="md" onClick={onCancel}>Cancel</Button>
      </div>
      <p className="nd-planned"><LampWord state="planned" /> Skills proposed from your accounts and goals need the engine. Nothing is proposed yet.</p>
    </form>
  )
}
