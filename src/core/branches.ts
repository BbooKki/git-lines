// The branch finder: every branch with its last commit, newest first. Pure functions, no Node imports.
import { FIELD } from './git.ts'

export interface Branch {
	/** Short name: `dev` or `origin/dev`. */
	name: string
	remote: boolean
	hash: string
	/** Commit date of the last commit, unix seconds. */
	date: number
	subject: string
}

export const BRANCHES_ARGS = [
	'for-each-ref', '--sort=-committerdate',
	`--format=%(refname)${FIELD}%(objectname)${FIELD}%(committerdate:unix)${FIELD}%(subject)`, 'refs/heads', 'refs/remotes'
]

/** `origin/dev` on the same commit as `dev` says nothing new, so it is left out. */
export function parseBranches(out: string): Branch[] {
	const all: Branch[] = []
	for (const line of out.split('\n')) {
		const [ref, hash, date, ...subject] = line.split(FIELD)
		const remote = ref.startsWith('refs/remotes/')
		if (!hash || (remote && ref.endsWith('/HEAD'))) continue
		all.push({ name: ref.slice(remote ? 13 : 11), remote, hash, date: Number(date) || 0, subject: subject.join(FIELD) })
	}
	const local = new Set(all.filter((b) => !b.remote).map((b) => `${b.hash} ${b.name}`))
	return all.filter((b) => !b.remote || !local.has(`${b.hash} ${b.name.slice(b.name.indexOf('/') + 1)}`))
}

/** Branches containing every typed word, in any order. A name that starts with the text comes first; else newest first. */
export function findBranches(branches: readonly Branch[], query: string, current: string | null): Branch[] {
	const words = query.toLowerCase().split(/\s+/).filter(Boolean)
	const rank = (b: Branch): number => {
		if (!words.length) return !b.remote && b.name === current ? 0 : 1
		const name = b.name.toLowerCase()
		return name === words[0] ? 0 : name.startsWith(words[0]) || name.slice(name.lastIndexOf('/') + 1).startsWith(words[0]) ? 1 : 2
	}
	return branches
		.filter((b) => words.every((w) => b.name.toLowerCase().includes(w)))
		.map((b, i) => ({ b, i, r: rank(b) }))
		.sort((x, y) => x.r - y.r || x.i - y.i)
		.map((x) => x.b)
}
