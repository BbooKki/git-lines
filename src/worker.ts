// Git Lines worker: bridges Orca's panel protocol to the shared git runner and watches the selected repo.
import type { OrcaWorkerApi } from 'orca/worker'
import fs from 'node:fs'
import path from 'node:path'
import { DEFAULT_PROTECTED, onPaths } from './core/actions'
import {
	RepoWatcher, checkoutRef, commitChanges, commitDetails, commitRisks, createBranch, fetchAll, pullLatest, fileDiff, git, loadChecks, loadPulls, loadRepo, loadRuns, openUrl, repoRoot, run, runAction, searchCommits, toActionResult
} from './core/runner'
import { UNCOMMITTED, type ActionResult, type RepoEntry } from './protocol'

const ORCA_CLI = '/Applications/Orca.app/Contents/Resources/bin/orca'

// ---- repos: the local Git repos among Orca's workspaces ----
// One entry per repository, labelled with its project name only: branches are chosen in the Branches menu.
// Extra worktrees of a repo (other folders checked out from it) share that entry; the entry opens the worktree
// of the focused Orca workspace when it belongs to that repo, otherwise the main checkout.
async function listRepos(orca: OrcaWorkerApi): Promise<{ repos: RepoEntry[]; focused: string | null }> {
	const ctx = await orca.host.call('workspace.readContext', {})
	const { workspaces } = await orca.host.call('workspace.list', {})
	const groups = new Map<string, { label: string; main: string | null; first: string; focused: string | null }>()
	for (const ws of workspaces) {
		if (ws.hostId && ws.hostId !== 'local') continue
		if (!ws.path || !fs.existsSync(ws.path)) continue
		const root = await repoRoot(ws.path)
		if (!root) continue
		const common = await git(['rev-parse', '--path-format=absolute', '--git-common-dir'], root)
		const key = common.ok ? common.out.trim() : root
		// The main checkout is the folder that holds the shared .git directory.
		const isMain = common.ok && path.basename(key) === '.git' && path.dirname(key) === root
		const group = groups.get(key) ?? { label: ws.project || path.basename(isMain ? root : path.dirname(key)) || ws.name, main: null, first: root, focused: null }
		if (isMain) group.main = root
		if (ctx && ws.id === ctx.workspaceId) group.focused = root
		groups.set(key, group)
	}
	const repos: RepoEntry[] = []
	let focused: string | null = null
	const seen = new Map<string, number>()
	for (const g of groups.values()) {
		const at = g.focused ?? g.main ?? g.first
		if (g.focused) focused = at
		// Two different repos with the same project name get their folder name added.
		const n = (seen.get(g.label) ?? 0) + 1
		seen.set(g.label, n)
		repos.push({ path: at, label: n === 1 ? g.label : `${g.label} (${path.basename(at)})` })
	}
	return { repos, focused }
}

async function protectedPatterns(orca: OrcaWorkerApi): Promise<string[]> {
	try {
		const v = await orca.settings.get('protectedBranches')
		if (typeof v === 'string') return v.split(',').map((x) => x.trim()).filter(Boolean)
	} catch { /* no settings access: fall back to the defaults */ }
	return [...DEFAULT_PROTECTED]
}

function orcaCli(args: string[]): Promise<ActionResult> {
	return run(ORCA_CLI, [...args, '--json']).then((r) => {
		if (r.ok) return { error: null }
		try { return { error: JSON.parse(r.out).error.message as string } } catch { return { error: r.err || 'Orca could not open it.' } }
	})
}

type ListedPlugin = { pluginKey: string; status: string; isDev?: boolean }

/** The publisher half of our key depends on how the plugin was installed, so look it up; a dev copy wins. */
export function ownPluginKey(plugins: readonly ListedPlugin[]): string | null {
	const mine = plugins.filter((p) => p.pluginKey.endsWith('.git-lines') && (p.status === 'running' || p.status === 'idle'))
	return (mine.find((p) => p.isDev) ?? mine[0])?.pluginKey ?? null
}

async function openPanel(): Promise<void> {
	const list = await run(ORCA_CLI, ['plugin', 'list', '--json'])
	const key = list.ok ? ownPluginKey(JSON.parse(list.out).result.plugins) : null
	if (!key) throw new Error(list.err || 'Orca does not list Git Lines as running.')
	const { error } = await orcaCli(['plugin', 'open', key, '--panel', 'git-lines'])
	if (error) throw new Error(error)
}

let activeWatcher: RepoWatcher | null = null
let autoFetchTimer: ReturnType<typeof setInterval> | null = null

export const DEFAULT_AUTO_FETCH_MINUTES = 20
const AUTO_FETCH_TICK_MS = 15_000
// Switching to the panel fetches at once, but not again within this long.
const FOCUS_FETCH_GAP_MS = 20_000
// The panel re-arms the watcher every 60 s while it is open; no ping for this long means nobody is looking.
const PANEL_GONE_MS = 150_000

/** Minutes between background fetches from the setting; 0 (or less) means never. */
export function autoFetchMinutes(value: unknown): number {
	if (typeof value !== 'number' || !Number.isFinite(value)) return DEFAULT_AUTO_FETCH_MINUTES
	return value <= 0 ? 0 : Math.max(1, value)
}

/** Whether an automatic fetch should run now: on the timer, or because the person switched to the panel. */
export function autoFetchDue(minutes: number, lastFetch: number, now: number, reason: 'timer' | 'focus'): boolean {
	if (minutes === 0) return false
	return now - lastFetch >= (reason === 'focus' ? FOCUS_FETCH_GAP_MS : minutes * 60_000)
}

const refsSnapshot = async (repo: string) => (await git(['for-each-ref', '--format=%(refname) %(objectname)'], repo)).out

/** Fetches all remotes; true when any ref moved, so the graph needs a reload. */
export async function fetchIfChanged(repo: string, watcher: RepoWatcher): Promise<boolean> {
	const before = await refsSnapshot(repo)
	// FETCH_HEAD is rewritten on every fetch: keep that from reloading the panel when nothing moved.
	watcher.quietUntil = Date.now() + 120_000
	try {
		const { error } = await fetchAll(repo)
		return error === null && (await refsSnapshot(repo)) !== before
	} finally {
		watcher.quietUntil = Date.now() + 1200
	}
}

export default function activate(orca: OrcaWorkerApi): void {
	const watcher = new RepoWatcher((repo) => orca.panels.post('lanes.changed', { repo }))
	activeWatcher = watcher
	// Our own git commands touch .git; do not echo them back as outside changes.
	const quiet = () => { watcher.quietUntil = Date.now() + 1200 }
	let watchedRepo: string | null = null
	let panelSeen = 0
	let lastFetch = 0
	let fetching = false
	const seen = (repo: string) => { watchedRepo = repo; panelSeen = Date.now() }

	const autoFetch = async (reason: 'timer' | 'focus') => {
		const repo = watchedRepo
		if (!repo || fetching || Date.now() - panelSeen > PANEL_GONE_MS) return
		let minutes = DEFAULT_AUTO_FETCH_MINUTES
		try { minutes = autoFetchMinutes(await orca.settings.get('autoFetchMinutes')) } catch { /* no settings access: default */ }
		if (!autoFetchDue(minutes, lastFetch, Date.now(), reason)) return
		fetching = true
		lastFetch = Date.now()
		try {
			if (await fetchIfChanged(repo, watcher) && repo === watchedRepo) orca.panels.post('lanes.changed', { repo })
		} catch { /* offline or no access: the next turn tries again */ } finally {
			fetching = false
		}
	}

	if (autoFetchTimer) clearInterval(autoFetchTimer)
	autoFetchTimer = setInterval(() => void autoFetch('timer'), AUTO_FETCH_TICK_MS)

	orca.commands.register('git-lines.open', openPanel)

	orca.panels.handle('lanes.repos', async () => {
		const { repos, focused } = await listRepos(orca)
		const last = await orca.storage.get('lastRepo')
		const selected = focused ?? (typeof last === 'string' && repos.some((r) => r.path === last) ? last : repos[0]?.path ?? null)
		return { repos, selected }
	})

	orca.panels.handle('lanes.select', async ({ repo }) => {
		await orca.storage.set('lastRepo', repo)
		seen(repo)
		void watcher.watch(repo)
		return { error: null }
	})

	orca.panels.handle('lanes.watch', async ({ repo }) => {
		seen(repo)
		return { started: await watcher.watch(repo) }
	})

	orca.panels.handle('lanes.load', async (input) => {
		quiet()
		const result = await loadRepo(input, await protectedPatterns(orca))
		if (!('error' in result)) {
			// A first load (panel just opened, or another repo) counts as switching to the panel.
			const fresh = input.repo !== watchedRepo || Date.now() - panelSeen > PANEL_GONE_MS
			seen(input.repo)
			void watcher.watch(input.repo)
			if (fresh) void autoFetch('focus')
		}
		return result
	})

	orca.panels.handle('lanes.search', ({ repo, query, remotes, max, filter }) => searchCommits(repo, query, remotes, max, filter))

	orca.panels.handle('lanes.details', async ({ repo, hash }) => {
		const d = await commitDetails(repo, hash)
		return hash === UNCOMMITTED && 'files' in d ? { ...d, risks: await commitRisks(repo, d.files) } : d
	})

	orca.panels.handle('lanes.openDiff', async ({ repo, path: file, status }) => {
		const abs = path.join(repo, file)
		if (status === 'U' || status === 'A' || status === 'D') {
			if (status === 'D') return { error: 'This file was deleted; there is nothing to open.' }
			return orcaCli(['file', 'open', abs, '--worktree', `path:${repo}`, '--focus'])
		}
		// Orca diffs unstaged changes; use the staged diff when the file has only staged ones.
		const unstaged = await git(onPaths(['diff', '--name-only'], [file]), repo)
		return orcaCli(['file', 'diff', abs, ...(unstaged.out.trim() === '' ? ['--staged'] : []), '--worktree', `path:${repo}`, '--focus'])
	})

	orca.panels.handle('lanes.checkout', ({ repo, ref, remote }) => {
		quiet()
		return checkoutRef(repo, ref, remote)
	})

	orca.panels.handle('lanes.createBranch', ({ repo, name, at, checkout }) => {
		quiet()
		return createBranch(repo, name, at, checkout)
	})

	orca.panels.handle('lanes.run', async ({ repo, action: a }) =>
		runAction(repo, a, await protectedPatterns(orca), quiet)
	)

	orca.panels.handle('lanes.commit', async (input) => {
		watcher.quietUntil = Date.now() + 600_000 // hooks can take a while
		try { return await commitChanges(input) } finally { quiet() }
	})

	orca.panels.handle('lanes.fileDiff', ({ repo, hash, path: file, oldPath, untracked }) =>
		fileDiff(repo, { hash, path: file, oldPath, untracked })
	)

	orca.panels.handle('lanes.fetch', ({ repo }) => {
		lastFetch = Date.now()
		return fetchAll(repo)
	})

	orca.panels.handle('lanes.pull', async ({ repo, branch, confirm }) => {
		lastFetch = Date.now()
		watcher.quietUntil = Date.now() + 120_000
		try { return await pullLatest(repo, branch, confirm) } finally { quiet() }
	})

	orca.panels.handle('lanes.focused', ({ repo }) => {
		seen(repo)
		void autoFetch('focus')
		return { error: null }
	})

	orca.panels.handle('lanes.checks', async ({ repo, shas, tips, fresh }) => {
		try { if ((await orca.settings.get('ciMarks')) === 'off') return { checks: {} } } catch { /* no settings access: on */ }
		return { checks: await loadChecks(repo, shas, fresh, undefined, tips) }
	})

	orca.panels.handle('lanes.runs', async ({ repo, fresh }) => {
		try { if ((await orca.settings.get('ciMarks')) === 'off') return { runs: [] } } catch { /* no settings access: on */ }
		return { runs: await loadRuns(repo, fresh) }
	})

	orca.panels.handle('lanes.pulls', async ({ repo, fresh }) => {
		try { if ((await orca.settings.get('ciMarks')) === 'off') return { list: null } } catch { /* no settings access: on */ }
		return { list: await loadPulls(repo, fresh) }
	})

	orca.panels.handle('lanes.openUrl', ({ url }) => openUrl(url))

	orca.panels.handle('lanes.copy', async ({ text }) => {
		if (process.platform !== 'darwin') return { error: 'Copy is only supported on macOS for now.' }
		return toActionResult(await run('/usr/bin/pbcopy', [], undefined, text))
	})
}

export function deactivate(): void {
	activeWatcher?.stop()
	activeWatcher = null
	if (autoFetchTimer) clearInterval(autoFetchTimer)
	autoFetchTimer = null
}
