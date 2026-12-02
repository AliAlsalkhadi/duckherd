// The settings people can change (plugin.json "userConfig", edited with /config or `claude plugin configure`),
// read once as the plugin registers. Pure, so tests can reach it. A value that is missing, the wrong kind or out
// of range falls back to the default below, so a typo in a setting never breaks the mod.

import type { KeepWarmMode } from './cache'
import type { ChatEffort } from './effort'
import { asChatEffort } from './effort'
import { asKeepWarmMode } from './cache'

export type Settings = {
  /** Whether the lead duck is on when a session starts. Off: plain Claude until /duckherd on, for that session. */
  startOn: boolean
  /** Quick looks (Read, web, other commands; searches that list files or matches, such as Glob and Grep without output_mode content, and status commands are free; commands that print a file's content count) the lead duck gets per request before it must hand work to a helper. */
  quickLooks: number
  /** Changed lines the lead duck may edit itself per request, in one existing file; 0 sends every edit to a helper. */
  leadEditLines: number
  /** The 5-hour usage window's percent at which the throttle tightens. */
  throttleFiveHour: number
  /** How many points past the weekly pace (percent used above percent of the week gone) before the throttle tightens. */
  throttleWeekMargin: number
  /** Keep-warm's starting mode; /duckherd keep-warm still changes it, and the choice made there is remembered. */
  keepWarm: KeepWarmMode
  /** The lead duck's own effort at start; edit it here. */
  chatEffort: ChatEffort
  /** Usage throttle: 'on' or 'off' (set in /config). */
  throttle: 'on' | 'off'
  /** Which model helpers run on: auto (the lead duck picks), haiku, sonnet or opus. */
  helperModel: string
  /** The cmux command line to use, or '' to find it (CMUX_BUNDLED_CLI_PATH, else the usual place). */
  cmuxPath: string
  /** Whether the ducks' sounds are on at start; /duckherd crew on|off still changes it. */
  sounds: boolean
  /** A folder with extra themes (the format is in themes.ts), or ''. Other installed plugins' themes are found without it. */
  themesDir: string
  /** The theme drawn at start: 'ducks', or the id of a theme found. /duckherd crew theme still changes it. */
  theme: string
  /** Whether keep-awake starts on: the machine is kept from sleeping while the lead duck or a helper works. */
  keepAwake: boolean
  /** Whether a small status file per lead duck is written to ~/.claude/duckherd/dashboard/ for outside tools. Off by default. */
  statusFiles: boolean
}

export const DEFAULTS: Settings = {
  startOn: true,
  quickLooks: 6,
  leadEditLines: 30,
  throttleFiveHour: 80,
  throttleWeekMargin: 10,
  keepWarm: 'off',
  chatEffort: 'off',
  throttle: 'on',
  helperModel: 'auto',
  cmuxPath: '',
  sounds: true,
  themesDir: '',
  theme: 'ducks',
  statusFiles: false,
  keepAwake: false,
}

type Raw = Readonly<Record<string, unknown>>

function whole(raw: unknown, fallback: number, min: number, max: number): number {
  const n = typeof raw === 'number' ? raw : typeof raw === 'string' && raw.trim() !== '' ? Number(raw) : NaN

  return Number.isFinite(n) && n >= min && n <= max ? Math.round(n) : fallback
}

function flag(raw: unknown, fallback: boolean): boolean {
  if (typeof raw === 'boolean') return raw
  if (typeof raw !== 'string') return fallback
  const said = raw.trim().toLowerCase()
  if (['true', 'on', 'yes', '1'].includes(said)) return true
  if (['false', 'off', 'no', '0'].includes(said)) return false

  return fallback
}

const text = (raw: unknown): string => (typeof raw === 'string' ? raw.trim() : '')

export function readSettings(options: Raw): Settings {
  const theme = text(options.theme)

  return {
    startOn: flag(options.startOn, DEFAULTS.startOn),
    quickLooks: whole(options.quickLooks, DEFAULTS.quickLooks, 0, 20),
    leadEditLines: whole(options.leadEditLines, DEFAULTS.leadEditLines, 0, 100),
    throttleFiveHour: whole(options.throttleFiveHour, DEFAULTS.throttleFiveHour, 1, 100),
    throttleWeekMargin: whole(options.throttleWeekMargin, DEFAULTS.throttleWeekMargin, 0, 100),
    keepWarm: asKeepWarmMode(text(options.keepWarm).toLowerCase(), DEFAULTS.keepWarm),
    chatEffort: asChatEffort(options.chatEffort, DEFAULTS.chatEffort),
    throttle: text(options.throttle).toLowerCase() === 'off' ? 'off' : 'on',
    helperModel: ['haiku', 'sonnet', 'opus'].includes(text(options.helperModel).toLowerCase()) ? text(options.helperModel).toLowerCase() : DEFAULTS.helperModel,
    cmuxPath: text(options.cmuxPath),
    sounds: flag(options.sounds, DEFAULTS.sounds),
    themesDir: text(options.themesDir),
    theme: theme === '' ? DEFAULTS.theme : theme.toLowerCase(),
    statusFiles: flag(options.statusFiles, DEFAULTS.statusFiles),
    keepAwake: flag(options.keepAwake, DEFAULTS.keepAwake),
  }
}

/** A path as the person typed it: `~/` is their home folder, a path without a leading slash starts there too. */
export function homePath(path: string, home: string): string {
  return path.startsWith('/') ? path : `${home}/${path.replace(/^~\/?/, '')}`
}
