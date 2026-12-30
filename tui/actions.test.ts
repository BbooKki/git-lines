import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { UNCOMMITTED } from '../src/core/git.ts'
import { createBranch, fileDiff, loadRepo, runAction, searchCommits } from '../src/core/runner.ts'
import { buildActionMenu, buildQuickButtons } from './actions_menu.ts'
import { stripAnsi, visibleWidth } from './ansi.ts'
import { parseInputKeys } from './app.ts'
import { renderActionMenuView, renderButtonBar, renderConfirmView, renderInputPromptView } from './render.ts'

test('buildActionMenu includes commit, branch, and protected-branch flags', () => {
	const hash = '171cdb9000000000000000000000000000000000'
	const entries = buildActionMenu({
		item: {
			kind: 'commit',
			hash,
			commit: { hash, parents: ['966c4c9000000000000000000000000000000000'], author: 'Dylan', email: 'd@e.com', date: 1, committed: 1, subject: 'init' }
		},
		file: null,
		headBranch: 'main',
		remotes: ['origin'],
		refs: {
			heads: [{ name: 'main', hash }, { name: 'feat/test', hash }],
			remotes: [{ name: 'origin/main', hash }],
			tags: [{ name: 'v1.0.0', hash }]
		},
		stashes: [],
		inProgress: null
	})

	const deleteMain = entries.find((e) => e.kind === 'action' && e.action.kind === 'deleteBranch' && e.action.name === 'main')
	assert.ok(deleteMain?.blocked, 'main delete should be blocked')

	const deleteFeat = entries.find((e) => e.kind === 'action' && e.action.kind === 'deleteBranch' && e.action.name === 'feat/test' && e.action.force)
	assert.equal(deleteFeat?.blocked, null)
	assert.equal(deleteFeat?.destructive, true)

	const forcePushMain = entries.find((e) => e.kind === 'action' && e.action.kind === 'push' && e.action.force)
	assert.ok(forcePushMain?.blocked, 'force push to main should be blocked')
})

test('buildActionMenu includes uncommitted file actions when on uncommitted row', () => {
	const entries = buildActionMenu({
		item: { kind: 'uncommitted', hash: UNCOMMITTED },
		file: { path: 'app.ts', status: 'M', additions: 2, deletions: 1, unstaged: true, staged: false },
		headBranch: 'feat/x',
		remotes: ['origin'],
		refs: { heads: [], remotes: [], tags: [] },
		stashes: [],
		inProgress: null
	})

	assert.ok(entries.some((e) => e.kind === 'action' && e.action.kind === 'stage'))
	assert.ok(entries.some((e) => e.kind === 'action' && e.action.kind === 'discardFile' && e.destructive))
	assert.ok(entries.some((e) => e.kind === 'action' && e.action.kind === 'discardAll' && e.destructive))
})

test('renderConfirmView styles destructive actions in red and shows exact command', () => {
	const destructive = renderConfirmView(
		{ title: 'Reset HEAD to 171cdb9 (hard)', command: 'git reset --hard 171cdb9', destructive: true, blockedReason: null },
		80,
		'truecolor'
	)
	const joined = destructive.join('\n')
	assert.ok(joined.includes('\x1b[38;2;248;81;73m'), 'destructive prompt should use red #f85149')
	assert.ok(stripAnsi(joined).includes('⚠ DESTRUCTIVE ACTION'))
	assert.ok(stripAnsi(joined).includes('git reset --hard 171cdb9'))

	const blocked = renderConfirmView(
		{ title: 'Delete branch main', command: 'git branch -D main', destructive: true, blockedReason: 'main is a protected branch: deleting it is blocked.' },
		80,
		'none'
	)
	assert.ok(blocked.join('\n').includes('BLOCKED BY PROTECTED BRANCH'))
})

test('renderActionMenuView and renderInputPromptView render cleanly', () => {
	const entries = buildActionMenu({
		item: { kind: 'uncommitted', hash: UNCOMMITTED },
		file: null,
		headBranch: 'dev',
		remotes: ['origin'],
		refs: { heads: [], remotes: [], tags: [] },
		stashes: [],
		inProgress: null
	})
	const menu = renderActionMenuView(entries, 0, 80, 'none')
	assert.ok(menu.lines.join('\n').includes('WORKING TREE'))
	assert.equal(menu.entryLineMap.length, entries.length)

	const prompt = renderInputPromptView(
		{ title: 'Create branch', label: 'New branch name:', value: 'feat/tui', error: null },
		80,
		'none'
	)
	assert.ok(prompt.join('\n').includes('> feat/tui_'))
})

test('throwaway repo: creates branch, stages/discards file, and blocks protected branch delete', async () => {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'git-lines-tui-'))
	const git = (...args: string[]) => execFileSync('git', args, { cwd: dir }).toString().trim()
	try {
		git('init', '-b', 'main')
		git('config', 'user.name', 'Test')
		git('config', 'user.email', 'test@example.com')
		fs.writeFileSync(path.join(dir, 'a.txt'), 'hello\n')
		git('add', 'a.txt')
		git('commit', '-m', 'init')
		const head = git('rev-parse', 'HEAD')

		// Create and checkout a feature branch
		const br = await createBranch(dir, 'feat/demo', head, true)
		assert.equal(br.error, null)
		assert.equal(git('symbolic-ref', '--short', 'HEAD'), 'feat/demo')

		// Modify file, stage it, then discard it via runAction
		fs.writeFileSync(path.join(dir, 'a.txt'), 'changed\n')
		const st = await runAction(dir, { kind: 'stage', path: 'a.txt' })
		assert.equal(st.error, null)
		const disc = await runAction(dir, { kind: 'discardFile', path: 'a.txt', untracked: false })
		assert.equal(disc.error, null)
		assert.equal(fs.readFileSync(path.join(dir, 'a.txt'), 'utf8'), 'hello\n')

		// Protected branch 'main' cannot be deleted
		const blocked = await runAction(dir, { kind: 'deleteBranch', name: 'main', force: true })
		assert.ok(blocked.error && blocked.invalid)

		const loaded = await loadRepo({ repo: dir, branches: [], remotes: false, max: 10, skip: 0 })
		if ('error' in loaded) throw new Error(loaded.error)
		assert.equal(loaded.head.branch, 'feat/demo')
	} finally {
		fs.rmSync(dir, { recursive: true, force: true })
	}
})

// --- Details-view buttons ---

const HASH = '171cdb9000000000000000000000000000000000'
const commitItem = { kind: 'commit' as const, hash: HASH, commit: { hash: HASH, parents: ['966c4c9000000000000000000000000000000000'], author: 'D', email: 'd@e.com', date: 1, committed: 1, subject: 'init' } }
const baseCtx = { headBranch: 'main', remotes: ['origin'], stashes: [], inProgress: null }

test('uncommitted buttons: stage, discard file, stash all, discard all, more; all from the menu', () => {
	const item = { kind: 'uncommitted' as const, hash: UNCOMMITTED }
	const entries = buildActionMenu({ ...baseCtx, item, file: { path: 'README.md', status: 'M', additions: 3, deletions: 0, unstaged: true, staged: false }, refs: { heads: [], remotes: [], tags: [] } })
	const buttons = buildQuickButtons(entries, item)
	assert.deepEqual(buttons.map((b) => `${b.key}:${b.label}`), ['c:Commit…', 's:Stage', 'x:Discard file', 'S:Stash all…', 'X:Discard all', 'a:More…'])
	for (const b of buttons) if (b.entry) assert.ok(entries.includes(b.entry), `${b.label} reuses the menu entry`)
	assert.equal(buttons.find((b) => b.key === 'X')?.entry?.destructive, true)
})

test('commit buttons: checkout branch, branch, tag, cherry-pick, revert, reset opens the menu', () => {
	const entries = buildActionMenu({ ...baseCtx, item: commitItem, file: null, refs: { heads: [{ name: 'main', hash: HASH }, { name: 'feat/x', hash: HASH }], remotes: [], tags: [] } })
	const buttons = buildQuickButtons(entries, commitItem)
	assert.deepEqual(buttons.map((b) => `${b.key}:${b.label}`), ['c:Checkout feat/x', 'b:Branch…', 't:Tag…', 'p:Cherry-pick', 'v:Revert', 'x:Reset…', 'a:More…'])
	assert.equal(buttons.find((b) => b.key === 'x')?.openMenu, true, 'reset lets you pick soft / mixed / hard')
})

test('commit with no other local branch checks out the commit itself', () => {
	const entries = buildActionMenu({ ...baseCtx, item: commitItem, file: null, refs: { heads: [], remotes: [], tags: [] } })
	const c = buildQuickButtons(entries, commitItem).find((b) => b.key === 'c')
	assert.equal(c?.entry?.kind === 'action' && c.entry.action.kind, 'checkoutCommit')
})

test('button keys never clash with details-view keys', () => {
	const reserved = new Set(['j', 'k', 'g', 'G', 'd', 'q', '?', '\r'])
	const uncommitted = { kind: 'uncommitted' as const, hash: UNCOMMITTED }
	const all = [
		...buildQuickButtons(buildActionMenu({ ...baseCtx, item: uncommitted, file: { path: 'f', status: 'M', additions: 1, deletions: 0, unstaged: true, staged: true }, refs: { heads: [], remotes: [], tags: [] } }), uncommitted),
		...buildQuickButtons(buildActionMenu({ ...baseCtx, item: commitItem, file: null, refs: { heads: [{ name: 'x', hash: HASH }], remotes: [], tags: [] } }), commitItem)
	]
	for (const b of all) assert.ok(!reserved.has(b.key), `key ${b.key} is taken`)
})

test('button bar wraps instead of cutting a button off, and click targets match the drawn chips', () => {
	const entries = buildActionMenu({ ...baseCtx, item: commitItem, file: null, refs: { heads: [], remotes: [], tags: [] } })
	const buttons = buildQuickButtons(entries, commitItem)
	for (const mode of ['none', 'truecolor'] as const) {
		for (const width of [30, 60, 120]) {
			const { lines, hits } = renderButtonBar(buttons, width, mode)
			assert.equal(hits.length, buttons.length)
			for (const l of lines) assert.ok(visibleWidth(l) <= width, `${mode} w${width}: ${visibleWidth(l)}`)
			for (const h of hits) {
				const text = stripAnsi(lines[h.line]).slice(h.start, h.end + 1)
				assert.ok(text.includes(buttons[h.index].label), `${mode} w${width}: "${text}" should hold ${buttons[h.index].label}`)
			}
		}
	}
	assert.equal(renderButtonBar(buttons, 200, 'none').lines.length, 1)
	assert.ok(renderButtonBar(buttons, 30, 'none').lines.length > 1)
})

test('parseInputKeys turns a left click into click:col;row and ignores the release', () => {
	assert.deepEqual(parseInputKeys('\x1b[<0;12;30M\x1b[<0;12;30m'), ['click:12;30'])
	assert.deepEqual(parseInputKeys('\x1b[<64;1;1M'), ['wheel-up'])
})

test('throwaway repo: history filters by author, path and search text', async () => {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'git-lines-filter-'))
	try {
		const g = (args: string[], name = 'Kim') => execFileSync('git', ['-c', `user.name=${name}`, '-c', `user.email=${name.toLowerCase()}@x.com`, ...args], { cwd: dir })
		g(['init', '-q', '-b', 'main'])
		fs.mkdirSync(path.join(dir, 'lib'))
		fs.writeFileSync(path.join(dir, 'lib', 'a.ts'), '1\n'); g(['add', '.']); g(['commit', '-qm', 'kim adds lib'], 'Kim')
		fs.writeFileSync(path.join(dir, 'README.md'), 'r\n'); g(['add', '.']); g(['commit', '-qm', 'lee adds readme'], 'Lee')
		fs.writeFileSync(path.join(dir, 'lib', 'a.ts'), '2\n'); g(['commit', '-qam', 'lee fixes lib'], 'Lee')
		const subjects = async (q: string, filter: object) => {
			const r = await searchCommits(dir, q, false, 50, filter)
			assert.ok(!('error' in r), JSON.stringify(r))
			return 'error' in r ? [] : r.commits.map((c) => c.subject)
		}
		assert.deepEqual(await subjects('', { author: 'lee' }), ['lee fixes lib', 'lee adds readme'])
		assert.deepEqual(await subjects('', { path: 'lib' }), ['lee fixes lib', 'kim adds lib'])
		assert.deepEqual(await subjects('', { author: 'LEE', path: 'lib' }), ['lee fixes lib'], 'AND, case-insensitive')
		assert.deepEqual(await subjects('adds', { author: 'kim' }), ['kim adds lib'], 'search text + filter')
		assert.deepEqual(await subjects('kim', { author: 'lee' }), [], 'author search run does not OR with the filter author')
		assert.deepEqual(await subjects('', { since: '1.day.ago' }), ['lee fixes lib', 'lee adds readme', 'kim adds lib'])
		assert.deepEqual(await subjects('', {}), [], 'no text and no filter: nothing to show')
	} finally {
		fs.rmSync(dir, { recursive: true, force: true })
	}
})

test('commit in the terminal: first button on uncommitted changes, and the confirm screen shows its warnings', () => {
	const entries = buildActionMenu({ item: { kind: 'uncommitted', hash: UNCOMMITTED }, file: null, headBranch: 'dev', remotes: [], refs: { heads: [], remotes: [], tags: [] }, stashes: [], inProgress: null })
	const [first] = buildQuickButtons(entries, { kind: 'uncommitted', hash: UNCOMMITTED })
	assert.equal(first.key, 'c')
	assert.equal(first.entry?.kind === 'prompt' && first.entry.promptKind, 'commit')
	const view = renderConfirmView({ title: 'Commit', command: 'git commit', destructive: false, blockedReason: null, warnings: ['.env looks like a secrets file'] }, 80, 'none').join('\n')
	assert.ok(view.includes('! .env looks like a secrets file'))
})

// The app needs a terminal, so the child's pipes pose as one.
const FAKE_TTY = `data:text/javascript,${encodeURIComponent('process.stdin.isTTY = true; Object.assign(process.stdout, { isTTY: true, columns: 120, rows: 30 })')}`

/** Runs the app on `repo`, sends `keys`, opens a commit with `open` and returns the screen output after that. */
async function openAfterKeys(repo: string, keys: string, open = '\r'): Promise<string> {
	const child = spawn(process.execPath, ['--import', FAKE_TTY, fileURLToPath(new URL('./cli.ts', import.meta.url)), repo, '--graph=text'])
	let out = ''
	child.stdout.on('data', (d: unknown) => { out += String(d) })
	const until = async (text: string) => {
		for (let i = 0; i < 200 && !out.includes(text); i++) await new Promise<void>((r) => { setTimeout(r, 25) })
		assert.ok(out.includes(text), `app never showed "${text}"`)
	}
	try {
		await until('commit-20')
		child.stdin.write(keys)
		await new Promise<void>((r) => { setTimeout(r, 200) })
		out = ''
		child.stdin.write(open)
		await until('Message body')
		return stripAnsi(out)
	} finally {
		child.kill()
	}
}

/** 20 commits, newest first: the top bar is row 1, the column titles row 2, the date row 3 and commit-20 row 4. */
function twentyCommits(): string {
	const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'gitlines-mouse-'))
	const git = (...args: string[]) => execFileSync('git', ['-c', 'user.name=T', '-c', 'user.email=t@example.com', ...args], { cwd: repo })
	git('init', '-q')
	for (let i = 1; i <= 20; i++) git('commit', '-q', '--allow-empty', '-m', `commit-${String(i).padStart(2, '0')}`, '-m', `Message body ${i}.`)
	return repo
}

test('the wheel moves the selected commit, one step per turn, like the arrow keys', async () => {
	const repo = twentyCommits()
	const down = '\x1b[<65;5;5M'
	const up = '\x1b[<64;5;5M'
	const [wheel, arrows, back] = await Promise.all([
		openAfterKeys(repo, down.repeat(3)), openAfterKeys(repo, '\x1b[B'.repeat(3)), openAfterKeys(repo, down.repeat(3) + up.repeat(2))
	])
	fs.rmSync(repo, { recursive: true, force: true })
	assert.match(arrows, /Message body 17\./)
	assert.match(wheel, /Message body 17\./)
	assert.match(back, /Message body 19\./)
})

test('a click selects a commit, a second click opens it, and a click beside the list does nothing', async () => {
	const repo = twentyCommits()
	const click = (row: number) => `\x1b[<0;30;${row}M\x1b[<0;30;${row}m`
	const [selected, opened, header, titles, date, below] = await Promise.all([
		openAfterKeys(repo, click(7)), openAfterKeys(repo, click(7), click(7)),
		openAfterKeys(repo, click(1)), openAfterKeys(repo, click(2)), openAfterKeys(repo, click(3)), openAfterKeys(repo, click(30))
	])
	fs.rmSync(repo, { recursive: true, force: true })
	assert.match(selected, /Message body 17\./)
	assert.match(opened, /Message body 17\./)
	for (const out of [header, titles, date, below]) assert.match(out, /Message body 20\./)
})

test('a file whose name git could read as a pattern is the only one touched, and a rename is undone whole', async () => {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'git-lines-names-'))
	const g = (...args: string[]) => execFileSync('git', args, { cwd: dir }).toString()
	const write = (name: string, text: string) => { fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true }); fs.writeFileSync(path.join(dir, name), text) }
	const read = (name: string) => fs.existsSync(path.join(dir, name)) ? fs.readFileSync(path.join(dir, name), 'utf8') : null
	try {
		g('init', '-q'); g('config', 'user.email', 't@example.com'); g('config', 'user.name', 't')
		write('app/[id]/page', '1\n'); write('app/i/page', '1\n'); write('old', '1\n')
		g('add', '.'); g('commit', '-qm', 'one')

		write('app/[id]/page', 'mine\n'); write('app/i/page', 'mine\n')
		const shown = await fileDiff(dir, { hash: UNCOMMITTED, path: 'app/[id]/page' })
		assert.ok('diff' in shown && !shown.diff.includes('app/i/page'), 'the diff is of that file alone')
		assert.equal((await runAction(dir, { kind: 'stage', path: 'app/[id]/page' })).error, null)
		assert.equal(g('diff', '--cached', '--name-only').trim(), 'app/[id]/page')
		g('add', '.')
		assert.equal((await runAction(dir, { kind: 'unstage', path: 'app/[id]/page' })).error, null)
		assert.equal(g('diff', '--cached', '--name-only').trim(), 'app/i/page')
		assert.equal((await runAction(dir, { kind: 'discardFile', path: 'app/[id]/page', untracked: false })).error, null)
		assert.deepEqual([read('app/[id]/page'), read('app/i/page')], ['1\n', 'mine\n'])

		write('[ab]', 'new'); write('a', 'new'); write('b', 'new')
		assert.equal((await runAction(dir, { kind: 'discardFile', path: '[ab]', untracked: true })).error, null)
		assert.deepEqual([read('[ab]'), read('a'), read('b')], [null, 'new', 'new'])

		g('reset', '-q', '--hard'); g('clean', '-fdq'); g('mv', 'old', 'new')
		assert.equal((await runAction(dir, { kind: 'unstage', path: 'new', oldPath: 'old' })).error, null)
		assert.equal(g('diff', '--cached', '--name-only').trim(), '')
		g('add', '-A')
		assert.equal((await runAction(dir, { kind: 'discardFile', path: 'new', oldPath: 'old', untracked: false })).error, null)
		assert.equal(g('status', '--porcelain'), '')
		assert.deepEqual([read('old'), read('new')], ['1\n', null])
	} finally {
		fs.rmSync(dir, { recursive: true, force: true })
	}
})
