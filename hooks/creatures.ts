// Each helper's duck, drawn in colour beside a running helper and at the top of its open card: one duck
// (no outline, warm rubber-duck colours) that acts out what its helper is doing now (dabbles while it
// searches, reads a page, pecks at a laptop, runs with a stopwatch, thinks); startles when a step fails;
// waves when it needs the person's OK; slows down when its helper goes quiet and dozes when it seems
// stuck; stops now and then to stretch, preen or shake (not when calm); spots a message you send; and
// jumps for a tick when its helper finishes, or droops under a rain cloud when it fails. A grown helper
// is one of six breeds, every other one wearing a bow, beanie, beret, cap or crown in its colour, and every duck can
// be drawn as a picture, every pixel its own colour, where the terminal shows pictures.
// Haiku helpers are ducklings.

import { finer } from './finer'
import type { Look } from './finer'
import { base64, pngOf } from './png'
import { GLOW_BEATS, breathPhase, polishHelper, polishLead } from './polish'
import type { Colors, Kit, Polish } from './polish'

type HelperKind = 'review' | 'search' | 'code' | 'test' | 'other'

export const KIND_LABELS: Record<HelperKind, string> = { review: 'Review', search: 'Search', code: 'Code', test: 'Tests', other: 'Task' }

// A helper's title usually starts with what it does ("Fix…", "Re-check…", "Find…"), so the job word
// that comes first in it decides; whole words only, with their usual endings (fixes, checking).
const KIND_WORDS: [HelperKind, string][] = [
  ['review', 're-?check|review|verify|verifi|check|audit|confirm|inspect|double-check|sanity|independent|vet'],
  ['test', 'tests?|testing|ci|lint|render|benchmark|reproduce|repro|gate|smoke|run|start|restart|serve'],
  ['code', 'fix|write|implement|add|port|update|rewrite|refactor|build|change|make|create|edit|prototype|remove|rename|migrate|patch|wire|tighten|clean|cleanup|batch|save|seed|integrate|keep|move|split|merge|redesign|polish|commit|push|draft|switch|replace|convert'],
  ['search', 'find|search|look|list|read|explore|trace|locate|survey|investigate|map|scan|dig|collect|gather|summari[sz]e|where|count|capture|measure|compare'],
]
const KIND_PATTERNS = KIND_WORDS.map(([kind, stems]) => [kind, new RegExp(`\\b(${stems})(s|es|ed|d|ing|ly)?\\b`, 'i')] as const)

export function helperKind(text: string): HelperKind {
  let best: { kind: HelperKind; at: number } | undefined
  for (const [kind, pattern] of KIND_PATTERNS) {
    const at = pattern.exec(text)?.index
    if (at !== undefined && (best === undefined || at < best.at)) best = { kind, at }
  }

  return best?.kind ?? 'other'
}

// What a duck can be doing, each its own loop with its own prop.
export type DuckAction = 'dabble' | 'read' | 'type' | 'run' | 'think'

const KIND_ACTION: Record<HelperKind, DuckAction> = { search: 'dabble', review: 'read', code: 'type', test: 'run', other: 'think' }

// What a helper's title says it will do, for before it has taken a step.
export function actionOfKind(kind: HelperKind): DuckAction {
  return KIND_ACTION[kind]
}

// What a helper is doing now, from its latest step: the tool it called and the step's words.
export function actionOfStep(tool: string, text: string): DuckAction {
  if (/^(Edit|MultiEdit|Write|NotebookEdit)$/.test(tool)) return 'type'
  if (/^(Grep|Glob|WebSearch|WebFetch)$/.test(tool) || /^(Searching|Looking|Listing)\b/.test(text)) return 'dabble'
  if (tool === 'Read' || /^Reading\b/.test(text)) return 'read'
  if (tool === 'Bash') return 'run'

  return 'think'
}

// A frame: 20 x 12 pixels, a letter each ('.' clear), drawn as 10 cells by 3 rows of octants (2 x 4
// pixels a cell, in at most two colours, so small details sit in blocks of their own).
export type Frame = readonly string[]
const CLEAR = '.'.repeat(20)
const blank = (): Frame => Array<string>(12).fill(CLEAR)
const put = (f: Frame, y: number, x: number, s: string): Frame => f.map((r, i) => (i === y ? r.slice(0, x) + s + r.slice(x + s.length) : r))
// Layers stack on the first one's own size (20 x 12 for the built-in ducks, 4 x that for a scale 4 theme).
const over = (...layers: Frame[]): Frame => {
  const h = layers[0]?.length ?? 12
  const w = layers[0]?.[0]?.length ?? 20

  return Array.from({ length: h }, (_, y) => Array.from({ length: w }, (_, x) => layers.reduce((c, l) => ((l[y]?.[x] ?? '.') !== '.' ? (l[y]?.[x] ?? c) : c), '.')).join(''))
}
// A 1 x frame drawn at scale k: every pixel a k x k block.
const scaled = (f: Frame, k: number): Frame => (k === 1 ? f : f.flatMap(r => Array.from({ length: k }, () => [...r].map(c => c.repeat(k)).join(''))))
const shift = (f: Frame, dx: number, dy: number): Frame => f.map((row, y) => [...row].map((_, x) => f[y - dy]?.[x - dx] ?? '.').join(''))
const only = (f: Frame, from: number, to: number): Frame => f.map((r, i) => (i >= from && i <= to ? r : CLEAR))
const corner = (art: string[]): Frame => blank().map((r, i) => (art[i] !== undefined ? (art[i] + r).slice(0, 20) : r))

// The colours; x is the helper's own, swapped in per duck.
const DUCK_COLORS: Record<string, string> = {
  H: '#FFD43B', i: '#FFF6C4', w: '#FF9E80', f: '#FF8A3D', X: '#3A8A80',
  Y: '#FFD43B', h: '#FFF6C4', y: '#F2A93B', W: '#F7B733', v: '#E08E1B', k: '#2B1A10', e: '#FFFFFF', O: '#FF7B39', o: '#D9532A',
  L: '#FFE680', l: '#F5C451', B: '#3B82D6', b: '#9FD8FF', P: '#F4F4F4', p: '#9AA4B4', S: '#3A4252', s: '#59647A', c: '#7FE0C4',
  m: '#E58AC0', K: '#8A93A6', d: '#9A8E78', G: '#79C79B', C: '#7A8294', z: '#9FD8FF', a: '#E3A857', r: '#EE6A5A', x: '#B48EF0',
  // The super duck's headband, crest, aura (its edge, depth and tongues) and sparks; red with two
  // helpers running, blue with three or more.
  R: '#E5484D', N: '#A8323A', Q: '#FFC21A', U: '#FFE266', A: '#FFB830', u: '#FFF7CF', Z: '#C9F0FF',
  F: '#FF3D2E', T: '#FF6A55', E: '#D41F2A', t: '#FFD3C9',
  // Its hair: lit edge, shadow, glint; and in red.
  V: '#FFE680', M: '#D98E0A', n: '#FFFBEA', g: '#FF8A70', D: '#A8141C',
  q: '#3FA9F5', J: '#5EC8FF', I: '#2E8FE0', j: '#D2F2FF',
  // The Opus duck's gold: body, light, shade.
  1: '#E5A21A', 2: '#FFE58A', 3: '#7A4E08',
  // What a duck wears, as frame letters (paletteOf sets them from the helper's colour, hatInk): a hat's light 8, body 9 and shade #, gold
  // 1 2 3, what hangs free 0 (a beat late: ( or )), an Opus star *, a crown's glint ^. The picture draws the hat's own art over them (HAT_ART).
  8: '#8FD3CB', 9: '#4F8A8B', '#': '#336A75', 0: '#C6EAE4', '(': '#C6EAE4', ')': '#C6EAE4', '^': '#FFF7D6', '*': '#FFE173',
}

// A bird: its head, body and feet apart, so a pose can move them; where its eye is, to close it.
type Bird = {
  head: Frame
  body: Frame
  feet: Frame
  eye: { y: number; x: number; lid: string }
  legs: Frame[]
  quack?: (f: Frame, dy: number) => Frame
  tip?: Frame
  wing?: Frame
  // Its wing lifted, half up or right up (a grown duck's wing, a duckling's stub).
  lift?: (f: Frame, up: boolean) => Frame
  // Its tail-up dabble, and the same with a foot kicked (a duckling's own; a grown duck kicks nothing).
  kick?: Frame
  // The most its head may drop and keep its face on whole cells; how far it can rise with clear rows
  // above its head (hat and all); how far it sits up in the water.
  nod: number
  headroom: number
  float: number
  // How far it moves left to sit at the laptop or behind a page, in whole blocks.
  desk: number
  page: number
}

function birdFrom(standing: Frame, headTo: number, eye: Bird['eye'], legs: string[], extra: Partial<Bird> = {}): Bird {
  const feet = only(standing, 11, 11)

  return { head: only(standing, 0, headTo), body: only(standing, headTo + 1, 10), feet, eye, legs: legs.map(l => put(blank(), 11, 0, l)), desk: -2, page: 0, nod: 99, headroom: 0, float: 0, ...extra }
}

const GROWN = [
  '...........HHHH.....',
  '..........HiiHHH....',
  '.........HiiHHkeH...',
  '.........HHHHwkkOOOO',
  '.........HHHHHHoooo.',
  '..YY......YYYYYY....',
  '..YYLY.YLLLLYYYYY...',
  '...YYYYWWWWWWYYYYY..',
  '...YYvWWvWWvWWYYYY..',
  '...yYYvWWvWWvYYYyy..',
  '....yyyyyyyyyyyyy...',
  '......ff.....ff.....',
]
const WALKING = ['......ff...ff.......', '....ff.....ff.......', '........ffff........', '.....ff......ff.....']
const TIPPED = over(['....................', '...Y................', '...YY...............', '...YYYY.............', '...YYYYYY...........',
  '....YhYYYYY.........', '....YWWvWYYYY.......', '.....YWWWWYYYYY.....'])
const RAISED_WING = corner(['..WW', '..WWW', '...WWW', '...WWWW', '....WWWW', '.....WWW'])
// Its wing lifted: the folded wing comes off its side, half up, then right up with its feather tips, joined at the
// shoulder, behind its head, lit on its leading edge. One wing, never two.
const WING_HALF = ['', '', '', '.......WW', '.....WWWWW', '....LWWvWWW', '.....LLWWW']
const WING_UP = ['...W.W', '...WWWW.W', '....WWvWW', '....LWWvWW', '.....LWWWW', '......LWWW', '........WW']
function lifted(f: Frame, art: string[]): Frame {
  const rows = f.map((r, y) => [...r].map(c => (y >= 6 && y <= 9 && (c === 'W' || c === 'v') ? (y === 7 ? 'L' : 'Y') : c)))
  art.forEach((r, y) => [...r].forEach((c, x) => {
    const row = rows[y]
    if (c !== '.' && row !== undefined && x < row.length) row[x] = c
  }))

  return rows.map(r => r.join(''))
}
const grownQuack = (f: Frame, dy: number) => put(put(put(f, 2 + dy, 16, 'OOO'), 3 + dy, 16, '....'), 4 + dy, 15, 'oooo')
// What a helper's duck may wear, in its colour: on the crown, over the head.
export type Wear = 'beanie' | 'bow' | 'beret' | 'cap' | 'crown'
// A hat is drawn twice. On the frame (1 x) it is letters over the head's top (the text fallback's look, and what moves it with the head):
// 8 9 # its light, body and shade in the helper's colour, 1 2 3 gold, 0 what hangs free (a pompom, a bow's tails), * an Opus star, _ a
// head pixel the hat hides (shown clear). In the picture (finer, on the grid twice as fine) the duck is drawn without it, then the hat's
// own art (HAT_ART) is laid over at wherever its letters are this frame: hand-drawn, a pixel a half-pixel of the frame's. Every hat
// keeps above the eye row and a pixel clear of the eye, sits on the head's curve, and is past it by a pixel or two at most.
// The art's letters: l m s its light, body and shade; r its rim (darker, hue-shifted: the seam on the head, a brim's underside); h a
// highlight; a b c a pompom's light, body, shade; g G S R w gold light, body, shade, rim and glint; j J a jewel in the helper's colour
// and its light; q z an Opus star and its bright centre; _ cleared (a notch between a crown's points); '.' leaves what is there.
type HatArt = { x: number; y: number; rows: string[]; dangle?: { x: number; y: number; axis: 'x' | 'y'; rows: string[] } }
export type HatKind = 'duck:beanie' | 'duck:bow' | 'duck:beret' | 'duck:cap' | 'duck:crown' | 'drake:opus' | 'duckling:cap' | 'duckling:crown' | 'duckling:bow'
export const HAT_ART: Record<HatKind, HatArt> = {
  // A knit cap: a pompom on top, a ribbed crown, a folded cuff that follows the head round (lower at the back).
  'duck:beanie': { x: 16, y: 0, rows: [
    '.......______',
    '.....lllmmmmms',
    '....mmmmmmmllmlls',
    '...rllmllml',
  ], dangle: { x: 16, y: 0, axis: 'x', rows: [
    '........aab',
    '.......abbc',
  ] } },
  // A beret, tipped back: a flat puffy top with its little stalk, the edge drooping at the back.
  'duck:beret': { x: 16, y: 0, rows: [
    '.......__s___',
    '....llhllllllms',
    '....mmmmmmmmmsssr',
    '...rssr',
  ] },
  // A cap: a dome with a button and a seam, a band round the back with its buckle, a visor out over the bill.
  'duck:cap': { x: 16, y: 0, rows: [
    '......mllhllms',
    '....mllllmsmmms',
    '...smmmmmsmmmmmslm',
    '...rrrhrrr',
  ] },
  // A bow on the back of the head: two loops with a fold in each, a knot, two short tails that swing a beat late.
  'duck:bow': { x: 18, y: 0, rows: [
    '..slm...mls',
    '..smlmrmlms',
    '...sm...ms',
  ], dangle: { x: 18, y: 2, axis: 'x', rows: [
    '.....s.s',
    '....s...s',
  ] } },
  // A crown, gold whatever the helper's colour: three points, a band set with a jewel in the helper's colour, a dark rim where it sits.
  'duck:crown': { x: 17, y: 0, rows: [
    '....g.__w___g',
    '....gG_gGS_GS',
    '....GGGGJjGSS',
    '...RRRRRRR',
  ] },
  // An Opus drake's crown: the crown, a jewel either side of its centre one, and a little star pinned to its back.
  'drake:opus': { x: 17, y: 0, rows: [
    '..q.g.__w___g',
    '.qzqgG_gGS_GS',
    '..q.GGGGJjGSS',
    '..RRRRRRRR',
  ] },
  // A duckling's cap (for a beanie or a cap): a little dome, its button, a visor; the tuft hidden under it.
  'duckling:cap': { x: 16, y: 4, rows: [
    '.......mlhm',
    '.....mllllmms',
    '....mllllmsmmms',
    '...smmmmmsmmmssl',
    '...rrrhrrr',
  ] },
  // A duckling's small crown (for a beret or a crown): three points and a jewel.
  'duckling:crown': { x: 16, y: 3, rows: [
    '.....g...w...g',
    '.....gG.gGS.GS',
    '.....GGGJjGGGS',
    '.....SGGGGGGSS',
    '.....RRRRRRRRR',
  ] },
  // A duckling's little bow, by its tuft.
  'duckling:bow': { x: 17, y: 4, rows: [
    '...slm.mls',
    '...smlrlms',
    '...sms.sms',
  ] },
}
const HEAD_LETTERS = 'HiLhx'
// The 1 x letters of a hat's art, for the frame: a pixel the art covers at least half of takes the letter of its kind.
function hatLettersOf(art: HatArt): Map<string, string> {
  const cells = new Map<string, Map<string, number>>()
  const add = (x0: number, y0: number, rows: string[], dangle: boolean) => rows.forEach((r, j) => [...r].forEach((c, i) => {
    if (c === '.') return
    const key = `${(y0 + j) >> 1},${(x0 + i) >> 1}`
    const kind = c === '_' ? '_' : dangle ? '0' : 'gGSRw'.includes(c) ? ('gw'.includes(c) ? '2' : c === 'G' ? '1' : '3') : 'qz'.includes(c) ? '*' : 'lh'.includes(c) ? '8' : c === 'm' || c === 'j' || c === 'J' || c === 'a' || c === 'b' ? '9' : '#'
    const m = cells.get(key) ?? new Map<string, number>()
    m.set(kind, (m.get(kind) ?? 0) + 1)
    cells.set(key, m)
  }))
  add(art.x, art.y, art.rows, false)
  if (art.dangle !== undefined) add(art.dangle.x, art.dangle.y, art.dangle.rows, true)
  const out = new Map<string, string>()
  for (const [key, m] of cells) {
    const total = [...m.values()].reduce((a, b) => a + b, 0)
    if (total < 2) continue
    const solid = [...m].filter(([k]) => k !== '_').sort((a, b) => b[1] - a[1])
    const n = solid.reduce((a, [, v]) => a + v, 0)
    out.set(key, n >= 2 ? (solid[0]?.[0] ?? '9') : (m.get('_') ?? 0) >= 2 ? '_' : (solid[0]?.[0] ?? '9'))
  }

  return out
}
const hatLetterMaps = new Map<HatKind, Map<string, string>>()
const hatLetterMap = (kind: HatKind) => {
  let m = hatLetterMaps.get(kind)
  if (m === undefined) hatLetterMaps.set(kind, (m = hatLettersOf(HAT_ART[kind])))

  return m
}
// The frame with a hat's letters over its head (only where it has head pixels or is clear).
const hatUnder = new Map<HatKind, Map<string, string>>()
function withHat(f: Frame, kind: HatKind): Frame {
  const g = f.map(r => [...r])
  const under = new Map<string, string>()
  for (const [key, c] of hatLetterMap(kind)) {
    const [y, x] = key.split(',').map(Number) as [number, number]
    const now = g[y]?.[x]
    if (now !== undefined && (now === '.' || HEAD_LETTERS.includes(now))) {
      under.set(key, now)
      g[y]![x] = c === '_' ? '.' : c
    }
  }
  hatUnder.set(kind, under)

  return g.map(r => r.join(''))
}
export const hatKindOf = (bird: BirdKind | undefined, wear: Wear | undefined): HatKind | undefined =>
  bird === 'drake' ? 'drake:opus' : wear === undefined ? undefined : bird === 'duckling' ? (wear === 'bow' ? 'duckling:bow' : wear === 'beanie' || wear === 'cap' ? 'duckling:cap' : 'duckling:crown') : bird === 'duck' ? `duck:${wear}` : undefined
function wearing(f: Frame, wear?: Wear): Frame {
  return wear === undefined ? f : withHat(f, `duck:${wear}`)
}
// A duckling's wear, sized for its head: a cap with a visor (for a beanie or a cap), a small crown (a beret or a crown), or a little bow.
// Under a cap or a crown its tuft is hidden.
const TUFT_ROWS = [2, 3]
function ducklingWearing(f: Frame, wear?: Wear): Frame {
  const kind = hatKindOf('duckling', wear)
  if (kind === undefined) return f
  const bare = kind === 'duckling:bow' ? f : f.map((r, y) => (TUFT_ROWS.includes(y) ? r.replace(/x/g, y === 2 ? '.' : 'L') : r))

  return withHat(bare, kind)
}
const duckWearing = (wear?: Wear) => birdFrom(wearing(GROWN, wear), 4, { y: 2, x: 14, lid: 'HH' }, WALKING, { quack: grownQuack, tip: TIPPED, wing: RAISED_WING, lift: (f, up) => lifted(f, up ? WING_UP : WING_HALF) })
const DUCK = duckWearing()
// An Opus helper's duck: the grown duck, grander and prouder, with the same face. A gold crown set with
// jewels in its helper's colour (as a duckling's tuft is in it), a plume in that colour flowing back from
// it; a collar in that colour; a fuller chest, scalloped. It wears its crown, nothing else.
const OPUS = withHat([
  '...........HHHH.....',
  '..........HiiHHH....',
  '.........HiiHHkeH...',
  '.........HHHHwkkOOOO',
  '.........HHHHHHoooo.',
  '..YY......XxxxxxY...',
  '..YYLY.YLLLLYYYYYYY.',
  '...YYYYWWWWWWWYLYLYY',
  '...YYvWWvWWvWWYYLYL.',
  '...yYYvWWvWWvYYYyyy.',
  '....yyyyyyyyyyyyyy..',
  '......ff.....ff.....',
], 'drake:opus')
const drakeWearing = (_wear?: Wear) => birdFrom(OPUS, 4, { y: 2, x: 14, lid: 'HH' }, WALKING, { quack: grownQuack, tip: TIPPED, wing: RAISED_WING, lift: (f, up) => lifted(f, up ? WING_UP : WING_HALF) })
const DRAKE = drakeWearing()
// A duckling's stub wing, half and right up behind its head, its folded wing lit as it lifts; and its
// tail-up dabble, a foot kicking.
// A duckling's stub wing, half and right up behind its head, its folded wing lit as it lifts.
const DUCKLING_WING_HALF = ['', '', '', '', '', '', '........ll', '.......llll', '........ll']
const DUCKLING_WING_UP = ['', '', '', '.....l', '.....ll', '......ll', '.......lll', '........ll']
const ducklingLifted = (f: Frame, up: boolean): Frame =>
  over(f.map((r, y) => (y === 8 || y === 9 ? r.replace(/l/g, 'L') : r)), corner(up ? DUCKLING_WING_UP : DUCKLING_WING_HALF))
const DUCKLING_TIPPED = corner(['', '', '', '.....L....O', '.....LL..LLO', '......LLLLLLL', '......LLLLlLLL', '.......LLLLLLL'])
const DUCKLING_KICK = corner(['', '', '', '.....L.....O', '.....LL..LL', '......LLLLLLL', '......LLLLlLLL', '.......LLLLLLL'])
// A duckling: big head with a tuft (in its helper's colour), little body; Haiku helpers are ducklings.
const ducklingIn = (wear?: Wear) => birdFrom(
  ducklingWearing([
    CLEAR,
    CLEAR,
    '............xx......',
    '..........LLxLL.....',
    '.........LhhLLLL....',
    '.........LhLLLke....',
    '.........LLLwLkkOO..',
    '.....L....LLLLLL....',
    '.....LLL.LLlLLLLL...',
    '.....LLLLLlllLLLL...',
    '......lllllllllll...',
    '.........OO..OO.....',
  ], wear),
  6,
  { y: 5, x: 14, lid: 'LL' },
  ['........OO...OO.....', '.......OO.....OO....', '..........OOOO......', '.........OO..OO.....'],
  { desk: -4, page: -2, nod: 1, headroom: 1, float: -1, lift: ducklingLifted, tip: DUCKLING_TIPPED, kick: DUCKLING_KICK },
)
const DUCKLING = ducklingIn()

// What hangs free from a hat (a pompom, a bow's tails, letter 0) follows the head a beat late: when the head has just moved down a row it
// is still drawn a fine pixel higher on the head ('('), when it has just moved up a fine pixel lower (')'); it settles the frame after.
// The head's row is read from its cheek, `w`, against the standing pose's.
const hangs = (f: Frame) => f.some(r => r.includes('0'))
function lagged(frames: Frame[], standing: Frame, cyclic: boolean): Frame[] {
  if (!frames.some(hangs)) return frames
  const home = standing.findIndex(r => r.includes('w'))
  const rowOf = frames.map(f => {
    const y = f.findIndex(r => r.includes('w'))

    return y < 0 ? undefined : y - home
  })

  return frames.map((f, i) => {
    const before = rowOf[i === 0 ? (cyclic ? frames.length - 1 : 0) : i - 1]
    const now = rowOf[i]
    if (!hangs(f) || before === undefined || now === undefined || before === now) return f

    return f.map(r => r.replace(/0/g, now > before ? '(' : ')'))
  })
}

type Pose = { headDx?: number; headDy?: number; bodyDy?: number; feet?: Frame }
// The head drops no further than its nod, so a duckling's eye and bill stay on one cell row.
const pose = (b: Bird, p: Pose = {}): Frame =>
  over(shift(b.body, 0, p.bodyDy ?? 0), shift(b.head, p.headDx ?? 0, Math.min(b.nod, (p.headDy ?? 0) + (p.bodyDy ?? 0))), p.feet ?? b.feet)
const shut = (b: Bird, f: Frame, dy = 0, dx = 0): Frame => {
  const y = Math.min(b.nod, dy)
  return put(put(f, b.eye.y + y, b.eye.x + dx, b.eye.lid), b.eye.y + 1 + y, b.eye.x + dx, 'kk')
}

// Water from row 8 down, its crests rolling right a pixel a frame; a duck afloat sits in it.
const water = (t: number): Frame => {
  const crests = (gap: number) => Array.from({ length: 20 }, (_, x) => (((x - t + gap) % 7) + 7) % 7)
  return [...Array<string>(8).fill(CLEAR), crests(0).map(n => (n < 2 ? 'b' : 'B')).join(''), crests(4).map(n => (n === 0 ? 'b' : 'B')).join(''), 'B'.repeat(20), 'B'.repeat(20)]
}
const afloat = (f: Frame, t: number, rise = 0): Frame => over(water(t), only(shift(f, 0, rise), 0, 7))

// Props, each in blocks of its own at the top left (or the right, for the page and laptop).
const page = (lines: string[]): Frame => blank().map((r, i) => (i >= 3 && i <= 10 ? `${r.slice(0, 16)}${lines[i - 3] ?? '....'}` : r))
const PAGE = page(['PPPP', 'PppP', 'PPPP', 'PppP', 'PPPP', 'PpPP', 'PPPP', 'PPPP'])
const NEXT_PAGE = page(['PPPP', 'PPPP', 'PppP', 'PPPP', 'PppP', 'PPPP', 'PpPP', 'PPPP'])
const PAGE_EDGE = page(Array<string>(8).fill('.PP.'))
const LAPTOP: Frame = [CLEAR, '...............SSSSS', '...............S...S', '...............S...S', '...............S...S', '...............SSSSS', '................s...', '.............KKKKKKK', CLEAR, CLEAR, CLEAR, CLEAR]
const CODE = ['cc.', 'mc.', 'cmc', 'c..', 'mm.', 'cc.', 'c.m', 'mc.']
const screen = (t: number): Frame => over(LAPTOP, [CLEAR, ...[0, 1, 2, 3].map(i => `................${CODE[(t + i) % CODE.length]}.`), ...Array<string>(7).fill(CLEAR)])
const STOPWATCH: Frame = corner(['..PP', '.PPPP', '.PPPP', '..PP'])
const stopwatch = (t: number): Frame => {
  const [y, x] = ([[0, 2], [1, 3], [2, 2], [1, 1]] as const)[t % 4] ?? [0, 2]
  return put(put(STOPWATCH, y, x, 'k'), 1, 2, 'k')
}
const speedLines = (t: number): Frame => put(put(put(blank(), 6, 0, t % 2 ? 'dd' : '.d'), 8, 0, t % 2 ? '.d' : 'dd'), 10, 0, t % 2 ? 'dd' : '.d')
const bubble = (n: number): Frame => [2, 4, 6].slice(0, n).reduce((f, x) => put(put(f, 1, x, 'p'), 2, x, 'p'), corner(['.PPPPPPP', 'PPPPPPPP', 'PPPPPPPP', '.PPPPPPP']))
const PUFF = corner(['', '.....PP', '.....PP'])
const TICK = corner(['.....GG.', '....GG..', 'GG.GG...', '.GGG....'])
const HALF_TICK = corner(['', '', 'GG......', '.GG.....'])
const rain = (t: number): Frame => corner(['.CCCCCC.', 'CCCCCCCC', 'CCCCCCCC', t % 2 ? '..CbbC..' : '..bCCb..'])
const sleepZ = (t: number): Frame => {
  const x = [0, 2, 4, 5][t % 4] ?? 0
  return ['zzz', '..z', '.z.', 'zzz'].reduce((f, r, i) => put(f, i, x, r), blank())
}
const ENVELOPE = ['PPPP', 'pPPp', 'PppP', 'PPPP']
const envelope = (x: number): Frame => ENVELOPE.reduce((f, r, i) => put(f, i, x, r), blank())
const NOTICED = corner(['......a.', '......a.', '', '......a.'])
const STARTLED = corner(['......r.', '......r.', '', '......r.'])
const QUESTION = corner(['', '', '.aa.', 'a..a', '..a.', '.a..', '', '.a..'])
const DROPS: Frame = [CLEAR, CLEAR, '..b...............b.', CLEAR, 'b..................b', ...Array<string>(7).fill(CLEAR)]

type Loop = { frames: Frame[]; frameMs: number }

// ---------------------------------------------------------------- themes from outside

// Another set of creatures, drawn from a theme file (hooks/themes.ts reads and checks it). Frames are the
// ducks' size unless the theme sets its own (helpers 20 x 12, the lead's 28 x 16, times the scale), a letter a pixel, '.' clear; `palette` says what each
// letter is. The panel hands each drawing only the one helper's art it needs, so what crosses to the terminal's
// own duck view stays small.
export type ThemeEnds = {
  done: Frame
  failed: Frame
  cheer: Frame[]
  droop: Frame[]
  asleep: Frame[]
  idle: Frame[]
  // A second idle moment, alternating with `idle` (the first when absent).
  idleMove?: Frame[]
  flinch: Frame[]
  wave: Frame[]
  noticed: Frame[]
}
export type ThemeHelperArt = {
  name: string
  // Letters this helper alone uses, over the theme's palette.
  colors?: Record<string, string>
  // The pair of eye letters and the letter that closes them, for the blink while it works.
  blink?: [string, string]
  loops: Record<DuckAction, Loop>
  ends: ThemeEnds
  // Small effects drawn over the figure's clear pixels (see EffectPlay).
  effects?: EffectPlay[]
}
// An effect a helper plays: steps of pixels [x, y, letter], offsets from `at` (the anchor, in frame pixels), each step shown
// for `stepMs`, looping on its own clock. Only on the states in `on` (absent: all): the five actions, and done, failed, cheer,
// droop, asleep, idle, flinch, wave, noticed, stuck.
export type EffectPlay = { stepMs: number; steps: [number, number, string][][]; at: [number, number]; on?: string[] }
export type ThemeLeadArt = {
  rest: Frame[]
  rising: Frame[]
  // The lead at work by how many helpers run: one level for 0 or 1 helpers, up to four.
  levels: Frame[][]
  // Cells drawn over the frame while helpers run, [row, column, letter], by step (small), and more with three or more (big).
  flare?: { small: [number, number, string][][]; big: [number, number, string][][] }
}
export type ThemeMarks = { star: string; starLit: string; drop: string; dropLit: string; asked: string; told: string }
export type ThemeArt = {
  id: string
  // Pixels per 1 x pixel (absent is 1): at 4 the frames are four times as wide and tall, drawn into the same space.
  scale?: number
  // How many times bigger its picture is shown (absent is 1): more cells, each pixel a bigger crisp block.
  zoom?: number
  // A helper's picture takes this many rows as shown (absent: all its frame's): the frame's bottom rows, clear, aren't drawn.
  helperRows?: number
  palette: Record<string, string>
  // The letters of the marks drawn over a helper (an Opus star, a stuck helper's drop, "?" and "!"), from the palette.
  marks?: ThemeMarks
  // False: no star on Opus helpers.
  opusMark?: false
  // Where a stuck helper's sweat drop (row, column) and "!" or "?" (column) go.
  stuck?: { drop: [number, number]; mark: number }
  helper?: ThemeHelperArt
  lead?: ThemeLeadArt
}
const themeKey = (t: ThemeArt | undefined) => (t === undefined ? '' : `${t.id}/${t.helper?.name ?? ''}`)
export const scaleOf = (t: ThemeArt | undefined) => t?.scale ?? 1
export const zoomOf = (t: ThemeArt | undefined) => t?.zoom ?? 1
/** How many art pixels tall `rows` panel rows show at `zoom` (the cell is 4 x `scale` art pixels tall), at most the frame's `h`: the top this many rows of a frame. */
export const shownHeight = (rows: number, h: number, scale: number, zoom: number) => Math.min(h, Math.floor((rows * 4 * scale) / zoom))
/** A drawing's frame as shown: its top rows, when its theme gives a helper fewer rows than the frame's. */
export const shownFrame = (d: { frame: Frame; theme?: ThemeArt }): Frame => (d.theme?.helperRows === undefined ? d.frame : d.frame.slice(0, shownHeight(d.theme.helperRows, d.frame.length, scaleOf(d.theme), zoomOf(d.theme))))

// The panel redraws the ducks every BEAT; every frame lasts a whole number of beats, so none is shown
// longer than its neighbours (uneven frames read as lag).
const BEAT = 150

// Each action's loop for a bird, built from its poses and props.
function actions(b: Bird): Record<DuckAction, Loop> {
  const toDesk = (f: Frame) => shift(f, b.desk, 0).map(r => `${r.slice(0, 15)}.....`)
  const atDesk = (p: Pose) => toDesk(pose(b, p))
  const reading = (p: Pose, sheet: Frame) => over(shift(pose(b, p), b.page, 0), sheet)
  const swim = (f: Frame, t: number) => afloat(f, t, b.float)
  const kick = b.kick ?? b.tip
  const dip = b.tip !== undefined && kick !== undefined ? [over(water(4), b.tip), over(water(5), put(put(kick, 6, 15, 'b'), 4, 17, 'b')), over(water(6), put(put(b.tip, 4, 15, 'b'), 2, 17, 'b')), over(water(7), kick)] : [swim(pose(b, { headDy: 1 }), 4), swim(pose(b, { headDy: 1, bodyDy: 1 }), 5), swim(pose(b, { headDy: 1 }), 6), swim(pose(b), 7)]

  const stand = pose(b)
  const loops: Record<DuckAction, Loop> = {
    // Bobs, leans in, tips right under (tail up, bubbles), pops back up with a splash.
    dabble: {
      frameMs: BEAT * 2,
      frames: [swim(pose(b), 0), swim(pose(b, { bodyDy: 1 }), 1), swim(pose(b), 2), swim(pose(b, { headDy: 2 }), 3), ...dip,
        over(swim(pose(b, { bodyDy: 1 }), 8), corner(['', '', '..b', '.b', 'b'])), swim(pose(b), 9), swim(pose(b, { bodyDy: 1 }), 10), swim(pose(b), 11)],
    },
    // Reads a page, nodding along it, blinks, flips the page.
    read: {
      frameMs: BEAT * 2,
      frames: [reading({}, PAGE), reading({ headDy: 1 }, PAGE), reading({ headDy: 2 }, PAGE), reading({ headDy: 2 }, PAGE), reading({ headDy: 1 }, PAGE),
        over(shift(shut(b, pose(b)), b.page, 0), PAGE),
        reading({}, PAGE), reading({}, PAGE_EDGE), reading({}, NEXT_PAGE), reading({ headDy: 1 }, NEXT_PAGE), reading({ headDy: 2 }, NEXT_PAGE), reading({}, NEXT_PAGE)],
    },
    // Pecks hard at the keys while code scrolls up the screen.
    type: {
      frameMs: BEAT,
      frames: [over(atDesk({}), screen(0)), over(atDesk({ headDy: 2 }), screen(1)), over(atDesk({}), screen(1)), over(atDesk({ headDy: 2 }), screen(2)),
        over(atDesk({}), screen(3)), over(atDesk({ headDy: 1 }), screen(3)), over(toDesk(shut(b, pose(b))), screen(3)), over(atDesk({ headDy: 2 }), screen(4))],
    },
    // Runs on the spot, bobbing, speed lines behind and a stopwatch ticking.
    run: {
      frameMs: BEAT,
      frames: [0, 1, 2, 3, 4, 5, 6, 7].map(t => over(speedLines(t), stopwatch(Math.floor(t / 2)), pose(b, { headDy: t % 2, bodyDy: t % 2, feet: b.legs[t % 4] }))),
    },
    // Thinks (a bubble fills with dots), crouches, pops up with a quack.
    think: {
      frameMs: BEAT * 2,
      frames: [pose(b), pose(b), shut(b, pose(b)), pose(b), over(PUFF, pose(b)), over(bubble(0), pose(b)), over(bubble(1), pose(b)), over(bubble(2), pose(b)),
        over(bubble(3), pose(b)), over(bubble(3), pose(b)), over(pose(b, { headDy: 2, bodyDy: 1 }), b.feet),
        ...(b.quack !== undefined ? [b.quack(pose(b), 0), b.quack(pose(b), 0)] : [pose(b, { headDy: 1 }), pose(b)]), pose(b, { headDy: 1 }), pose(b), pose(b)],
    },
  }

  return Object.fromEntries(Object.entries(loops).map(([name, loop]) => [name, { ...loop, frames: lagged(loop.frames, stand, true) }])) as Record<DuckAction, Loop>
}

// What a bird does when its helper finishes, and the pose it rests in after.
function endings(b: Bird) {
  const happy = shut(b, pose(b))
  // Up off its shadow: the body lifts, the head as far as the clear rows above it allow (never cut off).
  const airborne = put(pose(b, { bodyDy: -1, headDy: 1 - b.headroom, feet: blank() }), 11, 6, 'dddddddd')
  const crouch = over(pose(b, { headDy: 1, bodyDy: 1 }), b.feet)
  const flapping = (up: boolean) => (b.lift !== undefined ? b.lift(shut(b, airborne, -b.headroom), up) : airborne)
  const sad = pose(b, { headDy: 2 })

  const stand = pose(b)
  const seq = (frames: Frame[], cyclic = false) => lagged(frames, stand, cyclic)

  return {
    done: over(happy, TICK),
    failed: over(sad, rain(0)),
    // Crouch, hop up flapping, land in a crouch, the tick draws in.
    cheer: seq([crouch, flapping(true), flapping(false), crouch, over(happy, HALF_TICK), over(happy, TICK), over(happy, TICK), over(happy, TICK)]),
    // The head sinks and a cloud rolls in to rain on it.
    droop: seq([pose(b, { headDy: 1 }), sad, over(sad, rain(0)), over(sad, rain(1)), over(sad, rain(0)), over(sad, rain(1)), over(sad, rain(0)), over(sad, rain(1))]),
    // Eyes shut, head nodding, z's drifting up: quiet so long it may be stuck.
    asleep: seq([0, 1, 2, 3].map(t => over(shut(b, pose(b, { headDy: t < 2 ? 1 : 2 }), t < 2 ? 1 : 2), sleepZ(t))), true),
    // Now and then, between loops: a wing stretch, a preen, a shake.
    idle: [
      seq(b.lift !== undefined
        ? [b.lift(pose(b), false), b.lift(pose(b), true), b.lift(pose(b), true), b.lift(pose(b), false), pose(b), b.lift(pose(b), false), b.lift(pose(b), true), b.lift(pose(b), false), pose(b)]
        : [pose(b, { headDy: 1 }), pose(b), pose(b, { headDy: 1 }), pose(b)]),
      seq([pose(b, { headDy: 1 }), pose(b, { headDx: -2, headDy: 3 }), pose(b, { headDx: -2, headDy: 3 }), pose(b, { headDx: -2, headDy: 2 }), pose(b, { headDy: 1 }), pose(b)]),
    ],
    shake: [shift(pose(b), -2, 0), over(shift(pose(b), 2, 0), DROPS), shift(pose(b), -2, 0), over(shift(pose(b), 2, 0), DROPS), pose(b)],
    // A step failed: it startles, jolting side to side under a red "!".
    flinch: seq([shift(pose(b), -2, 0), over(shift(pose(b), 2, 0), STARTLED), over(shift(pose(b), -2, 0), STARTLED), over(pose(b, { headDy: 1 }), STARTLED), over(pose(b), STARTLED)]),
    // Waiting for the person's OK: it waves (a duckling bobs its head) under an amber "?".
    wave: b.lift !== undefined
      ? seq([over(b.lift(pose(b), true), QUESTION), over(b.lift(pose(b), false), QUESTION), over(b.lift(pose(b), true), QUESTION), over(b.lift(pose(b), false), QUESTION)], true)
      : seq([over(pose(b, { headDy: 1 }), QUESTION), over(pose(b), QUESTION)], true),
    // A message lands: the duck spots it and hops, a "!" pops up.
    noticed: seq([over(pose(b), envelope(4)), over(airborne, NOTICED), over(crouch, NOTICED), over(pose(b), NOTICED), pose(b)]),
  }
}

// Built the first time it's asked for, not as the file loads: the terminal draws each duck with this
// file too (duck-view.tsx), and must load it within a second.
const once = <T,>(make: () => T) => {
  let made: T | undefined

  return () => (made ??= make())
}

const BIRDS = { duck: DUCK, duckling: DUCKLING, drake: DRAKE } as const
export type BirdKind = keyof typeof BIRDS
const LOOPS = { duck: once(() => actions(DUCK)), duckling: once(() => actions(DUCKLING)), drake: once(() => actions(DRAKE)) }
const ENDINGS = { duck: once(() => endings(DUCK)), duckling: once(() => endings(DUCKLING)), drake: once(() => endings(DRAKE)) }

// Every loop and pose, for the tests to hold to the size and colours.
export function duckFrames(): Frame[] {
  return [
    ...[LOOPS.duck(), LOOPS.duckling(), LOOPS.drake()].flatMap(l => Object.values(l).flatMap(a => a.frames)),
    ...[ENDINGS.duck(), ENDINGS.duckling(), ENDINGS.drake()].flatMap(e => [e.done, e.failed, ...e.cheer, ...e.droop, ...e.asleep, ...e.idle.flat(), ...e.shake, ...e.flinch, ...e.wave, ...e.noticed]),
  ]
}
export const DUCK_PALETTE = DUCK_COLORS

// How long a finished helper's duck reacts, and a message takes to land, before things settle.
export const REACT_MS = BEAT * 2 * 8
export const NOTE_MS = BEAT * 2 * 8
// How quiet a helper is (since its last step ended) before its duck slows down, then dozes off.
export const SLOW_MS = 40000
export const ASLEEP_MS = 180000
// How long a duck startles after a step fails.
export const FLINCH_MS = BEAT * 5
const IDLE_EVERY_MS = 9000

// What to draw for one duck now.
export type DuckScene = {
  at: number
  bird: BirdKind
  action: DuckAction
  // The helper's id, so ducks of the same job don't move in step; its colour for the scarf or tuft.
  seed?: string
  color?: string
  // How long since its last step ended; since your last message; since it finished, and how.
  quietMs?: number
  noteMs?: number
  ended?: { ok: boolean; ms: number }
  // Since its last step failed; whether it waits for the person's OK; the person's calm setting.
  failedMs?: number
  isAsking?: boolean
  isCalm?: boolean
  // Still (its first frame) when false.
  isMoving?: boolean
  // Which breed a grown duck is (BREEDS), and what it wears on its crown.
  breed?: number
  wear?: Wear
  // On Opus: a small gold star by it, so the costly ones show at a glance.
  isOpus?: boolean
  // Taken for stuck: asked where it is (a sweat drop and an amber "?"), or the lead duck told (a red "!").
  stuck?: 'asked' | 'told'
  // A theme's art for this helper in place of the duck (a theme file's; ducks are the built-in one).
  theme?: ThemeArt
}

const startOf = (seed: string | undefined) => [...(seed ?? '')].reduce((n, ch) => (n * 31 + (ch.codePointAt(0) ?? 0)) % 100003, 0)
const frameAt = (loop: Loop, at: number, start = 0, slower = 1) => loop.frames[(Math.floor(at / (loop.frameMs * slower)) + start) % loop.frames.length] ?? loop.frames[0] ?? blank()

// A duck's or duckling's loops and endings with what it wears; built the first time one wears it.
const WORN = new Map<string, { loops: Record<DuckAction, Loop>; ends: ReturnType<typeof endings> }>()
function kitOf(s: DuckScene) {
  const art = s.theme?.helper
  if (art !== undefined) return { loops: art.loops, ends: { ...art.ends, idle: [art.ends.idle, art.ends.idleMove ?? art.ends.idle], shake: art.ends.idle } as unknown as ReturnType<typeof endings> }
  if (s.wear === undefined) return { loops: LOOPS[s.bird](), ends: ENDINGS[s.bird]() }
  const key = `${s.bird}|${s.wear}`
  let kit = WORN.get(key)
  if (kit === undefined) {
    const b = s.bird === 'duck' ? duckWearing(s.wear) : s.bird === 'drake' ? drakeWearing(s.wear) : ducklingIn(s.wear)
    kit = { loops: actions(b), ends: endings(b) }
    WORN.set(key, kit)
  }

  return kit
}

const pick = (s: DuckScene): Frame => pickState(s).frame

// The frame, and which state it is of: an action (dabble...think), or done, failed, cheer, droop, asleep, idle, flinch, wave, noticed, stuck.
function pickState(s: DuckScene): { frame: Frame; state: string } {
  const kit = kitOf(s)
  const loop = kit.loops[s.action]
  const end = kit.ends
  if (s.ended !== undefined) {
    const steps = s.ended.ok ? end.cheer : end.droop
    if (s.ended.ms < REACT_MS) return { frame: steps[Math.min(steps.length - 1, Math.floor(s.ended.ms / (REACT_MS / steps.length)))] ?? end.done, state: s.ended.ok ? 'cheer' : 'droop' }
    return s.ended.ok ? { frame: end.done, state: 'done' } : { frame: end.failed, state: 'failed' }
  }
  if (s.isMoving === false) return { frame: loop.frames[0] ?? blank(), state: s.action }
  if (s.isAsking === true) return { frame: frameAt({ frames: end.wave, frameMs: BEAT * 2 }, s.at), state: 'wave' }
  const quiet = s.quietMs ?? 0
  if (quiet >= ASLEEP_MS) return { frame: frameAt({ frames: end.asleep, frameMs: BEAT * 4 }, s.at), state: 'asleep' }
  const start = startOf(s.seed)
  if (s.noteMs !== undefined && s.noteMs < NOTE_MS) {
    // The envelope flies in over what it's doing, a block at a time, then the duck spots it.
    const flying = Math.floor(s.noteMs / (BEAT * 2))
    if (flying < 3) return { frame: over(frameAt(loop, s.at, start), scaled(envelope(flying * 2), scaleOf(s.theme))), state: s.action }
    return { frame: end.noticed[Math.min(end.noticed.length - 1, flying - 3)] ?? pose(BIRDS[s.bird]), state: 'noticed' }
  }
  if (s.failedMs !== undefined && s.failedMs < FLINCH_MS) return { frame: end.flinch[Math.min(end.flinch.length - 1, Math.floor(s.failedMs / (FLINCH_MS / end.flinch.length)))] ?? pose(BIRDS[s.bird]), state: 'flinch' }
  // Calm (the person's choice): half speed, no idle moments.
  if (s.isCalm === true) return { frame: blinking(s, frameAt(loop, s.at, start, quiet >= SLOW_MS ? 4 : 2), start), state: s.action }
  // Every so often (at its own moment) it stops for a stretch, a preen, or a shake on the water.
  const into = (s.at + start * 97) % IDLE_EVERY_MS
  const round = Math.floor((s.at + start * 97) / IDLE_EVERY_MS)
  const clip = s.action !== 'dabble' || s.theme?.helper !== undefined ? (end.idle[round % end.idle.length] ?? []) : end.shake.map((f, t) => afloat(f, t, BIRDS[s.bird].float))
  if (quiet < SLOW_MS && into < clip.length * BEAT) return { frame: clip[Math.floor(into / BEAT)] ?? loop.frames[0] ?? blank(), state: 'idle' }

  return { frame: blinking(s, frameAt(loop, s.at, start, quiet >= SLOW_MS ? 2 : 1), start), state: s.action }
}

// A themed helper blinks now and then as it works, each at its own moment: the pair of eye letters in the
// head's rows closed for a beat.
const BLINK_EVERY_MS = 3300
function blinking(s: DuckScene, frame: Frame, start: number): Frame {
  const blink = s.theme?.helper?.blink
  if (blink === undefined || (s.at + start * 53) % BLINK_EVERY_MS >= BEAT) return frame
  const [eye, lid] = blink

  const head = 8 * scaleOf(s.theme) // the head's rows: the top 8 pixels of a 1 x frame, whatever its size

  return frame.map((row, y) => (y < head ? row.split(eye + eye).join(lid + lid) : row))
}

// One row of a drawing, as runs of one style each.
export type Run = { text: string; color?: string; backgroundColor?: string }

// How wide a duck is, in cells (a theme may set its own frame size: themes.ts helperColumns).
export const CREATURE_WIDTH = 10

// The octant for each set of lit pixels (bit 2y + x of a cell's 2 x 4): the octant block in order,
// except where an older block or quadrant character already draws that shape.
const SHAPES: Record<number, number> = {
  0: 0x20, 1: 0x1cea8, 2: 0x1ceab, 3: 0x1fb82, 5: 0x2598, 10: 0x259d, 15: 0x2580, 20: 0x1fbe6, 40: 0x1fbe7, 63: 0x1fb85, 64: 0x1cea3,
  80: 0x2596, 85: 0x258c, 90: 0x259e, 95: 0x259b, 128: 0x1cea0, 160: 0x2597, 165: 0x259a, 170: 0x2590, 175: 0x259c, 192: 0x2582,
  240: 0x2584, 245: 0x2599, 250: 0x259f, 252: 0x2586, 255: 0x2588,
}
const OCTANTS: string[] = []
for (let mask = 0, next = 0x1cd00; mask < 256; mask++) OCTANTS.push(String.fromCodePoint(SHAPES[mask] ?? next++))

// The panel's background, for picking the nearest colour to a clear pixel.
const BACKGROUND = '#0D0F12'
const distance = (a: string, b: string) =>
  [1, 3, 5].reduce((sum, i) => sum + (parseInt(a.slice(i, i + 2), 16) - parseInt(b.slice(i, i + 2), 16)) ** 2, 0)

// One cell: its 8 pixels' colours (undefined clear) in at most two, the fewest-used folded into the nearest kept.
function cell(pixels: (string | undefined)[]): Run {
  const counts = new Map<string | undefined, number>()
  for (const p of pixels) counts.set(p, (counts.get(p) ?? 0) + 1)
  let kept = [...counts.keys()].sort((a, b) => (counts.get(b) ?? 0) - (counts.get(a) ?? 0) || (a === undefined ? 1 : 0) - (b === undefined ? 1 : 0)).slice(0, 2)
  const clear = counts.get(undefined) ?? 0
  if (counts.size > 2 && clear > 0 && !kept.includes(undefined) && clear >= Math.min(...kept.map(k => counts.get(k) ?? 0))) kept = [kept[0], undefined]
  const nearest = (p: string | undefined) => (kept.includes(p) ? p : kept.reduce((best, k) => (distance(p ?? BACKGROUND, k ?? BACKGROUND) < distance(p ?? BACKGROUND, best ?? BACKGROUND) ? k : best)))
  const [color, backgroundColor] = kept.filter((k): k is string => k !== undefined)
  let mask = 0
  pixels.forEach((p, i) => {
    if (color !== undefined && nearest(p) === color) mask |= 1 << i
  })
  return { text: OCTANTS[mask] ?? ' ', ...(color !== undefined && mask > 0 ? { color } : {}), ...(backgroundColor !== undefined && mask < 255 ? { backgroundColor } : {}) }
}

// The breeds a grown helper duck comes in: what each
// recolours of the classic yellow duck. Head H and its light i, body Y, its light L and shade y, wing W
// and its mark v, bill O and o, feet f, cheek w (only the yellow and white ducks blush).
export const BREEDS: { name: string; colors: Record<string, string> }[] = [
  { name: 'Classic', colors: {} },
  { name: 'Mallard', colors: { H: '#2F6E4C', i: '#5A9C78', h: '#A8957F', Y: '#8C7764', L: '#A8957F', y: '#61503F', W: '#A9A8A2', v: '#4A6CC0', O: '#D9B84A', o: '#AE8F2E', f: '#E8823A', w: '#2F6E4C' } },
  { name: 'Mallard hen', colors: { H: '#9C7D5E', i: '#C2A687', h: '#B09272', Y: '#937352', L: '#B09272', y: '#67503B', W: '#86694E', v: '#4A6CC0', O: '#D98A3E', o: '#A5612A', f: '#E8823A', w: '#9C7D5E' } },
  { name: 'Pekin', colors: { H: '#F3EFE4', i: '#FFFFFF', h: '#FFFFFF', Y: '#F3EFE4', L: '#FFFFFF', y: '#D3CAB8', W: '#E6E0D3', v: '#C8BFAC', O: '#F2994A', o: '#C7702C', f: '#F2994A', w: '#F7C3B0' } },
  { name: 'Khaki', colors: { H: '#7C7150', i: '#A39878', h: '#C9B189', Y: '#B59A6E', L: '#C9B189', y: '#86704C', W: '#A58A62', v: '#6E5A3E', O: '#6B6A4E', o: '#4E4D38', f: '#B0763C', w: '#7C7150' } },
  { name: 'Black', colors: { H: '#4A514C', i: '#7A9C88', h: '#5E6661', Y: '#4A514C', L: '#5E6661', y: '#323733', W: '#555C57', v: '#3E6A55', O: '#3F4140', o: '#2C2E2D', f: '#3F4140', w: '#4A514C' } },
]

// The palettes the grown ducks (Sonnet ducks, Opus drakes) are drawn in. Each has all six breeds' body colours
// (head H and its light i, h, body Y and its light L and shade y, wing W and its mark v), fourteen hat and
// plume colours (x; its shade is darker x) and the Opus crown's three golds (letters 1, 2, 3). Face letters
// (eye, bill, feet) and the blush are the breed's own in every palette. A helper's hat colour belongs to one
// palette only, so its colour says which palette it is drawn in (paletteOfColor); a colour in none (the lead
// duck's gold, Haiku's ducklings, a theme) is drawn in the breeds above.
type Body = { H: string; i: string; h: string; Y: string; L: string; y: string; W: string; v: string }
export type DuckPalette = { name: string; breeds: Body[]; accents: string[]; crown: { 1: string; 2: string; 3: string } }
const body = (H: string, i: string, h: string, Y: string, L: string, y: string, W: string, v: string): Body => ({ H, i, h, Y, L, y, W, v })
export const DUCK_PALETTES: DuckPalette[] = [
  {
    name: 'Natural duck tones',
    // breeds in BREEDS order: Classic, Mallard, Mallard hen, Pekin, Khaki, Black
    breeds: [
      body('#F2CB55', '#FBEBA8', '#FBEBA8', '#F2CB55', '#FBEBA8', '#D9A93A', '#E5B845', '#C79A2C'),
      body('#2E6B4F', '#5C9A7A', '#A39A8A', '#7E7567', '#A39A8A', '#5A5246', '#A6A49C', '#44639E'),
      body('#9A7B5C', '#BE9F7F', '#B09272', '#8E6F50', '#B09272', '#634C37', '#7E6248', '#4B6896'),
      body('#F1ECDD', '#FFFDF5', '#FFFDF5', '#F1ECDD', '#FFFDF5', '#D2C8B2', '#E4DDCB', '#C9BFA8'),
      body('#8A7B55', '#A99A74', '#CDB88D', '#B89F72', '#CDB88D', '#8A7350', '#A58B62', '#735F40'),
      body('#3F4A46', '#5E8571', '#55605B', '#3D4541', '#55605B', '#2A302D', '#4A534F', '#3F6A58'),
    ],
    accents: ['#4F8A8B', '#C8795F', '#8BA05E', '#6A8CAF', '#D49A55', '#8B6F9C', '#7FA6B8', '#B5584E', '#7DA58A', '#6E79A8', '#B1A253', '#A47B8C', '#D9A08E', '#8F9AA3'],
    crown: { 1: '#D4A02E', 2: '#F2DC96', 3: '#75531A' },
  },
  {
    name: 'Soft muted pastels',
    // breeds in BREEDS order: Classic, Mallard, Mallard hen, Pekin, Khaki, Black
    breeds: [
      body('#F8E6A3', '#FFF6D6', '#FFF6D6', '#F8E6A3', '#FFF6D6', '#E6CF86', '#F3D98C', '#DDBF70'),
      body('#8FB8A2', '#B3D2C2', '#D8D3DD', '#BDB7C2', '#D8D3DD', '#9C96A6', '#C9C6CE', '#8FA6D4'),
      body('#D2B79C', '#E6D3BF', '#E2CFBA', '#C9AE92', '#E2CFBA', '#A58C73', '#BC9F83', '#9FB3D2'),
      body('#FBF7EE', '#FFFFFF', '#FFFFFF', '#F7F2E6', '#FFFFFF', '#E2DACA', '#EEE8DA', '#D8CFBC'),
      body('#BFB38F', '#D6CCAE', '#EBDFC0', '#DCCBA2', '#EBDFC0', '#B8A37C', '#CDB98F', '#A8946D'),
      body('#7C8693', '#A3B4B2', '#9AA3AE', '#7E8794', '#9AA3AE', '#5F6772', '#8C95A0', '#7FA595'),
    ],
    accents: ['#8FCFC4', '#F0B4CC', '#BFDDA0', '#A6C4F0', '#F5C9A0', '#CDB4E8', '#A6DCEB', '#F2A9AE', '#B4E6CC', '#B9B8F0', '#E3E5A0', '#D8BFD8', '#F6C7D9', '#C3CCD8'],
    crown: { 1: '#EEC95C', 2: '#FFF0B8', 3: '#A98234' },
  },
  {
    name: 'Grounded current hues',
    // breeds in BREEDS order: Classic, Mallard, Mallard hen, Pekin, Khaki, Black
    breeds: [
      body('#E1C049', '#F5ECBF', '#F5ECBF', '#E1C049', '#EBD785', '#D69D48', '#D9A842', '#B78135'),
      body('#38654D', '#639379', '#A29585', '#86776A', '#A29585', '#5C5044', '#A8A7A3', '#5C74AE'),
      body('#937D67', '#BAA68F', '#A7927B', '#8A735B', '#A7927B', '#615041', '#7E6956', '#5C74AE'),
      body('#F2EFE5', '#FFFFFF', '#FFFFFF', '#F2EFE5', '#FFFFFF', '#D2CAB9', '#E5E0D4', '#C4BEB0'),
      body('#766E56', '#9D957E', '#C0AF92', '#AB9878', '#C0AF92', '#7E6E54', '#9C886B', '#675945'),
      body('#4B504C', '#7F9789', '#5F6561', '#4B504C', '#5F6561', '#333633', '#565B57', '#456355'),
    ],
    accents: ['#6AA19A', '#C890A8', '#91B17C', '#86A2CA', '#C79978', '#B78BC5', '#75B1C5', '#C58389', '#84BEA4', '#9B9AD0', '#AEB175', '#AA94AA', '#DCAABC', '#9EA5AF'],
    crown: { 1: '#C4922C', 2: '#EDDB9C', 3: '#7A4E08' },
  },
  {
    name: 'Forest dusk',
    // breeds in BREEDS order: Classic, Mallard, Mallard hen, Pekin, Khaki, Black
    breeds: [
      body('#DBBC7F', '#EBD9A8', '#EBD9A8', '#DBBC7F', '#EBD9A8', '#B89A5E', '#D3B070', '#B58E48'),
      body('#5E8C6E', '#83C092', '#A6B0A0', '#859289', '#A6B0A0', '#5C6A62', '#9DA9A0', '#7FBBB3'),
      body('#A8805F', '#C9A383', '#BC9672', '#9A7656', '#BC9672', '#6F5440', '#8A6A4D', '#7FBBB3'),
      body('#E8E1CC', '#F5F1E3', '#E8E1CC', '#D3C6AA', '#E8E1CC', '#A89F88', '#DDD3BA', '#B7AD93'),
      body('#8C7E5A', '#AC9F7A', '#CBB88C', '#B39C70', '#CBB88C', '#8A7350', '#A58B62', '#735F40'),
      body('#4F5B58', '#7FA08F', '#5F6C68', '#4A5552', '#5F6C68', '#374145', '#55625E', '#5E8C7C'),
    ],
    accents: ['#83C092', '#E67E80', '#A7C080', '#7FBBB3', '#E69875', '#D699B6', '#7A9DB8', '#C9776F', '#9BB58A', '#8E8EB5', '#D3B96A', '#A98BA0', '#E0A9A0', '#859289'],
    crown: { 1: '#D8AE5A', 2: '#F0DDAA', 3: '#7C5A24' },
  },
]

// The palette a hat colour belongs to, with its place among the palette's fourteen; undefined for a colour no palette has.
const accentAt = new Map<string, { palette: DuckPalette; at: number }>(DUCK_PALETTES.flatMap(palette => palette.accents.map((a, at) => [a.toLowerCase(), { palette, at }] as const)))
export const paletteOfColor = (color: string) => accentAt.get(color.toLowerCase())

// ---------------------------------------------------------------- what a duck wears, in colour

const rgbOf = (hex: string) => [1, 3, 5].map(at => parseInt(hex.slice(at, at + 2), 16) || 0) as [number, number, number]
const hexOf = (r: number, g: number, b: number) => `#${[r, g, b].map(v => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('')}`
function toHsl(hex: string): [number, number, number] {
  const [r, g, b] = rgbOf(hex).map(v => v / 255) as [number, number, number]
  const hi = Math.max(r, g, b)
  const lo = Math.min(r, g, b)
  const l = (hi + lo) / 2
  if (hi === lo) return [0, 0, l]
  const d = hi - lo
  const s = l > 0.5 ? d / (2 - hi - lo) : d / (hi + lo)
  const h = hi === r ? (g - b) / d + (g < b ? 6 : 0) : hi === g ? (b - r) / d + 2 : (r - g) / d + 4

  return [h * 60, s, l]
}
function fromHsl(h: number, s: number, l: number): string {
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s
  const p = 2 * l - q
  const at = (t: number) => {
    const u = (t + 360) % 360 / 360
    const v = u < 1 / 6 ? p + (q - p) * 6 * u : u < 0.5 ? q : u < 2 / 3 ? p + (q - p) * (2 / 3 - u) * 6 : p

    return v * 255
  }

  return hexOf(at(h + 120), at(h), at(h - 120))
}
// A hue turned toward another, by at most `by` degrees.
const turn = (h: number, to: number, by: number) => {
  const d = ((to - h + 540) % 360) - 180

  return h + Math.max(-by, Math.min(by, d))
}
// A hat's inks from its helper's colour, kept rich (the colour as it is, a touch more saturated): its light turned toward yellow, its
// shade and rim darker and turned toward violet (hue-shifted, never black), a highlight, a pompom's lighter tints, and the jewel. Gold is
// one bright ramp for every palette (light, body, shade toward orange, a red-brown rim), so a crown always reads as gold; it stands off a
// gold or pale head by its dark rim, not by dulling the gold.
export const HAT_GOLD = { w: '#FFF7D6', g: '#FFE173', G: '#F7B92B', S: '#C9781A', R: '#6B2F1E' }
const hatInks = new Map<string, Record<string, string>>()
export function hatInk(color: string): Record<string, string> {
  const hit = hatInks.get(color)
  if (hit !== undefined) return hit
  const [h, s0, l] = toHsl(color)
  const s = Math.min(1, s0 * 1.15 + 0.03)
  const ink: Record<string, string> = {
    m: color,
    l: fromHsl(turn(h, 55, 10), s * 0.95, Math.min(0.9, l + 0.12)),
    h: fromHsl(turn(h, 55, 16), s * 0.75, Math.min(0.95, l + 0.25)),
    s: fromHsl(turn(h, 265, 12), Math.min(0.8, s * 1.05), Math.max(0.12, l - (l > 0.68 ? 0.2 : 0.14))),
    r: fromHsl(turn(h, 265, 20), Math.min(0.62, s * 0.95), Math.max(0.1, Math.min(0.3, l - 0.3))),
    a: fromHsl(turn(h, 55, 20), s * 0.35, 0.95),
    b: fromHsl(turn(h, 55, 14), s * 0.45, 0.84),
    c: fromHsl(turn(h, 265, 10), s * 0.5, 0.66),
    j: fromHsl(h, Math.min(1, s * 1.3 + 0.12), Math.max(0.36, Math.min(0.55, l))),
    J: fromHsl(turn(h, 55, 10), Math.min(1, s * 1.1 + 0.1), Math.max(0.62, Math.min(0.82, l + 0.2))),
    ...HAT_GOLD,
    q: HAT_GOLD.g,
    z: '#FFFFFF',
  }
  if (hatInks.size > 200) hatInks.clear()
  hatInks.set(color, ink)

  return ink
}
// The frame's hat letters in a helper's colours, for the text fallback (finer draws the hat's own art instead).
const hatTextLetters = (color: string): Record<string, string> => {
  const k = hatInk(color)

  return { 8: k.l!, 9: k.m!, '#': k.s!, 0: k.b!, '(': k.b!, ')': k.b!, 1: HAT_GOLD.G, 2: HAT_GOLD.g, 3: HAT_GOLD.S, '^': HAT_GOLD.w, '*': HAT_GOLD.g }
}
const darker = (hex: string) =>
  `#${[1, 3, 5].map(at => Math.round((parseInt(hex.slice(at, at + 2), 16) || 0) * 0.7).toString(16).padStart(2, '0')).join('')}`
const paletteOf = (color: string, breed = 0, theme?: ThemeArt, bird?: BirdKind): Record<string, string> => {
  if (theme !== undefined) return { ...theme.palette, ...(theme.helper?.colors ?? {}) }
  const base: Record<string, string> = { ...DUCK_COLORS, ...(BREEDS[breed]?.colors ?? {}), x: color, X: darker(color) }
  const own = paletteOfColor(color)?.palette
  const wears = own?.breeds[breed]
  // The palette's body and crown colours; a cheek that matched the head (a breed that does not blush) follows the new head.
  const p = own === undefined || wears === undefined ? base : { ...base, ...wears, ...(base.w === base.H ? { w: wears.H } : {}), 1: own.crown[1], 2: own.crown[2], 3: own.crown[3] }

  return bird === undefined ? p : { ...p, ...hatTextLetters(color) }
}

// The letters a hat puts on the frame.
const HAT_FRAME = '89#123*^0()'
const HAT_MAIN = '89#123*^'
// The built-in duck drawn finer with its hat: the frame without the hat (the head as it is under it) through finer, then the hat's art
// laid over where its letters are this frame (found by matching them to the standing pose's), a pixel at a time on the finer grid.
// The art goes only on what the hat, the head or clear had in the frame: never over the face, a prop or a mark.
function finerDuck(frame: Frame, palette: Record<string, string>, bird: BirdKind | undefined, wear: Wear | undefined, color: string, wind?: number) {
  const kind = hatKindOf(bird, wear)
  const letters = kind === undefined ? undefined : hatLetterMap(kind)
  if (kind === undefined || letters === undefined || !frame.some(r => [...r].some(c => HAT_FRAME.includes(c)))) return finer(frame, palette, DUCK_LOOK, wind)
  const at = (y: number, x: number) => frame[y]?.[x] ?? '.'
  const mine: [number, number][] = []
  frame.forEach((r, y) => [...r].forEach((c, x) => {
    if (HAT_MAIN.includes(c)) mine.push([y, x])
  }))
  // Where the hat is: the shift of the standing pose's letters that holds every hat letter here, and most of the rest.
  let best: { dx: number; dy: number; score: number } | undefined
  for (let dy = -4; dy <= 4; dy++) {
    for (let dx = -4; dx <= 4; dx++) {
      if (!mine.every(([y, x]) => { const c = letters.get(`${y - dy},${x - dx}`); return c !== undefined && c !== '0' && c !== '_' })) continue
      let score = 0
      for (const [key, c] of letters) {
        const [y, x] = key.split(',').map(Number) as [number, number]
        if (c !== '0' && c !== '_' && HAT_FRAME.includes(at(y + dy, x + dx))) score++
      }
      if (best === undefined || score > best.score) best = { dx, dy, score }
    }
  }
  if (best === undefined) return finer(frame.map(r => [...r].map(c => (HAT_FRAME.includes(c) ? '.' : c)).join('')), palette, DUCK_LOOK, wind)
  const { dx, dy } = best
  const under = hatUnder.get(kind)
  // Under the hat, the head as it was (a pixel the hat hides, clear on the frame, comes back too, so the head is drawn whole beneath).
  const bare = frame.map((r, y) => [...r].map((c, x) => {
    const key = `${y - dy},${x - dx}`
    return HAT_FRAME.includes(c) || (c === '.' && letters.get(key) === '_') ? (under?.get(key) ?? '.') : c
  }).join(''))
  const fine = finer(bare, palette, DUCK_LOOK, wind)
  const art = HAT_ART[kind]
  const ink = hatInk(color)
  const W = fine.width
  const colors = fine.colors.slice()
  const glints = new Set<number>()
  frame.forEach((r, y) => [...r].forEach((c, x) => {
    if (c === '^') glints.add(x)
  }))
  const lag = frame.some(r => r.includes('(')) ? -1 : frame.some(r => r.includes(')')) ? 1 : 0
  const brighter: Record<string, string> = { S: 'G', G: 'g', g: 'w', q: 'w', R: 'R', w: 'w', z: 'z' }
  const lay = (x0: number, y0: number, rows: string[]) => rows.forEach((row, j) => [...row].forEach((c0, i) => {
    if (c0 === '.') return
    const fy = y0 + j + 2 * dy
    const fx = x0 + i + 2 * dx
    const y = fy >> 1
    const x = fx >> 1
    if (fy < 0 || fx < 0 || y >= frame.length || x >= (frame[0]?.length ?? 0)) return
    const c1 = at(y, x)
    if (!(c1 === '.' || HAT_FRAME.includes(c1) || HEAD_LETTERS.includes(c1))) return
    const c = glints.has(x) && brighter[c0] !== undefined ? (brighter[c0] ?? c0) : c0
    const hex = c === '_' ? undefined : ink[c]
    for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) colors[(fy * 2 + a) * W + fx * 2 + b] = hex
  }))
  lay(art.x, art.y, art.rows)
  if (art.dangle !== undefined) lay(art.dangle.x + (art.dangle.axis === 'x' ? -Math.abs(lag) : 0), art.dangle.y + (art.dangle.axis === 'y' ? lag : 0), art.dangle.rows)

  return { ...fine, colors }
}

// A duck as drawn now: its frame, in its helper's colour and breed.
// `fx`: the built-in ducks' touch-ups for this picture (polish.ts): state and time for a helper, the aura-free frame for the lead.
export type Drawing = { frame: Frame; color: string; breed?: number; theme?: ThemeArt; wind?: number; fx?: Polish; bird?: BirdKind; wear?: Wear }

// The same duck as a picture, every pixel its own colour. A PNG, each pixel 8 x 8 so the
// terminal shows it crisp, base64; made once a frame.
const pictures = new Map<string, string>()
// The picture's colours with the touch-ups (polish.ts) over them; as finer drew them when the drawing has none.
function polished(d: Drawing, colors: Colors, width: number): Colors {
  const fx = d.fx
  if (fx === undefined) return colors
  if (fx.kind === 'lead') return polishLead(colors, width, d.frame, fx)

  return polishHelper(colors, d.frame, fx, helperKit(fx))
}
// A kind of duck's own pictures in the given states, to find where its effects have room (polish.ts asks once per kind).
const helperKit = (fx: Extract<Polish, { kind: 'helper' }>): Kit => states => {
  const kit = kitOf({ at: 0, bird: fx.bird, action: 'type', ...(fx.wear !== undefined ? { wear: fx.wear } : {}) })
  const color = DUCK_COLORS.x ?? '#B48EF0'
  const palette = paletteOf(color, 0, undefined, fx.bird)
  const loops = kit.loops as Partial<Record<string, Loop>>
  const ends = kit.ends as unknown as Partial<Record<string, Frame | Frame[]>>
  const frames = states.flatMap((st): Frame[] => {
    const loop = loops[st]
    if (loop !== undefined) return loop.frames
    const end = ends[st]

    return end === undefined ? [] : typeof end[0] === 'string' ? [end as Frame] : (end as Frame[])
  })

  return frames.map(f => finerDuck(f, palette, fx.bird, fx.wear, color).colors)
}
export function fineColors(d: Drawing, plain = false): Colors {
  const fine = d.theme === undefined ? finerDuck(d.frame, paletteOf(d.color, d.breed, d.theme, d.bird), d.bird, d.wear, d.color, d.wind) : finer(d.frame, paletteOf(d.color, d.breed, d.theme, d.bird), DUCK_LOOK, d.wind)

  return plain ? fine.colors : polished(d, fine.colors, fine.width)
}
// Pixels half the size of the frame's (finer.ts).
const DUCK_LOOK: Look = 'pixel'
export function pictureOf(d: Drawing): string {
  const key = `${themeKey(d.theme)}|${zoomOf(d.theme)}|${d.theme?.helperRows ?? ''}|${d.color}|${d.breed ?? 0}|${d.bird ?? ''}|${d.wear ?? ''}|${d.wind ?? ''}|${d.fx?.key ?? ''}|${d.frame.join('')}`
  const hit = pictures.get(key)
  if (hit !== undefined) return hit
  const palette = paletteOf(d.color, d.breed, d.theme, d.bird)
  // The built-in ducks are drawn four times finer (finer.ts): on a grid twice as fine, lit and shaded, the face as drawn.
  if (d.theme === undefined) {
    const fine = finerDuck(d.frame, palette, d.bird, d.wear, d.color, d.wind)
    const colors = ['#000000']
    const pixels = polished(d, fine.colors, fine.width).map(c => {
      if (c === undefined) return 0
      const at = colors.indexOf(c)
      return at < 0 ? colors.push(c) - 1 : at
    })
    const png = base64(pngOf(fine.width, fine.height, pixels, colors, 2))
    if (pictures.size > 3000) pictures.clear()
    pictures.set(key, png)

    return png
  }
  const letters = ['.']
  const pixels: number[] = []
  const shown = shownFrame(d)
  for (const row of shown) {
    for (const c of row) {
      if (c === '.' || palette[c] === undefined) {
        pixels.push(0)
        continue
      }
      let at = letters.indexOf(c)
      if (at < 0) at = letters.push(c) - 1
      pixels.push(at)
    }
  }
  const png = base64(pngOf(shown[0]?.length ?? 0, shown.length, pixels, letters.map(c => (c === '.' ? '#000000' : (palette[c] ?? '#000000'))), (8 / scaleOf(d.theme)) * zoomOf(d.theme)))
  if (pictures.size > 3000) pictures.clear()
  pictures.set(key, png)

  return png
}

const drawn = new Map<string, Run[][]>()

// A frame as 3 rows of octant runs, in a helper's colour.
function rowsOf(frame: Frame, color: string, breed = 0, theme?: ThemeArt, bird?: BirdKind): Run[][] {
  const key = `${themeKey(theme)}|${color}|${breed}|${bird ?? ''}|${frame.join('')}`
  const hit = drawn.get(key)
  if (hit !== undefined) return hit
  const palette = paletteOf(color, breed, theme, bird)
  const rows: Run[][] = []
  const k = scaleOf(theme)
  // A larger frame is shrunk to the 1 x size: each k x k block becomes the colour most of it has (a drawn pixel over a clear one on a tie).
  const shrunk = (y: number, x: number) => {
    const counts = new Map<string | undefined, number>()
    for (let dy = 0; dy < k; dy++) {
      for (let dx = 0; dx < k; dx++) {
        const c = palette[frame[y * k + dy]?.[x * k + dx] ?? '.']
        counts.set(c, (counts.get(c) ?? 0) + 1)
      }
    }

    return [...counts].sort((a, b) => b[1] - a[1] || (a[0] === undefined ? 1 : 0) - (b[0] === undefined ? 1 : 0))[0]?.[0]
  }
  for (let y = 0; y < frame.length / k; y += 4) {
    const runs: Run[] = []
    for (let x = 0; x < (frame[0]?.length ?? 0) / k; x += 2) {
      const pixels: (string | undefined)[] = []
      for (let dy = 0; dy < 4; dy++) for (let dx = 0; dx < 2; dx++) pixels.push(shrunk(y + dy, x + dx))
      const next = cell(pixels)
      const last = runs[runs.length - 1]
      if (last !== undefined && last.color === next.color && last.backgroundColor === next.backgroundColor) last.text += next.text
      else runs.push(next)
    }
    rows.push(runs)
  }
  if (drawn.size > 4000) drawn.clear()
  drawn.set(key, rows)

  return rows
}

// A helper's duck now: as drawn, and as 3 rows of runs.
export function duckDrawing(s: DuckScene): Drawing {
  const isStuck = s.stuck !== undefined && s.ended === undefined
  const picked = isStuck ? { frame: stuckFrame(s), state: 'stuck' } : pickState(s)
  let frame = picked.frame
  const m = marksOf(s.theme)
  if (s.isOpus === true && s.theme !== undefined && s.theme.opusMark !== false) frame = paintClear(frame, STAR.map(([y, x, bright]) => [y, x, m[bright ? 'starLit' : 'star']]), scaleOf(s.theme))
  // An Opus crown's glint: a bright pixel sliding across its band, then the star twinkles, every 2.4 s, each helper out of step.
  if (s.theme === undefined && (s.bird === 'drake' || s.wear === 'crown' || (s.bird === 'duckling' && s.wear === 'beret'))) frame = crownGlint(frame, s.isMoving === false ? 0 : s.at, startOf(s.seed))
  // A theme's effects go over what is clear last, so they never cover the figure, its star or marks.
  const effects = s.theme?.helper?.effects
  if (effects !== undefined) frame = paintEffects(frame, effects, picked.state, s.isMoving === false ? 0 : s.at, startOf(s.seed))

  // Ducklings come in their breed's colours too, as grown ducks do.
  return { frame, color: s.color ?? DUCK_COLORS.x ?? '#B48EF0', breed: s.breed ?? 0, ...(s.theme !== undefined ? { theme: s.theme } : { bird: s.bird, ...(s.wear !== undefined ? { wear: s.wear } : {}), ...fxOf(s, picked.state) }) }
}

// A built-in helper's touch-ups (polish.ts), in the states that have them. Its effects run on their own clock, `at` in beats; they
// repeat every 240 beats (the cheer's confetti falls on, for the whole cheer).
function fxOf(s: DuckScene, state: string): { fx?: Polish } {
  const at = s.isMoving === false ? 0 : s.at
  const tick = Math.floor(at / BEAT)
  const start = startOf(s.seed)
  const opus = s.isOpus === true
  const key = `${state}|${state === 'cheer' ? tick : tick % 240}|${(start * 5) % 8}|${s.bird}|${s.wear ?? ''}|${opus ? 1 : 0}`

  // The lead duck's own colour (critter.ts LEAD_COLOR): the panel draws the lead as a duck for a moment when its plan is done.
  const lead = s.color?.toUpperCase() === '#BD8C12'

  return { fx: { kind: 'helper', key: `${key}|${lead ? 1 : 0}`, state, at, start, bird: s.bird, ...(s.wear !== undefined ? { wear: s.wear } : {}), opus, ...(lead ? { lead } : {}) } }
}

// A crown's glint: for 8 beats of every 16 a shine crosses it, a frame column a beat from its back to its front (the column's gold
// marked ^; finer brightens the gold there a step); then an Opus star twinkles for two beats. Each helper is out of step with the next.
export const CROWN_GLINT_BEATS = 16
export function crownGlint(frame: Frame, at: number, start = 0): Frame {
  const beat = (Math.floor(at / BEAT) + start) % CROWN_GLINT_BEATS
  const cols = [...new Set(frame.flatMap(r => [...r].flatMap((c, x) => ('123'.includes(c) ? [x] : []))))].sort((p, q) => p - q)
  if (cols.length === 0) return frame
  const rows = frame.map(r => [...r])
  if (beat < 8) {
    const x = cols[Math.floor((beat * cols.length) / 8)]
    if (x === undefined) return frame
    for (let y = 0; y < rows.length; y++) {
      if ('123'.includes(rows[y]?.[x] ?? '.')) {
        rows[y]![x] = '^'
        break
      }
    }
  } else if (beat === 9 || beat === 10) {
    for (const r of rows) for (let x = 0; x < r.length; x++) if (r[x] === '*') r[x] = '^'
  } else return frame

  return rows.map(r => r.join(''))
}
// Marks drawn over a helper: an Opus star, a stuck one's sweat
// drop and its "?" or "!". Each only where the frame is clear, so it never covers the figure or its props.
const MARKS: ThemeMarks = { star: 'Q', starLit: 'U', drop: 'b', dropLit: 'B', asked: 'a', told: 'R' }
const marksOf = (t: ThemeArt | undefined): ThemeMarks => t?.marks ?? MARKS
const STAR: [number, number, boolean][] = [[0, 1, false], [1, 0, false], [1, 1, true], [1, 2, false], [2, 1, false]]
// `k`: the frame's scale, each cell then a k x k block.
function paintClear(frame: Frame, cells: [number, number, string][], k = 1): Frame {
  const rows = frame.map(r => [...r])
  for (const [y, x, c] of cells) for (let dy = 0; dy < k; dy++) for (let dx = 0; dx < k; dx++) if (rows[y * k + dy]?.[x * k + dx] === '.') rows[y * k + dy]![x * k + dx] = c

  return rows.map(r => r.join(''))
}
// Effects drawn over a frame, those playing in `state`: each loops on its own clock (`at` in ms, so not on the figure's
// frame times), a helper's `start` putting its effects out of step with another's. Pixels land only on clear ones, clipped to the frame.
export function paintEffects(frame: Frame, effects: EffectPlay[], state: string, at: number, start = 0): Frame {
  const rows = frame.map(r => [...r])
  let changed = false
  for (const e of effects) {
    if (e.on !== undefined && !e.on.includes(state)) continue
    const step = e.steps[(Math.floor(at / e.stepMs) + start) % e.steps.length] ?? []
    for (const [x, y, c] of step) {
      const row = rows[e.at[1] + y]
      if (row?.[e.at[0] + x] === '.') {
        row[e.at[0] + x] = c
        changed = true
      }
    }
  }

  return changed ? rows.map(r => r.join('')) : frame
}
// A stuck helper: standing still, a sweat drop by its head and a "?" (asked where it is) or a flashing red
// "!" (the lead duck told), instead of dozing.
function stuckFrame(s: DuckScene): Frame {
  const m = marksOf(s.theme)
  const base = s.theme?.helper !== undefined ? (s.theme.helper.ends.idle[1] ?? s.theme.helper.ends.idle[0] ?? blank()) : (kitOf(s).loops.think.frames[0] ?? pose(BIRDS[s.bird]))
  const beat = Math.floor(s.at / (BEAT * 2)) % 2
  // Ducks face right, their head high on the right; a theme says where its own head is.
  const [dropY, dropX] = s.theme?.stuck?.drop ?? [1, 8]
  const drop: [number, number][] = [[dropY + beat, dropX], [dropY + 1 + beat, dropX]]
  // Ducks face right, the mark two columns in from the right edge; a theme says where its own goes (the frame's width in 1 x pixels less two, by default).
  const at = s.theme?.stuck?.mark ?? (base[0]?.length ?? 20) / scaleOf(s.theme) - 2
  const mark: [number, number][] =
    s.stuck === 'told' ? (beat === 0 ? [[0, at], [1, at], [2, at], [4, at]] : []) : [[0, at - 1], [0, at], [1, at + 1], [2, at], [4, at]]
  const color = s.stuck === 'told' ? m.told : m.asked

  return paintClear(base, [...drop.map(([y, x], i): [number, number, string] => [y, x, i === 0 ? m.drop : m.dropLit]), ...mark.map(([y, x]): [number, number, string] => [y, x, color])], scaleOf(s.theme))
}
export function duckRows(s: DuckScene): Run[][] {
  const d = duckDrawing(s)
  return rowsOf(d.frame, d.color, d.breed, d.theme, d.bird)
}

// The quickest any duck moves: how often the panel redraws while one does.
export const CREATURE_TICK_MS = BEAT

// ---------------------------------------------------------------- the super duck

// The lead duck's own duck, at the top of the Agents tab in place of the Claude icon: the
// full-size duck in a red headband, its tails streaming back. At rest just that; when the lead duck or
// a helper starts work it powers up, a spiky gold crest grows and power-up flames rise round it,
// in an oval: hugging it low down, widest at its middle, curving in toward its head without touching it,
// sparks crackling at the sides: gold, or blue once four or more helpers run. 28 x 16
// pixels, so 14 cells by 4 rows.
export const SUPER_WIDTH = 14
const SUPER_DUCK = [
  '...........YYYY.....',
  '..........YhhYYY....',
  '.........YhhYYkeY...',
  '.........YYYYwkkOOOO',
  '.........YYYYYYoooo.',
  '..YY......YYYYYY....',
  '..YYLY.YLLLLYYYYY...',
  '...YYYYWWWWWWYYYYY..',
  '...YYvWWvWWvWWYYYY..',
  '...yYYvWWvWWvYYYyy..',
  '....yyyyyyyyyyyyy...',
]
const SW = 28
const SH = 16
// The duck, its headband and crest are drawn on a 40-pixel canvas and cut 6 pixels in from the left: a
// whole number of cells, so nothing smudges.
const CUT = 6
const HEADBAND: [number, number][] = [[5, 20], [5, 21], [5, 22], [5, 23], [5, 24], [5, 25]]
// Its tails, streaming back in three flutters.
const BAND_TAILS: [number, number][][] = [
  [[5, 19], [5, 18], [4, 17], [4, 16], [6, 18], [6, 17], [7, 16], [7, 15]],
  [[5, 19], [4, 18], [4, 17], [3, 16], [6, 18], [6, 17], [6, 16], [7, 15]],
  [[5, 19], [5, 18], [5, 17], [4, 16], [6, 18], [7, 17], [7, 16], [8, 15]],
]
// The crest: a full solid crown of
// spikes standing straight up off the crown, a tuft down the back of the head, shaded (light tips, a
// deeper body, a dark back edge so it stands off the gold duck) and alive: its tips flicker like flame
// from frame to frame, a glint running across it. Four frames on the 40-pixel canvas, a pixel each: 'V'
// lit, 'Q' its body, 'M' the dark back edge, 'n' the glint. Its lowest row goes round the back of the
// head, so it's drawn only where nothing else is.
const CREST_FRAMES: string[][] = [
  ['..V..V..V.', '.VQ.VQV.QV', 'MQQVQQQVQQ', 'MQQQQQQQQ.', 'MQ........'],
  ['.V...V.V..', '.QV.VQ.VQV', 'MQQVQQQQQQ', 'MQQQQQQQQ.', 'MQ........'],
  ['..V.V...V.', 'VQ.VQV.VQ.', 'MQQQQQVQQV', 'MQQQQQQQQ.', 'MQ........'],
  ['.V..V..V..', '.QVVQ.VQ.V', 'MQQQQVQQQQ', 'MQQQQQQQQ.', 'MQ........'],
]
const CREST_X = 19
function crestCells(t: number): [number, number, string][] {
  const frame = CREST_FRAMES[Math.floor(t / 1) % CREST_FRAMES.length] ?? CREST_FRAMES[0] ?? []
  const cells: [number, number, string][] = []
  frame.forEach((row, y) => [...row].forEach((c, x) => c !== '.' && cells.push([y, CREST_X + x, c])))
  // The glint, across the crown's body a step a frame.
  const gx = CREST_X + 1 + (t % 5)
  if (frame[2]?.[gx - CREST_X] === 'Q') cells.push([2, gx, 'n'])

  return cells
}
const SWAY = CREST_FRAMES
export const billRejected = { count: 0 }
const BILLGAP = 3
function superBase(t: number, dy: number, hasCrest: boolean): string[][] {
  const g = Array.from({ length: SH }, () => Array<string>(SW).fill('.'))
  const set = (y: number, x40: number, c: string, onlyClear = false) => {
    const row = g[y]
    const x = x40 - CUT
    if (row !== undefined && x >= 0 && x < SW && (!onlyClear || row[x] === '.')) row[x] = c
  }
  SUPER_DUCK.forEach((row, y) => [...row].forEach((c, x) => c !== '.' && set(4 + y + dy, 10 + x, c)))
  for (const [y, x] of HEADBAND) set(y + dy, x, 'R')
  for (const [y, x] of BAND_TAILS[t % 3] ?? []) set(y + dy, x, x > 16 ? 'R' : 'N', true)
  if (hasCrest) for (const [y, x, c] of crestCells(t)) set(y + dy, x, c, y >= 4)
  return g
}
// A steady flicker: the same numbers for the same place and moment.
const noise = (x: number, y: number, t: number) => ((Math.imul(x, 73856093) ^ Math.imul(y, 83492791) ^ Math.imul(t, 19349663)) & 0xffff) / 0xffff
// Where the duck reaches on each row, crest and all, so the aura stays a clear pixel off it.
// The hair sways, so the reach is its widest over every frame of the sway.
const DUCK_REACH = Array.from({ length: SH }, (_, y) => {
  const xs = SWAY.flatMap((_, t) => (superBase(t, 0, true)[y] ?? []).flatMap((c, x) => (c === '.' ? [] : [x])))
  return xs.length > 0 ? { left: Math.min(...xs), right: Math.max(...xs) } : undefined
})
// The oval's centre and half-width and half-height, in pixels.
const OVAL = { cx: 13.5, cy: 9, a: 11.1, b: 9.6 }
// Aura cells that fell off the frame's sides (a test keeps this at zero).
export const auraClipped = { count: 0 }
// power-up flames, power 0 to 3, in an oval round the duck: jagged walls with tongues licking up
// along the curve (outward low down, inward near the top), light climbing inside, spikes standing up
// round the crown, and sparks at full power.
function superFrame(power: number, t: number, dy: number, hasCrest: boolean): Frame {
  const g = superBase(t, dy, hasCrest)
  if (power === 0) return g.map(r => r.join(''))
  const out = g.map(r => [...r])
  const BILL_PX: [number, number][] = g.flatMap((r, y) => r.flatMap((c, x): [number, number][] => ('Oo'.includes(c) ? [[y, x]] : [])))
  const BILL_RIGHT = (y: number) => Math.max(...BILL_PX.filter(([by]) => Math.abs(by - y) <= BILLGAP - 1).map(([, bx]) => bx), -1)
  const put = (x: number, y: number, c: string) => {
    const row = out[y]
    if (BILL_PX.some(([by, bx]) => Math.max(Math.abs(by - y), Math.abs(bx - x)) < BILLGAP)) { billRejected.count += 1; return }
    if (row !== undefined && (x < 0 || x >= SW)) auraClipped.count += 1
    if (row !== undefined && x >= 0 && x < SW && row[x] === '.') row[x] = c
  }
  const { cx, cy, a, b } = OVAL
  const top = [16, 8, 3, 0][power] ?? 0
  const band = [0, 1, 2, 2][power] ?? 2
  const grow = [0, 0.82, 0.92, 1][power] ?? 1
  for (let y = top; y < SH; y++) {
    const k = (y - cy) / b
    if (Math.abs(k) >= 1) continue
    const half = a * grow * Math.sqrt(1 - k * k)
    const jag = ([0.6, 0, 0.3, -0.3][(y + t) % 4] ?? 0) + 0.6 * (noise(y + t, 7, 0) - 0.5)
    for (const side of [-1, 1]) {
      let edge = Math.round(cx + side * (half + jag))
      const reach = DUCK_REACH[y]
      if (reach !== undefined) edge = side < 0 ? Math.min(edge, reach.left - 2) : Math.max(edge, reach.right + 2)
      const need = side > 0 && BILL_RIGHT(y) >= 0 ? BILL_RIGHT(y) + BILLGAP + (band - 1) : -1
      const pushed = need > edge
      if (pushed) edge = need
      // The wall: bright at its outer edge, deeper gold within, a little ragged.
      for (let i = 0; i < band; i++) if (i === 0 || noise(edge, y, t + i) > 0.3) put(edge - side * i, y, i === 0 ? 'U' : 'A')
      // A tongue every few rows, leaning out below the middle and in above it.
      if ((y + t) % 4 === 0) {
        const lean = y > cy && !pushed ? side : -side
        put(edge + lean, y - 1, 'U')
        if (power >= 2) put(edge + (y > cy ? lean * 2 : 0), y - 2, 'u')
      }
    }
    for (let x = Math.max(0, Math.trunc(cx - half) + band); x < Math.min(SW, Math.trunc(cx + half) - band + 1); x++) {
      if ((y + t) % 2 === 0 && noise(x, 3, Math.floor((y + t) / 2)) > 0.88) put(x, y, 'u')
    }
  }
  // Spikes standing up round the crown and back, each its own flicker.
  for (let x = Math.trunc(cx) - 6; x < Math.trunc(cx) + 7; x++) {
    if ((x + t) % 3 !== 0 || noise(x, 9, t) <= 0.35) continue
    const bodyTop = g.findIndex(row => row[x] !== '.')
    const gap = (bodyTop < 0 ? SH : bodyTop) - 2
    for (let y = Math.max(0, gap - 1 - Math.trunc(2 * noise(x, 5, t))); y < Math.max(0, gap); y++) put(x, y, y < gap - 1 ? 'U' : 'u')
  }
  // Sparks just outside the oval's widest point.
  if (power >= 3 && t % 3 === 0) {
    const x0 = [0, 26, 0, 26][Math.floor(t / 3) % 4] ?? 0
    for (const [dx, dy2] of [[0, 0], [1, 1], [0, 2], [1, 3]] as const) put(x0 + dx, 7 + dy2, 'Z')
  }
  return out.map(r => r.join(''))
}
// The same frames in red or blue: crest, aura, its depths and tongues.
const RED_OF: Record<string, string> = { Q: 'F', U: 'T', A: 'E', u: 't', V: 'g', M: 'D', n: 't' }
const BLUE_OF: Record<string, string> = { Q: 'q', U: 'J', A: 'I', u: 'j', V: 'J', M: 'I', n: 'j' }
const tinted = (to: Record<string, string>) => (f: Frame): Frame => f.map(r => r.replace(/[QUAuVMn]/g, c => to[c] ?? c))
const inRed = tinted(RED_OF)
const inBlue = tinted(BLUE_OF)
// Blue with bits of red flame in it. The hair stays blue; the red is
// in the aura only, one cell in three (whole cells, so each keeps to one colour's shades), moving on a
// cell each frame so the red flickers through the blue.
const inMix = (f: Frame, frame: number): Frame =>
  f.map((r, y) =>
    r.replace(/[QUAuVMn]/g, (c, x: number) => (!'QVMn'.includes(c) && (Math.floor(x / 2) + 2 * Math.floor(y / 4) + frame) % 3 === 0 ? RED_OF : BLUE_OF)[c] ?? c),
  )
const GOLD = once(() => ({
  // The crest grows in as it powers up.
  rising: [superFrame(1, 0, 1, false), superFrame(1, 1, 1, false), superFrame(2, 2, 1, true), superFrame(2, 3, 0, true), superFrame(3, 4, 0, true), superFrame(3, 5, 0, true)],
  powered: [0, 1, 2, 3, 4, 5, 6, 7].map(t => superFrame(3, t, [0, 0, 1, 1][t % 4] ?? 0, true)),
}))
// At rest it blinks now and then, side-on as always: its eye shut for a beat.
function sideBlink(): Frame {
  const g = superFrame(0, 0, 0, false).map(r => [...r])
  for (const [y, x, c] of [[6, 18, 'Y'], [6, 19, 'Y'], [7, 18, 'k'], [7, 19, 'k']] as const) {
    const row = g[y]
    if (row !== undefined) row[x] = c
  }

  return g.map(r => r.join(''))
}
// A beat a step: side-on, a blink now and then.
const AT_REST: ('side' | 'blink')[] = [...Array<'side' | 'blink'>(33).fill('side'), 'blink', ...Array<'side' | 'blink'>(3).fill('side')]

const SUPER = {
  // At rest: just the duck in its headband, no crest, no aura, blinking now and then. Its band's tails
  // hang still in the frame (as text); its picture has them blowing in the wind (finer.ts).
  calm: once(() => AT_REST.map(pose => (pose === 'blink' ? sideBlink() : superFrame(0, 0, 0, false)))),
  gold: GOLD,
  red: once(() => ({ rising: GOLD().rising.map(inRed), powered: GOLD().powered.map(inRed) })),
  blue: once(() => ({ rising: GOLD().rising.map(inBlue), powered: GOLD().powered.map(inBlue) })),
  mixed: once(() => ({ rising: GOLD().rising.map(inMix), powered: GOLD().powered.map(inMix) })),
}
export function superFrames(): Frame[] {
  return [...SUPER.calm(), ...[SUPER.gold(), SUPER.red(), SUPER.blue(), SUPER.mixed()].flatMap(set => [...set.rising, ...set.powered])]
}
// How many helpers at once turn the aura red, blue, then red and blue together: gold for
// one, or the lead duck alone.
const RED_AT = 2
const BLUE_AT = 3
const MIXED_AT = 4
// How long the power-up takes once work starts.
export const POWER_UP_MS = BEAT * 6

// The super duck now: at rest, side-on with a look at you now and then; busyMs since work began (powering up, then the full aura), in
// red with RED_AT or more helpers running, blue with BLUE_AT or more.
export function superDrawing(at: number, busyMs?: number, helpersRunning = 0, theme?: ThemeArt): Drawing {
  if (theme?.lead !== undefined) return themedLead(theme, theme.lead, at, busyMs, helpersRunning)
  const calm = SUPER.calm()
  // Its band's tails blow in the wind in its picture: a step every two beats at rest, every beat at work.
  if (busyMs === undefined) {
    const frame = calm[Math.floor(at / BEAT) % calm.length] ?? superFrame(0, 0, 0, false)

    // At rest: no ring; its water, a light rain and the weather round it (polish.ts leadIdle): a picture a beat, the key's 1440-beat round
    // the idle scene's own loop (polish.ts SCENE).
    return { frame, color: '#B48EF0', wind: Math.floor(at / (BEAT * 2)) % 6, fx: { kind: 'lead', key: `rest|${Math.floor(at / BEAT) % 1440}|${breathPhase(at) ? 1 : 0}`, at, busy: false, base: frame, aura: AURA, bob: breathBob(at) } }
  }
  const set = (helpersRunning >= MIXED_AT ? SUPER.mixed : helpersRunning >= BLUE_AT ? SUPER.blue : helpersRunning >= RED_AT ? SUPER.red : SUPER.gold)()
  const rising = busyMs < POWER_UP_MS
  const at6 = Math.floor(busyMs / (POWER_UP_MS / set.rising.length))
  const frame = rising ? set.rising[at6] : set.powered[Math.floor(at / BEAT) % set.powered.length]
  // The same duck with no aura (as superFrame builds the frames above), where the aura goes.
  const t = rising ? at6 : Math.floor(at / BEAT) % set.powered.length
  const dy = rising ? [1, 1, 1, 0, 0, 0][at6] ?? 0 : [0, 0, 1, 1][t % 4] ?? 0
  const crest = rising ? at6 >= 2 : true

  // Its bob in the water (down on the third beat of four once powered): the beats since it dipped, for the splash (polish.ts leadSplash).
  const bob = rising ? -1 : (t % 4 + 2) % 4

  return { frame: frame ?? superFrame(0, 0, 0, false), color: '#B48EF0', wind: Math.floor(at / BEAT) % 6, fx: { kind: 'lead', key: `${t},${dy},${crest ? 1 : 0},${Math.floor(at / BEAT) % 32}`, at, busy: true, base: bareLead(t, dy, crest), aura: AURA, bob } }
}
// At rest its bob is its breath: down a fine pixel on beat 8 of 16; the beats since (0 to 4), else -1.
const breathBob = (at: number) => {
  const s = Math.floor(at / BEAT) % 16

  return s >= 8 && s <= 12 ? s - 8 : -1
}
// The aura's colours: gold, red and blue.
const AURA: ReadonlySet<string> = new Set(['U', 'A', 'u', 'Z', 'T', 'E', 't', 'J', 'I', 'j'].map(l => DUCK_COLORS[l] ?? ''))
const BARE = new Map<string, Frame>()
const bareLead = (t: number, dy: number, crest: boolean): Frame => {
  const key = `${t},${dy},${crest}`
  let f = BARE.get(key)
  if (f === undefined) {
    f = superFrame(0, t, dy, crest)
    BARE.set(key, f)
  }

  return f
}
export function superDuckRows(at: number, busyMs?: number, helpersRunning = 0, theme?: ThemeArt): Run[][] {
  const d = superDrawing(at, busyMs, helpersRunning, theme)
  return rowsOf(d.frame, d.color, 0, d.theme)
}

// A theme's lead: its rest frames when idle; its rising frames as work starts; then its level for how many helpers run.
function themedLead(theme: ThemeArt, lead: ThemeLeadArt, at: number, busyMs: number | undefined, helpersRunning: number): Drawing {
  const level = helpersRunning >= MIXED_AT ? 3 : helpersRunning >= BLUE_AT ? 2 : helpersRunning >= RED_AT ? 1 : 0
  const frames = busyMs === undefined ? lead.rest : busyMs < POWER_UP_MS ? lead.rising : (lead.levels[Math.min(level, lead.levels.length - 1)] ?? lead.rest)
  const step = busyMs !== undefined && busyMs < POWER_UP_MS ? Math.floor(busyMs / (POWER_UP_MS / frames.length)) : Math.floor(at / (BEAT * 2))
  const frame = frames[step % frames.length] ?? lead.rest[0] ?? []
  const color = '#B48EF0'
  if (busyMs === undefined || busyMs < POWER_UP_MS || helpersRunning === 0 || lead.flare === undefined) return { frame, color, theme }
  const flare = [...(lead.flare.small[step % Math.max(1, lead.flare.small.length)] ?? []), ...(helpersRunning >= BLUE_AT ? (lead.flare.big[step % Math.max(1, lead.flare.big.length)] ?? []) : [])]

  return { frame: paintClear(frame, flare.map(([y, x, c]): [number, number, string] => [y, x, c]), scaleOf(theme)), color, theme }
}

// ---------------------------------------------------------------- a duck that moves on its own

// What the panel hands a duck it draws as a `Client` (duck-view.tsx), which then moves on the
// terminal's own frame clock: one small redraw a beat, not the whole panel. A helper's duck or the super duck, as they stood when the panel drew; `stamp` tells a new drawing from the last, and
// `isStill` stops it while the person is in another app.
export type DuckView = (
  | { what: 'helper'; scene: DuckScene; isQuiet: boolean }
  | { what: 'super'; busyMs?: number; helpers: number; theme?: ThemeArt }
) & { stamp: number; isStill: boolean; isParked?: boolean }

// That duck at its own time `at`, `elapsedMs` after the panel drew it: what it measured then has grown.
export function duckViewRows(v: DuckView, at: number, elapsedMs: number): Run[][] {
  const d = duckViewDrawing(v, at, elapsedMs)
  return rowsOf(d.frame, d.color, d.breed, d.theme, d.bird)
}
// A parked panel (a long idle spell, nothing running) shows one frozen frame each: the lead duck at its first rest frame, a helper in its
// asleep pose, whatever else it was doing; time stands still.
export function duckViewDrawing(v: DuckView, at: number, elapsedMs: number): Drawing {
  if (v.isParked === true) {
    if (v.what === 'super') return superDrawing(0, undefined, 0, v.theme)
    const { ended: _e, noteMs: _n, failedMs: _f, isAsking: _a, isCalm: _c, ...rest } = v.scene

    return duckDrawing({ ...rest, at: 0, quietMs: ASLEEP_MS, isMoving: true })
  }
  if (v.what === 'super') return superDrawing(at, v.busyMs === undefined ? undefined : v.busyMs + elapsedMs, v.helpers, v.theme)
  const s = v.scene
  const plus = (ms: number | undefined) => (ms === undefined ? {} : { ms: ms + elapsedMs })

  return duckDrawing({
    ...s,
    at,
    ...(v.isQuiet ? { quietMs: (s.quietMs ?? 0) + elapsedMs } : {}),
    ...(s.noteMs !== undefined ? { noteMs: s.noteMs + elapsedMs } : {}),
    ...(s.failedMs !== undefined ? { failedMs: s.failedMs + elapsedMs } : {}),
    ...(s.ended !== undefined ? { ended: { ok: s.ended.ok, ...plus(s.ended.ms) } as { ok: boolean; ms: number } } : {}),
  })
}

