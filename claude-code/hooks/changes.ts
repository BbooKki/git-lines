import type { Ask, FileRow, Operation } from '../types'
import { onPaths } from './core/actions'
import { BIG_FILE, addedLines, isSecretFile, secretInText, type CommitRisk } from './core/commit_check'
import type { Git } from './repo'

export type Files = { size: (path: string) => Promise<number | null>; read: (path: string) => Promise<string | null> }
type Of<K extends Ask['kind']> = Extract<Ask, { kind: K }>

/** A staged rename is two paths to git; naming only the new one leaves the old one deleted. */
const pathsOf = (f: { path: string; oldPath?: string; status: string }) => (f.status === 'R' && f.oldPath ? [f.oldPath, f.path] : [f.path])

export const stageArgs = (f: FileRow) => onPaths(['add'], [f.path])
export const unstageArgs = (f: FileRow) => onPaths(['restore', '--staged'], pathsOf(f))
export const discardArgs = (a: Of<'discard'>) => a.status === 'U' ? onPaths(['clean', '-f'], [a.path]) : onPaths(['restore', '--source=HEAD', '--staged', '--worktree'], pathsOf(a))

export const countFiles = (n: number) => `${n} ${n === 1 ? 'file' : 'files'}`
/** What a yes was given for: anything that changed since makes it void. */
export const fingerprint = (files: readonly FileRow[]) => JSON.stringify(files.map((f) => [f.path, f.status, f.staged, f.unstaged, f.additions, f.deletions]))

export function explainDiscard(a: Of<'discard'>): string {
  if (a.status === 'U' || a.status === 'A') return `Deletes the new file ${a.path}. It was never committed, so this cannot be undone.`
  if (a.status === 'R') return `Renames ${a.path} back to ${a.oldPath} as in the last commit. Changes in it are lost, and this cannot be undone.`
  return `Restores ${a.path} to the last commit. Your changes to it are lost, and this cannot be undone.`
}

export function explainDiscardAll(a: Of<'discardAll'>): string {
  const tracked = a.tracked > 0 ? `Throws away the changes to ${countFiles(a.tracked)}${a.added > 0 ? `, and deletes ${a.added === a.tracked ? (a.added === 1 ? 'it' : 'them') : `the ${a.added} newly added`}` : ''}.` : ''
  const untracked = a.untracked === 0 ? '' : a.clean ? `Deletes ${countFiles(a.untracked)} git does not know yet.` : `Keeps ${countFiles(a.untracked)} git does not know yet.`
  return [tracked, untracked, 'This cannot be undone.'].filter(Boolean).join(' ')
}

/** Exactly what the commit would include: the staged files, or everything when nothing is staged. Orca's checks. */
export async function commitRisks(git: Git, disk: Files, repo: string, files: readonly FileRow[]): Promise<CommitRisk[]> {
  const isStaged = files.some((f) => f.staged)
  const included = files.filter((f) => (isStaged ? f.staged : true) && f.status !== 'D')
  if (included.length === 0) return []
  const diff = await git(['-c', 'core.quotePath=false', 'diff', ...(isStaged ? ['--cached'] : ['HEAD']), '-U0', '--no-color', '--no-ext-diff', '--src-prefix=a/', '--dst-prefix=b/'], repo)
  const added = addedLines(diff.out)
  const sizes = new Map<string, number>()
  if (isStaged) {
    const r = await git(['cat-file', '--batch-check=%(objectsize)'], repo, included.map((f) => `:${f.path}\n`).join(''))
    r.out.split('\n').forEach((n, i) => { const f = included[i]; if (f && /^\d+$/.test(n)) sizes.set(f.path, Number(n)) })
  } else for (let i = 0; i < included.length; i += 25) {
    await Promise.all(included.slice(i, i + 25).map(async (f) => {
      const size = await disk.size(`${repo}/${f.path}`)
      if (size === null) return
      sizes.set(f.path, size)
      const text = f.status === 'U' && size < 1 << 20 ? await disk.read(`${repo}/${f.path}`) : null
      if (text !== null) added.set(f.path, text)
    }))
  }
  return included.flatMap((f) => {
    const found = secretInText(added.get(f.path) ?? '')
    const size = sizes.get(f.path) ?? 0
    return [isSecretFile(f.path) && 'looks like a secrets file', found, size > BIG_FILE && `is ${Math.round(size / 1024 / 1024)} MB`]
      .flatMap((reason) => (reason ? [{ path: f.path, reason }] : []))
  })
}

/** A merge or the like that waits for its commit, or null. */
export async function inProgress(git: Git, repo: string): Promise<Operation | null> {
  const has = async (ref: string) => (await git(['rev-parse', '-q', '--verify', ref], repo)).ok
  const [merge, pick, revert, rebase, onBranch] = await Promise.all([has('MERGE_HEAD'), has('CHERRY_PICK_HEAD'), has('REVERT_HEAD'), has('REBASE_HEAD'), git(['symbolic-ref', '-q', 'HEAD'], repo)])
  return rebase && !onBranch.ok ? 'rebase' : pick ? 'cherry-pick' : revert ? 'revert' : merge ? 'merge' : null
}

/** Why these files can't be committed as they are, or null. */
export async function commitProblem(git: Git, repo: string, message: string, files: readonly FileRow[]): Promise<string | null> {
  if (!message.trim()) return 'Write a commit message first.'
  if (files.length === 0) return 'There is nothing to commit.'
  if ((await git(['ls-files', '-u'], repo)).out.trim()) return 'Resolve the conflicts and stage the files first.'
  const operation = files.some((f) => f.staged) ? null : await inProgress(git, repo)
  return operation ? `Stage the files you want in this ${operation} first.` : null
}
