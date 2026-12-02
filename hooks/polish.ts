// Touch-ups laid over the built-in ducks' finer pictures (creatures.ts pictureOf; the text fallback is not touched).
// Helpers: small 2 x 2 effects by state (bubbles at work, amber rings round the "?" when waiting, gold glints done, a cheer burst
// with confetti, rain and a bolt on failure, red stress lines from the "!" on a flinch) and a 1-pixel back-line breath on done and
// failed; nothing is drawn within a cell of an eye, blush or bill, nor on a pixel the figure uses.
// The lead duck: its aura is the built-in left side kept frame by frame; the right side is that left side mirrored (x -> 27 - x, each
// block flipped), moved out by a fixed amount a row, in step with it. The duck's own pixels are never changed, nor the ring's shape: it only
// breathes in brightness, and one brighter 2 x 2 block circulates round it (leadGlow).
// A picture is a flat array of colours, the width a multiple of 4 (a frame's cell is 4 x 4 pixels, a fine cell 2 x 2).
import type { BirdKind, Frame, Wear } from './creatures'

export type Colors = (string | undefined)[]
export type Polish =
  | { kind: 'helper'; key: string; state: string; at: number; start: number; bird: BirdKind; wear?: Wear; opus: boolean; lead?: boolean }
  | { kind: 'lead'; key: string; at: number; busy: boolean; base: Frame; aura: ReadonlySet<string>; bob?: number }

const hash = (a: number, b = 0, c = 0) => {
  let h = Math.imul(a + 374761393, 668265263) ^ Math.imul(b + 1274126177, 2246822519) ^ Math.imul(c + 97, 3266489917)
  h = Math.imul(h ^ (h >>> 13), 1274126177)

  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}
const channel = (hex: string, at: number) => parseInt(hex.slice(at, at + 2), 16)
const mix = (a: string, b: string, t: number) =>
  `#${[1, 3, 5].map(i => Math.round(channel(a, i) + (channel(b, i) - channel(a, i)) * t).toString(16).padStart(2, '0')).join('')}`
const BEAT = 150
// The breath: a beat count of 16, down for 6 of them.
export const breathPhase = (ms: number) => {
  const s = Math.floor(ms / BEAT) % 16

  return s >= 8 && s < 14
}

// ---------------------------------------------------------------- lead duck

const GW = 28
const GH = 16
// How far the right side's blocks are moved out, a row at a time: three cells by the crest, two by the head and bill, one by the body.
export const SHIFT = [3, 3, 3, 3, 2, 2, 2, 2, 2, 2, 2, 1, 1, 1, 1, 1]
export type Block = { X: number; Y: number; px: (string | undefined)[] }
export type LeadInfo = { left: [number, number][]; right: [number, number][]; dropped: [number, number][]; tidied: [number, number][] }

// The lead picture (112 x 64) with its aura: the built-in left side as drawn (marks that touch the duck tidied away), the right side its mirror.
export function polishLead(g: Colors, W: number, frame: Frame, fx: Extract<Polish, { kind: 'lead' }>, info?: LeadInfo): Colors {
  const H = g.length / W
  if (!fx.busy) {
    // At rest the plain duck, and its breath: one fine pixel (2 art pixels) down for 6 of every 16 beats.
    let res = g
    if (breathPhase(fx.at)) {
      res = new Array<string | undefined>(g.length).fill(undefined)
      for (let y = 0; y + 2 < H; y++) for (let x = 0; x < W; x++) res[(y + 2) * W + x] = g[y * W + x]
    }

    return leadIdle(res, W, fx.at, fx.bob)
  }
  const { out, ring } = leadAura(g, W, frame, fx, info)

  const lit = leadGlow(out, ring, W, fx.at)
  const splash = leadSplash(lit, W, fx.at, fx.bob ?? -1, true, fx.base)

  return leadScenery(lit, waterOf(lit, W, { at: fx.at, wake: splash.length === 0, pool: true, span: LEAD_POOL, rings: splash.filter(r => r.ring) }), W, fx.at, splash)
}
// The lead's aura alone: the picture with its ring (left as drawn, right mirrored) and which pixels are the ring.
export function leadAura(g: Colors, W: number, frame: Frame, fx: Extract<Polish, { kind: 'lead' }>, info?: LeadInfo): { out: Colors; ring: Uint8Array } {
  const own = fx.base
  const isAura = (i: number) => {
    const c = g[i]

    return c !== undefined && fx.aura.has(c) && own[(Math.floor(i / W)) >> 2]?.[(i % W) >> 2] === '.'
  }
  const out = g.slice()
  // The duck in cells, this frame: every pixel that is not aura (body, band, wind-blown tails, crest).
  const duck = new Uint8Array(GW * GH)
  const auraAt = new Uint8Array(g.length)
  for (let i = 0; i < g.length; i++) {
    if (g[i] === undefined) continue
    if (isAura(i)) {
      auraAt[i] = 1
      out[i] = undefined
    } else duck[((Math.floor(i / W)) >> 2) * GW + ((i % W) >> 2)] = 1
  }
  const clear = (X: number, Y: number) => {
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const x = X + dx
        const y = Y + dy
        if (x >= 0 && x < GW && y >= 0 && y < GH && duck[y * GW + x] === 1) return false
      }
    }

    return true
  }
  const left: Block[] = []
  for (let Y = 0; Y < GH; Y++) {
    for (let X = 0; X <= 13; X++) {
      if (own[Y]?.[X] !== '.' || frame[Y]?.[X] === '.') continue
      const px: (string | undefined)[] = []
      for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) {
        const i = (4 * Y + y) * W + 4 * X + x
        px.push(auraAt[i] === 1 ? g[i] : undefined)
      }
      if (!px.some(c => c !== undefined)) continue
      if (!clear(X, Y)) {
        info?.tidied.push([X, Y])
        continue
      }
      left.push({ X, Y, px })
    }
  }
  const ring = new Uint8Array(g.length)
  const put = (X: number, Y: number, px: (string | undefined)[], flip: boolean) => {
    for (let y = 0; y < 4; y++) {
      for (let x = 0; x < 4; x++) {
        const c = px[y * 4 + (flip ? 3 - x : x)]
        if (c !== undefined) {
          out[(4 * Y + y) * W + 4 * X + x] = c
          ring[(4 * Y + y) * W + 4 * X + x] = 1
        }
      }
    }
  }
  const placed = new Set<number>()
  for (const c of left) {
    put(c.X, c.Y, c.px, false)
    placed.add(c.Y * GW + c.X)
    info?.left.push([c.X, c.Y])
  }
  // The right: mirrored, then out by a fixed amount a row, the inner blocks first, a block past the frame's edge at the edge column if free.
  for (const c of [...left].sort((a, b) => b.X - a.X)) {
    let X = GW - 1 - c.X + (SHIFT[c.Y] ?? 1)
    if (X > GW - 1) X = GW - 1
    if (placed.has(c.Y * GW + X) || !clear(X, c.Y)) {
      info?.dropped.push([X, c.Y])
      continue
    }
    placed.add(c.Y * GW + X)
    put(X, c.Y, c.px, true)
    info?.right.push([X, c.Y])
  }

  return { out, ring }
}

// The idle lead: calm, no ring. A rainy evening round it, drawn only on cells clear of the duck (its own pixels never change): a low cloud
// along the top, a light drizzle (leadRain), its pool with a lily pad and a reed whose tip sways a pixel, and now and then something rarer
// (leadWeather): distant lightning, a big drop on its head that it shakes off, a frog on the pad, a falling leaf, and once a loop the rain
// eases and the cloud thins for a while.
export const IDLE = {
  firefly: ['#3E4A22', '#8FA84A', '#D9F07A', '#F4FFC2'], pad: ['#8CBF6E', '#5C9450', '#356340'], reed: ['#8A9A5B', '#5E6E3C', '#8A6440'], rain: ['#C4D9EE', '#8DA5C2', '#5A7090'],
  cloud: ['#3E4757', '#313845', '#262C36'], flash: ['#C2CAE6', '#959EC2', '#6C7598'], lit: ['#FFFFFF', '#D8E4F4', '#A0B4CE'],
  frog: ['#C4E060', '#6F9A30', '#43661F', '#E4EEB4', '#16200C'], leaf: ['#E39A48', '#B0602A', '#6E3E22'],
}
export function leadIdle(g: Colors, W: number, ms: number, bob = -1): Colors {
  const w = leadWeather(g, W, ms)
  const rain = leadRain(g, W, ms)
  // At rest the picture holds the duck alone, so its own pixels give the waterline.
  const splash = leadSplash(g, W, ms, bob, false)
  const res = leadScenery(g, waterOf(g, W, { at: ms, pool: true, span: LEAD_POOL, rings: [...splash.filter(r => r.ring), ...rain.rings, ...w.rings] }), W, ms, splash, w.gust)
  const CW = W >> 1
  const S = (g.length / W >> 1) - 2
  const clear = (x: number, y: number) => x >= 0 && x < CW && y >= 0 && y <= S + 1 && g[2 * y * W + 2 * x] === undefined
  const put = (x: number, y: number, c: string) => { for (const [dx = 0, dy = 0] of CORE) res[(2 * y + dy) * W + 2 * x + dx] = c }
  const free = (x: number, y: number) => clear(x, y) && res[2 * y * W + 2 * x] === undefined
  // Lightning lights the pool's surface for its beat.
  if (w.flash > 0) {
    for (let x = LEAD_POOL[0]; x <= LEAD_POOL[1]; x++) {
      const c = res[2 * S * W + 2 * x]
      if (clear(x, S) && c !== undefined && Object.values(WATER).includes(c)) put(x, S, mix(c, WATER.glint, w.flash === 2 ? 0.5 : 0.25))
    }
  }
  // On the pool and the pad: the frog, a floating leaf, a dent in the pad where a drop hits it.
  for (const [x, y, c] of [...w.ground, ...rain.ground]) if (clear(x, y)) put(x, y, c)
  // The cloud, then what is in the air in front of the rain, then the rain.
  for (const [x, y, c] of w.cloud) if (free(x, y)) put(x, y, c)
  for (const [x, y, c] of w.air) if (free(x, y)) put(x, y, c)
  for (const [x, y, c] of rain.cells) if (free(x, y)) put(x, y, w.flash > 0 ? litBy(c, w.flash) : c)

  return res
}
// The idle scene's long loop: 1440 beats (216 s), the same as the rest picture's cache key (creatures.ts superDrawing), so every rare event
// comes round exactly and the loop has no seam. The rain's 80 beats, the cloud's drift (60 cells, a cell every 8 beats) and the breath's 16 fit it.
const SCENE = 1440
const sceneBeat = (ms: number) => ((Math.floor(ms / BEAT) % SCENE) + SCENE) % SCENE
// When the rarer things happen, beats into the loop: something every 15 s or so, each kind about once a minute, never two at once.
const FLASHES = [95, 520, 840, 1345]
const BONKS = [400, 720, 1395]
const FROGS = [290, 640, 930]
const LEAVES = [175, 1100]
const CLEARING = 1000
const CLEAR_FOR = 300
// A gust, once a loop (6 s, in a quiet stretch): the drops that set off in it slant twice as much, and the reed's head bends with the wind.
const GUST = 455
const GUST_FOR = 40
const gusting = (t: number) => t >= GUST && t < GUST + GUST_FOR
// The beats since the latest of them, round the loop.
const since = (at: number[], t: number) => Math.min(...at.map(e => (t - e + SCENE) % SCENE))
// How far the rain has eased in the clearing (0 none to 4 most): a step every 15 beats down, holding, then back up as it ends.
const easing = (t: number) => {
  const k = t - CLEARING

  return k < 0 || k >= CLEAR_FOR ? 0 : Math.min(4, Math.floor(k / 15) + 1, Math.floor((CLEAR_FOR - 1 - k) / 15) + 1)
}
const RAIN_KEPT = [1, 0.8, 0.6, 0.45, 0.32]
// The cloud's depth along its 60-cell loop (1 to 5 cells, a bank of rounded puffs); it thins a cell as the rain eases, two at the clearing's height.
const CLOUD = '455555423455555541244444234555555542455555412344445555422222'
type Cells = [number, number, string][]
function leadWeather(g: Colors, W: number, ms: number): { flash: number; cloud: Cells; ground: Cells; air: Cells; rings: { x: number; r: number }[]; gust: boolean } {
  const CW = W >> 1
  const CH = g.length / W >> 1
  const S = CH - 2
  const t = sceneBeat(ms)
  const cell = (x: number, y: number) => (x < 0 || x >= CW || y < 0 || y >= CH ? undefined : g[2 * y * W + 2 * x])
  const nearFace = (x: number, y: number) => [-1, 0, 1].some(dy => [-1, 0, 1].some(dx => FACE.has((cell(x + dx, y + dy) ?? '').toUpperCase())))
  const top = (x: number) => { for (let y = 0; y < CH; y++) if (cell(x, y) !== undefined) return y; return CH }
  const cloud: Cells = []
  const ground: Cells = []
  const air: Cells = []
  const rings: { x: number; r: number }[] = []
  const fly = (x: number, y: number, c: string) => { if (!nearFace(x, y)) air.push([x, y, c]) }
  // Lightning, far off: the cloud and the drops lit for a beat, dark, then a fainter flicker.
  const f = since(FLASHES, t)
  const flash = f === 0 ? 2 : f === 2 ? 1 : 0
  // The cloud: drifting a cell every 8 beats, lit from the top of each puff, its underside darker.
  const ease = easing(t)
  const thin = ease >= 4 ? 3 : ease >= 3 ? 2 : ease >= 1 ? 1 : 0
  const drift = Math.floor(t / 8)
  for (let x = 0; x < CW; x++) {
    const u = (((x - drift) % CLOUD.length) + CLOUD.length) % CLOUD.length
    const d = Number(CLOUD[u]) - thin
    for (let y = 0; y < d; y++) {
      // Each puff lit along its shoulders (where it bulges down past its neighbour), its underside darker.
      const before = Number(CLOUD[(u + 59) % 60]) - thin
      const after = Number(CLOUD[(u + 1) % 60]) - thin
      const k = y === d - 1 ? 2 : y === d - 2 && before >= d - 1 && after >= d - 1 ? 0 : 1
      cloud.push([x, y, flash === 2 ? IDLE.flash[k] ?? '' : flash === 1 ? mix(IDLE.cloud[k] ?? '', IDLE.flash[k] ?? '', 0.5) : IDLE.cloud[k] ?? ''])
    }
  }
  // A big drop on its head (two cells wide), a crown of spray where it lands, and six beats on it shakes the water off: drops fly out from
  // its tail, back, head and chest, up and out, then down.
  const b = since(BONKS, t)
  if (b < 24) {
    const bx = 32
    const stop = Math.min(top(bx), top(bx + 1))
    const head = -1 + 2 * b
    if (head < stop) {
      for (let k = 0; k < 4; k++) for (const x of [bx, bx + 1]) if (head - k < stop) fly(x, head - k, IDLE.rain[Math.min(2, k)] ?? '')
    } else {
      const s = b - Math.ceil((stop + 1) / 2)
      const crown: [number, number, string][][] = [
        [[-1, -1, WATER.glint], [2, -1, WATER.glint], [-2, -2, WATER.hi], [3, -2, WATER.hi]],
        [[-3, -2, WATER.hi], [4, -2, WATER.hi], [-2, -3, WATER.lit], [3, -3, WATER.lit]],
        [[-4, -1, WATER.lit], [5, -1, WATER.lit]],
      ]
      for (const [dx, dy, c] of crown[s] ?? []) fly(bx + dx, stop + dy, c)
      const k = s - 6
      if (k >= 0 && k < 4) {
        let tail = -1
        let tailY = 0
        for (let x = 0; x < CW && tail < 0; x++) for (let y = 0; y < S; y++) if (cell(x, y) !== undefined) { tail = x; tailY = y; break }
        let chest = 0
        for (let x = 0; x < CW; x++) if (cell(x, S - 6) !== undefined) chest = x
        const from: [number, number, number][] = [[tail, tailY, -1], [20, top(20), -1], [27, top(27), -1], [31, top(31), -1], [35, top(35), 1], [chest, S - 6, 1]]
        const arc: [number, number][] = [[1, -1], [2, -2], [3, -2], [4, -1]]
        const ink = [WATER.glint, WATER.hi, WATER.hi, WATER.lit]
        for (const [x, y, dir] of from) {
          const [ax = 0, ay = 0] = arc[k] ?? []
          fly(x + dir * ax, y + ay, ink[k] ?? WATER.lit)
        }
      }
    }
  }
  // A frog: climbs out onto the lily pad with a splash, sits a while (blinks, its throat puffs twice), and hops back in.
  const fr = since(FROGS, t)
  if (fr < 46) {
    const [L = '', M = '', D = '', T = '', K = ''] = IDLE.frog
    const fx = 44
    // Four cells by four, facing you: its eye bumps, their pupils at the sides, its head, its throat between its legs.
    const FROG = ['L..L', 'KMMK', 'MMMM', 'DTTD']
    const ink: Record<string, string> = { L, K, M, D, T: M }
    if (fr === 0) { fly(48, S - 1, WATER.glint); fly(49, S - 2, WATER.hi) }
    if (fr === 1) { fly(49, S - 1, WATER.lit); ground.push([fx, S - 1, L], [fx + 3, S - 1, L]) }
    if (fr >= 2 && fr <= 40) {
      const blink = fr === 15 || fr === 33
      const puff = fr === 21 || fr === 22 || fr === 26 || fr === 27
      FROG.forEach((row, y) => [...row].forEach((c, x) => {
        if (c === '.') return
        const k = blink && c === 'K' ? M : puff && c === 'T' ? T : ink[c] ?? M
        ground.push([fx + x, S - 4 + y, k])
      }))
    }
    if (fr === 41) { fly(48, S - 1, WATER.glint); fly(49, S - 2, WATER.glint); fly(47, S - 2, WATER.hi) }
    if (fr === 42) { fly(49, S - 1, WATER.hi); fly(50, S - 2, WATER.lit) }
  }
  // A leaf: tumbles down on the left, swaying, lands on the pool's end with a ring, floats a while and sinks.
  const l = since(LEAVES, t)
  if (l < 98) {
    const [L = '', M = '', D = ''] = IDLE.leaf
    if (l < 54) {
      const y = 3 + Math.floor(l / 2)
      const x = 3 + Math.floor((8 * l) / 54) + ([0, 1, 1, 0, -1, -1][Math.floor(l / 3) % 6] ?? 0)
      const shapes: [number, number, string][][] = [[[0, 0, L], [1, 0, M]], [[0, 0, L], [1, 1, M]], [[0, 0, M], [1, 0, L]], [[0, 1, M], [1, 0, L]]]
      for (const [dx, dy, c] of shapes[Math.floor(l / 3) % 4] ?? []) fly(x + dx, y + dy, c)
    } else {
      const sunk = l >= 90
      const bobbed = Math.floor(l / 6) % 2 === 1
      ground.push([11, S, sunk ? D : bobbed ? M : L], [12, S, sunk ? D : bobbed ? L : M])
      if (l < 56) rings.push({ x: 12, r: l - 53 })
    }
  }
  // Now and then a bead runs down the reed's stalk and drips into the pool (once a rain loop).
  const r = (t % 80) - 30
  if (r >= 0 && r < 12) {
    if (r < 9) fly(12, S - 3 + Math.floor(r / 3), r === 0 ? WATER.glint : WATER.hi)
    else if (l >= 98 || l < 54) rings.push({ x: 12, r: r - 8 })
  }
  return { flash, cloud, ground, air, rings, gust: gusting(t) }
}
// The rain, in fine cells (2 x 2 pixels), in three layers: far drops short, dim and slow (a cell a beat), the middle ones three cells a
// streak at two a beat, near ones longer and brighter at three a beat; each drop's length and shade varies a little by its own seed. All
// lean the same way with the wind (the band's tails blow left): a drop is always a straight upright streak, and the whole of it steps a cell
// left every 6 rows it falls, each drop on its own phase so no two step together. Every drop has a slot in an 80-beat round; where it falls
// is drawn afresh each round (18 rounds a loop), so no column repeats within the 216 s loop. A drop marked 'o' falls on the duck's back
// and beads off: a chip each side for a beat, then a cell further out and lower. Over the pool a far drop leaves a tiny ripple, a middle one
// a ring, a near one a small crown and a ring; on the lily pad a drop dents it and bounces off. A drop's path never crosses within two
// cells of the face (eye, cheek and bill, the box they ever cover), and in the clearing fewer fall (each by its own seed, as it sets off).
const RAIN_LOOP = 80
const LEAN = 6
type Layer = { n: number; speed: number; len: [number, number]; shades: string[][] }
export const RAIN_LAYERS: Record<'far' | 'mid' | 'near', Layer> = {
  far: { n: 30, speed: 1, len: [2, 2], shades: [['#61789A', '#435570'], ['#58708F', '#3C4D66']] },
  mid: { n: 30, speed: 2, len: [2, 3], shades: [['#C4D9EE', '#8DA5C2', '#5A7090'], ['#B2C8E2', '#7F98B8', '#52678A']] },
  near: { n: 11, speed: 3, len: [3, 4], shades: [['#EAF4FE', '#BED2EA', '#8FA7C7', '#63799C'], ['#DDEBF9', '#B0C6E3', '#8399BD', '#5A6F93']] },
}
// In lightning: the far drops a little lit, the middle ones lit, the near ones nearly white.
const LIT = new Map<string, string>()
for (const [k, l] of Object.entries(RAIN_LAYERS)) {
  for (const set of l.shades) set.forEach((c, i) => LIT.set(c, k === 'far' ? mix(c, '#C8D6EA', 0.45) : k === 'mid' ? IDLE.lit[Math.min(i, 2)] ?? '#FFFFFF' : ['#FFFFFF', '#F4F9FF', '#E0EBF8', '#C6D6EC'][i] ?? '#FFFFFF'))
}
const litBy = (c: string, f: number) => {
  const to = LIT.get(c)

  return to === undefined ? c : f === 2 ? to : mix(c, to, 0.5)
}
// The box the face ever covers (fine cells, breath included), and two cells round it.
const FACE_BOX = [32, 49, 10, 20]
// Two drops a round fall on the lily pad, middle layer.
const PAD_RAIN: [number, number][] = [[9, 45], [49, 44]]
type Drop = { start: number; layer: 'far' | 'mid' | 'near'; kind: 'b' | 'o'; seed: number }
const DROPS: Drop[] = (() => {
  const out: Drop[] = []
  let seed = 0
  for (const layer of ['far', 'mid', 'near'] as const) {
    const n = RAIN_LAYERS[layer].n
    for (let i = 0; i < n; i++) {
      // Evenly through the round, nudged a beat or two; a third of the middle ones land on the duck.
      const start = Math.floor((i * RAIN_LOOP) / n + hash(i, n, 3) * (RAIN_LOOP / n - 1))
      out.push({ start, layer, kind: layer === 'mid' && i % 3 === 1 ? 'o' : 'b', seed: seed++ })
    }
  }

  return out
})()
const FACE = new Set(['#2B1A10', '#FFFFFF', '#FF7B39', '#D9532A', '#FF9E80'])
function leadRain(g: Colors, W: number, ms: number): { cells: Cells; ground: Cells; rings: { x: number; r: number }[] } {
  const CW = W >> 1
  const CH = g.length / W >> 1
  const S = CH - 2
  const t = sceneBeat(ms)
  const cell = (x: number, y: number) => (x < 0 || x >= CW || y < 0 || y >= CH ? undefined : g[2 * y * W + 2 * x])
  const nearFace = (x: number, y: number) => [-1, 0, 1].some(dy => [-1, 0, 1].some(dx => FACE.has((cell(x + dx, y + dy) ?? '').toUpperCase())))
  const layers: Record<string, Cells> = { far: [], mid: [], near: [] }
  const ground: Cells = []
  const rings: { x: number; r: number }[] = []
  const add = (to: Cells, x: number, y: number, c: string) => {
    if (x >= 0 && x < CW && y >= 0 && y < CH && cell(x, y) === undefined && !nearFace(x, y)) to.push([x, y, c])
  }
  const fall = (d: Drop | { start: number; layer: 'mid'; kind: 'b'; seed: number; x?: number }) => {
    const L = RAIN_LAYERS[d.layer]
    const age = (((t - d.start) % RAIN_LOOP) + RAIN_LOOP) % RAIN_LOOP
    const launch = (t - age + SCENE) % SCENE
    const round = Math.floor((((launch - d.start) % SCENE) + SCENE) % SCENE / RAIN_LOOP)
    if (hash(d.seed, 41) >= (RAIN_KEPT[easing(launch)] ?? 1)) return
    const slant = gusting(launch) ? LEAN >> 1 : LEAN
    const phase = Math.floor(hash(d.seed, round, 5) * slant)
    const lean = (y: number) => Math.floor((Math.max(y, 0) + phase) / slant)
    // Where it starts this round: on the duck's back for 'o', else anywhere its path keeps clear of the face (a few tries, else it skips the round).
    let x0 = -1
    if ('x' in d && d.x !== undefined) x0 = d.x + lean(S)
    else {
      for (let k = 0; k < 6 && x0 < 0; k++) {
        const r = hash(d.seed, round, 11 + k)
        const x = d.kind === 'o' ? 18 + Math.floor(r * 17) + lean(9) : Math.floor(r * (CW + 5))
        // (one landing on the duck stops on its back or crown, well above the face)
        const hits = d.kind === 'b' && [FACE_BOX[2] ?? 0, FACE_BOX[3] ?? 0].some(y => { const xx = x - lean(y); return xx >= (FACE_BOX[0] ?? 0) && xx <= (FACE_BOX[1] ?? 0) })
        if (!hits) x0 = x
      }
    }
    if (x0 < 0) return
    const xAt = (y: number) => x0 - lean(y)
    const len = L.len[0] + (hash(d.seed, round, 7) < 0.5 ? 0 : L.len[1] - L.len[0])
    const shade = L.shades[hash(d.seed, round, 9) < 0.5 ? 0 : 1] ?? []
    const to = layers[d.layer] ?? []
    // Where it stops: the duck (for 'o'), else the water's surface over the pool, else it falls out of the picture.
    let stop = CH + 4
    for (let y = 0; y <= CH; y++) {
      const x = xAt(y)
      if (d.kind === 'o' && cell(x, y) !== undefined) { stop = y; break }
      if (y === S && x >= LEAD_POOL[0] && x <= LEAD_POOL[1]) { stop = y; break }
    }
    const head = -1 + L.speed * age
    if (head < stop) {
      // The whole streak at its head's column, so it never kinks.
      const x = xAt(head)
      for (let k = 0; k < len; k++) if (head - k < stop) add(to, x, head - k, shade[k] ?? shade[shade.length - 1] ?? '')
      return
    }
    const since = Math.floor((head - stop) / L.speed)
    const x = xAt(stop)
    if (d.kind === 'o') {
      if (since === 0) { add(to, x - 1, stop - 1, WATER.glint); add(to, x + 1, stop - 1, WATER.glint) }
      if (since === 1) { add(to, x - 2, stop, WATER.hi); add(to, x + 2, stop, WATER.hi) }
      return
    }
    if (stop !== S) return
    if (x >= 43) {
      // On the pad (not the far ones, which fall behind it): it dents and the drop bounces up, then out each side and down.
      if (d.layer === 'far') return
      if (since === 0) { ground.push([x, S, IDLE.pad[2] ?? '']); add(to, x, S - 1, WATER.glint) }
      if (since === 1) { add(to, x - 1, S - 2, WATER.hi); add(to, x + 1, S - 2, WATER.hi) }
      if (since === 2) { add(to, x - 2, S - 1, WATER.lit); add(to, x + 2, S - 1, WATER.lit) }
    } else if (d.layer === 'far') {
      // A tiny ripple: the cells either side dimly lit for a beat.
      if (since === 0) for (const xx of [x - 1, x + 1]) if (xx >= LEAD_POOL[0] && xx <= LEAD_POOL[1]) ground.push([xx, S, WATER.lit])
    } else {
      if (since <= 1) rings.push({ x, r: since + 1 })
      // A near drop throws up a small crown: two chips, then two wider and lower.
      if (d.layer === 'near') {
        if (since === 0) { add(to, x - 1, S - 2, WATER.glint); add(to, x + 1, S - 2, WATER.glint) }
        if (since === 1) { add(to, x - 2, S - 1, WATER.hi); add(to, x + 2, S - 1, WATER.hi) }
      }
    }
  }
  for (const d of DROPS) fall(d)
  PAD_RAIN.forEach(([start, x], i) => fall({ start, layer: 'mid', kind: 'b', seed: 900 + i, x }))

  // Nearer drops in front: drawn first, as the picture only takes the first ink on a cell.
  return { cells: [...(layers.near ?? []), ...(layers.mid ?? []), ...(layers.far ?? [])], ground, rings }
}
// The lead's pool, in fine cells (the pad and reed only on cells still clear of the duck, its ring and the firefly), the same in every phase (idle, powering up, working, its bob), so the water never jumps when the phase
// changes; and on it, in every phase too, a lily pad at its front end and a reed at its back whose cattail head sways a cell every 8 beats.
const LEAD_POOL: [number, number] = [11, 46]
function leadScenery(g: Colors, res: Colors, W: number, ms: number, splash: Splash[] = [], gust = false): Colors {
  const beat = Math.floor(ms / BEAT)
  const CW = W >> 1
  const CH = g.length / W >> 1
  const S = CH - 2
  const cell = (x: number, y: number) => g[2 * y * W + 2 * x]
  const set = (x: number, y: number, c: string) => {
    if (x < 0 || x >= CW || y < 0 || y >= CH || cell(x, y) !== undefined) return
    for (const [dx, dy] of CORE) res[(2 * y + dy) * W + 2 * x + dx] = c
  }
  // The pad: four cells, lit at its back, its notch on the near side darker.
  ;[IDLE.pad[1], IDLE.pad[0], IDLE.pad[0], IDLE.pad[1]].forEach((c, i) => set(43 + i, S, c ?? ''))
  set(44, S + 1, IDLE.pad[2] ?? ''); set(45, S + 1, IDLE.pad[1] ?? '')
  // The reed: a stalk three cells tall, its brown head two cells, swaying a cell every 8 beats.
  const sway = gust ? -1 : Math.floor(beat / 8) % 2
  const rx = 13
  for (let y = S - 3; y < S; y++) set(rx, y, IDLE.reed[y === S - 3 ? 0 : 1] ?? '')
  set(rx + sway, S - 5, IDLE.reed[2] ?? ''); set(rx + sway, S - 4, IDLE.reed[2] ?? '')
  // Splash chips: 2 x 2 blocks of cells, only where all four are clear.
  for (const p of splash) if (!p.ring && [0, 1].every(dx => [0, 1].every(dy => cell(p.x + dx, p.y + dy) === undefined))) for (const [dx, dy] of CORE) set(p.x + dx, p.y + dy, p.ink)

  return res
}
// The lead's splash as it bobs: on the beat it dips, a chip (a 2 x 2 block of cells) kicks up from the waterline beside it, rises a cell and
// out, falls back, and a small ring spreads where it lands (on the water, via waterOf). One side at a time, the sides taking turns: at work every
// bob (4 beats), at rest only with its breath (every 16 beats), lower and dimmer.
type Splash = { x: number; y: number; ink: string; ring?: boolean; r: number }
function leadSplash(g: Colors, W: number, ms: number, k: number, busy: boolean, base?: Frame): Splash[] {
  if (k < 0) return []
  const CW = W >> 1
  const S = (g.length / W >> 1) - 2
  const beat = Math.floor(ms / BEAT)
  // The duck's own waterline (its frame without the aura), not its ring.
  const body: number[] = []
  for (let x = 0; x < CW; x++) if ((base === undefined || (base[(S - 1) >> 1]?.[x >> 1] ?? '.') !== '.') && g[2 * (S - 1) * W + 2 * x] !== undefined) body.push(x)
  if (body.length === 0) return []
  const right = Math.floor(beat / (busy ? 4 : 16)) % 2 === 0
  const edge = right ? Math.max(...body) + 1 : Math.min(...body) - 3
  const out = right ? 1 : -1
  const lift = busy ? [2, 3, 1] : [2, 2, 1]
  const ink = busy ? [WATER.glint, WATER.hi, WATER.lit] : [WATER.hi, WATER.lit, WATER.mid]
  if (k <= 2) return [{ x: edge + out * k, y: S - (lift[k] ?? 1), ink: ink[k] ?? WATER.lit, r: 0 }]
  // The ring, two beats.
  const land = edge + out * 2 + 1

  return k <= (busy ? 3 : 4) ? [{ x: land, y: S, ink: '', ring: true, r: k === 3 ? 1 : 2 }] : []
}

// The ring's animation, on top of its fixed shape: every pixel of it breathes a little (up to 12% toward black and back, 1.2 s), and one 2 x 2 block (a
// cell of the fine grid) is much brighter and moves round the ring, a full turn in 16 beats (2.4 s), clockwise from the top.
export const GLOW_BEATS = 16
export function leadGlow(out: Colors, ring: Uint8Array, W: number, ms: number): Colors {
  const H = out.length / W
  const beat = Math.floor(ms / BEAT) % GLOW_BEATS
  const dim = 0.06 * (1 + Math.cos((beat / 8) * 2 * Math.PI)) // 0 (as drawn) to 0.12 toward black, 1.2 s round
  const cells: { x: number; y: number; a: number }[] = []
  for (let cy = 0; cy < H / 2; cy++) {
    for (let cx = 0; cx < W / 2; cx++) {
      if (CORE.every(([dx = 0, dy = 0]) => ring[(2 * cy + dy) * W + 2 * cx + dx] === 1)) cells.push({ x: cx, y: cy, a: Math.atan2(cy + 0.5 - 18, cx + 0.5 - 27) })
    }
  }
  const aim = ((beat / GLOW_BEATS) * 2 * Math.PI) - Math.PI / 2
  const turn = (a: number) => Math.abs(((a - aim + 3 * Math.PI) % (2 * Math.PI)) - Math.PI)
  const nearest = (to: (a: number) => number) => cells.reduce<{ x: number; y: number; a: number } | undefined>((best, c) => (best === undefined || to(c.a) < to(best.a) ? c : best), undefined)
  const lit = nearest(turn)
  // Its trail: the ring cell a step (1/16 turn) behind, half as bright.
  const back = aim - (2 * Math.PI) / GLOW_BEATS
  const tail = nearest(a => Math.abs(((a - back + 3 * Math.PI) % (2 * Math.PI)) - Math.PI))
  const res = out.slice()
  for (let i = 0; i < res.length; i++) {
    const c = res[i]
    if (ring[i] === 1 && c !== undefined) res[i] = mix(c, '#000000', dim)
  }
  if (tail !== undefined && tail !== lit) {
    for (const [dx = 0, dy = 0] of CORE) {
      const i = (2 * tail.y + dy) * W + 2 * tail.x + dx
      const c = out[i]
      if (c !== undefined) res[i] = mix(c, '#FFFFFF', 0.45)
    }
  }
  if (lit !== undefined) {
    for (const [dx = 0, dy = 0] of CORE) {
      const i = (2 * lit.y + dy) * W + 2 * lit.x + dx
      const c = out[i]
      if (c !== undefined) res[i] = mix(out[i] ?? c, '#FFFFFF', 0.85)
    }
  }

  return res
}

// ---------------------------------------------------------------- helpers

const FW = 40
const FH = 24
const AW = 80
const cellAt = (g: Colors, fx: number, fy: number) => g[2 * fy * AW + 2 * fx]
const setCell = (g: Colors, fx: number, fy: number, c: string | undefined) => {
  for (const [dx, dy] of CORE) g[(2 * fy + dy) * AW + 2 * fx + dx] = c
}
type Cell = [number, number, string]
type Pt = [number, number]
const CORE: Pt[] = [[0, 0], [1, 0], [0, 1], [1, 1]]

// Every kept cell lies in a full 2 x 2 square of kept cells (nothing under 4 x 4 art pixels, about 5.7 screen pixels at true size).
function compliant(map: Map<number, string>): Map<number, string> {
  const has = (x: number, y: number) => map.has(y * 128 + x)
  const out = new Map<number, string>()
  for (const [k, c] of map) {
    const x = k % 128
    const y = Math.floor(k / 128)
    if ([[0, 0], [-1, 0], [0, -1], [-1, -1]].some(([dx = 0, dy = 0]) => has(x + dx, y + dy) && has(x + dx + 1, y + dy) && has(x + dx, y + dy + 1) && has(x + dx + 1, y + dy + 1))) out.set(k, c)
  }

  return out
}

const HR = {
  cyan: ['#F2FFFC', '#BDF5EA', '#6FD8C2', '#2F9C8C'],
  gold: ['#FFFDF0', '#FFEA8A', '#FFD04A', '#D98A18'],
  amber: ['#FFF0C0', '#FFC845', '#F09A1E', '#A8620C'],
  rainb: ['#E8F4FF', '#A8D2F5', '#6AA6E6', '#3E6CB4'],
  red: ['#FFD2C8', '#FF7A66', '#E8412F', '#A01A20'],
  conf: [['#FF6A5A', '#B8302A'], ['#FFD04A', '#C98A10'], ['#6FA8F0', '#3A6CC0'], ['#7ADCA8', '#3E9E70']],
} as const
const BOLT_HOT = ['#FFFFFF', '#FFF3A0', '#FFD04A', '#FFB020']
// The marks' own colours (the "?" waiting and the "!" flinch props): they pulse.
const ASKED = '#E3A857'
const TOLD = '#EE6A5A'

const disc = (n: number): Pt[] => {
  const c: Pt[] = []
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (Math.hypot(x + 0.5 - n / 2, y + 0.5 - n / 2) <= n / 2 + 0.05) c.push([x, y])

  return c
}
// Light from the upper left: the (x + y) bands, lightest first.
const shadeUL = (cells: Pt[], ramp: readonly string[]): Cell[] => {
  const s = cells.map(([x, y]) => x + y)
  const lo = Math.min(...s)
  const sp = Math.max(1, Math.max(...s) - lo)

  return cells.map(([x, y], i): Cell => [x, y, ramp[Math.min(3, Math.floor((((s[i] ?? 0) - lo) / sp) * 3.99))] ?? '#FFFFFF'])
}
const moved = (cells: Cell[], ox: number, oy: number): Cell[] => cells.map(([x, y, c]) => [x + ox, y + oy, c])
const star = (n: number): Pt[] => {
  const c: Pt[] = []
  const m = n / 2
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (Math.abs(x + 0.5 - m) <= 1 || Math.abs(y + 0.5 - m) <= 1) c.push([x, y])

  return c
}
const starD = (n: number): Pt[] => {
  const c = new Set(star(n).map(q => q.join()))
  const m = n / 2
  if (n >= 8) {
    for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as Pt[]) {
      for (const [dx, dy] of CORE) c.add([Math.floor(m + sx * 2.5 + (sx > 0 ? 0 : -1)) + dx, Math.floor(m + sy * 2.5 + (sy > 0 ? 0 : -1)) + dy].join())
    }
  }

  return [...c].map(k => k.split(',').map(Number) as Pt)
}
// A glint: grows from 2 x 2 to 8 x 8, holds for three beats, shrinks, then four chips fly off (13 steps).
export const GLINT_STEPS = 13
const glintStep = (k: number, ramp: readonly string[]): Cell[] => {
  const seq = ([null, 2, 4, 6, 8, 8, 8, 6, 4, 'sat', 'sat2', null, null] as const)[k % GLINT_STEPS]
  if (seq === null || seq === undefined) return []
  if (seq === 'sat' || seq === 'sat2') {
    const d = seq === 'sat' ? 3 : 5

    return ([[-d, -d], [d, -d], [-d, d], [d, d]] as Pt[]).flatMap(([x, y]) => CORE.map(([a, b]): Cell => [x + a + 4, y + b + 4, ramp[seq === 'sat' ? 1 : 2] ?? '#FFFFFF']))
  }
  const cells = seq === 2 ? CORE : seq === 4 ? star(4).filter(([x, y]) => !((x === 0 || x === 3) && (y === 0 || y === 3))) : seq === 6 ? star(6) : starD(8)
  const o = (8 - seq) / 2

  // Shrinking (steps 7 and 8), it is a step darker: it fades out rather than just getting smaller.
  const fading = k % GLINT_STEPS >= 7
  const r = fading ? [ramp[1], ramp[2], ramp[3], ramp[3]].map(c => c ?? '#FFFFFF') : ramp

  return shadeUL(cells, r).map(([x, y, c]): Cell => [x + o, y + o, !fading && seq >= 6 && Math.abs(x + 0.5 - seq / 2) <= 1 && Math.abs(y + 0.5 - seq / 2) <= 1 ? (ramp[0] ?? c) : c])
}
// Bubbles: two rise in turn, each 4 cells growing to 6 (a ring: a lit spot at its upper left, its lower right rim darker, the middle
// clear), swaying a cell as they rise, then pop into four chips that darken as they fly (16 steps).
const bubbleStep = (k: number): Cell[] => {
  const sub = k % 8
  const R = HR.cyan
  const rise = ([4, 3, 3, 2, 1, 0, 'pop', 'pop2'] as const)[sub]
  if (rise === 'pop' || rise === 'pop2') {
    const d = rise === 'pop' ? 2 : 3

    return ([[-d, -d], [d, -d], [-d, d], [d, d]] as Pt[]).flatMap(([x, y]) => CORE.map(([a, b]): Cell => [x + a + 2, y + b + 2, R[rise === 'pop' ? 1 : 3] ?? '#FFFFFF']))
  }
  const n = sub < 3 ? 4 : 6
  const sway = [0, 0, 1, 1, 0, 0][sub] ?? 0
  const cells: Cell[] = n === 4
    ? shadeUL(disc(4), R)
    : disc(6).filter(([x, y]) => !(x >= 2 && x <= 3 && y >= 2 && y <= 3)).map(([x, y]): Cell => [x, y, x + y <= 3 ? (x <= 1 && y <= 1 ? (R[0] ?? '#FFFFFF') : (R[1] ?? '#FFFFFF')) : x + y >= 7 ? (R[3] ?? '#FFFFFF') : (R[2] ?? '#FFFFFF')])

  return moved(cells, sway, rise ?? 0)
}
// One piece of confetti at a time (a new one every 8 beats), 2 x 2, falling three cells a beat and swaying, flipping between two shades.
const confetti = (tick: number, _i: number): Cell[] => {
  const piece = Math.floor(tick / 8)
  const t = tick % 8
  const x = 4 + Math.round(hash(piece, 1) * 30)
  const y = -2 + t * 3
  const sw = Math.round(Math.sin(t * 0.8 + piece) * 1.5)
  const col = HR.conf[piece % 4] ?? HR.conf[0]
  const flip = Math.floor(t / 2) % 2

  return CORE.map(([a, b]): Cell => [x + sw + a, y + b, col[flip] ?? col[0]])
}
const BOLT: Pt[] = [[2, 0], [3, 0], [1, 1], [2, 1], [0, 2], [1, 2], [2, 2], [3, 2], [2, 3], [3, 3], [1, 4], [2, 4], [0, 5], [1, 5]]

// What a helper's effects sit on: the figure's cells in every frame of a state, found once for a kind of duck (bird, wear, star).
export type Kit = (states: string[]) => Colors[]
type Place = { ax: number; ay: number }
type Plan = { bubble: { on: string[]; ax: number; ay: number }[]; glintA: Place; glintB: Place; cheer: Place }
const PLANS = new Map<string, Plan>()

// The figure's cells in the 40 x 24 fine grid, over the frames; the done and failed breath too.
function usedBy(grids: Colors[], states: string[]): Uint8Array {
  const u = new Uint8Array(FW * FH)
  const all = states.some(s => s === 'done' || s === 'failed') ? [...grids, ...grids.map(breathe)] : grids
  for (const g of all) for (let y = 0; y < FH; y++) for (let x = 0; x < FW; x++) if (cellAt(g, x, y) !== undefined) u[y * FW + x] = 1

  return u
}
function placeBest(grids: Colors[], states: string[], steps: Cell[][], target: Pt): Place {
  const u = usedBy(grids, states)
  const cells = [...new Set(steps.flat().map(([x, y]) => `${x},${y}`))].map(k => k.split(',').map(Number) as Pt)
  const x0 = Math.min(...cells.map(c => c[0]))
  const y0 = Math.min(...cells.map(c => c[1]))
  const x1 = Math.max(...cells.map(c => c[0]))
  const y1 = Math.max(...cells.map(c => c[1]))
  let best: (Place & { score: number }) | undefined
  for (let ay = -y0 - 3; ay + y1 < FH + 3; ay++) {
    for (let ax = -x0 - 3; ax + x1 < FW + 3; ax++) {
      let vis = 0
      for (const [x, y] of cells) {
        const X = ax + x
        const Y = ay + y
        if (X >= 0 && X < FW && Y >= 0 && Y < FH && u[Y * FW + X] === 0) vis++
      }
      const score = vis / cells.length - 0.012 * Math.hypot(ax + (x0 + x1) / 2 - target[0], ay + (y0 + y1) / 2 - target[1])
      if (best === undefined || score > best.score) best = { ax, ay, score }
    }
  }

  return { ax: best?.ax ?? 0, ay: best?.ay ?? 0 }
}
const glintSteps = (ramp: readonly string[]) => Array.from({ length: GLINT_STEPS }, (_, k) => glintStep(k, ramp))
const BUBBLE_STEPS = Array.from({ length: 16 }, (_, k) => bubbleStep(k))
const WORK = ['dabble', 'read', 'run', 'think']
function planOf(key: string, kit: Kit): Plan {
  const hit = PLANS.get(key)
  if (hit !== undefined) return hit
  const sets = new Map<string, Colors[]>()
  const grids = (states: string[]) => {
    const k = states.join()
    let g = sets.get(k)
    if (g === undefined) {
      g = kit(states)
      sets.set(k, g)
    }

    return g
  }
  const TR: Pt = [36, 3]
  const TIP: Pt = [11, 6]
  const LT: Pt = [4, 6]
  const gold = glintSteps(HR.gold)
  const plan: Plan = {
    bubble: [{ on: WORK, ...placeBest(grids(WORK), WORK, BUBBLE_STEPS, TR) }, { on: ['type'], ...placeBest(grids(['type']), ['type'], BUBBLE_STEPS, LT) }],
    glintA: placeBest(grids(['done']), ['done'], gold, TR),
    glintB: placeBest(grids(['done']), ['done'], gold, TIP),
    cheer: placeBest(grids(['cheer']), ['cheer'], gold, TR),
  }
  PLANS.set(key, plan)

  return plan
}

// The back line behind the neck rises one fine pixel (2 art pixels) for a part of each 2.4 s: for the still states, done and failed.
const NECK = 18
const FEET_TOP = 22
function breathe(g: Colors): Colors {
  const out = g.slice()
  let x0 = 99
  for (let fx = 0; fx < NECK; fx++) for (let fy = 9; fy < FEET_TOP; fy++) if (cellAt(g, fx, fy) !== undefined) x0 = Math.min(x0, fx)
  for (let fx = x0; fx < NECK; fx++) {
    let t = -1
    for (let fy = 9; fy < FEET_TOP; fy++) {
      if (cellAt(g, fx, fy) !== undefined) {
        t = fy
        break
      }
    }
    if (t < 0) continue
    let b = t
    while (b + 1 < FEET_TOP && cellAt(g, fx, b + 1) !== undefined) b++
    const orig: (string | undefined)[] = []
    for (let fy = t; fy <= b; fy++) orig.push(cellAt(g, fx, fy))
    const fill = b === FEET_TOP - 1 || cellAt(g, fx, b + 1) !== undefined
    for (let fy = t - 1; fy <= b; fy++) setCell(out, fx, fy, fy + 1 <= b ? orig[fy + 1 - t] : fill ? orig[b - t] : undefined)
  }

  return out
}
export { breathe as breatheHelper }

// The eye, blush and bill in fine cells (from the 1 x frame), each grown by a cell: nothing is drawn there.
const faceOf = (frame: Frame): Set<number> => {
  const f = new Set<number>()
  frame.forEach((row, y) => {
    if (y >= 7) return
    ;[...row].forEach((c, x) => {
      if (!'kewOo'.includes(c)) return
      for (let dy = -1; dy <= 2; dy++) for (let dx = -1; dx <= 2; dx++) f.add((2 * y + dy + 8) * 128 + (2 * x + dx + 8))
    })
  })

  return f
}
const centroid = (g: Colors, hex: string): Pt | undefined => {
  let n = 0
  let sx = 0
  let sy = 0
  for (let fy = 0; fy < 14; fy++) for (let fx = 0; fx < 14; fx++) if (cellAt(g, fx, fy) === hex) { n++; sx += fx; sy += fy }

  return n > 0 ? [sx / n, sy / n] : undefined
}

// The helper picture (80 x 48) with its state's effects. `kit` gives the figure's pictures in given states, asked once for a kind of duck.
export function polishHelper(g: Colors, frame: Frame, fx: Extract<Polish, { kind: 'helper' }>, kit: Kit): Colors {
  const { state, at: ms } = fx
  let out = g.slice()
  if ((state === 'done' || state === 'failed') && breathPhase(ms)) out = breathe(g)
  const tick = Math.floor(ms / BEAT)
  const off = (fx.start * 5) % 8
  const face = faceOf(frame)
  const map = new Map<number, string>()
  const rings: { x: number; r: number }[] = []
  const add = (cells: Cell[], ax: number, ay: number) => {
    for (const [x, y, c] of cells) {
      const X = ax + x
      const Y = ay + y
      if (X < 0 || X >= FW || Y < 0 || Y >= FH || face.has((Y + 8) * 128 + (X + 8)) || cellAt(out, X, Y) !== undefined) continue
      map.set(Y * 128 + X, c)
    }
  }
  const P = WORK.includes(state) || state === 'type' || state === 'done' || state === 'cheer' ? planOf(`${fx.bird}|${fx.wear ?? ''}|${fx.opus ? 1 : 0}`, kit) : undefined
  if (P !== undefined && (WORK.includes(state) || state === 'type')) {
    const pl = P.bubble.find(b => b.on.includes(state))
    if (pl !== undefined) add(BUBBLE_STEPS[(tick + off) % 16] ?? [], pl.ax, pl.ay)
  }
  if (P !== undefined && state === 'done') {
    add(glintStep((tick + off) % GLINT_STEPS, HR.gold), P.glintA.ax, P.glintA.ay)
    add(glintStep((tick + off + 6) % GLINT_STEPS, HR.gold), P.glintB.ax, P.glintB.ay)
  }
  if (P !== undefined && state === 'cheer') {
    add(glintStep(tick % GLINT_STEPS, HR.gold), P.cheer.ax, P.cheer.ay)
    add(confetti(tick, 0), 0, 0)
  }
  if (state === 'wave') {
    // The "?" pulses white and sends amber rings out from itself (a radar ping).
    const q = centroid(g, ASKED)
    if (q !== undefined) {
      const k = tick % 8
      const R = HR.amber
      for (const [r0, thick] of [[2.5 + k * 1.1, 2]] as Pt[]) {
        const ci = r0 < 5 ? 1 : r0 < 7.5 ? 2 : 3
        for (let y = 0; y < FH; y++) {
          for (let x = 0; x < FW; x++) {
            const dd = Math.hypot(x - q[0], y - q[1])
            if (dd >= r0 - thick / 2 && dd < r0 + thick / 2) add([[x, y, R[ci] ?? '#FFC845']], 0, 0)
          }
        }
      }
      const t = [0, 0.35, 0.6, 0.35, 0, 0, 0, 0][k] ?? 0
      if (t > 0) for (let fy = 0; fy < 12; fy++) for (let fx2 = 0; fx2 < 14; fx2++) if (cellAt(g, fx2, fy) === ASKED) setCell(out, fx2, fy, mix(ASKED, '#FFFFFF', t))
    }
  }
  if (state === 'flinch') {
    // Stress lines flash out from the "!", the mark flashing white.
    const q = centroid(g, TOLD)
    if (q !== undefined) {
      const k = Math.floor(ms / BEAT) % 5
      const R = HR.red
      if (k >= 1 && k <= 3) {
        for (const ang of [-0.3, 0.7]) {
          for (let r = 3 + k; r < 6 + k * 1.5; r += 0.5) {
            const x = Math.round(q[0] + 1 + Math.cos(ang) * r)
            const y = Math.round(q[1] + 1 + Math.sin(ang) * r)
            add(CORE.map(([a, b]): Cell => [x + a, y + b, (k === 1 ? R[1] : k === 2 ? R[2] : R[3]) ?? '#E8412F']), 0, 0)
          }
        }
      }
      if (k <= 2) for (let fy = 0; fy < 12; fy++) for (let fx2 = 0; fx2 < 14; fx2++) if (cellAt(g, fx2, fy) === TOLD) setCell(out, fx2, fy, mix(TOLD, '#FFFFFF', [0.7, 0.4, 0.2][k] ?? 0))
    }
  }
  if (state === 'failed') {
    // Rain under the cloud, and a lightning bolt flashing.
    // One long drip at a time (2 x 6 cells, a trail of three 2 x 2 blocks) falling two cells a beat for ten beats, and the bolt flashing
    // twice in each turn.
    // The drip's head is its brightest pixel and its trail darkens upward (a stepped comet); where it lands two chips splash out and fade.
    // It falls onto the water (its head reaches the surface on beat 5); two chips splash up and a ring spreads on the water; then the bolt.
    const k = tick % 14
    const R = HR.rainb
    if (k < 6) add(Array.from({ length: 6 }, (_, i): Cell[] => [[0, i, R[i < 2 ? 3 : i < 4 ? 2 : 1] ?? '#FFFFFF'], [1, i, R[i < 2 ? 3 : i < 4 ? 2 : i < 5 ? 1 : 0] ?? '#FFFFFF']]).flat(), 1, 6 + k * 2)
    if (k === 6) add([[-2, 0], [3, 0]].flatMap(([x = 0, y = 0]) => CORE.map(([a, b]): Cell => [x + a, y + b, R[1] ?? '#FFFFFF'])), 1, 18)
    if (k === 7) add([[-3, -1], [4, -1]].flatMap(([x = 0, y = 0]) => CORE.map(([a, b]): Cell => [x + a, y + b, R[3] ?? '#FFFFFF'])), 1, 18)
    if (k >= 6 && k <= 9) rings.push({ x: 2, r: [1, 3, 5, 7][k - 6] ?? 1 })
    if (k === 12 || k === 13) add(shadeUL(BOLT, k === 12 ? HR.gold : BOLT_HOT), 1, 9)
  }
  for (const [k, c] of compliant(map)) setCell(out, k % 128, Math.floor(k / 128), c)
  // A done duck sends a slow ring out on the water, from under its middle, every 16 beats.
  if (state === 'done') {
    const ph = (tick + off) % 16
    if (ph < 8) rings.push({ x: 19, r: 2 + ph * 1.5 })
  }

  // The lead drawn as a duck (its plan just done) keeps the pool it sits in as the lead, on the lead's clock, so the water runs on unbroken.
  return fx.lead === true ? waterOf(out, AW, { at: ms, pool: true, rings }) : waterOf(out, AW, { at: ms, start: fx.start, wake: WORK.includes(state) || state === 'type', rings, frame })
}

// ---------------------------------------------------------------- water

// The water the ducks sit on, drawn last and only on clear cells of the fine grid (so never over a duck, its hat, its face, a prop or an
// effect), in 2 x 2 cells. A hue-shifted ramp (lit toward cyan, deep toward violet), kept low so it stays a calm backdrop on a dark terminal.
// Standing ducks get a band two cells deep at their feet: its surface with ripples drifting a cell every two beats (a loop of 9 cells, so it
// tiles with no seam), slower ones underneath going the other way, a shadow under the duck and its colour faintly reflected below, and now and
// then a glint (a bright cell, then a dim one). A duck at work leaves a wake behind it; a done duck sends a slow ring out; a failed duck's
// drip lands with a ring (polishHelper). A dabbling duck's own water (the frame's b and B rows) is shaded the same way, deeper further down.
export const WATER = { glint: '#DDF4FF', hi: '#8CCBEA', lit: '#5A9DCB', mid: '#3A75A8', deep: '#28507F', dark: '#1D3558' }
type WaterOpts = { at: number; start?: number; wake?: boolean; rings?: { x: number; r: number }[]; frame?: Frame; pool?: boolean; span?: [number, number] }
export function waterOf(g: Colors, W: number, o: WaterOpts): Colors {
  const H = g.length / W
  const CW = W >> 1
  const CH = H >> 1
  const at = (x: number, y: number) => g[2 * y * W + 2 * x]
  const put = (out: Colors, x: number, y: number, c: string) => {
    if (x < 0 || x >= CW || y < 0 || y >= CH) return
    for (const [dx, dy] of CORE) out[(2 * y + dy) * W + 2 * x + dx] = c
  }
  const beat = Math.floor(o.at / BEAT) + (o.start ?? 0)
  const out = g.slice()
  const free = (x: number, y: number) => x >= 0 && x < CW && y >= 0 && y < CH && at(x, y) === undefined
  // A dabbling duck's water: the frame's own b and B from row 8 down (cells 16 and down), shaded by depth.
  const f = o.frame
  const pond = f !== undefined && /^B+$/.test(f[f.length - 1] ?? '')
  const S = pond ? 16 : CH - 2
  // The duck's cells just above the surface (its belly, or what sits in the water), for its shadow, reflection and wake.
  const over: (string | undefined)[] = Array.from({ length: CW }, (_, x) => {
    for (let y = S - 1; y >= S - 3; y--) if (at(x, y) !== undefined) return at(x, y)
    return undefined
  })
  // Where its belly meets the water (the row just above the surface): the wake starts behind it.
  const body = over.map((_, x) => (at(x, S - 1) !== undefined ? x : -1)).filter(x => x >= 0)
  const x0 = body.length > 0 ? Math.min(...body) : CW >> 1
  const x1 = body.length > 0 ? Math.max(...body) : CW >> 1
  const drift = Math.floor(beat / 2)
  const back = Math.floor(beat / 3)
  const rip = (x: number) => ((x - drift) % 9 + 9) % 9 <= 1
  const ripDeep = (x: number) => ((x + back) % 13 + 13) % 13 === 0
  if (pond && f !== undefined) {
    for (let y = S; y < CH; y++) {
      for (let x = 0; x < CW; x++) {
        const c = f[y >> 1]?.[x >> 1]
        if (c !== 'b' && c !== 'B') continue
        const d = y - S
        let ink = d <= 1 ? (c === 'b' ? WATER.hi : WATER.lit) : d <= 3 ? (c === 'b' ? WATER.lit : WATER.mid) : d <= 5 ? WATER.deep : WATER.dark
        if (d >= 4 && (d === 4 ? rip(x) : ripDeep(x))) ink = d === 4 ? WATER.mid : WATER.deep
        if (d <= 1 && over[x] !== undefined) ink = WATER.mid
        if (at(x, y) !== undefined && out[2 * y * W + 2 * x] !== undefined) put(out, x, y, ink)
      }
    }
  } else {
    for (let x = 0; x < CW; x++) {
      // The band thins out over its last three cells each side, so it reads as water, not a shelf.
      // The lead's is a pool under it alone (its ring stands clear of it): from five cells behind its belly to three past it.
      const lo = o.span?.[0] ?? (o.pool === true ? x0 - 5 : 0)
      const hi = o.span?.[1] ?? (o.pool === true ? x1 + 3 : CW - 1)
      if (x < lo || x > hi) continue
      const end = Math.min(x - lo, hi - x)
      const edge = end === 0 ? 2 : end <= 2 ? 1 : 0
      if (free(x, S)) put(out, x, S, edge === 2 ? WATER.dark : edge === 1 ? WATER.deep : over[x] !== undefined ? WATER.deep : rip(x) ? WATER.lit : WATER.mid)
      if (free(x, S + 1) && edge < 2) {
        const above = over[x]
        put(out, x, S + 1, above !== undefined ? mix(above, WATER.deep, 0.68) : edge === 1 ? WATER.dark : ripDeep(x) ? WATER.mid : WATER.deep)
      }
    }
  }
  // A glint now and then on the open surface: a bright cell for a beat, then dim for one.
  const gb = ((beat % 16) + 16) % 16
  if (gb === 5 || gb === 6) {
    const round = Math.floor(beat / 16)
    const spots = Array.from({ length: CW }, (_, x) => x).filter(x => x >= 2 && x < CW - 2 && over[x] === undefined && (x < x0 - 2 || x > x1 + 2))
    const x = spots[Math.floor(hash(round, o.start ?? 0, 7) * spots.length)]
    if (x !== undefined && (pond || free(x, S) || out[2 * S * W + 2 * x] !== g[2 * S * W + 2 * x])) put(out, x, S, gb === 5 ? WATER.glint : WATER.hi)
  }
  // A wake behind a duck at work: two short dashes peel off its tail and drift back, fading.
  if (o.wake === true && body.length > 0) {
    for (const k of [0, 4]) {
      const d = (beat + k) % 8
      const x = x0 - 1 - d
      const ink = d < 3 ? WATER.hi : d < 6 ? WATER.lit : WATER.mid
      if (x >= 0 && (pond || out[2 * S * W + 2 * x] !== undefined) && at(x, S) === undefined || (pond && x >= 0)) put(out, x, S, ink)
    }
  }
  // Rings: a pair of bright cells moving apart along the surface, a cell lower once they are wide, darker as they spread.
  for (const { x, r } of o.rings ?? []) {
    const ink = r < 3 ? WATER.hi : r < 6 ? WATER.lit : WATER.mid
    const y = r >= 5 && !pond ? S + 1 : S
    for (const xx of [Math.round(x - r), Math.round(x + r)]) if (xx >= 0 && xx < CW && (o.pool !== true || (xx >= (o.span?.[0] ?? x0 - 5) && xx <= (o.span?.[1] ?? x1 + 3))) && (pond || at(xx, y) === undefined)) put(out, xx, y, ink)
  }

  return out
}
