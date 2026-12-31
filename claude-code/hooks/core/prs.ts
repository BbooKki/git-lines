// Open pull requests on GitHub. Pure: the panel imports this, so no node: modules.
import { overall, webUrl, type CheckState } from './checks.ts'

export type PullState = 'draft' | 'open' | 'approved' | 'changes'
export interface Pull {
	number: number
	title: string
	state: PullState
	author: string
	/** `owner:branch` when it comes from a fork. */
	branch: string
	base: string
	/** Its latest commit: the row that carries the badge. */
	hash: string
	/** Unix seconds. */
	updated: number
	url: string | null
	ci: CheckState | null
}
/** `total` can be more than the pulls listed. */
export interface PullList { total: number; pulls: Pull[] }

export const PULL_WORD: Record<PullState, string> = { draft: 'Draft', open: 'Open', approved: 'Approved', changes: 'Changes requested' }
/** For a badge in a row. */
export const PULL_SHORT: Record<PullState, string> = { ...PULL_WORD, changes: 'Changes' }
export const MAX_PULLS = 50

/** Owner and name are validated by githubRepo's pattern before they reach the query text. */
export function pullsQuery(owner: string, name: string): string {
	return `query { repository(owner: "${owner}", name: "${name}") { pullRequests(states: OPEN, first: ${MAX_PULLS}, orderBy: { field: UPDATED_AT, direction: DESC }) { totalCount nodes { number title isDraft isCrossRepository reviewDecision headRefName headRefOid baseRefName updatedAt url author { login } headRepositoryOwner { login } latestOpinionatedReviews(first: 20) { nodes { state } } commits(last: 1) { nodes { commit { statusCheckRollup { state } } } } } } } }`
}

interface Node {
	number: number
	title: string
	isDraft: boolean
	isCrossRepository?: boolean
	reviewDecision: string | null
	headRefName: string
	headRefOid: string
	baseRefName: string
	updatedAt: string
	url: string
	author: { login: string } | null
	headRepositoryOwner?: { login: string } | null
	latestOpinionatedReviews?: { nodes: { state: string }[] } | null
	commits?: { nodes: { commit: { statusCheckRollup: { state: string } | null } }[] }
}

/** Anyone can open a pull request, so its text must not carry terminal escape codes. */
const plain = (text: string) => text.replace(/[\u0000-\u001f\u007f-\u009f]+/g, ' ').trim()

function pullState(n: Node): PullState {
	if (n.isDraft) return 'draft'
	// GitHub leaves reviewDecision empty where reviews are optional; the reviews themselves still say it.
	const reviews = n.reviewDecision ? [n.reviewDecision] : (n.latestOpinionatedReviews?.nodes ?? []).map((r) => r.state)
	return reviews.includes('CHANGES_REQUESTED') ? 'changes' : reviews.includes('APPROVED') ? 'approved' : 'open'
}

export function parsePulls(json: string): PullList {
	const found = (JSON.parse(json) as { data?: { repository?: { pullRequests?: { totalCount: number; nodes: Node[] } } | null } }).data?.repository?.pullRequests
	if (!found) throw new Error('no pull requests in the answer')
	const pulls = found.nodes.map((n): Pull => {
		const rollup = n.commits?.nodes[0]?.commit.statusCheckRollup
		const owner = n.isCrossRepository && n.headRepositoryOwner ? `${n.headRepositoryOwner.login}:` : ''
		return {
			number: n.number, title: plain(n.title), state: pullState(n), author: plain(n.author?.login ?? 'ghost'), branch: plain(owner + n.headRefName), base: plain(n.baseRefName),
			hash: n.headRefOid, updated: (Date.parse(n.updatedAt) || 0) / 1000, url: webUrl(n.url), ci: rollup ? overall(rollup.state) : null
		}
	})
	return { total: found.totalCount, pulls }
}

/** `#7 · mina`; a fork's branch (`mina:fix`) already names its author. */
export const pullBy = (p: Pull): string => (p.branch.startsWith(`${p.author}:`) ? `#${p.number}` : `#${p.number} · ${p.author}`)

/** One commit can be the latest of several pull requests, into different branches. */
export const pullsAt = (list: PullList | null, hash: string): Pull[] => list?.pulls.filter((p) => p.hash === hash) ?? []
