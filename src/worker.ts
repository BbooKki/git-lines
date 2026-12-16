// Git Lanes worker: runs git for the panel and watches the selected repo.
import type { OrcaWorkerApi } from 'orca/worker'
import { execFile } from 'node:child_process'
import fs, { type FSWatcher } from 'node:fs'
import path from 'node:path'
import { escapeRegex, looksLikeHash } from './format'
import {
	LOG_FORMAT, REFS_ARGS, SHOW_FORMAT, logArgs, searchArgs, parseLog, parseNameStatus, parseNumstat, parseRefs, parseShow, parseStatus, withStats
} from './git'
import { UNCOMMITTED, type ActionResult, type RepoEntry } from './protocol'
import type { LogCommit } from './git'

const GIT_CANDIDATES = ['/usr/bin/git', '/opt/homebrew/bin/git', '/usr/local/bin/git', 'git']
const ORCA_CLI = '/Applications/Orca.app/Contents/Resources/bin/orca'

interface RunResult { ok: boolean; out: string; err: string }

function run(file: string, args: string[], cwd?: string, input?: string): Promise<RunResult> {
	return new Promise((resolve) => {
		const child = execFile(file, args, { cwd, maxBuffer: 64 << 20, env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GIT_OPTIONAL_LOCKS: '0' } },
			(error, stdout, stderr) => resolve({ ok: !error, out: String(stdout), err: String(stderr || (error && error.message) || '').trim() }))
		if (input !== undefined) child.stdin?.end(input)
	})
}

let gitPath: string | null = null
async function git(args: string[], cwd: string, input?: string): Promise<RunResult> {
	if (!gitPath) {
		for (const candidate of GIT_CANDIDATES) {
			if (candidate !== 'git' && !fs.existsSync(candidate)) continue
			if ((await run(candidate, ['--version'])).ok) { gitPath = candidate; break }
		}
		if (!gitPath) return { ok: false, out: '', err: 'Git was not found on this computer.' }
	}
	return run(gitPath, args, cwd, input)
}

const action = (r: RunResult): ActionResult => ({ error: r.ok ? null : r.err || 'git failed' })

async function repoRoot(dir: string): Promise<string | null> {
	const r = await git(['rev-parse', '--show-toplevel'], dir)
	return r.ok ? r.out.trim() : null
}

async function validBranchName(name: string, repo: string): Promise<boolean> {
	return name.length > 0 && !name.startsWith('-') && (await git(['check-ref-format', '--branch', name], repo)).ok
}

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

async function uncommittedFiles(repo: string) {
	const status = await git(['status', '--porcelain=v1', '-z', '--untracked-files=all'], repo)
	if (!status.ok) return { error: status.err }
	const numstat = await git(['diff', 'HEAD', '--numstat', '-z', '-M'], repo)
	return { files: withStats(parseStatus(status.out), parseNumstat(numstat.out)) }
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
		const [log, refs, head, branch, status] = await Promise.all([
			git(logArgs({ ...input, max: input.max + 1 }), input.repo),
			git(REFS_ARGS, input.repo),
			git(['rev-parse', '--verify', '-q', 'HEAD'], input.repo),
			git(['symbolic-ref', '-q', '--short', 'HEAD'], input.repo),
			git(['status', '--porcelain=v1', '-z', '--untracked-files=all'], input.repo)
		])
		if (!log.ok && head.ok) return { error: log.err }
		const commits = log.ok ? parseLog(log.out) : []
		const more = commits.length > input.max
		void watcher.watch(input.repo)
		return {
			commits: commits.slice(0, input.max),
			refs: parseRefs(refs.out),
			head: { hash: head.ok ? head.out.trim() : null, branch: branch.ok ? branch.out.trim() : null },
			uncommitted: status.ok ? parseStatus(status.out).length : 0,
			more
		}
	})

	orca.panels.handle('lanes.search', async ({ repo, query, remotes, max }) => {
		const q = query.trim()
		if (!q) return { commits: [], truncated: false }
		const opts = { query: q, remotes, max: max + 1 }
		const runs = [git(searchArgs(opts, 'message', escapeRegex), repo), git(searchArgs(opts, 'author', escapeRegex), repo)]
		if (looksLikeHash(q)) runs.push(git(['-c', 'log.showSignature=false', 'log', '--no-walk', LOG_FORMAT, `${q}^{commit}`, '--'], repo))
		const results = await Promise.all(runs)
		if (!results[0].ok) return { error: results[0].err }
		const seen = new Map<string, LogCommit>()
		for (const r of results) if (r.ok) for (const c of parseLog(r.out)) seen.set(c.hash, c)
		const commits = [...seen.values()].sort((a, b) => b.committed - a.committed)
		return { commits: commits.slice(0, max), truncated: commits.length > max }
	})

	orca.panels.handle('lanes.details', async ({ repo, hash }) => {
		if (hash === UNCOMMITTED) {
			const r = await uncommittedFiles(repo)
			return 'error' in r ? { error: r.error ?? 'git status failed' } : { info: null, files: r.files }
		}
		const show = await git(['show', '-s', `--format=${SHOW_FORMAT}`, hash], repo)
		if (!show.ok) return { error: show.err }
		const info = parseShow(show.out)
		// Merges are compared with their first parent; a root commit with nothing.
		const range = info.parents.length > 0 ? [info.parents[0], hash] : ['--root', hash]
		const [names, stats] = await Promise.all([
			git(['diff-tree', '-r', '-M', '--no-commit-id', '--name-status', '-z', ...range], repo),
			git(['diff-tree', '-r', '-M', '--no-commit-id', '--numstat', '-z', ...range], repo)
		])
		return { info, files: withStats(parseNameStatus(names.out), parseNumstat(stats.out)) }
	})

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

	orca.panels.handle('lanes.checkout', async ({ repo, ref, remote }) => {
		quiet()
		if (!remote) {
			if (!(await validBranchName(ref, repo))) return { error: `"${ref}" is not a valid branch name.` }
			return action(await git(['checkout', ref, '--'], repo))
		}
		// origin/feature/x -> local feature/x tracking it.
		const local = ref.slice(ref.indexOf('/') + 1)
		if (!(await validBranchName(local, repo))) return { error: `"${local}" is not a valid branch name.` }
		const exists = await git(['show-ref', '--verify', '-q', `refs/heads/${local}`], repo)
		if (exists.ok) return action(await git(['checkout', local, '--'], repo))
		return action(await git(['checkout', '-b', local, '--track', `refs/remotes/${ref}`], repo))
	})

	orca.panels.handle('lanes.createBranch', async ({ repo, name, at, checkout }) => {
		quiet()
		if (!(await validBranchName(name, repo))) return { error: `"${name}" is not a valid branch name.` }
		if (!/^[0-9a-f]{4,64}$/i.test(at)) return { error: 'Invalid commit.' }
		return action(await git(checkout ? ['checkout', '-b', name, at] : ['branch', name, at], repo))
	})

	orca.panels.handle('lanes.fetch', async ({ repo }) => action(await git(['fetch', '--all', '--prune'], repo)))

	orca.panels.handle('lanes.copy', async ({ text }) => {
		if (process.platform !== 'darwin') return { error: 'Copy is only supported on macOS for now.' }
		return action(await run('/usr/bin/pbcopy', [], undefined, text))
	})
}

export function deactivate(): void {
	activeWatcher?.stop()
	activeWatcher = null
}
