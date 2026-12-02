// The panel: its three tabs (Agents, Git, Sessions), each a stack of rounded boxes, with the usage box at the foot of
// every tab. It draws from the state atoms and from what the lead duck's side hands it (PanelCore), and changes things
// only through those: an atom it updates, or one of PanelCore's actions. register.tsx opens it and hooks it in.
import { atom } from 'claude-code'
import type { Atom as StateAtom, EngineInterface, RenderChildren, RenderInput } from 'claude-code'

import type { AgentView, Checkout, FileChange, MemoryView, Peer, PlanStep, Tab } from '../types'
import { LEAD_COLOR, modelOf } from './critter'
import { within } from './sessions'
import { sinceText, treeRows } from './changes'
import type { TreeRow } from './changes'
import { ASLEEP_MS, FLINCH_MS, NOTE_MS, REACT_MS, actionOfKind, actionOfStep, duckViewDrawing, duckViewRows, helperKind, pictureOf, scaleOf, shownFrame, zoomOf } from './creatures'
import type { DuckScene, DuckView, Run, ThemeArt, Wear } from './creatures'
import { LEVEL_LABELS } from './digest'
import { clipText, helperTag, plainText, stripControl } from './steps'
import { helperArt, helperColumns, leadArt, leadColumns } from './themes'
import type { LoadedTheme } from './themes'
import { sizeText } from './memory'
import type { Leftover, MemSession } from './memory'
import { HELPER_CHOICES, MODEL_NAMES, shortModel } from './text'
import type { HelperChoice } from './text'
import type { Ttl } from './cache'
import type { warnings } from './throttle'
import { BAND_COLORS, BRANCH_MAX, CACHE_SOON_MS, effortStyle, fitLine, folderName, metersOf, piecesWidth, WINDOW_MS } from './band'
import type { Meter, Piece, StatusFacts } from './band'
import { clockAt, parkTime, shortTime, whenAt } from './times'
import { isNewStep } from './plans'
import type { PlanMemory } from './plans'

// The panel width (columns) from which a theme's zoom shows its pictures bigger; narrower, they keep their own size.
const ZOOM_MIN_COLUMNS = 60

type $ = EngineInterface

// What the panel reads and does through the engine, made for each drawing by paneIO in register.tsx. The $ calls are made
// there, not here: the loader of an older Claude Code follows $ only into a function declared in the file that has it, never
// across an import, so a drawing here is handed what $ gives instead of $.
type ValueOf<A> = A extends StateAtom<infer T> ? T : never
type PaneValues = {
  tab: ValueOf<typeof tab>
  task: ValueOf<typeof task>
  plan: ValueOf<typeof plan>
  handoffs: ValueOf<typeof handoffs>
  selectedHandoff: ValueOf<typeof selectedHandoff>
  peers: ValueOf<typeof peers>
  helperModel: ValueOf<typeof helperModel>
  queue: ValueOf<typeof queue>
  tellingSession: ValueOf<typeof tellingSession>
  ducksCalm: ValueOf<typeof ducksCalm>
  confirmRemove: ValueOf<typeof confirmRemove>
  changes: ValueOf<typeof changes>
  changesClosed: ValueOf<typeof changesClosed>
  changeOpen: ValueOf<typeof changeOpen>
  changeDiff: ValueOf<typeof changeDiff>
  memory: ValueOf<typeof memory>
  stopAsk: ValueOf<typeof stopAsk>
  selected: ValueOf<typeof selected>
  reportOpen: ValueOf<typeof reportOpen>
  stepsOpen: ValueOf<typeof stepsOpen>
  picked: ValueOf<typeof picked>
  modelsOpen: ValueOf<typeof modelsOpen>
  checkoutsOpen: ValueOf<typeof checkoutsOpen>
  othersOpen: ValueOf<typeof othersOpen>
  sessionOpen: ValueOf<typeof sessionOpen>
}
export type PaneIO = {
  // The component set of this drawing ($.ui.resolve), the time now, and the session's usage.
  readonly ui: ReturnType<$['ui']['resolve']>
  now: () => Promise<number>
  usage: () => ReturnType<$['session']['usage']>
  // Draws the panel again; one press asks the engine to, as the engine's own presses do.
  invalidate: () => void
  focus: (input: Parameters<$['ui']['focus']>[0]) => ReturnType<$['ui']['focus']>
  toolCall: (call: Parameters<$['tool']['call']>[0]) => ReturnType<$['tool']['call']>
  submit: (prompt: Parameters<$['prompt']['submit']>[0]) => ReturnType<$['prompt']['submit']>
  fill: (prompt: Parameters<$['prompt']['fill']>[0]) => ReturnType<$['prompt']['fill']>
  copy: (input: Parameters<$['ui']['copy']>[0]) => ReturnType<$['ui']['copy']>
  // The state atoms above: read one, or change it by a function of its value.
  read: { [K in keyof PaneValues]: () => Promise<PaneValues[K]> }
  update: { [K in keyof PaneValues]: (change: (value: PaneValues[K]) => PaneValues[K]) => Promise<PaneValues[K]> }
}

// The mod's state the panel reads or writes, declared as register.tsx does (the engine's scan reads an atom only
// where its own file made it).
const tab = atom({ plugin: 'duckherd', key: 'tab' } as const, 'agents')
const task = atom({ plugin: 'duckherd', key: 'task' } as const, null)
const plan = atom({ plugin: 'duckherd', key: 'plan' } as const, [])
const handoffs = atom({ plugin: 'duckherd', key: 'handoffs' } as const, [])
const selectedHandoff = atom({ plugin: 'duckherd', key: 'selectedHandoff' } as const, null)
const peers = atom({ plugin: 'duckherd', key: 'peers' } as const, [])
const helperModel = atom({ plugin: 'duckherd', key: 'helperModel' } as const, 'auto')
const queue = atom({ plugin: 'duckherd', key: 'queue' } as const, [] as string[])
const tellingSession = atom({ plugin: 'duckherd', key: 'tellingSession' } as const, null)
const ducksCalm = atom({ plugin: 'duckherd', key: 'ducksCalm' } as const, false)
const confirmRemove = atom({ plugin: 'duckherd', key: 'confirmRemove' } as const, false)
const changes = atom({ plugin: 'duckherd', key: 'changes' } as const, null)
const changesClosed = atom({ plugin: 'duckherd', key: 'changesClosed' } as const, [])
const changeOpen = atom({ plugin: 'duckherd', key: 'changeOpen' } as const, null)
const changeDiff = atom({ plugin: 'duckherd', key: 'changeDiff' } as const, null)
const memory = atom({ plugin: 'duckherd', key: 'memory' } as const, null as MemoryView | null)
const stopAsk = atom({ plugin: 'duckherd', key: 'stopAsk' } as const, null as string | null)
// The panel's own state: what is open, folded or picked in it.
const selected = atom({ plugin: 'duckherd', key: 'selected' } as const, null)
const reportOpen = atom({ plugin: 'duckherd', key: 'reportOpen' } as const, null)
const stepsOpen = atom({ plugin: 'duckherd', key: 'stepsOpen' } as const, null)
// The helper j and k picked (the one t, w and x act on); the helper opened is `selected`.
const picked = atom({ plugin: 'duckherd', key: 'picked' } as const, null)
const modelsOpen = atom({ plugin: 'duckherd', key: 'modelsOpen' } as const, false)
const checkoutsOpen = atom({ plugin: 'duckherd', key: 'checkoutsOpen' } as const, false)
const othersOpen = atom({ plugin: 'duckherd', key: 'othersOpen' } as const, false)
// The session whose Open is pressed: its actions (Go to, Close) on a line under it.
const sessionOpen = atom({ plugin: 'duckherd', key: 'sessionOpen' } as const, null as string | null)

export const TABS: Tab[] = ['agents', 'changes', 'sessions']

// How long the lead duck's one cheer lasts once the plan's last step is done.
export const FINISH_MS = REACT_MS * 2
// How long a helper that finished well stays under its step with what it did, before the step folds to its quiet done
// line and the bar moves on.
export const HOLD_MS = 6000
// How long a helper that stopped or failed stays as a line under the lead duck, if nothing took its job up.
const STOPPED_MS = 3600000

// What the panel has from the lead duck's side besides the state atoms, made for each drawing (panelCore in
// register.tsx). What it reads is read live (each a getter), so a press or a timer that changed it shows on the next
// drawing; what it does are the lead duck's own actions, bound to the drawing's $ (a hooks module passes $ only to
// a function of its own files, never through an object), each called from a press.
export type PanelCore = {
  // Whether the ducks hold still: cmux isn't in front, or this lead duck's tab isn't on screen (as the
  // once-a-second check last found it).
  readonly isStill: boolean
  // When the cache went cold, while the panel is parked (a long idle spell, nothing running): the ducks show one frozen frame each.
  readonly parkedSince?: number | undefined
  // A press or a draw that means the person is back: ends the park.
  wake?: () => void
  // The project's folder (the git top level, else where the session started), home, and this session's id.
  readonly root: string
  readonly home: string
  readonly ownSessionId: string
  readonly quickLooks: number
  // When the lead duck's own turn began, while it runs, and what it is doing (its latest tool, in words).
  readonly leadSince: number | undefined
  readonly leadNow: string | undefined
  // When the plan's last step was done, for the lead duck's one cheer.
  readonly planDoneAt: number | undefined
  // What the panel remembers of the plan between plan calls: the plan folded to "earlier", the steps just added, the
  // share of the bar each done step keeps.
  readonly planMemory: PlanMemory
  // The theme drawn now (undefined: the ducks).
  readonly activeTheme: LoadedTheme | undefined
  // The "none" theme is on (/duckherd crew theme none): no creature pictures anywhere, the text alone.
  readonly noArt?: boolean
  readonly cacheTtl: Ttl
  // The lead duck's context, and its compact offer: the task it was closed for, what compacting came to, the share
  // the last compaction kept, and whether it is under way.
  readonly contextTokens: number
  readonly compactHiddenFor: string | undefined
  readonly compacted: { task: string; from: number; to?: number } | undefined
  readonly compactRatio: number | undefined
  readonly isCompacting: boolean
  // The handoff file: being written, once written, and whether its note was closed.
  readonly isHandingOff: boolean
  readonly handoffNote: { name: string; path: string } | undefined
  readonly handoffNoteHidden: boolean
  readonly throttleLevel: 0 | 1 | 2
  readonly throttleWarnings: ReturnType<typeof warnings>
  // The last unfinished task here, from another lead duck, and whether the person chose a new one instead.
  readonly resumable: { task: string; steps: PlanStep[] } | undefined
  readonly resumeDismissed: boolean
  // A newer Duckherd on disk, and whether Update now waits for its second press.
  readonly newer: { version: string | undefined; isInstalled: boolean } | undefined
  readonly restartArmed: boolean
  // Welcome back: what the notes said while the person was away.
  readonly welcome: { at: number; text: string } | undefined
  // Two helpers on one file, a line each.
  readonly clashes: string[]
  // The agents with the helpers' steps not yet written, so it never draws them late.
  agents: () => Promise<AgentView[]>
  statusFacts: () => Promise<StatusFacts>
  // Whether the ducks are drawn as text: /duckherd crew text, or a terminal that can draw no pictures.
  ducksAsText: () => Promise<boolean>
  lookOf: (color: string, name?: string, model?: string) => { breed: number; wear?: Wear; theme?: ThemeArt }
  // How the watchdog stands with a running helper: asked where it is, or the lead duck told.
  stuckCheck: (id: string) => { askedAt?: number; isEscalated?: boolean } | undefined
  // The plan step a helper was started on (its text), kept after it finishes.
  stepOf: (id: string) => string | undefined
  isDigesting: (id: string) => boolean
  throttleLine: (now: number) => string | undefined
  cmuxCommand: () => Promise<string | undefined>
  // Keep-awake: whether this machine can do it (macOS, Linux; else the toggle is not shown), whether it is on, and the
  // key and click that flip it. What it holds while the lead duck or a helper works is the lead duck's own business.
  keepAwake: () => Promise<{ available: boolean; on: boolean }>
  toggleKeepAwake: () => void
  // Keep-warm for this session: its mode (off by default) and the key and click that flip it between on and off.
  keepWarm: () => 'on' | 'off' | 'auto'
  toggleKeepWarm: () => void

  // What the panel's surface can draw; a duck drawn as a picture, by its key; the panel drawn (the band above the
  // prompt steps aside).
  noteSurface: (surface: { image: boolean; client: boolean }) => void
  notePicture: (key: string, view: DuckView, png: string) => void
  showBandInPane: () => void
  // A note closed: the welcome, the compact offer for a task, what compacting came to, the handoff note, the last
  // task's offer.
  dismissWelcome: () => void
  hideCompactOffer: (named: string) => void
  hideCompacted: () => void
  hideHandoffNote: () => void
  dismissResume: () => void
  // The sessions read afresh on the next refresh.
  forgetListing: () => void
  refreshPeers: () => Promise<void>
  refreshMemory: () => Promise<void>
  refreshChanges: (fresh?: boolean) => Promise<void>
  updateNow: () => Promise<void>
  setHelperModel: (choice: HelperChoice) => Promise<void>
  compactLead: (named: string) => Promise<void>
  writeHandoff: () => Promise<void>
  startFresh: (name: string) => Promise<void>
  resume: () => Promise<void>
  digestHelper: (id: string) => Promise<void>
  readHelperTokens: (id: string, isRunning?: boolean) => Promise<void>
  // Asks a helper whose duck dozed off where it is.
  nudge: (a: AgentView) => Promise<boolean>
  // w: switches Claude Code's main view to the helper; 'report' when it can't (it ended): the panel opens its report instead.
  watchHelper: (a: AgentView) => Promise<'viewed' | 'report' | undefined | void>
  retryHelper: (a: AgentView) => void
  toast: (text: string) => void
  relay: (text: string, how?: { asPerson?: boolean }) => void
  openSession: (p: Peer) => Promise<void>
  closeSession: (m: MemSession) => Promise<void>
  stopSession: (m: MemSession) => Promise<void>
  removeSession: (m: MemSession) => Promise<void>
  tellPeer: (p: Peer, text: string) => Promise<void>
  sendHandoff: (id: string) => Promise<void>
  stopLeftover: (l: Leftover) => Promise<void>
  removeFinished: () => Promise<void>
  pickCheckout: (path: string | null) => Promise<void>
  toggleChange: (f: FileChange, key: string) => Promise<void>
  openFullDiff: (f: FileChange) => Promise<void>
}

function clock(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000))

  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

function tokensText(n: number): string {
  return n >= 1_000_000 ? `${(n / 1_000_000).toFixed(1)}M tok` : `${Math.round(n / 1000)}k tok`
}

// How long the lead duck has been going, for the panel's corner: 12m, 1h 05m, 2d 3h.
function upFor(ms: number): string {
  const minutes = Math.max(0, Math.floor(ms / 60000))
  if (minutes < 1) return '<1m'
  if (minutes < 60) return `${minutes}m`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours}h ${String(minutes % 60).padStart(2, '0')}m`

  return `${Math.floor(hours / 24)}d ${hours % 24}h`
}

// How long a running helper has been quiet: since its last step ended (none while a step still runs,
// as a long test run is work, or while it waits for the person).
function quietOf(a: AgentView, at: number): number {
  const last = a.steps[a.steps.length - 1]
  if (a.status !== 'running' || a.asking !== undefined || a.background !== undefined || last === undefined || last.state === 'running') return 0

  return at - (last.endedAt ?? last.at)
}

// The last step, when it failed, unless it was a search: finding nothing is no failure.
function failedStepOf(a: AgentView) {
  const last = a.steps[a.steps.length - 1]

  return last !== undefined && last.state === 'failed' && last.endedAt !== undefined && actionOfStep(last.tool, last.text) !== 'dabble' ? last : undefined
}

// The welcome back line shows ten minutes, unless it's closed.
const WELCOME_MS = 600000
// The compact offer's estimate, before this session has compacted once: a rough guess at the share a summary keeps.
const COMPACT_GUESS = 0.1
// Its fill bar: the context window in 24 cells.
const FILL_CELLS = 24

const kTokens = (n: number) => `${Math.round(n / 1000)}k`

// The lead duck's compact offer is violet; the plan and what is under way, sea green. Amber is only for what waits on the
// person, rose for a failure or a meter near its limit.
const USAGE_TINT = '#AF87FF'
const PLAN_TINT = '#5FD7AF'
// The other boxes' title colours (borders stay the plain dim ones): the lead's own yellow, usage blue, context violet,
// handoffs rose, outside runs orange. Mid-tones that read on dark and light terminals.
const LEAD_TINT = '#E5B83A'
const METER_TINT = '#5FAFD7'
const CONTEXT_TINT = '#AF87FF'
const HANDOFF_TINT = '#D7879F'
const OUTSIDE_TINT = '#D7875F'
// A finished step's rail, and its helper's model: the same hues as live, a step quieter. Mid-tones that read on dark and
// light terminals; the model hues are the brighter set (4.5:1 on a dark terminal).
const DONE_RAIL = '#2F7A42'
// A colour a share of the way to another.
const mixHex = (a: string, b: string, t: number) => `#${[1, 3, 5].map(i => Math.round(parseInt(a.slice(i, i + 2), 16) + (parseInt(b.slice(i, i + 2), 16) - parseInt(a.slice(i, i + 2), 16)) * t).toString(16).padStart(2, '0')).join('')}`
// The plan's clock: 38s, 4m12, 1h05.
const planClock = (ms: number) => {
  const sec = Math.max(0, Math.floor(ms / 1000))
  if (sec < 60) return `${sec}s`
  const m = Math.floor(sec / 60)

  return m < 60 ? `${m}m${String(sec % 60).padStart(2, '0')}` : `${Math.floor(m / 60)}h${String(m % 60).padStart(2, '0')}`
}
const DONE_MODEL_COLORS: Record<string, string> = { Haiku: '#4E8C84', Sonnet: '#5C84BE', Opus: '#8C7CAA' }

// Names as a sentence: "Eider", "Eider and Hazel", "Eider, Wren and Hazel".
const namesText = (names: string[]) => (names.length < 2 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`)

// The lead duck's task as the panel shows it: the title less its "(branch …)", the branch (as the task names it, else the
// one the Git tab shows), the plan, and what the lead duck is doing now. There is no "judging the report" state in the
// data, so after its last tool it is "thinking it over".
async function leadTop(io: PaneIO, core: PanelCore) {
  const named = await io.read.task()
  const steps = await io.read.plan()
  const branchSaid = /\s*\(branch ([^)]+)\)\s*$/i.exec(named ?? '')
  const title = branchSaid !== null ? (named ?? '').slice(0, branchSaid.index) : named
  const branch = branchSaid?.[1] ?? (await io.read.changes())?.branch ?? undefined
  const working = (await core.agents()).filter(a => a.kind === 'helper' && a.status === 'running')
  const waiting = `waiting on ${namesText(working.map(a => a.letter))}`
  const leadDoing =
    core.leadSince === undefined
      ? waiting
      : core.leadNow === undefined
        ? 'thinking it over'
        : core.leadNow.startsWith('Starting a helper') && working.length > 0
          ? waiting
          : core.leadNow

  return { named, steps, title, branch, leadDoing }
}

// The lead duck's project line: the folder ochre, a dim " · ", the branch slate blue. No dirty dot and no line counts (the
// Git tab says what changed). Short of room the folder name shortens first; the branch goes only when that can't make room.
function projectPieces(s: StatusFacts, room: number): Piece[] {
  const folder = folderName(s.folder)
  const git = s.git
  const branch = git?.branch == null ? undefined : plainText(git.branch)
  const build = (dir: string, withBranch: boolean): Piece[] => {
    const out: Piece[] = [{ key: 'pj-dir', text: dir, color: BAND_COLORS.folder }]
    if (withBranch && branch !== undefined) out.push({ key: 'pj-sep', text: ' · ', dim: true }, { key: 'pj-branch', text: branch.length > BRANCH_MAX ? `${branch.slice(0, BRANCH_MAX - 1)}…` : branch, color: BAND_COLORS.branch })

    return out
  }
  let withBranch = true
  let pieces = build(folder, true)
  const shorten = () => {
    const over = piecesWidth(pieces) - room
    if (over > 0 && folder.length - over >= 2) pieces = build(`${folder.slice(0, folder.length - over - 1)}…`, withBranch)
  }
  shorten()
  if (piecesWidth(pieces) > room && branch !== undefined) {
    withBranch = false
    pieces = build(folder, false)
    shorten()
  }

  return fitLine(pieces, room)
}

// A run of styled text, and what draws it: a row is placed from these on the panel's column grid, so every width is known.
type Style = { color?: string; bold?: boolean; dim?: boolean; underline?: boolean }
type Atom = { w: number; text: string; style: Style; press?: { key: string; onPress: () => void } }
// Words wrapped to rows of at most `room` cells; a word longer than a row is cut across rows.
export function wrapWords(text: string, room: number): string[] {
  const rows: string[] = []
  let row = ''
  for (const word of text.split(/\s+/).filter(w => w !== '')) {
    let w = word
    while ([...w].length > room) {
      if (row !== '') rows.push(row)
      rows.push([...w].slice(0, room).join(''))
      row = ''
      w = [...w].slice(room).join('')
    }
    if (row === '') row = w
    else if ([...row].length + 1 + [...w].length <= room) row += ` ${w}`
    else {
      rows.push(row)
      row = w
    }
  }
  if (row !== '' || rows.length === 0) rows.push(row)

  return rows
}
const cells = (text: string) => [...text].length
const dimAtom = (t: string) => A(t, { dim: true })
const A = (text: string, style: Style = {}): Atom => ({ w: cells(text), text, style })
// The same as a plain-word button.
const P = (key: string, text: string, onPress: () => void, style: Style = {}): Atom => ({ ...A(text, style), press: { key, onPress } })
// A step is the person's when its "who" says "you".
const isYours = (p: { who: string }) => p.who.trim().toLowerCase() === 'you'

// The context's share used, for the compact offer: low below 75%, high from 75%, near from 95%.
export const HIGH_PCT = 75
export const NEAR_PCT = 95
export type MeterTone = 'low' | 'high' | 'near'
export const meterTone = (used: number): MeterTone => (used >= NEAR_PCT ? 'near' : used >= HIGH_PCT ? 'high' : 'low')
// A meter's state colour: its fill and share are green while calm, then the band's warning and error colours (its tone is
// worked out at the status band's lines, 70/85% used for the context and 75/90% for the limits).
const METER_GREEN = BAND_COLORS.calm
const METER_LABEL = 8
const METER_BAR_MAX = 64
const METER_DETAILS_MIN = 15
const METER_DETAILS_MAX = 41
const METER_WORDS: Record<string, string> = { context: 'context', five: 'hours', week: 'week' }
const meterDur = (ms: number, tight: boolean) => {
  const m = Math.max(0, Math.floor(ms / 60000))
  const sp = tight ? '' : ' '

  return m >= 1440 ? `${Math.floor(m / 1440)}d${sp}${Math.floor((m % 1440) / 60)}h` : m < 60 ? `${m}m` : `${Math.floor(m / 60)}h${sp}${String(m % 60).padStart(2, '0')}m`
}
// When a limit would run out at the rate used so far, if that is before it resets, and the person is 10+ points ahead of an even
// pace (or already amber or red); never in the window's first 10%.
export function runsOutAt(m: Meter, now: number): number | undefined {
  const win = WINDOW_MS[m.key]
  if (win === undefined || m.resetsAt === undefined) return undefined
  const elapsed = Math.max(0, Math.min(1, 1 - (m.resetsAt - now) / win))
  const used = Math.max(0, Math.min(100, m.pct))
  const outAt = now + ((100 - used) / Math.max(1, used)) * (elapsed * win)

  return elapsed >= 0.1 && outAt < m.resetsAt && (used > elapsed * 100 + 10 || m.tone !== 'calm') ? outAt : undefined
}
const sumAtoms = (atoms: Atom[]) => atoms.reduce((n, a) => n + a.w, 0)
// One meter on a row of its own, `inner` cells wide: its word ("context", "hours", "week"), a stretched bar of what is USED
// (▆ in the state colour for filled, a dim · for empty), then the details column, left-aligned so the % signs line up. The width is split
// the same in every state: the bar grows to 32 cells, then the details to 41, then the bar again (to 64). The details take the
// fullest wording that fits: "22% used · resets 6:00 p.m. (3h 40m)", "78% used · out ~3:13 p.m. · resets 4:10 p.m.", or
// "22% · 3h40m" when narrow.
export function meterAtoms(m: Meter, inner = 46, now = Date.now()): Atom[] {
  const used = Math.max(0, Math.min(100, m.pct))
  const left = 100 - used
  const color = m.tone === 'error' ? 'error' : m.tone === 'warning' ? 'warning' : METER_GREEN
  const room = Math.max(0, inner - METER_LABEL - 2)
  const colW = Math.max(METER_DETAILS_MIN, Math.min(METER_DETAILS_MAX, room - 32))
  const bar = Math.max(1, Math.min(METER_BAR_MAX, room - colW))
  const on = used <= 0 ? 0 : Math.min(bar, Math.max(1, Math.round((used / 100) * bar)))
  const sep = () => dimAtom(' · ')
  const pct = () => A(`${String(used).padStart(3)}%`, { color, ...(m.tone === 'error' ? { bold: true } : {}) })
  const word = () => dimAtom(' used')
  const d = dimAtom
  const kilo = (n: number) => (n >= 1e6 ? `${Math.round(n / 1e5) / 10}M` : `${Math.round(n / 1000)}k`)
  const tokens = m.tokens !== undefined ? kilo(m.tokens) : undefined
  const window = kilo(m.window ?? 200000)
  const out = runsOutAt(m, now)
  const outColor: Style = { color: m.tone === 'error' ? 'error' : 'warning' }
  const options: Atom[][] = []
  if (m.key === 'context') {
    if (tokens !== undefined) options.push([pct(), word(), sep(), d(`${tokens} of ${window}`)], [pct(), word(), sep(), d(tokens)], [pct(), sep(), d(tokens)])
  } else if (m.resetsAt !== undefined) {
    const toReset = m.resetsAt - now
    const at = whenAt(m.resetsAt, now)
    if (out !== undefined) {
      const outAt = whenAt(out, now)
      const short = out - now > 20 * 3600000 ? new Date(out).toLocaleString([], { weekday: 'short' }) : clockAt(out).replace(/\s*[ap]\.?m\.?$/i, '')
      options.push(
        [pct(), word(), sep(), A(`out ~${outAt}`, outColor), sep(), d(`resets ${at}`)],
        [pct(), sep(), A(`out ~${outAt}`, outColor), sep(), d(`resets ${at}`)],
        [pct(), word(), sep(), A(`out ~${outAt}`, outColor), sep(), d(`in ${meterDur(toReset, false)}`)],
        [pct(), sep(), A(`out ~${outAt}`, outColor), sep(), d(`in ${meterDur(toReset, false)}`)],
        [pct(), sep(), A(`out ${short}`, outColor)],
      )
    } else {
      options.push([pct(), word(), sep(), d(`resets ${at}`), d(` (${meterDur(toReset, false)})`)], [pct(), word(), sep(), d(`resets ${at}`)], [pct(), word(), sep(), d(`in ${meterDur(toReset, false)}`)], [pct(), sep(), d(meterDur(toReset, true))])
    }
  }
  options.push([pct(), word()], [pct()])
  const fits = options.filter(o => colW >= 30 || !o.some(a => a.text === ' used'))
  const details = fits.find(o => sumAtoms(o) <= colW) ?? options[options.length - 1]!
  const gap = Math.max(0, colW - sumAtoms(details))
  const atoms: Atom[] = [A((METER_WORDS[m.key] ?? m.label).padEnd(METER_LABEL), { color: m.key === 'context' ? CONTEXT_TINT : METER_TINT }), A('▆'.repeat(on), { color }), dimAtom('·'.repeat(bar - on)), A('  '), ...details, A(' '.repeat(gap))]

  return atoms.filter(a => a.w > 0)
}
// The prompt cache, in words, for the usage box's edge: "cache warm 41m" (dim; the warning colour in its last minutes), or
// "cache cold" in the cold colour once it has gone.
export function cacheAtoms(left: number): Atom[] {
  if (left <= 0) return [A('cache ', { dim: true }), A('cold', { color: BAND_COLORS.cold })]
  const minutes = Math.max(1, Math.ceil(left / 60000))

  return [A('cache warm ', { dim: true }), A(minutes >= 100 ? `${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, '0')}m` : `${minutes}m`, left <= CACHE_SOON_MS ? { color: 'warning' } : { dim: true })]
}

export async function drawPane(io: PaneIO, e: RenderInput<'Pane'>, core: PanelCore) {
  const ui = io.ui
  const { Box, Text, Button } = ui
  // A key on the panel wakes it from its park.
  const keyed =
    <A extends unknown[]>(fn: (...a: A) => unknown) =>
    (...a: A) => {
      core.wake?.()
      return fn(...a)
    }
  const width = e.props.bodyColumns ?? e.viewport?.columns ?? 80
  const at = await io.now()
  const isCalm = await io.read.ducksCalm()
  // As the once-a-second check last found it: no asking from inside a drawing.
  const isStill = core.isStill

  const stored = await io.read.tab()
  const current: Tab = TABS.includes(stored) ? stored : 'agents'
  // What the band above the prompt shows, drawn here in cards: the context and usage on top of every tab, where
  // you are and the model on the Agents tab's top card.
  const facts = await core.statusFacts()
  const meters = metersOf(facts.usage, facts.now)
  // With the helpers' steps not yet written, so it never draws them late.
  const allAgents = await core.agents()
  // One card to a helper: a helper listed twice (a resumed one) would draw its picture under the same key twice.
  const helpers = allAgents.filter((a, i) => a.kind === 'helper' && allAgents.findIndex(b => b.id === a.id && b.kind === 'helper') === i)
  const drafts = (await io.read.handoffs()).filter(h => h.state !== 'discarded')
  const running = helpers.filter(a => a.status === 'running').length
  const toSend = drafts.filter(h => h.state === 'draft').length
  const peersWaiting = (await io.read.peers()).filter(p => p.isWaiting).length
  // When this session began: its launch, or a resumed one's first launch.
  const sessionStart = await io.usage().then(
    u => u.startedAt,
    () => undefined,
  )
  const changedFiles = new Set((await io.read.changes())?.files.map(f => f.path) ?? []).size
  // Each tab's mark: one number in brackets after its name, the most pressing: in the warning colour
  // when it waits on the person, else as dim as its word.
  type Mark = { n: number; tone: 'need' | 'busy' | 'count' }
  const markOf = (...marks: Mark[]) => marks.find(m => m.n > 0)

  // A duck: drawn by the terminal itself where it can (a Client, moving on its own frame clock), else
  // as it stands now.
  // A terminal that can draw neither pictures nor a duck of its own gets text ducks without being
  // asked; the person's `/duckherd crew pictures` holds them to pictures.
  if ((e as { surface?: string }).surface === 'terminal') core.noteSurface({ image: 'Image' in ui, client: 'Client' in ui })
  const asText = await core.ducksAsText()
  // A zoomed theme's pictures are shown bigger only where the panel is wide enough, and only as pictures.
  const isZoomed = width >= ZOOM_MIN_COLUMNS && !asText && 'Image' in ui
  // Its size is the drawing's own: a cell is 2 x 4 pixels (times the theme's scale), whatever the frame size a theme sets.
  // What it draws is the node and how many rows it takes.
  const duckOn = (key: string, view: DuckView): { node: RenderChildren; rows: number } => {
    const v = { ...view, stamp: at, isStill, ...(core.parkedSince !== undefined ? { isParked: true } : {}) } as DuckView
    const d = duckViewDrawing(v, at, 0)
    const width = (d.frame[0]?.length ?? 0) / (2 * scaleOf(d.theme))
    // An Image needs whole, positive columns and rows; a frame that comes to none (an empty one, a theme's odd size) is drawn
    // as text instead of making the whole panel fail to draw.
    const zoomCols = width * (isZoomed ? zoomOf(d.theme) : 1)
    if (!asText && 'Image' in ui && Number.isFinite(zoomCols) && Math.round(zoomCols) >= 1 && d.frame.length > 0) {
      const pictureDrawn = isZoomed || d.theme === undefined ? d : { ...d, theme: { ...d.theme, zoom: 1 } }
      const png = pictureOf(pictureDrawn)
      core.notePicture(key, v, png)
      // A theme's zoom shows the picture in more cells, its pixels bigger blocks (pictureOf draws it at that size); a
      // narrow panel keeps the pictures at their own size, so the text beside them keeps its room.
      const zoom = isZoomed ? zoomOf(d.theme) : 1
      const rows = Math.max(1, Math.ceil((shownFrame(pictureDrawn).length * zoom) / (4 * scaleOf(d.theme))))

      return { node: <ui.Image key={key} source={{ png }} columns={Math.round(width * zoom)} rows={rows} alt=" " />, rows }
    }
    if ('Client' in ui) {
      const rows = duckViewRows(v, at, 0).length

      return { node: <ui.Client key={key} module="./duck-view.tsx" props={v} width={width} height={rows} />, rows }
    }
    const lines = duckViewRows(v, at, 0)

    return { node: drawRows(lines, key), rows: lines.length }
  }
  // A drawing's rows of styled runs (a duck), each row one line.
  const drawRows = (rows: Run[][], key: string) =>
    rows.map((runs, r) => (
      <Box key={`${key}-${r}`} flexDirection="row">
        {runs.map((run, j) => (
          <Text key={`${key}-${r}-${j}`} {...(run.color !== undefined ? { color: run.color } : {})} {...(run.backgroundColor !== undefined ? { backgroundColor: run.backgroundColor } : {})}>
            {run.text}
          </Text>
        ))}
      </Box>
    ))
  // An atom drawn: its text, a button when it is pressed.
  const atomNode = (a: Atom, key: string) => {
    const text = (
      <Text
        key={a.press !== undefined ? `${a.press.key}-t` : key}
        {...(a.style.color !== undefined && a.style.color !== '' ? { color: a.style.color } : {})}
        {...(a.style.bold === true ? { bold: true } : {})}
        {...(a.style.dim === true ? { dimColor: true } : {})}
        {...(a.style.underline === true ? { underline: true } : {})}
      >
        {a.text}
      </Text>
    )

    return a.press === undefined ? (
      text
    ) : (
      <Button key={a.press.key} plain label={a.text} onPress={a.press.onPress}>
        {text}
      </Button>
    )
  }
  // The Agents tab fills these as it draws: the notes in the usage box, and its key hints.
  let footerNotes: RenderChildren[] = []
  let agentHints = ''
  let tabHints = ''
  let awakeHint: RenderChildren | undefined
  // A rounded box: one cell of border, one column of padding inside. Its title sits on the top edge at the left and its facts
  // on the top edge at the right, drawn into the top border's own row of text, so neither costs a row. Everything
  // placed inside it is laid out on IN_W columns.
  const BOX_W = Math.max(20, width - 1)
  const IN_W = BOX_W - 4
  const sumW = (atoms: Atom[]) => atoms.reduce((n, a) => n + a.w, 0)
  // Atoms cut to `room` cells, the last one shortened with "…".
  const fitAtoms = (atoms: Atom[], room: number): Atom[] => {
    const out: Atom[] = []
    let left = room
    for (const a of atoms) {
      if (left <= 0) break
      if (a.w <= left) {
        out.push(a)
        left -= a.w
      } else {
        out.push(A(left > 1 ? `${[...a.text].slice(0, left - 1).join('')}…` : '…', a.style))
        break
      }
    }

    return out
  }
  const boxed = (key: string, edge: { title?: Atom[]; facts?: Atom[]; color?: string; mid?: { min: number; draw: (w: number) => Atom[]; fallback: RenderChildren } }, children: RenderChildren, outer = BOX_W) => {
    const facts = edge.facts ?? []
    // "╭─ title ─── facts ─╮": the title and facts take what the edge has, the title giving way first.
    const factsW = sumW(facts)
    const showFacts = factsW > 0 && factsW + 9 <= outer
    const title = fitAtoms(edge.title ?? [], Math.max(1, outer - 9 - (showFacts ? factsW : 0)))
    // Texts side by side, a space either side (the edge's dashes run up to them).
    const edgeText = (atoms: Atom[], k: string) => [<Text key={`${k}-l`}>{' '}</Text>, ...atoms.map((a, i) => atomNode(a, `${k}-${i}`)), <Text key={`${k}-r`}>{' '}</Text>]

    // The top edge is one row of text pieces (a dash line with the title and facts spelt into it, one Text row like the tab
    // bar's), laid over the bordered box's own top row. Its wrapper has no border, so the row sits at the wrapper's top (row 0),
    // exactly on the box's border row: no negative offset to be clamped, and it comes after the box so it is painted over it.
    const used = (title.length > 0 ? sumW(title) + 2 : 0) + (showFacts ? factsW + 2 : 0)
    const fill = Math.max(0, outer - 4 - used)
    // A box can spell something into the dashes between its title and facts (the plan's step bar), when they have the room;
    // with too little the same thing goes in as a first row inside the box instead.
    const midOn = edge.mid !== undefined && fill >= edge.mid.min
    const kids = edge.mid !== undefined && !midOn ? [edge.mid.fallback, ...(Array.isArray(children) ? children : [children])] : children
    const line = (text: string, k: string) => (
      <Text key={k} {...(edge.color !== undefined ? { color: edge.color } : { dimColor: true })}>
        {text}
      </Text>
    )

    return (
      <Box key={key} flexDirection="column" width={outer} flexShrink={0}>
        <Box key={`${key}-box`} flexDirection="column" borderStyle="round" {...(edge.color !== undefined ? { borderColor: edge.color } : { borderDimColor: true })} paddingX={1} width={outer} flexShrink={0}>
          {kids}
        </Box>
        <Box key={`${key}-edge`} position="absolute" top={0} left={0} flexDirection="row" flexShrink={0} width={outer}>
          {line('╭─', `${key}-edge-l`)}
          {title.length > 0 && (
            <Box key={`${key}-title`} flexDirection="row" flexShrink={0}>
              {edgeText(title, `${key}-title-t`)}
            </Box>
          )}
          {midOn && edge.mid !== undefined ? (
            <Box key={`${key}-mid`} flexDirection="row" flexShrink={0}>
              {edge.mid.draw(fill).map((a, i) => atomNode(a, `${key}-mid-${i}`))}
            </Box>
          ) : (
            line('─'.repeat(fill), `${key}-edge-fill`)
          )}
          {showFacts && (
            <Box key={`${key}-facts`} flexDirection="row" flexShrink={0}>
              {edgeText(facts, `${key}-facts-t`)}
            </Box>
          )}
          {line('─╮', `${key}-edge-r`)}
        </Box>
      </Box>
    )
  }
  // The usage box, on every tab: one labelled meter a row, the prompt cache in words on its edge, then the tab's notes (the
  // usage and throttle lines, the compact offer, the handoff note; only the Agents tab has any).
  const cacheLeft = facts.cacheLeft
  const meterFooter = (notes: RenderChildren[]) =>
    meters.length > 0 || cacheLeft !== undefined || notes.length > 0
      ? boxed(
          'footer',
          { title: [A('usage', { color: METER_TINT })], ...(cacheLeft !== undefined ? { facts: cacheAtoms(cacheLeft) } : {}) },
          <Box key="usage-rows" flexDirection="column">
            {meters.length > 0 && (
              <Box key="usage-row" flexDirection="column">
                {meters.map(m => (
                  <Box key={`meter-${m.key}`} flexDirection="row" overflow="hidden">
                    {meterAtoms(m, IN_W, at).map((a, i) => atomNode(a, `meter-${m.key}-${i}`))}
                  </Box>
                ))}
              </Box>
            )}
            {notes.length > 0 && (
              <Box key="usage-notes" flexDirection="column">
                {notes}
              </Box>
            )}
          </Box>,
        )
      : null
  const tabs: { id: Tab; name: string; mark?: Mark | undefined }[] = [
    { id: 'agents', name: 'Agents', mark: markOf({ n: running, tone: 'busy' }) },
    { id: 'changes', name: 'Git', mark: markOf({ n: changedFiles, tone: 'count' }) },
    { id: 'sessions', name: 'Sessions', mark: markOf({ n: peersWaiting + toSend, tone: 'need' }) },
  ]

  const openTab = (id: Tab) => {
    void io.update.tab(() => id)
    // The host inverts whichever Button holds the focus ring (a click leaves it on the tab's cell), which painted a solid block
    // in the tab. Hand the ring to the tab's hidden key button, which draws nothing, so no tab cell is left inverted.
    void Promise.resolve(io.focus({ requestId: e.requestId, key: `tab-key-${id}` })).catch(() => undefined)
    if (id === 'sessions') {
      void core.refreshPeers()
      void core.refreshMemory()
    }
    if (id === 'changes') void core.refreshChanges(true)
  }
  // The tab bar is folder-style, three rows. Every tab has a rounded box top; the shown tab is open at the bottom and joins
  // what is below, the others sit behind it and the bottom rule runs under them out to the panel's right edge. Counts are
  // plain numbers after the name (the warning colour when the person is wanted). Too narrow, it gives way in steps: the
  // others lose their boxes, then names shorten, then the uptime and the others' counts go.
  const SHORT: Record<Tab, string> = { agents: 'Ag', changes: 'Git', sessions: 'Ses' }
  const upText = sessionStart !== undefined ? `◷ ${upFor(at - sessionStart)}` : ''
  const tabsAt = (boxed: boolean, short: boolean, counts: boolean) =>
    tabs.map(t => {
      const isOn = t.id === current
      const name = short ? SHORT[t.id] : t.name
      const n = t.mark !== undefined && (isOn || counts) ? ` ${t.mark.n}` : ''
      const label = ` ${name}${n} `
      const box = isOn || boxed
      return { t, isOn, box, name, n, label, w: label.length + (box ? 2 : 0) }
    })
  const fits = (parts: ReturnType<typeof tabsAt>, withUp: boolean) =>
    parts.reduce((sum, p) => sum + p.w, 0) + (withUp && upText !== '' ? [...upText].length + 2 : 0) <= width
  const plans: [boolean, boolean, boolean, boolean][] = [
    [true, false, true, true],
    [false, false, true, true],
    [false, true, true, true],
    [false, true, true, false],
    [false, true, false, false],
  ]
  const [pBoxed, pShort, pCounts, pUp] = plans.find(([bx, sh, c, up]) => fits(tabsAt(bx, sh, c), up)) ?? plans[plans.length - 1]!
  const bar = tabsAt(pBoxed, pShort, pCounts)
  const barW = bar.reduce((sum, p) => sum + p.w, 0)
  const upShown = pUp && upText !== '' && barW + [...upText].length + 2 <= width
  const header = (
    <Box key="tabs-head" flexDirection="column">
      {/* Three rows, each tab a button on each (the whole folder tab is clickable). The number keys sit on hidden buttons,
          as a plain button with a key would draw "1:" before its name. */}
      <Box key="tabs-top" flexDirection="row">
        {bar.map(p => (
          <Box key={`tab-top-${p.t.id}`} flexDirection="row">
            {p.box ? <Text color={p.isOn ? PLAN_TINT : undefined} dimColor={!p.isOn}>{`╭${'─'.repeat(p.label.length)}╮`}</Text> : <Text>{' '.repeat(p.w)}</Text>}
          </Box>
        ))}
      </Box>
      <Box key="tabs-row" flexDirection="row">
        {bar.map(p => (
          <Button key={`tab-${p.t.id}`} plain hover={{ scope: `tab-${p.t.id}`, inverse: p.isOn }} onPress={() => openTab(p.t.id)}>
            {p.isOn && <Text color={PLAN_TINT}>│</Text>}
            {!p.isOn && p.box && <Text>{' '}</Text>}
            <Text bold={p.isOn} inverse={p.isOn} dimColor={!p.isOn}>{` ${p.name}`}</Text>
            {p.n !== '' && (
              <Text inverse={p.isOn} dimColor={!p.isOn && p.t.mark?.tone !== 'need'} color={p.t.mark?.tone === 'need' ? 'warning' : undefined}>{p.n}</Text>
            )}
            <Text inverse={p.isOn}>{' '}</Text>
            {p.isOn && <Text color={PLAN_TINT}>│</Text>}
            {!p.isOn && p.box && <Text>{' '}</Text>}
          </Button>
        ))}
        {upShown && (
          <Box key="uptime" flexDirection="row" flexShrink={0}>
            <Text>{' '.repeat(width - barW - [...upText].length)}</Text>
            <Text dimColor>{upText}</Text>
          </Box>
        )}
      </Box>
      <Box key="tabs-base" flexDirection="row">
        {(() => {
          let used = 0
          const cells = bar.map(p => {
            used += p.w
            return p.isOn ? (
              <Box key={`tab-base-${p.t.id}`} flexDirection="row">
                <Text color={PLAN_TINT}>{'╯'}</Text>
                <Text>{' '.repeat(p.label.length)}</Text>
                <Text color={PLAN_TINT}>{'╰'}</Text>
              </Box>
            ) : (
              <Box key={`tab-base-${p.t.id}`} flexDirection="row">
                <Text dimColor>{'─'.repeat(p.w)}</Text>
              </Box>
            )
          })
          return [...cells, <Text key="tabs-rule" dimColor>{'─'.repeat(Math.max(0, width - used))}</Text>]
        })()}
      </Box>
      {core.newer !== undefined && (
        <Box key="newer" flexDirection="row" columnGap={1} flexWrap="wrap">
          <Text color="suggestion">{`↻ A newer Duckherd${core.newer.version !== undefined ? ` (${core.newer.version})` : ''} is ready`}</Text>
          <Button key="update-now" label={core.restartArmed ? 'Restart into it? Click again' : '↻ Update now'} onPress={() => void core.updateNow()} />
        </Box>
      )}
      {core.welcome !== undefined && at - core.welcome.at < WELCOME_MS && (
        <Box key="welcome" flexDirection="row" columnGap={1}>
          <Box key="welcome-text" flexGrow={1} flexShrink={1}>
            <Text wrap="truncate-end">{core.welcome.text}</Text>
          </Box>
          <Button
            key="welcome-close"
            plain
            dimColor
            label="dismiss"
            onPress={() => {
              core.dismissWelcome()
              io.invalidate()
            }}
          />
        </Box>
      )}
      <Box key="tab-keys" display="none">
        {tabs.map((t, i) => (
          <Button key={`tab-key-${t.id}`} label={t.name} hotkey={String(i + 1)} onPress={keyed(() => openTab(t.id))} />
        ))}
      </Box>
    </Box>
  )

  // ---------------------------------------------------------- Agents
  // Herd: three rounded boxes. The lead duck's (its model on the edge), the plan (its count on the edge; each helper under the
  // step it works on) and the usage box at the foot. One dim level; colour only for state. Every row is placed on the box's
  // own columns (IN_W), so the rows line up at any width. Actions are keys, shown in a line under the boxes.
  const agentsBody = async () => {
    const { named, steps, title, branch, leadDoing } = await leadTop(io, core)
    const chosen = await io.read.selected()
    const pickedId = await io.read.picked()
    const openReport = await io.read.reportOpen()
    const openSteps = await io.read.stepsOpen()
    const pick = await io.read.helperModel()
    const showModels = await io.read.modelsOpen()
    const lined = await io.read.queue()
    const stopping = await io.read.stopAsk()
    const memoryOf = core.planMemory
    const planDone = steps.length > 0 && steps.every(p => p.state === 'done')
    const busySince = core.leadSince ?? (helpers.some(a => a.status === 'running') ? Math.min(...helpers.filter(a => a.status === 'running').map(a => a.startedAt)) : undefined)
    const isBusy = busySince !== undefined

    // ---- the grid, inside a box: col 0 the mark, 2 the titles, helper ducks under them, times flush right at END
    const MARK = 0
    const TITLE = 2
    const HIND = 1
    const END = IN_W - 1
    const live = BAND_COLORS.now

    // A row from [column, atoms] placements, the gaps filled with spaces. One that would overlap its neighbour goes.
    const rowOf = (key: string, items: [number, Atom | Atom[]][], base = 0, wrap = false) => {
      let cursor = base
      const kids: RenderChildren[] = []
      ;[...items]
        .sort((x, y) => x[0] - y[0])
        .forEach(([col, content], i) => {
          const atoms = [content].flat()
          if (col < cursor) return
          if (col > cursor) kids.push(<Text key={`${key}-g${i}`}>{' '.repeat(col - cursor)}</Text>)
          atoms.forEach((a, j) => kids.push(atomNode(a, `${key}-${i}-${j}`)))
          cursor = col + atoms.reduce((n, a) => n + a.w, 0)
        })

      return (
        <Box key={key} flexDirection="row" {...(wrap ? { flexWrap: 'wrap' as const } : { overflow: 'hidden' as const })}>
          {kids}
        </Box>
      )
    }
    const blankRow = (key: string) => <Box key={key} height={1} />
    const right = (end: number, atoms: Atom | Atom[]): [number, Atom[]] => {
      const list = [atoms].flat()

      return [end - list.reduce((n, a) => n + a.w, 0) + 1, list]
    }
    const clipTo = (text: string, room: number) => clipText(text, Math.max(1, room))

    // A step's whole text over as many rows as it needs: the mark and the first line (with the right-hand columns) on the
    // first row, the rest under the text, not under the mark.
    const stepRows = (key: string, mark: Atom, text: string, style: Style, room: number, rest: [number, Atom | Atom[]][]) =>
      wrapWords(plainText(text), Math.max(1, room)).map((line, i) => rowOf(i === 0 ? key : `${key}-c${i}`, i === 0 ? [[MARK, mark], [TITLE, A(line, style)], ...rest] : [[TITLE, A(line, style)]]))
    const pieceAtoms = (pieces: Piece[]) => pieces.map(p => A(p.text, { ...(p.color !== undefined ? { color: p.color } : {}), ...(p.bold === true ? { bold: true } : {}), ...(p.dim === true ? { dim: true } : {}) }))

    // ---- the helpers on show, by step
    const isHeld = (a: AgentView) => a.status === 'done' && a.endedAt !== undefined && at - a.endedAt < HOLD_MS
    const onShow = helpers.filter(a => a.status === 'running' || isHeld(a)).sort((x, y) => x.startedAt - y.startedAt)
    const earlier = memoryOf.earlier
    const earlierSteps = earlier?.steps ?? []
    const placed = new Map<number, AgentView[]>()
    const placedEarlier = new Map<number, AgentView[]>()
    const loose: AgentView[] = []
    const firstDoing = steps.findIndex(p => p.state === 'doing')
    const add = (map: Map<number, AgentView[]>, i: number, a: AgentView) => map.set(i, [...(map.get(i) ?? []), a])
    for (const a of onShow) {
      const text = core.stepOf(a.id)
      const i = steps.findIndex(p => p.text === text)
      const j = i >= 0 || text === undefined ? -1 : earlierSteps.findIndex(p => p.text === text && p.state !== 'done')
      if (i >= 0) add(placed, i, a)
      else if (j >= 0) add(placedEarlier, j, a)
      else if (firstDoing >= 0) add(placed, firstDoing, a)
      else loose.push(a)
    }
    // A step with a helper on it (or one just finished, held a few seconds) shows as under way.
    const shownSteps = steps.map((p, i) => ({ ...p, state: (placed.get(i)?.length ?? 0) > 0 ? ('doing' as const) : p.state, isNew: isNewStep(memoryOf, p.text, at) }))
    const doneShown = shownSteps.filter(p => p.state === 'done').length

    // Helper trouble stays with the lead duck: stopped ones with a retry, asking, quiet, clashes. All dim.
    const stopped = helpers.filter(a => {
      if (a.status !== 'failed' || a.endedAt === undefined || at - a.endedAt > STOPPED_MS) return false
      if (a.task !== undefined && title !== null && a.task !== title && a.task !== named) return false
      if (helpers.some(h => h.id !== a.id && h.description === a.description && h.startedAt > a.startedAt)) return false
      const stepText = core.stepOf(a.id)

      return !(stepText !== undefined && steps.some(p => p.text === stepText && p.state === 'done'))
    })
    const stoppedNewest = [...stopped].sort((x, y) => (y.endedAt ?? 0) - (x.endedAt ?? 0))
    const retryFirst = stoppedNewest[0]

    // The visible helpers in the order drawn (j and k move through them), and the one t, w and x act on.
    const order = [...shownSteps.flatMap((_, i) => placed.get(i) ?? []), ...loose, ...[...placedEarlier.entries()].sort((x, y) => x[0] - y[0]).flatMap(([, list]) => list)]
    const target = order.find(a => a.id === pickedId) ?? order.find(a => a.id === chosen) ?? order.find(a => a.status === 'running') ?? order[0]
    const noArt = core.noArt === true
    const helperCols = noArt ? 0 : helperColumns(core.activeTheme, isZoomed)
    // With no pictures the text starts where the step titles do.
    const textBase = noArt ? TITLE : HIND + helperCols + 1

    // ---- the lead duck's box: the duck, then the task (two rows), what the lead is doing (one), the project line
    const isFinishing = core.planDoneAt !== undefined && at - core.planDoneAt < FINISH_MS
    const superView = (
      isFinishing && core.planDoneAt !== undefined
        ? { what: 'helper', scene: { at, bird: 'duck', action: 'type', color: LEAD_COLOR, breed: 0, ...(core.activeTheme !== undefined ? { theme: helperArt(core.activeTheme, 0) } : {}), ended: { ok: true, ms: at - core.planDoneAt }, isMoving: true }, isQuiet: false }
        : { what: 'super', ...(busySince === undefined ? {} : { busyMs: at - busySince }), helpers: running, ...(core.activeTheme !== undefined && leadArt(core.activeTheme) !== undefined ? { theme: leadArt(core.activeTheme) } : {}) }
    ) as DuckView
    const leadCols = noArt ? -2 : isFinishing ? Math.max(leadColumns(core.activeTheme, isZoomed), helperCols) : leadColumns(core.activeTheme, isZoomed)
    const L = leadCols + 2 // 0 with no pictures: the text starts at the box's edge
    const room = Math.max(8, IN_W - L)
    const bandBranch = facts.git?.branch ?? null
    const taskBranch = branch !== undefined && branch !== bandBranch ? branch : undefined
    const leadModel = facts.model === '' ? [] : [{ key: 'lead-model', text: shortModel(facts.model), color: BAND_COLORS.model } as Piece]
    if (leadModel.length > 0 && facts.effort !== undefined) {
      leadModel.push({ key: 'lead-effort-gap', text: ' ' }, { key: 'lead-effort', text: facts.effort, ...effortStyle(facts.effort) })
    }
    const ctxMeter = meters.find(m => m.key === 'context')
    const leadRow = (key: string, items: [number, Atom | Atom[]][], wrap = false) => rowOf(key, items, L, wrap)
    // The title wraps to two rows, the second cut with "…" when it is longer still.
    const titleWords = wrapWords(plainText(title ?? 'No task yet'), room)
    const titleLines = titleWords.length > 2 ? [titleWords[0] ?? '', clipTo(titleWords.slice(1).join(' '), room)] : titleWords
    const leadLines: RenderChildren[] = titleLines.map((line, i) => leadRow(i === 0 ? 'lead-title' : 'lead-title-2', [[L, A(line, { bold: true })]]))
    const pieces = projectPieces(facts, room - (taskBranch !== undefined ? 3 + cells(plainText(taskBranch)) + 4 : 0))
    const projectAtoms = [...pieceAtoms(pieces), ...(taskBranch !== undefined ? [dimAtom(pieces.some(p => p.text !== '') ? '  on ' : 'on '), A(plainText(taskBranch), { color: 'suggestion' })] : [])]
    if (projectAtoms.length > 0) leadLines.push(leadRow('lead-project', [[L, projectAtoms]]))
    // One row for what the lead duck is doing; the hint before there is a task.
    if (named === null) leadLines.push(leadRow('lead-hint', [[L, dimAtom(clipTo('Type /duckherd and what you want done.', room))]]))
    else if (isBusy) leadLines.push(leadRow('lead-now', [[L, [A('● ', { color: live }), dimAtom(clipTo(leadDoing, room - 2))]]]))
    else if (core.parkedSince !== undefined) {
      // Parked: the whole line wraps to at most two rows, "parked" in colour.
      const parked = wrapWords(`parked · cache cold since ${parkTime(core.parkedSince)} · next turn pays full price · e warm`, room)
      const rest = parked.length > 2 ? [parked[0] ?? '', clipTo(parked.slice(1).join(' '), room)] : parked
      rest.forEach((line, i) => leadLines.push(leadRow(i === 0 ? 'lead-now' : 'lead-now-2', [[L, i === 0 && line.startsWith('parked') ? [A('parked', { color: 'suggestion' }), dimAtom(line.slice(6))] : dimAtom(line)]])))
    }
    else leadLines.push(leadRow('lead-now', [[L, planDone ? [A('✓ done', { color: 'success' }), dimAtom(' · your turn')] : [dimAtom('● idle')]]]))
    // Which model helpers run on: only when it is not the lead duck's pick, or while m has the choices open (a click picks
    // one too). m moves through the choices.
    if (showModels) {
      const picks: Atom[] = HELPER_CHOICES.flatMap((c, i) => {
        const choose = async () => {
          await core.setHelperModel(c)
          await io.update.modelsOpen(() => false)
        }
        const name = c === 'auto' ? 'lead duck picks' : MODEL_NAMES[c]

        return [...(i > 0 ? [A(' ')] : []), P(`model-${c}`, name, () => void choose(), c === pick ? { bold: true, color: 'suggestion' } : { dim: true })]
      })
      leadLines.push(leadRow('lead-model-row', [[L, [dimAtom('helpers '), ...picks]]], true))
    } else if (pick !== 'auto') leadLines.push(leadRow('lead-model-row', [[L, [dimAtom('helpers run on '), A(MODEL_NAMES[pick], { color: 'suggestion' })]]]))
    // Trouble is one dim line under the lead duck, never coloured: the lead duck is the one that asks for the person.
    type Trouble = { mark?: Atom; text: string; tail?: Atom[] }
    const trouble: Trouble[] = []
    if (ctxMeter !== undefined && ctxMeter.pct >= NEAR_PCT) trouble.push({ text: ctxMeter.pct >= 100 ? 'Context is full · compact before the next turn' : `Context is nearly full, ${ctxMeter.pct}% used · compact before it fills mid-task` })
    for (const a of helpers.filter(h => h.status === 'running' && h.asking !== undefined)) trouble.push({ text: `${a.letter} is waiting for your OK: ${plainText(a.asking?.text ?? '').replace(/\s+/g, ' ')}` })
    for (const a of stoppedNewest) {
      const failed = failedStepOf(a)
      trouble.push({
        mark: A('✗ ', { color: 'error' }),
        text: `${a.letter} stopped after ${shortTime((a.endedAt ?? at) - a.startedAt)}${failed !== undefined ? ` · failed at: ${plainText(failed.text).replace(/\s+/g, ' ')}` : ''}`,
        tail: [dimAtom(' · '), P(`retry-${a.id}`, 'retry', () => core.retryHelper(a), { dim: true })],
      })
    }
    for (const a of helpers.filter(h => h.status === 'running' && h.asking === undefined)) {
      const check = core.stuckCheck(a.id)
      const quiet = quietOf(a, at)
      if (quiet < ASLEEP_MS && check?.askedAt === undefined && check?.isEscalated !== true) continue
      trouble.push({ text: `${a.letter} has been quiet for ${shortTime(quiet)}${check?.isEscalated === true ? ' · the lead duck is checking on it' : check?.askedAt !== undefined ? ' · the lead duck asked it where it is' : ''}` })
    }
    for (const c of core.clashes) trouble.push({ text: `${c} · the lead duck sorts it out` })
    trouble.slice(0, 4).forEach((t, i) => {
      const fixed = (t.mark?.w ?? 0) + (t.tail ?? []).reduce((n, a) => n + a.w, 0)
      leadLines.push(leadRow(`trouble-${i}`, [[L, [...(t.mark !== undefined ? [t.mark] : []), dimAtom(clipTo(t.text, room - fixed)), ...(t.tail ?? [])]]]))
    })

    const duckBlock = (key: string, view: DuckView) => duckOn(key, view)
    const superDuck = noArt ? undefined : duckBlock('super-duck-view', superView)
    const leadBlock = (
      <Box key="lead" flexDirection="row">
        {superDuck !== undefined ? (
          <Box key="super-duck" flexDirection="column" flexShrink={0} width={L}>
            {superDuck.node}
          </Box>
        ) : null}
        <Box key="lead-text" flexDirection="column" flexGrow={1} flexShrink={1}>
          {leadLines}
        </Box>
      </Box>
    )
    // The last unfinished task here, from another lead duck: one line under the duck.
    const resumeRow =
      named === null && core.resumable !== undefined && !core.resumeDismissed ? (
        <Box key="resume" flexDirection="row" columnGap={2}>
          <Box key="resume-t" flexDirection="row" flexGrow={1} flexShrink={1} overflow="hidden">
            <Box key="resume-l" flexShrink={0}>
              <Text dimColor>{'Last task  '}</Text>
            </Box>
            <Box key="resume-n" flexShrink={1}>
              <Text wrap="truncate-end">{plainText(core.resumable.task)}</Text>
            </Box>
            <Box key="resume-c" flexShrink={0}>
              <Text dimColor>{` · ${core.resumable.steps.filter(p => p.state === 'done').length} of ${core.resumable.steps.length}`}</Text>
            </Box>
          </Box>
          <Button key="resume-go" label="Continue" variant="primary" onPress={() => void core.resume()} />
          <Button
            key="resume-no"
            plain
            label="New task"
            onPress={() => {
              core.dismissResume()
              io.invalidate()
            }}
          />
        </Box>
      ) : undefined
    const leadBox = boxed('lead-box', { title: [A('lead', { color: LEAD_TINT })], facts: pieceAtoms(leadModel) }, [leadBlock, resumeRow])

    // ---- the plan: its bar, then the steps
    const toneOf = (p: { state: PlanStep['state']; who: string }) => (p.state === 'done' ? DONE_RAIL : p.state === 'doing' ? (isYours(p) ? 'warning' : PLAN_TINT) : 'dim')
    // The bar: one line segment per step, two spaces between: done a heavy line in the success colour, under way a heavy line in
    // the plan tint with one bright cell sweeping along it (a cell per frame, its neighbours softly lit; still when calm),
    // to do a thin dim line. The count (done steps, the same as the fill) and the time since the herd got going sit on the
    // box's edge.
    const planN = shownSteps.length
    const planTime = busySince === undefined ? '' : planClock(at - busySince)
    const GAP = 2
    const minMeter = (g: number) => planN * (g + 1) - g
    const planMeter = (w: number): Atom[] => {
      const frame = isCalm ? 0 : Math.floor(at / 140)
      const doingAt = shownSteps.findIndex(p => p.state === 'doing')
      const gap = w >= minMeter(GAP) ? GAP : 1 // a plan too long for two-space gaps keeps one
      const room = w - gap * (planN - 1)
      const out: Atom[] = []
      shownSteps.forEach((p, i) => {
        const cells = Math.floor(((i + 1) * room) / planN) - Math.floor((i * room) / planN)
        if (i > 0) out.push(A(' '.repeat(gap)))
        if (cells <= 0) return
        if (p.state === 'done') out.push(A('━'.repeat(cells), { color: 'success' }))
        else if (p.state === 'doing' && i === doingAt) {
          const yours = isYours(p)
          const head = isCalm ? -1 : (frame % (cells + 3)) - 1
          for (let k = 0; k < cells; k++) {
            const d = Math.abs(k - head)
            out.push(A('━', yours ? (d === 0 ? { color: 'warning', bold: true } : { color: 'warning' }) : { color: d === 0 ? mixHex(PLAN_TINT, '#ffffff', 0.85) : d === 1 ? mixHex(PLAN_TINT, '#ffffff', 0.4) : PLAN_TINT }))
          }
        } else if (p.state === 'doing') out.push(A('━'.repeat(cells), { color: isYours(p) ? 'warning' : PLAN_TINT }))
        else out.push(A('─'.repeat(cells), p.isNew ? { color: PLAN_TINT } : { dim: true }))
      })

      return out
    }
    const ticked = planN > 0 && doneShown === planN
    const planFacts: Atom[] = planN > 0 ? [A(String(doneShown), { bold: true, color: ticked ? 'success' : PLAN_TINT }), dimAtom(` of ${planN}${planTime !== '' ? ` · ${planTime}` : ''}`)] : []
    // The bar goes on the box's top edge between the title and the count; a plan too long for even a cell a step there
    // keeps it as a row inside the box.
    const planMid = planN > 0 ? { min: minMeter(1), draw: planMeter, fallback: rowOf('plan-bar', [[0, planMeter(IN_W)]]) } : undefined
    const added = shownSteps.filter(p => p.isNew).length

    // A helper's duck: what it is doing now and how it is getting on. A helper that finished well keeps its duck through
    // its few seconds under the step, a moment cheering, then standing.
    const duckOf = (a: AgentView) => {
      const isRunning = a.status === 'running'
      const lastStep = a.steps[a.steps.length - 1]
      const ended = a.endedAt !== undefined && !isRunning ? { ok: a.status === 'done', ms: at - a.endedAt } : undefined
      const failed = isRunning ? failedStepOf(a) : undefined
      const failedMs = failed?.endedAt !== undefined ? at - failed.endedAt : undefined
      const noteMs = a.told !== undefined ? at - a.told.at : undefined
      const scene: DuckScene = {
        at,
        bird: /haiku/i.test(a.model ?? '') ? 'duckling' : /opus/i.test(a.model ?? '') ? 'drake' : 'duck',
        action: lastStep !== undefined ? actionOfStep(lastStep.tool, lastStep.text) : actionOfKind(helperKind(`${a.description} ${a.why ?? ''}`)),
        seed: a.id,
        color: a.color,
        ...core.lookOf(a.color, a.letter, a.model),
        quietMs: quietOf(a, at),
        ...(noteMs !== undefined ? { noteMs } : {}),
        ...(ended !== undefined ? { ended } : {}),
        ...(failedMs !== undefined ? { failedMs } : {}),
        isAsking: isRunning && a.asking !== undefined,
        isCalm,
        isMoving: true,
        ...(/opus/i.test(a.model ?? '') ? { isOpus: true } : {}),
        ...(isRunning && core.stuckCheck(a.id)?.isEscalated === true ? { stuck: 'told' as const } : isRunning && core.stuckCheck(a.id)?.askedAt !== undefined ? { stuck: 'asked' as const } : {}),
      }

      return { scene, failed, failedMs }
    }
    // The helper stopped when the person says so a second time (x asks once first): the way the lead duck would, TaskStop,
    // else the lead duck is asked to.
    const stopHelper = async (a: AgentView) => {
      void io.update.stopAsk(() => null)
      const ran = await io.toolCall({ tool: 'TaskStop', task_id: a.id }).catch(() => undefined)
      if (ran !== undefined && ran.deny === undefined && ran.isError !== true) {
        core.toast(`Stopped helper ${helperTag(a)}`)
        return
      }
      core.relay(`Stop helper ${a.letter} now with TaskStop (task_id: "${a.id}"), then tell me briefly what it had done.`, { asPerson: true })
      core.toast(`The lead duck is stopping helper ${helperTag(a)}`)
    }
    // One helper, three rows beside its duck, each said once: its full name, model and time; what it is on (or, once done, its
    // result); what it changed and whether its tests passed. Opened, its own box under them.
    const helperBlock = (a: AgentView) => {
      if (a.status === 'running') void core.readHelperTokens(a.id, true)
      else if (a.tokens === undefined) void core.readHelperTokens(a.id)
      const isRunning = a.status === 'running'
      const model = a.model ? modelOf(a.model) : null
      const lastStep = a.steps[a.steps.length - 1]
      const { scene, failed, failedMs } = duckOf(a)
      const { quietMs = 0, isAsking = false } = scene
      const isDozing = isRunning && quietMs >= ASLEEP_MS && !isAsking
      const isSelected = chosen === a.id
      const isPicked = pickedId === a.id
      const key = `helper-${a.id}`
      const toggle = () => void io.update.selected(cur => (cur === a.id ? null : a.id))
      const base = textBase
      const roomText = END - base + 1
      // What it changed and whether its tests passed: "2 files +48 −3 · tests pass".
      const files = a.files ?? []
      const changed: Atom[] = files.length > 0 ? [dimAtom(`${files.length} file${files.length === 1 ? '' : 's'} `), A(`+${files.reduce((n, f) => n + f.added, 0)}`, { color: 'success' }), dimAtom(' '), A(`−${files.reduce((n, f) => n + f.removed, 0)}`, { color: 'error' })] : isRunning ? [] : [dimAtom('no files changed')]
      const tested: Atom[] = a.testsSeen === 'passed' ? [dimAtom(`${changed.length > 0 ? ' · ' : ''}tests pass`)] : []
      const doubted: Atom[] = a.claimDoubt !== undefined ? [dimAtom(`${changed.length + tested.length > 0 ? ' · ' : ''}⚠ it ${plainText(a.claimDoubt)}`)] : []
      const resultText = plainText(a.result ?? a.digest?.summary ?? '').replace(/\s+/g, ' ').trim()
      const second: [number, Atom | Atom[]][] = isRunning
        ? [
            [
              base,
              [
                A('› ', { color: live }),
                dimAtom(
                  clipTo(
                    a.background !== undefined
                      ? `waiting on its background work, since ${sinceText(at - a.background)}`
                      : failed !== undefined && failedMs !== undefined && failedMs < FLINCH_MS * 6
                        ? `that failed: ${plainText(failed.text).replace(/\s+/g, ' ')}`
                        : a.told !== undefined && at - a.told.at < NOTE_MS * 3
                          ? `got your note: "${plainText(a.told.text).replace(/\s+/g, ' ')}"`
                          : plainText(lastStep?.text ?? 'getting started').replace(/\s+/g, ' '),
                    roomText - 2,
                  ),
                ),
              ],
            ],
          ]
        : [[base, [A('✓ ', { color: 'success' }), A(clipTo(resultText === '' ? 'Finished without a report.' : resultText, roomText - 2))]]]
      const actions: Atom[] = isRunning && isDozing ? [P(`nudge-${a.id}`, 'nudge', () => void core.nudge(a), { dim: true })] : []
      const third: [number, Atom | Atom[]][] = [[base, fitAtoms([...changed, ...tested, ...doubted], roomText - (actions.length > 0 ? 8 : 0))], ...(actions.length > 0 ? [right(END, actions)] : [])]
      const lines = [
        rowOf(
          `${key}-l1`,
          [
            [base, [P(`name-${a.id}`, a.letter, toggle, { bold: true, color: a.color, ...(isSelected || isPicked ? { underline: true } : {}) }), ...(model ? [dimAtom(' · '), A(model.name, { color: model.color })] : [])]],
            right(END, dimAtom(shortTime((a.endedAt ?? at) - a.startedAt))),
          ],
          base,
        ),
        rowOf(`${key}-l2`, second, base),
        rowOf(`${key}-l3`, third, base),
      ]
      // Opened by a press on its name or `o`: its own box in its colour, under its text, so it can never run into the next step.
      const effortAtoms = a.effort !== undefined ? pieceAtoms([{ key: 'e', text: a.effort, ...effortStyle(a.effort) }]) : []
      const detailFacts: Atom[] = [...(isRunning ? [] : [dimAtom(`${a.status === 'done' ? 'finished' : 'stopped'}${a.endedAt !== undefined ? ` ${sinceText(at - a.endedAt)}` : ''}`)]), ...(a.effort !== undefined ? [...(isRunning ? [] : [dimAtom(' · ')]), ...effortAtoms] : []), ...(a.tokens !== undefined ? [dimAtom(`${a.effort !== undefined || !isRunning ? ' · ' : ''}${tokensText(a.tokens)}`)] : [])]
      const asked = stopping === `helper:${a.id}`
      const detail = isSelected ? (
        <Box key={`detail-${a.id}`} flexDirection="column" marginTop={0}>
          {boxed(
            `detail-box-${a.id}`,
            { title: [A(a.letter.toLowerCase(), { color: a.color, bold: true })], facts: detailFacts, color: a.color },
            <Box key={`detail-body-${a.id}`} flexDirection="column">
              {model && a.why !== undefined && (
                <Box key={`why-${a.id}`} flexDirection="row">
                  <Box key={`why-l-${a.id}`} flexShrink={0} flexDirection="row">
                    <Text dimColor>why </Text>
                    <Text color={model.color}>{model.name}</Text>
                    <Text dimColor>{': '}</Text>
                  </Box>
                  <Box key={`why-t-${a.id}`} flexShrink={1}>
                    <Text>{plainText(a.why)}</Text>
                  </Box>
                </Box>
              )}

              {a.status !== 'running' && (
                <Box key={`short-${a.id}`} flexDirection="column">
                  <Text dimColor>In short</Text>
                  <Text>{plainText(a.digest?.summary ?? a.result ?? 'It finished without a report.')}</Text>
                  {a.digest === undefined && core.isDigesting(a.id) && <Text dimColor>Making the report easy to read…</Text>}
                  {a.testsSeen === 'passed' && (
                    <Box key={`tests-${a.id}`} flexDirection="row">
                      <Text color="success">✓ </Text>
                      <Text>Its tests were seen passing</Text>
                    </Box>
                  )}
                  {(a.files ?? []).length > 0 && (
                    <Box key={`files-${a.id}`} flexDirection="row" flexWrap="wrap">
                      <Text dimColor>{'Changed  '}</Text>
                      {(a.files ?? []).slice(0, 4).map((f, i) => (
                        <Box key={`file-${a.id}-${i}`} flexDirection="row" flexShrink={0}>
                          <Text>{`${plainText(f.path).replace(`${core.root}/`, '')} `}</Text>
                          {f.added > 0 && <Text color="success">{`+${f.added}`}</Text>}
                          {f.removed > 0 && <Text color="error">{` −${f.removed}`}</Text>}
                          {i < Math.min(4, (a.files ?? []).length) - 1 && <Text dimColor>{' · '}</Text>}
                        </Box>
                      ))}
                      {(a.files ?? []).length > 4 && <Text dimColor>{` · ${(a.files ?? []).length - 4} more`}</Text>}
                    </Box>
                  )}
                  {a.claimDoubt !== undefined && <Text dimColor>{`⚠ It ${plainText(a.claimDoubt)} · the lead duck knows`}</Text>}
                </Box>
              )}

              {a.digest !== undefined && a.digest.checks.length > 0 && (
                <Box key={`checks-${a.id}`} flexDirection="column">
                  <Text dimColor>What it checked</Text>
                  <Box key={`checks-flow-${a.id}`} flexDirection="row" flexWrap="wrap" columnGap={3}>
                    {a.digest.checks.map((c, i) => (
                      <Box key={`check-${a.id}-${i}`} flexDirection="row" columnGap={1} flexShrink={0}>
                        {c.result === 'pass' ? <Text color="success">✓</Text> : c.result === 'fail' ? <Text color="error">✗</Text> : <Text dimColor>·</Text>}
                        <Text>{plainText(c.what)}</Text>
                      </Box>
                    ))}
                  </Box>
                </Box>
              )}

              {a.digest !== undefined && a.digest.findings.length > 0 && (
                <Box key={`found-${a.id}`} flexDirection="column">
                  <Text dimColor>What it found · most serious first</Text>
                  {a.digest.findings.map((f, i) => (
                    <Box key={`find-${a.id}-${i}`} flexDirection="row" columnGap={1}>
                      <Box key={`find-l-${a.id}-${i}`} width={10} flexShrink={0}>
                        <Text color={LEVEL_LABELS[f.level].color}>{LEVEL_LABELS[f.level].label}</Text>
                      </Box>
                      <Box key={`find-t-${a.id}-${i}`} flexDirection="column" flexGrow={1} flexShrink={1}>
                        <Text>{plainText(f.text)}</Text>
                        {f.where !== undefined && <Text dimColor>{plainText(f.where)}</Text>}
                      </Box>
                    </Box>
                  ))}
                </Box>
              )}

              {a.digest?.next !== undefined && (
                <Box key={`next-${a.id}`} flexDirection="column">
                  <Text dimColor>Suggested next step</Text>
                  <Text>{plainText(a.digest.next)}</Text>
                </Box>
              )}

              {a.status !== 'running' && (
                <Box key={`more-${a.id}`} flexDirection="row" columnGap={2} flexWrap="wrap">
                  {a.status === 'failed' && <Button key={`retry-card-${a.id}`} plain label="Retry" onPress={() => core.retryHelper(a)} />}
                  <Button key={`ask-${a.id}`} plain label="Ask about it" onPress={() => void io.fill({ text: `About helper ${helperTag(a)}: ` })} />
                  {a.report && (
                    <Button
                      key={`report-btn-${a.id}`}
                      plain
                      label={openReport === a.id ? 'Hide the full report' : 'Full report'}
                      onPress={() => void io.update.reportOpen(cur => (cur === a.id ? null : a.id))}
                    />
                  )}
                  {a.steps.length > 0 && (
                    <Button
                      key={`steps-btn-${a.id}`}
                      plain
                      label={openSteps === a.id ? 'Hide the steps' : `Steps (${a.steps.length})`}
                      onPress={() => void io.update.stepsOpen(cur => (cur === a.id ? null : a.id))}
                    />
                  )}
                </Box>
              )}

              {a.status === 'running' && a.report && (
                <Button key={`report-btn-${a.id}`} plain label={openReport === a.id ? 'Hide the full report' : 'Full report'} onPress={() => void io.update.reportOpen(cur => (cur === a.id ? null : a.id))} />
              )}

              {a.report && openReport === a.id && (
                <Box key={`report-box-${a.id}`} flexDirection="column" marginTop={1}>
                  <Text dimColor>Full report, as the helper wrote it</Text>
                  <ui.Markdown key={`report-${a.id}`} text={a.report} />
                </Box>
              )}

              {(a.status === 'running' || openSteps === a.id) && (
                <Box key={`steps-box-${a.id}`} flexDirection="column">
                  {a.status !== 'running' && <Text dimColor>{`Steps · ${a.steps.length}`}</Text>}
                  {a.steps.length === 0 && <Text dimColor>No steps yet.</Text>}
                  {(a.status === 'running' ? a.steps.slice(-5) : a.steps).map(st => (
                    <Box key={`step-${a.id}-${st.id}`} flexDirection="row" columnGap={1}>
                      <Box key={`step-c-${a.id}-${st.id}`} flexShrink={0}>
                        <Text dimColor>{clock(st.at - a.startedAt).padStart(4)}</Text>
                      </Box>
                      <Box key={`step-m-${a.id}-${st.id}`} flexShrink={0}>
                        {st.state === 'done' ? <Text color="success">✓</Text> : st.state === 'running' ? <Text color="warning">●</Text> : st.state === 'refused' ? <Text dimColor>⊘</Text> : <Text color="error">✗</Text>}
                      </Box>
                      <Box key={`step-t-${a.id}-${st.id}`} flexGrow={1} flexShrink={1}>
                        <Text wrap="truncate-end" dimColor={st.state === 'refused'}>{st.state === 'refused' ? `${st.text} · not allowed` : st.text}</Text>
                      </Box>
                    </Box>
                  ))}
                </Box>
              )}
              {/* The keys, not buttons: a running helper can be told, watched or stopped (x asks once first). */}
              <Box key={`keys-${a.id}`} flexDirection="row" marginTop={1}>
                {asked ? (
                  <Box key={`ask-stop-${a.id}`} flexDirection="row">
                    <Text color="error">{`stop ${a.letter}?`}</Text>
                    <Text dimColor>{'  x stops it  o keeps it'}</Text>
                  </Box>
                ) : (
                  <Text key={`hint-${a.id}`} dimColor wrap="truncate-end">{isRunning ? 't tell  w watch  x stop  o close' : 'w watch  o close'}</Text>
                )}
              </Box>
            </Box>,
            IN_W,
          )}
        </Box>
      ) : null
      const duck = noArt ? undefined : duckBlock(`helper-duck-view-${a.id}`, { what: 'helper', scene, isQuiet: scene.quietMs !== undefined && scene.quietMs > 0 } as DuckView)

      return (
        <Box key={key} flexDirection="column">
          <Box key={`${key}-top`} flexDirection="row">
            <Box key={`${key}-pad`} flexShrink={0} width={noArt ? TITLE : HIND} />
            {duck !== undefined ? (
              <Box key={`${key}-duck`} flexDirection="column" flexShrink={0} width={helperCols + 1}>
                {duck.node}
              </Box>
            ) : null}
            <Box key={`${key}-text`} flexDirection="column" flexGrow={1} flexShrink={1}>
              {lines}
            </Box>
          </Box>
          {detail}
        </Box>
      )
    }
    const helperStack = (key: string, list: AgentView[], tone: string) =>
      list.flatMap((a, i) => [...(i > 0 ? [blankRow(`${key}-gap-${i}`)] : []), helperBlock(a)])

    // What helpers did on a step that is done: who finished it.
    const byOf = (text: string) => {
      const list = helpers.filter(a => a.status === 'done' && core.stepOf(a.id) === text)

      return [...list].sort((x, y) => (y.endedAt ?? 0) - (x.endedAt ?? 0))[0]
    }
    // A done step is one row: its mark, its text cut with "…" (never wrapped), the helper's name in its colour flush right.
    const doneRow = (key: string, p: PlanStep): RenderChildren => {
      const last = byOf(p.text)
      const who = last !== undefined ? A(last.letter, { color: last.color }) : undefined

      return rowOf(key, [[MARK, A('✓', { color: 'success' })], [TITLE, A(clipTo(plainText(p.text).replace(/\s+/g, ' '), IN_W - TITLE - (who !== undefined ? who.w + 1 : 0)), { dim: true })], ...(who !== undefined ? [right(END, who)] : [])])
    }
    // A step: ✓ done as one row each, together; ◆ under way with its helpers; ◇ to do (those packed together). The person's
    // own steps are amber, and only theirs.
    const stepGroups = (list: typeof shownSteps, keyOf: (i: number) => string, byIndex: Map<number, AgentView[]>, dimmed: boolean): RenderChildren[][] => {
      const groups: RenderChildren[][] = []
      const done = list.map((p, i) => ({ p, i })).filter(x => x.p.state === 'done')
      if (done.length > 0) groups.push(done.map(x => doneRow(`${keyOf(x.i)}-done`, x.p)))
      let todo: RenderChildren[] | null = null
      list.forEach((p, i) => {
        if (p.state === 'done') return
        const key = keyOf(i)
        const mine = isYours(p)
        const tone = dimmed ? 'dim' : toneOf(p)
        const who = p.who.startsWith('handoff:') ? `handoff to ${p.who.slice(8).trim()}` : ''
        const side: Atom | undefined = p.state === 'todo' && p.isNew ? dimAtom('new') : mine ? A('yours', { color: 'warning' }) : who !== '' ? dimAtom(who) : undefined
        const roomOf = IN_W - TITLE - (side !== undefined ? side.w + 1 : 0)
        if (p.state === 'todo') {
          const rowsOf = stepRows(key, p.isNew ? A('+', { color: PLAN_TINT }) : A('◇', mine ? { color: 'warning' } : { dim: true }), p.text, mine || p.isNew ? {} : { dim: true }, roomOf, side !== undefined ? [right(END, side)] : [])
          if (todo === null) groups.push((todo = []))
          todo.push(...rowsOf)

          return
        }
        todo = null
        const rows: RenderChildren[] = stepRows(key, A('◆', tone === 'dim' ? { dim: true } : { color: tone }), p.text, dimmed ? { dim: true } : { bold: true }, roomOf, side !== undefined ? [right(END, side)] : [])
        if (p.note !== undefined) rows.push(rowOf(`${key}-note`, [[TITLE, dimAtom(clipTo(plainText(p.note), IN_W - TITLE))]]))
        rows.push(...helperStack(key, byIndex.get(i) ?? [], tone))
        groups.push(rows)
      })

      return groups
    }
    const withGaps = (key: string, groups: RenderChildren[][]) => groups.flatMap((g, i) => [...(i > 0 ? [blankRow(`${key}-gap-${i}`)] : []), ...g])

    // The plan folded away: "earlier: <task> · N of M done", below the new plan, with what is left of it (a helper
    // still running, a step for the person) shown as the plan shows it, dimmed.
    const leftover = earlierSteps.map((p, i) => ({ p: { ...p, state: (placedEarlier.get(i)?.length ?? 0) > 0 ? ('doing' as const) : p.state, isNew: false }, i })).filter(x => x.p.state !== 'done' && ((placedEarlier.get(x.i)?.length ?? 0) > 0 || isYours(x.p)))
    const earlierBlock: RenderChildren[] =
      earlier === undefined
        ? []
        : (() => {
            const total = earlierSteps.length
            const was = earlierSteps.filter(p => p.state === 'done').length
            const stillRunning = leftover.reduce((n, x) => n + (placedEarlier.get(x.i)?.length ?? 0), 0)
            const head = `${leftover.length > 0 ? '▾' : '▸'} earlier: ${clipText(plainText(earlier.task), 40)} · ${was} of ${total} done${stillRunning > 0 ? ` · ${stillRunning} still running` : ''}`
            const ago = sinceText(at - earlier.at)

            return [
              rowOf('earlier', [[0, dimAtom(clipTo(head, IN_W - cells(ago) - 1))], right(END, dimAtom(ago))]),
              ...(leftover.length > 0
                ? withGaps(
                    'earlier-left',
                    stepGroups(
                      leftover.map(x => x.p),
                      i => `earlier-step-${leftover[i]?.i ?? i}`,
                      new Map(leftover.map((x, i) => [i, placedEarlier.get(x.i) ?? []])),
                      true,
                    ),
                  )
                : []),
            ]
          })()

    // The PR offer once the plan is done on a branch: the p key, inside the plan box, no button of its own to find.
    const canPr = planDone && branch !== undefined && !/^(main|master|develop|trunk)$/.test(branch)
    const openPrNow = () =>
      void io.submit({
        text: `Open a PR for the branch ${branch}. Have a helper run the project's checks, then write the PR's title and description from this task's plan and the helpers' reports: what it does and why, plainly, and how it was tested. Show me the title and description, and wait for me to say push before you push or open anything.`,
        asUser: true,
      })
    const openPr = canPr ? (
      <Box key="open-pr" flexDirection="column">
        <Button key="open-pr-btn" plain label="open a PR" onPress={openPrNow}>
          <Text color={PLAN_TINT} bold>p</Text>
          <Text>{' open a PR'}</Text>
          <Text dimColor>{' · runs the checks and'}</Text>
        </Button>
        <Text key="open-pr-t" dimColor wrap="truncate-end">{'  writes it up; nothing is pushed yet'}</Text>
      </Box>
    ) : undefined
    const queueRows =
      lined.length > 0
        ? [
            blankRow('queue-gap'),
            rowOf('queue-head', [[0, dimAtom('next up')], [8, dimAtom(String(lined.length))]]),
            ...lined.map((q, i) =>
              rowOf(`queue-${i}`, [
                [TITLE, dimAtom(clipTo(`${i + 1}. ${q}`, IN_W - TITLE - 6))],
                right(END, P(`queue-drop-${i}`, 'drop', () => void io.update.queue(list => list.filter((_, k) => k !== i)), { dim: true })),
              ]),
            ),
          ]
        : []

    // ---- the keys, on hidden buttons, as the tabs' number keys are
    // t tells a helper at work: the one acted on, else the first.
    const tellTarget = target?.status === 'running' ? target : order.find(a => a.status === 'running')
    const tellNow = () => tellTarget !== undefined && void io.fill({ text: `/duckherd helper ${tellTarget.letter} ` })
    const watchNow = () => target !== undefined && void core.watchHelper(target).then(r => (r === 'report' ? Promise.all([io.update.selected(() => target.id), io.update.reportOpen(() => target.id)]) : undefined))
    const retryNow = () => retryFirst !== undefined && core.retryHelper(retryFirst)
    const move = (to: string | undefined) => {
      void io.update.stopAsk(() => null)
      if (to !== undefined) void io.update.picked(() => to)
    }
    const nextHelper = () => move(order[Math.min(order.length - 1, order.findIndex(a => a.id === (pickedId ?? chosen)) + 1)]?.id)
    const prevHelper = () => move(order.findIndex(a => a.id === (pickedId ?? chosen)) <= 0 ? order[0]?.id : order[order.findIndex(a => a.id === (pickedId ?? chosen)) - 1]?.id)
    // o opens (and closes) the helper acted on, in its own box under its step.
    const openNow = () => {
      void io.update.stopAsk(() => null)
      if (target !== undefined) void io.update.selected(cur => (cur === target.id ? null : target.id))
    }
    // x stops the running helper acted on, after one yes: the first x opens it and asks, the second stops it.
    const stopTarget = target?.status === 'running' ? target : undefined
    const stopNow = () => {
      if (stopTarget === undefined) return
      if (stopping === `helper:${stopTarget.id}`) void stopHelper(stopTarget)
      else {
        void io.update.selected(() => stopTarget.id)
        void io.update.stopAsk(() => `helper:${stopTarget.id}`)
      }
    }
    // m opens the models helpers run on (a click picks one); pressed again it moves to the next, the lead duck's pick (auto) last,
    // which folds them away.
    const nextModel = async () => {
      if (!showModels) return void (await io.update.modelsOpen(() => true))
      const next = HELPER_CHOICES[(HELPER_CHOICES.indexOf(pick) + 1) % HELPER_CHOICES.length] ?? 'auto'
      await core.setHelperModel(next)
      await io.update.modelsOpen(() => next !== 'auto')
    }
    const hidden = (
      <Box key="agent-keys" display="none">
        <Button key="helper-next" label="Next helper" hotkey="j" onPress={keyed(nextHelper)} />
        <Button key="helper-prev" label="Previous helper" hotkey="k" onPress={keyed(prevHelper)} />
        <Button key="helper-open" label="Open helper" hotkey="o" onPress={keyed(openNow)} />
        <Button key="helper-tell" label="Tell helper" hotkey="t" onPress={keyed(tellNow)} />
        <Button key="helper-watch" label="Watch helper" hotkey="w" onPress={keyed(watchNow)} />
        <Button key="helper-stop" label="Stop helper" hotkey="x" onPress={keyed(stopNow)} />
        <Button key="helper-model" label="Helper model" hotkey="m" onPress={keyed(() => void nextModel())} />
        {retryFirst !== undefined && <Button key="helper-retry" label="Retry helper" hotkey="r" onPress={keyed(retryNow)} />}
        {canPr && <Button key="open-pr-key" label="Open PR" hotkey="p" onPress={keyed(openPrNow)} />}
        <Button key="keep-warm-key" label="Keep warm" hotkey="e" onPress={keyed(core.toggleKeepWarm)} />
      </Box>
    )
    agentHints = `j k pick   o open   t tell   w watch${stopTarget !== undefined ? '   x stop' : ''}${canPr ? '   p pr' : ''}${retryFirst !== undefined ? '   r retry' : ''}   m model`
    // The keep-warm switch ends the keys line: grey while off (the default), a green ● while pinging is on.
    const warm = core.keepWarm()
    awakeHint = (
      <Button key="keep-warm" plain label="e warm" onPress={core.toggleKeepWarm}>
        <Text key="keep-warm-t" {...(warm === 'off' ? { dimColor: true } : {})}>{'e warm'}</Text>
        {warm !== 'off' && <Text key="keep-warm-dot" color="success">{' ●'}</Text>}
      </Button>
    )

    // ---- the compact offer and what follows it, each a block of rows held together by a ▎ edge in its tone: the ctx
    // meter's while offered (amber filling, red nearly full), violet while compacting, green once compacted or handed off.
    // A fill bar draws the window: the head compacting keeps (green, or the given tint), the rest of what's used in
    // the tone (what it frees), free space dim.
    const ctxTokens = facts.usage?.context.tokens ?? core.contextTokens
    const ctxWindow = facts.usage?.context.window ?? 0
    // The estimate: the share this session's last compaction kept, else a rough guess; always marked "~".
    const keepShare = core.compactRatio ?? COMPACT_GUESS
    const keepTokens = Math.round(ctxTokens * keepShare)
    const fillBar = (key: string, used: number, keep: number, tone: string, keepTint = 'success') => {
      if (ctxWindow <= 0) return []
      const usedCells = Math.min(FILL_CELLS, Math.round((used / ctxWindow) * FILL_CELLS))
      const keepCells = Math.min(FILL_CELLS, Math.max(1, Math.round((keep / ctxWindow) * FILL_CELLS)))

      return [
        <Text key={`${key}-keep`} color={keepTint}>{'━'.repeat(keepCells)}</Text>,
        <Text key={`${key}-free`} color={tone}>{'━'.repeat(Math.max(0, usedCells - keepCells))}</Text>,
        <Text key={`${key}-room`} dimColor>{'─'.repeat(FILL_CELLS - Math.max(usedCells, keepCells))}</Text>,
      ]
    }
    // One row of a block: the edge, its text cut short when narrow, its actions flush right.
    const blockRow = (key: string, tone: string, left: RenderChildren[], right: RenderChildren[] = []) => (
      <Box key={key} flexDirection="row" columnGap={3}>
        <Box key={`${key}-t`} flexDirection="row" flexGrow={1} flexShrink={1} overflow="hidden">
          <Text key={`${key}-edge`} color={tone}>▎ </Text>
          {left}
        </Box>
        {right}
      </Box>
    )
    // A block's headline, its words padded so the bars line up.
    const headline = (key: string, text: string, tone: string) => <Text key={key} color={tone} bold>{text.padEnd(20)}</Text>
    // An action as a key and a word: the main one with a bold violet key and a bold word, the other dim.
    const action = (key: string, label: string, letter: string, onPress: () => void, isMain: boolean) =>
      isMain ? (
        <Button key={key} plain label={label} onPress={onPress}>
          <Text color={USAGE_TINT} bold>{letter}</Text>
          <Text bold>{` ${label}`}</Text>
        </Button>
      ) : (
        <Button key={key} plain dimColor label={label} onPress={onPress}>
          <Text dimColor>{`${letter} ${label}`}</Text>
        </Button>
      )
    const close = (key: string, onPress: () => void) => (
      <Button
        key={key}
        plain
        dimColor
        label="×"
        onPress={() => {
          onPress()
          io.invalidate()
        }}
      />
    )
    // The keys on hidden buttons, as the tabs' number keys are: there only while their block shows.
    const hiddenKeys = (key: string, keys: { label: string; hotkey: string; onPress: () => void }[]) => (
      <Box key={key} display="none">
        {keys.map(k => (
          <Button key={`${key}-${k.hotkey}`} label={k.label} hotkey={k.hotkey} onPress={keyed(k.onPress)} />
        ))}
      </Box>
    )
    const compactNow = () => void core.compactLead(title ?? '')
    const handOff = () => void core.writeHandoff()
    const hasHandoffNote = core.handoffNote !== undefined && !core.handoffNoteHidden
    // Offered once the plan is done and the lead duck rests, as the ctx meter turns high (75% used); not while the
    // handoff note stands in for it.
    const isOffered = planDone && core.leadSince === undefined && ctxMeter !== undefined && meterTone(ctxMeter.pct) !== 'low' && ctxTokens > 0 && core.compactHiddenFor !== (title ?? '') && !hasHandoffNote
    const offerTone = meterTone(ctxMeter?.pct ?? 0) === 'near' ? 'error' : 'warning'
    // Why now, in a few words: nearly full, the cache gone cold (the next turn pays for it all), else the cost of
    // each turn and what compacting saves.
    const saving = Math.round(1 / keepShare)
    const reason =
      meterTone(ctxMeter?.pct ?? 0) === 'near'
        ? [<Text key="why-left" color="error" bold>{`${Math.max(0, 100 - (ctxMeter?.pct ?? 0))}% left`}</Text>, <Text key="why-t" dimColor>{' · compact before it fills mid-task'}</Text>]
        : facts.cacheLeft !== undefined && facts.cacheLeft <= 0
          ? [<Text key="why-cold" color={BAND_COLORS.cold} bold>cache cold</Text>, <Text key="why-t" dimColor>{` · next turn pays full price for ${kTokens(ctxTokens)}`}</Text>]
          : [<Text key="why-t" dimColor>{`every turn re-reads all ${kTokens(ctxTokens)}`}</Text>, ...(saving >= 2 ? [<Text key="why-sep" dimColor>{' · '}</Text>, <Text key="why-gain">{`~${saving}× less after`}</Text>] : [])]
    const compactBlock = core.isCompacting
      ? [
          blockRow('compact-busy', USAGE_TINT, [
            headline('compact-busy-h', '◐ compacting', USAGE_TINT),
            ...fillBar('compact-busy-bar', ctxTokens, keepTokens, USAGE_TINT, USAGE_TINT),
            <Text key="compact-busy-gap">{'  '}</Text>,
            <Text key="compact-busy-from" color={USAGE_TINT} bold>{kTokens(ctxTokens)}</Text>,
            <Text key="compact-busy-to" dimColor>{' → …'}</Text>,
          ]),
          blockRow('compact-busy-why', USAGE_TINT, [<Text key="compact-busy-t" dimColor>haiku is writing the summary, with the task and its plan</Text>]),
        ]
      : isOffered
        ? [
            blockRow('compact-offer', offerTone, [
              headline('compact-h', meterTone(ctxMeter?.pct ?? 0) === 'near' ? 'context nearly full' : 'context filling', offerTone),
              ...fillBar('compact-bar', ctxTokens, keepTokens, offerTone),
              <Text key="compact-gap">{'  '}</Text>,
              <Text key="compact-from" color={offerTone} bold>{kTokens(ctxTokens)}</Text>,
              <Text key="compact-arrow" dimColor>{' → '}</Text>,
              <Text key="compact-to" color="success" bold>{`~${kTokens(keepTokens)}`}</Text>,
            ]),
            blockRow('compact-why', offerTone, reason, [
              action('compact-go', 'compact', 'c', compactNow, true),
              action('handoff-go', core.isHandingOff ? 'writing…' : 'hand off', 'h', handOff, false),
              close('compact-hide', () => core.hideCompactOffer(title ?? '')),
            ]),
            hiddenKeys('compact-keys', [
              { label: 'Compact', hotkey: 'c', onPress: compactNow },
              { label: 'Hand off', hotkey: 'h', onPress: handOff },
            ]),
          ]
        : planDone && core.leadSince === undefined && core.compacted !== undefined && core.compacted.task === (title ?? '')
          ? [
              blockRow(
                'compacted',
                'success',
                [
                  headline('compacted-h', '✓ compacted', 'success'),
                  ...(core.compacted.to !== undefined ? fillBar('compacted-bar', core.compacted.to, core.compacted.to, 'success') : []),
                  <Text key="compacted-gap">{'  '}</Text>,
                  <Text key="compacted-from" dimColor>{kTokens(core.compacted.from)}</Text>,
                  ...(core.compacted.to !== undefined
                    ? [
                        <Text key="compacted-arrow" dimColor>{' → '}</Text>,
                        <Text key="compacted-to" color="success" bold>{kTokens(core.compacted.to)}</Text>,
                        <Text key="compacted-freed" dimColor>{` · ${kTokens(Math.max(0, core.compacted.from - core.compacted.to))} freed`}</Text>,
                      ]
                    : []),
                ],
                [close('compacted-hide', () => core.hideCompacted())],
              ),
            ]
          : []
    // The handoff file once written: what a fresh chat does with it, fresh chat the one action (f).
    const freshChat = () => void core.startFresh(core.handoffNote?.name ?? 'HANDOFF.md')
    const handoffBlock =
      hasHandoffNote && core.handoffNote !== undefined
        ? [
            blockRow('handoff-done', 'success', [headline('handoff-done-h', '✓ handoff written', 'success'), <Text key="handoff-done-name">{core.handoffNote.name}</Text>]),
            blockRow('handoff-done-why', 'success', [<Text key="handoff-done-t" dimColor>a fresh chat clears this one, reads it and carries on</Text>], [action('handoff-fresh', 'fresh chat', 'f', freshChat, true), close('handoff-hide', () => core.hideHandoffNote())]),
            hiddenKeys('handoff-keys', [{ label: 'Fresh chat', hotkey: 'f', onPress: freshChat }]),
          ]
        : []
    // What goes under the meters, one row each: the usage warnings, the throttle, then the compact offer and the
    // handoff note.
    footerNotes = [
      core.throttleLine(at) !== undefined && <Text key="throttle" dimColor wrap="truncate-end">{core.throttleLine(at)}</Text>,
      ...compactBlock,
      ...handoffBlock,
    ].filter(x => x !== false && x !== undefined && x !== null)

    // ---- the page
    const hasPlan = shownSteps.length > 0 || loose.length > 0 || lined.length > 0 || earlierBlock.length > 0
    const planRows: RenderChildren[] = [
      ...(added > 0 ? [rowOf('plan-added', [[TITLE, dimAtom(`+${added} step${added === 1 ? '' : 's'} added`)]])] : []),
      ...withGaps('plan', stepGroups(shownSteps, i => `plan-${i}`, placed, false)),
      ...(loose.length > 0 ? [...(shownSteps.length > 0 ? [blankRow('loose-gap')] : []), ...helperStack('loose', loose, PLAN_TINT)] : []),
      ...(openPr !== undefined ? [blankRow('open-pr-gap'), openPr] : []),
      ...queueRows,
      ...(earlierBlock.length > 0 ? [blankRow('earlier-gap'), ...earlierBlock] : []),
    ]
    const planBox = boxed('plan-box', { title: [A('plan', { bold: true, color: PLAN_TINT }), ...(ticked ? [A(' '), A('✓', { color: 'success' })] : [])], facts: planFacts, ...(planMid !== undefined ? { mid: planMid } : {}) }, planRows)

    return (
      <Box key="agents" flexDirection="column" rowGap={0}>
        {leadBox}
        {hasPlan && planBox}
        {hidden}
      </Box>
    )
  }

  // ---------------------------------------------------------- Sessions
  // One rounded box a group (its word and total on the edge): what needs you, this project, handoffs, what runs outside; other
  // projects folded as one line until opened. Rows are not buttons with words on them: j and k pick one, o opens it, x stops it
  // (after one yes), t tells one that waits for you, u reads again, a keeps the machine awake.
  const sessionsBody = async () => {
    const list = await io.read.peers()
    const chosen = await io.read.selectedHandoff()
    // The handoff opened: the one pressed, else the newest still to send. '' is all folded, by a press.
    const open = chosen === '' ? undefined : (drafts.find(h => h.id === chosen) ?? drafts.find(h => h.state === 'draft'))
    const telling = await io.read.tellingSession()
    const removing = await io.read.confirmRemove()
    const finished = list.filter(p => p.isDone === true && p.ref !== undefined)
    const mem = await io.read.memory()
    const isOthersOpen = await io.read.othersOpen()
    const asking = await io.read.stopAsk()
    const pickedRow = await io.read.sessionOpen()
    const awake = await core.keepAwake()
    const isBusy = core.leadSince !== undefined || helpers.some(a => a.status === 'running')
    // A terminal session's tab is found through cmux; elsewhere there is nothing to go to.
    const canGoTo = await core.cmuxCommand().then(c => c !== undefined, () => false)
    const root = core.root
    // Each session once: what needs the person here, the rest of this project, and other projects
    // folded; biggest first in each.
    const all = mem?.sessions ?? []
    const here = (m: MemSession) => m.cwd !== undefined && within(m.cwd, root)
    const groups = [
      { id: 'needs', name: 'needs you', rows: all.filter(m => here(m) && m.isWaiting) },
      { id: 'here', name: 'this project', rows: all.filter(m => here(m) && !m.isWaiting) },
      { id: 'others', name: 'other projects', rows: all.filter(m => !here(m)) },
    ].filter(g => g.rows.length > 0)
    // No sizes on a system Duckherd can't read them on: the rows say so rather than 0 MB.
    const hasSizes = mem?.note === undefined
    const isAlone = mem !== null && all.every(m => m.sessionId === core.ownSessionId)
    const asPeer = (m: MemSession): Peer => ({
      name: m.name,
      kind: m.kind,
      isWaiting: m.isWaiting,
      detail: '',
      ...(m.pid !== undefined ? { pid: m.pid } : {}),
      ...(m.ref !== undefined ? { ref: m.ref } : {}),
      ...(m.sessionId !== undefined ? { sessionId: m.sessionId } : {}),
      ...(m.cwd !== undefined ? { cwd: m.cwd } : {}),
    })
    const idOf = (m: MemSession) => m.ref ?? m.sessionId ?? String(m.pid ?? m.name)
    const isOwnOf = (m: MemSession) => m.sessionId === core.ownSessionId
    // What closing a session does: a terminal one quits and its tab closes; a running background one stops (claude attach
    // brings it back); one that isn't running is removed for good. None for this one.
    const closingOf = (m: MemSession) => (isOwnOf(m) ? undefined : m.kind === 'terminal' ? (m.pid !== undefined ? 'quit' : undefined) : m.ref === undefined ? undefined : m.pid !== undefined ? 'stop' : 'remove')
    const canOpenOf = (m: MemSession) => !isOwnOf(m) && (m.kind !== 'terminal' || canGoTo)
    const leftovers = mem?.leftovers ?? []
    // The rows drawn, in order (j and k move through them): the sessions of each group shown, then what runs outside.
    const shownRows: { id: string; m?: MemSession; l?: Leftover }[] = [
      ...groups.filter(g => g.id !== 'others' || isOthersOpen).flatMap(g => g.rows.map(m => ({ id: idOf(m), m }))),
      ...leftovers.map(l => ({ id: `left-${l.id}`, l })),
    ]
    const current = shownRows.find(r => r.id === pickedRow)
    const pickRow = (id: string | undefined) => {
      void io.update.stopAsk(() => null)
      void io.update.confirmRemove(() => false)
      if (id !== undefined) void io.update.sessionOpen(() => id)
    }
    const at0 = shownRows.findIndex(r => r.id === pickedRow)
    const nextRow = () => pickRow(shownRows[Math.min(shownRows.length - 1, at0 + 1)]?.id)
    const prevRow = () => pickRow(shownRows[Math.max(0, at0 - 1)]?.id)
    // o goes to the session (a background one in a new tab; a terminal one's tab, found through cmux only).
    const openRow = () => {
      pickRow(undefined)
      if (current?.m !== undefined && canOpenOf(current.m)) void core.openSession(asPeer(current.m))
    }
    // x stops the row picked: the first x asks, the second does it.
    const stopRow = () => {
      if (current === undefined) return
      const closing = current.m !== undefined ? closingOf(current.m) : 'leftover'
      if (closing === undefined) return
      if (asking !== current.id) {
        void io.update.stopAsk(() => current.id)

        return
      }
      if (current.l !== undefined) void core.stopLeftover(current.l)
      else if (current.m !== undefined) void (closing === 'quit' ? core.closeSession(current.m) : closing === 'stop' ? core.stopSession(current.m) : core.removeSession(current.m))
    }
    const tellRow = () => current?.m?.isWaiting === true && 'Input' in ui && void io.update.tellingSession(cur => (cur === current.id ? null : current.id))
    const refreshAll = () => {
      core.forgetListing()
      void core.refreshPeers()
      void core.refreshMemory()
    }
    // d removes the finished background sessions, after one yes.
    const removeFinishedNow = () => {
      if (finished.length === 0) return
      if (removing) void core.removeFinished()
      else void io.update.confirmRemove(() => true)
    }
    // A destructive yes, inline: the question, then the key that does it and the key that keeps it.
    const confirmRow = (key: string, text: string, yes: string) => (
      <Box key={key} flexDirection="column" paddingLeft={2}>
        <Text key={`${key}-t`}>{text}</Text>
        <Box key={`${key}-k`} flexDirection="row">
          <Text color="error">{yes}</Text>
          <Text dimColor>{'  ·  any other key keeps it'}</Text>
        </Box>
      </Box>
    )
    // One grid for sessions and leftovers: the dot, the name (the rest of the row), the size (7) and when (8), right-aligned.
    // A press picks the row, and opens it when it is picked already.
    const gridRow = (key: string, dot: { color?: string }, name: { text: string; bold?: boolean; dim?: boolean; detail?: string; tag?: string; isPicked?: boolean; onPress: () => void }, size: { text: string; color?: string }, when: { text: string; color?: string }) => (
      <Box key={`${key}-r`} flexDirection="row">
        <Box key={`${key}-m`} flexShrink={0} width={2}>
          {dot.color !== undefined ? <Text color={dot.color}>●</Text> : <Text dimColor>●</Text>}
        </Box>
        <Box key={`${key}-t`} flexDirection="row" flexGrow={1} flexShrink={1} overflow="hidden">
          <Button key={`row-${key}`} plain label={name.text} onPress={name.onPress}>
            <Text wrap="truncate-end" bold={name.bold === true || name.isPicked === true} dimColor={name.dim === true && name.isPicked !== true} underline={name.isPicked === true}>{name.text}</Text>
          </Button>
          {name.detail !== undefined && <Text dimColor wrap="truncate-end">{` · ${name.detail}`}</Text>}
          {name.tag !== undefined && <Text dimColor>{'  '}</Text>}
          {name.tag !== undefined && <Text dimColor>{name.tag}</Text>}
        </Box>
        <Box key={`${key}-mb`} width={7} flexShrink={0} justifyContent="flex-end">
          {size.color !== undefined ? <Text color={size.color}>{size.text}</Text> : <Text dimColor>{size.text}</Text>}
        </Box>
        <Box key={`${key}-u`} width={9} flexShrink={0} justifyContent="flex-end">
          {when.color !== undefined ? <Text color={when.color}>{when.text}</Text> : <Text dimColor>{when.text}</Text>}
        </Box>
      </Box>
    )
    // One line a session: its dot, name, memory and when last used.
    const sessionRow = (m: MemSession) => {
      const id = idOf(m)
      const isOwn = isOwnOf(m)
      const quiet = m.lastActive !== undefined ? at - m.lastActive : undefined
      const isStale = quiet !== undefined && quiet > 3 * 3600000 && !m.isWorking && !m.isWaiting
      const used = quiet === undefined ? '' : quiet < 120000 ? 'now' : sinceText(quiet)
      const isAsking = asking === id
      const closing = closingOf(m)
      const name = plainText(m.name)
      const isPicked = pickedRow === id

      return (
        <Box key={`peer-${id}`} flexDirection="column">
          {gridRow(
            `peer-${id}`,
            // Every session has its dot: waiting in the warning colour, working in success, the rest dim.
            m.isWaiting ? { color: 'warning' } : m.isWorking ? { color: 'success' } : {},
            { text: name, bold: m.isWaiting, dim: m.state === 'done' || m.pid === undefined, isPicked, ...(isOwn ? { tag: 'this one' } : {}), onPress: () => (isPicked ? openRow() : pickRow(id)) },
            { text: m.pid === undefined ? 'off' : hasSizes ? sizeText(m.mb) : '–', ...(m.pid !== undefined && hasSizes && m.mb >= 1500 ? { color: 'error' } : m.pid !== undefined && hasSizes && m.mb >= 600 ? { color: 'warning' } : {}) },
            { text: used, ...(isStale ? { color: 'warning' } : {}) },
          )}
          {/* What the person last asked a session that now waits on them, quoted. */}
          {m.isWaiting && m.lastAsk !== undefined && (
            <Box key={`peer-ask-${id}`} paddingLeft={2}>
              <Text dimColor wrap="truncate-end">{`"${plainText(m.lastAsk)}"`}</Text>
            </Box>
          )}
          {isAsking &&
            closing !== undefined &&
            confirmRow(
              `mem-ask-${id}`,
              closing === 'remove'
                ? `Remove ${name}? It isn't running; this deletes it and its worktree for good.`
                : closing === 'quit'
                  ? `Close ${name}?${m.isWorking ? ' It is working right now.' : ''} It frees ${sizeText(m.mb)} and closes its tab; claude --resume in its folder brings it back.`
                  : `Close ${name}?${m.isWorking ? ' It is working right now.' : ''} It stops and frees ${sizeText(m.mb)}; claude attach brings it back.`,
              closing === 'remove' ? 'x removes it' : 'x closes it',
            )}
          {/* A text box where the surface has one (not every surface does). */}
          {telling === id && 'Input' in ui && (
            <Box key={`peer-tell-box-${id}`} flexDirection="row" columnGap={2} paddingLeft={2}>
              <Box key={`peer-tell-in-${id}`} flexGrow={1}>
                <ui.Input key={`peer-tell-input-${id}`} placeholder={`A message for ${name}; Enter sends it`} autoFocus onSubmit={(text: string) => void core.tellPeer(asPeer(m), text)} />
              </Box>
              <Button key={`peer-tell-cancel-${id}`} plain dimColor label="Cancel" onPress={() => void io.update.tellingSession(() => null)} />
            </Box>
          )}
        </Box>
      )
    }
    // One box a group: what needs you here (the warning colour), the rest of this project; its word on the edge, what it holds
    // flush right. Other projects fold to one line outside a box until opened.
    const groupBox = (g: (typeof groups)[number]) => {
      const isOthers = g.id === 'others'
      const waiting = isOthers ? g.rows.filter(m => m.isWaiting).length : 0
      const held = g.rows.reduce((sum, m) => sum + m.mb, 0)
      const facts: Atom[] = [...(waiting > 0 ? [A(`${waiting} need${waiting === 1 ? 's' : ''} you`, { color: 'warning' })] : []), ...(g.id !== 'needs' && held > 0 && hasSizes ? [dimAtom(`${waiting > 0 ? ' · ' : ''}${sizeText(held)}`)] : [])]
      if (isOthers && !isOthersOpen) {
        return (
          <Box key="peers-others-fold" flexDirection="row" paddingLeft={1}>
            <Button key="peers-others" plain dimColor label={`▸ ${g.name} · ${g.rows.length}`} onPress={() => void io.update.othersOpen(o => !o)} />
            {facts.length > 0 && <Box key="peers-others-facts" flexDirection="row">{[dimAtom('  '), ...facts].map((a, i) => atomNode(a, `peers-others-facts-${i}`))}</Box>}
          </Box>
        )
      }

      return boxed(
        `peers-${g.id}`,
        { title: [g.id === 'needs' ? A(g.name, { bold: true, color: 'warning' }) : dimAtom(g.name)], ...(facts.length > 0 ? { facts } : {}) },
        [
          ...g.rows.map(sessionRow),
          g.id === 'here' && isAlone && <Text key="peers-alone" dimColor>No other sessions. Ones you start elsewhere show here.</Text>,
          isOthers && <Button key="peers-others" plain dimColor label={`▴ ${g.name} · ${g.rows.length}`} onPress={() => void io.update.othersOpen(o => !o)} />,
        ],
      )
    }

    // The keys line: what the keys do, the awake switch at its end (grey and dotless while off; a green ● while on and
    // something works, the machine held; a hollow ○ while on and all is idle).
    tabHints = `j k pick   o open${current !== undefined && (current.l !== undefined || (current.m !== undefined && closingOf(current.m) !== undefined)) ? '   x stop' : ''}${current?.m?.isWaiting === true ? '   t tell' : ''}   u refresh${finished.length > 0 ? `   d remove ${finished.length} finished` : ''}`
    if (awake.available) {
      awakeHint = (
        <Button key="keep-awake" plain label="a awake" onPress={core.toggleKeepAwake}>
          <Text key="keep-awake-t" {...(awake.on ? {} : { dimColor: true })}>{'a awake'}</Text>
          {awake.on && (isBusy ? <Text key="keep-awake-dot" color="success">{' ●'}</Text> : <Text key="keep-awake-dot">{' ○'}</Text>)}
        </Button>
      )
    }

    return (
      <Box key="sessions" flexDirection="column">
        {/* Only when the Mac is short of memory (macOS's own pressure, not swap, which stays high long after),
            that; and while they're read, or when some can't be, a dim line. */}
        {mem?.pressure !== undefined && mem.pressure >= 2 && (
          <Box key="sessions-pressure" paddingLeft={1}>
            <Text color="error" wrap="truncate-end">Your Mac is short of memory</Text>
          </Box>
        )}
        {mem === null && (
          <Box key="sessions-reading" paddingLeft={1}>
            <Text dimColor>Reading your sessions…</Text>
          </Box>
        )}
        {mem?.error !== undefined && (
          <Box key="sessions-error" paddingLeft={1}>
            <Text dimColor>{`Couldn't read them all: ${clipText(mem.error, 80)}`}</Text>
          </Box>
        )}
        {mem?.note !== undefined && (
          <Box key="sessions-note" paddingLeft={1}>
            <Text dimColor>{plainText(mem.note)}</Text>
          </Box>
        )}

        {/* What needs you comes first. */}
        {groups.filter(g => g.id === 'needs').map(groupBox)}

        {/* Handoffs only when there are some, each a fold group: its text indented under it, then Send; a sent
            one can be removed. */}
        {drafts.length > 0 &&
          boxed('handoffs', { title: [A('handoffs', { color: HANDOFF_TINT })], facts: [dimAtom(toSend > 0 ? `${toSend} to send` : `${drafts.length}`)] }, [
            ...drafts.slice(0, 6).map(ho => {
              const isOpen = ho.id === open?.id
              const sentTo = ho.state === 'sent' ? list.find(p => p.name === ho.to) : undefined

              return (
                <Box key={`ho-${ho.id}`} flexDirection="column">
                  <Box key={`ho-h-${ho.id}`} flexDirection="row" columnGap={2}>
                    <Box key={`ho-t-${ho.id}`} flexGrow={1} flexShrink={1}>
                      <Button key={`ho-open-${ho.id}`} plain onPress={() => void io.update.selectedHandoff(cur => (cur === ho.id || (cur === null && isOpen) ? '' : ho.id))}>
                        <Text bold>{isOpen ? '▾ ' : '▸ '}</Text>
                        <Text bold>{plainText(ho.to)}</Text>
                      </Button>
                    </Box>
                    <Box key={`ho-s-${ho.id}`} flexShrink={0}>
                      {ho.state === 'draft' ? (
                        <Text dimColor>ready to send</Text>
                      ) : (
                        <Text dimColor>{`sent ${sinceText(at - (ho.sentAt ?? at))} · ${ho.reply ? 'replied' : 'no reply'}`}</Text>
                      )}
                    </Box>
                  </Box>
                  {isOpen && (
                    <Box key={`ho-b-${ho.id}`} flexDirection="column" paddingLeft={2}>
                      {ho.why && <Text dimColor>{plainText(ho.why)}</Text>}
                      <Text>{stripControl(ho.text)}</Text>
                      {ho.state === 'draft' && (
                        <Box key="handoff-actions" flexDirection="row" columnGap={2} flexWrap="wrap">
                          <Button key="ho-send" plain label="Send" onPress={() => void core.sendHandoff(ho.id)} />
                          <Button key="ho-change" plain label="Change" onPress={() => void io.fill({ text: `Change the handoff for ${ho.to}: ` })} />
                          <Button key="ho-copy" plain label="Copy" onPress={() => void io.copy({ text: ho.text })} />
                          <Button key="ho-discard" plain label="Discard" onPress={() => void io.update.handoffs(all => all.map(x => (x.id === ho.id ? { ...x, state: 'discarded' as const } : x)))} />
                          {ho.error && (
                            <Box key="ho-note" flexGrow={1} flexShrink={1} justifyContent="flex-end">
                              <Text color="error" wrap="truncate-end">{`Last try failed: ${ho.error}`}</Text>
                            </Box>
                          )}
                        </Box>
                      )}
                      {ho.reply && (
                        <Box key="handoff-reply" flexDirection="column">
                          <Text dimColor>Its reply</Text>
                          <Text>{stripControl(ho.reply)}</Text>
                        </Box>
                      )}
                      {ho.state === 'sent' && (
                        <Box key="handoff-sent" flexDirection="row" columnGap={2}>
                          {sentTo !== undefined && <Button key="ho-watch" plain label="Open that session" onPress={() => void core.openSession(sentTo)} />}
                          <Button key="ho-remove" plain label="Remove" onPress={() => void io.update.handoffs(all => all.map(x => (x.id === ho.id ? { ...x, state: 'discarded' as const } : x)))} />
                        </Box>
                      )}
                    </Box>
                  )}
                </Box>
              )
            }),
          ])}

        {groups.filter(g => g.id !== 'needs').map(groupBox)}
        {isAlone && !groups.some(g => g.id === 'here') && (
          <Box key="peers-alone-line" paddingLeft={1}>
            <Text dimColor>No other sessions. Ones you start elsewhere show here.</Text>
          </Box>
        )}

        {/* What runs outside every session: booted simulators, and dev servers and test browsers whose
            session is gone. One line each, on the sessions' grid; x stops the one picked, after a yes. */}
        {leftovers.length > 0 &&
          boxed('leftovers', { title: [A('running outside', { color: OUTSIDE_TINT })], facts: [dimAtom(sizeText(leftovers.reduce((sum, l) => sum + l.mb, 0)))] }, [
            ...leftovers.map(l => {
              const key = `left-${l.id}`
              const isAsking = asking === key
              // How long it has run, in its biggest unit (a simulator's "last used" is when it booted, so
              // it can't tell whether one is in use: one with nothing running in it is the idle one).
              const when = l.upMs === undefined ? '' : l.upMs < 3600000 ? `up ${Math.max(1, Math.round(l.upMs / 60000))}m` : l.upMs < 86400000 ? `up ${Math.floor(l.upMs / 3600000)}h` : `up ${Math.floor(l.upMs / 86400000)}d`
              const isIdle = l.kind === 'simulator' ? l.detail === 'no app running' : !l.isInUse && (l.upMs ?? 0) > 3600000

              return (
                <Box key={key} flexDirection="column">
                  {gridRow(
                    key,
                    l.isInUse ? { color: 'success' } : isIdle ? { color: 'warning' } : {},
                    { text: plainText(l.name), isPicked: pickedRow === key, ...(l.detail !== undefined ? { detail: plainText(l.isInUse ? `${l.detail}, in use` : l.detail) } : {}), onPress: () => pickRow(key) },
                    { text: sizeText(l.mb), ...(l.mb >= 1500 ? { color: 'error' } : l.mb >= 600 ? { color: 'warning' } : {}) },
                    { text: when, ...(isIdle ? { color: 'warning' } : {}) },
                  )}
                  {isAsking &&
                    confirmRow(
                      `${key}-ask`,
                      l.kind === 'simulator'
                        ? `Shut down the ${l.name}? ${l.detail === 'no app running' ? 'Nothing runs in it.' : `${l.detail} in it.`} It frees ${sizeText(l.mb)}.`
                        : `Stop the ${l.name}${l.detail !== undefined ? ` in ${l.detail}` : ''}?${l.isInUse ? ' Something is connected to it right now.' : ''} It frees ${sizeText(l.mb)}.`,
                      l.kind === 'simulator' ? 'x shuts it down' : 'x stops it',
                    )}
                </Box>
              )
            }),
          ])}
        {finished.length > 0 && removing && (
          <Box key="peers-clean-ask" flexDirection="column" paddingLeft={1}>
            <Text>{`Delete ${finished.length === 1 ? 'this finished session' : `these ${finished.length} finished sessions`} for good? ${finished.map(p => plainText(p.name)).join(', ')}`}</Text>
            <Box key="peers-clean-ask-k" flexDirection="row">
              <Text color="error">d deletes them</Text>
              <Text dimColor>{'  ·  any other key keeps them'}</Text>
            </Box>
          </Box>
        )}
        <Box key="sessions-keys" display="none">
          <Button key="sess-next" label="Next row" hotkey="j" onPress={keyed(nextRow)} />
          <Button key="sess-prev" label="Previous row" hotkey="k" onPress={keyed(prevRow)} />
          <Button key="sess-open" label="Open it" hotkey="o" onPress={keyed(openRow)} />
          <Button key="sess-stop" label="Stop it" hotkey="x" onPress={keyed(stopRow)} />
          <Button key="sess-tell" label="Tell it" hotkey="t" onPress={keyed(tellRow)} />
          <Button key="sessions-refresh" label="Refresh" hotkey="u" onPress={keyed(refreshAll)} />
          <Button key="peers-clean" label="Remove the finished" hotkey="d" onPress={keyed(removeFinishedNow)} />
          {awake.available && <Button key="keep-awake-key" label="Keep awake" hotkey="a" onPress={keyed(core.toggleKeepAwake)} />}
        </Box>
      </Box>
    )
  }

  // ---------------------------------------------------------- Changes
  // The branch in a rounded box (its name the title, how it stands against its upstream on the edge), what changed inside it:
  // flat paths while there are fewer than 9 files, else a tree of folders; the count once at the foot with the totals and the
  // last commit. The worktrees get a box of their own only when there is more than one. u reads git again.
  const changesBody = async () => {
    const view = await io.read.changes()
    if (view === null) {
      void core.refreshChanges(true)

      return (
        <Box key="changes" flexDirection="column">
          {boxed('ch-changes', { title: [A('changes', { dim: true })] }, <Text key="ch-reading" dimColor>Reading git…</Text>)}
        </Box>
      )
    }
    const closed = new Set(await io.read.changesClosed())
    const open = await io.read.changeOpen()
    const diff = await io.read.changeDiff()
    const showClean = await io.read.checkoutsOpen()
    const tilde = (path: string) => (core.home !== '' && path.startsWith(core.home) ? `~${path.slice(core.home.length)}` : path)
    const main = view.checkouts[0]?.path ?? view.root
    const groups = (
      [
        { id: 'merge', name: 'Conflicts' },
        { id: 'staged', name: 'Staged' },
        { id: 'changes', name: 'Not staged' },
      ] as const
    )
      .map(g => ({ ...g, files: view.files.filter(f => f.group === g.id) }))
      .filter(g => g.files.length > 0)
    const sum = (files: FileChange[], pick: (f: FileChange) => number | undefined) => files.reduce((n, f) => n + (pick(f) ?? 0), 0)
    // Lines added and taken out, flush right.
    const counts = (added: number, removed: number, key: string) => (
      <Box key={key} flexDirection="row" flexShrink={0} columnGap={1}>
        {added > 0 && <Text color="success">{`+${added}`}</Text>}
        {removed > 0 && <Text color="error">{`−${removed}`}</Text>}
      </Box>
    )
    // How it stands against its upstream, in a few words for the box's edge: "in sync", "3 ahead, 2 behind".
    const where =
      view.upstream === undefined
        ? 'not on the remote yet'
        : view.ahead === 0 && view.behind === 0
          ? 'in sync'
          : view.behind === 0
            ? `${view.ahead} ahead`
            : view.ahead === 0
              ? `${view.behind} behind`
              : `${view.ahead} ahead, ${view.behind} behind`

    // The worktrees: each one with uncommitted work, the main checkout and the one shown, then the clean rest a press away.
    const branchOf = (c: Checkout) => plainText(c.branch ?? 'detached')
    // The one shown first, then the rest in git's order.
    const listed = view.checkouts
      .filter(c => showClean || c.changed > 0 || c.path === main || c.path === view.root)
      .sort((x, y) => Number(y.path === view.root) - Number(x.path === view.root))
    const hiddenClean = view.checkouts.length - listed.length
    // Branch names in one column, so the folders and counts line up.
    const branchWidth = Math.min(20, Math.max(...(listed.length > 0 ? listed : [{ branch: view.branch } as Checkout]).map(c => branchOf(c).length)))
    const worktreeRow = (c: Checkout) => {
      const isShown = c.path === view.root

      return (
        <Box key={`wt-${c.path}`} flexDirection="column">
          <Box key={`wt-r-${c.path}`} flexDirection="row" columnGap={1}>
            <Box key={`wt-n-${c.path}`} flexGrow={1} flexShrink={1} flexDirection="row" overflow="hidden">
              <Box key={`wt-m-${c.path}`} flexShrink={0} width={2}>
                {/* Every worktree has a dot: the one shown in success, uncommitted work in warning, clean dim. */}
                {isShown ? <Text color="success">●</Text> : c.changed > 0 ? <Text color="warning">●</Text> : <Text dimColor>●</Text>}
              </Box>
              <Box key={`wt-b-${c.path}`} flexShrink={0} width={branchWidth + 2}>
                <Button key={`checkout-${c.path}`} plain onPress={() => void core.pickCheckout(c.path)}>
                  <Text color={BAND_COLORS.branch}>{clipText(branchOf(c), branchWidth)}</Text>
                </Button>
              </Box>
              <Box key={`wt-f-${c.path}`} flexShrink={1}>
                <Text dimColor wrap="truncate-end">{c.path === main ? 'main checkout' : c.path.startsWith(`${main}/`) ? c.path.slice(main.length + 1) : tilde(c.path)}</Text>
              </Box>
            </Box>
            <Box key={`wt-c-${c.path}`} flexShrink={0} flexDirection="row">
              {c.changed > 0 ? <Text>{`${c.changed} changed`}</Text> : <Text dimColor>clean</Text>}
              {c.changed > 0 && c.newest > 0 && <Text dimColor>{` · ${sinceText(at - c.newest)}`}</Text>}
            </Box>
            {/* Switch moves this session there: `/cd <folder>` in the prompt for the person's Enter. */}
            <Box key={`wt-s-${c.path}`} flexShrink={0} width={6} justifyContent="flex-end">
              {c.path === view.own ? (
                <Text dimColor>here</Text>
              ) : (
                <Button key={`switch-${c.path}`} plain label="Switch" onPress={() => void io.fill({ text: `/cd ${c.path}` })} />
              )}
            </Box>
          </Box>
        </Box>
      )
    }

    // A file's diff, opened: no box, indented under the file's name, its lines cut to one row each.
    const diffBlock = (f: FileChange, key: string, depth: number) => {
      const ready = diff !== null && diff.key === key ? diff : undefined
      const line = (k: string, body: RenderChildren) => (
        <Box key={k} flexDirection="row" paddingLeft={2 * depth + 2}>
          <Box key={`${k}-b`} flexShrink={1}>
            {body}
          </Box>
        </Box>
      )

      return (
        <Box key={`diff-${key}`} flexDirection="column">
          {ready === undefined
            ? line(`dl-${key}-wait`, <Text dimColor>Reading the diff…</Text>)
            : ready.binary
              ? line(`dl-${key}-bin`, <Text dimColor>A binary file: no lines to show.</Text>)
              : ready.lines.length === 0
                ? line(`dl-${key}-none`, <Text dimColor>No line changes: only its name or mode.</Text>)
                : ready.lines.map((l, i) => {
                    const text = plainText(l.text.replace(/\t/g, '  '))

                    return line(
                      `dl-${key}-${i}`,
                      l.kind === 'add' ? <Text color="success" wrap="truncate-end">{text}</Text> : l.kind === 'del' ? <Text color="error" wrap="truncate-end">{text}</Text> : <Text dimColor wrap="truncate-end">{text}</Text>,
                    )
                  })}
          {ready !== undefined && ready.more > 0 && line(`dl-${key}-more`, <Text dimColor>{`… ${ready.more} more lines`}</Text>)}
          {line(
            `diff-a-${key}`,
            <Box key={`diff-a-b-${key}`} flexDirection="row" columnGap={2}>
              <Button key={`diff-full-${key}`} plain label="Open full diff" onPress={() => void core.openFullDiff(f)} />
              <Button key={`diff-close-${key}`} plain dimColor label="Close" onPress={() => void io.update.changeOpen(() => null)} />
            </Box>,
          )}
        </Box>
      )
    }

    const fileCount = new Set(view.files.map(f => f.path)).size + view.more
    // Under 9 files the paths are flat, a row each (the folder dim before the name); from 9 on, a tree whose folders fold.
    const isFlat = fileCount < 9
    const fold = (key: string) => void io.update.changesClosed(list => (list.includes(key) ? list.filter(k => k !== key) : [...list, key]))
    // A file's name is green when added, red when deleted, warning in a conflict, plain when modified.
    const tintOf = (f: FileChange) => (f.letter === 'A' || f.letter === 'U' ? 'success' : f.letter === 'D' ? 'error' : f.letter === '!' ? 'warning' : undefined)
    // One file: its folder (flat paths only) and name, the lines it changed flush right; a press opens its diff.
    const fileRow = (f: FileChange, key: string, depth: number, dir: string) => {
      const name = plainText(f.path.replace(/\/$/, '').split('/').pop() ?? f.path) + (f.path.endsWith('/') ? '/' : '')
      const tint = tintOf(f)

      return (
        <Box key={`ch-${key}`} flexDirection="column">
          <Box key={`ch-r-${key}`} flexDirection="row" columnGap={1}>
            <Box key={`ch-n-${key}`} flexGrow={1} flexShrink={1} flexDirection="row" paddingLeft={2 * depth} overflow="hidden">
              {dir !== '' && <Text dimColor>{plainText(dir)}</Text>}
              <Button key={`file-${key}`} plain label={name} onPress={() => void core.toggleChange(f, key)}>
                {tint !== undefined ? <Text color={tint}>{name}</Text> : <Text>{name}</Text>}
              </Button>
              {f.from !== undefined && <Text dimColor wrap="truncate-end">{`  from ${plainText(f.from)}`}</Text>}
            </Box>
            {counts(f.added ?? 0, f.removed ?? 0, `ch-c-${key}`)}
          </Box>
          {open === key && diffBlock(f, key, depth)}
        </Box>
      )
    }
    // A row of the tree: a folder's line, or a file two spaces in under it.
    const row = (r: TreeRow) => {
      if (r.kind === 'folder') {
        return (
          <Box key={`ch-${r.key}`} flexDirection="row" paddingLeft={2 * r.depth}>
            <Button key={`folder-${r.key}`} plain dimColor label={`${r.open ? '▾' : '▸'} ${plainText(r.name)}`} onPress={() => fold(r.key)} />
            {!r.open && <Text dimColor>{`  ${r.files} file${r.files === 1 ? '' : 's'}`}</Text>}
          </Box>
        )
      }

      return fileRow(r.change, r.key, r.depth, '')
    }
    // Flat: the folder of each file in front of its name, ending in "/".
    const flatRows = (files: FileChange[], group: string) =>
      [...files]
        .sort((a, b) => a.path.localeCompare(b.path))
        .map(f => {
          const parts = f.path.replace(/\/$/, '').split('/')

          return fileRow(f, `${group}:${f.path}`, 0, parts.length > 1 ? `${parts.slice(0, -1).join('/')}/` : '')
        })
    const added = sum(view.files, f => f.added)
    const removed = sum(view.files, f => f.removed)
    const isClean = view.error === undefined && groups.length === 0 && view.more === 0
    const lastCommit =
      view.last !== undefined ? `last commit ${view.last.at !== undefined ? `${sinceText(at - view.last.at)} · ` : `${view.last.hash} `}${view.last.subject}` : undefined

    tabHints = 'enter diff   u refresh   1 2 3 tabs'

    return (
      <Box key="changes" flexDirection="column">
        {/* The worktrees, only when there is more than one. */}
        {view.checkouts.length > 1 &&
          boxed('ch-worktrees', { title: [A('worktrees', { dim: true })], facts: [dimAtom(`${view.checkouts.length}`)] }, [
            ...listed.map(worktreeRow),
            (hiddenClean > 0 || showClean) && (
              <Box key="ch-wt-more" flexDirection="row">
                <Button key="worktrees-clean" plain dimColor label={showClean ? 'Hide the clean ones' : `… ${hiddenClean} more, all clean`} onPress={() => void io.update.checkoutsOpen(all => !all)} />
              </Box>
            ),
          ])}
        {/* What changed: the branch for the title, its standing on the edge; the files, then their count once with the totals. */}
        {boxed(
          'ch-changes',
          { title: [A(plainText(view.branch ?? 'detached'), { color: BAND_COLORS.branch })], facts: [dimAtom(where)] },
          [
            view.error !== undefined && <Text key="ch-error" color="error">{plainText(view.error)}</Text>,
            isClean && <Text key="ch-clean" dimColor>nothing to commit</Text>,
            ...(view.error !== undefined
              ? []
              : groups.map(g => (
                  <Box key={`grp-${g.id}`} flexDirection="column">
                    {groups.length > 1 && <Text key={`grp-h-${g.id}`} dimColor>{g.name}</Text>}
                    {isFlat ? flatRows(g.files, g.id) : treeRows(g.files, g.id, closed).map(row)}
                  </Box>
                ))),
            view.error === undefined && view.more > 0 && <Text key="ch-more" dimColor>{`… and ${view.more} more files not listed`}</Text>,
            view.error === undefined && !isClean && (
              <Box key="ch-total" flexDirection="column">
                <Box key="ch-total-gap" height={1} />
                <Box key="ch-total-row" flexDirection="row" columnGap={1}>
                  <Box key="ch-total-n" flexGrow={1} flexShrink={1}>
                    <Text dimColor wrap="truncate-end">{`${fileCount} file${fileCount === 1 ? '' : 's'}`}</Text>
                  </Box>
                  {counts(added, removed, 'ch-total-c')}
                </Box>
              </Box>
            ),
            lastCommit !== undefined && (
              <Box key="ch-last" flexDirection="row">
                <Text dimColor wrap="truncate-end">{plainText(lastCommit)}</Text>
              </Box>
            ),
          ],
        )}
        {!view.following && (
          <Box key="ch-follow" flexDirection="row" paddingLeft={1}>
            <Button key="changes-follow" plain dimColor label="Follow my edits" onPress={() => void core.pickCheckout(null)} />
          </Box>
        )}
        <Box key="ch-keys" display="none">
          <Button key="changes-refresh" label="Refresh" hotkey="u" onPress={keyed(() => void core.refreshChanges(true))} />
        </Box>
      </Box>
    )
  }

  const body =
    current === 'agents'
      ? await agentsBody()
      : current === 'changes'
        ? await changesBody()
        : await sessionsBody()
  if (current === 'agents') tabHints = agentHints

  // The keys, only while the panel has the keyboard, all lowercase: one dim line under the boxes, each tab's own (the
  // Sessions tab's ends in the awake switch).
  const keys = e.props.isFocused && (
    <Box key="pane-keys" flexDirection="row">
      <Box key="pane-keys-hints" flexShrink={1}>
        <Text dimColor wrap="truncate-end">{tabHints}</Text>
      </Box>
      {awakeHint !== undefined && <Text key="pane-keys-gap" dimColor>{'   '}</Text>}
      {awakeHint}
    </Box>
  )

  // Every tab shows what the band does (the meters at the foot): the slot above the prompt steps aside while the
  // panel is shown.
  core.showBandInPane()

  return (
    <Box flexDirection="column" width={width} minHeight={e.props.scroll?.bodyRows}>
      {header}
      {body}
      {meterFooter(current === 'agents' ? footerNotes : [])}
      {keys && <Box key="pane-keys-row" paddingLeft={1}>{keys}</Box>}
    </Box>
  )
}
