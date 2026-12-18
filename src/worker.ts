// Git Lines worker: bridges Orca's panel protocol to the shared git runner and watches the selected repo.
import type { OrcaWorkerApi } from 'orca/worker'
import fs from 'node:fs'
import path from 'node:path'
import { DEFAULT_PROTECTED } from './core/actions'
import {
	RepoWatcher, checkoutRef, commitDetails, createBranch, fetchAll, fileDiff, git, loadRepo, repoRoot, run, runAction, searchCommits, toActionResult
} from './core/runner'
import type { ActionResult, RepoEntry } from './protocol'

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

let activeWatcher: RepoWatcher | null = null

export default function activate(orca: OrcaWorkerApi): void {
	const watcher = new RepoWatcher((repo) => orca.panels.post('lanes.changed', { repo }))
	activeWatcher = watcher
	// Our own git commands touch .git; do not echo them back as outside changes.
	const quiet = () => { watcher.quietUntil = Date.now() + 1200 }

	orca.panels.handle('lanes.repos', async () => {
		const { repos, focused } = await listRepos(orca)
		const last = await orca.storage.get('lastRepo')
		const selected = focused ?? (typeof last === 'string' && repos.some((r) => r.path === last) ? last : repos[0]?.path ?? null)
		return { repos, selected }
	})

	orca.panels.handle('lanes.select', async ({ repo }) => {
		await orca.storage.set('lastRepo', repo)
		void watcher.watch(repo)
		return { error: null }
	})

	orca.panels.handle('lanes.watch', async ({ repo }) => ({ started: await watcher.watch(repo) }))

	orca.panels.handle('lanes.load', async (input) => {
		quiet()
		const result = await loadRepo(input, await protectedPatterns(orca))
		if (!('error' in result)) void watcher.watch(input.repo)
		return result
	})

	orca.panels.handle('lanes.search', ({ repo, query, remotes, max, filter }) => searchCommits(repo, query, remotes, max, filter))

	orca.panels.handle('lanes.details', ({ repo, hash }) => commitDetails(repo, hash))

	orca.panels.handle('lanes.openDiff', async ({ repo, path: file, status }) => {
		const abs = path.join(repo, file)
		if (status === 'U' || status === 'A' || status === 'D') {
			if (status === 'D') return { error: 'This file was deleted; there is nothing to open.' }
			return orcaCli(['file', 'open', abs, '--worktree', `path:${repo}`, '--focus'])
		}
		// Orca diffs unstaged changes; use the staged diff when the file has only staged ones.
		const unstaged = await git(['diff', '--name-only', '--', file], repo)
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

	orca.panels.handle('lanes.fileDiff', ({ repo, hash, path: file, oldPath, untracked }) =>
		fileDiff(repo, { hash, path: file, oldPath, untracked })
	)

	orca.panels.handle('lanes.fetch', ({ repo }) => fetchAll(repo))

	orca.panels.handle('lanes.copy', async ({ text }) => {
		if (process.platform !== 'darwin') return { error: 'Copy is only supported on macOS for now.' }
		return toActionResult(await run('/usr/bin/pbcopy', [], undefined, text))
	})
}

export function deactivate(): void {
	activeWatcher?.stop()
	activeWatcher = null
}
