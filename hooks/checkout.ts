// One safety rule, always on: two helpers that edit the same checkout at once can overwrite each other, so a new editing
// helper is not started while another editing helper is running in that checkout (isolation "worktree" gives each its
// own copy). Whether a helper edits is read from its Agent call alone, conservatively: when it is not clear, it is not
// an editing helper, and nothing is blocked. Which checkout it edits is the folders it has been seen editing in, plus
// the absolute or ~ paths its brief names (each as its git toplevel, or the folder itself outside a repo); with none
// known it is taken to work in the session's own checkout. Pure; register.tsx keeps the record of running helpers.

// A checkout: a git toplevel (`repo`), or a folder that is no repo.
export type Target = { path: string; repo: boolean }

// A helper's job as the Agent call states it, and where it would run. `declared` is what its brief names, `observed` what
// the helper has been seen editing.
export type CheckoutRun = { description: string; isEditing: boolean; isIsolated: boolean; declared?: Target[]; observed?: Target[] }

// Agent types that only read (Claude Code's own).
const READ_ONLY_TYPES = new Set(['explore', 'plan', 'claude-code-guide'])

// Words that make the whole job read-only, wherever they are in the brief.
const READ_ONLY_JOB =
  /\bread[- ]only\b|\bno (?:edits|changes|file changes)\b|\b(?:do not|don'?t|never|must not|without)\s+(?:make\s+)?(?:any\s+)?(?:edit(?:ing|s)?|chang(?:e|es|ing)|modify(?:ing)?|writ(?:e|ing)|touch(?:ing)?)\s+(?:anything|any files?|files?|any code|the code|code|the repo|the repository)\b(?!\s+(?:other|else|besides|outside|but|except|apart|beyond|than|under|in|not|named|listed))|\b(?:do not|don'?t|never|must not)\s+(?:edit|modify|change|write|update)(?:ing)?(?:\s*(?:,|or|and|\/)\s*(?:edit|modify|change|write|update)(?:ing)?)*(?=\s*(?:[.!;)\n]|$))|\b(?:just|only)\s+(?:read|report|investigate|look|search|find|review|summari[sz]e|explain)\b/i

// A description that opens as a review, audit or check of someone's work: read-only, unless it names an edit too ("Review and fix"),
// whatever the task text the brief carries says (a reviewer is handed the task it checks, which may open with "Fix ...").
const REVIEW_HEAD = /^\s*(?:re-?review|review|audit|verify|re-?verify|double-check|critique)\b/i

// Verbs that change files by themselves, and verbs that do when what they act on is not only words for the person to read.
const EDIT_VERBS = 'implement|fix|refactor|rewrite|patch|rename|migrate|edit|modify'
const SOFT_VERBS = 'add|create|write|update|change|build|replace|remove|delete|move|port|extract|convert|wire'
const WORDS = 'summary|summaries|report|answer|explanation|note|notes|list|message|plan|review|analysis|findings|overview|reply|response|diagram|recap|digest|comment|comments'
const CODE_THINGS = 'files?|code|functions?|methods?|class(?:es)?|modules?|tests?|features?|bugs?|endpoints?|components?|scripts?|config|commands?|handlers?|pages?|apis?|routes?|fields?|options?|flags?|imports?|types?|\\w+\\.(?:py|ts|tsx|js|jsx|go|rs|java|rb|md|json|css|html|sh|c|cpp|h|yml|yaml|toml)'
const START = '(?:^|[.!?\\n:;]\\s*|[-*•]\\s+)(?:please\\s+|then\\s+|first\\s+|also\\s+|now\\s+)?'
const HARD = new RegExp(`${START}(?:${EDIT_VERBS})\\b`, 'i')
// "Add the login form", "Update the docs": an object that is not a piece of writing for the person ("Write a short summary").
const SOFT = new RegExp(`${START}(?:${SOFT_VERBS})\\s+(?!(?:\\S+\\s+){0,3}?(?:${WORDS})\\b)\\S`, 'i')
// "You are adding one feature to ...", "You are fixing ...": the brief's own opening.
const INTRO = new RegExp(`\\byou(?: are|'re| will be)\\s+(?:now\\s+)?(?:(?:implementing|fixing|refactoring|rewriting|editing|modifying|renaming|migrating)\\b|(?:adding|creating|writing|updating|building|changing|replacing|removing)\\b[^.\\n]{0,50}\\b(?:${CODE_THINGS})\\b)`, 'i')

// What makes a review an editing job too. Plain edit verbs count anywhere in the opening ("Review and fix the diff"). Verbs that are
// also nouns ("Audit the change", "Verify the commit", "Review the update") count only as a verb: after "and", "then", "or", a comma
// or the like ("Verify and update the changelog"), and not when what they act on is writing for the person ("and write a summary").
const REVIEW_EDITS = new RegExp(
  `\\b(?:fix|implement|refactor|rewrite|patch|edit|modify|apply)\\b(?!-)|(?:^|[,;&+/]|\\b(?:and|then|or|also|to)\\s)\\s*(?:then\\s+|also\\s+)?(?:update|add|create|rename|remove|delete|migrate|write|change|bump|commit)\\b(?!-)(?!\\s+(?:\\S+\\s+){0,3}?(?:${WORDS})\\b)`,
  'i',
)
// "don't update", "do not edit", "no changes": said to keep a verb out, so it is not an edit.
const NEGATED_EDIT = /\b(?:do not|don'?t|never|must not|without|no)\s+(?:\w+\s+)?(?:fix|implement|refactor|rewrite|patch|edit|modify|apply|update|add|create|rename|remove|delete|migrate|write|change|bump|commit)(?:e?s|ing)?\b/gi

/** Whether an Agent call's helper is going to edit files: only when its description or brief says so plainly. */
export function editsFiles(call: { description?: unknown; prompt?: unknown; subagent_type?: unknown }): boolean {
  const type = typeof call.subagent_type === 'string' ? call.subagent_type.trim().toLowerCase() : ''
  if (READ_ONLY_TYPES.has(type) || type === 'fork') return false
  const description = typeof call.description === 'string' ? call.description : ''
  const prompt = typeof call.prompt === 'string' ? call.prompt : ''
  // The lead duck's "Why <model>: ..." line is for the person, not the job.
  const brief = prompt.replace(/^\s*why (?:haiku|sonnet|opus)[^\n]*\n?/i, '')
  const text = `${description}.\n${brief}`
  if (READ_ONLY_JOB.test(text)) return false
  // A description that starts with a plain edit verb ("Fix the parser", "b2: Add the login form"), or a brief that says it.
  const head = description.replace(/^\s*[\w.-]{1,24}\s*:\s*/, '')
  if (REVIEW_HEAD.test(head)) return REVIEW_EDITS.test(head.replace(NEGATED_EDIT, ' '))

  return HARD.test(head) || SOFT.test(head) || HARD.test(brief) || SOFT.test(brief) || INTRO.test(brief)
}

const clip = (text: string, max: number) => (text.length <= max ? text : `${text.slice(0, max - 1)}…`)

/**
 * The absolute (/…) and home (~/…) paths a brief names, as written, without a trailing :line, punctuation or quote. A path
 * after a word or a URL's colon (and/or, https://host/x) is no path; a run in /tmp or another scratch place is no checkout
 * (`skip`). The caller works out which of them exist.
 */
export function pathsIn(text: string, home: string, skip: (path: string) => boolean = () => false): string[] {
  const found: string[] = []
  for (const m of text.matchAll(/(?<![\w/:.~-])((?:~|\/)\/?[^\s"'`<>()[\]{}|;,]*)/g)) {
    let word = m[1]!.replace(/[.:!?]+$/, '').replace(/(?::\d+)+$/, '').replace(/[.:!?]+$/, '')
    if (word.startsWith('~')) {
      if (!word.startsWith('~/') || home === '') continue
      word = `${home.replace(/\/+$/, '')}${word.slice(1)}`
    }
    if (!/^\/[^/]/.test(word) || skip(word)) continue
    word = word.replace(/\/+$/, '')
    if (!found.includes(word)) found.push(word)
  }

  return found
}

// The checkout two targets share: two repos only when they are the same one (a worktree inside a repo's folder is its own
// checkout), otherwise when one folder holds the other. The shared path, or undefined.
function sharedPath(a: Target, b: Target): string | undefined {
  if (a.repo && b.repo) return a.path === b.path ? a.path : undefined
  const holds = (outer: string, inner: string) => outer === '/' || inner === outer || inner.startsWith(`${outer}/`)
  if (holds(b.path, a.path)) return b.path
  if (holds(a.path, b.path)) return a.path

  return undefined
}

// The checkouts a run is in: what it names and has been seen editing; with none known, the fallback (or any checkout).
function targetsFor(r: CheckoutRun, fallback?: Target): Target[] {
  const known = [...(r.declared ?? []), ...(r.observed ?? [])]

  return known.length > 0 ? known : fallback !== undefined ? [fallback] : [{ path: '/', repo: false }]
}

/**
 * The lead duck's own edit in `target`'s checkout: the running editing helper that is in it (one in a worktree never is), or
 * undefined when none. The lead duck does not write under a helper.
 */
export function helperEditingIn(target: Target, running: readonly CheckoutRun[], fallback?: Target): CheckoutRun | undefined {
  return running.find(r => r.isEditing && !r.isIsolated && targetsFor(r, fallback).some(t => sharedPath(target, t) !== undefined))
}

/**
 * Why a helper about to start must wait or change: it would edit a checkout that an editing helper already running
 * in it is editing, undefined when it may start. Only a start that shares a checkout (no worktree) with a running one
 * that shares it too is held; read-only helpers and helpers in worktrees are never held. A helper's checkouts are what
 * it has been seen editing and what its brief names; with neither it is taken to work in `fallback` (the session's own
 * checkout), and with no fallback given, in the same one as every other such helper. A start and a runner whose checkouts
 * are all known and apart run side by side.
 */
export function checkoutVerdict(next: CheckoutRun, running: readonly CheckoutRun[], fallback?: Target): string | undefined {
  if (!next.isEditing || next.isIsolated) return undefined
  const targetsOf = (r: CheckoutRun) => targetsFor(r, fallback)
  const mine = targetsOf(next)
  const isAssumed = (next.declared ?? []).length === 0 && (next.observed ?? []).length === 0
  for (const other of running) {
    if (!other.isEditing || other.isIsolated) continue
    const theirs = targetsOf(other)
    const shared = mine.flatMap(a => theirs.map(b => sharedPath(a, b))).find(p => p !== undefined)
    if (shared === undefined) continue
    const where = fallback !== undefined || !isAssumed ? ` (${shared})` : ''
    const hint = isAssumed && fallback !== undefined ? " Its brief names no folder, so the session's is assumed; name the repo's absolute path in the brief to start it beside." : ''

    return `Two helpers would edit the same checkout${where} at once: "${clip(other.description, 50)}" is already editing it, and "${clip(next.description, 50)}" would overwrite its work or be overwritten. Start this one with isolation: "worktree" (one helper merges the branches afterwards), or wait for "${clip(other.description, 50)}" to report and start it then.${hint}`
  }

  return undefined
}
