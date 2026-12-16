// Every git action the panel can run, as data. The panel shows `describe(action)` in its
// confirmation dialog and the worker runs `commands(action)`: one source, so what the
// person confirms is exactly what runs. Pure and unit-tested.

export type ResetMode = 'soft' | 'mixed' | 'hard'
export type InProgress = 'merge' | 'rebase' | 'cherry-pick' | 'revert'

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
	| { kind: 'discardFile'; path: string; untracked: boolean }
	| { kind: 'stage'; path: string }
	| { kind: 'unstage'; path: string }
	| { kind: 'abort'; op: InProgress }

/** Actions that throw work away; the panel asks before each and styles the button red. */
export function isDestructive(a: Action): boolean {
	switch (a.kind) {
		case 'reset': return a.mode === 'hard'
		case 'discardAll': case 'clean': case 'discardFile': return true
		default: return false
	}
}

const HASH = /^[0-9a-f]{4,64}$/i

/** Problems with the action's own fields, before git sees it; null when fine. */
export function validate(a: Action): string | null {
	if ('hash' in a && !HASH.test(a.hash)) return 'Invalid commit.'
	if ('ref' in a && (!a.ref || a.ref.startsWith('-'))) return 'Invalid branch or commit.'
	if ('path' in a && (!a.path || a.path.startsWith('/') || a.path.split('/').includes('..'))) return 'Invalid file path.'
	if (a.kind === 'createTag' && (!a.name || a.name.startsWith('-'))) return 'Enter a tag name.'
	return null
}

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
		case 'discardFile': return a.untracked ? [['clean', '-f', '--', a.path]] : [['restore', '--source=HEAD', '--staged', '--worktree', '--', a.path]]
		case 'stage': return [['add', '--', a.path]]
		case 'unstage': return [['restore', '--staged', '--', a.path]]
		case 'abort': return [[a.op, '--abort']]
	}
}

const quote = (arg: string) => (/^[\w@%+=:,./-]+$/.test(arg) ? arg : `'${arg.replace(/'/g, `'\\''`)}'`)

/** The commands as the person would type them, e.g. `git reset --hard 5e18545`. */
export function describe(a: Action): string {
	return commands(a).map((args) => ['git', ...args.map((x) => (HASH.test(x) && x.length > 12 ? x.slice(0, 7) : x)).map(quote)].join(' ')).join(' && ')
}
