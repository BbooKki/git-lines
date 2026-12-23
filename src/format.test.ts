import { assert, test } from 'orca/testing'
import { authorSuggestions, buildFileTree, dateGroup, escapeRegex, looksLikeHash, mergeInfo, nameParts, repeatsLocalBranch, shortTime } from './core/format'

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

test('only a remote label with its local branch on the same commit counts as a repeat', () => {
	const local = [{ kind: 'head', name: 'fix/date' }, { kind: 'tag', name: 'v1' }]
	assert.equal(repeatsLocalBranch('origin/fix/date', local), true)
	assert.equal(repeatsLocalBranch('origin/release-notes', local), false)
	assert.equal(repeatsLocalBranch('origin/v1', local), false, 'a tag is not a local branch')
	assert.equal(repeatsLocalBranch('origin/fix/date', [{ kind: 'head', name: 'date' }]), false, 'only the remote name is dropped')
})

test('long branch names squeeze the part that repeats, not the ticket number or the last word', () => {
	const show = (name: string, remote = false) => nameParts(name, remote).map((p) => (p.role === 'end' ? p.text : `${p.role}:${p.text}`)).join('|')
	assert.equal(show('fix/APP-1415-stored-photo-delete'), 'folder:fix/|key:APP-|number:1415|words:-stored-photo|more:-delete')
	assert.equal(show('origin/fix/APP-1415-stored-photo-delete', true), 'key:origin/fix/|key:APP-|number:1415|words:-stored-photo|more:-delete')
	assert.equal(show('APP-1415-stored-photo-delete'), 'key:APP-|number:1415|words:-stored-photo|more:-delete')
	assert.equal(show('fix/APP-1361-internationalization'), 'folder:fix/|key:APP-|number:1361|more:-internationalization')
	assert.equal(show('feature/survey-draft-autosave'), 'start:feature/survey-draft-|autosave')
	assert.equal(show('feature/verylongnamewithoutanydashes'), 'start:feature/verylongnamewithou|tanydashes')
	assert.equal(show('main'), 'main')
	assert.equal(show('release/2026-12'), 'release/2026-12')
	for (const name of ['fix/APP-1415-x-long-name', 'release/2026-12-hotfix', 'dependabot/npm_and_yarn/vite-7.1.2', 'feature/ends-with-dash-']) assert.equal(nameParts(name).map((p) => p.text).join(''), name)
})
