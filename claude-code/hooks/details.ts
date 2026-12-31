import type { Details, FileDiff, FileRow } from '../types'
import { onPaths } from './core/actions'
import { SHOW_FORMAT, UNCOMMITTED, parseNameStatus, parseNumstat, parseShow, parseStatus, withStats } from './core/git'
import type { Git } from './repo'

// One drawing holds 100,000 characters of code in all.
const DIFF_LIMIT = 60_000

// The drawing refuses control characters other than tab and newline.
const clean = (text: string) => text.replace(/\r\n?/g, '\n').replace(/[\x00-\x08\x0b-\x1f\x7f]/g, '')

export async function loadDetails(git: Git, repo: string, hash: string): Promise<Details> {
  if (hash === UNCOMMITTED) {
    const [status, stats] = await Promise.all([
      git(['status', '--porcelain=v1', '-z', '--untracked-files=all'], repo),
      git(['diff', 'HEAD', '--numstat', '-z', '-M'], repo)
    ])
    if (!status.ok) return { error: 'git status failed.' }
    return { info: null, files: withStats(parseStatus(status.out), parseNumstat(stats.out)) }
  }
  // Merges are compared with their first parent. All at once: each reading takes a moment, and a click waits for them.
  const changes = (range: string[]) => Promise.all(['--name-status', '--numstat'].map((kind) => git(['diff-tree', '-r', '-M', '--no-commit-id', kind, '-z', ...range], repo)))
  const [show, first] = await Promise.all([git(['show', '-s', `--format=${SHOW_FORMAT}`, hash], repo), changes([`${hash}^1`, hash])])
  if (!show.ok) return { error: 'This commit could not be read.' }
  const info = parseShow(show.out)
  const [names, stats] = (info.parents.length > 0 ? first : await changes(['--root', hash])) as [typeof show, typeof show]
  if (!names.ok) return { error: 'The changed files could not be read.' }
  return { info: { ...info, body: clean(info.body) }, files: withStats(parseNameStatus(names.out), parseNumstat(stats.out)) }
}

/** The hunks of a one-file diff, cut to `max` characters. A cut hunk gets new line counts: a wrong count does not parse. */
export function clipDiff(raw: string, max = DIFF_LIMIT): { source: string; isCut: boolean } {
  const lines = clean(raw).split('\n')
  if (lines[lines.length - 1] === '') lines.pop()
  const start = lines.findIndex((l) => l.startsWith('@@ '))
  if (start === -1) return { source: '', isCut: false }
  const out: string[] = []
  let size = 0, header = -1, isCut = false
  for (const line of lines.slice(start)) {
    if (size + line.length + 1 > max) { isCut = true; break }
    if (line.startsWith('@@ ')) header = out.length
    out.push(line)
    size += line.length + 1
  }
  if (isCut && header >= 0) {
    const body = out.slice(header + 1)
    const m = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@(.*)$/.exec(out[header] as string)
    if (body.length === 0 || !m) out.length = header
    else {
      const count = (sign: string) => body.filter((l) => l[0] === ' ' || l[0] === sign).length
      out[header] = `@@ -${m[1]},${count('-')} +${m[2]},${count('+')} @@${m[3]}`
    }
  }
  return { source: out.join('\n'), isCut }
}

export async function loadDiff(git: Git, repo: string, hash: string, file: FileRow): Promise<FileDiff> {
  const flags = ['--no-color', '--no-ext-diff']
  const isNew = hash === UNCOMMITTED && file.status === 'U'
  const paths = file.oldPath && file.oldPath !== file.path ? [file.oldPath, file.path] : [file.path]
  const r = await git(
    isNew ? ['diff', ...flags, '--no-index', '--', '/dev/null', file.path]
      : hash === UNCOMMITTED ? onPaths(['diff', ...flags, '-M', 'HEAD'], paths)
        : onPaths(['show', ...flags, '--format=', '-M', '--diff-merges=first-parent', hash], paths),
    repo
  )
  // --no-index answers exit code 1 for "differs".
  if (!r.ok && !(isNew && r.out)) return { path: file.path, note: 'This diff could not be read.' }
  const { source, isCut } = clipDiff(r.out)
  if (source) return { path: file.path, source, ...(isCut ? { note: 'Only the start of this long diff is shown.' } : {}) }
  return { path: file.path, note: /^Binary files /m.test(r.out) ? 'Binary file.' : isCut ? 'This diff is too long to show here.' : 'No lines changed.' }
}
