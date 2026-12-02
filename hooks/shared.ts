// Readings every Duckherd session on this machine would otherwise make on its own (`claude agents --json`, a whole
// Claude process each time; the Memory section's ps, simctl and lsof), shared through one small file each under
// ~/.claude/duckherd/cache: a session that finds a fresh one uses it, else reads for itself and writes it for the others.
// The folder is the person's alone (0700) and each file 0600. A file is written whole to a temp file of the writing
// session's own and renamed into place, so a reader sees the old file or the new one, never half of one, and two
// sessions writing at once each rename a complete file (the last one stays). A reader takes a file only when it parses,
// has this format and scope, and is younger than the reader's own limit; anything else is a miss, and the reader reads
// for itself as before.

export const SHARED_VERSION = 1

export const sharedDir = (home: string) => `${home}/.claude/duckherd/cache`

// The value a shared file holds, when it is fresh: written at most `maxAgeMs` ago (and not in the future, give or take a
// second for clocks read a moment apart), for the same scope (the Claude config folder, so a session run with another
// CLAUDE_CONFIG_DIR doesn't take the default one's sessions).
export function freshShared<T>(text: string, now: number, maxAgeMs: number, scope: string): T | undefined {
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    return undefined
  }
  if (typeof parsed !== 'object' || parsed === null) return undefined
  const p = parsed as { v?: unknown; at?: unknown; scope?: unknown; value?: unknown }
  if (p.v !== SHARED_VERSION || typeof p.at !== 'number' || p.scope !== scope || p.value === undefined) return undefined
  const age = now - p.at
  if (!(age >= -1000 && age < maxAgeMs)) return undefined

  return p.value as T
}

// Whether a shared file of this name, by this session, may be written at all (the loader of an older Claude Code follows $
// only into functions of register.tsx, so the $ calls themselves are made there, with these pure checks from here).
export const sharedWritable = (home: string, name: string, owner: string): boolean =>
  home !== '' && /^[A-Za-z0-9_-]{1,80}$/.test(owner) && /^[a-z-]{1,40}$/.test(name)

// The status files to prune: `<id>.json` regular files (no links, folders or odd names) not written for `maxAgeMs`,
// never this session's own. A lead duck that runs writes its file at least every minute, so a file that old belongs
// to one that ended (closed, or gone without a word) that long ago.
export function staleStatusFiles(entries: readonly { name: string; kind: string; mtimeMs: number; isLink?: boolean }[], now: number, ownSessionId: string, maxAgeMs: number): string[] {
  return entries
    .filter(e => e.kind === 'file' && e.isLink !== true && /^[A-Za-z0-9][A-Za-z0-9_-]{0,127}\.json$/.test(e.name) && e.name !== `${ownSessionId}.json`)
    .filter(e => e.mtimeMs > 0 && now - e.mtimeMs > maxAgeMs)
    .map(e => e.name)
}
