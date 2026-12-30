// Pure "lines out" renderers for the Git Lines TUI (no TTY / stdout side effects).
import { CHECK_GLYPH, CHECK_WORD, duration, rowChecks, type CheckState, type CiPlace, type Run, type ChecksByCommit, type CommitChecks } from '../src/core/checks.ts'
import { SETTINGS, settingWord, type Settings } from './settings.ts'
import { DEFAULT_HEAD_DOT, type HeadDot } from '../src/core/head_dot.ts'
import { headLane, themeColor, type GraphTheme } from '../src/core/themes.ts'
import { DEFAULT_PROTECTED, isProtected } from '../src/core/actions.ts'
import { PULL_SHORT, PULL_WORD, pullBy, pullsAt, type Pull, type PullList, type PullState } from '../src/core/prs.ts'
import { buildFileTree, dateGroup, landedInfo, nameParts, repeatsLocalBranch, shortTime, type FileTree } from '../src/core/format.ts'
import type { Branch } from '../src/core/branches.ts'
import { UNCOMMITTED, type CommitInfo, type FileChange, type LogCommit, type RefInfo, type StashEntry } from '../src/core/git.ts'
import { SIDE, layoutGraph, type Row } from '../src/core/graph.ts'
import type { RepoPage } from '../src/core/runner.ts'
import {
	BADGE_PR_HEX, BOLD, DIFF_ADD_HEX, DIFF_DEL_HEX, DIFF_HUNK_HEX, DIM, HEADER_HEX,
	LANE_HEX, MUTED_HEX, RESET, SEL_BG_HEX, STASH_HEX, TAG_HEX, TEXT_HEX, UNCOMMITTED_HEX, UNCOMMITTED_TEXT_HEX,
	bg, fg, fitLine, padLeft, padRight, style, truncateText, visibleWidth, type ColorMode, isLightBackground, onFill, setMonoText
} from './ansi.ts'
import type { MenuEntry, QuickButton } from './actions_menu.ts'
import type { GraphMode, GraphRowDescriptor } from './image_graph.ts'
import type { Update } from './update_check.ts'

export interface ListItem {
	kind: 'uncommitted' | 'commit'
	hash: string
	commit?: LogCommit
	stash?: StashEntry
}

/** Fewest subject columns a commit row keeps before it starts hiding author / time / hash. */
/** The author, time and hash columns: width, and the least room labels and message need beside them. */
const META = [{ cols: 12, needs: 32 }, { cols: 6, needs: 20 }, { cols: 7, needs: 12 }]
const MIN_LABEL = 8

export function buildItems(page: Pick<RepoPage, 'commits' | 'stashes' | 'uncommitted'>): ListItem[] {
	const items: ListItem[] = []
	if (page.uncommitted > 0) {
		items.push({ kind: 'uncommitted', hash: UNCOMMITTED })
	}
	const stashByHash = new Map(page.stashes.map((s) => [s.hash, s]))
	for (const c of page.commits) {
		items.push({ kind: 'commit', hash: c.hash, commit: c, stash: stashByHash.get(c.hash) })
	}
	return items
}

let graphTheme: GraphTheme = 'vivid'
/** One theme per process, chosen at startup. */
export function setGraphTheme(theme: GraphTheme): void {
	graphTheme = theme
	setMonoText(theme === 'mono')
}

/** Colour index for the line from the uncommitted changes down to the commit they are based on. */
export const WIP = -2

export function laneHex(colorIndex: number): string {
	if (colorIndex === WIP) return wipHex()
	if (colorIndex === SIDE) return STASH_HEX
	return themeColor(graphTheme === 'mono' && isLightBackground() ? 'mono-light' : graphTheme, colorIndex)
}

export const headHex = (colorIndex: number) => laneHex(headLane(graphTheme, colorIndex))

/** Uncommitted changes: amber, or grey in mono. Warnings stay amber in every theme. */
export const wipHex = () => (graphTheme === 'mono' ? MUTED_HEX : UNCOMMITTED_HEX)

/** Each lane takes two characters (lane + gap), so horizontal joins have room: lane c sits at 2c. */
export function graphChars(laneCount: number): number {
	return Math.max(laneCount, 1) * 2 - 1
}

/**
 * Render the graph cells for one commit row, joining every branch on the row itself with solid
 * box-drawing characters: forks `○─╮`, merges `○─╯`, several at once `○─╮─╮`, crossings `┼`.
 * No in-between connector rows, so each line meets the next row directly.
 */
export function renderGraphNode(
	row: Row,
	graphWidth: number,
	opts: { isHead: boolean; isMerge: boolean; isSide: boolean; headDot?: HeadDot },
	mode: ColorMode
): string {
	const n = graphChars(graphWidth)
	const cells: { ch: string; hex: string; bold?: boolean }[] = Array.from({ length: n }, () => ({ ch: ' ', hex: '' }))
	const at = (col: number) => col * 2
	const vertical = (color: number) => (color < 0 ? '┆' : '│')

	// 1. Lanes passing straight through this row.
	for (const s of row.segments) {
		if (s.fromY === 'top' && s.toY === 'bottom' && s.fromCol === s.toCol && s.fromCol !== row.col && at(s.fromCol) < n) {
			cells[at(s.fromCol)] = { ch: vertical(s.color), hex: laneHex(s.color) }
		}
	}

	// 2. Horizontal bars from the commit to every lane that merges in (from above) or forks off (going down).
	const joins = row.segments.filter((s) => s.fromCol !== s.toCol && ((s.fromY === 'top' && s.toY === 'mid') || (s.fromY === 'mid' && s.toY === 'bottom')))
	for (const s of joins) {
		const other = s.fromY === 'top' ? s.fromCol : s.toCol
		const [lo, hi] = other > row.col ? [at(row.col) + 1, at(other) - 1] : [at(other) + 1, at(row.col) - 1]
		for (let i = lo; i <= hi && i < n; i++) {
			const cell = cells[i]
			if (cell.ch === '│' || cell.ch === '┆' || cell.ch === '┼') cells[i] = { ch: '┼', hex: cell.hex }
			else if (cell.ch === ' ') cells[i] = { ch: '─', hex: laneHex(s.color) }
		}
	}

	// 3. Rounded corners where each bar turns: ╯/╰ for merges (comes from above), ╮/╭ for forks (goes down).
	for (const s of joins) {
		const merge = s.fromY === 'top'
		const other = merge ? s.fromCol : s.toCol
		if (at(other) >= n) continue
		const right = other > row.col
		const corner = merge ? (right ? '╯' : '╰') : (right ? '╮' : '╭')
		const prev = cells[at(other)].ch
		// A lane that both merges in and forks off on the same row becomes a tee.
		const tee = (prev === '╯' && corner === '╮') || (prev === '╮' && corner === '╯') ? '┤'
			: (prev === '╰' && corner === '╭') || (prev === '╭' && corner === '╰') ? '├' : corner
		cells[at(other)] = { ch: tee, hex: laneHex(s.color) }
	}

	// 4. The commit itself.
	const headDot = opts.headDot ?? DEFAULT_HEAD_DOT
	const marked = opts.isHead && headDot !== 'none'
	const headGlyph = headDot === 'diamond' ? (opts.isMerge ? '◇' : '◆') : '◉'
	const glyph = marked ? headGlyph : opts.isSide ? '■' : opts.isMerge ? '○' : '●'
	if (at(row.col) < n) cells[at(row.col)] = { ch: glyph, hex: marked ? headHex(row.color) : laneHex(row.color), bold: marked }

	return cells.map((c) => (c.ch === ' ' ? ' ' : style(c.ch, mode, fg(c.hex, mode), c.bold ? BOLD : ''))).join('')
}

/** Connector rows are no longer used: every join is drawn on the commit row (see renderGraphNode). */
export function renderConnector(_row: Row, _nextRow: Row | undefined, _graphWidth: number, _mode: ColorMode): string | null {
	return null
}

const checkHex = (state: CheckState) => (graphTheme === 'mono' ? MONO_CHECK_HEX : CHECK_HEX)[state]
const PULL_HEX: Record<PullState, string> = { draft: MUTED_HEX, open: TEXT_HEX, approved: '#2ea043', changes: '#d29922' }
const pullHex = (state: PullState) => (graphTheme === 'mono' ? (state === 'draft' ? MUTED_HEX : TEXT_HEX) : PULL_HEX[state])
/** A failure is the brightest mark, not a red one. */
const MONO_CHECK_HEX = { success: MUTED_HEX, failure: TEXT_HEX, pending: MUTED_HEX, skipped: MUTED_HEX } as const
const CHECK_HEX = { success: '#2ea043', failure: '#f85149', pending: '#d29922', skipped: '#8b949e' } as const

function buildRefIndex(refs: RefInfo): {
	heads: Map<string, string[]>
	remotes: Map<string, string[]>
	tags: Map<string, string[]>
} {
	const index = (list: { name: string; hash: string }[]) => {
		const m = new Map<string, string[]>()
		for (const item of list) {
			const arr = m.get(item.hash)
			if (arr) arr.push(item.name)
			else m.set(item.hash, [item.name])
		}
		return m
	}
	return { heads: index(refs.heads), remotes: index(refs.remotes), tags: index(refs.tags) }
}

function renderDateGroupPrefix(row: Row, graphWidth: number, mode: ColorMode): string {
	const w = Math.max(graphWidth, 1)
	const cells: string[] = []
	for (let c = 0; c < w; c++) {
		if (c > 0) cells.push(' ')
		const incoming = row.segments.find((s) => s.fromY === 'top' && s.fromCol === c)
		if (incoming) {
			const ch = incoming.color < 0 ? '┆' : '│'
			cells.push(style(ch, mode, fg(laneHex(incoming.color), mode)))
		} else {
			cells.push(' ')
		}
	}
	return cells.join('')
}

/** Cut to `max` cells. A name that would lose its ticket number drops its start instead: `…1415-stored-p…`. */
export function shortName(name: string, max: number): string {
	if (visibleWidth(name) <= max) return name
	const parts = nameParts(name)
	const at = parts.findIndex((p) => p.role === 'number')
	const upTo = parts.slice(0, at + 1).reduce((n, p) => n + p.text.length, 0)
	if (at <= 0 || upTo < max) return truncateText(name, max)
	return truncateText(`…${parts.slice(at).map((p) => p.text).join('')}`, max)
}

/** Labels in at most `room` cells: whole names if they fit, then a remote that repeats its local branch as just
 *  `┆origin┆`, then shorter names, and at last `+2` for the ones left out. */
function renderRefPills(
	room: number,
	hash: string,
	refIdx: ReturnType<typeof buildRefIndex>,
	headBranch: string | null,
	stash: StashEntry | undefined,
	laneColor: string,
	headColor: string,
	showRemotes: boolean,
	mode: ColorMode,
	important: readonly string[] = DEFAULT_PROTECTED
): string {
	const locals = [...(refIdx.heads.get(hash) ?? [])].sort((a, b) => Number(b === headBranch) - Number(a === headBranch))
	const remotes = showRemotes ? (refIdx.remotes.get(hash) ?? []) : []
	const tags = refIdx.tags.get(hash) ?? []

	// Remote labels share the lane colour (the ┆ border marks them as remote); important branches, the
	// protected-branch patterns such as main, dev and release/*, are bold whether local or remote.
	const build = (max: number, shortRemotes: boolean): string[] => [
		...locals.map((b) => {
			const name = shortName(b, max)
			// The checked-out branch is the only filled label, so HEAD stands out in a busy graph.
			if (b === headBranch && mode !== 'none') return style(` ${name} `, mode, bg(headColor, mode), onFill(headColor, mode), BOLD)
			return style(`[${name}]`, mode, fg(laneColor, mode), isProtected(b, important) ? BOLD : '')
		}),
		...remotes.map((r) => {
			const slash = r.indexOf('/')
			const repeats = shortRemotes && repeatsLocalBranch(r, locals.map((name) => ({ kind: 'head', name })))
			const strong = isProtected(slash === -1 ? r : r.slice(slash + 1), important)
			return style(`┆${repeats ? truncateText(r.slice(0, slash), max) : shortName(r, max)}┆`, mode, fg(laneColor, mode), strong ? BOLD : '')
		}),
		...tags.map((t) => style(`#${truncateText(t, max)}`, mode, fg(TAG_HEX, mode))),
		...(stash ? [style(`■ ${stash.ref}`, mode, fg(STASH_HEX, mode))] : [])
	]
	const widthOf = (list: string[]) => list.reduce((n, p) => n + visibleWidth(p) + 1, -1)
	let pills = build(Infinity, false)
	if (widthOf(pills) > room) pills = build(Infinity, true)
	const longest = Math.max(MIN_LABEL, ...[...locals, ...remotes, ...tags].map((n) => visibleWidth(n)))
	for (let max = longest - 1; max >= MIN_LABEL && widthOf(pills) > room; max--) pills = build(max, true)
	if (widthOf(pills) > room) {
		const total = pills.length
		while (pills.length && widthOf([...pills, `+${total - pills.length}`]) > room) pills.pop()
		if (total > pills.length) pills.push(style(`+${total - pills.length}`, mode, fg(MUTED_HEX, mode)))
	}
	return pills.join(' ')
}

export interface GraphViewOutput {
	lines: string[]
	/** Line index in `lines` for each item in `buildItems(page)`. */
	itemLineMap: number[]
	graphWidth: number
	graphCols: number
	rowDescriptors: GraphRowDescriptor[]
	/** Column titles, lined up with the rows. */
	head: string
}

export interface GraphViewOptions {
	width: number
	selectedIndex: number
	mode: ColorMode
	now?: number
	showDateGroups?: boolean
	showRemotes?: boolean
	blankGraph?: boolean
	graphColsOverride?: number
	/** Branch patterns drawn bold (the protected-branch setting); defaults to DEFAULT_PROTECTED. */
	important?: readonly string[]
	headDot?: HeadDot
	checks?: ChecksByCommit
	pulls?: PullList | null
	ciPlace?: CiPlace
}

export function renderGraphView(
	page: Pick<RepoPage, 'commits' | 'refs' | 'head' | 'stashes' | 'uncommitted'> & { github?: boolean },
	opts: GraphViewOptions
): GraphViewOutput {
	const { width, selectedIndex, mode } = opts
	const nowMs = opts.now ?? Date.now()
	const showDateGroups = opts.showDateGroups ?? true
	const showRemotes = opts.showRemotes ?? true
	const blankGraph = opts.blankGraph ?? false
	const items = buildItems(page)
	const refIdx = buildRefIndex(page.refs)
	const lines: string[] = []
	const itemLineMap: number[] = []
	const rowDescriptors: GraphRowDescriptor[] = []

	// Layout only real commits (stash entries in commits have side: true if present).
	const stashHashes = new Set(page.stashes.map((s) => s.hash))
	const graphCommits = page.commits.map((c) => ({
		hash: c.hash,
		parents: c.parents,
		side: stashHashes.has(c.hash)
	}))
	// Uncommitted changes belong to HEAD, which can be far below other branches' newer commits.
	const base = page.uncommitted > 0 ? page.head.hash : null
	const layout = layoutGraph(base ? [{ hash: UNCOMMITTED, parents: [base], side: false }, ...graphCommits] : graphCommits)
	if (base) {
		layout.rows.shift()
		const headRow = graphCommits.findIndex((c) => c.hash === base)
		for (const row of headRow < 0 ? layout.rows : layout.rows.slice(0, headRow + 1)) {
			row.segments = row.segments.map((s) => (s.fromCol === 0 && s.fromY === 'top' ? { ...s, color: WIP } : s))
		}
	}
	const graphWidth = Math.max(layout.width, 1)
	const graphCols = opts.graphColsOverride ?? graphChars(graphWidth) // characters the graph column takes

	// Decided once for the whole list, so the columns line up whatever labels a row has.
	const place = opts.ciPlace ?? 'column'
	const column = place === 'column' && opts.checks !== undefined && Object.keys(opts.checks).length > 0
	// Dates of earlier years carry the year ("Dec 8, 2025"), so the column is as wide as the longest one shown.
	const times = page.commits.map((c) => shortTime(c.committed, nowMs))
	const dateCols = Math.max(META[1].cols, ...times.map((t) => t.length))
	const meta = META.map((m, i) => (i === 1 ? { ...m, cols: dateCols } : m))
	let content = width - graphCols - 4 - (column ? 3 : 0) - meta.reduce((n, m) => n + m.cols + 2, 0)
	let dropped = 0
	while (dropped < meta.length && content < meta[dropped].needs) content += meta[dropped++].cols + 2
	content = Math.max(1, content)

	let lastGroup = ''
	let commitIdx = 0

	for (let i = 0; i < items.length; i++) {
		const item = items[i]
		const isSelected = i === selectedIndex

		if (item.kind === 'uncommitted') {
			itemLineMap.push(lines.length)
			rowDescriptors.push({ kind: 'uncommitted', linked: base !== null })
			const graphCol = blankGraph
				? ' '.repeat(graphCols)
				: padRight(style('◌', mode, fg(wipHex(), mode), BOLD), graphCols)
			const room = Math.max(1, width - graphCols - 4)
			const label = truncateText('Uncommitted changes', room)
			const count = truncateText(` (${page.uncommitted} file${page.uncommitted === 1 ? '' : 's'})`, room - visibleWidth(label))
			const rowText = ` ${graphCol}  ${style(label, mode, fg(graphTheme === 'mono' ? TEXT_HEX : UNCOMMITTED_TEXT_HEX, mode))}${style(count, mode, fg(MUTED_HEX, mode))}`
			lines.push(highlightRow(rowText, width, isSelected, mode))
			continue
		}

		const c = item.commit!
		const row = layout.rows[commitIdx]
		commitIdx++

		if (showDateGroups) {
			const group = dateGroup(c.committed, nowMs).toUpperCase()
			if (group !== lastGroup) {
				lastGroup = group
				const passing = row.segments.filter((s) => s.fromY === 'top')
				rowDescriptors.push({ kind: 'date', passing })
				const prefix = blankGraph
					? ' '.repeat(graphCols)
					: renderDateGroupPrefix(row, graphWidth, mode)
				lines.push(` ${prefix}  ${style(group, mode, fg(HEADER_HEX, mode), BOLD)}`)
			}
		}

		itemLineMap.push(lines.length)

		const isHead = page.head.hash === c.hash
		const isMerge = c.parents.length > 1
		const isSide = row.color === SIDE
		rowDescriptors.push({ kind: 'commit', row, isHead, isMerge, isSide })
		const hex = laneHex(row.color)

		const graphStr = blankGraph
			? ' '.repeat(graphCols)
			: padRight(renderGraphNode(row, graphWidth, { isHead, isMerge, isSide, headDot: opts.headDot }, mode), graphCols)
		// Detached HEAD has no branch label to show where you are.
		const headBadge = isHead && !page.head.branch ? (mode === 'none' ? 'HEAD' : style(' HEAD ', mode, bg(headHex(row.color), mode), onFill(headHex(row.color), mode), BOLD)) : ''
		const ci = place !== 'off' && !item.stash && opts.checks ? rowChecks(c, opts.checks) : null
		// Calm: a pass is dim, so only a failure or a running check stands out.
		const ciMark = ci ? style(CHECK_GLYPH[ci.state], mode, fg(checkHex(ci.state), mode), ci.state === 'success' ? DIM : BOLD) : ''
		const ciCell = column ? ciMark || ' ' : ''

		// The message keeps up to 60% of the row; labels take what it leaves, and at least enough for a short name.
		const mi = item.stash ? null : landedInfo(c, page.github === true)
		const subjectWidth = visibleWidth(mi ? `${mi.badge} ${mi.branch}` : c.subject)
		const at = pullsAt(opts.pulls ?? null, c.hash)
		const badges = (words: boolean) => at.map((p) => style(`PR #${p.number}${words ? ` ${PULL_SHORT[p.state].toLowerCase()}` : ''}`, mode, fg(pullHex(p.state), mode), p.state === 'draft' ? '' : BOLD))
		const widthOf = (parts: string[]) => parts.reduce((n, p) => n + visibleWidth(p) + 1, 0)
		const room = Math.max(content - Math.min(subjectWidth, Math.ceil(content * 0.6)) - 2, Math.min(20, Math.floor(content / 2))) - widthOf([headBadge, column ? '' : ciMark].filter(Boolean))
		// The state in words only when the branch name keeps its place; the list (v) always has them.
		const prs = badges(room - widthOf(badges(true)) >= 22)
		const labelRoom = room - widthOf(prs)
		const refPills = renderRefPills(labelRoom, c.hash, refIdx, page.head.branch, item.stash, hex, headHex(row.color), showRemotes, mode, opts.important)
		const pills = [headBadge, refPills, ...prs, column ? '' : ciMark].filter(Boolean).join(' ')

		const metaParts = [
			padRight(truncateText(c.author, 12), 12),
			padLeft(times[commitIdx - 1], dateCols),
			c.hash.slice(0, 7)
		].slice(dropped)
		const availSubject = Math.max(1, content - (pills ? visibleWidth(pills) + 2 : 0))

		let subjectStyled: string
		if (mi) {
			const badge = style(truncateText(mi.badge, availSubject), mode, fg(BADGE_PR_HEX, mode), BOLD)
			const branchWidth = availSubject - (mi.badge.length + 1)
			const branchText = mi.title ? style(truncateText(mi.branch, branchWidth), mode, fg(TEXT_HEX, mode)) : style(truncateText(mi.branch, branchWidth), mode, fg(MUTED_HEX, mode), DIM)
			subjectStyled = branchWidth > 0 ? `${badge} ${branchText}` : badge
		} else {
			subjectStyled = style(truncateText(c.subject, availSubject), mode, fg(TEXT_HEX, mode))
		}

		const leftPart = pills ? ` ${graphStr}  ${pills}  ${subjectStyled}` : ` ${graphStr}  ${subjectStyled}`
		const rightMeta = [...(column ? [ciCell] : []), ...metaParts.map((p) => style(p, mode, fg(MUTED_HEX, mode)))].join('  ')
		const gap = rightMeta ? Math.max(2, width - visibleWidth(leftPart) - visibleWidth(rightMeta) - 1) : 0
		const fullLine = `${leftPart}${' '.repeat(gap)}${rightMeta}`

		lines.push(highlightRow(fullLine, width, isSelected, mode))

	}

	return { lines, itemLineMap, graphWidth, graphCols, rowDescriptors, head: renderColumnHead(width, graphCols, column, dateCols, dropped, mode) }
}

/** Same columns as the commit rows. `CI` sits over the mark, which alone says nothing to a new user. */
function renderColumnHead(width: number, graphCols: number, ci: boolean, dateCols: number, dropped: number, mode: ColorMode): string {
	const left = ` ${padRight(graphCols >= 5 ? 'Graph' : '', graphCols)}  Description`
	const meta = [padRight('Author', 12), padLeft('Date', dateCols), padRight('Commit', 7)].slice(dropped)
	const right = [...(ci ? ['CI'] : []), ...meta].join('  ')
	const gap = width - left.length - right.length - 1
	return style(right && gap > 0 ? `${left}${' '.repeat(gap)}${right}` : truncateText(left, width), mode, fg(MUTED_HEX, mode))
}

export interface BranchesViewOutput { lines: string[]; selectedLine: number }

/** The branch finder: a search line, then the branches that match. */
export function renderBranchesView(branches: readonly Branch[], opts: { query: string; selected: number; current: string | null; all: readonly Branch[] | null; width: number; mode: ColorMode; now?: number }): BranchesViewOutput {
	const { width, mode } = opts
	const lines = [
		` ${style('Find a branch', mode, fg(HEADER_HEX, mode), BOLD)}  ${style('›', mode, fg(LANE_HEX[0], mode), BOLD)} ${style(`${opts.query}_`, mode, fg(TEXT_HEX, mode))}`,
		''
	]
	if (!branches.length) lines.push(`  ${style(opts.all === null ? 'Loading…' : opts.all.length ? `No branch has “${opts.query.trim()}” in its name.` : 'No branches yet.', mode, fg(MUTED_HEX, mode))}`)
	// Sized for all of them, so the columns stay still while you type.
	const nameWidth = Math.max(12, Math.min(Math.floor(width * 0.5), Math.max(0, ...(opts.all ?? []).map((b) => visibleWidth(b.name)))))
	let selectedLine = 0
	branches.forEach((b, i) => {
		const on = i === opts.selected
		if (on) selectedLine = lines.length
		const here = !b.remote && b.name === opts.current
		const name = style(padRight(truncateText(b.name, nameWidth), nameWidth), mode, fg(b.remote ? MUTED_HEX : TEXT_HEX, mode), here || on ? BOLD : '')
		const when = style(padLeft(shortTime(b.date, opts.now ?? Date.now()), 12), mode, fg(MUTED_HEX, mode))
		const line = ` ${on ? '›' : ' '} ${style(here ? '◆' : b.remote ? '┆' : '●', mode, fg(here ? LANE_HEX[0] : MUTED_HEX, mode))} ${name}  ${when}`
		const room = width - visibleWidth(line) - 3
		lines.push(highlightRow(room >= 12 ? `${line}  ${style(truncateText(b.subject, room), mode, fg(MUTED_HEX, mode))}` : fitLine(line, width), width, on && mode !== 'none', mode))
	})
	return { lines, selectedLine }
}

export function highlightRow(line: string, width: number, selected: boolean, mode: ColorMode): string {
	if (!selected || mode === 'none') return selected ? `> ${line.slice(1)}` : line
	const pad = Math.max(0, width - visibleWidth(line))
	const selBg = bg(SEL_BG_HEX, mode)
	// Re-apply selection background after any inner RESET so the bar stays continuous.
	const withBg = line.split(RESET).join(`${RESET}${selBg}`)
	return `${selBg}${withBg}${' '.repeat(pad)}${RESET}`
}

export interface DetailsViewOutput {
	lines: string[]
	/** Maps each flat file index to `{ lineIndex, file }`. */
	fileEntries: { lineIndex: number; file: FileChange }[]
}

export function renderDetailsView(
	info: CommitInfo | null,
	files: FileChange[],
	refs: RefInfo,
	opts: { width: number; selectedFileIndex: number; mode: ColorMode; checks?: CommitChecks; pulls?: readonly Pull[] }
): DetailsViewOutput {
	const { width, selectedFileIndex, mode } = opts
	const lines: string[] = []
	const fileEntries: { lineIndex: number; file: FileChange }[] = []

	if (!info) {
		lines.push(style(' Uncommitted changes', mode, fg(wipHex(), mode), BOLD))
		lines.push('')
	} else {
		const dateStr = new Date(info.authorDate * 1000).toLocaleString()
		const refIdx = buildRefIndex(refs)
		const refNames = [
			...(refIdx.heads.get(info.hash) ?? []),
			...(refIdx.remotes.get(info.hash) ?? []),
			...(refIdx.tags.get(info.hash) ?? []).map((t) => `tag:${t}`)
		]
		lines.push(` ${style('Commit:  ', mode, fg(MUTED_HEX, mode), BOLD)} ${style(info.hash, mode, fg(TEXT_HEX, mode))}`)
		if (info.parents.length > 0) {
			lines.push(` ${style('Parent:  ', mode, fg(MUTED_HEX, mode), BOLD)} ${style(info.parents.map((p) => p.slice(0, 7)).join(', '), mode, fg(TEXT_HEX, mode))}`)
		}
		lines.push(` ${style('Author:  ', mode, fg(MUTED_HEX, mode), BOLD)} ${style(`${info.author} <${info.authorEmail}>`, mode, fg(TEXT_HEX, mode))}`)
		lines.push(` ${style('Date:    ', mode, fg(MUTED_HEX, mode), BOLD)} ${style(dateStr, mode, fg(TEXT_HEX, mode))}`)
		if (refNames.length > 0) {
			lines.push(` ${style('Branches:', mode, fg(MUTED_HEX, mode), BOLD)} ${style(refNames.join(', '), mode, fg(LANE_HEX[0], mode))}`)
		}
		for (const p of opts.pulls ?? []) {
			const start = ` ${style('PR:      ', mode, fg(MUTED_HEX, mode), BOLD)} ${style(`#${p.number} ${PULL_WORD[p.state].toLowerCase()}`, mode, fg(pullHex(p.state), mode), BOLD)} `
			lines.push(`${start}${style(truncateText(`${p.title} → ${p.base}`, Math.max(10, width - visibleWidth(start) - 1)), mode, fg(TEXT_HEX, mode))}`)
		}
		lines.push('')
		for (const bLine of info.body.trimEnd().split('\n')) {
			lines.push(` ${style(truncateText(bLine, Math.max(20, width - 2)), mode, fg(TEXT_HEX, mode))}`)
		}
		lines.push('')
	}

	if (opts.checks) {
		lines.push(` ${style(`Checks (${opts.checks.checks.length})`, mode, fg(HEADER_HEX, mode), BOLD)}`)
		for (const check of opts.checks.checks) {
			lines.push(`  ${style(CHECK_GLYPH[check.state], mode, fg(checkHex(check.state), mode), BOLD)} ${style(truncateText(check.name, Math.max(10, width - 14)), mode, fg(TEXT_HEX, mode))} ${style(CHECK_WORD[check.state], mode, fg(MUTED_HEX, mode))}`)
		}
		lines.push('')
	}

	lines.push(` ${style(`Files (${files.length})`, mode, fg(HEADER_HEX, mode), BOLD)}`)
	if (files.length === 0) {
		lines.push(`  ${style('(no file changes)', mode, fg(MUTED_HEX, mode))}`)
		return { lines, fileEntries }
	}

	const tree = buildFileTree(files)
	const walk = (nodes: FileTree<FileChange>[], depth: number) => {
		const indent = '  '.repeat(depth + 1)
		for (const n of nodes) {
			if (n.kind === 'dir') {
				lines.push(`${indent}${style(`▾ ${n.name}/ (${n.count})`, mode, fg(MUTED_HEX, mode), BOLD)}`)
				walk(n.children, depth + 1)
			} else {
				const idx = fileEntries.length
				fileEntries.push({ lineIndex: lines.length, file: n.file })
				const statusColor =
					n.file.status === 'A' || n.file.status === 'U' ? DIFF_ADD_HEX
						: n.file.status === 'D' ? DIFF_DEL_HEX
							: LANE_HEX[0]
				const add = n.file.additions ?? 0
				const del = n.file.deletions ?? 0
				const stats = n.file.additions === null && n.file.deletions === null
					? style('binary', mode, fg(MUTED_HEX, mode))
					: `${add > 0 ? style(`+${add}`, mode, fg(DIFF_ADD_HEX, mode)) : ''}${add > 0 && del > 0 ? ' ' : ''}${del > 0 ? style(`-${del}`, mode, fg(DIFF_DEL_HEX, mode)) : ''}`
				const left = `${indent}${style(n.file.status, mode, fg(statusColor, mode), BOLD)} ${style(n.name, mode, fg(TEXT_HEX, mode))}`
				const gap = Math.max(2, width - visibleWidth(left) - visibleWidth(stats) - 1)
				const rowText = stats ? `${left}${' '.repeat(gap)}${stats}` : left
				lines.push(highlightRow(rowText, width, idx === selectedFileIndex, mode))
			}
		}
	}
	walk(tree, 0)

	return { lines, fileEntries }
}

export interface ButtonBarOutput {
	lines: string[]
	/** Click targets: bar line, first and last column (0-based, inclusive), and the button index. */
	hits: { line: number; start: number; end: number; index: number }[]
}

/**
 * The details-view button row: one chip per button (` s Stage `), wrapped onto more lines when the window is
 * narrow so no button is ever cut off. Destructive actions are red; protected (blocked) ones are dimmed.
 */
export function renderButtonBar(buttons: readonly QuickButton[], width: number, mode: ColorMode): ButtonBarOutput {
	const lines: string[] = []
	const hits: ButtonBarOutput['hits'] = []
	const chipBg = bg(SEL_BG_HEX, mode)
	let line = ''
	let col = 0 // columns used on the current line
	buttons.forEach((b, index) => {
		const plain = mode === 'none' ? `[${b.key}] ${b.label}` : ` ${b.key}  ${b.label} `
		const w = visibleWidth(plain)
		let start = col + (line ? 2 : 1)
		if (line && start + w > width) {
			lines.push(line)
			line = ''
			col = 0
			start = 1
		}
		const blocked = b.entry?.blocked ?? null
		const labelHex = blocked ? MUTED_HEX : b.entry?.destructive ? DIFF_DEL_HEX : TEXT_HEX
		const chip = mode === 'none'
			? plain
			: `${chipBg}${style(` ${b.key}`, mode, fg(LANE_HEX[3], mode), BOLD)}${chipBg}  ${style(b.label, mode, fg(labelHex, mode), blocked ? DIM : '')}${chipBg} ${RESET}`
		line += `${line ? '  ' : ' '}${chip}`
		hits.push({ line: lines.length, start, end: start + w - 1, index })
		col = start + w
	})
	if (line) lines.push(line)
	return { lines, hits }
}

export function renderDiffView(
	diff: string,
	opts: { path: string; hash: string; fileIndex?: number; totalFiles?: number; truncated: boolean; width: number; mode: ColorMode }
): string[] {
	const { mode, width } = opts
	const shortHash = opts.hash === UNCOMMITTED ? 'Uncommitted' : opts.hash.slice(0, 7)
	const counter = opts.totalFiles && opts.totalFiles > 1 && opts.fileIndex !== undefined ? ` [${opts.fileIndex + 1}/${opts.totalFiles}]` : ''
	const lines: string[] = [
		` ${style(`${opts.path} (${shortHash})${counter}`, mode, fg(LANE_HEX[0], mode), BOLD)}`,
		''
	]

	if (!diff.trim()) {
		lines.push(` ${style('(empty diff or binary file)', mode, fg(MUTED_HEX, mode))}`)
		return lines
	}

	for (const raw of diff.split('\n')) {
		const line = truncateText(raw, Math.max(20, width - 2))
		if (raw.startsWith('+++') || raw.startsWith('---') || raw.startsWith('diff ') || raw.startsWith('index ')) {
			lines.push(` ${style(line, mode, fg(MUTED_HEX, mode), BOLD)}`)
		} else if (raw.startsWith('@@')) {
			lines.push(` ${style(line, mode, fg(DIFF_HUNK_HEX, mode))}`)
		} else if (raw.startsWith('+')) {
			lines.push(` ${style(line, mode, fg(DIFF_ADD_HEX, mode))}`)
		} else if (raw.startsWith('-')) {
			lines.push(` ${style(line, mode, fg(DIFF_DEL_HEX, mode))}`)
		} else {
			lines.push(` ${style(line, mode, fg(TEXT_HEX, mode))}`)
		}
	}

	if (opts.truncated) {
		lines.push('')
		lines.push(` ${style('… diff truncated at 400 KB …', mode, fg(UNCOMMITTED_HEX, mode))}`)
	}
	return lines
}

/** Two lines per run; `selected` is marked with ›. */
export function renderRunsView(runs: readonly Run[], opts: { width: number; selected: number; mode: ColorMode; now?: number; loading?: boolean }): string[] {
	const { width, selected, mode } = opts
	const lines = [` ${style('Actions', mode, fg(HEADER_HEX, mode), BOLD)}`, '']
	if (!runs.length) lines.push(`  ${style(opts.loading ? 'Loading…' : 'No workflow runs. Needs a GitHub remote and the GitHub CLI signed in.', mode, fg(MUTED_HEX, mode))}`)
	runs.forEach((r, i) => {
		const when = r.state === 'pending' ? 'running' : shortTime(r.started, opts.now ?? Date.now())
		const sub = [r.workflow, r.manual ? 'manual' : '', r.branch, when, duration(r.seconds)].filter(Boolean).join(' · ')
		lines.push(`${i === selected ? '›' : ' '} ${style(CHECK_GLYPH[r.state], mode, fg(checkHex(r.state), mode), BOLD)} ${style(truncateText(r.title, Math.max(10, width - 5)), mode, fg(TEXT_HEX, mode), i === selected ? BOLD : '')}`)
		lines.push(`    ${style(truncateText(sub, Math.max(10, width - 5)), mode, fg(MUTED_HEX, mode))}`)
	})
	return lines
}

/** Two lines per pull request, like the runs. */
export function renderPullsView(list: PullList | null, opts: { width: number; selected: number; mode: ColorMode; now?: number; loading?: boolean }): string[] {
	const { width, selected, mode } = opts
	const room = Math.max(10, width - 5)
	const lines = [` ${style('Open pull requests', mode, fg(HEADER_HEX, mode), BOLD)}`, '']
	if (!list?.pulls.length) lines.push(`  ${style(opts.loading ? 'Loading…' : list ? 'No open pull requests.' : 'Nothing to show. Needs a GitHub remote and the GitHub CLI signed in.', mode, fg(MUTED_HEX, mode))}`)
	list?.pulls.forEach((p, i) => {
		const word = PULL_WORD[p.state]
		const title = truncateText(p.title, Math.max(5, room - word.length - 2))
		lines.push(`${i === selected ? '›' : ' '} ${p.ci ? style(CHECK_GLYPH[p.ci], mode, fg(checkHex(p.ci), mode), BOLD) : ' '} ${style(title, mode, fg(TEXT_HEX, mode), i === selected ? BOLD : '')}  ${style(word, mode, fg(pullHex(p.state), mode))}`)
		// The branch gives way first, so where the pull request goes stays readable.
		const start = `${pullBy(p)} · `, end = ` → ${p.base} · ${shortTime(p.updated, opts.now ?? Date.now())}`
		lines.push(`    ${style(truncateText(`${start}${truncateText(p.branch, Math.max(6, room - visibleWidth(start) - visibleWidth(end)))}${end}`, room), mode, fg(MUTED_HEX, mode))}`)
	})
	const rest = (list?.total ?? 0) - (list?.pulls.length ?? 0)
	if (rest > 0) lines.push('', `    ${style(`and ${rest} older`, mode, fg(MUTED_HEX, mode))}`)
	return lines
}

/** The strip above the footer; the graph stays visible over it, so every change shows at once. */
export function renderSettingsBar(values: Settings, selected: number, width: number, mode: ColorMode): string[] {
	const label = Math.max(...SETTINGS.map((s) => s.label.length))
	const word = Math.max(...SETTINGS.flatMap((s) => s.values.map((v) => settingWord(s, v).length)))
	return [
		style('─'.repeat(width), mode, fg(MUTED_HEX, mode), DIM),
		` ${style('Settings', mode, fg(HEADER_HEX, mode), BOLD)}`,
		...SETTINGS.map((s, i) => {
			const on = i === selected
			const value = settingWord(s, values[s.key]).padEnd(word)
			const line = ` ${on ? '›' : ' '} ${style(s.label.padEnd(label), mode, fg(TEXT_HEX, mode), on ? BOLD : '')}  ${style('‹', mode, fg(MUTED_HEX, mode))} ${style(value, mode, fg(LANE_HEX[0], mode), on ? BOLD : '')} ${style('›', mode, fg(MUTED_HEX, mode))}`
			return highlightRow(`${line}  ${style(truncateText(s.help, Math.max(1, width - visibleWidth(line) - 3)), mode, fg(MUTED_HEX, mode))}`, width, on && mode !== 'none', mode)
		})
	]
}

export function renderHelpView(mode: ColorMode, graphMode: GraphMode = 'text', update: Update | null = null): string[] {
	const keys: [string, string][] = [
		['↑ / k, ↓ / j', 'Move selection / scroll'],
		['PgUp / PgDn', 'Page up / down'],
		['g / G', 'Jump to top / bottom'],
		['Enter', 'Open commit details / file diff'],
		['click', 'Select a commit; click it again to open it'],
		['d', 'Open inline diff for selected commit or file'],
		['h', 'Jump to your current commit (HEAD)'],
		['b', 'Show only this branch / all branches'],
		['B', 'Find a branch by name: jump to it or check it out'],
		['p / P', 'Pull / push at once when that is safe; otherwise asks'],
		['y', 'Copy the commit hash'],
		['a', 'Open git actions menu (with command preview)'],
		['buttons', 'In details: press the key on a button, or click it'],
		['f', 'Fetch all remotes (--prune)'],
		['n / p', 'Next / previous file in diff view'],
		['/', 'Search commits (message, author, hash)'],
		['o', 'Show / hide remote branches (origin)'],
		['i', 'Show / hide CI marks'],
		['', `${CHECK_GLYPH.success} passed  ${CHECK_GLYPH.failure} failed  ${CHECK_GLYPH.pending} running: automatic checks on GitHub`],
		['r', 'Refresh repository'],
		['v', 'Open pull requests on GitHub'],
		['w', 'Latest workflow runs (Actions)'],
		['s', 'Settings: graph colors, CI marks and more'],
		['M', 'Load more commits'],
		['Esc', 'Back / clear search'],
		['?', 'Toggle this help'],
		['q', 'Quit']
	]
	const lines = [
		` ${style('Git Lines TUI — Keybindings', mode, fg(LANE_HEX[0], mode), BOLD)}`,
		` ${style(`Graph mode: ${graphMode === 'image' ? 'image' : 'text (box-drawing)'}`, mode, fg(MUTED_HEX, mode))}`,
		...(update ? [` ${style(`${update.version} is out. To update: ${update.command}`, mode, fg(TEXT_HEX, mode))}`] : []),
		''
	]
	for (const [k, desc] of keys) {
		lines.push(`  ${style(padRight(k, 16), mode, fg(LANE_HEX[3], mode), BOLD)} ${style(desc, mode, fg(TEXT_HEX, mode))}`)
	}
	return lines
}

export function renderHeaderBar(
	opts: {
		repoName: string
		branch: string | null
		upstream: string | null
		ahead: number
		behind: number
		remotes: boolean
		searchQuery: string | null
		inProgress: string | null
		/** Branch name when only the current branch is shown (the `b` filter), else null. */
		branchOnly?: string | null
		width: number
		mode: ColorMode
	}
): string {
	const { mode, width } = opts
	const parts: string[] = [
		style('Git Lines', mode, fg(LANE_HEX[0], mode), BOLD),
		style(opts.repoName, mode, fg(TEXT_HEX, mode), BOLD)
	]
	if (opts.branch) {
		parts.push(style(`[${opts.branch}]`, mode, fg(LANE_HEX[3], mode), BOLD))
	}
	if (opts.upstream) {
		const ab = `${opts.ahead > 0 ? `↑${opts.ahead}` : ''}${opts.behind > 0 ? `↓${opts.behind}` : ''}`
		parts.push(style(ab ? `${opts.upstream} ${ab}` : opts.upstream, mode, fg(MUTED_HEX, mode)))
	}
	if (opts.inProgress) {
		parts.push(style(`(${opts.inProgress} in progress)`, mode, fg(UNCOMMITTED_HEX, mode), BOLD))
	}
	if (opts.branchOnly) {
		parts.push(style(`only ${opts.branchOnly}`, mode, fg(LANE_HEX[2], mode), BOLD))
	}
	if (opts.searchQuery !== null) {
		parts.push(style(`search: "${opts.searchQuery}"`, mode, fg(LANE_HEX[5], mode), BOLD))
	}
	const left = ` ${parts.join('  ')}`
	// The remotes flag is the least important part: drop it before the repo/branch get cut.
	let right = style(opts.remotes ? 'Remotes: ON' : 'Remotes: OFF', mode, fg(MUTED_HEX, mode))
	if (visibleWidth(left) + 2 + visibleWidth(right) + 1 > width) right = ''
	return renderBar(left, right, width)
}

/** A full-width bar: `left`, then `right` pushed to the right edge, clipped to `width`, on the bar background. */
function renderBar(left: string, right: string, width: number): string {
	const used = visibleWidth(left) + visibleWidth(right) + 1
	return fitLine(`${left}${' '.repeat(Math.max(0, width - used))}${right} `, width)
}

export function renderActionMenuView(
	entries: readonly MenuEntry[],
	selectedIndex: number,
	width: number,
	mode: ColorMode
): { lines: string[]; entryLineMap: number[] } {
	const lines: string[] = [
		` ${style('Actions', mode, fg(LANE_HEX[0], mode), BOLD)}`,
		''
	]
	const entryLineMap: number[] = []
	let lastGroup = ''
	for (let i = 0; i < entries.length; i++) {
		const e = entries[i]
		if (e.group !== lastGroup) {
			if (lastGroup !== '') lines.push('')
			lastGroup = e.group
			lines.push(` ${style(e.group.toUpperCase(), mode, fg(HEADER_HEX, mode), BOLD)}`)
		}
		entryLineMap.push(lines.length)
		const labelColor = e.blocked ? MUTED_HEX : e.destructive ? DIFF_DEL_HEX : TEXT_HEX
		const badge = e.blocked
			? style(' [protected]', mode, fg(UNCOMMITTED_HEX, mode))
			: e.destructive
				? style(' [destructive]', mode, fg(DIFF_DEL_HEX, mode), BOLD)
				: ''
		const left = `  ${style(truncateText(e.label, Math.max(20, width - 20)), mode, fg(labelColor, mode), e.destructive && !e.blocked ? BOLD : '')}${badge}`
		lines.push(highlightRow(left, width, i === selectedIndex, mode))
	}
	return { lines, entryLineMap }
}

export function renderConfirmView(
	opts: { title: string; command: string; destructive: boolean; blockedReason: string | null; warnings?: string[] },
	width: number,
	mode: ColorMode
): string[] {
	const lines: string[] = ['']
	if (opts.blockedReason) {
		lines.push(` ${style('BLOCKED BY PROTECTED BRANCH', mode, fg(UNCOMMITTED_HEX, mode), BOLD)}`)
		lines.push('')
		lines.push(` ${style(opts.title, mode, fg(TEXT_HEX, mode), BOLD)}`)
		lines.push(` ${style(truncateText(opts.blockedReason, Math.max(20, width - 4)), mode, fg(UNCOMMITTED_HEX, mode))}`)
		lines.push('')
		lines.push(` ${style('Command:', mode, fg(MUTED_HEX, mode))} ${style(opts.command, mode, fg(MUTED_HEX, mode), DIM)}`)
		lines.push('')
		lines.push(` ${style('Press Esc or n to go back.', mode, fg(MUTED_HEX, mode))}`)
		return lines
	}

	const titleHex = opts.destructive ? DIFF_DEL_HEX : LANE_HEX[0]
	const heading = opts.destructive ? `⚠ DESTRUCTIVE ACTION — ${opts.title}` : opts.title
	lines.push(` ${style(heading, mode, fg(titleHex, mode), BOLD)}`)
	lines.push('')
	lines.push(` ${style('Exact command to run:', mode, fg(MUTED_HEX, mode))}`)
	lines.push(`   ${style(opts.command, mode, fg(opts.destructive ? DIFF_DEL_HEX : LANE_HEX[4], mode), BOLD)}`)
	lines.push('')
	if (opts.destructive) {
		lines.push(` ${style('This discards or deletes work and cannot be undone.', mode, fg(DIFF_DEL_HEX, mode))}`)
		lines.push('')
	}
	for (const w of opts.warnings ?? []) lines.push(` ${style(truncateText(`! ${w}`, Math.max(20, width - 4)), mode, fg(UNCOMMITTED_HEX, mode))}`)
	if (opts.warnings?.length) lines.push('')
	lines.push(` ${style('Press y or Enter to run, n or Esc to cancel.', mode, fg(TEXT_HEX, mode))}`)
	return lines
}

export function renderInputPromptView(
	opts: { title: string; label: string; value: string; error: string | null },
	width: number,
	mode: ColorMode
): string[] {
	const lines: string[] = [
		'',
		` ${style(opts.title, mode, fg(LANE_HEX[0], mode), BOLD)}`,
		'',
		` ${style(opts.label, mode, fg(MUTED_HEX, mode))}`,
		`   ${style('> ', mode, fg(LANE_HEX[3], mode), BOLD)}${style(`${opts.value}_`, mode, fg(TEXT_HEX, mode))}`,
		''
	]
	if (opts.error) {
		lines.push(` ${style(truncateText(opts.error, Math.max(20, width - 4)), mode, fg(DIFF_DEL_HEX, mode), BOLD)}`)
		lines.push('')
	}
	lines.push(` ${style('Enter to preview command · Esc to cancel', mode, fg(MUTED_HEX, mode))}`)
	return lines
}

const VERSION_HINT_ROOM = 36

export function renderFooterBar(
	opts: {
		view: 'graph' | 'details' | 'diff' | 'help' | 'runs' | 'pulls' | 'settings' | 'branches' | 'search-input' | 'actions' | 'confirm' | 'prompt'
		statusText: string
		searchDraft?: string
		version?: string
		width: number
		mode: ColorMode
	}
): string {
	const { mode, width } = opts
	// Status (right) wins over the key hints: hints are shortened first, then the status is dropped if it alone
	// does not fit. The search input is never shortened from the left: the typed text must stay visible.
	let right = style(opts.statusText, mode, fg(MUTED_HEX, mode))
	if (visibleWidth(right) + 3 > width) right = ''
	// The version is the first thing to go: it shows only when the key hints keep a useful amount of room.
	if (opts.version && opts.view !== 'search-input') {
		const withVersion = `${right}${style(`${right ? ' · ' : ''}v${opts.version}`, mode, fg(MUTED_HEX, mode))}`
		if (width - visibleWidth(withVersion) - 4 >= VERSION_HINT_ROOM) right = withVersion
	}
	const room = Math.max(0, width - visibleWidth(right) - (right ? 2 : 0) - 2)
	let left: string
	if (opts.view === 'search-input') {
		left = ` ${style('/', mode, fg(LANE_HEX[0], mode), BOLD)} ${style(opts.searchDraft ?? '', mode, fg(TEXT_HEX, mode))}_  ${style('(Enter search · Esc cancel)', mode, fg(MUTED_HEX, mode))}`
	} else {
		left = ` ${style(fitHints(FOOTER_HINTS[opts.view], room), mode, fg(MUTED_HEX, mode))}`
	}
	return renderBar(left, right, width)
}

/**
 * Key hints in priority order. When the bar is narrow, whole hints are dropped from the middle (lowest priority
 * first) so the last two (`? help`, `q quit` on most screens) always stay: help is how people find everything else.
 */
const FOOTER_HINTS: Record<Exclude<Parameters<typeof renderFooterBar>[0]['view'], 'search-input'>, string[]> = {
	graph: ['↑↓/jk move', 'Enter details', 'a actions', '/ search', 'B branches', 'p/P pull/push', 's settings', 'h HEAD', 'b this branch', 'y copy hash', 'v PRs', 'w runs', 'd diff', 'o remotes', 'r refresh', '? help', 'q quit'],
	settings: ['↑↓/jk choose', '←→ change', 'Esc done', 'q quit'],
	branches: ['Type to find', '↑↓ choose', 'Enter show in graph', 'Tab check out', 'Esc back'],
	pulls: ['↑↓/jk move', 'Enter open on GitHub', 'g show in graph', 'r refresh', 'Esc back', 'q quit'],
	runs: ['↑↓/jk move', 'Enter open on GitHub', 'r refresh', 'Esc back', 'q quit'],
	details: ['↑↓/jk file', 'Enter/d diff', 'a actions', 'Esc back', '? help', 'q quit'],
	diff: ['↑↓/jk scroll', 'n/p next/prev file', 'Esc back', '? help', 'q quit'],
	help: ['Esc / ? back', 'q quit'],
	actions: ['↑↓/jk choose', 'Enter select', 'Esc back', 'q quit'],
	confirm: ['y / Enter confirm', 'n / Esc cancel'],
	prompt: ['Type value', 'Enter preview', 'Esc cancel']
}

function fitHints(hints: readonly string[], room: number): string {
	const head = hints.slice(0, -2)
	const tail = hints.slice(-2)
	const join = () => [...head, ...tail].join(' · ')
	while (head.length > 0 && visibleWidth(join()) > room) head.pop()
	return truncateText(join(), room)
}
