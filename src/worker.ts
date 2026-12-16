// Git Lanes worker: bridges Orca's panel protocol to the shared git runner and watches the selected repo.
import type { OrcaWorkerApi } from 'orca/worker'
import fs, { type FSWatcher } from 'node:fs'
import path from 'node:path'
import { DEFAULT_PROTECTED } from './core/actions'
import {
	checkoutRef, commitDetails, createBranch, fetchAll, fileDiff, git, loadRepo, repoRoot, run, runAction, searchCommits, toActionResult
} from './core/runner'
import type { ActionResult, RepoEntry } from './protocol'

const ORCA_CLI = '/Applications/Orca.app/Contents/Resources/bin/orca'

// ---- watching: refresh the panel when the repo changes ----
const GIT_FILES = /^(HEAD|index|packed-refs|FETCH_HEAD|ORIG_HEAD|MERGE_HEAD|config|refs\/.*)$/
const SKIP_DIRS = /(^|\/)(node_modules|\.dart_tool|build|\.gradle|Pods|\.idea|\.next|dist|\.orca)(\/|$)/

class RepoWatcher {
	private watchers: FSWatcher[] = []
	private repo: string | null = null
	private timer: ReturnType<typeof setTimeout> | null = null
	private pending = new Set<string>()
	private gitChanged = false
	quietUntil = 0

	constructor(private readonly onChange: (repo: string) => void) {}

	async watch(repo: string): Promise<void> {
		if (repo === this.repo) return
		this.stop()
		this.repo = repo
		const dirs = await git(['rev-parse', '--path-format=absolute', '--git-dir', '--git-common-dir'], repo)
		if (!dirs.ok || this.repo !== repo) return
		for (const dir of new Set(dirs.out.split('\n').filter(Boolean))) {
			this.add(dir, (rel) => { if (GIT_FILES.test(rel)) { this.gitChanged = true; this.schedule() } })
		}
		this.add(repo, (rel) => {
			if (rel === '.git' || rel.startsWith('.git/') || SKIP_DIRS.test(rel)) return
			this.pending.add(rel)
			this.schedule()
		})
	}

	stop(): void {
		this.watchers.forEach((w) => w.close())
		this.watchers = []
		this.repo = null
		if (this.timer) clearTimeout(this.timer)
	}

	private add(dir: string, onFile: (rel: string) => void): void {
		try {
			this.watchers.push(fs.watch(dir, { recursive: true }, (_event, file) => { if (file) onFile(String(file).replace(/\\/g, '/')) }))
		} catch { /* a folder we cannot watch only loses auto-refresh */ }
	}

	private schedule(): void {
		if (this.timer) clearTimeout(this.timer)
		this.timer = setTimeout(() => void this.flush(), 600)
	}

	private async flush(): Promise<void> {
		const repo = this.repo
		const files = [...this.pending]
		const gitChanged = this.gitChanged
		this.pending.clear()
		this.gitChanged = false
		if (!repo || Date.now() < this.quietUntil) return
		let changed = gitChanged
		if (!changed && files.length > 0) {
			// Only files git does not ignore count.
			const ignored = await git(['check-ignore', '--stdin', '-z'], repo, files.join('\0') + '\0')
			const ignoredSet = new Set(ignored.out.split('\0').filter(Boolean))
			changed = files.some((f) => !ignoredSet.has(f))
		}
		if (changed) this.onChange(repo)
	}
}

// ---- repos: the local Git repos among Orca's workspaces ----
async function listRepos(orca: OrcaWorkerApi): Promise<{ repos: RepoEntry[]; focused: string | null }> {
	const ctx = await orca.host.call('workspace.readContext', {})
	const { workspaces } = await orca.host.call('workspace.list', {})
	const repos: RepoEntry[] = []
	let focused: string | null = null
	for (const ws of workspaces) {
		if (ws.hostId && ws.hostId !== 'local') continue
		if (!ws.path || !fs.existsSync(ws.path)) continue
		const root = await repoRoot(ws.path)
		if (!root) continue
		if (!repos.some((r) => r.path === root)) {
			const label = ws.project && ws.project !== ws.name ? `${ws.project} · ${ws.name}` : (ws.project || ws.name)
			repos.push({ path: root, label })
		}
		if (ctx && ws.id === ctx.workspaceId) focused = root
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

	orca.panels.handle('lanes.load', async (input) => {
		quiet()
		const result = await loadRepo(input, await protectedPatterns(orca))
		if (!('error' in result)) void watcher.watch(input.repo)
		return result
	})

	orca.panels.handle('lanes.search', ({ repo, query, remotes, max }) => searchCommits(repo, query, remotes, max))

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
