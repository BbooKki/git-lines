import { assert, test } from 'orca/testing'
import { FIELD as F, RECORD as R, cleanPath, filterArgs, filterLogArgs, hasFilter, logArgs, searchArgs, parseStashes, parseLog, parseNameStatus, parseNumstat, parseRefs, parseShow, parseStatus, withStats } from './core/git'

test('log args show every branch, tag and HEAD, and remotes only when asked', () => {
	const all = logArgs({ max: 300, skip: 0, branches: [], remotes: true })
	assert.ok(all.includes('--branches') && all.includes('--tags') && all.includes('--remotes') && all.includes('HEAD'))
	const local = logArgs({ max: 300, skip: 0, branches: [], remotes: false })
	assert.ok(!local.includes('--remotes'))
	assert.equal(local[local.length - 1], '--')
})

test('log args never let a branch name act as an option', () => {
	const args = logArgs({ max: 10, skip: 0, branches: ['dev', '-rf'], remotes: false })
	assert.ok(args.includes('dev'))
	assert.ok(args.includes('refs/heads/-rf'))
	assert.ok(!args.includes('-rf'))
})

test('parses log records, including merges, roots and subjects with separators', () => {
	const out =
		`aaa${F}bbb ccc${F}Dylan${F}d@x${F}1700000000${F}1700000500${F}Merge pull request #1${R}\n` +
		`bbb${F}${F}Kim${F}k@x${F}1690000000${F}1690000000${F}a | b : c${R}\n`
	const commits = parseLog(out)
	assert.equal(commits.length, 2)
	assert.deepEqual(commits[0].parents, ['bbb', 'ccc'])
	assert.deepEqual(commits[1].parents, [])
	assert.equal(commits[1].subject, 'a | b : c')
	assert.equal(commits[0].date, 1700000000)
	assert.equal(commits[0].committed, 1700000500)
})

test('parses refs: peeled tags, remote HEAD skipped', () => {
	const out = [
		`111${F}${F}refs/heads/dev`,
		`222${F}${F}refs/remotes/origin/dev`,
		`333${F}${F}refs/remotes/origin/HEAD`,
		`444${F}555${F}refs/tags/v1.0`
	].join('\n')
	const refs = parseRefs(out)
	assert.deepEqual(refs.heads, [{ name: 'dev', hash: '111' }])
	assert.deepEqual(refs.remotes, [{ name: 'origin/dev', hash: '222' }])
	assert.deepEqual(refs.tags, [{ name: 'v1.0', hash: '555' }])
})

test('parses porcelain status: modified, staged add, rename, untracked', () => {
	const out = [' M lib/a.dart', 'A  lib/new.dart', 'R  lib/to.dart', 'lib/from.dart', '?? notes.txt', ''].join('\0')
	assert.deepEqual(parseStatus(out), [
		{ status: 'M', path: 'lib/a.dart', additions: null, deletions: null, staged: false, unstaged: true },
		{ status: 'A', path: 'lib/new.dart', additions: null, deletions: null, staged: true, unstaged: false },
		{ status: 'R', path: 'lib/to.dart', oldPath: 'lib/from.dart', additions: null, deletions: null, staged: true, unstaged: false },
		{ status: 'U', path: 'notes.txt', additions: null, deletions: null, staged: false, unstaged: true }
	])
})

test('parses name-status and numstat (with a rename and a binary file) and joins them', () => {
	const names = parseNameStatus(['M', 'a.ts', 'R087', 'old.ts', 'new.ts', 'A', 'logo.png', ''].join('\0'))
	assert.deepEqual(names.map((f) => [f.status, f.path, f.oldPath]), [['M', 'a.ts', undefined], ['R', 'new.ts', 'old.ts'], ['A', 'logo.png', undefined]])
	const stats = parseNumstat(['3\t1\ta.ts', '2\t2\t', 'old.ts', 'new.ts', '-\t-\tlogo.png', ''].join('\0'))
	const joined = withStats(names, stats)
	assert.deepEqual(joined.map((f) => [f.path, f.additions, f.deletions]), [['a.ts', 3, 1], ['new.ts', 2, 2], ['logo.png', null, null]])
})

test('parses show output with a multi-line body', () => {
	const info = parseShow(`abc${F}p1 p2${F}A${F}a@x${F}10${F}C${F}c@x${F}20${F}Subject\n\nBody line\n\n`)
	assert.equal(info.hash, 'abc')
	assert.deepEqual(info.parents, ['p1', 'p2'])
	assert.equal(info.body, 'Subject\n\nBody line')
	assert.equal(info.commitDate, 20)
})

// Orca refuses answers that are not plain JSON (an undefined field is enough).
const isPlainJson = (v: unknown) => JSON.stringify(JSON.parse(JSON.stringify(v))) === JSON.stringify(v) && !JSON.stringify(v, (_k, x) => (x === undefined ? '__undefined__' : x)).includes('__undefined__')

test('parsed status and diffs contain no undefined fields', () => {
	const status = parseStatus([' M a.ts', 'R  new.ts', 'old.ts', '?? n.txt', ''].join('\0'))
	const diff = parseNameStatus(['M', 'a.ts', 'R100', 'old.ts', 'new.ts', ''].join('\0'))
	assert.ok(isPlainJson(status), JSON.stringify(status))
	assert.ok(isPlainJson(diff), JSON.stringify(diff))
	assert.ok(status.every((f) => Object.values(f).every((v) => v !== undefined)))
	assert.ok(diff.every((f) => Object.values(f).every((v) => v !== undefined)))
})

test('search args: fixed-string message match, regex-escaped author, never an option', () => {
	const esc = (t: string) => t.replace(/[.*]/g, '\\$&')
	const msg = searchArgs({ query: '--all', max: 50, remotes: false }, 'message', esc)
	assert.ok(msg.includes('--grep=--all') && msg.includes('--fixed-strings') && msg.includes('-i'))
	assert.ok(!msg.includes('--all'), 'the query stays inside --grep=')
	const author = searchArgs({ query: 'a.b', max: 50, remotes: true }, 'author', esc)
	assert.ok(author.includes('--author=a\\.b') && author.includes('--remotes'))
})

test('parses stash list entries with their base commit', () => {
	const st = parseStashes([`stash@{0}${F}aaa${F}base1 idx1${F}1700000000${F}On main: wip`, `stash@{1}${F}bbb${F}base2 idx2 untr2${F}1690000000${F}WIP on dev: 123 msg`, ''].join('\n'))
	assert.deepEqual(st.map((x) => [x.ref, x.base, x.message]), [['stash@{0}', 'base1', 'On main: wip'], ['stash@{1}', 'base2', 'WIP on dev: 123 msg']])
})

test('history filter: author, whitelisted since and a path after --, never an option', () => {
	const esc = (t: string) => t.replace(/[.*]/g, '\\$&')
	const f = filterArgs({ author: ' a.b ', since: '1.week.ago', path: './lib/controller/' }, esc)
	assert.deepEqual(f.opts, ['--author=a\\.b', '--since=1.week.ago'])
	assert.deepEqual(f.paths, ['lib/controller/'])
	assert.deepEqual(filterArgs({ since: '--exec=rm' }, esc).opts, [], 'only SINCE_CHOICES values reach --since')
	const args = filterLogArgs({ path: '--all' }, false, 50, esc)
	assert.equal(args.at(-1), '--all', 'a path that looks like an option stays after --')
	assert.equal(args.at(-2), '--')
	assert.ok(!args.slice(0, -2).includes('--all'))
	assert.equal(cleanPath('  /src/core.ts '), 'src/core.ts')
	assert.equal(hasFilter({}), false)
	assert.equal(hasFilter({ author: '  ', path: './', since: 'bogus' }), false)
	assert.equal(hasFilter({ since: '1.day.ago' }), true)
})

test('search with an author filter: the author run leaves the filter author out (git ORs --author)', () => {
	const esc = (t: string) => t
	const run = searchArgs({ query: 'kim', max: 50, remotes: false }, 'author', esc, { author: 'lee', path: 'lib' })
	assert.deepEqual(run.filter((a) => a.startsWith('--author=')), ['--author=kim'])
	assert.equal(run.at(-1), 'lib')
	const msg = searchArgs({ query: 'fix', max: 50, remotes: false }, 'message', esc, { author: 'lee' })
	assert.ok(msg.includes('--author=lee') && msg.includes('--grep=fix'))
})
