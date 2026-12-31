import type { Branch, Commit, Filters, Found } from '../types'
import { BRANCHES_ARGS, parseBranches } from './core/branches'
import { escapeRegex, looksLikeHash } from './core/format'
import { LOG_FORMAT, REFS_ARGS, SINCE_CHOICES, cleanPath, filterLogArgs, hasFilter, parseLog, parseRefs, searchArgs, type LogCommit } from './core/git'
import { labelsByHash, type Git } from './repo'

export const MAX_FOUND = 300

export const NO_FILTERS: Filters = { query: '', author: '', path: '', since: '' }
export const isSearching = (f: Filters) => f.query.trim() !== '' || hasFilter(f)

/** Message, author or hash, narrowed by the filters. The same rules as the Git Lines panel. */
export async function searchCommits(git: Git, repo: string, branch: string | null, filters: Filters, remotes = true): Promise<Found> {
  const query = filters.query.trim()
  const opts = { query, remotes, max: MAX_FOUND + 1 }
  const runs = query
    ? [git(searchArgs(opts, 'message', escapeRegex, filters), repo), git(searchArgs(opts, 'author', escapeRegex, filters), repo)]
    : [git(filterLogArgs(filters, remotes, MAX_FOUND + 1, escapeRegex), repo)]
  if (query && looksLikeHash(query)) runs.push(git(['-c', 'log.showSignature=false', 'log', '--no-walk', LOG_FORMAT, `${query}^{commit}`, '--'], repo))
  const [refs, ...results] = await Promise.all([git(REFS_ARGS, repo), ...runs])
  if (!results[0]?.ok) return { repo, filters, error: 'The search failed.' }
  const seen = new Map<string, LogCommit>()
  for (const r of results) if (r.ok) for (const c of parseLog(r.out)) seen.set(c.hash, c)
  const author = filters.author.trim().toLowerCase()
  const all = [...seen.values()]
    .filter((c) => !author || c.author.toLowerCase().includes(author) || c.email.toLowerCase().includes(author))
    .sort((a, b) => b.committed - a.committed)
  const commits: Commit[] = all.slice(0, MAX_FOUND).map(({ hash, parents, author: by, committed, subject, mr }) => ({ hash, parents, author: by, committed, subject, ...(mr ? { mr } : {}) }))
  const labels = labelsByHash(remotes ? parseRefs(refs.out) : { ...parseRefs(refs.out), remotes: [] }, branch)
  return { repo, filters, commits, isCut: all.length > MAX_FOUND, labels: Object.fromEntries(commits.flatMap((c) => (labels[c.hash] ? [[c.hash, labels[c.hash]]] : []))) }
}

/** What the results are for, in words. */
export function describe(f: Filters): string {
  const path = cleanPath(f.path)
  return [
    f.query.trim() && `“${f.query.trim()}”`,
    f.author.trim() && `by ${f.author.trim()}`,
    path && `in ${path}`,
    f.since && SINCE_CHOICES[f.since]?.toLowerCase()
  ].filter(Boolean).join(', ')
}

/** Names that contain what is typed, those with the most listed commits first. Nothing once a whole name is typed. */
export function suggestAuthors(commits: readonly Commit[], typed: string, max = 5): string[] {
  const text = typed.trim().toLowerCase()
  if (!text) return []
  const counts = new Map<string, number>()
  for (const c of commits) if (c.author.toLowerCase().includes(text)) counts.set(c.author, (counts.get(c.author) ?? 0) + 1)
  const names = [...counts].sort((a, b) => b[1] - a[1]).map(([name]) => name)
  return names.some((n) => n.toLowerCase() === text) ? [] : names.slice(0, max)
}

export async function listBranches(git: Git, repo: string): Promise<Branch[]> {
  const r = await git(BRANCHES_ARGS, repo)
  return r.ok ? parseBranches(r.out) : []
}

/** Every branch, as the panel's branch picker lists them: the local ones first. */
export async function listAllBranches(git: Git, repo: string): Promise<Branch[]> {
  const r = await git(REFS_ARGS, repo)
  if (!r.ok) return []
  const refs = parseRefs(r.out)
  const of = (list: readonly { name: string; hash: string }[], remote: boolean) => list.map(({ name, hash }): Branch => ({ name, hash, remote, date: 0, subject: '' }))
  return [...of(refs.heads, false), ...of(refs.remotes, true)]
}
