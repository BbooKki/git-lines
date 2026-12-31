// Shared git command runner and repository operations for both the Orca worker and the TUI.
import { execFile } from 'node:child_process'
import fs, { type FSWatcher } from 'node:fs'
import path from 'node:path'
import { BRANCHES_ARGS, parseBranches, type Branch } from './branches.ts'
import { isLocked, DEFAULT_PROTECTED, commands, onPaths, protectionProblem, validate, type Action, type InProgress } from './actions.ts'
import { parsePulls, pullsQuery, type PullList } from './prs.ts'
import { checksQuery, githubRepo, parseChecks, parseRuns, CHECK_BATCH, MAX_CHECKED, MAX_RUNS, type ChecksByCommit, type CommitChecks, type Run } from './checks.ts'
import { BIG_FILE, addedLines, isSecretFile, secretInText, type CommitRisk } from './commit_check.ts'
import { escapeRegex, looksLikeHash } from './format.ts'
import {
	LOG_FORMAT, REFS_ARGS, SHOW_FORMAT, STASH_ARGS,
	filterLogArgs, hasFilter, logArgs, parseLog, parseNameStatus, parseNumstat, parseRefs, parseShow, parseStashes, parseStatus, searchArgs, withStats,
	type CommitInfo, type FileChange, type HistoryFilter, type LogCommit, type RefInfo, type StashEntry
} from './git.ts'

export { UNCOMMITTED } from './git.ts'
import { UNCOMMITTED } from './git.ts'
export const DIFF_LIMIT = 400_000

const GIT_CANDIDATES = ['/usr/bin/git', '/opt/homebrew/bin/git', '/usr/local/bin/git', 'git']

export interface RunResult {
	ok: boolean
	out: string
	err: string
}

/** Run an external executable without a shell. */
export function run(file: string, args: string[], cwd?: string, input?: string, timeout = 0): Promise<RunResult> {
	return new Promise((resolve) => {
		const child = execFile(
			file,
			args,
			{ cwd, timeout, maxBuffer: 64 << 20, env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GIT_OPTIONAL_LOCKS: '0' } },
			(error, stdout, stderr) =>
				resolve({
					ok: !error,
					out: String(stdout),
					err: (String(stderr).trim() || (error ? String(stdout).trim() : '') || (error ? error.message : '')).slice(0, 2000)
				})
		)
		if (input !== undefined) child.stdin?.end(input)
	})
}

let gitPath: string | null = null

/** Run git in `cwd`, resolving the git binary once. */
export async function git(args: string[], cwd: string, input?: string): Promise<RunResult> {
	if (!gitPath) {
		for (const candidate of GIT_CANDIDATES) {
			if (candidate !== 'git' && !fs.existsSync(candidate)) continue
			if ((await run(candidate, ['--version'])).ok) { gitPath = candidate; break }
		}
		if (!gitPath) return { ok: false, out: '', err: 'Git was not found on this computer.' }
	}
	return run(gitPath, args, cwd, input)
}

export const toActionResult = (r: RunResult): { error: string | null } => ({ error: r.ok ? null : r.err || 'git failed' })

export async function repoRoot(dir: string): Promise<string | null> {
	const r = await git(['rev-parse', '--show-toplevel'], dir)
	return r.ok ? r.out.trim() : null
}

export async function validBranchName(name: string, repo: string): Promise<boolean> {
	return name.length > 0 && !name.startsWith('-') && (await git(['check-ref-format', '--branch', name], repo)).ok
}

export async function uncommittedFiles(repo: string): Promise<{ files: FileChange[] } | { error: string }> {
	const status = await git(['status', '--porcelain=v1', '-z', '--untracked-files=all'], repo)
	if (!status.ok) return { error: status.err || 'git status failed' }
	const numstat = await git(['diff', 'HEAD', '--numstat', '-z', '-M'], repo)
	return { files: withStats(parseStatus(status.out), parseNumstat(numstat.out)) }
}

/** Exactly what the Commit button would include: the staged files, or everything when nothing is staged. */
export async function commitRisks(repo: string, files: FileChange[]): Promise<CommitRisk[]> {
	const staged = files.some((f) => f.staged)
	const included = files.filter((f) => (staged ? f.staged : true) && f.status !== 'D')
	if (included.length === 0) return []
	const flags = ['-U0', '--no-color', '--no-ext-diff', '--src-prefix=a/', '--dst-prefix=b/']
	const diff = await git(['-c', 'core.quotePath=false', 'diff', ...(staged ? ['--cached'] : ['HEAD']), ...flags], repo)
	const added = addedLines(diff.out)
	const sizes = new Map<string, number>()
	if (staged) {
		const r = await git(['cat-file', '--batch-check=%(objectsize)'], repo, included.map((f) => `:${f.path}\n`).join(''))
		r.out.split('\n').forEach((n, i) => { if (included[i] && /^\d+$/.test(n)) sizes.set(included[i].path, Number(n)) })
	} else for (const f of included) {
		const full = path.join(repo, f.path)
		const stat = fs.lstatSync(full, { throwIfNoEntry: false })
		if (!stat?.isFile()) continue
		sizes.set(f.path, stat.size)
		if (f.status === 'U' && stat.size < 1 << 20) added.set(f.path, fs.readFileSync(full, 'utf8'))
	}
	const risks: CommitRisk[] = []
	for (const f of included) {
		if (isSecretFile(f.path)) risks.push({ path: f.path, reason: 'looks like a secrets file' })
		const found = secretInText(added.get(f.path) ?? '')
		if (found) risks.push({ path: f.path, reason: found })
		const size = sizes.get(f.path) ?? 0
		if (size > BIG_FILE) risks.push({ path: f.path, reason: `is ${Math.round(size / 1024 / 1024)} MB` })
	}
	return risks
}

export interface CommitInput { repo: string; message: string; all: boolean; accepted: CommitRisk[] }

/** Commits what the panel showed. Answers `risks` and commits nothing when there is one the person has not seen. */
export async function commitChanges({ repo, message, all, accepted }: CommitInput): Promise<{ error: string | null; risks?: CommitRisk[] }> {
	if (!message.trim()) return { error: 'Write a commit message first.' }
	if ((await git(['ls-files', '-u'], repo)).out.trim()) return { error: 'Resolve the conflicts and stage the files first.' }
	const r = await uncommittedFiles(repo)
	if ('error' in r) return r
	const staged = r.files.some((f) => f.staged)
	if (r.files.length === 0) return { error: 'There is nothing to commit.' }
	if (all === staged) return { error: 'The staged files changed. Check what will be committed and try again.' }
	if (all && await inProgress(repo)) return { error: 'Stage the files you want in this commit first.' }
	const risks = await commitRisks(repo, r.files)
	if (risks.some((x) => !accepted.some((y) => y.path === x.path && y.reason === x.reason))) return { error: null, risks }
	const done = all ? await git(['add', '-A'], repo) : null
	const result = done && !done.ok ? done : await git(['commit', '-m', message.trim()], repo)
	if (result.ok) return { error: null }
	if (all) await git(['reset', '-q'], repo) // nothing was staged before
	return { error: result.err || result.out.trim() || 'git commit failed' }
}

/** Which multi-step operation, if any, is waiting in this repo. */
export async function inProgress(repo: string): Promise<InProgress | null> {
	const r = await git(
		['rev-parse', '--path-format=absolute', '--git-path', 'MERGE_HEAD', '--git-path', 'rebase-merge', '--git-path', 'rebase-apply', '--git-path', 'CHERRY_PICK_HEAD', '--git-path', 'REVERT_HEAD'],
		repo
	)
	if (!r.ok) return null
	const [merge, rebaseMerge, rebaseApply, pick, revert] = r.out.split('\n')
	if (fs.existsSync(rebaseMerge) || fs.existsSync(rebaseApply)) return 'rebase'
	if (fs.existsSync(pick)) return 'cherry-pick'
	if (fs.existsSync(revert)) return 'revert'
	if (fs.existsSync(merge)) return 'merge'
	return null
}

/** Checks git-level facts the action needs (the ref exists, the tag name is valid, the branch is not protected). */
export async function checkAction(
	repo: string,
	a: Action,
	protectedPatterns: readonly string[] = DEFAULT_PROTECTED
): Promise<string | null> {
	const bad = validate(a)
	if (bad) return bad
	const guarded = protectionProblem(a, protectedPatterns)
	if (guarded) return guarded
	if ('remote' in a && a.remote) {
		const remotes = (await git(['remote'], repo)).out.split('\n').map((r) => r.trim())
		if (!remotes.includes(a.remote)) return `There is no remote called "${a.remote}".`
	}
	const newNames = a.kind === 'renameBranch' ? [a.to] : a.kind === 'stashBranch' ? [a.name] : []
	for (const n of newNames) if (!(await git(['check-ref-format', '--branch', n], repo)).ok) return `"${n}" is not a valid branch name.`
	if (a.kind.startsWith('stash') && 'ref' in a && !(await git(['rev-parse', '--verify', '-q', a.ref], repo)).ok) return `${a.ref} no longer exists.`
	if ('ref' in a && !a.kind.startsWith('stash') && !(await git(['rev-parse', '--verify', '-q', `${a.ref}^{commit}`], repo)).ok) return `"${a.ref}" is not a branch or commit here.`
	if (a.kind === 'createTag' && !(await git(['check-ref-format', `refs/tags/${a.name}`], repo)).ok) return `"${a.name}" is not a valid tag name.`
	return null
}

export interface RepoPage {
	commits: LogCommit[]
	refs: RefInfo
	head: { hash: string | null; branch: string | null; upstream: string | null; ahead: number; behind: number }
	remotes: string[]
	stashes: StashEntry[]
	protected: string[]
	uncommitted: number
	/** How many of the uncommitted files are untracked (new files git does not know yet). */
	untracked: number
	more: boolean
	inProgress: InProgress | null
	/** Has a remote on github.com. */
	github: boolean
}

export async function loadRepo(
	input: { repo: string; branches: string[]; remotes: boolean; max: number; skip: number },
	protectedPatterns: readonly string[] = DEFAULT_PROTECTED
): Promise<RepoPage | { error: string }> {
	const [log, refs, head, branch, status, upstream, counts, remotes, stashes, urls] = await Promise.all([
		git(logArgs({ ...input, max: input.max + 1 }), input.repo),
		git(REFS_ARGS, input.repo),
		git(['rev-parse', '--verify', '-q', 'HEAD'], input.repo),
		git(['symbolic-ref', '-q', '--short', 'HEAD'], input.repo),
		git(['status', '--porcelain=v1', '-z', '--untracked-files=all'], input.repo),
		git(['rev-parse', '--abbrev-ref', '--symbolic-full-name', '@{upstream}'], input.repo),
		git(['rev-list', '--left-right', '--count', 'HEAD...@{upstream}'], input.repo),
		git(['remote'], input.repo),
		git(STASH_ARGS, input.repo),
		git(['config', '--get-regexp', '^remote\\..*\\.url$'], input.repo)
	])
	const [ahead, behind] = counts.ok ? counts.out.trim().split(/\s+/).map(Number) : [0, 0]
	if (!log.ok && head.ok) return { error: log.err }
	const commits = log.ok ? parseLog(log.out) : []
	const more = commits.length > input.max
	const changed = status.ok ? parseStatus(status.out) : []
	return {
		commits: commits.slice(0, input.max),
		refs: parseRefs(refs.out),
		head: {
			hash: head.ok ? head.out.trim() : null,
			branch: branch.ok ? branch.out.trim() : null,
			upstream: upstream.ok ? upstream.out.trim() : null,
			ahead: ahead || 0,
			behind: behind || 0
		},
		remotes: remotes.ok ? remotes.out.split('\n').map((r) => r.trim()).filter(Boolean) : [],
		stashes: stashes.ok ? parseStashes(stashes.out) : [],
		protected: [...protectedPatterns],
		uncommitted: changed.length,
		untracked: changed.filter((f) => f.status === 'U').length,
		more,
		inProgress: await inProgress(input.repo),
		github: urls.out.split('\n').some((line) => githubRepo(line.slice(line.indexOf(' ') + 1)) !== null)
	}
}

export async function listBranches(repo: string): Promise<Branch[]> {
	const r = await git(BRANCHES_ARGS, repo)
	return r.ok ? parseBranches(r.out) : []
}

export async function searchCommits(
	repo: string,
	query: string,
	remotes: boolean,
	max: number,
	filter?: HistoryFilter
): Promise<{ commits: LogCommit[]; truncated: boolean } | { error: string }> {
	const q = query.trim()
	const filtered = hasFilter(filter)
	if (!q && !filtered) return { commits: [], truncated: false }
	const opts = { query: q, remotes, max: max + 1 }
	const runs = q
		? [git(searchArgs(opts, 'message', escapeRegex, filter), repo), git(searchArgs(opts, 'author', escapeRegex, filter), repo)]
		: [git(filterLogArgs(filter as HistoryFilter, remotes, max + 1, escapeRegex), repo)]
	if (q && looksLikeHash(q)) runs.push(git(['-c', 'log.showSignature=false', 'log', '--no-walk', LOG_FORMAT, `${q}^{commit}`, '--'], repo))
	const results = await Promise.all(runs)
	if (!results[0].ok) return { error: results[0].err }
	const seen = new Map<string, LogCommit>()
	for (const r of results) if (r.ok) for (const c of parseLog(r.out)) seen.set(c.hash, c)
	const author = filter?.author?.trim().toLowerCase()
	const commits = [...seen.values()]
		.filter((c) => !author || c.author.toLowerCase().includes(author) || c.email.toLowerCase().includes(author))
		.sort((a, b) => b.committed - a.committed)
	return { commits: commits.slice(0, max), truncated: commits.length > max }
}

export async function commitDetails(
	repo: string,
	hash: string
): Promise<{ info: CommitInfo | null; files: FileChange[] } | { error: string }> {
	if (hash === UNCOMMITTED) {
		const r = await uncommittedFiles(repo)
		return 'error' in r ? { error: r.error } : { info: null, files: r.files }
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
}

export async function fileDiff(
	repo: string,
	opts: { hash: string; path: string; oldPath?: string; untracked?: boolean }
): Promise<{ diff: string; truncated: boolean } | { error: string }> {
	if (opts.path.startsWith('/') || opts.path.split('/').includes('..')) return { error: 'Invalid file path.' }
	let r: RunResult
	if (opts.hash === UNCOMMITTED) {
		// Untracked files have no history: diff against an empty file (exit code 1 means "differs").
		r = opts.untracked
			? await git(['diff', '--no-color', '--no-index', '--', '/dev/null', opts.path], repo)
			: await git(onPaths(['diff', '--no-color', 'HEAD'], [opts.path]), repo)
	} else {
		if (!/^[0-9a-f]{4,64}$/i.test(opts.hash)) return { error: 'Invalid commit.' }
		const paths = opts.oldPath && opts.oldPath !== opts.path ? [opts.oldPath, opts.path] : [opts.path]
		r = await git(onPaths(['show', '--no-color', '--format=', '-M', '--diff-merges=first-parent', opts.hash], paths), repo)
	}
	if (!r.ok && !r.out) return { error: r.err || 'git diff failed' }
	return { diff: r.out.slice(0, DIFF_LIMIT), truncated: r.out.length > DIFF_LIMIT }
}

export async function checkoutRef(repo: string, ref: string, remote: boolean): Promise<{ error: string | null }> {
	if (!remote) {
		if (!(await validBranchName(ref, repo))) return { error: `"${ref}" is not a valid branch name.` }
		return toActionResult(await git(['checkout', ref, '--'], repo))
	}
	// origin/feature/x -> local feature/x tracking it.
	const local = ref.slice(ref.indexOf('/') + 1)
	if (!(await validBranchName(local, repo))) return { error: `"${local}" is not a valid branch name.` }
	const exists = await git(['show-ref', '--verify', '-q', `refs/heads/${local}`], repo)
	if (exists.ok) return toActionResult(await git(['checkout', local, '--'], repo))
	return toActionResult(await git(['checkout', '-b', local, '--track', `refs/remotes/${ref}`], repo))
}

export async function createBranch(repo: string, name: string, at: string, checkout: boolean): Promise<{ error: string | null }> {
	if (!(await validBranchName(name, repo))) return { error: `"${name}" is not a valid branch name.` }
	if (!/^[0-9a-f]{4,64}$/i.test(at)) return { error: 'Invalid commit.' }
	return toActionResult(await git(checkout ? ['checkout', '-b', name, at] : ['branch', name, at], repo))
}

export async function runAction(
	repo: string,
	a: Action,
	protectedPatterns: readonly string[] = DEFAULT_PROTECTED,
	onStep?: () => void
): Promise<{ error: string | null; invalid?: boolean }> {
	const problem = await checkAction(repo, a, protectedPatterns)
	// invalid: nothing ran, so the dialog/prompt stays open for the person to fix their input.
	if (problem) return { error: problem, invalid: true }
	const run = async (): Promise<{ error: string | null }> => {
		onStep?.()
		for (const args of commands(a)) {
			const r = await (a.kind === 'pull' ? gitFetching(args, repo) : git(args, repo))
			onStep?.()
			if (!r.ok) return { error: r.err || `git ${args[0]} failed` }
		}
		return { error: null }
	}
	return ON_REMOTE.has(a.kind) ? inTurn(repo, run) : run()
}

const ON_REMOTE: ReadonlySet<Action['kind']> = new Set(['pull', 'push', 'pushTag', 'deleteRemoteBranch'])
const turns = new Map<string, Promise<unknown>>()
const fetches = new Map<string, Promise<{ error: string | null }>>()
/** The fetches that have really started: one that still waits for a pull must not be waited for by the next pull. */
const fetching = new Map<string, Promise<unknown>>()
// A fetch of all remotes can hang on one that is down, which must not hold up work with another.
const FETCH_WAIT_MS = 5000
const pause = (ms: number) => new Promise<void>((done) => { setTimeout(done, ms) })

/** Pulls and pushes of a repo run one by one, and give a running fetch a moment to finish: two at once fail on each other's locks. */
function inTurn<T>(repo: string, run: () => Promise<T>): Promise<T> {
	const start = async () => {
		const running = fetching.get(repo)
		if (running) await Promise.race([running, pause(FETCH_WAIT_MS)])
		return run()
	}
	const mine = (turns.get(repo) ?? Promise.resolve()).then(start, start)
	turns.set(repo, mine)
	const done = () => { if (turns.get(repo) === mine) turns.delete(repo) }
	mine.then(done, done)
	return mine
}

/** Fetches again a little later when something else, like an IDE, held git's locks. */
async function gitFetching(args: string[], repo: string): Promise<RunResult> {
	for (let wait = 300; ; wait *= 2) {
		const r = await git(args, repo)
		if (r.ok || wait > 1200 || !isLocked(r.err)) return r
		await pause(wait)
	}
}

/** One at a time: asked again while it runs, it gives the same answer. */
export function fetchAll(repo: string): Promise<{ error: string | null }> {
	const same = fetches.get(repo)
	if (same) return same
	const start = async () => {
		while (turns.has(repo)) await turns.get(repo)?.catch(() => undefined)
		const run = gitFetching(['fetch', '--all', '--prune'], repo)
		fetching.set(repo, run)
		return toActionResult(await run)
	}
	const mine = start()
	fetches.set(repo, mine)
	const done = () => { fetches.delete(repo); fetching.delete(repo) }
	mine.then(done, done)
	return mine
}

export interface PullResult { error: string | null; pulled?: number; /** Someone has to choose how, or wants to be asked. */ ask?: true }

/** Fetches first, so what happens next follows from what is on the remote now. `branch` is the one that was checked out when it was asked for. */
export function pullLatest(repo: string, branch: string | null, confirm: boolean): Promise<PullResult> {
	return inTurn(repo, async () => {
		const name = await git(['rev-parse', '--abbrev-ref', '--symbolic-full-name', '@{upstream}'], repo)
		// Without a name this is the branch's own remote: another one that is down does not matter.
		const fetched = await gitFetching(['fetch', '--prune'], repo)
		if (!fetched.ok) return { error: fetched.err || 'git fetch failed' }
		const head = await git(['symbolic-ref', '-q', '--short', 'HEAD'], repo)
		if (branch === null || head.out.trim() !== branch) return { error: `${branch ?? 'No branch'} is no longer checked out. Nothing was pulled.` }
		const counts = await git(['rev-list', '--left-right', '--count', 'HEAD...@{upstream}'], repo)
		if (!counts.ok) return { error: name.ok ? `${name.out.trim()} no longer exists on the remote.` : 'This branch has no upstream yet: push it first.' }
		const [ahead, behind] = counts.out.trim().split(/\s+/).map(Number)
		if (behind === 0) return { error: null, pulled: 0 }
		if (ahead > 0 || confirm) return { error: null, ask: true }
		const merged = await git(['merge', '--ff-only', '@{upstream}'], repo)
		return merged.ok ? { error: null, pulled: behind } : { error: merged.err || 'git merge failed' }
	})
}

const GIT_FILES = /^(HEAD|index|packed-refs|FETCH_HEAD|ORIG_HEAD|MERGE_HEAD|config|refs\/.*)$/
const SKIP_DIRS = /(^|\/)(node_modules|\.dart_tool|build|\.gradle|Pods|\.idea|\.next|dist|\.orca)(\/|$)/

/** Event-driven repo watcher (macOS FSEvents via fs.watch, zero polling, no network/fetch). */
export class RepoWatcher {
	private watchers: FSWatcher[] = []
	private repo: string | null = null
	private timer: ReturnType<typeof setTimeout> | null = null
	private pending = new Set<string>()
	private gitChanged = false
	private readonly onChange: (repo: string) => void
	quietUntil = 0

	constructor(onChange: (repo: string) => void) {
		this.onChange = onChange
	}

	/** Returns true when this call started watching `repo` (it was not watched before). */
	async watch(repo: string): Promise<boolean> {
		if (repo === this.repo) return false
		this.stop()
		this.repo = repo
		const dirs = await git(['rev-parse', '--path-format=absolute', '--git-dir', '--git-common-dir'], repo)
		if (!dirs.ok || this.repo !== repo) return true
		for (const dir of new Set(dirs.out.split('\n').filter(Boolean))) {
			this.add(dir, (rel) => { if (GIT_FILES.test(rel)) { this.gitChanged = true; this.schedule() } })
		}
		this.add(repo, (rel) => {
			if (rel === '.git' || rel.startsWith('.git/') || SKIP_DIRS.test(rel)) return
			this.pending.add(rel)
			this.schedule()
		})
		return true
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
		this.timer = setTimeout(() => void this.flush(), 300)
	}

	private async flush(): Promise<void> {
		const repo = this.repo
		const files = [...this.pending]
		const gitChanged = this.gitChanged
		this.pending.clear()
		this.gitChanged = false
		if (!repo) return
		// The quiet window hides .git writes from our own git commands; edits to worktree files always count.
		let changed = gitChanged && Date.now() >= this.quietUntil
		if (!changed && files.length > 0) {
			// Only files git does not ignore count.
			const ignored = await git(['check-ignore', '--stdin', '-z'], repo, files.join('\0') + '\0')
			const ignoredSet = new Set(ignored.out.split('\0').filter(Boolean))
			changed = files.some((f) => !ignoredSet.has(f))
		}
		if (changed) this.onChange(repo)
	}
}

// ---- CI checks, read through the GitHub CLI so Git Lines never handles a token ----
const GH_CANDIDATES = ['/opt/homebrew/bin/gh', '/usr/local/bin/gh', '/usr/bin/gh', 'gh']
// Orca's worker may not have Homebrew on PATH, so known places are tried first.
const ghPath = () => GH_CANDIDATES.find((c) => c === 'gh' || fs.existsSync(c)) as string
const FINAL_TTL = 600_000
const WAITING_TTL = 45_000
const checkCache = new Map<string, { at: number; value: CommitChecks | null }>()

export type GhQuery = (query: string, cwd: string) => Promise<RunResult>
const askGh: GhQuery = (query, cwd) => run(ghPath(), ['api', 'graphql', '--hostname', 'github.com', '-f', `query=${query}`], cwd, undefined, 15_000)

/** The repository on github.com this checkout pushes to; `origin` wins. */
async function githubRemote(repo: string): Promise<ReturnType<typeof githubRepo>> {
	const names = (await git(['remote'], repo)).out.split('\n').filter(Boolean).sort((a, b) => Number(b === 'origin') - Number(a === 'origin'))
	for (const remote of names) {
		const found = githubRepo((await git(['remote', 'get-url', remote], repo)).out)
		if (found) return found
	}
	return null
}

const runCache = new Map<string, { at: number; runs: Run[] }>()
const askRuns: GhQuery = (path, cwd) => run(ghPath(), ['api', '--hostname', 'github.com', path], cwd, undefined, 15_000)

/** Latest workflow runs. Empty when there is nothing to show, for the same reasons as loadChecks. */
export async function loadRuns(repo: string, fresh = false, ask: GhQuery = askRuns): Promise<Run[]> {
	const github = await githubRemote(repo)
	if (!github) return []
	const slug = `${github.owner}/${github.name}`
	const hit = runCache.get(slug)
	if (!fresh && hit && Date.now() - hit.at < WAITING_TTL) return hit.runs
	const res = await ask(`repos/${slug}/actions/runs?per_page=${MAX_RUNS}`, repo)
	if (!res.ok) return hit?.runs ?? []
	try {
		const runs = parseRuns(res.out)
		runCache.set(slug, { at: Date.now(), runs })
		return runs
	} catch {
		return hit?.runs ?? []
	}
}

const pullCache = new Map<string, { at: number; list: PullList }>()

/** Open pull requests, or null when GitHub can't be asked, for the same reasons as loadChecks. */
export async function loadPulls(repo: string, fresh = false, ask: GhQuery = askGh): Promise<PullList | null> {
	const github = await githubRemote(repo)
	if (!github) return null
	const slug = `${github.owner}/${github.name}`
	const hit = pullCache.get(slug)
	if (!fresh && hit && Date.now() - hit.at < WAITING_TTL) return hit.list
	const res = await ask(pullsQuery(github.owner, github.name), repo)
	if (!res.ok) return hit?.list ?? null
	try {
		const list = parsePulls(res.out)
		pullCache.set(slug, { at: Date.now(), list })
		return list
	} catch {
		return hit?.list ?? null
	}
}

/** Checks for these commits. Any problem (no gh, signed out, offline, not GitHub) just means no marks. */
export async function loadChecks(repo: string, shas: readonly string[], fresh = false, ask: GhQuery = askGh, tips: readonly string[] = shas): Promise<ChecksByCommit> {
	const github = await githubRemote(repo)
	if (!github) return {}
	const key = (sha: string) => `${github.owner}/${github.name}@${sha}`
	const wanted = shas.filter((s) => /^[0-9a-f]{40,64}$/.test(s)).slice(0, MAX_CHECKED)
	const now = Date.now()
	const stale = wanted.filter((sha) => {
		const hit = checkCache.get(key(sha))
		if (fresh || !hit) return true
		// Ask again soon only about what can still change: running checks, and a tip with none yet.
		const waiting = hit.value ? hit.value.state === 'pending' : tips.includes(sha)
		return now - hit.at >= (waiting ? WAITING_TTL : FINAL_TTL)
	})
	const batches = Array.from({ length: Math.ceil(stale.length / CHECK_BATCH) }, (_, i) => stale.slice(i * CHECK_BATCH, (i + 1) * CHECK_BATCH))
	await Promise.all(batches.map(async (batch) => {
		const res = await ask(checksQuery(github.owner, github.name, batch), repo)
		if (!res.ok) return
		try {
			const found = parseChecks(res.out, batch)
			for (const sha of batch) checkCache.set(key(sha), { at: now, value: found[sha] ?? null })
		} catch { /* not the JSON we asked for: keep what we had */ }
	}))
	const out: ChecksByCommit = {}
	for (const sha of wanted) {
		const value = checkCache.get(key(sha))?.value
		if (value) out[sha] = value
	}
	return out
}

export async function openUrl(url: string): Promise<{ error: string | null }> {
	if (!/^https:\/\/\S+$/.test(url)) return { error: 'Only https links can be opened.' }
	if (process.platform === 'win32') return { error: 'Opening links is not supported on Windows yet.' }
	return toActionResult(await run(process.platform === 'darwin' ? '/usr/bin/open' : 'xdg-open', [url]))
}
