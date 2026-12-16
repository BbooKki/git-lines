import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { UNCOMMITTED } from '../src/core/git.ts'
import { createBranch, loadRepo, runAction } from '../src/core/runner.ts'
import { buildActionMenu } from './actions_menu.ts'
import { stripAnsi } from './ansi.ts'
import { renderActionMenuView, renderConfirmView, renderInputPromptView } from './render.ts'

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
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'git-lanes-tui-'))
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
