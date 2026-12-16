import { assert, test } from 'orca/testing'
import { commands, describe, isDestructive, validate, type Action } from './actions'

const H = '5e18545968aa00112233445566778899aabbccdd'

test('each action maps to the git commands people expect', () => {
	assert.deepEqual(commands({ kind: 'reset', hash: H, mode: 'hard' }), [['reset', '--hard', H]])
	assert.deepEqual(commands({ kind: 'revert', hash: H, merge: true }), [['revert', '--no-edit', '-m', '1', H]])
	assert.deepEqual(commands({ kind: 'cherryPick', hash: H, merge: false }), [['cherry-pick', H]])
	assert.deepEqual(commands({ kind: 'merge', ref: 'feature/x', noFastForward: true }), [['merge', '--no-edit', '--no-ff', 'feature/x']])
	assert.deepEqual(commands({ kind: 'discardAll', clean: true }), [['reset', '--hard', 'HEAD'], ['clean', '-fd']])
	assert.deepEqual(commands({ kind: 'discardFile', path: 'a b.txt', untracked: true }), [['clean', '-f', '--', 'a b.txt']])
	assert.deepEqual(commands({ kind: 'stash', message: ' wip ', untracked: true }), [['stash', 'push', '--include-untracked', '-m', 'wip']])
	assert.deepEqual(commands({ kind: 'createTag', name: 'v1', hash: H, message: '' }), [['tag', 'v1', H]])
	assert.deepEqual(commands({ kind: 'abort', op: 'cherry-pick' }), [['cherry-pick', '--abort']])
})

test('describe shows the command as typed, with short hashes and quoting', () => {
	assert.equal(describe({ kind: 'reset', hash: H, mode: 'hard' }), 'git reset --hard 5e18545')
	assert.equal(describe({ kind: 'discardAll', clean: true }), 'git reset --hard HEAD && git clean -fd')
	assert.equal(describe({ kind: 'stash', message: "it's wip", untracked: false }), `git stash push -m 'it'\\''s wip'`)
	assert.equal(describe({ kind: 'discardFile', path: 'lib/a b.dart', untracked: false }), "git restore --source=HEAD --staged --worktree -- 'lib/a b.dart'")
})

test('only work-destroying actions are destructive', () => {
	const yes: Action[] = [{ kind: 'reset', hash: H, mode: 'hard' }, { kind: 'discardAll', clean: false }, { kind: 'clean' }, { kind: 'discardFile', path: 'a', untracked: false }]
	const no: Action[] = [{ kind: 'reset', hash: H, mode: 'mixed' }, { kind: 'revert', hash: H, merge: false }, { kind: 'stash', message: '', untracked: true }]
	assert.ok(yes.every(isDestructive))
	assert.ok(!no.some(isDestructive))
})

test('validation refuses bad hashes, option-like refs and paths outside the repo', () => {
	assert.equal(validate({ kind: 'reset', hash: 'HEAD; rm -rf', mode: 'hard' }), 'Invalid commit.')
	assert.equal(validate({ kind: 'merge', ref: '--strategy=ours', noFastForward: false }), 'Invalid branch or commit.')
	assert.equal(validate({ kind: 'discardFile', path: '../outside.txt', untracked: true }), 'Invalid file path.')
	assert.equal(validate({ kind: 'discardFile', path: '/etc/hosts', untracked: true }), 'Invalid file path.')
	assert.equal(validate({ kind: 'reset', hash: H, mode: 'soft' }), null)
})
