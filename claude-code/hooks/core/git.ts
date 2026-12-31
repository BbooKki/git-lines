// Git command lines and parsers. Pure functions: the worker runs the commands,
// these build their arguments and read their output.

/** The pseudo-hash of the uncommitted-changes row. Lives here (no Node imports) so the panel can use it. */
export const UNCOMMITTED = '*'

export const FIELD = '\x1f'
export const RECORD = '\x1e'

export interface LogCommit {
	hash: string
	parents: string[]
	author: string
	email: string
	/** Author date, unix seconds. */
	date: number
	/** Commit date, unix seconds: the order `--date-order` sorts by, used for date groups. */
	committed: number
	subject: string
	/** GitLab merge request number, which GitLab writes below the subject. */
	mr?: number
}

export interface RefInfo {
	/** Local branches, short names. */
	heads: { name: string; hash: string }[]
	/** Remote branches, e.g. `origin/dev`. */
	remotes: { name: string; hash: string }[]
	tags: { name: string; hash: string }[]
}

export interface FileChange {
	/** A added, M modified, D deleted, R renamed, C copied, U untracked, T type change. */
	status: string
	path: string
	oldPath?: string
	additions: number | null
	deletions: number | null
	/** Working-tree files only: has changes in the index / outside it. */
	staged?: boolean
	unstaged?: boolean
}

export const LOG_FORMAT = `--format=%H${FIELD}%P${FIELD}%an${FIELD}%ae${FIELD}%at${FIELD}%ct${FIELD}%s${FIELD}%b${RECORD}`

export interface LogOptions {
	max: number
	skip: number
	/** Branch names to show; empty shows every branch. */
	branches: string[]
	remotes: boolean
}

export function logArgs(o: LogOptions): string[] {
	const args = [
		'-c', 'log.showSignature=false',
		'log', '--date-order',
		LOG_FORMAT,
		`--max-count=${o.max}`, `--skip=${o.skip}`
	]
	if (o.branches.length > 0) {
		args.push(...o.branches.map((b) => (b.startsWith('-') ? `refs/heads/${b}` : b)))
	} else {
		args.push('--branches', '--tags')
		if (o.remotes) args.push('--remotes')
		args.push('HEAD')
	}
	args.push('--')
	return args
}

export function parseLog(out: string): LogCommit[] {
	const commits: LogCommit[] = []
	for (const raw of out.split(RECORD)) {
		const rec = raw.replace(/^\n/, '')
		if (!rec) continue
		const [hash, parents, author, email, date, committed, ...rest] = rec.split(FIELD)
		const [subject = '', body = ''] = rest
		const mr = /^See merge request \S*!(\d+)\s*$/m.exec(body)
		if (!hash) continue
		commits.push({
			hash,
			parents: parents ? parents.split(' ').filter(Boolean) : [],
			author: author ?? '',
			email: email ?? '',
			date: Number(date) || 0,
			committed: Number(committed) || Number(date) || 0,
			subject,
			...(mr ? { mr: Number(mr[1]) } : {})
		})
	}
	return commits
}

export const REFS_ARGS = ['for-each-ref', `--format=%(objectname)${FIELD}%(*objectname)${FIELD}%(refname)`, 'refs/heads', 'refs/remotes', 'refs/tags']

export function parseRefs(out: string): RefInfo {
	const refs: RefInfo = { heads: [], remotes: [], tags: [] }
	for (const line of out.split('\n')) {
		if (!line) continue
		const [object, peeled, name] = line.split(FIELD)
		const hash = peeled || object
		if (name.startsWith('refs/heads/')) refs.heads.push({ name: name.slice(11), hash })
		else if (name.startsWith('refs/remotes/')) {
			const short = name.slice(13)
			if (!short.endsWith('/HEAD')) refs.remotes.push({ name: short, hash })
		} else if (name.startsWith('refs/tags/')) refs.tags.push({ name: name.slice(10), hash })
	}
	return refs
}

/** `git status --porcelain=v1 -z`: one FileChange per path, staged or not. */
export function parseStatus(out: string): FileChange[] {
	const files: FileChange[] = []
	const parts = out.split('\0')
	for (let i = 0; i < parts.length; i++) {
		const entry = parts[i]
		if (entry.length < 4) continue
		const x = entry[0]
		const y = entry[1]
		const path = entry.slice(3)
		if (x === '?' && y === '?') {
			files.push({ status: 'U', path, additions: null, deletions: null, staged: false, unstaged: true })
			continue
		}
		if (x === '!' ) continue
		let status = x !== ' ' ? x : y
		if (status === 'U' || (x === 'A' && y === 'A') || (x === 'D' && y === 'D')) status = 'M' // unmerged: show as modified
		// Orca only carries JSON: leave oldPath out rather than set it to undefined.
		const file: FileChange = { status, path, additions: null, deletions: null, staged: x !== ' ', unstaged: y !== ' ' }
		if (x === 'R' || x === 'C') file.oldPath = parts[++i]
		files.push(file)
	}
	return files
}

/** The other name of a staged rename. A copy leaves its original alone, so it has none. */
export const renamedFrom = (f: FileChange): { oldPath?: string } => (f.status === 'R' && f.oldPath ? { oldPath: f.oldPath } : {})

/** `--name-status -z` output of diff / diff-tree. */
export function parseNameStatus(out: string): FileChange[] {
	const files: FileChange[] = []
	const parts = out.split('\0').filter((p, i, all) => !(p === '' && i === all.length - 1))
	for (let i = 0; i < parts.length; i++) {
		const code = parts[i]
		if (!code) continue
		const status = code[0]
		if (status === 'R' || status === 'C') {
			files.push({ status, oldPath: parts[i + 1], path: parts[i + 2], additions: null, deletions: null })
			i += 2
		} else {
			files.push({ status, path: parts[i + 1], additions: null, deletions: null })
			i += 1
		}
	}
	return files
}

/** `--numstat -z`: added/deleted per path (binary files report null). */
export function parseNumstat(out: string): Map<string, { additions: number | null; deletions: number | null }> {
	const stats = new Map<string, { additions: number | null; deletions: number | null }>()
	const parts = out.split('\0')
	for (let i = 0; i < parts.length; i++) {
		const head = parts[i]
		if (!head) continue
		const [a, d, path] = head.split('\t')
		const additions = a === '-' ? null : Number(a)
		const deletions = d === '-' ? null : Number(d)
		if (path === '' || path === undefined) {
			// Rename: path is in the next two parts (old, new).
			const newPath = parts[i + 2]
			i += 2
			if (newPath !== undefined) stats.set(newPath, { additions, deletions })
		} else {
			stats.set(path, { additions, deletions })
		}
	}
	return stats
}

export function withStats(files: FileChange[], stats: ReturnType<typeof parseNumstat>): FileChange[] {
	return files.map((f) => {
		const s = stats.get(f.path)
		return s ? { ...f, ...s } : f
	})
}

export const SHOW_FORMAT = `%H${FIELD}%P${FIELD}%an${FIELD}%ae${FIELD}%at${FIELD}%cn${FIELD}%ce${FIELD}%ct${FIELD}%B`

export interface CommitInfo {
	hash: string
	parents: string[]
	author: string
	authorEmail: string
	authorDate: number
	committer: string
	committerEmail: string
	commitDate: number
	body: string
}

export function parseShow(out: string): CommitInfo {
	const [hash, parents, author, authorEmail, ad, committer, committerEmail, cd, ...body] = out.split(FIELD)
	return {
		hash: hash.trim(),
		parents: parents ? parents.split(' ').filter(Boolean) : [],
		author,
		authorEmail,
		authorDate: Number(ad) || 0,
		committer,
		committerEmail,
		commitDate: Number(cd) || 0,
		body: body.join(FIELD).replace(/\s+$/, '')
	}
}

export interface SearchOptions {
	query: string
	max: number
	remotes: boolean
}

/** History filters (like IntelliJ's log filters): all optional, combined with AND. */
export interface HistoryFilter {
	/** Name or email, case-insensitive substring. */
	author?: string
	/** A file or folder, relative to the repo root. */
	path?: string
	/** One of the SINCE_CHOICES keys ('' = any time). */
	since?: string
}

/** Date choices offered by the panel; only these values ever reach `git log --since`. */
export const SINCE_CHOICES: Record<string, string> = {
	'': 'Any time',
	'1.day.ago': 'Last 24 hours',
	'1.week.ago': 'Last 7 days',
	'1.month.ago': 'Last 30 days',
	'3.months.ago': 'Last 3 months',
	'1.year.ago': 'Last year'
}

/** The path as git expects it after `--`: trimmed, without ./ or a leading slash. Empty means no path filter. */
export function cleanPath(path: string | undefined): string {
	return (path ?? '').trim().replace(/^(\.\/)+/, '').replace(/^\/+/, '')
}

export function hasFilter(f: HistoryFilter | undefined): boolean {
	return !!f && (!!f.author?.trim() || !!cleanPath(f.path) || !!(f.since && f.since in SINCE_CHOICES))
}

/** Options before the revisions, and paths after `--`. Values stay inside `--x=` or after `--`, never options. */
export function filterArgs(f: HistoryFilter | undefined, escape: (t: string) => string, withAuthor = true): { opts: string[]; paths: string[] } {
	const opts: string[] = []
	const author = f?.author?.trim()
	if (author && withAuthor) opts.push(`--author=${escape(author)}`)
	if (f?.since && f.since in SINCE_CHOICES) opts.push(`--since=${f.since}`)
	const path = cleanPath(f?.path)
	return { opts, paths: path ? [path] : [] }
}

/**
 * Log runs, merged by the worker: message matches and author matches (case-insensitive), narrowed by the
 * filter. In the author run the filter's author is left out (git ORs two --author flags); the worker re-checks it.
 */
export function searchArgs(o: SearchOptions, kind: 'message' | 'author', escape: (t: string) => string, f?: HistoryFilter): string[] {
	const revs = ['--branches', '--tags', ...(o.remotes ? ['--remotes'] : []), 'HEAD']
	const match = kind === 'message' ? ['--fixed-strings', `--grep=${o.query}`] : [`--author=${escape(o.query)}`]
	const { opts, paths } = filterArgs(f, escape, kind === 'message')
	return ['-c', 'log.showSignature=false', 'log', '--date-order', '-i', ...match, ...opts, LOG_FORMAT, `--max-count=${o.max}`, ...revs, '--', ...paths]
}

/** History narrowed by a filter alone (no search text). */
export function filterLogArgs(f: HistoryFilter, remotes: boolean, max: number, escape: (t: string) => string): string[] {
	const revs = ['--branches', '--tags', ...(remotes ? ['--remotes'] : []), 'HEAD']
	const { opts, paths } = filterArgs(f, escape)
	return ['-c', 'log.showSignature=false', 'log', '--date-order', '-i', ...opts, LOG_FORMAT, `--max-count=${max}`, ...revs, '--', ...paths]
}

export interface StashEntry {
	/** stash@{n} */
	ref: string
	hash: string
	/** The commit the stash was made on. */
	base: string
	message: string
	/** Unix seconds. */
	created: number
}

export const STASH_ARGS = ['stash', 'list', `--format=%gd${FIELD}%H${FIELD}%P${FIELD}%ct${FIELD}%gs`]

export function parseStashes(out: string): StashEntry[] {
	return out.split('\n').filter(Boolean).map((line) => {
		const [ref, hash, parents, created, ...msg] = line.split(FIELD)
		return { ref, hash, base: (parents || '').split(' ')[0] ?? '', created: Number(created) || 0, message: msg.join(FIELD) }
	}).filter((s) => /^stash@\{\d+\}$/.test(s.ref) && s.base)
}
