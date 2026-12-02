// The prompt cache's clock and bill. Pure helpers (no engine calls) so the tests can reach them.
//
// Prices: base input $/MTok and the cache-read multiplier from platform.claude.com/docs/en/about-claude/pricing (checked 2026-11-30).
// Cache writes cost 1.25x base for the 5-minute TTL and 2x for the 1-hour TTL. A read costs 0.1x on most models, 0.05x on Opus 5.5 and
// Sonnet 5.5, and 0.025x on Fable/Mythos 5.1 and 5.2.

const HOUR_MS = 3600000
const MINUTE_MS = 60000
// A cold-cache hold is only worth it above this much context (smaller re-writes cost cents).
export const COLD_MIN_TOKENS = 20000
// A held message goes through when sent again within this long.
const HOLD_WINDOW_MS = 2 * MINUTE_MS
// Keep-warm pings start this long before the cache would go cold, and stop after this long untyped.
const WARM_LEAD_MS = 3 * MINUTE_MS
// On the 1-hour cache Claude Code can compact an idle long conversation (its `idleCompaction` setting; the docs give no exact minutes, and a changelog-sourced
// figure of ~54 min is unconfirmed), which would replace the conversation with its own summary. So the long TTL is pinged 10 minutes early, at 50 minutes.
const WARM_LEAD_LONG_MS = 10 * MINUTE_MS
export const warmLeadMs = (ttl: number) => (ttl >= HOUR_MS ? WARM_LEAD_LONG_MS : WARM_LEAD_MS)
export const warmLeadText = (ttl: Ttl) => (ttl === '1h' ? '10 minutes' : '3 minutes')
const WARM_IDLE_STOP_MS = 3 * HOUR_MS
export const WARM_PING_TEXT = "(keep-warm ping: reply with just 'ok')"

// First matching row wins (model id lowercased, dots turned into dashes): [pattern, base $/MTok, cache-read multiplier].
const PRICES: [RegExp, number, number][] = [
  [/(fable|mythos)-5-2/, 8, 0.025],
  [/(fable|mythos)-5-1/, 10, 0.025],
  [/(fable|mythos)-5(?!-\d)/, 10, 0.1],
  [/fable|mythos/, 8, 0.025],
  [/opus-5-5/, 4, 0.05],
  [/opus/, 5, 0.1],
  [/sonnet-5-5/, 2, 0.05],
  [/sonnet-4/, 3, 0.1],
  [/sonnet/, 2, 0.1],
  [/haiku-4/, 1, 0.1],
  [/haiku/, 0.1, 0.1],
]
const DEFAULT_PRICE: [number, number] = [5, 0.1]
// Haiku 5.5 charges 5x for a prompt over this many tokens.
const HAIKU_LONG_TOKENS = 100000

function priceRow(model: string): [number, number] {
  const m = model.toLowerCase().replace(/\./g, '-')
  const row = PRICES.find(([re]) => re.test(m))

  return row ? [row[1], row[2]] : DEFAULT_PRICE
}

export function basePrice(model: string, tokens = 0): number {
  const [base] = priceRow(model)

  return /haiku-5-5/.test(model.toLowerCase().replace(/\./g, '-')) && tokens > HAIKU_LONG_TOKENS ? base * 5 : base
}

export const readMultiplier = (model: string): number => priceRow(model)[1]

export type Ttl = '5m' | '1h'

// `promptCacheTtl` setting or CLAUDE_CODE_PROMPT_CACHE_TTL env (env wins); default 1h (a subscription within its plan's usage). Claude Code drops the
// main conversation to 5m on usage credits, an API key or a cloud provider, which duckherd can't see: those people set the env or setting.
export function parseTtl(env: unknown, setting: unknown): Ttl {
  for (const v of [env, setting]) {
    if (v === '5m' || v === '1h') return v
  }

  return '1h'
}

export const ttlMs = (ttl: Ttl) => (ttl === '5m' ? 5 * MINUTE_MS : HOUR_MS)

export function isCold(now: number, lastTurnAt: number | undefined, ttl: number): boolean {
  return lastTurnAt !== undefined && now - lastTurnAt > ttl
}

// Re-writing `tokens` of context into the cache, in dollars, and as a multiple of a warm read (0.1x, 0.05x or 0.025x by model).
export function rewriteCost(tokens: number, model: string, ttl: Ttl): { usd: number; times: number } {
  const mult = ttl === '5m' ? 1.25 : 2

  return { usd: (tokens / 1e6) * basePrice(model, tokens) * mult, times: Math.round((mult / readMultiplier(model)) * 100) / 100 }
}

function duration(ms: number): string {
  const mins = Math.floor(ms / MINUTE_MS)
  if (mins < 60) return `${mins}m`

  return `${Math.floor(mins / 60)}h ${mins % 60}m`
}

export function tokensText(n: number): string {
  return n >= 1000 ? `${Math.round(n / 1000)}k` : String(n)
}

function money(usd: number): string {
  return usd < 0.1 ? `$${usd.toFixed(3)}` : `$${usd.toFixed(2)}`
}

export function coldMessage(idleMs: number, tokens: number, model: string, ttl: Ttl): string {
  const c = rewriteCost(tokens, model, ttl)

  return `Cache has gone cold (idle ${duration(idleMs)}). This message re-reads ~${tokensText(tokens)} tokens: about ${money(c.usd)} at API prices (~${c.times}× a warm message). Press Enter again to send.`
}

export type Held = { text: string; at: number }

// What a submit does: 'pass' (send), or 'hold' (show the notice, remember the text).
export function holdDecision(i: { now: number; lastTurnAt: number | undefined; ttl: number; tokens: number; text: string; held: Held | undefined }): 'pass' | 'hold' {
  if (!isCold(i.now, i.lastTurnAt, i.ttl)) return 'pass'
  if (i.tokens < COLD_MIN_TOKENS) return 'pass'
  if (i.held !== undefined && i.held.text === i.text && i.now - i.held.at <= HOLD_WINDOW_MS) return 'pass'

  return 'hold'
}

// Park mode: the panel stops redrawing the ducks after this long without a message, helper start or panel key, once the cache is cold
// and nothing runs. The time shown is when the cache went cold.
export const PARK_QUIET_MS = 5 * MINUTE_MS
export function parkedSince(i: { now: number; lastTurnAt: number | undefined; lastActiveAt: number; ttl: number; busy: boolean }): number | undefined {
  if (i.busy || i.lastTurnAt === undefined || !isCold(i.now, i.lastTurnAt, i.ttl) || i.now - i.lastActiveAt < PARK_QUIET_MS) return undefined

  return i.lastTurnAt + i.ttl
}

// One keep-warm tick: 'ping', 'stop' (3 hours without the person typing), or 'wait'.
export function keepWarmStep(i: { now: number; lastTurnAt: number | undefined; lastTypedAt: number; ttl: number; busy: boolean; pingedFor: number | undefined }): 'ping' | 'stop' | 'wait' {
  if (i.now - i.lastTypedAt >= WARM_IDLE_STOP_MS) return 'stop'
  if (i.busy || i.lastTurnAt === undefined) return 'wait'
  if (i.pingedFor === i.lastTurnAt) return 'wait'

  return i.now >= i.lastTurnAt + i.ttl - warmLeadMs(i.ttl) ? 'ping' : 'wait'
}

// Keep-warm: 'off' (the default, in every session until the person turns it on) never pings; 'on' pings whenever idle; 'auto' only while a plan is unfinished and the
// context is at least WARM_AUTO_TOKENS, where a cold re-read costs most.
export type KeepWarmMode = 'on' | 'off' | 'auto'
const WARM_AUTO_TOKENS = 100000

export function asKeepWarmMode<T extends KeepWarmMode | null>(value: unknown, fallback: T | 'auto' = 'off' as T | 'auto'): KeepWarmMode | T {
  return value === 'on' || value === 'off' || value === 'auto' ? value : fallback
}

export function warmWanted(mode: KeepWarmMode, planUnfinished: boolean, contextTokens: number): boolean {
  return mode === 'on' || (mode === 'auto' && planUnfinished && contextTokens >= WARM_AUTO_TOKENS)
}

export function warmWhen(mode: KeepWarmMode): string {
  return mode === 'auto' ? `only while a plan is unfinished and the context is ${WARM_AUTO_TOKENS / 1000}k or more` : 'whenever you are away'
}

