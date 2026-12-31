import fs from 'node:fs'
import { assert, test } from 'orca/testing'
import { DEFAULT_PROTECTED, commands, describe, isDestructive, isProtected, protectionProblem, quickPull, quickPush, validate, type Action } from './core/actions'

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

test('branch, tag, stash, push and pull commands', () => {
	assert.deepEqual(commands({ kind: 'renameBranch', from: 'a', to: 'b' }), [['branch', '-m', 'a', 'b']])
	assert.deepEqual(commands({ kind: 'deleteBranch', name: 'x', force: true }), [['branch', '-D', 'x']])
	assert.deepEqual(commands({ kind: 'deleteRemoteBranch', remote: 'origin', name: 'x' }), [['push', 'origin', '--delete', 'x']])
	assert.deepEqual(commands({ kind: 'push', remote: 'origin', branch: 'fix/a', setUpstream: true, force: true, seen: 'a'.repeat(40) }), [['push', '-u', `--force-with-lease=fix/a:${'a'.repeat(40)}`, 'origin', 'fix/a:fix/a']])
	assert.equal(describe({ kind: 'push', remote: 'origin', branch: 'fix/a', setUpstream: false, force: true, seen: 'a'.repeat(40) }), 'git push --force-with-lease=fix/a:aaaaaaa origin fix/a:fix/a')
	assert.match(validate({ kind: 'push', remote: 'origin', branch: 'fix/a', setUpstream: false, force: true }) ?? '', /not known/)
	assert.deepEqual(commands({ kind: 'pull', mode: 'rebase' }), [['pull', '--rebase', '--no-edit']])
	assert.deepEqual(commands({ kind: 'deleteTag', name: 'v1', remote: 'origin' }), [['tag', '-d', 'v1'], ['push', 'origin', '--delete', 'refs/tags/v1']])
	assert.deepEqual(commands({ kind: 'stashBranch', ref: 'stash@{2}', name: 'from-stash' }), [['stash', 'branch', 'from-stash', 'stash@{2}']])
	assert.equal(describe({ kind: 'stashPop', ref: 'stash@{0}' }), "git stash pop 'stash@{0}'")
})

test('protected branches: default list, globs, and what is blocked', () => {
	assert.ok(isProtected('main', DEFAULT_PROTECTED))
	assert.ok(isProtected('release/1.5.10', DEFAULT_PROTECTED))
	assert.ok(isProtected('app-prod', DEFAULT_PROTECTED))
	assert.ok(!isProtected('fix/APP-1360', DEFAULT_PROTECTED))
	assert.ok(!isProtected('maintenance', DEFAULT_PROTECTED), 'whole-name match only')
	assert.ok(protectionProblem({ kind: 'push', remote: 'origin', branch: 'dev', setUpstream: false, force: true }, DEFAULT_PROTECTED))
	assert.equal(protectionProblem({ kind: 'push', remote: 'origin', branch: 'dev', setUpstream: false, force: false }, DEFAULT_PROTECTED), null, 'a normal push is fine')
	assert.ok(protectionProblem({ kind: 'deleteBranch', name: 'release/2.0', force: false }, DEFAULT_PROTECTED))
	assert.ok(protectionProblem({ kind: 'deleteRemoteBranch', remote: 'origin', name: 'main', }, DEFAULT_PROTECTED))
	assert.equal(protectionProblem({ kind: 'deleteBranch', name: 'fix/x', force: true }, DEFAULT_PROTECTED), null)
})

test('new actions validate names, remotes and stash refs', () => {
	assert.equal(validate({ kind: 'push', remote: '--mirror', branch: 'x', setUpstream: false, force: false }), 'Choose a remote.')
	assert.equal(validate({ kind: 'renameBranch', from: 'a', to: 'has space' }), 'Enter a valid name.')
	assert.equal(validate({ kind: 'stashDrop', ref: 'HEAD' }), 'Invalid stash.')
	assert.ok(isDestructive({ kind: 'stashDrop', ref: 'stash@{0}' }))
	assert.ok(isDestructive({ kind: 'push', remote: 'origin', branch: 'x', setUpstream: false, force: true }))
	assert.ok(!isDestructive({ kind: 'push', remote: 'origin', branch: 'x', setUpstream: false, force: false }))
})

test('one-click pull and push only in the safe, plain cases', () => {
	const head = (o: Partial<{ branch: string | null; upstream: string | null; ahead: number; behind: number }>) => ({ branch: 'feature/x', upstream: 'origin/feature/x', ahead: 0, behind: 0, ...o })
	assert.deepEqual(quickPull(head({ behind: 2 })), { kind: 'pull', mode: 'ff-only' })
	assert.equal(quickPull(head({ behind: 2, ahead: 1 })), null, 'diverged: ask how to pull')
	assert.equal(quickPull(head({ upstream: null })), null)
	assert.equal(quickPull(head({ branch: null })), null, 'detached HEAD')
	assert.deepEqual(quickPush(head({ ahead: 3 }), DEFAULT_PROTECTED), { kind: 'push', remote: 'origin', branch: 'feature/x', setUpstream: false, force: false })
	assert.equal(quickPush(head({ ahead: 3, behind: 1 }), DEFAULT_PROTECTED), null, 'behind: would be rejected')
	assert.equal(quickPush(head({ ahead: 0 }), DEFAULT_PROTECTED), null, 'nothing to push')
	assert.equal(quickPush(head({ ahead: 1, upstream: null }), DEFAULT_PROTECTED), null, 'first push sets the upstream: ask')
	assert.equal(quickPush(head({ ahead: 1, branch: 'dev', upstream: 'origin/dev' }), DEFAULT_PROTECTED), null, 'protected branch: ask')
	assert.equal(quickPush(head({ ahead: 1, upstream: 'origin/other-name' }), DEFAULT_PROTECTED), null, 'upstream with another name: ask')
})

test('shared -dev branches cannot be deleted, renamed or force-pushed; a normal push still works', () => {
	const blocked = (a: Action) => protectionProblem(a, DEFAULT_PROTECTED) !== null
	assert.ok(blocked({ kind: 'deleteRemoteBranch', remote: 'origin', name: 'app-dev' }))
	assert.ok(blocked({ kind: 'push', remote: 'origin', branch: 'app-dev', force: true } as Action))
	assert.ok(!blocked({ kind: 'push', remote: 'origin', branch: 'app-dev', force: false } as Action))
	assert.ok(!blocked({ kind: 'deleteRemoteBranch', remote: 'origin', name: 'fix/dev-login' }))
})

test('the panel setting starts with the same protected branches as the code', () => {
	const manifest = JSON.parse(fs.readFileSync('orca-plugin.json', 'utf8'))
	assert.ok(JSON.stringify(manifest).includes(JSON.stringify(DEFAULT_PROTECTED.join(', '))))
})

test('file actions name exactly the files they mean', () => {
	assert.deepEqual(commands({ kind: 'discardFile', path: 'app/[id]/page.tsx', untracked: false }), [['--literal-pathspecs', 'restore', '--source=HEAD', '--staged', '--worktree', '--', 'app/[id]/page.tsx']])
	assert.deepEqual(commands({ kind: 'discardFile', path: 'what?.txt', untracked: true }), [['--literal-pathspecs', 'clean', '-f', '--', 'what?.txt']])
	assert.deepEqual(commands({ kind: 'stage', path: 'a*.ts' }), [['--literal-pathspecs', 'add', '--', 'a*.ts']])
	assert.deepEqual(commands({ kind: 'stage', path: 'src/a.ts' }), [['add', '--', 'src/a.ts']])
	assert.equal(describe({ kind: 'discardFile', path: 'new.ts', oldPath: 'old.ts', untracked: false }), 'git restore --source=HEAD --staged --worktree -- old.ts new.ts')
	assert.deepEqual(commands({ kind: 'unstage', path: 'new.ts', oldPath: 'old.ts' }), [['restore', '--staged', '--', 'old.ts', 'new.ts']])
	assert.equal(validate({ kind: 'discardFile', path: 'new.ts', oldPath: '../old.ts', untracked: false }), 'Invalid file path.')
})
