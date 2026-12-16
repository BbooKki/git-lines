// Runs the worker against a real, temporary Git repository.
import { assert, mockHost, mountWorker, test } from 'orca/testing'
import * as main from './worker'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

function makeRepo(): string {
	const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'git-lanes-test-')))
	const g = (...args: string[]) => execFileSync('git', args, { cwd: dir, env: { ...process.env, GIT_AUTHOR_DATE: '1700000000 +0000', GIT_COMMITTER_DATE: '1700000000 +0000' } })
	g('init', '-q', '-b', 'main')
	g('config', 'user.name', 'Tester')
	g('config', 'user.email', 't@example.com')
	fs.writeFileSync(path.join(dir, 'a.txt'), 'one\n')
	g('add', '.'); g('commit', '-qm', 'first')
	g('switch', '-qc', 'feature')
	fs.writeFileSync(path.join(dir, 'b.txt'), 'two\n')
	g('add', '.'); g('commit', '-qm', 'feature work')
	g('switch', '-q', 'main')
	g('merge', '-q', '--no-ff', '-m', 'merge feature', 'feature')
	g('tag', '-a', 'v1', '-m', 'v1')
	return dir
}

async function setup() {
	const repo = makeRepo()
	const host = mockHost({
		results: {
			'workspace.readContext': { workspaceId: 'w1', branch: 'main', displayName: 'demo', terminals: [] },
			'workspace.list': { workspaces: [{ id: 'w1', kind: 'worktree', name: 'main', project: 'demo', path: repo, branch: 'main', hostId: 'local' }], truncated: false }
		}
	})
	const worker = await mountWorker(main, { host })
	return { repo, host, worker }
}

test('lists the focused workspace repo and selects it', async () => {
	const { repo, worker } = await setup()
	const out = await worker.request('lanes.repos')
	assert.deepEqual(out, { repos: [{ path: repo, label: 'demo · main' }], selected: repo })
	await worker.deactivate()
})

test('loads commits, refs, HEAD and the uncommitted count', async () => {
	const { repo, worker } = await setup()
	fs.writeFileSync(path.join(repo, 'new.txt'), 'x')
	const out = await worker.request('lanes.load', { repo, branches: [], remotes: true, max: 50, skip: 0 })
	assert.ok(!('error' in out))
	if ('error' in out) return
	assert.deepEqual(out.commits.map((c) => c.subject), ['merge feature', 'feature work', 'first'])
	assert.equal(out.commits[0].parents.length, 2)
	assert.deepEqual(out.refs.heads.map((h) => h.name).sort(), ['feature', 'main'])
	assert.equal(out.refs.tags[0].name, 'v1')
	assert.equal(out.refs.tags[0].hash, out.commits[0].hash, 'annotated tag points at the commit, not the tag object')
	assert.equal(out.head.branch, 'main')
	assert.equal(out.uncommitted, 1)
	assert.equal(out.more, false)
	await worker.deactivate()
})

test('pages with max and skip', async () => {
	const { repo, worker } = await setup()
	const first = await worker.request('lanes.load', { repo, branches: [], remotes: false, max: 2, skip: 0 })
	const rest = await worker.request('lanes.load', { repo, branches: [], remotes: false, max: 2, skip: 2 })
	assert.ok(!('error' in first) && !('error' in rest))
	if ('error' in first || 'error' in rest) return
	assert.equal(first.commits.length, 2)
	assert.equal(first.more, true)
	assert.deepEqual(rest.commits.map((c) => c.subject), ['first'])
	await worker.deactivate()
})

test('details: a merge lists its changes against the first parent; uncommitted lists working files', async () => {
	const { repo, worker } = await setup()
	const load = await worker.request('lanes.load', { repo, branches: [], remotes: false, max: 50, skip: 0 })
	if ('error' in load) throw new Error(load.error)
	const merge = await worker.request('lanes.details', { repo, hash: load.commits[0].hash })
	if ('error' in merge) throw new Error(merge.error)
	assert.deepEqual(merge.files.map((f) => [f.status, f.path, f.additions]), [['A', 'b.txt', 1]])
	assert.equal(merge.info?.body, 'merge feature')

	fs.appendFileSync(path.join(repo, 'a.txt'), 'more\n')
	fs.writeFileSync(path.join(repo, 'c.txt'), 'c')
	const unc = await worker.request('lanes.details', { repo, hash: '*' })
	if ('error' in unc) throw new Error(unc.error)
	assert.deepEqual(unc.files.map((f) => [f.status, f.path, f.additions]), [['M', 'a.txt', 1], ['U', 'c.txt', null]])
	// Every answer must survive Orca's JSON-only transport.
	for (const answer of [load, merge, unc]) {
		assert.ok(!JSON.stringify(answer, (_k, v) => (v === undefined ? '__undefined__' : v)).includes('__undefined__'), 'answer has an undefined field')
	}
	await worker.deactivate()
})

test('creates and checks out branches, and refuses names that are options or invalid', async () => {
	const { repo, worker } = await setup()
	const load = await worker.request('lanes.load', { repo, branches: [], remotes: false, max: 50, skip: 0 })
	if ('error' in load) throw new Error(load.error)
	const first = load.commits[2].hash
	assert.deepEqual(await worker.request('lanes.createBranch', { repo, name: 'hotfix/x', at: first, checkout: true }), { error: null })
	assert.equal(execFileSync('git', ['branch', '--show-current'], { cwd: repo }).toString().trim(), 'hotfix/x')
	assert.deepEqual(await worker.request('lanes.checkout', { repo, ref: 'main', remote: false }), { error: null })
	assert.equal(execFileSync('git', ['branch', '--show-current'], { cwd: repo }).toString().trim(), 'main')
	const bad = await worker.request('lanes.createBranch', { repo, name: '--force', at: first, checkout: false })
	assert.ok(bad.error && bad.error.includes('not a valid branch name'))
	const bad2 = await worker.request('lanes.createBranch', { repo, name: 'a..b', at: first, checkout: false })
	assert.ok(bad2.error)
	await worker.deactivate()
})

test('checking out a remote branch creates a local tracking branch', async () => {
	const { repo, worker } = await setup()
	const remote = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'git-lanes-remote-')))
	execFileSync('git', ['init', '-q', '--bare'], { cwd: remote })
	execFileSync('git', ['remote', 'add', 'origin', remote], { cwd: repo })
	execFileSync('git', ['push', '-q', 'origin', 'feature:remote-only'], { cwd: repo })
	assert.deepEqual(await worker.request('lanes.fetch', { repo }), { error: null })
	assert.deepEqual(await worker.request('lanes.checkout', { repo, ref: 'origin/remote-only', remote: true }), { error: null })
	assert.equal(execFileSync('git', ['branch', '--show-current'], { cwd: repo }).toString().trim(), 'remote-only')
	const upstream = execFileSync('git', ['rev-parse', '--abbrev-ref', '@{upstream}'], { cwd: repo }).toString().trim()
	assert.equal(upstream, 'origin/remote-only')
	await worker.deactivate()
})

test('search finds commits by message, author and hash prefix, across branches', async () => {
	const { repo, worker } = await setup()
	const byMsg = await worker.request('lanes.search', { repo, query: 'FEATURE work', remotes: false, max: 50 })
	if ('error' in byMsg) throw new Error(byMsg.error)
	assert.deepEqual(byMsg.commits.map((c) => c.subject), ['feature work'])
	const byAuthor = await worker.request('lanes.search', { repo, query: 'tester', remotes: false, max: 50 })
	if ('error' in byAuthor) throw new Error(byAuthor.error)
	assert.equal(byAuthor.commits.length, 3)
	const hash = execFileSync('git', ['rev-parse', 'HEAD~1'], { cwd: repo }).toString().trim()
	const byHash = await worker.request('lanes.search', { repo, query: hash.slice(0, 7), remotes: false, max: 50 })
	if ('error' in byHash) throw new Error(byHash.error)
	assert.ok(byHash.commits.some((c) => c.hash === hash))
	const none = await worker.request('lanes.search', { repo, query: '--all', remotes: false, max: 50 })
	assert.ok(!('error' in none) && none.commits.length === 0, 'an option-looking query is searched as text')
	await worker.deactivate()
})
