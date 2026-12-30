import { APPEARANCES, DEFAULT_PANEL_THEME, GRAPH_CHOICES, GRAPH_THEMES, isLight, moveOldMono, PANEL_THEMES, parseAppearance, parsePanelTheme, resolveGraphTheme } from '../src/core/themes.ts'
import { detectGraphTheme } from './image_graph.ts'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { test } from 'node:test'
import {
	contrast, detectColorMode, DIFF_ADD_HEX, DIFF_DEL_HEX, fg, fitLine, HEADER_HEX, MUTED_HEX, rgbTo256, setLightBackground, SEL_BG_HEX, bg, sliceCols, STASH_HEX,
	stripAnsi, TAG_HEX, TEXT_HEX, textHex, truncateText, UNCOMMITTED_HEX, visibleWidth
} from './ansi.ts'
import { backgroundFromEnv, parseBackgroundReply } from './background.ts'
import { frameUpdate, imageFits, parseInputKeys } from './app.ts'
import { renderDetailsView, renderDiffView, renderFooterBar, renderGraphNode, renderGraphView, renderHeaderBar, renderHelpView, laneHex, setGraphTheme } from './render.ts'

const NOW_SEC = 1_765_872_000
const NOW_MS = NOW_SEC * 1000
const DAY = 86_400

test('graph view renders sample repo structure: date group, HEAD, connector, merge PR badge, and branches', () => {
	const page = {
		commits: [
			{
				hash: '171cdb9000000000000000000000000000000000',
				parents: ['966c4c9000000000000000000000000000000000', '5e18545000000000000000000000000000000000'],
				author: 'Dylan',
				email: 'dylan@example.com',
				date: NOW_SEC - DAY,
				committed: NOW_SEC - DAY,
				subject: 'Merge pull request #174 from org/fix/TICKET-1360-dio-nonfatal'
			},
			{
				hash: '5e18545000000000000000000000000000000000',
				parents: ['966c4c9000000000000000000000000000000000'],
				author: 'dylan',
				email: 'dylan@example.com',
				date: NOW_SEC - DAY,
				committed: NOW_SEC - DAY,
				subject: 'stop reporting offline API failures'
			},
			{
				hash: '966c4c9000000000000000000000000000000000',
				parents: ['aaaa000000000000000000000000000000000000', 'bbbb000000000000000000000000000000000000'],
				author: 'Dylan',
				email: 'dylan@example.com',
				date: NOW_SEC - DAY - 3600,
				committed: NOW_SEC - DAY - 3600,
				subject: 'Merge pull request #173 from org/fix/TICKET-1359-today-controller-teardown'
			}
		],
		refs: {
			heads: [
				{ name: 'dev', hash: '171cdb9000000000000000000000000000000000' },
				{ name: 'fix/TICKET-1360-dio-nonfatal', hash: '5e18545000000000000000000000000000000000' }
			],
			remotes: [
				{ name: 'origin/dev', hash: '171cdb9000000000000000000000000000000000' }
			],
			tags: []
		},
		head: {
			hash: '171cdb9000000000000000000000000000000000',
			branch: 'dev',
			upstream: 'origin/dev',
			ahead: 0,
			behind: 0
		},
		stashes: [],
		uncommitted: 0
	}

	const { lines, itemLineMap } = renderGraphView(page, {
		width: 115,
		selectedIndex: 0,
		mode: 'none',
		now: NOW_MS
	})

	assert.deepEqual(itemLineMap, [1, 2, 3], 'no connector rows between commits')
	assert.equal(lines[0].trim(), 'YESTERDAY')
	assert.ok(lines[1].includes('◇─╮'), 'the fork is drawn on the HEAD row: ' + lines[1])
	assert.ok(lines[1].includes('[dev]'))
	assert.ok(lines[1].includes('┆origin/dev┆'))
	assert.ok(lines[1].includes('PR #174'))
	assert.ok(lines[1].includes('171cdb9'))
	assert.ok(lines[2].includes('│ ●'), lines[2])
	assert.ok(lines[2].includes('stop reporting offline API failures'))
	// 966c4c9 is a merge: the fix/1360 lane comes down into it and its second parent leaves down the same
	// column, so that lane both joins and continues: a tee.
	assert.ok(lines[3].includes('○─┤'), 'the merge is drawn on the merge row: ' + lines[3])
	assert.ok(lines[3].includes('PR #173'))

	const hiddenRemotes = renderGraphView(page, {
		width: 115,
		selectedIndex: 0,
		mode: 'none',
		now: NOW_MS,
		showRemotes: false
	})
	assert.ok(!hiddenRemotes.lines[1].includes('┆origin/dev┆'), 'remote label should be hidden when showRemotes is false')
})

test('date group headers preserve active vertical lane lines instead of cutting through them', () => {
	const page = {
		commits: [
			{
				hash: 'aaaa111100000000000000000000000000000000',
				parents: ['bbbb222200000000000000000000000000000000'],
				author: 'Dylan',
				email: 'd@e.com',
				date: NOW_SEC - DAY,
				committed: NOW_SEC - DAY,
				subject: 'yesterday commit'
			},
			{
				hash: 'bbbb222200000000000000000000000000000000',
				parents: [],
				author: 'Dylan',
				email: 'd@e.com',
				date: NOW_SEC - 10 * DAY,
				committed: NOW_SEC - 10 * DAY,
				subject: 'older commit'
			}
		],
		refs: { heads: [], remotes: [], tags: [] },
		head: { hash: 'aaaa111100000000000000000000000000000000', branch: 'dev', upstream: null, ahead: 0, behind: 0 },
		stashes: [],
		uncommitted: 0
	}
	const { lines } = renderGraphView(page, { width: 80, selectedIndex: -1, mode: 'none', now: NOW_MS })
	assert.equal(lines[0], '    YESTERDAY')
	assert.ok(lines[2].startsWith(' │  '), `expected continuous lane line on date group header, got: ${JSON.stringify(lines[2])}`)
})

test('graph view shows uncommitted row and stash square', () => {
	const page = {
		commits: [
			{
				hash: 'aaaa111000000000000000000000000000000000',
				parents: [],
				author: 'Dylan',
				email: 'dylan@example.com',
				date: NOW_SEC - 60,
				committed: NOW_SEC - 60,
				subject: 'WIP stash'
			}
		],
		refs: { heads: [], remotes: [], tags: [] },
		head: { hash: 'bbbb222000000000000000000000000000000000', branch: 'dev', upstream: null, ahead: 0, behind: 0 },
		stashes: [{ ref: 'stash@{0}', hash: 'aaaa111000000000000000000000000000000000', base: 'bbbb222', message: 'WIP', created: NOW_SEC - 60 }],
		uncommitted: 3
	}

	const { lines, itemLineMap } = renderGraphView(page, {
		width: 80,
		selectedIndex: 0,
		mode: 'none',
		now: NOW_MS
	})

	assert.deepEqual(itemLineMap, [0, 2])
	assert.ok(lines[0].includes('◌'))
	assert.ok(lines[0].includes('Uncommitted changes (3 files)'))
	assert.ok(lines[1].startsWith(' ┆  '), `expected dashed uncommitted connector on date header, got: ${JSON.stringify(lines[1])}`)
	assert.ok(lines[2].includes('■'))
	assert.ok(lines[2].includes('■ stash@{0}'))

	const colored = renderGraphView(page, { width: 80, selectedIndex: 0, mode: 'truecolor', now: NOW_MS })
	assert.ok(colored.lines[1].includes('\x1b[38;2;251;191;36m┆'), 'uncommitted connector should be amber #fbbf24')
})

test('details view renders labeled metadata and file tree', () => {
	const info = {
		hash: '171cdb9000000000000000000000000000000000',
		parents: ['966c4c9000000000000000000000000000000000'],
		author: 'Dylan',
		authorEmail: 'dylan@example.com',
		authorDate: NOW_SEC - 3600,
		committer: 'Dylan',
		committerEmail: 'dylan@example.com',
		commitDate: NOW_SEC - 3600,
		body: 'fix: handle offline dio errors\n\nDetailed explanation line.'
	}
	const files = [
		{ path: 'src/core/runner.ts', status: 'M', additions: 10, deletions: 2 },
		{ path: 'tui/render.ts', status: 'A', additions: 50, deletions: 0 }
	]
	const refs = {
		heads: [{ name: 'dev', hash: '171cdb9000000000000000000000000000000000' }],
		remotes: [],
		tags: []
	}

	const out = renderDetailsView(info, files, refs, { width: 80, selectedFileIndex: 1, mode: 'none' })
	const joined = out.lines.join('\n')
	assert.ok(joined.includes('Commit:'))
	assert.ok(joined.includes('Parent:'))
	assert.ok(joined.includes('Author:'))
	assert.ok(joined.includes('Date:'))
	assert.ok(joined.includes('Branches:'))
	assert.ok(joined.includes('Detailed explanation line.'))
	assert.ok(joined.includes('Files (2)'))
	assert.equal(out.fileEntries.length, 2)
})

test('diff view renders colorized diff lines and truncation notice', () => {
	const diff = [
		'diff --git a/a.ts b/a.ts',
		'@@ -1,2 +1,2 @@',
		'-const oldVal = 1',
		'+const newVal = 2'
	].join('\n')
	const lines = renderDiffView(diff, {
		path: 'a.ts',
		hash: '171cdb900000',
		fileIndex: 0,
		totalFiles: 2,
		truncated: true,
		width: 80,
		mode: 'truecolor'
	})
	const joined = lines.join('\n')
	assert.ok(joined.includes('a.ts (171cdb9) [1/2]'))
	assert.ok(joined.includes('\x1b[38;2;'))
	assert.ok(stripAnsi(joined).includes('diff truncated at 400 KB'))
})

test('color mode supports truecolor, 256-color fallback, and NO_COLOR', () => {
	assert.equal(detectColorMode({ COLORTERM: 'truecolor' }), 'truecolor')
	assert.equal(detectColorMode({ TERM: 'xterm-256color', TERM_PROGRAM: 'Apple_Terminal' }), '256')
	assert.equal(detectColorMode({ NO_COLOR: '1' }), 'none')
	assert.equal(rgbTo256(201, 162, 39), 179)

	const barTrue = renderHeaderBar({
		repoName: 'git-lines', branch: 'dev', upstream: 'origin/dev', ahead: 1, behind: 0,
		remotes: false, searchQuery: null, inProgress: null, width: 80, mode: 'truecolor'
	})
	const bar256 = renderHeaderBar({
		repoName: 'git-lines', branch: 'dev', upstream: 'origin/dev', ahead: 1, behind: 0,
		remotes: false, searchQuery: null, inProgress: null, width: 80, mode: '256'
	})
	assert.ok(barTrue.includes('\x1b[38;2;'))
	assert.ok(bar256.includes('\x1b[38;5;'))
	assert.equal(renderHelpView('none').length > 5, true)
})

test('width helpers handle Korean/CJK double-width characters accurately', () => {
	assert.equal(visibleWidth('이용 정지'), 9)
	assert.equal(truncateText('이용 정지 예고', 6), '이용 …')
})

test('parseInputKeys splits bundled arrow keys, SS3 keys, and SGR mouse wheel events', () => {
	assert.deepEqual(parseInputKeys('\x1b[B\x1b[B\x1b[B'), ['\x1b[B', '\x1b[B', '\x1b[B'])
	assert.deepEqual(parseInputKeys('\x1bOA\x1bOBq'), ['\x1b[A', '\x1b[B', 'q'])
	// A left press becomes a click (for the details buttons); its release is ignored.
	assert.deepEqual(parseInputKeys('\x1b[<64;12;8M\x1b[<65;12;8M\x1b[<0;12;8M\x1b[<0;12;8m'), ['wheel-up', 'wheel-down', 'click:12;8'])
	assert.deepEqual(parseInputKeys('\x1b'), ['\x1b'])
})

// Joins drawn on the commit row with solid box-drawing (two characters per lane).
const seg = (fromCol: number, fromY: 'top' | 'mid', toCol: number, toY: 'mid' | 'bottom', color: number) => ({ fromCol, fromY, toCol, toY, color })
const node = (row: Parameters<typeof renderGraphNode>[0], width: number, head = false, merge = false) =>
	renderGraphNode(row, width, { isHead: head, isMerge: merge, isSide: false }, 'none')

test('two branches forking from one commit step through rounded corners: ◆─╮─╮', () => {
	const row = { col: 0, color: 0, segments: [seg(0, 'mid', 0, 'bottom', 0), seg(0, 'mid', 1, 'bottom', 1), seg(0, 'mid', 2, 'bottom', 2)] }
	assert.equal(node(row, 3, true), '◆─╮─╮')
})

test('a merge crossing a pass-through lane uses ┼: ○─┼─╯', () => {
	const row = { col: 0, color: 0, segments: [seg(0, 'top', 0, 'mid', 0), seg(1, 'top', 1, 'bottom', 1), seg(2, 'top', 0, 'mid', 2), seg(0, 'mid', 0, 'bottom', 0)] }
	assert.equal(node(row, 3, false, true), '○─┼─╯')
})

test('merges and forks to the left use ╰ and ╭; pass-through lanes stay │', () => {
	const left = { col: 2, color: 2, segments: [seg(0, 'top', 0, 'bottom', 0), seg(1, 'top', 2, 'mid', 1)] }
	assert.equal(node(left, 3), '│ ╰─●')
	const fork = { col: 1, color: 1, segments: [seg(1, 'mid', 0, 'bottom', 1)] }
	assert.equal(node(fork, 2), '╭─●')
})

test('a lane that merges in and forks off on the same row becomes a tee', () => {
	const row = { col: 0, color: 0, segments: [seg(1, 'top', 0, 'mid', 1), seg(0, 'mid', 1, 'bottom', 2)] }
	assert.equal(node(row, 2), '●─┤')
})

// --- Narrow windows: no line may be wider than the window, or the terminal wraps it into the row below. ---

function narrowPage() {
	const commit = (n: number, parents: string[], subject: string) => ({
		hash: `${n}`.repeat(40).slice(0, 40),
		parents,
		author: 'Somebody With A Long Name',
		email: 'a@example.com',
		date: NOW_SEC - n * 3600,
		committed: NOW_SEC - n * 3600,
		subject
	})
	return {
		commits: [
			commit(1, ['2'.repeat(40), '3'.repeat(40)], 'Merge pull request #12 from org/feature/very-long-branch-name-here'),
			commit(2, ['4'.repeat(40)], 'a fairly long commit subject that will not fit in a narrow window'),
			commit(3, ['4'.repeat(40)], 'side branch work'),
			commit(4, [], 'initial commit')
		],
		refs: { heads: [{ name: 'main', hash: '1'.repeat(40) }], remotes: [{ name: 'origin/main', hash: '1'.repeat(40) }], tags: [] },
		head: { hash: '1'.repeat(40), branch: 'main', upstream: 'origin/main', ahead: 2, behind: 1 },
		stashes: [],
		uncommitted: 3
	}
}

for (const mode of ['none', 'truecolor'] as const) {
	test(`graph rows, header and footer never exceed the window width (${mode})`, () => {
		for (const width of [30, 45, 60, 100]) {
			const { lines } = renderGraphView(narrowPage(), { width, selectedIndex: 1, mode, now: NOW_MS })
			lines.forEach((l, i) => assert.ok(visibleWidth(fitLine(l, width)) <= width, `w${width} row ${i}`))
			const header = renderHeaderBar({ repoName: 'my-app', branch: 'main', upstream: 'origin/main', ahead: 2, behind: 1, remotes: true, searchQuery: null, inProgress: null, width, mode })
			assert.ok(visibleWidth(header) <= width, `header at ${width}: ${visibleWidth(header)}`)
			for (const view of ['graph', 'details', 'diff', 'help', 'settings', 'actions', 'confirm', 'prompt', 'search-input'] as const) {
				const footer = renderFooterBar({ view, statusText: '200+ commits · M: load more', searchDraft: 'abc', version: '1.2.3', width, mode })
				assert.ok(visibleWidth(footer) <= width, `footer ${view} at ${width}: ${visibleWidth(footer)}`)
			}
		}
	})
}

test('commit rows drop author, then time, then hash as the window narrows; the subject stays', () => {
	const row = (width: number) => stripAnsi(renderGraphView(narrowPage(), { width, selectedIndex: -1, mode: 'none', now: NOW_MS }).lines[3])
	const wide = row(100)
	assert.ok(wide.includes('Somebody'), wide)
	assert.ok(wide.includes('2222222'), wide)
	const mid = row(45)
	assert.ok(!mid.includes('Somebody'), 'author dropped at 45: ' + mid)
	assert.ok(mid.includes('15:00') && mid.includes('2222222'), 'time and hash kept at 45: ' + mid)
	const narrow = row(30)
	assert.ok(!narrow.includes('15:00') && narrow.includes('2222222'), 'time dropped, hash kept at 30: ' + narrow)
	const tiny = row(22)
	assert.ok(!tiny.includes('2222222'), 'hash dropped at 22: ' + tiny)
	assert.ok(tiny.includes('a fairly'), 'subject kept at 22: ' + tiny)
})

test('footer keeps the status visible and shortens the key hints instead', () => {
	const footer = stripAnsi(renderFooterBar({ view: 'graph', statusText: '120 commits', width: 50, mode: 'truecolor' }))
	assert.ok(footer.includes('120 commits'), footer)
	assert.ok(footer.includes('↑↓/jk move') && footer.includes('? help') && footer.includes('q quit'), footer)
	assert.ok(!footer.includes('…'), 'whole hints are dropped, never cut mid-word: ' + footer)
	assert.equal(visibleWidth(footer), 50)
})

test('footer ends with the version, which gives way first in a narrow window', () => {
	const footer = (width: number, statusText = '200+ commits', view: 'graph' | 'help' = 'graph') => stripAnsi(renderFooterBar({ view, statusText, version: '1.2.3', width, mode: 'none' }))
	assert.match(footer(100), /200\+ commits · v1\.2\.3\s*$/)
	assert.match(footer(100, '', 'help'), /[^·] v1\.2\.3\s*$/)
	const narrow = footer(50)
	assert.ok(!narrow.includes('v1.2.3') && narrow.includes('200+ commits') && narrow.includes('q quit'), narrow)
})

test('graph footer advertises h HEAD, B branches and b this branch when there is room', () => {
	const footer = stripAnsi(renderFooterBar({ view: 'graph', statusText: 'HEAD ↓ 23 · h · 200+ commits', width: 200, mode: 'none' }))
	assert.ok(footer.includes('h HEAD') && footer.includes('B branches') && footer.includes('b this branch'), footer)
	assert.ok(footer.includes('HEAD ↓ 23 · h'), footer)
})

test('your branch label marks the current commit; a HEAD badge shows only when detached', () => {
	const page = narrowPage()
	const count = (p: Parameters<typeof renderGraphView>[0]) => renderGraphView(p, { width: 120, selectedIndex: -1, mode: 'none', now: NOW_MS }).lines.filter((l) => /\bHEAD\b/.test(l)).length
	assert.equal(count({ ...page, head: { ...page.head, branch: 'main' } }), 0)
	assert.equal(count({ ...page, head: { ...page.head, branch: null } }), 1)
})

test('on a light terminal every text colour is readable, also on the selected row', () => {
	setLightBackground(true)
	try {
		for (const hex of [TEXT_HEX, MUTED_HEX, HEADER_HEX, TAG_HEX, UNCOMMITTED_HEX, STASH_HEX, DIFF_ADD_HEX, DIFF_DEL_HEX, ...Object.values(GRAPH_THEMES).flat()]) {
			assert.ok(contrast(textHex(hex), '#dde5ef') >= 4.5, hex)
		}
	} finally { setLightBackground(false) }
	assert.equal(textHex(TAG_HEX), TAG_HEX, 'dark terminals keep the original colours')
})

test('background reply: white and black, both endings, and silence', () => {
	assert.equal(parseBackgroundReply('\x1b]11;rgb:ffff/ffff/ffff\x07')?.tone, 'light')
	assert.equal(parseBackgroundReply('\x1b]11;rgb:1b/1b/26\x1b\\')?.tone, 'dark')
	assert.equal(parseBackgroundReply('j'), null)
	assert.equal(backgroundFromEnv({ COLORFGBG: '0;15' }), 'light')
	assert.equal(backgroundFromEnv({}), 'dark')
	assert.deepEqual(parseInputKeys('\x1b]11;rgb:ffff/ffff/ffff\x07j'), ['j'], 'a late reply must not press keys')
})

test('header shows "only <branch>" while the branch filter is on', () => {
	const on = stripAnsi(renderHeaderBar({ repoName: 'r', branch: 'dev', upstream: null, ahead: 0, behind: 0, remotes: true, branchOnly: 'dev', searchQuery: null, inProgress: null, width: 100, mode: 'none' }))
	assert.ok(on.includes('only dev'), on)
	const off = stripAnsi(renderHeaderBar({ repoName: 'r', branch: 'dev', upstream: null, ahead: 0, behind: 0, remotes: true, branchOnly: null, searchQuery: null, inProgress: null, width: 100, mode: 'none' }))
	assert.ok(!off.includes('only'), off)
})

test('help lists the h and b keys', () => {
	const help = renderHelpView('none').join('\n')
	assert.ok(help.includes('Jump to your current commit (HEAD)') && help.includes('Show only this branch'), help)
})

test('fitLine clips by terminal columns, keeps colour codes, and resets after a cut', () => {
	assert.equal(fitLine('hello', 10), 'hello')
	assert.equal(fitLine('hello world', 5), 'hello')
	assert.equal(fitLine('한글자', 3), '한', 'a wide character that does not fully fit is left out')
	const red = '\x1b[31mred text\x1b[0m'
	const cut = fitLine(red, 3)
	assert.equal(stripAnsi(cut), 'red')
	assert.ok(cut.startsWith('\x1b[31m') && cut.endsWith('\x1b[0m'), JSON.stringify(cut))
	assert.equal(fitLine('anything', 0), '')
})

test('the graph picture is used only when it leaves room for a subject', () => {
	assert.equal(imageFits(5, 100), true)
	assert.equal(imageFits(5, 20), true)
	assert.equal(imageFits(5, 19), false)
	assert.equal(imageFits(30, 40), false)
})

test('the checked-out branch is the only filled label; without colour it keeps its brackets', () => {
	const commit = (hash: string, parents: string[]) => ({ hash, parents, author: 'A', email: 'a@b.c', date: NOW_SEC, committed: NOW_SEC, subject: 'work' })
	const page = {
		commits: [commit('h1', ['h2']), commit('h2', [])],
		refs: { heads: [{ name: 'dev', hash: 'h1' }, { name: 'main', hash: 'h1' }, { name: 'old', hash: 'h2' }], remotes: [{ name: 'origin/dev', hash: 'h1' }], tags: [] },
		head: { hash: 'h1', branch: 'dev', upstream: null, ahead: 0, behind: 0 },
		stashes: [],
		uncommitted: 0
	}
	const view = (mode: 'none' | '256' | 'truecolor', selectedIndex = -1) => renderGraphView(page, { width: 120, selectedIndex, mode, now: NOW_MS }).lines.join('\n')
	for (const mode of ['256', 'truecolor'] as const) {
		assert.equal(view(mode).split('\x1b[48;').length - 1, 1, 'one filled label')
		for (const selected of [-1, 0]) {
			const out = view(mode, selected)
			assert.ok(out.includes(`${bg(laneHex(0), mode)}${fg('#0d1117', mode)}\x1b[1m dev \x1b[0m`), out)
			assert.ok(stripAnsi(out).includes(' dev  [main] ┆origin/dev┆'), stripAnsi(out))
		}
	}
	assert.ok(view('none').includes('[dev] [main]'))
})

test('remote labels use the lane colour, not grey; important branches are bold, local or remote', () => {
	const page = narrowPage()
	page.refs = {
		heads: [{ name: 'main', hash: '1'.repeat(40) }, { name: 'feature/x', hash: '2'.repeat(40) }],
		remotes: [{ name: 'origin/main', hash: '1'.repeat(40) }, { name: 'origin/release/1.2', hash: '2'.repeat(40) }, { name: 'origin/fix/y', hash: '3'.repeat(40) }],
		tags: []
	}
	const lines = renderGraphView(page, { width: 160, selectedIndex: -1, mode: 'truecolor', now: NOW_MS }).lines
	const grey = fg('#8b949e', 'truecolor')
	const labelCodes = (label: string) => {
		const line = lines.find((l) => stripAnsi(l).includes(label))
		assert.ok(line, `${label} is drawn`)
		const at = line!.indexOf(label)
		return line!.slice(line!.lastIndexOf('\x1b[0m', at) + 1, at)
	}
	for (const r of ['┆origin/main┆', '┆origin/release/1.2┆', '┆origin/fix/y┆']) {
		assert.ok(!labelCodes(r).includes(grey), `${r} is not grey`)
		assert.ok(!labelCodes(r).includes('\x1b[2m'), `${r} is not dimmed`)
	}
	assert.ok(labelCodes('┆origin/main┆').includes('\x1b[1m'), 'origin/main is bold (protected pattern)')
	assert.ok(labelCodes('┆origin/release/1.2┆').includes('\x1b[1m'), 'origin/release/* is bold')
	assert.ok(!labelCodes('┆origin/fix/y┆').includes('\x1b[1m'), 'an ordinary remote branch is not bold')
	assert.ok(!labelCodes('[feature/x]').includes('\x1b[1m'), 'an ordinary local branch is not bold')
	const custom = renderGraphView(page, { width: 160, selectedIndex: -1, mode: 'truecolor', now: NOW_MS, important: ['fix/*'] }).lines
	const fixLine = custom.find((l) => stripAnsi(l).includes('┆origin/fix/y┆'))!
	assert.ok(fixLine.slice(0, fixLine.indexOf('┆origin/fix/y┆')).endsWith('\x1b[1m') || /\x1b\[1m[^┆]*$/.test(fixLine.slice(0, fixLine.indexOf('┆origin/fix/y┆'))), 'the protected-branch setting decides what is important')
})

test('theme settings offer only names the code knows, and auto follows the panel theme', () => {
	const manifest = JSON.parse(fs.readFileSync('orca-plugin.json', 'utf8')) // tests run from the repo root
	const setting = (key: string) => manifest.contributes.settings.find((s: { key: string }) => s.key === key)
	assert.deepEqual(setting('panelTheme').enum, [...PANEL_THEMES])
	assert.equal(setting('panelTheme').default, DEFAULT_PANEL_THEME)
	assert.deepEqual(setting('graphTheme').enum, [...GRAPH_CHOICES])
	for (const name of setting('graphTheme').enum.slice(1)) assert.equal(resolveGraphTheme(name, 'tokyo', false), name)
	assert.equal(parsePanelTheme('nope'), 'clear-glass')
	assert.equal(parsePanelTheme('classic'), 'classic')
	assert.equal(resolveGraphTheme('auto', 'classic', false), 'vivid')
	assert.equal(resolveGraphTheme('auto', 'tokyo', true), 'tokyo')
	assert.equal(resolveGraphTheme(undefined, 'clear-glass', true), 'clear-glass-light')
	assert.equal(resolveGraphTheme('auto', 'clear-glass', false), 'clear-glass')
	assert.equal(resolveGraphTheme('auto', 'charcoal', true), 'charcoal-light')
	for (const theme of PANEL_THEMES) {
		assert.equal(resolveGraphTheme('mono', theme, false), 'mono')
		assert.equal(resolveGraphTheme('mono', theme, true), 'mono-light')
	}
})

test('a saved choice that no longer exists (earth) follows the theme again', () => {
	assert.equal(resolveGraphTheme('earth', 'tokyo', false), 'tokyo')
	assert.equal(resolveGraphTheme('earth', 'clear-glass', true), 'clear-glass-light')
	assert.equal(detectGraphTheme(['--theme=earth'], {}), 'vivid')
})

test('people who used the old mono theme keep their greys: clear-glass with mono colours', () => {
	assert.deepEqual(moveOldMono({ panelTheme: 'mono', graphTheme: 'vivid', showCiMarks: true }), { panelTheme: 'clear-glass', graphTheme: 'mono' })
	assert.equal(moveOldMono({ panelTheme: 'tokyo', graphTheme: 'mono' }), null)
	assert.equal(moveOldMono({}), null)
})

test('light or dark: auto follows Orca, a choice wins, dark-only themes stay dark', () => {
	const manifest = JSON.parse(fs.readFileSync('orca-plugin.json', 'utf8'))
	assert.deepEqual(manifest.contributes.settings.find((s: { key: string }) => s.key === 'panelAppearance').enum, [...APPEARANCES])
	assert.equal(parseAppearance(undefined), 'auto')
	assert.equal(isLight('classic', 'auto', true), true)
	assert.equal(isLight('classic', 'auto', false), false)
	assert.equal(isLight('clear-glass', 'light', false), true)
	assert.equal(isLight('classic', 'dark', true), false)
	assert.equal(isLight('tokyo', 'light', true), false)
})

test('line colours made for a panel theme are easy to tell apart', () => {
	const oklab = (hex: string) => {
		const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
		const [l, m, s] = [0.4122 * r + 0.5363 * g + 0.0515 * b, 0.2119 * r + 0.6807 * g + 0.1074 * b, 0.0883 * r + 0.2817 * g + 0.63 * b].map(Math.cbrt)
		return [0.2105 * l + 0.7936 * m - 0.0041 * s, 1.978 * l - 2.4286 * m + 0.4506 * s, 0.0259 * l + 0.7828 * m - 0.8087 * s]
	}
	for (const name of ['midnight', 'tokyo', 'charcoal', 'charcoal-light', 'clear-glass', 'clear-glass-light', 'mono', 'mono-light', 'frosted-glass'] as const) {
		const lab = GRAPH_THEMES[name].map(oklab)
		lab.forEach((a, i) => lab.slice(i + 1).forEach((b, j) => {
			const distance = 100 * Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
			assert.ok(distance > 6, `${name}: lines ${i} and ${i + j + 1} are only ${distance.toFixed(1)} apart`)
		}))
	}
})

test('every panel theme but classic has styles, and none uses a gradient', () => {
	const SKINS = fs.readFileSync('src/skins.ts', 'utf8')
	for (const t of PANEL_THEMES) assert.equal(SKINS.includes(`[data-theme="${t}"]`), t !== 'classic', t)
	assert.ok(!SKINS.includes('gradient('))
	assert.match(SKINS, /\$\{b\} \.gl-banner \{ background: [^}]*var\(--orca-background\)\); \}/, 'glass lists scroll under the banner, so it must be solid')
})

test('setGraphTheme recolours lanes; flag beats env, unknown names fall back to vivid', () => {
	assert.equal(detectGraphTheme([], {}), 'vivid')
	assert.equal(detectGraphTheme(['--theme=colorblind'], { GIT_LINES_THEME: 'pastel' }), 'colorblind')
	assert.equal(detectGraphTheme([], { GIT_LINES_THEME: 'Pastel' }), 'pastel')
	assert.equal(detectGraphTheme(['--theme=toString'], {}), 'vivid')
	assert.equal(detectGraphTheme(['--colors=mono'], { GIT_LINES_THEME: 'pastel' }), 'mono')
	assert.equal(detectGraphTheme(['--theme=pastel', '--colors=mono'], {}), 'mono')
	try {
		setGraphTheme('colorblind')
		assert.equal(laneHex(1), GRAPH_THEMES.colorblind[1])
		assert.equal(laneHex(5), GRAPH_THEMES.colorblind[5])
		for (let i = 1; i < 40; i++) {
			assert.ok(laneHex(i) !== GRAPH_THEMES.colorblind[0], `branch ${i} must not take the main line's colour`)
			assert.ok(laneHex(i) !== laneHex(i + 1), `neighbours ${i} and ${i + 1} differ`)
		}
	} finally { setGraphTheme('vivid') }
})

test('remotes toggle is o, refresh is r: in the help and the footer', () => {
	const help = renderHelpView('none').join('\n')
	assert.ok(help.includes('Show / hide remote branches (origin)') && help.includes('Refresh repository'), help)
	assert.ok(!help.includes('Toggle remote branches'), 'old r = remotes entry is gone')
	const footer = stripAnsi(renderFooterBar({ view: 'graph', statusText: '', width: 200, mode: 'none' }))
	assert.ok(footer.includes('o remotes') && footer.includes('r refresh'), footer)
})

test('sliceCols cuts by visible columns and keeps the colour in effect at the cut', () => {
	assert.equal(sliceCols('hello world', 6), 'world')
	assert.equal(sliceCols('hello world', 0, 5), 'hello')
	const red = '\x1b[31mabc\x1b[0mdef'
	assert.equal(sliceCols(red, 1, 4), '\x1b[31mbc\x1b[0md\x1b[0m')
	assert.equal(stripAnsi(sliceCols('한글ab', 2)), '글ab')
	assert.equal(stripAnsi(sliceCols('한글ab', 1)), '글ab', 'a wide char cut in half is left out')
})

test('frameUpdate rewrites only changed rows, and in picture mode starts right of the graph', () => {
	const prev = ['header', ' ┆  row one', ' ┆  row two', ' ┆  row three', 'footer']
	const next = ['header', ' ┆  row one', ' ┆  ROW TWO', ' ┆  row three', 'footer!']
	const full = frameUpdate(prev, next, { full: true, imageCols: 2, bodyRows: 3 })
	assert.ok(full.startsWith('\x1b[H') && full.includes('row one') && full.includes('header'), 'full redraw writes everything')
	const text = frameUpdate(prev, next, { full: false, imageCols: 0, bodyRows: 3 })
	assert.equal(text, '\x1b[3;1H\x1b[2K ┆  ROW TWO\x1b[5;1H\x1b[2Kfooter!', 'text mode: whole changed rows only')
	const image = frameUpdate(prev, next, { full: false, imageCols: 2, bodyRows: 3 })
	assert.equal(image, '\x1b[3;4H\x1b[K ROW TWO\x1b[5;1H\x1b[2Kfooter!', 'picture mode: body row rewritten from column 4, the graph cells (2-3) untouched')
	assert.ok(!image.includes('row one') && !image.includes('header'), 'unchanged rows are not sent')
	assert.equal(frameUpdate(prev, prev, { full: false, imageCols: 2, bodyRows: 3 }), '', 'nothing changed: nothing sent')
})

test('the selected row is visible on any terminal background, also with 256 colours', () => {
	try {
		// #212733 is Terminal.app's Clear Dark; the old fixed colour was #222732.
		for (const [back, light] of [['#212733', false], ['#000000', false], ['#1a1b26', false], ['#282c34', false], ['#ffffff', true], ['#fdf6e3', true]] as const) {
			setLightBackground(light, back)
			const [r, g, b] = (/48;2;(\d+);(\d+);(\d+)m/.exec(bg(SEL_BG_HEX, 'truecolor')) ?? []).slice(1).map(Number)
			const row = `#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')}`
			assert.ok(contrast(row, back) > 1.14, `${row} on ${back}: ${contrast(row, back)}`)
			assert.ok(Number(/48;5;(\d+)m/.exec(bg(SEL_BG_HEX, '256'))?.[1]) >= 231)
		}
	} finally { setLightBackground(false) }
})

test('a merge with a long pull request number keeps the author, time and hash columns in line', () => {
	const page = narrowPage()
	page.commits[0].subject = 'Merge pull request #12845 from org/feature/very-long-branch-name-here'
	for (let width = 30; width <= 120; width++) {
		const { lines, itemLineMap } = renderGraphView(page, { width, selectedIndex: -1, mode: 'truecolor', now: NOW_MS })
		const ends = itemLineMap.slice(1).map((i) => stripAnsi(lines[i])).filter((l) => /(\d)\1{6}\s*$/.test(l)).map((l) => visibleWidth(l.trimEnd()))
		assert.equal(new Set(ends).size <= 1, true, `width ${width}: rows end at ${ends.join(', ')}`)
	}
})

test('the uncommitted line runs down to your commit, not to a newer commit of another branch', () => {
	const page = narrowPage()
	const [merge, second, side, root] = page.commits
	page.commits = [{ ...merge, parents: [second.hash], subject: 'other work' }, second, side, root]
	page.head.hash = side.hash
	const graph = () => {
		const { lines, itemLineMap } = renderGraphView(page, { width: 100, selectedIndex: -1, mode: 'none', now: NOW_MS })
		return itemLineMap.map((i) => lines[i].slice(1, 4))
	}
	assert.deepEqual(graph(), ['◌  ', '┆ ●', '┆ ●', '◆ │', '●─╯'])
	page.head.hash = merge.hash
	assert.deepEqual(graph(), ['◌  ', '◆  ', '●  ', '│ ●', '●─╯'])
	page.head.hash = 'e'.repeat(40) // older than the loaded commits
	assert.deepEqual(graph().slice(0, 2), ['◌  ', '┆ ●'])
	page.head.hash = null as unknown as string // no commit yet
	assert.deepEqual(graph().slice(0, 2), ['◌  ', '●  '])
})

test('columns line up on every row and labels adapt to the window', () => {
	const names = ['main', 'fix/APP-1415-stored-photo-delete']
	const page = {
		...narrowPage(),
		refs: {
			heads: [{ name: names[0], hash: '1'.repeat(40) }, { name: names[1], hash: '2'.repeat(40) }],
			remotes: [{ name: `origin/${names[0]}`, hash: '1'.repeat(40) }, { name: `origin/${names[1]}`, hash: '2'.repeat(40) }], tags: []
		}
	}
	const checks = Object.fromEntries(page.commits.map((c) => [c.hash, { state: 'success' as const, checks: [] }]))
	const rows = (width: number) => renderGraphView(page, { width, selectedIndex: -1, mode: 'none', now: NOW_MS, checks }).lines.filter((l) => l.includes('✓'))
	for (const width of [30, 45, 60, 80, 100, 120, 180]) {
		const at = new Set(rows(width).map((l) => visibleWidth(l.slice(0, l.indexOf('✓')))))
		assert.equal(at.size, 1, `one CI column at ${width}: ${[...at]}`)
		rows(width).forEach((l) => assert.ok(visibleWidth(l) <= width, `fits ${width}: ${l}`))
	}
	assert.ok(rows(180)[1].includes(`[${names[1]}]`), 'whole name in a wide window')
	assert.ok(rows(100)[1].includes('1415'), 'a shortened label keeps its ticket number: ' + rows(100)[1])
	assert.ok(rows(60)[1].includes('1415'), rows(60)[1])
})

test('mono: the graph has no colour at all, and a failed check is the brightest mark', () => {
	const coloured = (s: string) => [...s.matchAll(/\x1b\[[34]8;2;(\d+);(\d+);(\d+)m/g)].filter(([, r, g, b]) => Math.max(+r, +g, +b) - Math.min(+r, +g, +b) > 24)
	const checks = Object.fromEntries(narrowPage().commits.map((c, i) => [c.hash, { state: i ? 'success' as const : 'failure' as const, checks: [] }]))
	const view = () => renderGraphView(narrowPage(), { width: 120, selectedIndex: -1, mode: 'truecolor', now: NOW_MS, checks }).lines.join('\n')
	assert.ok(coloured(view()).length > 1)
	setGraphTheme('mono')
	try {
		assert.deepEqual(coloured(view()).map((m) => m.slice(1).join()), [])
		assert.ok(view().includes(`${fg(TEXT_HEX, 'truecolor')}\x1b[1m✗`))
		setLightBackground(true)
		assert.equal(laneHex(0), GRAPH_THEMES['mono-light'][0])
		assert.ok(view().includes('\x1b[48;2;22;22;22m\x1b[38;2;255;255;255m'), 'the current branch is white on black')
	} finally { setLightBackground(false); setGraphTheme('vivid') }
})

test('mono: a merged branch you are still on keeps the main line\'s colour, so it stands out from the grey ones', () => {
	const commit = (hash: string, parents: string[]) => ({ hash, parents, author: 'A', email: 'a@b.c', date: NOW_SEC, committed: NOW_SEC, subject: 'work' })
	const page = {
		commits: [commit('m1', ['b1', 'h1']), commit('h1', ['b1']), commit('b1', [])],
		refs: { heads: [{ name: 'fix/login', hash: 'h1' }], remotes: [{ name: 'origin/dev', hash: 'm1' }], tags: [] },
		head: { hash: 'h1', branch: 'fix/login', upstream: null, ahead: 0, behind: 0 },
		stashes: [],
		uncommitted: 0
	}
	const view = () => renderGraphView(page, { width: 120, selectedIndex: -1, mode: 'truecolor', now: NOW_MS }).lines.join('\n')
	const marks = (hex: string) => [view().includes(`${fg(hex, 'truecolor')}\x1b[1m◆`), view().includes(bg(hex, 'truecolor'))]
	assert.deepEqual(marks(laneHex(1)), [true, true], 'with colours the branch keeps its own')
	setGraphTheme('mono')
	try {
		for (const light of [false, true]) {
			setLightBackground(light)
			assert.deepEqual(marks(laneHex(0)), [true, true], `light: ${light}`)
		}
	} finally { setLightBackground(false); setGraphTheme('vivid') }
})
