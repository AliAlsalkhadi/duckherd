// What the panel remembers about the plan between one plan call and the next. The plan tool replaces the whole list
// each time and its steps have no ids, so steps are matched by their text. Pure; register.tsx keeps the memory and
// panel.tsx draws from it.
import type { PlanStep } from '../types'

// How long a step the lead duck added to a plan in hand shows its "+ new" mark.
export const NEW_MS = 20000

export type EarlierPlan = { task: string; steps: PlanStep[]; at: number }

export type PlanMemory = {
  // The plan before this one, folded when a wholly new plan (or a new task) took its place.
  earlier: EarlierPlan | undefined
  // Step text -> when a later plan call added it to the plan in hand (never for a plan's first list).
  added: Record<string, number>
  // Done step text -> the share of the bar it had when it was done, so green never shrinks as steps are added.
  shares: Record<string, number>
}

// The most steps a plan holds.
export const PLAN_STEPS = 10

// Words are letters and digits of any language; Chinese, Japanese and Korean text has no spaces, so its runs count by pairs.
const CJK = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u
const wordsOf = (text: string): string[] =>
  text
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .flatMap(w => {
      if (!CJK.test(w)) return w.length > 2 ? [w] : []
      const chars = [...w]

      return chars.length < 2 ? chars : chars.slice(1).map((c, i) => `${chars[i]}${c}`)
    })

// How many words two texts share.
export const sharedWords = (a: string, b: string): number => {
  const words = new Set(wordsOf(b))

  return wordsOf(a).filter(w => words.has(w)).length
}

// The plan step a helper's job belongs to: of the open helper steps the one sharing most words with the job, else (no
// words shared) a doing step no helper is on, else the first not started. Of steps sharing as many words, a doing step no
// helper is on wins (the lead duck marked it for the helper it is starting), then one not started, then one a helper is on
// already, so two helpers with alike jobs (both "add a function to registry.py") each get a step and neither is left to
// stay open. `isTaken`: whether a helper is on a step (left out, every doing step is taken).
export function matchStep(steps: readonly PlanStep[], job: string, isTaken: (p: PlanStep, index: number) => boolean = p => p.state === 'doing'): PlanStep | undefined {
  const open = steps.filter(p => p.state !== 'done' && /^\s*helper\b/i.test(p.who))
  const score = (p: PlanStep) => sharedWords(p.text, job)
  const isFree = (p: PlanStep) => p.state === 'doing' && !isTaken(p, steps.indexOf(p))
  const rank = (p: PlanStep) => (isFree(p) ? 2 : p.state === 'todo' ? 1 : 0)
  const best = open.reduce<PlanStep | undefined>((b, p) => {
    if (b === undefined) return score(p) > 0 ? p : b

    return score(p) > score(b) || (score(p) === score(b) && rank(p) > rank(b)) ? p : b
  }, undefined)

  return best ?? open.find(isFree) ?? open.find(p => p.state === 'todo')
}

export const emptyMemory = (): PlanMemory => ({ earlier: undefined, added: {}, shares: {} })

const keyOf = (text: string) => text.trim().toLowerCase().replace(/\s+/g, ' ')

// Next against previous: the steps only the next has (added), only the previous has (dropped), and whether it shares
// none at all with a previous plan that had steps (a wholly new plan).
export function planDiff(prev: PlanStep[], next: PlanStep[]) {
  const before = new Set(prev.map(p => keyOf(p.text)))
  const after = new Set(next.map(p => keyOf(p.text)))
  const added = next.filter(p => !before.has(keyOf(p.text)))
  const dropped = prev.filter(p => !after.has(keyOf(p.text)))

  return { added, dropped, isNew: prev.length > 0 && next.length > 0 && added.length === next.length }
}

// A plan of one step still open is the placeholder the mod makes when a helper starts before any plan: the lead
// duck's real plan replaces it without folding it away.
const isPlaceholder = (steps: PlanStep[]) => steps.length === 1 && steps[0]?.state !== 'done'

// The memory once the plan went from `prev` (of task `prevTask`) to `next` at `at`.
export function advanceMemory(memory: PlanMemory, prev: PlanStep[], next: PlanStep[], prevTask: string | null, at: number): PlanMemory {
  const { added, isNew } = planDiff(prev, next)
  const folds = isNew && !isPlaceholder(prev)
  const earlier: EarlierPlan | undefined = folds ? { task: prevTask ?? 'Earlier task', steps: prev, at } : memory.earlier
  // A plan whose steps all changed, or its first list, starts clean; a changed plan keeps what it had of its own.
  const fresh = prev.length === 0 || isNew
  const marks: Record<string, number> = {}
  const shares: Record<string, number> = {}
  for (const p of next) {
    const key = keyOf(p.text)
    const wasAdded = fresh ? undefined : memory.added[key]
    if (wasAdded !== undefined) marks[key] = wasAdded
    if (p.state === 'done') shares[key] = (fresh ? undefined : memory.shares[key]) ?? 1 / next.length
  }
  if (!fresh) for (const p of added) marks[keyOf(p.text)] = at

  return { earlier, added: marks, shares }
}

// The plan cleared for a new task: what it was folds to "earlier", unless it was empty or a bare placeholder.
export function foldMemory(memory: PlanMemory, prev: PlanStep[], prevTask: string | null, at: number): PlanMemory {
  if (prev.length === 0 || isPlaceholder(prev)) return { ...memory, added: {}, shares: {} }

  return { earlier: { task: prevTask ?? 'Earlier task', steps: prev, at }, added: {}, shares: {} }
}

// A step the memory marks as added, still inside its "+ new" time.
export const isNewStep = (memory: PlanMemory, text: string, at: number) => {
  const when = memory.added[keyOf(text)]

  return when !== undefined && at - when < NEW_MS
}

// The bar's segment widths across `span` cells, one blank cell between segments: a done step keeps the share of the bar
// (gap included) it had when it was done, so adding steps never narrows the green; what is still to do shares the rest
// equally, each at least one cell.
export function barWidths(steps: PlanStep[], memory: PlanMemory, span: number): number[] {
  const n = steps.length
  if (n === 0) return []
  const total = span + 1
  const equal = (count: number, room: number) => Array.from({ length: count }, (_, i) => Math.floor(room / count) + (i < room % count ? 1 : 0))
  const frozen = steps.map(p => (p.state === 'done' ? Math.max(2, Math.round((memory.shares[keyOf(p.text)] ?? 1 / n) * total)) : 0))
  const free = steps.filter(p => p.state !== 'done').length
  const rest = total - frozen.reduce((a, b) => a + b, 0)
  const feet = rest < free * 2 ? equal(n, total) : (() => {
    const split = equal(free, rest)
    let k = 0

    return steps.map((p, i) => (p.state === 'done' ? (frozen[i] ?? 2) : (split[k++] ?? 2)))
  })()

  return feet.map(f => Math.max(1, f - 1))
}

// A step of the earlier plan marked done (a helper that finished after its plan was folded).
export function earlierStepDone(memory: PlanMemory, text: string): PlanMemory {
  const earlier = memory.earlier
  if (earlier === undefined || !earlier.steps.some(p => p.text === text && p.state !== 'done')) return memory

  return { ...memory, earlier: { ...earlier, steps: earlier.steps.map(p => (p.text === text ? { ...p, state: 'done' as const } : p)) } }
}
