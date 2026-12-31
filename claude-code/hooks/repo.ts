import { seenOn } from './core/actions'
import type { Commit, Label, View } from '../types'
import { inProgress } from './changes'
import { FIELD, REFS_ARGS, STASH_ARGS, logArgs, parseLog, parseRefs, parseStashes, parseStatus, type RefInfo } from './core/git'
import { repeatsLocalBranch } from './core/format'

export type Git = (args: string[], cwd: string, stdin?: string) => Promise<{ ok: boolean; out: string }>

export async function repoRoot(git: Git, dir: string): Promise<string | null> {
  const r = await git(['rev-parse', '--show-toplevel'], dir)
  return r.ok ? r.out.trim() : null
}

export function labelsByHash(refs: RefInfo, branch: string | null): Record<string, Label[]> {
  const labels: Record<string, Label[]> = {}
  const add = (hash: string, label: Label) => { (labels[hash] ??= []).push(label) }
  const heads = [...refs.heads].sort((a, b) => Number(b.name === branch) - Number(a.name === branch))
  for (const h of heads) add(h.hash, { text: h.name, name: h.name, kind: h.name === branch ? 'current' : 'branch' })
  for (const r of refs.remotes) {
    const here = refs.heads.filter((h) => h.hash === r.hash).map((h) => ({ kind: 'head', name: h.name }))
    // `origin/dev` right beside `dev` says nothing new, so only the remote's name is kept.
    add(r.hash, { text: repeatsLocalBranch(r.name, here) ? r.name.slice(0, r.name.indexOf('/')) : r.name, name: r.name, kind: 'remote' })
  }
  for (const t of refs.tags) add(t.hash, { text: t.name, name: t.name, kind: 'tag' })
  return labels
}

export async function loadView(git: Git, dir: string, max: number, now: number, only: string | null = null, remotes = true): Promise<View> {
  const root = await repoRoot(git, dir)
  if (!root) return { error: `${dir} is not in a git repository.` }
  const [log, refsOut, head, symbolic, status, counts, upstream, remoteNames, stashes, operation] = await Promise.all([
    git(logArgs({ max: max + 1, skip: 0, branches: only ? [only] : [], remotes }), root),
    git(REFS_ARGS, root),
    git(['rev-parse', '--verify', '-q', 'HEAD'], root),
    git(['symbolic-ref', '-q', '--short', 'HEAD'], root),
    git(['status', '--porcelain=v1', '-z', '--untracked-files=all'], root),
    git(['rev-list', '--left-right', '--count', 'HEAD...@{upstream}'], root),
    git(['rev-parse', '--abbrev-ref', '--symbolic-full-name', '@{upstream}'], root),
    git(['remote'], root),
    git(STASH_ARGS, root),
    inProgress(git, root)
  ])
  if (!log.ok && head.ok) return { error: 'git log failed in this repository.' }
  const all = log.ok ? parseLog(log.out) : []
  const commits: Commit[] = all.slice(0, max).map(({ hash, parents, author, committed, subject, mr }) => ({ hash, parents, author, committed, subject, ...(mr ? { mr } : {}) }))
  const shown = new Set(commits.map((c) => c.hash))
  const branch = symbolic.ok ? symbolic.out.trim() : null
  const refs = parseRefs(refsOut.out)
  const labels = labelsByHash(remotes ? refs : { ...refs, remotes: [] }, branch)
  for (const hash of Object.keys(labels)) if (!shown.has(hash)) delete labels[hash]
  const changed = status.ok ? parseStatus(status.out) : []
  const [ahead, behind] = counts.ok ? counts.out.trim().split(/\s+/).map(Number) : [0, 0]
  const names = remoteNames.out.split('\n').filter(Boolean)
  return {
    repo: root, branch, labels, commits,
    head: head.ok ? head.out.trim() : null,
    upstream: upstream.ok ? upstream.out.trim() : null, remotes: names,
    seenOn: Object.fromEntries(names.map((r) => [r, seenOn(refs.remotes, r, branch ?? '')])),
    ahead: ahead || 0, behind: behind || 0,
    uncommitted: changed.length, untracked: changed.filter((f) => f.status === 'U').length,
    stashes: stashes.ok ? parseStashes(stashes.out).filter((s) => !only && shown.has(s.base)) : [], inProgress: operation,
    hasMore: all.length > max, loadedAt: now
  }
}

/** Changes whenever the drawing would: files, branches, the checked-out commit. */
export async function stampOf(git: Git, root: string): Promise<string> {
  const parts = await Promise.all([
    git(['status', '--porcelain=v1', '-z', '--branch', '--untracked-files=all'], root),
    git(['for-each-ref', '--format=%(refname)%(objectname)'], root),
    git(['rev-parse', '-q', '--verify', 'HEAD'], root),
    git(['diff', 'HEAD', '--numstat', '-z'], root)
  ])
  return parts.map((p) => p.out).join('\n')
}

/** Commits on local branches made at or after `since` (unix seconds). A pull's older commits stay out by their date. */
export async function commitsSince(git: Git, dir: string, since: number): Promise<string[]> {
  const r = await git(['-c', 'log.showSignature=false', 'log', '--branches', `--format=%H${FIELD}%ct`, '--max-count=100', 'HEAD', '--'], dir)
  if (!r.ok) return []
  return r.out.split('\n').filter(Boolean).map((l) => l.split(FIELD)).filter(([, at]) => Number(at) >= since).map(([hash]) => hash as string)
}
