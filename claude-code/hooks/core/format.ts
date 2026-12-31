// Display helpers for commit rows: merge subjects and date groups. Pure, unit-tested.

export interface MergeInfo {
	/** Badge text: `PR #174`, `MR !12` or `Merge`. */
	badge: string
	/** What was merged, e.g. `fix/APP-1360-offline-nonfatal`. */
	branch: string
}

/** `origin/dev` beside a local `dev` on the same commit adds nothing, so narrow panels may shrink it to an icon. */
export function repeatsLocalBranch(remote: string, refsOnCommit: { kind: string; name: string }[]): boolean {
	return refsOnCommit.some((r) => r.kind === 'head' && remote.endsWith(`/${r.name}`) && !remote.slice(0, -r.name.length - 1).includes('/'))
}

export type NamePart = { text: string; role: 'folder' | 'key' | 'number' | 'words' | 'more' | 'start' | 'end' }

/**
 * A long branch name in parts, so a narrow label can drop what repeats and keep what tells branches apart:
 * the ticket number (`fix/` `APP-` `1415` `-stored-photo` `-delete`), else the last word (`feature/survey-` `autosave`).
 * Only whole words are dropped: `words` is what a medium label has room for, `more` the rest.
 */
export function nameParts(name: string, remote = false): NamePart[] {
	if (name.length <= 16) return [{ text: name, role: 'end' }]
	const ticket = /^(.*\/)?([A-Za-z][A-Za-z0-9]*[-_])(\d+)((?:[-_].*)?)$/.exec(name)
	if (ticket) {
		const [, folder = '', key, number, rest] = ticket
		let words = ''
		for (const word of rest.match(/[-_][^-_]*/g) ?? []) {
			if (words.length + word.length > 14) break
			words += word
		}
		const parts: NamePart[] = [
			{ text: folder, role: remote ? 'key' : 'folder' }, { text: key, role: 'key' }, { text: number, role: 'number' },
			{ text: words, role: 'words' }, { text: rest.slice(words.length), role: 'more' }
		]
		return parts.filter((p) => p.text)
	}
	const cut = Math.max(name.lastIndexOf('-') + 1, name.lastIndexOf('/') + 1, name.length - 10)
	return cut >= name.length || cut < 6 ? [{ text: name, role: 'end' }] : [{ text: name.slice(0, cut), role: 'start' }, { text: name.slice(cut), role: 'end' }]
}

/** Recognises the merge subjects GitHub, Bitbucket and plain git (and GitLab's "Merge branch") write. */
export function mergeInfo(subject: string): MergeInfo | null {
	let m = /^Merge pull request #(\d+) from (\S+)/.exec(subject) // GitHub
	if (m) return { badge: `PR #${m[1]}`, branch: stripOwner(m[2]) }
	m = /^Merged in (\S+) \(pull request #(\d+)\)/.exec(subject) // Bitbucket
	if (m) return { badge: `PR #${m[2]}`, branch: m[1] }
	m = /^Merge (?:remote-tracking )?branch '([^']+)'/.exec(subject) // git merge
	if (m) return { badge: 'Merge', branch: m[1] }
	return null
}

/** What a commit brought in: a merge, or on GitHub a squashed pull request (`title`), whose subject ends in its number. */
export function landedInfo(c: { subject: string; parents: readonly string[]; mr?: number }, github: boolean): (MergeInfo & { title?: true }) | null {
	const merge = mergeInfo(c.subject)
	if (merge) return c.mr && merge.badge === 'Merge' ? { ...merge, badge: `MR !${c.mr}` } : merge
	const squash = github && c.parents.length === 1 ? /^(.*\S) \(#(\d+)\)$/.exec(c.subject) : null
	return squash ? { badge: `PR #${squash[2]}`, branch: squash[1], title: true } : null
}

/** `org-name/fix/x` -> `fix/x`: GitHub prefixes the source repo owner. */
function stripOwner(ref: string): string {
	const slash = ref.indexOf('/')
	return slash === -1 ? ref : ref.slice(slash + 1)
}

/** The header a commit falls under, from its commit time (seconds) and now (ms). */
export function dateGroup(seconds: number, nowMs: number): string {
	const now = new Date(nowMs)
	const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
	const t = seconds * 1000
	if (t >= startOfDay) return 'Today'
	if (t >= startOfDay - 86400000) return 'Yesterday'
	if (t >= new Date(now.getFullYear(), now.getMonth(), 1).getTime()) return 'This month'
	const d = new Date(t)
	const month = d.toLocaleString('en-US', { month: 'long' })
	return d.getFullYear() === now.getFullYear() ? month : `${month} ${d.getFullYear()}`
}

/** Short time for a row: "14:05" today and yesterday, "Dec 8" this year, else "Dec 8, 2025". */
export function shortTime(seconds: number, nowMs: number): string {
	const group = dateGroup(seconds, nowMs)
	const d = new Date(seconds * 1000)
	if (group === 'Today' || group === 'Yesterday') return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
	const sameYear = d.getFullYear() === new Date(nowMs).getFullYear()
	return d.toLocaleString('en-US', sameYear ? { month: 'short', day: 'numeric' } : { month: 'short', day: 'numeric', year: 'numeric' })
}

/** Escapes text for use inside a git regular expression (`--author`). */
export function escapeRegex(text: string): string {
	return text.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&')
}

/** A query that could be (part of) a commit hash. */
export function looksLikeHash(query: string): boolean {
	return /^[0-9a-f]{4,40}$/i.test(query)
}

/** A changed-files tree: folders (single-child chains compacted, like `lib/service/pairing`) then files. */
export type FileTree<F extends { path: string }> =
	| { kind: 'dir'; name: string; path: string; count: number; children: FileTree<F>[] }
	| { kind: 'file'; name: string; file: F }

export function buildFileTree<F extends { path: string }>(files: readonly F[]): FileTree<F>[] {
	type Dir = { dirs: Map<string, Dir>; files: F[] }
	const root: Dir = { dirs: new Map(), files: [] }
	for (const f of files) {
		const parts = f.path.split('/')
		let at = root
		for (const part of parts.slice(0, -1)) {
			if (!at.dirs.has(part)) at.dirs.set(part, { dirs: new Map(), files: [] })
			at = at.dirs.get(part) as Dir
		}
		at.files.push(f)
	}
	const count = (d: Dir): number => d.files.length + [...d.dirs.values()].reduce((n, x) => n + count(x), 0)
	const toNodes = (d: Dir, prefix: string): FileTree<F>[] => {
		const dirs = [...d.dirs.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([name, sub]): FileTree<F> => {
			let label = name, path = prefix + name, node = sub
			// Compact a chain of folders that only contain one folder.
			while (node.files.length === 0 && node.dirs.size === 1) {
				const [childName, child] = [...node.dirs.entries()][0]
				label += `/${childName}`; path += `/${childName}`; node = child
			}
			return { kind: 'dir', name: label, path, count: count(node), children: toNodes(node, `${path}/`) }
		})
		const leaves = [...d.files].sort((a, b) => a.path.localeCompare(b.path)).map((f): FileTree<F> => ({ kind: 'file', name: f.path.split('/').pop() as string, file: f }))
		return [...dirs, ...leaves]
	}
	return toNodes(root, '')
}

/**
 * Author suggestions for the filter box: spellings that differ only in case ("dylan" / "Dylan") become one entry
 * (the most-used spelling), names containing the typed text match, prefix matches first, then the most active.
 */
export function authorSuggestions(authors: readonly string[], typed: string, limit = 8): string[] {
	const q = typed.trim().toLowerCase()
	if (!q) return []
	const byKey = new Map<string, Map<string, number>>()
	for (const a of authors) {
		const key = a.trim().toLowerCase()
		if (!key) continue
		const spellings = byKey.get(key) ?? new Map<string, number>()
		spellings.set(a, (spellings.get(a) ?? 0) + 1)
		byKey.set(key, spellings)
	}
	const people = [...byKey.entries()].map(([key, spellings]) => {
		const [name] = [...spellings.entries()].sort((x, y) => y[1] - x[1] || x[0].localeCompare(y[0]))[0]
		const count = [...spellings.values()].reduce((n, c) => n + c, 0)
		return { key, name, count }
	})
	return people
		.filter((p) => p.key.includes(q) && p.key !== q)
		.sort((x, y) => Number(y.key.startsWith(q)) - Number(x.key.startsWith(q)) || y.count - x.count || x.name.localeCompare(y.name))
		.slice(0, limit)
		.map((p) => p.name)
}
