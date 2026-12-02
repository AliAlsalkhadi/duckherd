import { DUCK_PALETTES, paletteOfColor } from './creatures'

// A small duck swimming right, in quarter blocks: tail, body, head and bill on one row, 7 cells wide.
// Duck gold: dark enough to read on a light terminal (3:1 on white), bright on the dark panel.
export const LEAD_COLOR = '#BD8C12'
// Helpers never use the lead duck's gold. Fourteen, ordered so helpers next
// to each other never look alike; the fifteenth starts over. Haiku's ducklings, and every helper while a
// theme is drawn, take their colour from this cycle. The grown ducks (Sonnet, Opus and any other model)
// choose from DUCK_PALETTES instead (pickHelperColor).
export const HELPER_COLORS = [
  '#4FB6A8', // teal
  '#E07FA8', // pink
  '#8CC765', // lime
  '#6FA0E6', // blue
  '#E8955A', // apricot
  '#C678DD', // purple
  '#56C2E6', // cyan
  '#E06C75', // red
  '#6FD6A8', // mint
  '#8E8CE8', // indigo
  '#C3C95B', // olive
  '#B48CB4', // mauve
  '#F2A2C0', // rose
  '#9AA7B8', // slate
]

// A helper's hat colour as a grown duck: the helper's name and id pick one of the four palettes and one of
// its fourteen hat and plume colours, the same pick every time for the same name and id (the colour is kept
// on its card, so it never changes while the helper lives). The palette then draws the whole duck: breed
// bodies and the Opus crown (paletteOfColor); the breed itself comes from the name (register.tsx).
export function pickHelperColor(name: string, id: string): string {
  // FNV-1a over the text, then a final mix so every bit counts.
  let h = 0x811c9dc5
  for (const ch of `${name}\u0000${id}`) {
    h = Math.imul(h ^ ch.codePointAt(0)!, 0x01000193)
  }
  h ^= h >>> 16
  h = Math.imul(h, 0x85ebca6b)
  h ^= h >>> 13
  h = Math.imul(h, 0xc2b2ae35)
  h ^= h >>> 16
  const palette = DUCK_PALETTES[(h >>> 0) % DUCK_PALETTES.length]
  const accents = palette?.accents ?? HELPER_COLORS

  return accents[((h >>> 0) >>> 3) % accents.length] ?? HELPER_COLORS[0] ?? '#4FB6A8'
}

// Where a helper's colour sits in its cycle (0 to 13): its place in HELPER_COLORS, or in its palette's hat colours.
export const colorSlot = (color: string): number => {
  const legacy = HELPER_COLORS.indexOf(color)

  return legacy >= 0 ? legacy : (paletteOfColor(color)?.at ?? 0)
}

// The model each agent runs on has a colour of its own, shown as its name on the card.
const MODEL_COLORS = { haiku: '#7FCFC4', sonnet: '#79A8EB', opus: '#C3A8E8', fable: '#E8B931' } as const

export function modelOf(id: string | undefined): { name: string; color: string } {
  const lower = (id ?? '').toLowerCase()
  if (lower.includes('haiku')) return { name: 'Haiku', color: MODEL_COLORS.haiku }
  if (lower.includes('sonnet')) return { name: 'Sonnet', color: MODEL_COLORS.sonnet }
  if (lower.includes('opus')) return { name: 'Opus', color: MODEL_COLORS.opus }
  if (lower.includes('fable')) return { name: 'Fable', color: MODEL_COLORS.fable }

  return { name: id || 'model', color: '#9AA7B8' }
}


