// Context-aware action menu items for the Git Lines TUI.
import { seenOn,
	DEFAULT_PROTECTED, describe, isDestructive, protectionProblem,
	type Action, type InProgress
} from '../src/core/actions.ts'
import { pullsAt, type PullList } from '../src/core/prs.ts'
import { CHECK_GLYPH, rowChecks, type ChecksByCommit } from '../src/core/checks.ts'
import { renamedFrom, type FileChange, type RefInfo, type StashEntry } from '../src/core/git.ts'
import type { ListItem } from './render.ts'

export type MenuEntry =
	| {
		kind: 'action'
		label: string
		group: string
		action: Action
		destructive: boolean
		blocked: string | null
		command: string
	}
	| {
		kind: 'prompt'
		label: string
		group: string
		promptKind: 'createBranch' | 'createTag' | 'renameBranch' | 'stash' | 'stashBranch' | 'commit'
		defaultValue?: string
		ref?: string
		hash?: string
		destructive: boolean
		blocked: string | null
	}
	| {
		kind: 'checkoutRef'
		label: string
		group: string
		ref: string
		remote: boolean
		command: string
		destructive: false
		blocked: null
	}
	| {
		kind: 'openUrl'
		label: string
		group: string
		url: string
		command: string
		destructive: false
		blocked: null
	}
	| {
		kind: 'fetchAll'
		label: string
		group: string
		command: 'git fetch --all --prune'
		destructive: false
		blocked: null
	}

export interface ActionMenuContext {
	item: ListItem | null
	file: FileChange | null
	headBranch: string | null
	remotes: string[]
	refs: RefInfo
	stashes: StashEntry[]
	inProgress: InProgress | null
	protectedPatterns?: readonly string[]
	checks?: ChecksByCommit
	pulls?: PullList | null
}

function actionEntry(
	group: string,
	label: string,
	action: Action,
	patterns: readonly string[]
): MenuEntry {
	return {
		kind: 'action',
		group,
		label,
		action,
		destructive: isDestructive(action),
		blocked: protectionProblem(action, patterns),
		command: describe(action)
	}
}

export function buildActionMenu(ctx: ActionMenuContext): MenuEntry[] {
	const patterns = ctx.protectedPatterns ?? DEFAULT_PROTECTED
	const entries: MenuEntry[] = []
	const primaryRemote = ctx.remotes[0] ?? 'origin'

	// File-level actions (when opened from Details on an uncommitted file)
	if (ctx.item?.kind === 'uncommitted' && ctx.file) {
		const f = ctx.file
		if (f.unstaged || f.status === 'U') {
			entries.push(actionEntry('File', `Stage ${f.path}`, { kind: 'stage', path: f.path }, patterns))
		}
		if (f.staged) {
			entries.push(actionEntry('File', `Unstage ${f.path}`, { kind: 'unstage', path: f.path, ...renamedFrom(f) }, patterns))
		}
		entries.push(actionEntry('File', `Discard changes in ${f.path}`, { kind: 'discardFile', path: f.path, ...renamedFrom(f), untracked: f.status === 'U' }, patterns))
	}

	// Working tree actions (when on Uncommitted row)
	if (ctx.item?.kind === 'uncommitted') {
		entries.push({
			kind: 'prompt',
			group: 'Working Tree',
			label: 'Commit…',
			promptKind: 'commit',
			destructive: false,
			blocked: null
		})
		entries.push({
			kind: 'prompt',
			group: 'Working Tree',
			label: 'Stash changes…',
			promptKind: 'stash',
			destructive: false,
			blocked: null
		})
		entries.push(actionEntry('Working Tree', 'Discard all tracked changes (reset --hard HEAD)', { kind: 'discardAll', clean: false }, patterns))
		entries.push(actionEntry('Working Tree', 'Discard all + clean untracked files (-fd)', { kind: 'discardAll', clean: true }, patterns))
		entries.push(actionEntry('Working Tree', 'Clean untracked files (-fd)', { kind: 'clean' }, patterns))
	}

	// Commit / branch / tag / stash actions
	if (ctx.item?.kind === 'commit' && ctx.item.commit) {
		const c = ctx.item.commit
		const short = c.hash.slice(0, 7)
		const isMerge = c.parents.length > 1
		const locals = ctx.refs.heads.filter((h) => h.hash === c.hash).map((h) => h.name)
		const remotes = ctx.refs.remotes.filter((r) => r.hash === c.hash).map((r) => r.name)
		const tags = ctx.refs.tags.filter((t) => t.hash === c.hash).map((t) => t.name)

		for (const b of locals) {
			if (b !== ctx.headBranch) {
				entries.push({
					kind: 'checkoutRef',
					group: 'Branch',
					label: `Checkout ${b}`,
					ref: b,
					remote: false,
					command: `git checkout ${b} --`,
					destructive: false,
					blocked: null
				})
			}
			const renameProbe: Action = { kind: 'renameBranch', from: b, to: `${b}-renamed` }
			entries.push({
				kind: 'prompt',
				group: 'Branch',
				label: `Rename branch ${b}…`,
				promptKind: 'renameBranch',
				ref: b,
				defaultValue: b,
				destructive: false,
				blocked: protectionProblem(renameProbe, patterns)
			})
			entries.push(actionEntry('Branch', `Delete branch ${b} (-d)`, { kind: 'deleteBranch', name: b, force: false }, patterns))
			entries.push(actionEntry('Branch', `Force delete branch ${b} (-D)`, { kind: 'deleteBranch', name: b, force: true }, patterns))
			if (b !== ctx.headBranch) {
				entries.push(actionEntry('Branch', `Merge ${b} into HEAD`, { kind: 'merge', ref: b, noFastForward: false }, patterns))
				entries.push(actionEntry('Branch', `Rebase HEAD onto ${b}`, { kind: 'rebase', ref: b }, patterns))
			}
		}

		for (const r of remotes) {
			const slash = r.indexOf('/')
			const remoteName = slash === -1 ? primaryRemote : r.slice(0, slash)
			const branchName = slash === -1 ? r : r.slice(slash + 1)
			entries.push({
				kind: 'checkoutRef',
				group: 'Remote',
				label: `Checkout ${r} (track locally)`,
				ref: r,
				remote: true,
				command: `git checkout -b ${branchName} --track refs/remotes/${r}`,
				destructive: false,
				blocked: null
			})
			entries.push(actionEntry('Remote', `Delete remote branch ${r}`, { kind: 'deleteRemoteBranch', remote: remoteName, name: branchName }, patterns))
		}

		for (const t of tags) {
			entries.push(actionEntry('Tag', `Push tag ${t} to ${primaryRemote}`, { kind: 'pushTag', remote: primaryRemote, name: t }, patterns))
			entries.push(actionEntry('Tag', `Delete local tag ${t}`, { kind: 'deleteTag', name: t, remote: null }, patterns))
			entries.push(actionEntry('Tag', `Delete tag ${t} (local + ${primaryRemote})`, { kind: 'deleteTag', name: t, remote: primaryRemote }, patterns))
		}

		if (ctx.item.stash) {
			const s = ctx.item.stash
			entries.push(actionEntry('Stash', `Apply ${s.ref}`, { kind: 'stashApply', ref: s.ref, index: false }, patterns))
			entries.push(actionEntry('Stash', `Pop ${s.ref}`, { kind: 'stashPop', ref: s.ref }, patterns))
			entries.push({
				kind: 'prompt',
				group: 'Stash',
				label: `Create branch from ${s.ref}…`,
				promptKind: 'stashBranch',
				ref: s.ref,
				destructive: false,
				blocked: null
			})
			entries.push(actionEntry('Stash', `Drop ${s.ref}`, { kind: 'stashDrop', ref: s.ref }, patterns))
		}

		entries.push({
			kind: 'prompt',
			group: 'Commit',
			label: `Create branch at ${short}…`,
			promptKind: 'createBranch',
			hash: c.hash,
			destructive: false,
			blocked: null
		})
		entries.push({
			kind: 'prompt',
			group: 'Commit',
			label: `Create tag at ${short}…`,
			promptKind: 'createTag',
			hash: c.hash,
			destructive: false,
			blocked: null
		})
		entries.push(actionEntry('Commit', `Checkout ${short} (detached HEAD)`, { kind: 'checkoutCommit', hash: c.hash }, patterns))
		entries.push(actionEntry('Commit', `Cherry-pick ${short}`, { kind: 'cherryPick', hash: c.hash, merge: isMerge }, patterns))
		entries.push(actionEntry('Commit', `Revert ${short}`, { kind: 'revert', hash: c.hash, merge: isMerge }, patterns))
		entries.push(actionEntry('Commit', `Reset HEAD to ${short} (soft)`, { kind: 'reset', hash: c.hash, mode: 'soft' }, patterns))
		entries.push(actionEntry('Commit', `Reset HEAD to ${short} (mixed)`, { kind: 'reset', hash: c.hash, mode: 'mixed' }, patterns))
		entries.push(actionEntry('Commit', `Reset HEAD to ${short} (hard)`, { kind: 'reset', hash: c.hash, mode: 'hard' }, patterns))
	}

	if (ctx.item?.kind === 'commit') {
		for (const p of pullsAt(ctx.pulls ?? null, ctx.item.hash)) {
			if (p.url) entries.push({ kind: 'openUrl', group: 'Pull request', label: `Open PR #${p.number} on GitHub`, url: p.url, command: p.url, destructive: false, blocked: null })
		}
		for (const check of (ctx.checks && ctx.item.commit ? rowChecks(ctx.item.commit, ctx.checks)?.checks : null) ?? []) {
			if (check.url) entries.push({ kind: 'openUrl', group: 'Checks', label: `Open ${CHECK_GLYPH[check.state]} ${check.name}`, url: check.url, command: check.url, destructive: false, blocked: null })
		}
	}

	// Repo-level actions
	if (ctx.inProgress) {
		entries.push(actionEntry('Repository', `Abort ${ctx.inProgress} in progress`, { kind: 'abort', op: ctx.inProgress }, patterns))
	}
	entries.push({
		kind: 'fetchAll',
		group: 'Repository',
		label: 'Fetch all remotes (--prune)',
		command: 'git fetch --all --prune',
		destructive: false,
		blocked: null
	})
	entries.push(actionEntry('Repository', 'Pull (merge)', { kind: 'pull', mode: 'merge' }, patterns))
	entries.push(actionEntry('Repository', 'Pull (rebase)', { kind: 'pull', mode: 'rebase' }, patterns))
	entries.push(actionEntry('Repository', 'Pull (fast-forward only)', { kind: 'pull', mode: 'ff-only' }, patterns))
	if (ctx.headBranch) {
		entries.push(actionEntry('Repository', `Push ${ctx.headBranch} to ${primaryRemote}`, { kind: 'push', remote: primaryRemote, branch: ctx.headBranch, setUpstream: true, force: false }, patterns))
		entries.push(actionEntry('Repository', `Force push ${ctx.headBranch} (--force-with-lease)`, { kind: 'push', remote: primaryRemote, branch: ctx.headBranch, setUpstream: false, force: true, seen: seenOn(ctx.refs.remotes, primaryRemote, ctx.headBranch) }, patterns))
	}

	return entries
}

/** A visible button in the details view: one key (or a click) instead of opening the full menu. */
export interface QuickButton {
	key: string
	label: string
	/** The menu entry it runs; null means "More…" (open the full actions menu). */
	entry: MenuEntry | null
	/** Open the full menu with this entry selected instead of running it (for choices like reset mode). */
	openMenu?: boolean
}

function actionOf(e: MenuEntry): Action | null {
	return e.kind === 'action' ? e.action : null
}

/**
 * The few most-used actions for the selected item, picked from the full menu so they share its commands,
 * protection checks and confirm screen. Order is the order shown.
 */
export function buildQuickButtons(entries: readonly MenuEntry[], item: ListItem | null): QuickButton[] {
	const buttons: QuickButton[] = []
	const add = (key: string, label: string, entry: MenuEntry | undefined, openMenu = false) => {
		if (entry) buttons.push({ key, label, entry, ...(openMenu ? { openMenu } : {}) })
	}
	const byAction = (kind: Action['kind'], pred: (a: Action) => boolean = () => true) =>
		entries.find((e) => { const a = actionOf(e); return a !== null && a.kind === kind && pred(a) })
	const byPrompt = (kind: Extract<MenuEntry, { kind: 'prompt' }>['promptKind']) =>
		entries.find((e) => e.kind === 'prompt' && e.promptKind === kind)

	if (item?.kind === 'uncommitted') {
		add('c', 'Commit…', byPrompt('commit'))
		add('s', 'Stage', byAction('stage'))
		add('u', 'Unstage', byAction('unstage'))
		add('x', 'Discard file', byAction('discardFile'))
		add('S', 'Stash all…', byPrompt('stash'))
		add('X', 'Discard all', byAction('discardAll', (a) => a.kind === 'discardAll' && !a.clean))
	} else if (item?.kind === 'commit' && item.stash) {
		add('A', 'Apply', byAction('stashApply'))
		add('P', 'Pop', byAction('stashPop'))
		add('b', 'Branch…', byPrompt('stashBranch'))
		add('D', 'Drop', byAction('stashDrop'))
	} else if (item?.kind === 'commit') {
		const branchCheckout = entries.find((e) => e.kind === 'checkoutRef' && !e.remote)
		if (branchCheckout && branchCheckout.kind === 'checkoutRef') add('c', `Checkout ${branchCheckout.ref}`, branchCheckout)
		else add('c', 'Checkout', byAction('checkoutCommit'))
		add('b', 'Branch…', byPrompt('createBranch'))
		add('t', 'Tag…', byPrompt('createTag'))
		add('p', 'Cherry-pick', byAction('cherryPick'))
		add('v', 'Revert', byAction('revert'))
		add('x', 'Reset…', byAction('reset', (a) => a.kind === 'reset' && a.mode === 'soft'), true)
	}
	buttons.push({ key: 'a', label: 'More…', entry: null })
	return buttons
}
