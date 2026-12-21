import { assert, test } from 'orca/testing'
import { authorSuggestions, buildFileTree, dateGroup, escapeRegex, hidePullRequestMerges, looksLikeHash, mergeInfo, shortTime } from './core/format'

test('merge subjects become a badge and the merged branch', () => {
	assert.deepEqual(mergeInfo('Merge pull request #174 from acme/fix/APP-1360-offline-nonfatal'), { badge: 'PR #174', branch: 'fix/APP-1360-offline-nonfatal' })
	assert.deepEqual(mergeInfo('Merged in feature/login (pull request #12)'), { badge: 'PR #12', branch: 'feature/login' })
	assert.deepEqual(mergeInfo("Merge branch 'feature/x' into 'main'"), { badge: 'Merge', branch: 'feature/x' })
	assert.deepEqual(mergeInfo("Merge remote-tracking branch 'origin/dev'"), { badge: 'Merge', branch: 'origin/dev' })
	assert.equal(mergeInfo('Fix merge conflicts in parser'), null)
})

// Wednesday 16 Dec 2026, 14:00 local time.
const NOW = new Date(2026, 11, 16, 14, 0).getTime()
const at = (y: number, mo: number, d: number, h = 12) => new Date(y, mo, d, h).getTime() / 1000

test('date groups: today, yesterday, this month, then month names', () => {
	assert.equal(dateGroup(at(2026, 11, 16, 9), NOW), 'Today')
	assert.equal(dateGroup(at(2026, 11, 15), NOW), 'Yesterday')
	assert.equal(dateGroup(at(2026, 11, 14), NOW), 'This month')
	assert.equal(dateGroup(at(2026, 11, 1, 0), NOW), 'This month')
	assert.equal(dateGroup(at(2026, 10, 30, 23), NOW), 'November')
	assert.equal(dateGroup(at(2025, 10, 20), NOW), 'November 2025')
	// On the 1st, yesterday is last month but still "Yesterday".
	const DEC1 = new Date(2026, 11, 1, 10).getTime()
	assert.equal(dateGroup(at(2026, 10, 30), DEC1), 'Yesterday')
	assert.equal(dateGroup(at(2026, 10, 29), DEC1), 'November')
})

test('short times get coarser with age', () => {
	assert.equal(shortTime(new Date(2026, 11, 16, 9, 5).getTime() / 1000, NOW), '09:05')
	assert.equal(shortTime(at(2026, 11, 14), NOW), 'Dec 14')
	assert.equal(shortTime(at(2026, 11, 8), NOW), 'Dec 8')
	assert.equal(shortTime(at(2025, 10, 20), NOW), 'Nov 20, 2025')
})

test('search helpers', () => {
	assert.equal(escapeRegex('a.b*(c)'), 'a\\.b\\*\\(c\\)')
	assert.ok(looksLikeHash('5e18545'))
	assert.ok(!looksLikeHash('APP-1360'))
	assert.ok(!looksLikeHash('abc'))
})

test('file tree: folders first, single-folder chains compacted, counts per folder', () => {
	const tree = buildFileTree([
		{ path: 'lib/service/pairing/health_data_api_call.dart' },
		{ path: 'test/service/pairing/upload_test.dart' },
		{ path: 'test/service/pairing/sendyn_test.dart' },
		{ path: 'README.md' }
	])
	assert.deepEqual(tree.map((n) => (n.kind === 'dir' ? `${n.name}/ (${n.count})` : n.name)), ['lib/service/pairing/ (1)', 'test/service/pairing/ (2)', 'README.md'])
	const test = tree[1]
	assert.ok(test.kind === 'dir' && test.path === 'test/service/pairing')
	if (test.kind === 'dir') assert.deepEqual(test.children.map((n) => n.name), ['sendyn_test.dart', 'upload_test.dart'])
})

test('file tree keeps a folder that has both files and sub-folders', () => {
	const tree = buildFileTree([{ path: 'src/a.ts' }, { path: 'src/ui/b.ts' }])
	assert.equal(tree.length, 1)
	const src = tree[0]
	assert.ok(src.kind === 'dir' && src.name === 'src' && src.count === 2)
	if (src.kind === 'dir') assert.deepEqual(src.children.map((n) => n.name), ['ui', 'a.ts'])
})

test('author suggestions merge case-only spellings, match anywhere, rank prefix then activity', () => {
	const authors = ['dylan', 'Dylan', 'dylan', 'Kim Dyl', 'Lee', 'Lee', 'Lee', 'Lee']
	assert.deepEqual(authorSuggestions(authors, 'dyl'), ['dylan', 'Kim Dyl'], 'one dylan (most used spelling), prefix match first')
	assert.deepEqual(authorSuggestions(authors, 'E'), ['Lee'])
	assert.deepEqual(authorSuggestions(authors, '  '), [], 'nothing typed: no list')
	assert.deepEqual(authorSuggestions(authors, 'lee'), [], 'an exact match needs no suggestion')
	assert.equal(authorSuggestions(Array.from({ length: 20 }, (_, i) => `a${i}`), 'a').length, 8)
})

test('hiding PR merges keeps the graph connected and keeps labelled ones', () => {
	const c = (hash: string, parents: string[], subject = 'work') => ({ hash, parents, subject })
	// m2 -> PR#2(p2) -> m1 ; PR#2 merges f2. PR#1(p1) is a branch tip and stays.
	const log = [
		c('p1', ['m2', 'f1'], 'Merge pull request #1 from acme/feature/one'),
		c('m2', ['p2']),
		c('p2', ['m1', 'f2'], 'Merge pull request #2 from acme/feature/two'),
		c('f2', ['m1']),
		c('m1', []),
		c('f1', ['m1']),
		c('x', ['m1', 'f1'], "Merge branch 'feature/one'")
	]
	const r = hidePullRequestMerges(log, new Set(['p1']))
	assert.equal(r.hidden, 1)
	assert.deepEqual(r.commits.map((x) => x.hash), ['p1', 'm2', 'f2', 'm1', 'f1', 'x'])
	assert.deepEqual(r.commits.find((x) => x.hash === 'm2')?.parents, ['m1', 'f2'], 'child takes the hidden merge\'s parents')
	assert.equal(r.commits.find((x) => x.hash === 'p1')?.subject.startsWith('Merge pull request'), true, 'a labelled PR merge stays')
	assert.equal(hidePullRequestMerges(log, new Set()).hidden, 2)
	// Two PR merges in a row: the child skips both.
	const chain = [c('top', ['a']), c('a', ['b', 'x1'], 'Merge pull request #3 from o/x'), c('b', ['base', 'x2'], 'Merge pull request #4 from o/y'), c('x1', ['base']), c('x2', ['base']), c('base', [])]
	assert.deepEqual(hidePullRequestMerges(chain, new Set()).commits[0].parents, ['base', 'x2', 'x1'])
})
