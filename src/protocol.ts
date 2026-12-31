// The panel <-> worker contract, read by src/panel.ts and src/worker.ts.
import type { CommitInfo, FileChange, HistoryFilter, LogCommit, RefInfo, StashEntry } from './core/git'
import type { Action, InProgress } from './core/actions'
import type { CommitRisk } from './core/commit_check'
import type { ChecksByCommit, Run } from './core/checks'
import type { PullList } from './core/prs'
// Re-exported from a module with no Node imports: the panel (a browser frame) imports this file.
export { UNCOMMITTED } from './core/git'

export interface RepoEntry {
	path: string
	label: string
}

export interface LoadInput {
	repo: string
	branches: string[]
	remotes: boolean
	max: number
	skip: number
}

export interface LoadOutput {
	commits: LogCommit[]
	refs: RefInfo
	head: { hash: string | null; branch: string | null; upstream: string | null; ahead: number; behind: number }
	remotes: string[]
	stashes: StashEntry[]
	/** Protected branch patterns from the plugin's settings. */
	protected: string[]
	/** Number of changed files in the working tree; 0 when clean. */
	uncommitted: number
	/** How many of the uncommitted files are untracked (new files git does not know yet). */
	untracked: number
	/** True when more commits exist past this page. */
	more: boolean
	/** A merge, rebase, cherry-pick or revert waiting to be finished or aborted. */
	inProgress: InProgress | null
	/** Has a remote on github.com. */
	github: boolean
}

export interface DetailsOutput {
	info: CommitInfo | null
	files: FileChange[]
	/** Uncommitted changes only: what to point out before committing them. */
	risks?: CommitRisk[]
}

/** Every action answers null on success or an error message. */
export type ActionResult = { error: string | null }

declare module 'orca' {
	interface PluginRequests {
		'lanes.repos': { output: { repos: RepoEntry[]; selected: string | null } }
		'lanes.select': { input: { repo: string }; output: ActionResult }
		/** Keeps the watcher on; `started` means it had stopped (Orca reaps idle workers), so changes may be missed. */
		'lanes.watch': { input: { repo: string }; output: { started: boolean } }
		'lanes.load': { input: LoadInput; output: LoadOutput | { error: string } }
		'lanes.search': { input: { repo: string; query: string; remotes: boolean; max: number; filter?: HistoryFilter }; output: { commits: LogCommit[]; truncated: boolean } | { error: string } }
		'lanes.details': { input: { repo: string; hash: string }; output: DetailsOutput | { error: string } }
		'lanes.openDiff': { input: { repo: string; path: string; status: string }; output: ActionResult }
		'lanes.checkout': { input: { repo: string; ref: string; remote: boolean }; output: ActionResult }
		'lanes.createBranch': { input: { repo: string; name: string; at: string; checkout: boolean }; output: ActionResult }
		'lanes.fetch': { input: { repo: string }; output: ActionResult }
		'lanes.pull': { input: { repo: string; branch: string | null; confirm: boolean }; output: ActionResult & { pulled?: number; ask?: true } }
		/** The person switched to the panel: fetch now if auto fetch is on and the last fetch is not too recent. */
		'lanes.focused': { input: { repo: string }; output: ActionResult }
		'lanes.run': { input: { repo: string; action: Action }; output: ActionResult & { invalid?: boolean } }
		/** Commits the staged files, or everything (`all`). `risks`: nothing was committed, these were not in `accepted`. */
		'lanes.commit': { input: { repo: string; message: string; all: boolean; accepted: CommitRisk[] }; output: ActionResult & { risks?: CommitRisk[] } }
		'lanes.fileDiff': { input: { repo: string; hash: string; path: string; oldPath?: string; untracked?: boolean }; output: { diff: string; truncated: boolean } | { error: string } }
		'lanes.checks': { input: { repo: string; shas: string[]; tips: string[]; fresh: boolean }; output: { checks: ChecksByCommit } }
		'lanes.runs': { input: { repo: string; fresh: boolean }; output: { runs: Run[] } }
		/** Null when GitHub can't be asked. */
		'lanes.pulls': { input: { repo: string; fresh: boolean }; output: { list: PullList | null } }
		'lanes.openUrl': { input: { url: string }; output: ActionResult }
		'lanes.copy': { input: { text: string }; output: ActionResult }
	}
	interface PluginPanelEvents {
		/** The watched repo changed on disk (commit, checkout, edit...). */
		'lanes.changed': { repo: string }
	}
}
