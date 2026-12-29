import assert from 'node:assert/strict'
import { test } from 'node:test'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { landedInfo } from '../src/core/format.ts'
import { parsePulls, pullBy, pullsAt, pullsQuery, type PullList } from '../src/core/prs.ts'
import { loadPulls, loadRepo } from '../src/core/runner.ts'
import { buildActionMenu } from './actions_menu.ts'
import { visibleWidth } from './ansi.ts'
import { renderDetailsView, renderGraphView, renderPullsView } from './render.ts'

const A = 'a'.repeat(40)
const B = 'b'.repeat(40)
const node = (over: object = {}) => ({
	number: 7, title: 'Add search', isDraft: false, isCrossRepository: false, reviewDecision: null, headRefName: 'feature/search', headRefOid: A, baseRefName: 'main',
	updatedAt: '2026-01-02T00:00:00Z', url: 'https://github.com/o/r/pull/7', author: { login: 'mina' }, headRepositoryOwner: { login: 'o' },
	latestOpinionatedReviews: { nodes: [] }, commits: { nodes: [{ commit: { statusCheckRollup: { state: 'FAILURE' } } }] }, ...over
})
const answer = (nodes: object[], totalCount = nodes.length) => JSON.stringify({ data: { repository: { pullRequests: { totalCount, nodes } } } })
const one = (over: object = {}) => parsePulls(answer([node(over)])).pulls[0]
const tempRepo = (name: string, remote?: string) => {
	const repo = fs.mkdtempSync(path.join(os.tmpdir(), `gl-${name}-`))
	const git = (...args: string[]) => execFileSync('git', ['-c', 'user.name=A', '-c', 'user.email=a@example.com', ...args], { cwd: repo })
	git('init', '-q', '-b', 'main')
	if (remote) git('remote', 'add', 'origin', remote)
	return { repo, git, done: () => fs.rmSync(repo, { recursive: true, force: true }) }
}

test('parsePulls: state, checks and forks', () => {
	assert.ok(pullsQuery('o', 'r').includes('repository(owner: "o", name: "r")'))
	assert.deepEqual(one(), { number: 7, title: 'Add search', state: 'open', author: 'mina', branch: 'feature/search', base: 'main', hash: A, updated: Date.parse('2026-01-02') / 1000, url: 'https://github.com/o/r/pull/7', ci: 'failure' })
	assert.equal(one({ reviewDecision: 'APPROVED' }).state, 'approved')
	assert.equal(one({ reviewDecision: 'APPROVED', isDraft: true }).state, 'draft')
	assert.equal(one({ isCrossRepository: true, headRepositoryOwner: { login: 'leo' } }).branch, 'leo:feature/search')
	assert.equal(one({ author: null }).author, 'ghost')
	assert.equal(pullBy(one()), '#7 · mina')
	assert.equal(pullBy(one({ isCrossRepository: true, headRepositoryOwner: { login: 'mina' } })), '#7', 'not twice')
	assert.equal(one({ commits: { nodes: [{ commit: { statusCheckRollup: null } }] } }).ci, null)
})

test('parsePulls: where reviews are optional GitHub gives no decision, so the reviews decide', () => {
	const reviews = (...states: string[]) => ({ latestOpinionatedReviews: { nodes: states.map((state) => ({ state })) } })
	assert.equal(one(reviews('APPROVED')).state, 'approved')
	assert.equal(one(reviews('APPROVED', 'CHANGES_REQUESTED')).state, 'changes')
	assert.equal(one({ ...reviews('APPROVED'), reviewDecision: 'REVIEW_REQUIRED' }).state, 'open', 'one approval of two')
})

test('parsePulls: a title cannot carry terminal escape codes, and only https links are kept', () => {
	assert.equal(one({ title: 'Hi\x1b[2J\x9b31m there\n' }).title, 'Hi [2J 31m there')
	assert.equal(one({ url: 'javascript:alert(1)' }).url, null)
})

test('loadPulls: only for GitHub, cached, and a failed request keeps what it had', async () => {
	const { repo, git, done } = tempRepo('pulls')
	let asked = 0
	const ask = async () => { asked++; return { ok: true, out: answer([node()]), err: '' } }
	const offline = async () => ({ ok: false, out: '', err: 'offline' })
	assert.equal(await loadPulls(repo, false, ask), null)
	assert.equal(asked, 0, 'no GitHub remote, no request')
	git('remote', 'add', 'origin', 'git@github.com:o/pulls-test.git')
	assert.equal(await loadPulls(repo, false, offline), null)
	assert.equal((await loadPulls(repo, false, ask))?.total, 1)
	await loadPulls(repo, false, ask)
	assert.equal(asked, 1)
	assert.equal((await loadPulls(repo, true, offline))?.total, 1)
	assert.equal((await loadPulls(repo, true, async () => ({ ok: true, out: 'not json', err: '' })))?.total, 1)
	assert.equal((await loadPulls(repo, true, async () => ({ ok: true, out: '{"data":{"repository":null}}', err: '' })))?.total, 1)
	done()
})

test('landedInfo: squashed pull requests on GitHub only, and GitLab merge requests', () => {
	const c = (subject: string, parents = [A], mr?: number) => ({ subject, parents, ...(mr ? { mr } : {}) })
	assert.deepEqual(landedInfo(c('Add dark mode (#176)'), true), { badge: 'PR #176', branch: 'Add dark mode', title: true })
	assert.deepEqual(landedInfo(c('Revert "Add dark mode (#176)" (#180)'), true), { badge: 'PR #180', branch: 'Revert "Add dark mode (#176)"', title: true })
	assert.equal(landedInfo(c('Fix the crash (#12)'), false), null, 'elsewhere (#12) can be an issue')
	assert.equal(landedInfo(c('Fix #12'), true), null)
	assert.deepEqual(landedInfo(c("Merge branch 'fix/x' into 'main'", [A, B], 12), false), { badge: 'MR !12', branch: 'fix/x' })
	assert.deepEqual(landedInfo(c('Merge pull request #7 from o/fix/x', [A, B]), true), { badge: 'PR #7', branch: 'fix/x' })
})

test('loadRepo reads the GitLab number below a merge subject, and knows GitHub without asking it', async () => {
	const { repo, git, done } = tempRepo('gitlab', 'https://gitlab.example.com/group/app.git')
	const load = async () => {
		const page = await loadRepo({ repo, branches: [], remotes: true, max: 50, skip: 0 })
		if ('error' in page) throw new Error(page.error)
		return page
	}
	git('commit', '-q', '--allow-empty', '-m', 'First')
	git('checkout', '-q', '-b', 'fix/x')
	git('commit', '-q', '--allow-empty', '-m', 'Work', '-m', 'Some text about it')
	git('checkout', '-q', 'main')
	git('merge', '-q', '--no-ff', 'fix/x', '-m', "Merge branch 'fix/x' into 'main'", '-m', 'Fix x', '-m', 'See merge request group/app!12')
	const page = await load()
	assert.equal(page.commits.find((c) => c.parents.length === 2)?.mr, 12)
	assert.deepEqual(page.commits.map((c) => c.subject).sort(), ['First', "Merge branch 'fix/x' into 'main'", 'Work'])
	assert.ok(page.commits.filter((c) => c.parents.length < 2).every((c) => !('mr' in c)))
	assert.equal(page.github, false)
	git('remote', 'add', 'hub', 'git@github.com:o/r.git')
	assert.equal((await load()).github, true)
	done()
})

const commit = (hash: string, subject: string) => ({ hash, parents: [B], author: 'Mina', email: 'm@example.com', date: 1767225600, committed: 1767225600, subject })
const page = { commits: [commit(A, 'Add the search box')], refs: { heads: [{ name: 'feature/search', hash: A }], remotes: [], tags: [] }, head: { hash: null, branch: null, upstream: null, ahead: 0, behind: 0 }, stashes: [], uncommitted: 0, github: true }
const list: PullList = parsePulls(answer([node({ reviewDecision: 'APPROVED' }), node({ number: 9, title: 'A very long title that goes on and on and on for a while', headRefOid: B, headRefName: 'feature/an-extremely-long-branch-name-for-this', baseRefName: 'release/2.0', isDraft: true })], 60))

test('graph rows show open pull requests, in words only when there is room, and never too wide', () => {
	const row = (width: number, pulls: PullList | null) => renderGraphView(page, { width, selectedIndex: -1, mode: 'none', pulls }).lines.at(-1) as string
	assert.match(row(120, list), /feature\/search.*PR #7 approved.*Add the search box/)
	assert.ok(!row(120, null).includes('PR #'))
	assert.match(row(60, list), /PR #7 (?!approved)/)
	for (const width of [30, 40, 60, 80, 120]) assert.ok(visibleWidth(row(width, list)) <= width, String(width))
	const long = { ...page, refs: { ...page.refs, heads: [{ name: 'feature/a-really-long-branch-name-that-fills-the-row', hash: A }] } }
	for (const width of [60, 80, 100, 110, 120, 130]) {
		const line = renderGraphView(long, { width, selectedIndex: -1, mode: 'none', pulls: list }).lines.at(-1) as string
		assert.ok(visibleWidth(line) <= width && line.includes('PR #7') && line.includes('Add the'), line)
		assert.ok(!/\+1 /.test(line), `the branch name stays: ${line}`)
	}
})

test('the list keeps the target branch readable', () => {
	for (const width of [50, 80, 120]) {
		const lines = renderPullsView(list, { width, selected: 0, mode: 'none' })
		assert.ok(lines.every((l) => visibleWidth(l) <= width), String(width))
		assert.ok(lines[5].includes('→ release/2.0'), lines[5])
		assert.ok(lines.at(-1)?.includes('and 58 older'))
	}
	assert.match(renderPullsView({ total: 0, pulls: [] }, { width: 80, selected: 0, mode: 'none' })[2], /No open pull requests/)
	assert.match(renderPullsView(null, { width: 80, selected: 0, mode: 'none' })[2], /GitHub CLI/)
})

test('commit details and the actions menu lead to the pull request', () => {
	const info = { hash: A, parents: [B], author: 'Mina', authorEmail: 'm@example.com', authorDate: 0, committer: 'Mina', committerEmail: 'm@example.com', commitDate: 0, body: 'Add the search box' }
	const out = renderDetailsView(info, [], page.refs, { width: 100, selectedFileIndex: 0, mode: 'none', pulls: pullsAt(list, A) })
	assert.ok(out.lines.some((l) => l.includes('#7 approved Add search → main')))
	const item = { kind: 'commit', hash: A, commit: page.commits[0] } as never
	const menu = buildActionMenu({ item, file: null, headBranch: 'main', remotes: ['origin'], refs: page.refs, stashes: [], inProgress: null, pulls: list })
	assert.deepEqual(menu.filter((e) => e.kind === 'openUrl').map((e) => e.label), ['Open PR #7 on GitHub'])
})
