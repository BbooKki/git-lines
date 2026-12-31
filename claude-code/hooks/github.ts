import type { Hub, View } from '../types'
import { CHECK_BATCH, MAX_RUNS, checkShas, checksQuery, githubRepo, parseChecks, parseRuns, type ChecksByCommit, type CommitChecks } from './core/checks'
import { parsePulls, pullsQuery } from './core/prs'
import type { Git } from './repo'

export type Gh = (args: string[], cwd: string) => Promise<{ ok: boolean; out: string; problem: Hub['problem'] }>

const FINAL_TTL = 600_000
export const WAITING_TTL = 45_000

/** What GitHub said lately, so that a refresh after every command asks only about what can have changed. */
export type Memory = { checks: Map<string, { at: number; value: CommitChecks | null }>; lists: Map<string, { at: number; pulls: Hub['pulls']; runs: Hub['runs'] }> }
export const newMemory = (): Memory => ({ checks: new Map(), lists: new Map() })

/** The repository on github.com this folder belongs to; `origin` wins. */
export async function githubRemote(git: Git, repo: string): Promise<{ owner: string; name: string } | null> {
  const names = (await git(['remote'], repo)).out.split('\n').filter(Boolean).sort((a, b) => Number(b === 'origin') - Number(a === 'origin'))
  for (const name of names) {
    const found = githubRepo((await git(['remote', 'get-url', name], repo)).out)
    if (found) return found
  }
  return null
}

const attempt = <T>(read: () => T): T | undefined => { try { return read() } catch { return undefined } }

/** Pull requests, checks and workflow runs, read through the GitHub CLI. Null where the repository is not on GitHub. */
export async function loadHub(git: Git, gh: Gh, memory: Memory, view: Exclude<View, { error: string }>, extra: readonly { hash: string; parents: string[] }[], now: number, isFresh: boolean): Promise<Hub | null> {
  const github = await githubRemote(git, view.repo)
  if (!github) return null
  const slug = `${github.owner}/${github.name}`
  let problem: Hub['problem'] = null
  const ask = async (args: string[]) => {
    const r = await gh(['api', ...args], view.repo)
    if (!r.ok) problem = r.problem ?? 'failed'
    return r.ok ? r.out : null
  }
  const graphql = (query: string) => ask(['graphql', '--hostname', 'github.com', '-f', `query=${query}`])

  const tips = Object.keys(view.labels).filter((hash) => view.labels[hash]?.some((l) => l.kind !== 'tag'))
  const shas = checkShas([...view.commits, ...extra], tips)
  const stale = shas.filter((sha) => {
    const hit = memory.checks.get(`${slug}@${sha}`)
    if (isFresh || !hit) return true
    // Only a running check, or a branch tip with none yet, is likely to change soon.
    const isWaiting = hit.value ? hit.value.state === 'pending' : tips.includes(sha)
    return now - hit.at >= (isWaiting ? WAITING_TTL : FINAL_TTL)
  })
  const batches = Array.from({ length: Math.ceil(stale.length / CHECK_BATCH) }, (_, i) => stale.slice(i * CHECK_BATCH, (i + 1) * CHECK_BATCH))
  const readChecks = batches.map(async (batch) => {
    const out = await graphql(checksQuery(github.owner, github.name, batch))
    const found = out === null ? undefined : attempt(() => parseChecks(out, batch))
    if (found) for (const sha of batch) memory.checks.set(`${slug}@${sha}`, { at: now, value: found[sha] ?? null })
  })

  const readLists = async () => {
    const hit = memory.lists.get(slug)
    if (!isFresh && hit && now - hit.at < WAITING_TTL) return
    const [pulls, runs] = await Promise.all([
      graphql(pullsQuery(github.owner, github.name)),
      ask(['--hostname', 'github.com', `repos/${slug}/actions/runs?per_page=${MAX_RUNS}`])
    ])
    memory.lists.set(slug, {
      at: pulls === null && runs === null ? 0 : now,
      pulls: (pulls !== null && attempt(() => parsePulls(pulls))) || hit?.pulls || null,
      runs: (runs !== null && attempt(() => parseRuns(runs, now))) || hit?.runs || null
    })
  }
  await Promise.all([...readChecks, readLists()])

  const checks: ChecksByCommit = {}
  for (const sha of shas) {
    const value = memory.checks.get(`${slug}@${sha}`)?.value
    if (value) checks[sha] = value
  }
  const lists = memory.lists.get(slug)
  return { repo: view.repo, slug, problem, checks, pulls: lists?.pulls ?? null, runs: lists?.runs ?? null, version: 0 }
}

export const isWaiting = (hub: Hub): boolean =>
  Object.values(hub.checks).some((c) => c.state === 'pending') || (hub.runs ?? []).some((r) => r.state === 'pending')

export const PROBLEM: Record<Exclude<Hub['problem'], null>, string> = {
  missing: 'This needs the GitHub CLI (gh). Install it from cli.github.com, then run gh auth login.',
  signin: 'Sign in to GitHub first: run gh auth login in a terminal.',
  failed: 'GitHub could not be reached. Refresh to try again.'
}
