// CI results per commit (GitHub Actions and other checks). Pure: the panel imports this, so no node: modules.
import { mergeInfo } from './format.ts'
import type { RefInfo } from './git.ts'

export type CheckState = 'success' | 'failure' | 'pending' | 'skipped'
export interface Check { name: string; state: CheckState; url: string | null }
export interface CommitChecks { state: Exclude<CheckState, 'skipped'>; checks: Check[] }
export type ChecksByCommit = Record<string, CommitChecks>

export const CHECK_GLYPH: Record<CheckState, string> = { success: '✓', failure: '✗', pending: '●', skipped: '–' }
export const CHECK_WORD: Record<CheckState, string> = { success: 'passed', failure: 'failed', pending: 'running', skipped: 'skipped' }
/** Most commits looked up at once, and how many go in one query. */
export const MAX_CHECKED = 400
export const CHECK_BATCH = 50

/** Where rows show their mark. */
export const CI_PLACES = ['column', 'inline', 'off'] as const
export type CiPlace = (typeof CI_PLACES)[number]
export const parseCiPlace = (value: unknown): CiPlace => CI_PLACES.find((p) => p === value) ?? 'column'

export function githubRepo(remoteUrl: string): { owner: string; name: string } | null {
	const m = /^(?:https:\/\/(?:[^@/]+@)?github\.com\/|(?:ssh:\/\/)?git@github\.com[:/])([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?$/.exec(remoteUrl.trim())
	return m ? { owner: m[1], name: m[2] } : null
}

/** Commits that carry a branch label: the ones that may have been pushed a moment ago. */
export function labelledShas(refs: RefInfo, remotes: boolean): string[] {
	return [...new Set([...refs.heads, ...(remotes ? refs.remotes : [])].map((r) => r.hash))].slice(0, MAX_CHECKED)
}

/** Branch tips first, then every listed commit and, for merges, the branch tip it brought in. */
export function checkShas(commits: readonly { hash: string; parents: readonly string[] }[], tips: readonly string[]): string[] {
	const listed = commits.flatMap((c) => (c.parents.length > 1 ? [c.hash, c.parents[1]] : [c.hash]))
	return [...new Set([...tips, ...listed])].filter((s) => /^[0-9a-f]{40,64}$/.test(s)).slice(0, MAX_CHECKED)
}

/** A row's own result; a pull-request merge without one shows its branch's (`borrowed`). */
export function rowChecks(commit: { hash: string; parents: readonly string[]; subject: string }, checks: ChecksByCommit): (CommitChecks & { borrowed: boolean }) | null {
	const own = checks[commit.hash]
	if (own) return { ...own, borrowed: false }
	if (commit.parents.length < 2 || !mergeInfo(commit.subject)?.badge.startsWith('PR')) return null
	const branch = checks[commit.parents[1]]
	return branch ? { ...branch, borrowed: true } : null
}

export function checkSummary(c: CommitChecks & { borrowed?: boolean }): string {
	const counts = ORDER.map((state) => [state, c.checks.filter((x) => x.state === state).length] as const).filter(([, n]) => n)
	const text = counts.map(([state, n]) => `${n} ${CHECK_WORD[state]}`).join(' · ') || `Checks ${CHECK_WORD[c.state]}`
	return c.borrowed ? `${text} (on the merged branch)` : text
}

/** Owner, name and shas are validated by their patterns before they reach the query text. */
export function checksQuery(owner: string, name: string, shas: readonly string[]): string {
	const commits = shas.map((sha, i) => `c${i}: object(oid: "${sha}") { ... on Commit { statusCheckRollup { state contexts(first: 50) { nodes { ... on CheckRun { name status conclusion detailsUrl } ... on StatusContext { context state targetUrl } } } } } }`)
	return `query { repository(owner: "${owner}", name: "${name}") { ${commits.join(' ')} } }`
}

interface Node { name?: string; status?: string; conclusion?: string | null; detailsUrl?: string | null; context?: string; state?: string; targetUrl?: string | null }

export const overall = (state: string): CommitChecks['state'] => (state === 'SUCCESS' ? 'success' : state === 'FAILURE' || state === 'ERROR' ? 'failure' : 'pending')
export const webUrl = (url: string | null | undefined) => (url && /^https:\/\/\S+$/.test(url) ? url : null)

function toCheck(n: Node): Check {
	if (n.context !== undefined) return { name: n.context, state: overall(n.state ?? ''), url: webUrl(n.targetUrl) }
	const state: CheckState = n.status !== 'COMPLETED' ? 'pending'
		: n.conclusion === 'SUCCESS' ? 'success'
			: n.conclusion === 'SKIPPED' || n.conclusion === 'NEUTRAL' ? 'skipped' : 'failure'
	return { name: n.name ?? 'check', state, url: webUrl(n.detailsUrl) }
}

const ORDER: CheckState[] = ['failure', 'pending', 'success', 'skipped']

/** Commits without checks (or not on GitHub) are left out. Failures are listed first. */
export function parseChecks(json: string, shas: readonly string[]): ChecksByCommit {
	const repo = (JSON.parse(json) as { data?: { repository?: Record<string, { statusCheckRollup?: { state: string; contexts: { nodes: Node[] } } | null } | null> } }).data?.repository
	const out: ChecksByCommit = {}
	shas.forEach((sha, i) => {
		const rollup = repo?.[`c${i}`]?.statusCheckRollup
		if (!rollup) return
		const checks = rollup.contexts.nodes.map(toCheck).sort((a, b) => ORDER.indexOf(a.state) - ORDER.indexOf(b.state))
		out[sha] = { state: overall(rollup.state), checks }
	})
	return out
}

// ---- recent workflow runs: the glance at GitHub's Actions tab ----
export interface Run {
	title: string
	workflow: string
	branch: string
	state: CheckState
	manual: boolean
	started: number
	/** Seconds it took, or has been running. */
	seconds: number
	url: string | null
}

interface ApiRun { display_title?: string; name?: string; head_branch?: string | null; event?: string; status?: string; conclusion?: string | null; run_started_at?: string; updated_at?: string; html_url?: string }

export const MAX_RUNS = 15

export function parseRuns(json: string, now = Date.now()): Run[] {
	const list = (JSON.parse(json) as { workflow_runs?: ApiRun[] }).workflow_runs ?? []
	return list.map((r) => {
		const running = r.status !== 'completed'
		const state: CheckState = running ? 'pending'
			: r.conclusion === 'success' ? 'success'
				: r.conclusion === 'skipped' || r.conclusion === 'neutral' || r.conclusion === 'cancelled' ? 'skipped' : 'failure'
		const start = Date.parse(r.run_started_at ?? '') || now
		const end = running ? now : Date.parse(r.updated_at ?? '') || start
		return { title: r.display_title ?? '', workflow: r.name ?? '', branch: r.head_branch ?? '', state, manual: r.event === 'workflow_dispatch', started: start / 1000, seconds: Math.max(0, Math.round((end - start) / 1000)), url: webUrl(r.html_url) }
	})
}

export const duration = (seconds: number) => (seconds < 60 ? `${seconds}s` : seconds < 3600 ? `${Math.floor(seconds / 60)}m ${seconds % 60}s` : `${Math.floor(seconds / 3600)}h ${Math.floor(seconds / 60) % 60}m`)

/** What the button's dot says. Only the newest run of each workflow on each branch counts, so a fixed failure clears;
 *  a failure older than a day is history, not news. */
export function runsState(runs: readonly Run[], now = Date.now()): 'failure' | 'pending' | null {
	const newest = new Map<string, Run>()
	for (const r of runs) {
		const key = `${r.workflow}\n${r.branch}`
		if (!newest.has(key)) newest.set(key, r)
	}
	const states = [...newest.values()].filter((r) => r.state !== 'failure' || now / 1000 - r.started < 86_400).map((r) => r.state)
	return states.includes('failure') ? 'failure' : states.includes('pending') ? 'pending' : null
}
