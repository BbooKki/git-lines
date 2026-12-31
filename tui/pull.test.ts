import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { commands } from '../src/core/actions.ts'
import { fetchAll, pullLatest, runAction } from '../src/core/runner.ts'

const env = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_AUTHOR_NAME: 'a', GIT_AUTHOR_EMAIL: 'a@example.com', GIT_COMMITTER_NAME: 'a', GIT_COMMITTER_EMAIL: 'a@example.com' }

/** Mine and a teammate's clone of one remote. `theirs()` pushes a commit that my clone has not fetched. */
function clones() {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gl-pull-'))
	const git = (at: string, ...args: string[]) => String(execFileSync('git', args, { cwd: path.join(dir, at), env })).trim()
	const add = (file: string, text: string) => fs.writeFileSync(file, (fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '') + text)
	const commit = (at: string, file: string) => { add(path.join(dir, at, file), 'x\n'); git(at, 'add', '-A'); git(at, 'commit', '-qm', `change ${file}`) }
	git('.', 'init', '-q', '--bare', '-b', 'trunk', 'remote.git')
	git('.', 'init', '-q', '-b', 'trunk', 'mate')
	git('mate', 'remote', 'add', 'origin', '../remote.git')
	commit('mate', 'a.txt')
	git('mate', 'push', '-qu', 'origin', 'trunk')
	git('.', 'clone', '-q', 'remote.git', 'mine')
	let n = 0
	const theirs = (branches = 0) => {
		commit('mate', 'a.txt')
		n++
		for (let i = 0; i < branches; i++) git('mate', 'branch', `side-${n}-${i}`)
		git('mate', 'push', '-q', '--all', 'origin')
	}
	return { dir, repo: path.join(dir, 'mine'), add, git, commit, theirs, head: (at: string) => git(at, 'rev-parse', 'HEAD') }
}

async function withClones(run: (c: ReturnType<typeof clones>) => Promise<void>): Promise<void> {
	const c = clones()
	try { await run(c) } finally { fs.rmSync(c.dir, { recursive: true, force: true }) }
}

test('pull brings commits that were never fetched, and says how many', () => withClones(async (c) => {
	c.theirs(); c.theirs()
	assert.equal(c.git('mine', 'rev-list', '--count', 'HEAD..@{upstream}'), '0')
	assert.deepEqual(await pullLatest(c.repo, 'trunk', false), { error: null, pulled: 2 })
	assert.equal(c.head('mine'), c.head('mate'))
	assert.deepEqual(await pullLatest(c.repo, 'trunk', false), { error: null, pulled: 0 })
}))

test('pull works while a background fetch runs', () => withClones(async (c) => {
	for (let i = 0; i < 4; i++) {
		c.theirs(15)
		const [fetched, pulled] = await Promise.all([fetchAll(c.repo), pullLatest(c.repo, 'trunk', false)])
		assert.deepEqual([fetched, pulled], [{ error: null }, { error: null, pulled: 1 }])
	}
	c.theirs(15)
	const [, chosen] = await Promise.all([fetchAll(c.repo), runAction(c.repo, { kind: 'pull', mode: 'merge' })])
	assert.equal(chosen.error, null)
	assert.equal(c.head('mine'), c.head('mate'))
}))

test('pull waits for a lock that another app holds', () => withClones(async (c) => {
	c.theirs()
	const lock = path.join(c.repo, '.git/refs/remotes/origin/trunk.lock')
	fs.mkdirSync(path.dirname(lock), { recursive: true })
	fs.writeFileSync(lock, '')
	setTimeout(() => fs.rmSync(lock), 500)
	assert.deepEqual(await pullLatest(c.repo, 'trunk', false), { error: null, pulled: 1 })
}))

test('pull asks only when both sides have commits, or when asked to', () => withClones(async (c) => {
	c.commit('mine', 'b.txt')
	assert.deepEqual(await pullLatest(c.repo, 'trunk', false), { error: null, pulled: 0 })
	c.theirs()
	const before = c.head('mine')
	assert.deepEqual(await pullLatest(c.repo, 'trunk', false), { error: null, ask: true })
	assert.equal(c.head('mine'), before)
	c.git('mine', 'reset', '-q', '--hard', 'HEAD~1')
	assert.deepEqual(await pullLatest(c.repo, 'trunk', true), { error: null, ask: true })
}))

test('pull says why it could not: a deleted branch, changed files in the way, no remote', () => withClones(async (c) => {
	c.theirs()
	c.add(path.join(c.repo, 'a.txt'), 'mine\n')
	assert.match((await pullLatest(c.repo, 'trunk', false)).error ?? '', /local changes .* would be overwritten/s)
	assert.match(fs.readFileSync(path.join(c.repo, 'a.txt'), 'utf8'), /mine/)
	c.git('mine', 'checkout', '-q', '-b', 'gone')
	c.git('mine', 'push', '-qu', 'origin', 'gone')
	c.git('mate', 'push', '-q', 'origin', ':gone')
	assert.match((await pullLatest(c.repo, 'gone', false)).error ?? '', /origin\/gone no longer exists/)
	fs.rmSync(path.join(c.dir, 'remote.git'), { recursive: true, force: true })
	assert.match((await pullLatest(c.repo, 'gone', false)).error ?? '', /does not appear to be a git repository|not found|does not exist/)
}))

test('a remote that hangs does not hold up a pull from another one', async () => withClones(async (c) => {
	c.git('mine', 'remote', 'add', 'slow', '../remote.git')
	c.git('mine', 'config', 'remote.slow.uploadpack', 'sleep 9; git-upload-pack')
	c.theirs()
	const fetched = fetchAll(c.repo)
	const start = Date.now()
	assert.deepEqual(await pullLatest(c.repo, 'trunk', false), { error: null, pulled: 1 })
	assert.ok(Date.now() - start < 8000, 'the pull waited for the slow remote')
	assert.equal((await fetched).error, null)
}))

test('pulls and a fetch asked for together do not wait for each other in a circle', async () => withClones(async (c) => {
	c.theirs(15)
	const start = Date.now()
	const done = await Promise.all([pullLatest(c.repo, 'trunk', false), pullLatest(c.repo, 'trunk', false), fetchAll(c.repo)])
	assert.deepEqual(done, [{ error: null, pulled: 1 }, { error: null, pulled: 0 }, { error: null }])
	assert.ok(Date.now() - start < 4500, 'they waited for each other')
}))

test('pull leaves another branch alone when that was checked out meanwhile', async () => withClones(async (c) => {
	c.git('mine', 'checkout', '-q', '-b', 'other', '--track', 'origin/trunk')
	c.theirs()
	const before = c.head('mine')
	assert.match((await pullLatest(c.repo, 'trunk', false)).error ?? '', /trunk is no longer checked out/)
	assert.equal(c.head('mine'), before)
}))

test('a force push may only replace the commit that was seen, not one a fetch brought in since', async () => withClones(async (c) => {
	const seen = c.git('mine', 'rev-parse', 'refs/remotes/origin/trunk')
	const push = (at: string) => { const [args] = commands({ kind: 'push', remote: 'origin', branch: 'trunk', setUpstream: false, force: true, seen: at }); return c.git('mine', args[0], '--dry-run', ...args.slice(1)) }
	c.commit('mine', 'b.txt')
	push(seen)
	c.theirs()
	await fetchAll(c.repo)
	let refused = ''
	try { push(seen) } catch (e) { refused = String((e as { stderr?: unknown }).stderr) }
	assert.match(refused, /stale info/)
}))
