// Display helpers for commit rows: merge subjects and date groups. Pure, unit-tested.

export interface MergeInfo {
	/** Badge text: `PR #174` or `Merge`. */
	badge: string
	/** What was merged, e.g. `fix/APP-1360-offline-nonfatal`. */
	branch: string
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
	// Weeks start on Monday.
	const weekday = (now.getDay() + 6) % 7
	const startOfWeek = startOfDay - weekday * 86400000
	if (t >= startOfWeek) return 'This week'
	if (t >= startOfWeek - 7 * 86400000) return 'Last week'
	const d = new Date(t)
	const month = d.toLocaleString('en-US', { month: 'long' })
	return d.getFullYear() === now.getFullYear() ? month : `${month} ${d.getFullYear()}`
}

/** Short time for a row: "14:05" today, "Mon" this week, "Dec 8" this year, else "Dec 8, 2025". */
export function shortTime(seconds: number, nowMs: number): string {
	const group = dateGroup(seconds, nowMs)
	const d = new Date(seconds * 1000)
	if (group === 'Today' || group === 'Yesterday') return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
	if (group === 'This week') return d.toLocaleString('en-US', { weekday: 'short' })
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
