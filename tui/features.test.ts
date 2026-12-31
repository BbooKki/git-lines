import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { findBranches, parseBranches } from '../src/core/branches.ts'
import { FIELD } from '../src/core/git.ts'
import { stripAnsi, visibleWidth } from './ansi.ts'
import { copyText, osc52 } from './clipboard.ts'
import { frameUpdate } from './app.ts'
import { renderBranchesView, renderGraphView, renderHelpView } from './render.ts'

const line = (ref: string, hash: string, date: number, subject = 's') => [ref, hash, date, subject].join(FIELD)
const branches = parseBranches([
	line('refs/heads/fix/login', 'a1', 50), line('refs/remotes/origin/fix/login', 'a1', 50), line('refs/remotes/origin/dev', 'b2', 40),
	line('refs/heads/dev', 'b1', 30, `with ${FIELD} inside`), line('refs/remotes/origin/HEAD', 'b2', 40), line('refs/heads/login-page', 'c1', 20)
].join('\n'))

test('the branch list drops a remote copy on the same commit, and keeps one that differs', () => {
	assert.deepEqual(branches.map((b) => b.name), ['fix/login', 'origin/dev', 'dev', 'login-page'])
	assert.equal(branches[2].subject, `with ${FIELD} inside`)
	assert.deepEqual(parseBranches(''), [])
})

test('finding a branch: any word order, the current one first, then names that start with the text', () => {
	const names = (q: string) => findBranches(branches, q, 'dev').map((b) => b.name)
	assert.deepEqual(names(''), ['dev', 'fix/login', 'origin/dev', 'login-page'])
	assert.deepEqual(names('LOGIN fix'), ['fix/login'])
	assert.deepEqual(names('dev'), ['dev', 'origin/dev'])
	assert.deepEqual(names('nope'), [])
})

const page = {
	commits: [{ hash: 'a'.repeat(40), parents: [], author: 'Dylan', email: 'd@x', date: 1, committed: 1, subject: 'first' }],
	refs: { heads: [], remotes: [], tags: [] }, head: { hash: null, branch: null, upstream: null, ahead: 0, behind: 0 }, stashes: [], uncommitted: 0
}
test('column titles line up with the rows at every width, also with dates of an earlier year', () => {
	const now = Date.UTC(2027, 0, 2, 12) // two days into a new year: every commit is from the year before
	const at = (days: number) => ({ committed: now / 1000 - days * 86400, hash: String(days).padStart(40, 'a') })
	const two = { ...page, commits: [{ ...page.commits[0], ...at(0) }, { ...page.commits[0], ...at(20) }] }
	const marks = Object.fromEntries(two.commits.map((c) => [c.hash, { state: 'success', checks: [] }])) as never
	for (let width = 12; width <= 160; width++) for (const withChecks of [false, true]) {
		const out = renderGraphView(two, { width, selectedIndex: -1, mode: 'none', graphColsOverride: 7, now, showDateGroups: false, checks: withChecks ? marks : undefined })
		const head = out.head
		assert.ok(visibleWidth(head) <= width, `w${width}: ${head}`)
		for (const row of out.lines) {
			const same = `w${width}:\n${head}\n${row}`
			if (width > 40) assert.equal(head.indexOf('Description'), row.indexOf('first'), same)
			if (width >= 30) for (const [title, text] of [['Author', 'Dylan'], ['Commit', 'aaaaa']]) assert.equal(head.indexOf(title), row.indexOf(text), same)
			if (width >= 30) assert.equal(head.indexOf('CI'), withChecks ? row.indexOf('✓') - 1 : -1, same)
		}
	}
	assert.ok(renderHelpView('none').join('\n').includes('✓ passed  ✗ failed  ● running'))
})

test('the branch finder never draws past the window', () => {
	for (const width of [20, 40, 80, 140]) for (const mode of ['none', 'truecolor'] as const) {
		const out = renderBranchesView(branches, { query: 'x'.repeat(5), selected: 1, current: 'dev', all: branches, width, mode, now: 100_000 })
		for (const l of out.lines.slice(1)) assert.ok(visibleWidth(l) <= width, `${mode} w${width}: ${visibleWidth(l)}`)
		assert.ok(stripAnsi(out.lines[out.selectedLine]).includes('origin/'))
		const one = renderBranchesView(branches.slice(2, 3), { query: 'dev', selected: 0, current: null, all: branches, width, mode: 'none', now: 100_000 })
		if (width > 60) assert.equal(one.lines[2].indexOf('Jan'), stripAnsi(out.lines[2]).indexOf('Jan'), 'columns stay still while typing')
	}
})

test('in picture mode the title row is rewritten whole, and only commit rows spare the picture', () => {
	const update = frameUpdate(['bar', 'titles', 'aaaa', 'foot'], ['bar', 'TITLES', 'aabb', 'foot'], { full: false, imageCols: 1, bodyRows: 1, bodyTop: 2 })
	assert.equal(update, '\x1b[2;1H\x1b[2KTITLES\x1b[3;3H\x1b[Kbb')
})

test('copying over SSH asks the terminal, and does not claim it worked', async () => {
	let sent = ''
	assert.deepEqual(await copyText('abc', (s) => { sent += s }, { SSH_CONNECTION: '1' }, 'darwin'), { sure: false })
	assert.equal(sent, osc52('abc'))
	assert.equal(sent, '\x1b]52;c;YWJj\x07')
})

const FAKE_TTY = `data:text/javascript,${encodeURIComponent('process.stdin.isTTY = true; Object.assign(process.stdout, { isTTY: true, columns: 130, rows: 30 })')}`

/** The app on `repo`: `press` sends keys and waits until the screen says `until`. */
async function app(repo: string, ready: string) {
	const child = spawn(process.execPath, ['--import', FAKE_TTY, fileURLToPath(new URL('./cli.ts', import.meta.url)), repo, '--graph=text', '--ci=off'], { env: { ...process.env, SSH_CONNECTION: 'test' } })
	let out = ''
	child.stdout.on('data', (d: unknown) => { out += String(d) })
	const wait = async (text: string) => {
		for (let i = 0; i < 200 && !stripAnsi(out).includes(text) && !out.includes(text); i++) await new Promise<void>((r) => { setTimeout(r, 25) })
		assert.ok(stripAnsi(out).includes(text) || out.includes(text), `app never showed "${text}":\n${stripAnsi(out).slice(-1500)}`)
		return stripAnsi(out)
	}
	await wait(ready)
	return { press: (keys: string, until: string) => { out = ''; child.stdin.write(keys); return wait(until) }, quit: () => child.kill() }
}

function gitIn(cwd: string) {
	return (...args: string[]) => execFileSync('git', ['-c', 'user.name=T', '-c', 'user.email=t@example.com', ...args], { cwd }).toString().trim()
}

test('p and P pull and push at once when safe, and explain or ask otherwise', async () => {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gitlines-sync-'))
	const [mine, theirs] = [path.join(dir, 'mine'), path.join(dir, 'theirs')]
	gitIn(dir)('init', '-q', '--bare', '-b', 'topic', 'hub.git')
	gitIn(dir)('clone', '-q', 'hub.git', 'mine')
	const a = gitIn(mine)
	a('checkout', '-q', '-b', 'topic')
	a('commit', '-q', '--allow-empty', '-m', 'one')
	a('push', '-q', '-u', 'origin', 'topic')
	gitIn(dir)('clone', '-q', 'hub.git', 'theirs')
	const b = gitIn(theirs)
	const ui = await app(mine, 'one')
	try {
		await ui.press('p', 'Already up to date')
		await ui.press('P', 'Nothing to push')
		b('commit', '-q', '--allow-empty', '-m', 'from a teammate')
		b('push', '-q')
		await ui.press('p', 'Pulled 1 commit from origin/topic')
		assert.equal(a('log', '-1', '--format=%s'), 'from a teammate')
		a('commit', '-q', '--allow-empty', '-m', 'mine')
		await ui.press('r', 'Refreshed')
		await ui.press('P', 'Pushed 1 commit to origin/topic')
		assert.equal(gitIn(path.join(dir, 'hub.git'))('log', '-1', '--format=%s', 'topic'), 'mine')

		// Both sides moved: neither key touches anything.
		b('pull', '-q')
		b('commit', '-q', '--allow-empty', '-m', 'theirs 2')
		b('push', '-q')
		a('commit', '-q', '--allow-empty', '-m', 'mine 2')
		a('fetch', '-q')
		await ui.press('r', 'Refreshed')
		await ui.press('P', "has 1 commit you don't have")
		await ui.press('p', 'choose how to combine them')
		await ui.press('\x1b', 'commits')
		assert.equal(a('log', '-1', '--format=%s'), 'mine 2')
		assert.equal(gitIn(path.join(dir, 'hub.git'))('log', '-1', '--format=%s', 'topic'), 'theirs 2')

		// A protected branch and a first push only ever open the question.
		a('checkout', '-q', '-b', 'main')
		await ui.press('r', 'Refreshed')
		await ui.press('P', 'main is a protected branch')
		assert.equal(gitIn(path.join(dir, 'hub.git'))('branch', '--list', 'main'), '')
	} finally {
		ui.quit()
		fs.rmSync(dir, { recursive: true, force: true })
	}
})

test('B finds a branch, Enter jumps to it, Tab checks it out after asking, y copies the full hash', async () => {
	const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'gitlines-find-'))
	const git = gitIn(repo)
	git('init', '-q', '-b', 'main')
	git('commit', '-q', '--allow-empty', '-m', 'base')
	git('checkout', '-q', '-b', 'feature/quiz')
	git('commit', '-q', '--allow-empty', '-m', 'quiz work')
	git('checkout', '-q', 'main')
	git('commit', '-q', '--allow-empty', '-m', 'main work')
	const ui = await app(repo, 'quiz work')
	try {
		const list = await ui.press('B', '2 branches')
		assert.ok(list.includes('feature/quiz') && list.includes('main'))
		await ui.press('zzz', 'No branch has')
		await ui.press('\x7f\x7f\x7fquiz', '1 branch')
		await ui.press('\r', 'commits')
		await ui.press('y', `\x1b]52;c;${Buffer.from(git('rev-parse', 'feature/quiz')).toString('base64')}`)
		await ui.press('Bquiz', '1 branch')
		await ui.press('\t', 'git checkout feature/quiz')
		assert.equal(git('branch', '--show-current'), 'main')
		await ui.press('y', '✓ git checkout feature/quiz')
		assert.equal(git('branch', '--show-current'), 'feature/quiz')
	} finally {
		ui.quit()
		fs.rmSync(repo, { recursive: true, force: true })
	}
})
