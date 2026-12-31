// Runs the worker against a real, temporary Git repository.
import { assert, mockHost, mountWorker, test } from 'orca/testing'
import * as main from './worker'
import { RepoWatcher } from './core/runner'
import { addedLines, isSecretFile, secretInText } from './core/commit_check'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

function makeRepo(): string {
	const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'git-lines-test-')))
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

async function setup(settings: Record<string, number> = {}) {
	const repo = makeRepo()
	const host = mockHost({
		settings,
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
	assert.deepEqual(out, { repos: [{ path: repo, label: 'demo' }], selected: repo })
	await worker.deactivate()
})

test('a repo with an extra worktree is one entry, named by project; it follows the focused worktree', async () => {
	const repo = makeRepo()
	const extra = `${repo}-hotfix`
	execFileSync('git', ['worktree', 'add', '-q', '--detach', extra], { cwd: repo })
	const workspaces = [
		{ id: 'w1', kind: 'worktree', name: 'main', project: 'demo', path: repo, branch: 'main', hostId: 'local' },
		{ id: 'w2', kind: 'worktree', name: 'demo', project: 'demo', path: extra, branch: '', hostId: 'local' }
	]
	const list = async (focus: string) => {
		const host = mockHost({ results: { 'workspace.readContext': { workspaceId: focus, branch: '', displayName: 'demo', terminals: [] }, 'workspace.list': { workspaces, truncated: false } } })
		const worker = await mountWorker(main, { host })
		const out = await worker.request('lanes.repos')
		await worker.deactivate()
		return out
	}
	const realExtra = fs.realpathSync(extra)
	assert.deepEqual(await list('w1'), { repos: [{ path: repo, label: 'demo' }], selected: repo }, 'focused on the main checkout')
	assert.deepEqual(await list('w2'), { repos: [{ path: realExtra, label: 'demo' }], selected: realExtra }, 'focused on the extra worktree: the one entry opens it')
	assert.deepEqual(await list('other'), { repos: [{ path: repo, label: 'demo' }], selected: repo }, 'not focused: the main checkout')
	execFileSync('git', ['worktree', 'remove', '--force', extra], { cwd: repo })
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
	const remote = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'git-lines-remote-')))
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

test('background fetch reports a change only when the remote moved', async () => {
	const { repo, worker } = await setup()
	const remote = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'git-lines-remote-')))
	execFileSync('git', ['init', '-q', '--bare'], { cwd: remote })
	execFileSync('git', ['remote', 'add', 'origin', remote], { cwd: repo })
	execFileSync('git', ['push', '-q', 'origin', 'main'], { cwd: repo })
	const watcher = new RepoWatcher(() => {})
	assert.equal(await main.fetchIfChanged(repo, watcher), true, 'first fetch adds origin/main')
	assert.equal(await main.fetchIfChanged(repo, watcher), false, 'nothing new on the remote')
	const other = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'git-lines-clone-')))
	execFileSync('git', ['clone', '-q', remote, other])
	execFileSync('git', ['-c', 'user.name=Other', '-c', 'user.email=o@example.com', 'commit', '-q', '--allow-empty', '-m', 'pushed elsewhere'], { cwd: other })
	execFileSync('git', ['push', '-q', 'origin', 'HEAD:main'], { cwd: other })
	assert.equal(await main.fetchIfChanged(repo, watcher), true, 'a push from another clone is picked up')
	assert.equal(sh(repo, 'log', '-1', '--format=%s', 'origin/main'), 'pushed elsewhere')
	watcher.stop()
	await worker.deactivate()
})

test('auto fetch setting: 0 is off, timer waits the interval, focus waits only a short gap', () => {
	assert.equal(main.autoFetchMinutes(undefined), main.DEFAULT_AUTO_FETCH_MINUTES)
	assert.equal(main.autoFetchMinutes(0), 0)
	assert.equal(main.autoFetchMinutes(-5), 0)
	assert.equal(main.autoFetchMinutes(0.2), 1)
	assert.equal(main.autoFetchMinutes(10), 10)
	const t0 = 1_000_000_000
	assert.equal(main.autoFetchDue(0, 0, t0, 'focus'), false, 'off means no fetch even on focus')
	assert.equal(main.autoFetchDue(3, t0, t0 + 179_000, 'timer'), false)
	assert.equal(main.autoFetchDue(3, t0, t0 + 180_000, 'timer'), true)
	assert.equal(main.autoFetchDue(3, t0, t0 + 10_000, 'focus'), false, 'no repeat fetch right after one')
	assert.equal(main.autoFetchDue(3, t0, t0 + 20_000, 'focus'), true, 'focus does not wait the whole interval')
})

async function remoteWithNewPush(repo: string): Promise<void> {
	const remote = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'git-lines-remote-')))
	execFileSync('git', ['init', '-q', '--bare'], { cwd: remote })
	execFileSync('git', ['remote', 'add', 'origin', remote], { cwd: repo })
	execFileSync('git', ['push', '-q', 'origin', 'main'], { cwd: repo })
	execFileSync('git', ['fetch', '-q'], { cwd: repo })
	const other = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'git-lines-clone-')))
	execFileSync('git', ['clone', '-q', remote, other])
	execFileSync('git', ['-c', 'user.name=Other', '-c', 'user.email=o@example.com', 'commit', '-q', '--allow-empty', '-m', 'pushed elsewhere'], { cwd: other })
	execFileSync('git', ['push', '-q', 'origin', 'HEAD:main'], { cwd: other })
}

const waitFor = async (check: () => boolean, ms = 5000) => {
	for (const end = Date.now() + ms; Date.now() < end; await new Promise((r) => setTimeout(r, 50))) if (check()) return true
	return false
}

test('switching to the panel fetches remote commits without clicking Fetch', async () => {
	const { repo, worker } = await setup()
	await remoteWithNewPush(repo)
	await worker.request('lanes.focused', { repo })
	assert.ok(await waitFor(() => sh(repo, 'log', '-1', '--format=%s', 'origin/main') === 'pushed elsewhere'))
	await worker.deactivate()
})

test('auto fetch set to 0 never fetches on its own', async () => {
	const { repo, worker } = await setup({ autoFetchMinutes: 0 })
	await remoteWithNewPush(repo)
	await worker.request('lanes.focused', { repo })
	assert.equal(await waitFor(() => sh(repo, 'log', '-1', '--format=%s', 'origin/main') === 'pushed elsewhere', 1500), false)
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

// ---------- actions ----------
const sh = (repo: string, ...args: string[]) => execFileSync('git', args, { cwd: repo }).toString().trim()

test('reset soft/mixed/hard move the branch and keep or drop changes as git does', async () => {
	const { repo, worker } = await setup()
	const first = sh(repo, 'rev-list', '--max-parents=0', 'HEAD')
	assert.deepEqual(await worker.request('lanes.run', { repo, action: { kind: 'reset', hash: first, mode: 'soft' } }), { error: null })
	assert.equal(sh(repo, 'rev-parse', 'HEAD'), first)
	assert.ok(sh(repo, 'status', '--porcelain').includes('A  b.txt'), 'soft keeps the changes staged')
	assert.deepEqual(await worker.request('lanes.run', { repo, action: { kind: 'reset', hash: first, mode: 'hard' } }), { error: null })
	assert.equal(sh(repo, 'status', '--porcelain', '--untracked-files=no'), '')
	await worker.deactivate()
})

test('revert and cherry-pick create commits; merge commits use the first parent', async () => {
	const { repo, worker } = await setup()
	const merge = sh(repo, 'rev-parse', 'HEAD')
	assert.deepEqual(await worker.request('lanes.run', { repo, action: { kind: 'revert', hash: merge, merge: true } }), { error: null })
	assert.match(sh(repo, 'log', '-1', '--format=%s'), /^Revert "merge feature"/)
	const featureWork = sh(repo, 'rev-parse', 'feature')
	sh(repo, 'switch', '-qc', 'pick-target', sh(repo, 'rev-list', '--max-parents=0', 'HEAD'))
	assert.deepEqual(await worker.request('lanes.run', { repo, action: { kind: 'cherryPick', hash: featureWork, merge: false } }), { error: null })
	assert.equal(sh(repo, 'log', '-1', '--format=%s'), 'feature work')
	await worker.deactivate()
})

test('a conflicting merge reports the conflict, shows as in progress, and can be aborted', async () => {
	const { repo, worker } = await setup()
	sh(repo, 'switch', '-qc', 'left'); fs.writeFileSync(path.join(repo, 'a.txt'), 'left\n'); sh(repo, 'commit', '-qam', 'left')
	sh(repo, 'switch', '-q', 'main'); fs.writeFileSync(path.join(repo, 'a.txt'), 'right\n'); sh(repo, 'commit', '-qam', 'right')
	const merged = await worker.request('lanes.run', { repo, action: { kind: 'merge', ref: 'left', noFastForward: false } })
	assert.ok(merged.error && /conflict/i.test(merged.error), merged.error ?? 'no error')
	const load = await worker.request('lanes.load', { repo, branches: [], remotes: false, max: 10, skip: 0 })
	assert.ok(!('error' in load) && load.inProgress === 'merge')
	assert.deepEqual(await worker.request('lanes.run', { repo, action: { kind: 'abort', op: 'merge' } }), { error: null })
	const after = await worker.request('lanes.load', { repo, branches: [], remotes: false, max: 10, skip: 0 })
	assert.ok(!('error' in after) && after.inProgress === null)
	await worker.deactivate()
})

test('uncommitted: stage, unstage, discard one file, stash and discard all', async () => {
	const { repo, worker } = await setup()
	fs.appendFileSync(path.join(repo, 'a.txt'), 'edit\n')
	fs.writeFileSync(path.join(repo, 'new.txt'), 'n')
	assert.deepEqual(await worker.request('lanes.run', { repo, action: { kind: 'stage', path: 'a.txt' } }), { error: null })
	let unc = await worker.request('lanes.details', { repo, hash: '*' })
	if ('error' in unc) throw new Error(unc.error)
	assert.deepEqual(unc.files.map((f) => [f.path, f.staged, f.unstaged]), [['a.txt', true, false], ['new.txt', false, true]])
	assert.deepEqual(await worker.request('lanes.run', { repo, action: { kind: 'unstage', path: 'a.txt' } }), { error: null })
	assert.deepEqual(await worker.request('lanes.run', { repo, action: { kind: 'discardFile', path: 'new.txt', untracked: true } }), { error: null })
	assert.ok(!fs.existsSync(path.join(repo, 'new.txt')))
	assert.deepEqual(await worker.request('lanes.run', { repo, action: { kind: 'stash', message: 'wip', untracked: false } }), { error: null })
	assert.match(sh(repo, 'stash', 'list'), /wip/)
	fs.appendFileSync(path.join(repo, 'a.txt'), 'again\n'); fs.writeFileSync(path.join(repo, 'junk.txt'), 'j')
	assert.deepEqual(await worker.request('lanes.run', { repo, action: { kind: 'discardAll', clean: true } }), { error: null })
	assert.equal(sh(repo, 'status', '--porcelain'), '')
	await worker.deactivate()
})

// Repro of the "discard did nothing" report: only untracked files were left, and reset --hard keeps them.
test('discard all: load counts untracked files, and only clean removes them', async () => {
	const { repo, worker } = await setup()
	const load = async () => {
		const r = await worker.request('lanes.load', { repo, branches: [], remotes: false, max: 10, skip: 0 })
		if ('error' in r) throw new Error(r.error)
		return [r.uncommitted, r.untracked]
	}
	fs.appendFileSync(path.join(repo, 'a.txt'), 'edit\n')
	fs.writeFileSync(path.join(repo, 'new.txt'), 'n')
	execFileSync('mkdir', ['dir'], { cwd: repo }); fs.writeFileSync(path.join(repo, 'dir', 'f.txt'), 'f')
	assert.deepEqual(await load(), [3, 2])
	assert.deepEqual(await worker.request('lanes.run', { repo, action: { kind: 'discardAll', clean: false } }), { error: null })
	assert.deepEqual(await load(), [2, 2], 'reset --hard keeps untracked files: the panel must say so')
	assert.deepEqual(await worker.request('lanes.run', { repo, action: { kind: 'discardAll', clean: true } }), { error: null })
	assert.deepEqual(await load(), [0, 0])
	await worker.deactivate()
})

test('file diffs: a commit file, a merge against its first parent, and an untracked file', async () => {
	const { repo, worker } = await setup()
	const feature = sh(repo, 'rev-parse', 'feature')
	const d1 = await worker.request('lanes.fileDiff', { repo, hash: feature, path: 'b.txt' })
	assert.ok(!('error' in d1) && d1.diff.includes('+two'))
	const d2 = await worker.request('lanes.fileDiff', { repo, hash: sh(repo, 'rev-parse', 'HEAD'), path: 'b.txt' })
	assert.ok(!('error' in d2) && d2.diff.includes('+two'), 'merge shows what it brought in')
	fs.writeFileSync(path.join(repo, 'fresh.txt'), 'hello\n')
	const d3 = await worker.request('lanes.fileDiff', { repo, hash: '*', path: 'fresh.txt', untracked: true })
	assert.ok(!('error' in d3) && d3.diff.includes('+hello'))
	const bad = await worker.request('lanes.fileDiff', { repo, hash: '*', path: '../etc/passwd' })
	assert.ok('error' in bad)
	await worker.deactivate()
})

test('actions are validated before git runs them', async () => {
	const { repo, worker } = await setup()
	const r1 = await worker.request('lanes.run', { repo, action: { kind: 'merge', ref: 'no-such-branch', noFastForward: false } })
	assert.ok(r1.error && r1.error.includes('not a branch or commit'))
	const r2 = await worker.request('lanes.run', { repo, action: { kind: 'createTag', name: 'bad..tag', hash: sh(repo, 'rev-parse', 'HEAD'), message: '' } })
	assert.ok(r2.error && r2.error.includes('not a valid tag name'))
	await worker.deactivate()
})

// ---------- step 2: branches, tags, stashes, push / pull, protection ----------
function withRemote(repo: string): string {
	const remote = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'git-lines-remote-')))
	execFileSync('git', ['init', '-q', '--bare', '-b', 'main'], { cwd: remote })
	sh(repo, 'remote', 'add', 'origin', remote)
	sh(repo, 'push', '-q', '-u', 'origin', 'main')
	return remote
}

test('load reports upstream, ahead/behind, remotes, stashes and protected patterns', async () => {
	const { repo, worker } = await setup()
	withRemote(repo)
	fs.appendFileSync(path.join(repo, 'a.txt'), 'x\n'); sh(repo, 'commit', '-qam', 'local only')
	fs.appendFileSync(path.join(repo, 'a.txt'), 'y\n'); sh(repo, 'stash', 'push', '-q', '-m', 'my stash')
	const out = await worker.request('lanes.load', { repo, branches: [], remotes: true, max: 50, skip: 0 })
	if ('error' in out) throw new Error(out.error)
	assert.equal(out.head.upstream, 'origin/main')
	assert.equal(out.head.ahead, 1)
	assert.equal(out.head.behind, 0)
	assert.deepEqual(out.remotes, ['origin'])
	assert.deepEqual(out.stashes.map((s) => [s.ref, s.message]), [['stash@{0}', 'On main: my stash']])
	assert.ok(out.protected.includes('main') && out.protected.includes('release/*'))
	await worker.deactivate()
})

test('push (with upstream), pull, rename and delete branches, remote delete', async () => {
	const { repo, worker } = await setup()
	const remote = withRemote(repo)
	const run = (action: Record<string, unknown>) => worker.request('lanes.run', { repo, action: action as never })
	assert.deepEqual(await run({ kind: 'push', remote: 'origin', branch: 'feature', setUpstream: true, force: false }), { error: null })
	assert.equal(sh(repo, 'rev-parse', '--abbrev-ref', 'feature@{upstream}'), 'origin/feature')
	// Someone else pushes to main; pull brings it in.
	const other = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'git-lines-other-')))
	execFileSync('git', ['clone', '-q', remote, other])
	sh(other, 'config', 'user.name', 'O'); sh(other, 'config', 'user.email', 'o@x')
	fs.writeFileSync(path.join(other, 'c.txt'), 'c'); sh(other, 'add', '.'); sh(other, 'commit', '-qm', 'from other'); sh(other, 'push', '-q')
	sh(repo, 'fetch', '-q')
	assert.deepEqual(await run({ kind: 'pull', mode: 'ff-only' }), { error: null })
	assert.equal(sh(repo, 'log', '-1', '--format=%s'), 'from other')
	assert.deepEqual(await run({ kind: 'renameBranch', from: 'feature', to: 'feature-renamed' }), { error: null })
	assert.ok(sh(repo, 'branch', '--list', 'feature-renamed'))
	assert.deepEqual(await run({ kind: 'deleteRemoteBranch', remote: 'origin', name: 'feature' }), { error: null })
	assert.equal(execFileSync('git', ['branch', '--list', 'feature'], { cwd: remote }).toString().trim(), '')
	assert.deepEqual(await run({ kind: 'deleteBranch', name: 'feature-renamed', force: true }), { error: null })
	assert.equal(sh(repo, 'branch', '--list', 'feature-renamed'), '')
	await worker.deactivate()
})

test('protected branches cannot be force-pushed, deleted or renamed, even by a direct request', async () => {
	const { repo, worker } = await setup()
	withRemote(repo)
	const run = (action: Record<string, unknown>) => worker.request('lanes.run', { repo, action: action as never })
	const force = await run({ kind: 'push', remote: 'origin', branch: 'main', setUpstream: false, force: true, seen: '' })
	assert.ok(force.error && force.error.includes('protected') && force.invalid)
	assert.ok((await run({ kind: 'deleteBranch', name: 'main', force: true })).error?.includes('protected'))
	assert.ok((await run({ kind: 'renameBranch', from: 'main', to: 'x' })).error?.includes('protected'))
	assert.ok((await run({ kind: 'deleteRemoteBranch', remote: 'origin', name: 'main' })).error?.includes('protected'))
	assert.deepEqual(await run({ kind: 'push', remote: 'origin', branch: 'main', setUpstream: false, force: false }), { error: null }, 'a normal push is allowed')
	assert.ok((await run({ kind: 'push', remote: 'nope', branch: 'feature', setUpstream: false, force: false })).error?.includes('no remote'))
	await worker.deactivate()
})

test('tags push and delete (local and remote); stash apply, pop, branch and drop', async () => {
	const { repo, worker } = await setup()
	const remote = withRemote(repo)
	const run = (action: Record<string, unknown>) => worker.request('lanes.run', { repo, action: action as never })
	assert.deepEqual(await run({ kind: 'pushTag', remote: 'origin', name: 'v1' }), { error: null })
	assert.ok(execFileSync('git', ['tag'], { cwd: remote }).toString().includes('v1'))
	assert.deepEqual(await run({ kind: 'deleteTag', name: 'v1', remote: 'origin' }), { error: null })
	assert.equal(sh(repo, 'tag'), '')
	assert.equal(execFileSync('git', ['tag'], { cwd: remote }).toString().trim(), '')
	fs.appendFileSync(path.join(repo, 'a.txt'), 's1\n'); sh(repo, 'stash', 'push', '-q', '-m', 'one')
	assert.deepEqual(await run({ kind: 'stashApply', ref: 'stash@{0}', index: false }), { error: null })
	assert.match(sh(repo, 'diff'), /\+s1/)
	sh(repo, 'checkout', '--', 'a.txt')
	assert.deepEqual(await run({ kind: 'stashPop', ref: 'stash@{0}' }), { error: null })
	assert.equal(sh(repo, 'stash', 'list'), '')
	sh(repo, 'stash', 'push', '-q', '-m', 'two')
	assert.deepEqual(await run({ kind: 'stashBranch', ref: 'stash@{0}', name: 'from-stash' }), { error: null })
	assert.equal(sh(repo, 'branch', '--show-current'), 'from-stash')
	sh(repo, 'stash', 'push', '-q', '-m', 'three')
	assert.deepEqual(await run({ kind: 'stashDrop', ref: 'stash@{0}' }), { error: null })
	assert.equal(sh(repo, 'stash', 'list'), '')
	assert.ok((await run({ kind: 'stashDrop', ref: 'stash@{5}' })).error?.includes('no longer exists'))
	await worker.deactivate()
})

test('watcher reports worktree edits made during the quiet window, and says when it (re)starts', async () => {
	const repo = makeRepo()
	let changes = 0
	const watcher = new RepoWatcher(() => { changes++ })
	try {
		assert.equal(await watcher.watch(repo), true)
		assert.equal(await watcher.watch(repo), false)
		await new Promise((r) => setTimeout(r, 300))
		watcher.quietUntil = Date.now() + 5000
		fs.writeFileSync(path.join(repo, 'a.txt'), 'edited\n')
		const until = Date.now() + 4000
		while (changes === 0 && Date.now() < until) await new Promise((r) => setTimeout(r, 100))
		assert.ok(changes > 0, 'an edit during the quiet window was dropped')
	} finally {
		watcher.stop()
	}
})

test('the status bar button runs a declared command, and finds our key however we were installed', () => {
	const { contributes } = JSON.parse(fs.readFileSync('orca-plugin.json', 'utf8'))
	assert.deepEqual(contributes.statusBarItems.map((i: { command: string }) => i.command), ['git-lines.open'])
	assert.ok(contributes.commands.some((c: { id: string }) => c.id === 'git-lines.open'))
	const other = { pluginKey: 'local.git-graph-port', status: 'running' }
	const installed = { pluginKey: 'someone.git-lines', status: 'running' }
	const dev = { pluginKey: 'local.git-lines', status: 'running', isDev: true }
	assert.equal(main.ownPluginKey([other, installed]), 'someone.git-lines')
	assert.equal(main.ownPluginKey([installed, dev]), 'local.git-lines')
	assert.equal(main.ownPluginKey([installed, { ...dev, status: 'disabled' }]), 'someone.git-lines')
	assert.equal(main.ownPluginKey([other]), null)
})

const put = (repo: string, name: string, text: string) => fs.writeFileSync(path.join(repo, name), text)
const statusOf = (repo: string) => sh(repo, 'status', '--porcelain')

test('commit: only the staged files go in, with the message as written', async () => {
	const { repo, worker } = await setup()
	put(repo, 'a.txt', 'changed\n'); put(repo, 'new.txt', 'new\n')
	sh(repo, 'add', 'new.txt')
	assert.deepEqual(await worker.request('lanes.commit', { repo, message: ' -검색 추가\n\n# not a comment "$HOME" ', all: false, accepted: [] }), { error: null })
	assert.equal(sh(repo, 'log', '-1', '--format=%B'), '-검색 추가\n\n# not a comment "$HOME"')
	assert.equal(sh(repo, 'show', '--name-only', '--format=', 'HEAD'), 'new.txt')
	assert.equal(statusOf(repo), 'M a.txt')
	await worker.deactivate()
})

test('commit: everything when nothing is staged, but not when that changed meanwhile', async () => {
	const { repo, worker } = await setup()
	put(repo, 'a.txt', 'changed\n'); put(repo, 'new.txt', 'new\n'); fs.rmSync(path.join(repo, 'b.txt'))
	const before = sh(repo, 'rev-parse', 'HEAD')
	assert.match(String((await worker.request('lanes.commit', { repo, message: 'x', all: false, accepted: [] })).error), /changed/)
	sh(repo, 'add', 'new.txt')
	assert.match(String((await worker.request('lanes.commit', { repo, message: 'x', all: true, accepted: [] })).error), /changed/)
	assert.equal(sh(repo, 'rev-parse', 'HEAD'), before)
	sh(repo, 'reset', '-q')
	assert.deepEqual(await worker.request('lanes.commit', { repo, message: 'all of it', all: true, accepted: [] }), { error: null })
	assert.equal(statusOf(repo), '')
	assert.match(String((await worker.request('lanes.commit', { repo, message: 'x', all: true, accepted: [] })).error), /nothing to commit/)
	await worker.deactivate()
})

test('commit: a hook that says no leaves files unstaged as they were and shows its message', async () => {
	const { repo, worker } = await setup()
	put(repo, '.git/hooks/pre-commit', '#!/bin/sh\necho "lint failed"\nexit 1\n')
	fs.chmodSync(path.join(repo, '.git/hooks/pre-commit'), 0o755)
	put(repo, 'a.txt', 'changed\n'); put(repo, 'new.txt', 'new\n')
	const before = statusOf(repo)
	assert.match(String((await worker.request('lanes.commit', { repo, message: 'x', all: true, accepted: [] })).error), /lint failed/)
	assert.equal(statusOf(repo), before)
	sh(repo, 'add', 'new.txt')
	assert.match(String((await worker.request('lanes.commit', { repo, message: 'x', all: false, accepted: [] })).error), /lint failed/)
	assert.match(statusOf(repo), /A  new.txt/)
	await worker.deactivate()
})

test('commit: conflicts are never committed with their markers', async () => {
	const { repo, worker } = await setup()
	sh(repo, 'switch', '-qc', 'other'); put(repo, 'a.txt', 'theirs\n'); sh(repo, 'commit', '-qam', 'theirs')
	sh(repo, 'switch', '-q', 'main'); put(repo, 'a.txt', 'ours\n'); sh(repo, 'commit', '-qam', 'ours')
	assert.throws(() => sh(repo, 'merge', 'other'))
	const before = sh(repo, 'rev-parse', 'HEAD')
	for (const all of [true, false]) assert.match(String((await worker.request('lanes.commit', { repo, message: 'x', all, accepted: [] })).error), /conflicts/)
	assert.equal(sh(repo, 'rev-parse', 'HEAD'), before)
	put(repo, 'a.txt', 'both\n'); sh(repo, 'add', 'a.txt')
	assert.deepEqual(await worker.request('lanes.commit', { repo, message: 'merged', all: false, accepted: [] }), { error: null })
	assert.equal(sh(repo, 'log', '-1', '--format=%P').split(' ').length, 2)
	await worker.deactivate()
})

test('commit: secrets, keys and big files stop it until accepted; only what would go in counts', async () => {
	const { repo, worker } = await setup()
	const token = `ghp_${'a1B2'.repeat(9)}`
	put(repo, '.env.local', 'A=1\n'); put(repo, 'notes 메모.txt', `token ${token}\n`); put(repo, 'a.txt', `one\n${token}\n`)
	put(repo, 'big.bin', 'x'.repeat(11 * 1024 * 1024))
	const details = await worker.request('lanes.details', { repo, hash: '*' }) as { risks: { path: string; reason: string }[] }
	const names = (r: { path: string }[] | undefined) => (r ?? []).map((x) => x.path).sort()
	assert.deepEqual(names(details.risks), ['.env.local', 'a.txt', 'big.bin', 'notes 메모.txt'])
	const before = sh(repo, 'rev-parse', 'HEAD')
	const stopped = await worker.request('lanes.commit', { repo, message: 'x', all: true, accepted: details.risks.slice(1) })
	assert.equal(stopped.error, null)
	assert.equal(stopped.risks?.length, 4)
	assert.equal(sh(repo, 'rev-parse', 'HEAD'), before)
	put(repo, 'ok.txt', 'fine\n'); sh(repo, 'add', 'ok.txt')
	assert.deepEqual(await worker.request('lanes.commit', { repo, message: 'only ok', all: false, accepted: [] }), { error: null })
	sh(repo, 'add', 'big.bin', 'a.txt', 'notes 메모.txt')
	assert.deepEqual(names((await worker.request('lanes.commit', { repo, message: 'x', all: false, accepted: [] })).risks), ['a.txt', 'big.bin', 'notes 메모.txt'])
	sh(repo, 'reset', '-q'); sh(repo, 'checkout', '-q', '--', 'a.txt')
	fs.rmSync(path.join(repo, '.env.local')); fs.rmSync(path.join(repo, 'notes 메모.txt'))
	assert.deepEqual(await worker.request('lanes.commit', { repo, message: 'anyway', all: true, accepted: [{ path: 'big.bin', reason: 'is 11 MB' }] }), { error: null })
	assert.equal(statusOf(repo), '')
	await worker.deactivate()
})

test('secret file names: templates and ordinary files are fine', () => {
	for (const p of ['.env', 'app/.env.production', 'certs/a.pem', 'AuthKey_1.p8', 'android/key.properties', 'id_ed25519']) assert.ok(isSecretFile(p), p)
	for (const p of ['.env.example', 'src/env.ts', 'keyboard.ts', 'README.md', 'monkey.png']) assert.ok(!isSecretFile(p), p)
	assert.equal(secretInText('const risk = "sk-short"'), null)
	assert.deepEqual([...addedLines('diff --git a/x b/x\n--- a/x\n+++ b/x\n@@ -0,0 +1,2 @@\n+++ b/fake\n+two\n')], [['x', '++ b/fake\ntwo\n']])
})
