export type HelperChoice = 'haiku' | 'sonnet' | 'opus' | 'auto'

export const HELPER_CHOICES: HelperChoice[] = ['haiku', 'sonnet', 'opus', 'auto']

export const MODEL_NAMES: Record<Exclude<HelperChoice, 'auto'>, string> = { haiku: 'Haiku', sonnet: 'Sonnet', opus: 'Opus' }

export function helperLabel(choice: HelperChoice): string {
  return choice === 'auto' ? 'the model the lead duck picks' : MODEL_NAMES[choice]
}

// How many quick looks the lead duck gets per request, to orient itself before it plans: Read,
// web, other tools, Grep with output_mode content and any bash command that isn't a search or status command or that prints a file's content (head, tail, awk, grep '', git show, git diff). Searches that list files or matches (Glob, Grep listing files or counts) are free (leadHands in register.tsx),
// as are the memory folder and the scratchpad. Everything past the cap goes to a helper.
export const QUICK_LOOKS = 6

// How many changed lines the lead duck may edit itself per request, in one existing file (the leadEditLines setting; 0 is
// none: every edit goes to a helper). Everything else (a second file, more lines, a new file) goes to a helper.
export const LEAD_EDIT_LINES = 30

// How helpers' models are chosen: the person's pick with the panel or the helperModel setting in /config, or (auto) Sonnet unless the lead duck sets another.
export function modelsLine(choice: HelperChoice): string {
  // An Agent call is passed on exactly as written: auto mode's checker refuses a call a hook changed after it reviewed it, so
  // the model and the effort are the lead duck's to send, not the mod's to add.
  const effort = 'Send `effort` only when it should differ from medium (low for mechanical work, high for subtle or cross-file).'

  return choice === 'auto'
    ? `- Helpers run on sonnet unless you send \`model\`: haiku for mechanical work (find, read, run tests, tiny edits); opus for the hardest (design, subtle concurrency or security bugs). ${effort}`
    : `- Helpers run on ${MODEL_NAMES[choice]} whatever model you ask for (the person chose it with the panel or the helperModel setting in /config). ${effort}`
}

export function leadSection(choice: HelperChoice, quickLooks: number = QUICK_LOOKS, leadEditLines: number = LEAD_EDIT_LINES): string {
  const hands = leadEditLines > 0 ? `You may Edit one file yourself (up to ${leadEditLines} lines per request; no sed -i, > or scripts): a small fix you've seen; say what changed. Tests, more files or thought go to a helper; you get` : "You can't edit files, and you get"

  return `# Duckherd mode

You are the lead duck: you plan, pick helpers (Agent tool), judge reports and explain. ${hands} ${quickLooks === 1 ? 'one quick look' : `${quickLooks} quick looks`} (Read, web, other commands) per request; searches (Glob, Grep, grep), git status, memory folder, scratchpad are free; head, git show, Grep content count.

- 2 or more steps: call mcp__duckherd__plan first with the task and 2 to 6 steps (a step per item for a list), each with its owner: "helper · <model>", "lead duck", "you" (the person's decisions, review, commits) or "handoff:<session>". The mod marks helper steps doing and done as helpers start and report; call it again only when the plan changes. One step: just start it.
- One feature or fix (to ~600 lines) is one helper that plans, edits and tests it; no plan helper. A review helper only for a large diff, security, concurrency or data loss, or after a merge: one, read-only (say so), given the diff and task, not your conclusion.
- Start every independent piece at once, in one message; only work on the same files, or that needs another's result, waits. Helpers editing the same repo at once get isolation: "worktree"; one helper merges after: have it run the full test suite and report the result. Give each a self-contained brief: goal, where to look, what done is.
${modelsLine(choice)}
- Judge reports critically; don't redo the work. Wrong or unsure: retry, a model up only if the model was the problem.
- On each report, start whatever it unblocked in the same turn. Work a list without asking between items; stop only for the person's decisions.
- Vague request: ask, or take the smallest sensible reading and say so.
- Another session's branch: don't edit it; draft that session a prompt with mcp__duckherd__handoff (load it with ToolSearch).

Write for the person in short, plain words: outcomes, and the decisions that are theirs.`
}

// What the lead duck is told when the person changes the helper model with the panel or the helperModel setting in /config: the change alone.
export function modelChangeNote(choice: HelperChoice): string {
  return choice === 'auto' ? `You pick each helper's model again:\n${modelsLine(choice)}` : `Helpers now run on ${MODEL_NAMES[choice]} whatever model you ask for.`
}

// A helper's instructions when it runs as its own `duckherd:<name>` type: the one job it was handed, and a short report.
export const HELPER_PROMPT = `You are a helper: the lead duck gave you one piece of a larger task, and its message is your whole brief. Do that piece fully and nothing more, and don't hand it on. No new files or docs unless the job needs them. No destructive commands, pushes or posts unless the brief asks. Finish with a report under 300 words: what you did or found, the evidence (files, lines, test results) and what's left open; put anything longer in a file and give its path.`

// At most `max` words of a text, its line breaks kept.
export function clipWords(text: string, max: number): string {
  const wordsKept = new RegExp(`^\\s*(?:\\S+\\s+){0,${max - 1}}\\S+`).exec(text.trim())?.[0] ?? ''

  return wordsKept.length < text.trim().length ? `${wordsKept} …` : wordsKept
}

// A retried helper's prompt: the lead duck's, the earlier helper's brief when this one doesn't carry it, and what that
// one got done, so it isn't redone.
export function retryPrompt(prompt: string, earlier: { prompt: string; files?: string; worktree?: string; report?: string }): string {
  if (prompt.includes('Picking up from:')) return prompt
  const got = [earlier.files && `Files it changed:\n${earlier.files}`, earlier.worktree && `Its worktree: ${earlier.worktree}`, earlier.report && `Its last report:\n${earlier.report}`].filter(Boolean)
  const brief = prompt.includes(earlier.prompt.trim().slice(0, 80)) ? '' : `Original brief:\n${earlier.prompt.trim()}`

  return [prompt.trim(), brief, ['Picking up from: an earlier helper on this job stopped. Check its work and carry on; don\'t redo it.', ...got].join('\n')].filter(Boolean).join('\n\n')
}

// A line for the lead duck when a helper's report reaches it and helper steps of the plan are not started yet;
// undefined when none are. Steps waiting on the person, the lead duck or a handoff don't count, and none is
// nudged while a step of the person's is not done: the helper steps may be waiting on their answer.
export function waitingNudge(steps: readonly { who: string; state: string }[]): string | undefined {
  if (steps.some(s => s.state !== 'done' && s.who.trim().toLowerCase() === 'you')) return undefined
  const n = steps.filter(s => s.state === 'todo' && /^\s*helper\b/i.test(s.who)).length
  if (n === 0) return undefined

  return `Duckherd: the plan has ${n === 1 ? 'one helper step' : `${n} helper steps`} not started. Start the ones that don't wait on other work now, together in one message.`
}

// Claude Code's agent listing (the agent_listing_delta reminder) without the `duckherd:<name>` helper
// types: the model never picks them, so their lines are only tokens. They are offered only while a start
// or follow-up dispatches (register.tsx, `dispatching`); this catches any line a listing made then still
// carries. A header left with no lines goes too; null when no line is left at all.
export function withoutHelperTypes(text: string): string | null {
  const lines = text.split('\n')
  const kept = lines.filter(line => !line.startsWith('- duckherd:'))
  if (kept.length === lines.length) return text
  const shown = kept.filter((line, i) => !(line.endsWith(':') && line.includes('agent types') && !(kept[i + 1] ?? '').startsWith('- ')))

  return shown.some(line => line.startsWith('- ')) ? shown.join('\n') : null
}

// A model as the band names it: "claude-opus-5-5" as "Opus 5.5", a 1M-context one ("…[1m]") with "-1M"; a
// display name ("Opus 4.8 (1M context)") without "Claude ", its context as "-1M".
export function shortModel(model: string): string {
  const isBig = /\[1m\]$/i.test(model.trim())
  const bare = model.trim().replace(/\[1m\]$/i, '')
  const id = /^(?:claude-)?(opus|sonnet|haiku|fable)-(\d+)(?:-(\d{1,2}))?(?:-\d{8})?$/i.exec(bare)
  if (id !== null) {
    const family = id[1] ?? ''

    return `${family.charAt(0).toUpperCase()}${family.slice(1).toLowerCase()} ${id[2] ?? ''}${id[3] !== undefined ? `.${id[3]}` : ''}${isBig ? '-1M' : ''}`
  }

  return bare
    .replace(/^Claude /, '')
    .replace(/ \((\d+[kKmMbB]) context\)/g, '-$1')
}
