// Every git action the panel can run, as data. The panel shows `describe(action)` in its
// confirmation dialog and the worker runs `commands(action)`: one source, so what the
// person confirms is exactly what runs. Pure and unit-tested.

export type ResetMode = 'soft' | 'mixed' | 'hard'
export type InProgress = 'merge' | 'rebase' | 'cherry-pick' | 'revert'
export type PullMode = 'merge' | 'rebase' | 'ff-only'

/** Branches teams keep safe by default: no force push, no delete, no rename from the panel. */
export const DEFAULT_PROTECTED = ['main', 'master', 'dev', 'develop', 'release/*', 'hotfix/*', '*-dev', '*-prod']

/** Glob match where `*` stands for any characters (including `/`). */
export function isProtected(branch: string, patterns: readonly string[]): boolean {
	return patterns.some((p) => {
		const re = new RegExp(`^${p.trim().replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*')}$`)
		return p.trim() !== '' && re.test(branch)
	})
}

type Head = { branch: string | null; upstream: string | null; ahead: number; behind: number }

/** The pull a single click may run without asking: fast-forward only, and only when there is nothing to push. */
export function quickPull(head: Head): Action | null {
	return head.branch && head.upstream && head.ahead === 0 ? { kind: 'pull', mode: 'ff-only' } : null
}

/** What a force push may replace: only the commit someone has seen, not one that a fetch brought in since. */
export const seenOn = (remotes: readonly { name: string; hash: string }[], remote: string, branch: string): string => remotes.find((r) => r.name === `${remote}/${branch}`)?.hash ?? ''

/** Where a question about a pull starts: with commits on both sides a fast-forward can only fail. */
export const firstPullMode = (head: { ahead: number; behind: number }): PullMode => (head.ahead > 0 && head.behind > 0 ? 'merge' : 'ff-only')

/** Whether git failed only because something else held its lock at that moment. */
export const isLocked = (err: string): boolean => /cannot lock ref|unable to create '.*\.lock'|another git process/i.test(err)

/** The push a single click may run without asking: new commits to a same-named upstream, never a protected branch. */
export function quickPush(head: Head, patterns: readonly string[]): Action | null {
	const { branch, upstream } = head
	if (!branch || !upstream || head.ahead === 0 || head.behind > 0 || isProtected(branch, patterns)) return null
	const slash = upstream.indexOf('/')
	if (slash < 1 || upstream.slice(slash + 1) !== branch) return null
	return { kind: 'push', remote: upstream.slice(0, slash), branch, setUpstream: false, force: false }
}

/** Why this action would harm a protected branch, or null. */
export function protectionProblem(a: Action, patterns: readonly string[]): string | null {
	const guard = (b: string, what: string) => (isProtected(b, patterns) ? `${b} is a protected branch: ${what} is blocked. Change the list in Settings → Git Lines.` : null)
	switch (a.kind) {
		case 'deleteBranch': return guard(a.name, 'deleting it')
		case 'deleteRemoteBranch': return guard(a.name, 'deleting it on the remote')
		case 'renameBranch': return guard(a.from, 'renaming it')
		case 'push': return a.force ? guard(a.branch, 'force push') : null
		default: return null
	}
}

export type Action =
	| { kind: 'checkoutCommit'; hash: string }
	| { kind: 'createTag'; name: string; hash: string; message: string }
	| { kind: 'cherryPick'; hash: string; merge: boolean }
	| { kind: 'revert'; hash: string; merge: boolean }
	| { kind: 'reset'; hash: string; mode: ResetMode }
	| { kind: 'merge'; ref: string; noFastForward: boolean }
	| { kind: 'rebase'; ref: string }
	| { kind: 'stash'; message: string; untracked: boolean }
	| { kind: 'discardAll'; clean: boolean }
	| { kind: 'clean' }
	/** `oldPath` is the name before a staged rename: undoing only the new name leaves the old one deleted. */
	| { kind: 'discardFile'; path: string; oldPath?: string; untracked: boolean }
	| { kind: 'stage'; path: string }
	| { kind: 'unstage'; path: string; oldPath?: string }
	| { kind: 'abort'; op: InProgress }
	| { kind: 'renameBranch'; from: string; to: string }
	| { kind: 'deleteBranch'; name: string; force: boolean }
	| { kind: 'deleteRemoteBranch'; remote: string; name: string }
	/** `seen`: where the remote branch was when a force push was chosen, or '' without one. */
	| { kind: 'push'; remote: string; branch: string; setUpstream: boolean; force: boolean; seen?: string }
	| { kind: 'pull'; mode: PullMode }
	| { kind: 'pushTag'; remote: string; name: string }
	| { kind: 'deleteTag'; name: string; remote: string | null }
	| { kind: 'stashApply'; ref: string; index: boolean }
	| { kind: 'stashPop'; ref: string }
	| { kind: 'stashDrop'; ref: string }
	| { kind: 'stashBranch'; ref: string; name: string }

/** Actions that throw work away; the panel asks before each and styles the button red. */
export function isDestructive(a: Action): boolean {
	switch (a.kind) {
		case 'reset': return a.mode === 'hard'
		case 'discardAll': case 'clean': case 'discardFile': case 'deleteRemoteBranch': case 'deleteTag': case 'stashDrop': return true
		case 'deleteBranch': return a.force
		case 'push': return a.force
		default: return false
	}
}

const HASH = /^[0-9a-f]{4,64}$/i

/** Problems with the action's own fields, before git sees it; null when fine. */
export function validate(a: Action): string | null {
	if ('hash' in a && !HASH.test(a.hash)) return 'Invalid commit.'
	if ('ref' in a && (!a.ref || a.ref.startsWith('-'))) return 'Invalid branch or commit.'
	if ('path' in a && [a.path, ...('oldPath' in a && a.oldPath !== undefined ? [a.oldPath] : [])].some((p) => !p || p.startsWith('/') || p.split('/').includes('..'))) return 'Invalid file path.'
	if (a.kind === 'createTag' && (!a.name || a.name.startsWith('-'))) return 'Enter a tag name.'
	const names: string[] = []
	if (a.kind === 'renameBranch') names.push(a.from, a.to)
	if (a.kind === 'deleteBranch' || a.kind === 'pushTag' || a.kind === 'deleteTag' || a.kind === 'deleteRemoteBranch') names.push(a.name)
	if (a.kind === 'stashBranch') names.push(a.name)
	if (a.kind === 'push') names.push(a.branch)
	if (names.some((n) => !n || n.startsWith('-') || /\s/.test(n))) return 'Enter a valid name.'
	const remote = 'remote' in a ? a.remote : null
	if (remote !== null && remote !== undefined && (!remote || remote.startsWith('-') || /\s/.test(remote))) return 'Choose a remote.'
	if (a.kind === 'push' && a.force && (a.seen === undefined || (a.seen !== '' && !HASH.test(a.seen)))) return 'Open the force push again: what it may replace is not known.'
	if ('ref' in a && a.kind.startsWith('stash') && !/^stash@\{\d+\}$/.test(a.ref)) return 'Invalid stash.'
	return null
}

/** Arguments for a git command on exactly these files. Git reads `[id]`, `*` or `?` in a path as a pattern, which reaches other files too. */
export const onPaths = (args: string[], paths: string[]): string[] =>
	[...(paths.some((p) => /[*?[\]\\]|^:/.test(p)) ? ['--literal-pathspecs'] : []), ...args, '--', ...paths]

const bothNames = (a: { path: string; oldPath?: string }) => (a.oldPath ? [a.oldPath, a.path] : [a.path])

/** The git argument lists to run, in order. */
export function commands(a: Action): string[][] {
	switch (a.kind) {
		case 'checkoutCommit': return [['checkout', '--detach', a.hash]]
		case 'createTag': return [a.message.trim() ? ['tag', '-a', a.name, '-m', a.message.trim(), a.hash] : ['tag', a.name, a.hash]]
		case 'cherryPick': return [['cherry-pick', ...(a.merge ? ['-m', '1'] : []), a.hash]]
		case 'revert': return [['revert', '--no-edit', ...(a.merge ? ['-m', '1'] : []), a.hash]]
		case 'reset': return [['reset', `--${a.mode}`, a.hash]]
		case 'merge': return [['merge', '--no-edit', ...(a.noFastForward ? ['--no-ff'] : []), a.ref]]
		case 'rebase': return [['rebase', a.ref]]
		case 'stash': return [['stash', 'push', ...(a.untracked ? ['--include-untracked'] : []), ...(a.message.trim() ? ['-m', a.message.trim()] : [])]]
		case 'discardAll': return [['reset', '--hard', 'HEAD'], ...(a.clean ? [['clean', '-fd']] : [])]
		case 'clean': return [['clean', '-fd']]
		case 'discardFile': return [a.untracked ? onPaths(['clean', '-f'], [a.path]) : onPaths(['restore', '--source=HEAD', '--staged', '--worktree'], bothNames(a))]
		case 'stage': return [onPaths(['add'], [a.path])]
		case 'unstage': return [onPaths(['restore', '--staged'], bothNames(a))]
		case 'abort': return [[a.op, '--abort']]
		case 'renameBranch': return [['branch', '-m', a.from, a.to]]
		case 'deleteBranch': return [['branch', a.force ? '-D' : '-d', a.name]]
		case 'deleteRemoteBranch': return [['push', a.remote, '--delete', a.name]]
		case 'push': return [['push', ...(a.setUpstream ? ['-u'] : []), ...(a.force ? [`--force-with-lease=${a.branch}:${a.seen ?? ''}`] : []), a.remote, `${a.branch}:${a.branch}`]]
		case 'pull': return [['pull', a.mode === 'rebase' ? '--rebase' : a.mode === 'ff-only' ? '--ff-only' : '--no-rebase', '--no-edit']]
		case 'pushTag': return [['push', a.remote, `refs/tags/${a.name}`]]
		case 'deleteTag': return [['tag', '-d', a.name], ...(a.remote ? [['push', a.remote, '--delete', `refs/tags/${a.name}`]] : [])]
		case 'stashApply': return [['stash', 'apply', ...(a.index ? ['--index'] : []), a.ref]]
		case 'stashPop': return [['stash', 'pop', a.ref]]
		case 'stashDrop': return [['stash', 'drop', a.ref]]
		case 'stashBranch': return [['stash', 'branch', a.name, a.ref]]
	}
}

const quote = (arg: string) => (/^[\w@%+=:,./-]+$/.test(arg) ? arg : `'${arg.replace(/'/g, `'\\''`)}'`)

/** The commands as the person would type them, e.g. `git reset --hard 5e18545`. */
export function describe(a: Action): string {
	return commands(a).map((args) => ['git', ...args.map((x) => (HASH.test(x) && x.length > 12 ? x.slice(0, 7) : x.replace(/^(--force-with-lease=.*:[0-9a-f]{7})[0-9a-f]+$/, '$1'))).map(quote)].join(' ')).join(' && ')
}
