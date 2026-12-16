import { assert, test } from 'orca/testing'
import { dateGroup, escapeRegex, looksLikeHash, mergeInfo, shortTime } from './format'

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

test('date groups: today, yesterday, this week, last week, month, older year', () => {
	assert.equal(dateGroup(at(2026, 11, 16, 9), NOW), 'Today')
	assert.equal(dateGroup(at(2026, 11, 15), NOW), 'Yesterday')
	assert.equal(dateGroup(at(2026, 11, 14), NOW), 'This week') // Monday
	assert.equal(dateGroup(at(2026, 11, 13), NOW), 'Last week') // Sunday before
	assert.equal(dateGroup(at(2026, 11, 7), NOW), 'Last week') // Monday of last week
	assert.equal(dateGroup(at(2026, 11, 6), NOW), 'December')
	assert.equal(dateGroup(at(2026, 10, 20), NOW), 'November')
	assert.equal(dateGroup(at(2025, 10, 20), NOW), 'November 2025')
})

test('short times get coarser with age', () => {
	assert.equal(shortTime(new Date(2026, 11, 16, 9, 5).getTime() / 1000, NOW), '09:05')
	assert.equal(shortTime(at(2026, 11, 14), NOW), 'Mon')
	assert.equal(shortTime(at(2026, 11, 8), NOW), 'Dec 8')
	assert.equal(shortTime(at(2025, 10, 20), NOW), 'Nov 20, 2025')
})

test('search helpers', () => {
	assert.equal(escapeRegex('a.b*(c)'), 'a\\.b\\*\\(c\\)')
	assert.ok(looksLikeHash('5e18545'))
	assert.ok(!looksLikeHash('APP-1360'))
	assert.ok(!looksLikeHash('abc'))
})
