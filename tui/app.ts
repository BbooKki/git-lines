// Interactive terminal controller for Git Lines (TUI v2: browser + actions).
import { DEFAULT_HEAD_DOT, type HeadDot } from '../src/core/head_dot.ts'
import path from 'node:path'
import { DEFAULT_PROTECTED, describe, isDestructive, isProtected, protectionProblem, quickPush, validate, type Action } from '../src/core/actions.ts'
import type { CommitRisk } from '../src/core/commit_check.ts'
import type { CommitInfo, FileChange } from '../src/core/git.ts'
import {
	RepoWatcher, checkAction, checkoutRef, commitChanges, commitDetails, commitRisks, createBranch, fetchAll, fileDiff, listBranches, loadChecks, loadPulls, loadRepo, loadRuns, openUrl, pullLatest, runAction, searchCommits, uncommittedFiles,
	type RepoPage
} from '../src/core/runner.ts'
import { buildActionMenu, buildQuickButtons, type MenuEntry, type QuickButton } from './actions_menu.ts'
import { setLightBackground, detectColorMode, fitLine, sliceCols, type ColorMode } from './ansi.ts'
import { queryBackground } from './background.ts'
import {
	KITTY_CLEAR, detectGraphMode, formatIterm2Image, formatKittyImage, imageGraphCols, pickImageProtocol, queryGraphics,
	renderGraphStripPng, type CellSize, type GraphMode, type GraphRequest, type ImageProtocol
} from './image_graph.ts'
import {
	buildItems, highlightRow, renderActionMenuView, renderButtonBar, renderConfirmView, renderDetailsView, renderDiffView,
	renderBranchesView, renderFooterBar, renderGraphView, renderHeaderBar, renderHelpView, renderPullsView, renderRunsView, renderSettingsBar, setGraphTheme, renderInputPromptView,
	type ButtonBarOutput, type GraphViewOutput, type ListItem
} from './render.ts'
import type { Update } from './update_check.ts'
import { copyText } from './clipboard.ts'
import { findBranches, type Branch } from '../src/core/branches.ts'
import { UNCOMMITTED } from '../src/core/git.ts'
import { SETTINGS, saveSetting, stepValue, type Settings } from './settings.ts'
import type { GraphTheme } from '../src/core/themes.ts'
import { pullsAt, type Pull, type PullList } from '../src/core/prs.ts'
import { checkShas, labelledShas, rowChecks, type CiPlace, type ChecksByCommit, type Run } from '../src/core/checks.ts'

type ViewMode = 'graph' | 'details' | 'diff' | 'help' | 'runs' | 'pulls' | 'settings' | 'branches' | 'actions' | 'confirm' | 'prompt'

interface DetailsState {
	hash: string
	info: CommitInfo | null
	files: FileChange[]
	selectedFile: number
	scroll: number
	/** The wheel moved the page, so it no longer follows the selected file. */
	wheeled?: boolean
}

interface DiffState {
	hash: string
	files: FileChange[]
	fileIndex: number
	diff: string
	truncated: boolean
	scroll: number
	returnTo: 'graph' | 'details'
}

interface ActionsState {
	entries: MenuEntry[]
	selected: number
	scroll: number
	returnTo: 'graph' | 'details'
}

interface BranchesState {
	/** Null while they load. */
	all: Branch[] | null
	query: string
	selected: number
	scroll: number
}

type PendingOp =
	| { kind: 'action'; action: Action }
	| { kind: 'checkoutRef'; ref: string; remote: boolean }
	| { kind: 'createBranch'; name: string; at: string; checkout: boolean }
	| { kind: 'fetchAll' }
	| { kind: 'commit'; message: string; all: boolean; accepted: CommitRisk[] }

interface ConfirmState {
	title: string
	command: string
	destructive: boolean
	blockedReason: string | null
	/** What to look at before saying yes. */
	warnings?: string[]
	op: PendingOp
	returnTo: ViewMode
}

interface PromptState {
	entry: Extract<MenuEntry, { kind: 'prompt' }>
	title: string
	label: string
	value: string
	error: string | null
	returnTo: ViewMode
}

interface GraphCache {
	page: RepoPage
	width: number
	remotes: boolean
	mode: ColorMode
	/** The graph mode asked for (image when the terminal supports it); the cache key. */
	wantImage: boolean
	/** The mode actually drawn: image falls back to text when the window is too narrow for the picture. */
	graphMode: GraphMode
	output: GraphViewOutput
}

interface ImageStripCache {
	page: RepoPage
	scroll: number
	bodyHeight: number
	remotes: boolean
	cellW: number
	cellH: number
	seq: string
}

export interface TuiState {
	repo: string
	repoName: string
	mode: ColorMode
	view: ViewMode
	remotes: boolean
	pageSize: number
	page: RepoPage | null
	items: ListItem[]
	selected: number
	graphScroll: number
	graphCache: GraphCache | null
	graphMode: GraphMode
	cellSize: CellSize | null
	imageStripCache: ImageStripCache | null
	searchQuery: string | null
	searchDraft: string
	searchingInput: boolean
	searchTruncated: boolean
	/** Show only HEAD's history (plus its upstream when remotes are on) instead of every branch. */
	branchOnly: boolean
	/** Select the HEAD commit after the next load (start-up and filter changes). */
	selectHeadOnLoad: boolean
	details: DetailsState | null
	diff: DiffState | null
	actions: ActionsState | null
	confirm: ConfirmState | null
	prompt: PromptState | null
	branches: BranchesState | null
	helpScroll: number
	helpReturnTo: ViewMode
	notice: string | null
	loading: boolean
	error: string | null
}

const PAGE_STEP = 200
/** Shorter windows keep every row for commits. */
const HEAD_MIN_HEIGHT = 12

/** Split a raw stdin chunk into individual keys, CSI/SS3 escape sequences, and SGR mouse wheel events. */
export function parseInputKeys(chunk: string): string[] {
	const keys: string[] = []
	let i = 0
	while (i < chunk.length) {
		if (chunk[i] !== '\x1b') {
			keys.push(chunk[i])
			i++
			continue
		}
		if (i + 1 >= chunk.length) {
			keys.push('\x1b')
			i++
			continue
		}
		const next = chunk[i + 1]
		if (next === '[') {
			// CSI sequence: \x1b[ ... <final byte 0x40..0x7e>
			let j = i + 2
			while (j < chunk.length && (chunk.charCodeAt(j) < 0x40 || chunk.charCodeAt(j) > 0x7e)) j++
			if (j < chunk.length) {
				const seq = chunk.slice(i, j + 1)
				if (seq.startsWith('\x1b[<')) {
					const m = /^\x1b\[<(\d+);(\d+);(\d+)([Mm])$/.exec(seq)
					if (m) {
						const code = Number(m[1])
						if (code === 64) keys.push('wheel-up')
						else if (code === 65) keys.push('wheel-down')
						else if (code === 0 && m[4] === 'M') keys.push(`click:${m[2]};${m[3]}`) // left press, 1-based col;row
						// Ignore other mouse button/release events.
					}
				} else {
					keys.push(seq)
				}
				i = j + 1
				continue
			}
		} else if (next === ']' || next === '_') {
			// A late reply to a terminal query (OSC or APC): never keys.
			const end = /\x07|\x1b\\/.exec(chunk.slice(i + 2))
			i = end ? i + 2 + end.index + end[0].length : chunk.length
			continue
		} else if (next === 'O' && i + 2 < chunk.length) {
			const code = chunk[i + 2]
			if (code === 'A') keys.push('\x1b[A')
			else if (code === 'B') keys.push('\x1b[B')
			else keys.push(chunk.slice(i, i + 3))
			i += 3
			continue
		}
		keys.push('\x1b')
		i++
	}
	return keys
}

export function createInitialState(repo: string, mode: ColorMode = detectColorMode()): TuiState {
	return {
		repo,
		repoName: path.dirname(repo) === repo ? repo : repo.split('/').pop() || repo,
		mode,
		view: 'graph',
		remotes: false,
		pageSize: PAGE_STEP,
		page: null,
		items: [],
		selected: 0,
		graphScroll: 0,
		graphCache: null,
		graphMode: 'text',
		cellSize: null,
		imageStripCache: null,
		searchQuery: null,
		searchDraft: '',
		searchingInput: false,
		searchTruncated: false,
		branchOnly: false,
		selectHeadOnLoad: true,
		details: null,
		diff: null,
		actions: null,
		confirm: null,
		prompt: null,
		branches: null,
		helpScroll: 0,
		helpReturnTo: 'graph',
		notice: null,
		loading: true,
		error: null
	}
}

export async function runTui(
	repo: string,
	requestedGraphMode: GraphRequest = detectGraphMode(),
	opts: { settingsFile?: string; theme?: GraphTheme; updateNotice?: boolean; remotes?: boolean; headDot?: HeadDot; ci?: CiPlace; version?: string; update?: Promise<Update | null> } = {}
): Promise<void> {
	if (!process.stdin.isTTY || !process.stdout.isTTY) {
		throw new Error('git-lines TUI requires an interactive terminal (TTY).')
	}

	const state = createInitialState(repo)
	let protocol: ImageProtocol | null = null
	state.remotes = opts.remotes ?? true
	const settings: Settings = { theme: opts.theme ?? 'vivid', headDot: opts.headDot ?? DEFAULT_HEAD_DOT, ci: opts.ci ?? 'column', remotes: state.remotes, updateNotice: opts.updateNotice ?? true }
	let settingRow = 0
	/** Settings open under the graph, which stays drawn. */
	const showsGraph = () => state.view === 'graph' || state.view === 'settings'
	/** Rows above the first commit: the top bar, and the column titles when there is room. */
	let bodyTop = 1
	/** What the status says while `state.loading`. */
	let busy = 'loading…'
	let cleanedUp = false
	let newVersion: Update | null = null
	// CI marks arrive after the graph, so a slow or offline GitHub never delays it.
	let checks: ChecksByCommit = {}
	let showCi = true
	let runs: Run[] = []
	let runsLoaded = false
	let runSelected = 0
	let runScroll = 0
	const refreshRuns = async (fresh = false) => {
		if (settings.ci === 'off') return
		const found = await loadRuns(repo, fresh)
		if (cleanedUp) return
		runs = found
		runsLoaded = true
		runSelected = Math.min(runSelected, Math.max(0, runs.length - 1))
		if (state.view === 'runs') render()
	}
	let pulls: PullList | null = null
	let pullsLoaded = false
	let pullSelected = 0
	let pullScroll = 0
	const refreshPulls = async (fresh = false) => {
		if (settings.ci === 'off') return
		const found = await loadPulls(repo, fresh)
		if (cleanedUp) return
		const same = pullsLoaded && JSON.stringify(found) === JSON.stringify(pulls)
		pulls = found
		pullsLoaded = true
		pullSelected = Math.min(pullSelected, Math.max(0, (pulls?.pulls.length ?? 0) - 1))
		if (same) return
		state.graphCache = null
		state.imageStripCache = null
		render()
	}
	const openPull = async (p: Pull) => {
		if (!p.url) return
		const { error } = await openUrl(p.url)
		if (error) state.error = error
		else state.notice = 'Opened in the browser'
	}
	const refreshChecks = async (fresh = false) => {
		const page = state.page
		if (!page || cleanedUp || settings.ci === 'off') return
		const tips = labelledShas(page.refs, state.remotes)
		const found = await loadChecks(repo, checkShas(page.commits, tips), fresh, undefined, tips)
		if (cleanedUp || JSON.stringify(found) === JSON.stringify(checks)) return
		checks = found
		state.graphCache = null
		state.imageStripCache = null
		render()
	}

	// A change that arrives mid-reload, mid-search or outside the graph is kept and replayed by render().
	let missedChange = false
	const canReload = () => !cleanedUp && !state.loading && !state.searchingInput && state.view === 'graph'
	const watcher = new RepoWatcher(() => {
		if (canReload()) void reload()
		else missedChange = true
	})
	const replayMissedChange = () => {
		if (!missedChange || !canReload()) return
		missedChange = false
		setTimeout(() => { if (canReload()) void reload(); else missedChange = true }, 0)
	}

	const cleanup = () => {
		if (cleanedUp) return
		cleanedUp = true
		watcher.stop()
		process.stdout.off('resize', onResize)
		process.stdin.off('data', onData)
		if (process.stdin.setRawMode) process.stdin.setRawMode(false)
		process.stdin.pause()
		if (protocol === 'kitty') process.stdout.write(KITTY_CLEAR)
		process.stdout.write('\x1b[?7h\x1b[?1006l\x1b[?1000l\x1b[?25h\x1b[?1049l')
	}

	const failExit = (err: unknown) => {
		cleanup()
		const msg = err instanceof Error ? err.message : String(err)
		process.stdout.write(`git-lines: ${msg}\n`)
		process.exit(1)
	}

	const getGraphOutput = (page: RepoPage, width: number): GraphViewOutput => {
		const wantImage = state.graphMode === 'image' && state.cellSize !== null
		const c = state.graphCache
		if (c && c.page === page && c.width === width && c.remotes === state.remotes && c.mode === state.mode && c.wantImage === wantImage) {
			return c.output
		}
		// Render with selectedIndex: -1 once so scrolling only highlights the active row.
		const base = { width, selectedIndex: -1, mode: state.mode, showRemotes: state.remotes, important: page.protected, headDot: settings.headDot, checks, pulls, ciPlace: showCi ? settings.ci : 'off' }
		let output = renderGraphView(page, base)
		let graphMode: GraphMode = 'text'
		if (wantImage && state.cellSize) {
			const cols = imageGraphCols(output.graphWidth, state.cellSize)
			if (imageFits(cols, width)) {
				output = renderGraphView(page, { ...base, blankGraph: true, graphColsOverride: cols })
				graphMode = 'image'
			}
		}
		state.graphCache = { page, width, remotes: state.remotes, mode: state.mode, wantImage, graphMode, output }
		return output
	}

	const getImageOverlay = (page: RepoPage, out: GraphViewOutput, scroll: number, bodyHeight: number): string => {
		if (state.graphCache?.graphMode !== 'image' || !state.cellSize) return ''
		const visibleRows = out.rowDescriptors.slice(scroll, scroll + bodyHeight)
		if (visibleRows.length === 0) return ''
		const { width: cellW, height: cellH } = state.cellSize
		const ic = state.imageStripCache
		if (
			ic &&
			ic.page === page &&
			ic.scroll === scroll &&
			ic.bodyHeight === bodyHeight &&
			ic.remotes === state.remotes &&
			ic.cellW === cellW &&
			ic.cellH === cellH
		) {
			return `\x1b[${bodyTop + 1};2H${ic.seq}`
		}
		// Ghostty and kitty report real screen pixels, so big cells are already sharp without doubling.
		const scale = protocol === 'kitty' && cellH >= 28 ? 1 : 2
		const png = renderGraphStripPng(visibleRows, out.graphWidth, out.graphCols, state.cellSize, scale, settings.headDot)
		const seq = (protocol === 'kitty' ? formatKittyImage : formatIterm2Image)(png, out.graphCols, visibleRows.length)
		state.imageStripCache = { page, scroll, bodyHeight, remotes: state.remotes, cellW, cellH, seq }
		return `\x1b[${bodyTop + 1};2H${seq}`
	}

	/** Index of the HEAD commit in the list, or -1 when it is not loaded yet. */
	const headIndex = (): number => {
		const hash = state.page?.head.hash
		return hash ? state.items.findIndex((i) => i.kind === 'commit' && i.hash === hash) : -1
	}

	/** "HEAD ↓ 23 · h" when your commit is off screen, so you always know where it is and how to get back. */
	const headHint = (scroll: number, bodyHeight: number): string => {
		if (state.searchQuery !== null || !state.page?.head.hash) return ''
		const idx = headIndex()
		if (idx < 0) return state.page.more ? 'HEAD further down · h' : ''
		const line = state.graphCache?.output.itemLineMap[idx]
		if (line === undefined) return ''
		if (line < scroll) return `HEAD ↑ ${scroll - line} · h`
		if (line >= scroll + bodyHeight) return `HEAD ↓ ${line - (scroll + bodyHeight) + 1} · h`
		return ''
	}

	// What is on screen now, so a key press rewrites only the rows that changed (and never flashes the graph picture).
	let lastFrame: string[] | null = null
	let lastOverlay = ''
	let forceFullRedraw = true

	const render = () => {
		replayMissedChange()
		// Use the real window size: a floor here makes lines longer than the window, and the terminal wraps them.
		const width = Math.max(1, process.stdout.columns ?? 100)
		const height = Math.max(1, process.stdout.rows ?? 30)

		// Details view: a row of action buttons pinned above the footer, so it never scrolls away.
		let bar: ButtonBarOutput | null = null
		buttonBar = null
		if (state.view === 'details' && state.details && state.page && !state.error && height >= 6) {
			const buttons = buildQuickButtons(menuEntries('details'), state.items[state.selected] ?? null)
			bar = renderButtonBar(buttons, width, state.mode)
			buttonBar = { buttons, hits: [] }
		}
		if (state.view === 'settings') bar = { lines: renderSettingsBar({ ...settings, remotes: state.remotes }, settingRow, width, state.mode).slice(0, Math.max(0, height - 2)), hits: [] }
		const titled = showsGraph() && state.page !== null && state.items.length > 0 && !state.error && height >= HEAD_MIN_HEIGHT
		bodyTop = titled ? 2 : 1
		const bodyHeight = Math.max(0, height - 1 - bodyTop - (bar?.lines.length ?? 0))
		if (bar && buttonBar) {
			// Screen rows and columns are 1-based: header is row 1, the bar starts right after the body.
			buttonBar.hits = bar.hits.map((h) => ({ row: 1 + bodyTop + bodyHeight + h.line, start: h.start + 1, end: h.end + 1, index: h.index }))
		}

		const head = state.page?.head ?? { hash: null, branch: null, upstream: null, ahead: 0, behind: 0 }
		const header = renderHeaderBar({
			repoName: state.repoName,
			branch: head.branch,
			upstream: head.upstream,
			ahead: head.ahead,
			behind: head.behind,
			remotes: state.remotes,
			branchOnly: state.branchOnly ? head.branch ?? 'HEAD' : null,
			searchQuery: state.searchQuery,
			inProgress: state.page?.inProgress ?? null,
			width,
			mode: state.mode
		})

		let bodyLines: string[] = []
		let scroll = 0

		if (state.error) {
			bodyLines = ['', ` Error: ${state.error}`, '', ' Press Esc to dismiss.']
		} else if (state.loading && !state.page) {
			bodyLines = [' Loading repository…']
		} else if (state.view === 'help') {
			bodyLines = renderHelpView(state.mode, state.graphMode === 'image' && state.cellSize ? 'image' : 'text', newVersion)
			scroll = clampScroll(state.helpScroll, bodyLines.length, bodyHeight)
			state.helpScroll = scroll
		} else if (state.view === 'runs') {
			bodyLines = renderRunsView(runs, { loading: !runsLoaded && settings.ci !== 'off', width, selected: runSelected, mode: state.mode })
			runScroll = keepInView(runScroll, 3 + runSelected * 2, bodyHeight, bodyLines.length)
			scroll = runScroll
		} else if (state.view === 'pulls') {
			bodyLines = renderPullsView(pulls, { loading: !pullsLoaded && settings.ci !== 'off', width, selected: pullSelected, mode: state.mode })
			pullScroll = keepInView(pullScroll, 3 + pullSelected * 2, bodyHeight, bodyLines.length)
			scroll = pullScroll
		} else if (state.view === 'branches' && state.branches) {
			const b = state.branches
			const found = shownBranches()
			b.selected = Math.max(0, Math.min(b.selected, found.length - 1))
			const out = renderBranchesView(found, { query: b.query, selected: b.selected, current: head.branch, all: b.all, width, mode: state.mode })
			// The search line stays; only the branches below it scroll.
			b.scroll = keepInView(b.scroll, out.selectedLine - 2, Math.max(1, bodyHeight - 2), out.lines.length - 2)
			bodyLines = [...out.lines.slice(0, 2), ...out.lines.slice(2 + b.scroll)]
		} else if (state.view === 'confirm' && state.confirm) {
			bodyLines = renderConfirmView(state.confirm, width, state.mode)
		} else if (state.view === 'prompt' && state.prompt) {
			bodyLines = renderInputPromptView(state.prompt, width, state.mode)
		} else if (state.view === 'actions' && state.actions) {
			const out = renderActionMenuView(state.actions.entries, state.actions.selected, width, state.mode)
			bodyLines = out.lines
			const selLine = out.entryLineMap[state.actions.selected] ?? 0
			state.actions.scroll = keepInView(state.actions.scroll, selLine, bodyHeight, bodyLines.length)
			scroll = state.actions.scroll
		} else if (state.view === 'details' && state.details && state.page) {
			const out = renderDetailsView(state.details.info, state.details.files, state.page.refs, {
				width,
				selectedFileIndex: state.details.selectedFile,
				mode: state.mode,
				pulls: state.details.info ? pullsAt(pulls, state.details.info.hash) : [],
				checks: state.details.info ? rowChecks({ ...state.details.info, subject: state.details.info.body.split('\n')[0] }, checks) ?? undefined : undefined
			})
			bodyLines = out.lines
			const selLine = out.fileEntries[state.details.selectedFile]?.lineIndex ?? 0
			state.details.scroll = state.details.wheeled
				? clampScroll(state.details.scroll, bodyLines.length, bodyHeight)
				: keepInView(state.details.scroll, selLine, bodyHeight, bodyLines.length)
			scroll = state.details.scroll
		} else if (state.view === 'diff' && state.diff) {
			const f = state.diff.files[state.diff.fileIndex]
			bodyLines = renderDiffView(state.diff.diff, {
				path: f?.path ?? '',
				hash: state.diff.hash,
				fileIndex: state.diff.fileIndex,
				totalFiles: state.diff.files.length,
				truncated: state.diff.truncated,
				width,
				mode: state.mode
			})
			scroll = clampScroll(state.diff.scroll, bodyLines.length, bodyHeight)
			state.diff.scroll = scroll
		} else if (state.page) {
			if (state.items.length === 0) {
				bodyLines = [state.searchQuery ? ` No commits matching "${state.searchQuery}".` : ' (no commits)']
			} else {
				const out = getGraphOutput(state.page, width)
				const selLine = out.itemLineMap[state.selected] ?? 0
				state.graphScroll = keepInView(state.graphScroll, selLine, bodyHeight, out.lines.length)
				scroll = state.graphScroll
				const visible = out.lines.slice(scroll, scroll + bodyHeight)
				const relSel = selLine - scroll
				if (relSel >= 0 && relSel < visible.length) {
					const line = visible[relSel]
					// Picture mode: the highlight starts right of the graph, so moving it never repaints (erases) the image.
					const keep = state.graphCache?.graphMode === 'image' ? 1 + out.graphCols : 0
					visible[relSel] = keep
						? sliceCols(line, 0, keep) + highlightRow(sliceCols(line, keep), width - keep, true, state.mode)
						: highlightRow(line, width, true, state.mode)
				}
				bodyLines = visible
			}
		}

		const visibleBody = showsGraph() && state.page && state.items.length > 0 && !state.error
			? bodyLines
			: bodyLines.slice(scroll, scroll + bodyHeight)
		while (visibleBody.length < bodyHeight) visibleBody.push('')

		let statusText = state.notice ?? ''
		if (state.loading) {
			statusText = busy
		} else if (!statusText && state.view === 'graph' && state.page) {
			const count = state.page.commits.length
			if (state.searchQuery !== null) {
				statusText = `${count}${state.searchTruncated ? '+' : ''} commits`
			} else if (state.page.more) {
				statusText = `${count}+ commits · M: load more`
			} else {
				statusText = `${count} commits`
			}
			const where = headHint(scroll, bodyHeight)
			if (where) statusText = `${where} · ${statusText}`
			if (newVersion) statusText = `${updateText(newVersion, width)} · ${statusText}`
		} else if (!statusText && state.view === 'branches' && state.branches?.all) {
			const n = shownBranches().length
			statusText = `${n} branch${n === 1 ? '' : 'es'}`
		} else if (!statusText && state.view === 'details' && state.details) {
			statusText = `${state.details.files.length} files`
		} else if (!statusText && state.view === 'diff' && state.diff) {
			statusText = `line ${scroll + 1}/${Math.max(1, bodyLines.length)}`
		}

		const footer = renderFooterBar({
			view: state.searchingInput ? 'search-input' : state.view,
			statusText,
			searchDraft: state.searchDraft,
			version: opts.version,
			width,
			mode: state.mode
		})

		let imageOverlay = ''
		let imageCols = 0
		if (showsGraph() && state.page && state.items.length > 0 && !state.error) {
			const out = getGraphOutput(state.page, width)
			imageOverlay = getImageOverlay(state.page, out, scroll, bodyHeight)
			if (imageOverlay) imageCols = out.graphCols
		}

		const titles = titled && state.page ? [getGraphOutput(state.page, width).head] : []
		const frameLines = [header, ...titles, ...visibleBody.slice(0, bodyHeight), ...(bar?.lines ?? []), footer].slice(0, height).map((l) => fitLine(l, width))
		const full = forceFullRedraw || !lastFrame || imageOverlay !== lastOverlay
		const update = frameUpdate(lastFrame, frameLines, { full, imageCols, bodyRows: bodyHeight, bodyTop }) + (full ? imageOverlay : '')
		// ?2026: the old picture goes and the new one comes in a single frame, so it never blinks.
		process.stdout.write(full && protocol === 'kitty' ? `\x1b[?2026h${KITTY_CLEAR}${update}\x1b[?2026l` : update)
		lastFrame = frameLines
		lastOverlay = imageOverlay
		forceFullRedraw = false
	}

	const reload = async () => {
		watcher.quietUntil = Date.now() + 1200
		state.loading = true
		state.error = null
		render()
		if (state.searchQuery !== null) {
			const [base, found] = await Promise.all([
				loadRepo({ repo: state.repo, branches: [], remotes: state.remotes, max: 1, skip: 0 }),
				searchCommits(state.repo, state.searchQuery, state.remotes, state.pageSize)
			])
			state.loading = false
			if ('error' in found) { state.error = found.error; render(); return }
			if ('error' in base) { state.error = base.error; render(); return }
			state.page = { ...base, commits: found.commits, uncommitted: 0, more: false }
			state.searchTruncated = found.truncated
		} else {
			const upstream = state.page?.head.upstream
			const branches = state.branchOnly ? ['HEAD', ...(state.remotes && upstream ? [upstream] : [])] : []
			const res = await loadRepo({ repo: state.repo, branches, remotes: state.remotes, max: state.pageSize, skip: 0 })
			state.loading = false
			if ('error' in res) { state.error = res.error; render(); return }
			state.page = res
		}
		state.graphCache = null
		state.imageStripCache = null
		void refreshChecks()
		void refreshPulls()
		state.items = buildItems(state.page)
		state.selected = Math.min(state.selected, Math.max(0, state.items.length - 1))
		if (state.selectHeadOnLoad) {
			const idx = headIndex()
			if (idx >= 0) state.selected = idx
			state.selectHeadOnLoad = false
		}
		render()
	}

	/** Select HEAD, loading more pages when other people's newer commits push it past the loaded ones. */
	const jumpToHead = () => jumpTo(headIndex, 'HEAD')

	const jumpTo = async (indexOf: () => number, what: string) => {
		if (state.searchQuery !== null) {
			state.searchQuery = null
			state.searchDraft = ''
			await reload()
		}
		while (indexOf() < 0 && state.page?.more && state.pageSize < 5000) {
			state.pageSize += PAGE_STEP
			await reload()
		}
		const idx = indexOf()
		if (idx >= 0) state.selected = idx
		else state.notice = `${what} is not in the loaded history`
		render()
	}

	const shownBranches = (): Branch[] => findBranches(state.branches?.all ?? [], state.branches?.query ?? '', state.page?.head.branch ?? null)

	const openBranches = async () => {
		const mine: BranchesState = { all: null, query: '', selected: 0, scroll: 0 }
		state.branches = mine
		state.view = 'branches'
		render()
		mine.all = await listBranches(state.repo)
		if (state.branches === mine && state.view === 'branches') render()
	}

	/** Shows the branch's last commit in the graph, whatever is hidden now. */
	const showBranch = async (b: Branch) => {
		state.view = 'graph'
		state.branches = null
		const at = () => state.items.findIndex((i) => i.hash === b.hash)
		if (at() < 0 && (state.branchOnly || (b.remote && !state.remotes))) {
			state.branchOnly = false
			if (b.remote) state.remotes = true
			await reload()
		}
		await jumpTo(at, b.name)
	}

	const copyHash = async (hash: string | undefined) => {
		if (!hash || hash === UNCOMMITTED) { state.notice = 'Uncommitted changes have no hash to copy'; return }
		const { sure } = await copyText(hash, (s) => { process.stdout.write(s) })
		state.notice = sure ? `Copied ${hash.slice(0, 7)}` : `Sent ${hash.slice(0, 7)} to the clipboard (if this terminal allows it)`
	}

	/** Runs an action that needs no question, and says what it did. */
	const runNow = async (action: Action, doing: string, done: () => string) => {
		state.confirm = { title: '', command: describe(action), destructive: false, blockedReason: null, op: { kind: 'action', action }, returnTo: 'graph' }
		busy = doing
		try { await executeConfirm() } finally { busy = 'loading…' }
		state.confirm = null
		if (!state.error) state.notice = done()
		render()
	}

	const pull = async () => {
		const head = state.page?.head
		if (!head) return
		if (!head.branch) { state.notice = 'You are not on a branch, so there is nothing to pull'; render(); return }
		if (!head.upstream) { state.notice = `${head.branch} does not follow a remote branch yet · P pushes it`; render(); return }
		busy = 'pulling…'
		state.loading = true
		watcher.quietUntil = Date.now() + 120_000
		render()
		const r = await pullLatest(state.repo, head.branch, false).finally(() => { busy = 'loading…'; state.loading = false; watcher.quietUntil = Date.now() + 1200 })
		await reload()
		if (r.error) state.error = r.error
		else if (r.ask) {
			const mine = state.page?.head.ahead ?? head.ahead
			openActionsMenu('graph', 'Pull (merge)')
			state.notice = `You have ${mine} commit${mine === 1 ? '' : 's'} of your own: choose how to combine them`
		} else state.notice = r.pulled ? `✓ Pulled ${r.pulled} commit${r.pulled === 1 ? '' : 's'} from ${head.upstream}` : 'Already up to date'
		render()
	}

	const push = async () => {
		const page = state.page
		if (!page) return
		const { branch, upstream, ahead, behind } = page.head
		if (!branch) { state.notice = 'You are not on a branch, so there is nothing to push'; render(); return }
		if (upstream && ahead === 0) { state.notice = `Nothing to push: ${upstream} has all your commits`; render(); return }
		if (upstream && behind > 0) { state.notice = `${upstream} has ${behind} commit${behind === 1 ? '' : 's'} you don't have · p to pull first`; render(); return }
		const action = quickPush(page.head, page.protected)
		if (action) { await runNow(action, 'pushing…', () => `✓ Pushed ${ahead} commit${ahead === 1 ? '' : 's'} to ${upstream}`); return }
		if (!page.remotes.length) { state.notice = 'This repository has no remote to push to'; render(); return }
		// A first push, another name on the remote or a protected branch: show the command and ask.
		const remote = upstream && page.remotes.includes(upstream.slice(0, upstream.indexOf('/'))) ? upstream.slice(0, upstream.indexOf('/')) : page.remotes.includes('origin') ? 'origin' : page.remotes[0]
		await openConfirmForAction(`Push ${branch} to ${remote}`, { kind: 'push', remote, branch, setUpstream: !upstream, force: false }, 'graph')
		if (state.confirm && isProtected(branch, page.protected)) state.confirm.warnings = [`${branch} is a protected branch`]
		render()
	}

	const openDetails = async () => {
		const item = state.items[state.selected]
		if (!item) return
		state.loading = true
		render()
		const res = await commitDetails(state.repo, item.hash)
		state.loading = false
		if ('error' in res) { state.error = res.error; render(); return }
		state.details = { hash: item.hash, info: res.info, files: res.files, selectedFile: 0, scroll: 0 }
		state.view = 'details'
		render()
	}

	const openDiff = async (hash: string, files: FileChange[], fileIndex: number, returnTo: 'graph' | 'details') => {
		const f = files[fileIndex]
		if (!f) return
		state.loading = true
		render()
		const res = await fileDiff(state.repo, {
			hash,
			path: f.path,
			oldPath: f.oldPath,
			untracked: f.status === 'U'
		})
		state.loading = false
		if ('error' in res) { state.error = res.error; render(); return }
		state.diff = {
			hash,
			files,
			fileIndex,
			diff: res.diff,
			truncated: res.truncated,
			scroll: 0,
			returnTo
		}
		state.view = 'diff'
		render()
	}

	const openDiffFromGraph = async () => {
		const item = state.items[state.selected]
		if (!item) return
		state.loading = true
		render()
		const res = await commitDetails(state.repo, item.hash)
		state.loading = false
		if ('error' in res) { state.error = res.error; render(); return }
		if (res.files.length === 0) {
			state.details = { hash: item.hash, info: res.info, files: [], selectedFile: 0, scroll: 0 }
			state.view = 'details'
			render()
			return
		}
		await openDiff(item.hash, res.files, 0, 'graph')
	}

	const menuEntries = (from: 'graph' | 'details'): MenuEntry[] => {
		if (!state.page) return []
		const item = state.items[state.selected] ?? null
		const file = from === 'details' && state.details ? state.details.files[state.details.selectedFile] ?? null : null
		return buildActionMenu({
			item,
			file,
			headBranch: state.page.head.branch,
			checks,
			pulls,
			remotes: state.page.remotes,
			refs: state.page.refs,
			stashes: state.page.stashes,
			inProgress: state.page.inProgress,
			protectedPatterns: state.page.protected
		})
	}

	const openActionsMenu = (from: 'graph' | 'details', preselectLabel?: string) => {
		if (!state.page) return
		const entries = menuEntries(from)
		const selected = Math.max(0, preselectLabel ? entries.findIndex((e) => e.label === preselectLabel) : 0)
		state.actions = { entries, selected, scroll: 0, returnTo: from }
		state.view = 'actions'
		render()
	}

	/** The details-view buttons for the current item and file, with their click targets from the last frame. */
	let buttonBar: { buttons: QuickButton[]; hits: { row: number; start: number; end: number; index: number }[] } | null = null

	const pressButton = async (b: QuickButton) => {
		if (!b.entry) { openActionsMenu('details'); return }
		if (b.openMenu) { openActionsMenu('details', b.entry.label); return }
		await activateEntry(b.entry, 'details')
	}

	const openConfirmForAction = async (title: string, action: Action, returnTo: ViewMode) => {
		const patterns = state.page?.protected ?? DEFAULT_PROTECTED
		const blockedReason = (await checkAction(state.repo, action, patterns)) ?? protectionProblem(action, patterns)
		state.confirm = {
			title,
			command: describe(action),
			destructive: isDestructive(action),
			blockedReason,
			op: { kind: 'action', action },
			returnTo
		}
		state.view = 'confirm'
		render()
	}

	/** Says exactly what the commit will include, and what looks risky in it. */
	const openConfirmForCommit = async (message: string, returnTo: ViewMode): Promise<string | null> => {
		const r = await uncommittedFiles(state.repo)
		if ('error' in r) return r.error
		if (!r.files.length) return 'There is nothing to commit.'
		const staged = r.files.filter((f) => f.staged).length
		if (!staged && state.page?.inProgress) return `Stage the files for this ${state.page.inProgress} first.`
		const risks = await commitRisks(state.repo, r.files)
		const branch = state.page?.head.branch
		const left = staged ? r.files.filter((f) => f.unstaged).length : 0
		const count = (n: number) => `${n} file${n === 1 ? '' : 's'}`
		const warnings = risks.map((x) => `${x.path} ${x.reason}`)
		if (branch && isProtected(branch, state.page?.protected ?? DEFAULT_PROTECTED)) warnings.push(`${branch} is a protected branch`)
		if (!branch) warnings.push('You are not on a branch: this commit is easy to lose')
		state.confirm = {
			title: staged ? `Commit ${count(staged)} that ${staged === 1 ? 'is' : 'are'} staged${left ? ` (${left} not staged, left out)` : ''}` : `Commit all ${count(r.files.length)} (nothing is staged)`,
			command: `${staged ? '' : 'git add -A && '}git commit -m ${JSON.stringify(message)}`,
			destructive: false,
			blockedReason: null,
			warnings,
			op: { kind: 'commit', message, all: !staged, accepted: risks },
			returnTo
		}
		state.view = 'confirm'
		return null
	}

	const executeConfirm = async () => {
		const c = state.confirm
		if (!c || c.blockedReason) return
		watcher.quietUntil = Date.now() + 1200
		state.loading = true
		render()
		const patterns = state.page?.protected ?? DEFAULT_PROTECTED
		let res: { error: string | null }
		if (c.op.kind === 'action') {
			res = await runAction(state.repo, c.op.action, patterns)
		} else if (c.op.kind === 'checkoutRef') {
			res = await checkoutRef(state.repo, c.op.ref, c.op.remote)
		} else if (c.op.kind === 'createBranch') {
			res = await createBranch(state.repo, c.op.name, c.op.at, c.op.checkout)
		} else if (c.op.kind === 'commit') {
			watcher.quietUntil = Date.now() + 600_000 // hooks can take a while
			const done = await commitChanges({ repo: state.repo, message: c.op.message, all: c.op.all, accepted: c.op.accepted })
			watcher.quietUntil = Date.now() + 1200
			if (done.risks) {
				await openConfirmForCommit(c.op.message, c.returnTo)
				state.loading = false
				state.error = 'Not committed yet: check the new warning first.'
				render()
				return
			}
			res = done
		} else {
			res = await fetchAll(state.repo)
			if (!res.error) { void refreshChecks(true); void refreshPulls(true) }
		}
		state.loading = false
		if (res.error) {
			state.error = res.error
			render()
			return
		}
		state.notice = `✓ ${c.command}`
		state.confirm = null
		state.actions = null
		state.details = null
		state.branches = null
		state.view = 'graph'
		await reload()
	}

	const submitPrompt = async () => {
		const p = state.prompt
		if (!p) return
		const val = p.value.trim()
		const e = p.entry
		if (e.promptKind === 'commit') {
			const problem = val ? await openConfirmForCommit(val, p.returnTo) : 'Write a commit message first.'
			if (problem) p.error = problem; else state.prompt = null
			render()
			return
		}
		if (e.promptKind === 'createBranch') {
			if (!val || val.startsWith('-') || /\s/.test(val)) {
				p.error = 'Enter a valid branch name (no spaces or leading -).'
				render()
				return
			}
			const at = e.hash ?? state.page?.head.hash ?? 'HEAD'
			state.confirm = {
				title: `Create & checkout branch ${val}`,
				command: `git checkout -b ${val} ${at.slice(0, 7)}`,
				destructive: false,
				blockedReason: null,
				op: { kind: 'createBranch', name: val, at, checkout: true },
				returnTo: p.returnTo
			}
			state.prompt = null
			state.view = 'confirm'
			render()
			return
		}
		if (e.promptKind === 'createTag') {
			const action: Action = { kind: 'createTag', name: val, hash: e.hash ?? '', message: '' }
			const bad = validate(action)
			if (bad) { p.error = bad; render(); return }
			state.prompt = null
			await openConfirmForAction(`Create tag ${val}`, action, p.returnTo)
			return
		}
		if (e.promptKind === 'renameBranch') {
			const action: Action = { kind: 'renameBranch', from: e.ref ?? '', to: val }
			const bad = validate(action)
			if (bad) { p.error = bad; render(); return }
			state.prompt = null
			await openConfirmForAction(`Rename ${e.ref} → ${val}`, action, p.returnTo)
			return
		}
		if (e.promptKind === 'stash') {
			const action: Action = { kind: 'stash', message: val, untracked: true }
			state.prompt = null
			await openConfirmForAction('Stash changes', action, p.returnTo)
			return
		}
		if (e.promptKind === 'stashBranch') {
			const action: Action = { kind: 'stashBranch', ref: e.ref ?? '', name: val }
			const bad = validate(action)
			if (bad) { p.error = bad; render(); return }
			state.prompt = null
			await openConfirmForAction(`Create branch ${val} from ${e.ref}`, action, p.returnTo)
		}
	}

	/** Run a menu entry or button: prompts ask for a value, everything else goes to the confirm screen. */
	const activateEntry = async (entry: MenuEntry, returnTo: ViewMode): Promise<void> => {
		if (entry.kind === 'prompt') {
			if (entry.blocked) {
				state.confirm = {
					title: entry.label,
					command: entry.label,
					destructive: false,
					blockedReason: entry.blocked,
					op: { kind: 'fetchAll' },
					returnTo
				}
				state.view = 'confirm'
				render()
				return
			}
			const labels: Record<typeof entry.promptKind, [string, string]> = {
				createBranch: ['Create branch', 'New branch name:'],
				createTag: ['Create tag', 'New tag name:'],
				renameBranch: [`Rename branch ${entry.ref ?? ''}`, 'New branch name:'],
				commit: ['Commit', `Commit message${state.page?.head.branch ? ` for ${state.page.head.branch}` : ''}:`],
				stash: ['Stash changes', 'Optional stash message (leave empty for default):'],
				stashBranch: [`Create branch from ${entry.ref ?? ''}`, 'New branch name:']
			}
			const [title, label] = labels[entry.promptKind]
			state.prompt = {
				entry,
				title,
				label,
				value: entry.defaultValue ?? '',
				error: null,
				returnTo
			}
			state.view = 'prompt'
			render()
			return
		}
		if (entry.kind === 'action') {
			await openConfirmForAction(entry.label, entry.action, returnTo)
			return
		}
		if (entry.kind === 'checkoutRef') {
			state.confirm = {
				title: entry.label,
				command: entry.command,
				destructive: false,
				blockedReason: null,
				op: { kind: 'checkoutRef', ref: entry.ref, remote: entry.remote },
				returnTo
			}
			state.view = 'confirm'
			render()
			return
		}
		if (entry.kind === 'openUrl') {
			const { error } = await openUrl(entry.url)
			if (error) state.error = error
			else state.notice = 'Opened in the browser'
			state.view = returnTo
			render()
			return
		}
		if (entry.kind === 'fetchAll') {
			state.confirm = {
				title: entry.label,
				command: entry.command,
				destructive: false,
				blockedReason: null,
				op: { kind: 'fetchAll' },
				returnTo
			}
			state.view = 'confirm'
			render()
			return
		}
	}

	// Clear first: a shrinking window can leave stale cells and image pixels behind the new frame.
	const onResize = () => {
		state.imageStripCache = null
		forceFullRedraw = true
		process.stdout.write('\x1b[2J')
		render()
	}

	const changeSetting = async (by: 1 | -1) => {
		const s = SETTINGS[settingRow]
		const value = stepValue(s, s.key === 'remotes' ? state.remotes : settings[s.key], by)
		Object.assign(settings, { [s.key]: value })
		const problem = opts.settingsFile ? saveSetting(opts.settingsFile, s.key, value) : null
		if (s.key === 'theme') setGraphTheme(settings.theme)
		if (s.key === 'ci') { showCi = true; if (settings.ci !== 'off') { void refreshChecks(); void refreshPulls() } else pulls = null }
		if (s.key === 'remotes') { state.remotes = settings.remotes; await reload() }
		state.graphCache = null
		state.imageStripCache = null
		state.notice = problem ?? 'Saved'
	}

	/** Process one key; returns true if the caller still needs to call render(). */
	const handleKey = async (key: string): Promise<boolean> => {
		if (key === '\x03') { cleanup(); process.exit(0) }
		state.notice = null

		if (state.searchingInput) {
			if (key === '\x1b') {
				state.searchingInput = false
				state.searchDraft = ''
				return true
			}
			if (key === '\r' || key === '\n') {
				const q = state.searchDraft.trim()
				state.searchingInput = false
				state.searchQuery = q || null
				state.selected = 0
				state.graphScroll = 0
				await reload()
				return false
			}
			if (key === '\x7f' || key === '\b') {
				state.searchDraft = state.searchDraft.slice(0, -1)
				return true
			}
			if (key.length === 1 && key >= ' ') {
				state.searchDraft += key
				return true
			}
			return false
		}

		if (state.view === 'prompt' && state.prompt) {
			if (key === '\x1b') {
				state.view = state.prompt.returnTo
				state.prompt = null
				return true
			}
			if (key === '\r' || key === '\n') {
				await submitPrompt()
				return false
			}
			if (key === '\x7f' || key === '\b') {
				state.prompt.value = state.prompt.value.slice(0, -1)
				state.prompt.error = null
				return true
			}
			if (key.length === 1 && key >= ' ') {
				state.prompt.value += key
				state.prompt.error = null
				return true
			}
			return false
		}

		if (state.view === 'branches' && state.branches) {
			const b = state.branches
			const found = shownBranches()
			if (key.startsWith('click:')) {
				const row = Number(key.slice(key.indexOf(';') + 1)) - 4 + b.scroll
				if (!found[row]) return false
				if (row === b.selected) { await showBranch(found[row]); return false }
				b.selected = row
			} else if (key === '\x1b') { state.view = 'graph'; state.branches = null }
			else if (key === '\x1b[B' || key === 'wheel-down') b.selected = Math.min(found.length - 1, b.selected + 1)
			else if (key === '\x1b[A' || key === 'wheel-up') b.selected = Math.max(0, b.selected - 1)
			else if ((key === '\r' || key === '\n') && found[b.selected]) { await showBranch(found[b.selected]); return false }
			else if (key === '\t' && found[b.selected]) {
				const { name, remote } = found[b.selected]
				if (!remote && name === state.page?.head.branch) { state.notice = `You are already on ${name}`; return true }
				const local = remote ? name.slice(name.indexOf('/') + 1) : name
				state.confirm = { title: `Check out ${local}`, command: remote && !state.page?.refs.heads.some((h) => h.name === local) ? `git checkout -b ${local} --track ${name}` : `git checkout ${local}`, destructive: false, blockedReason: null, op: { kind: 'checkoutRef', ref: name, remote }, returnTo: 'branches' }
				state.view = 'confirm'
			} else if (key === '\x7f' || key === '\b') { b.query = b.query.slice(0, -1); b.selected = 0; b.scroll = 0 }
			else if (key.length === 1 && key >= ' ') { b.query += key; b.selected = 0; b.scroll = 0 }
			return true
		}

		if (key.startsWith('click:')) {
			const [x, y] = key.slice(6).split(';').map(Number)
			const hit = state.view === 'details' ? buttonBar?.hits.find((h) => h.row === y && x >= h.start && x <= h.end) : undefined
			const b = hit && buttonBar ? buttonBar.buttons[hit.index] : undefined
			if (b) { await pressButton(b); return false }
			const row = state.view === 'settings' ? y - ((process.stdout.rows ?? 30) - SETTINGS.length) : -1
			if (row >= 0 && row < SETTINGS.length) {
				settingRow = row
				await changeSetting(1)
				return true
			}
			if (state.view !== 'graph' || y <= bodyTop || y > (process.stdout.rows ?? 30) - 1) return false
			const item = state.graphCache?.output.itemLineMap.indexOf(state.graphScroll + y - 1 - bodyTop) ?? -1
			if (item < 0) return false
			if (item === state.selected) { await openDetails(); return false }
			state.selected = item
			return true
		}

		if (key === 'q') { cleanup(); process.exit(0) }

		if (state.view === 'settings') {
			if (key === '\x1b' || key === 's') state.view = 'graph'
			else if (key === 'j' || key === '\x1b[B' || key === 'wheel-down') settingRow = Math.min(SETTINGS.length - 1, settingRow + 1)
			else if (key === 'k' || key === '\x1b[A' || key === 'wheel-up') settingRow = Math.max(0, settingRow - 1)
			else if (['\x1b[C', '\x1bOC', 'l', ' ', '\r', '\n'].includes(key)) await changeSetting(1)
			else if (['\x1b[D', '\x1bOD', 'h'].includes(key)) await changeSetting(-1)
			return true
		}

		if (state.view === 'pulls') {
			const p = pulls?.pulls[pullSelected]
			if (key === '\x1b' || key === 'v') state.view = 'graph'
			else if (key === 'j' || key === '\x1b[B' || key === 'wheel-down') pullSelected = Math.min(Math.max(0, (pulls?.pulls.length ?? 0) - 1), pullSelected + 1)
			else if (key === 'k' || key === '\x1b[A' || key === 'wheel-up') pullSelected = Math.max(0, pullSelected - 1)
			else if (key === 'r') void refreshPulls(true)
			else if (p && (key === '\r' || key === '\n')) await openPull(p)
			else if (p && key === 'g') {
				const idx = state.items.findIndex((i) => i.hash === p.hash)
				if (idx < 0) state.notice = 'Its commit is not in the loaded history'
				else { state.selected = idx; state.view = 'graph' }
			}
			return true
		}

		if (state.view === 'runs') {
			if (key === '\x1b' || key === 'w') state.view = 'graph'
			else if (key === 'j' || key === '\x1b[B' || key === 'wheel-down') runSelected = Math.min(Math.max(0, runs.length - 1), runSelected + 1)
			else if (key === 'k' || key === '\x1b[A' || key === 'wheel-up') runSelected = Math.max(0, runSelected - 1)
			else if (key === 'r') void refreshRuns(true)
			else if ((key === '\r' || key === '\n') && runs[runSelected]?.url) {
				const { error } = await openUrl(runs[runSelected].url as string)
				if (error) state.error = error
				else state.notice = 'Opened in the browser'
			}
			return true
		}

		if (key === '?') {
			if (state.view === 'help') {
				state.view = state.helpReturnTo
			} else {
				state.helpReturnTo = state.view
				state.helpScroll = 0
				state.view = 'help'
			}
			return true
		}

		if (key === '\x1b') {
			if (state.error) { state.error = null; return true }
			if (state.view === 'confirm' && state.confirm) { state.view = state.confirm.returnTo; state.confirm = null; return true }
			if (state.view === 'actions' && state.actions) { state.view = state.actions.returnTo; state.actions = null; return true }
			if (state.view === 'help') { state.view = state.helpReturnTo; return true }
			if (state.view === 'diff' && state.diff) { state.view = state.diff.returnTo; state.diff = null; return true }
			if (state.view === 'details') { state.view = 'graph'; state.details = null; return true }
			if (state.searchQuery !== null) {
				state.searchQuery = null
				state.searchDraft = ''
				state.selected = 0
				state.graphScroll = 0
				await reload()
				return false
			}
			return false
		}

		if (state.view === 'confirm' && state.confirm) {
			if (key === 'n') {
				state.view = state.confirm.returnTo
				state.confirm = null
				return true
			}
			if ((key === 'y' || key === '\r' || key === '\n') && !state.confirm.blockedReason) {
				await executeConfirm()
				return false
			}
			return false
		}

		const height = Math.max(10, process.stdout.rows ?? 30)
		const pageJump = Math.max(5, Math.floor((height - 2) / 2))

		if (state.view === 'actions' && state.actions) {
			const maxEntry = Math.max(0, state.actions.entries.length - 1)
			if (key === 'j' || key === '\x1b[B' || key === 'wheel-down') state.actions.selected = Math.min(maxEntry, state.actions.selected + 1)
			else if (key === 'k' || key === '\x1b[A' || key === 'wheel-up') state.actions.selected = Math.max(0, state.actions.selected - 1)
			else if (key === 'g') state.actions.selected = 0
			else if (key === 'G') state.actions.selected = maxEntry
			else if (key === '\r' || key === '\n') {
				const entry = state.actions.entries[state.actions.selected]
				if (!entry) return false
				await activateEntry(entry, 'actions')
				return false
			}
			return true
		}

		if (state.view === 'help') {
			if (key === 'j' || key === '\x1b[B' || key === 'wheel-down') state.helpScroll++
			else if (key === 'k' || key === '\x1b[A' || key === 'wheel-up') state.helpScroll = Math.max(0, state.helpScroll - 1)
			else if (key === '\x1b[6~') state.helpScroll += pageJump
			else if (key === '\x1b[5~') state.helpScroll = Math.max(0, state.helpScroll - pageJump)
			return true
		}

		if (state.view === 'diff' && state.diff) {
			if (key === 'j' || key === '\x1b[B' || key === 'wheel-down') state.diff.scroll++
			else if (key === 'k' || key === '\x1b[A' || key === 'wheel-up') state.diff.scroll = Math.max(0, state.diff.scroll - 1)
			else if (key === '\x1b[6~') state.diff.scroll += pageJump
			else if (key === '\x1b[5~') state.diff.scroll = Math.max(0, state.diff.scroll - pageJump)
			else if (key === 'g') state.diff.scroll = 0
			else if (key === 'G') state.diff.scroll = 1_000_000
			else if (key === 'n' && state.diff.fileIndex < state.diff.files.length - 1) {
				await openDiff(state.diff.hash, state.diff.files, state.diff.fileIndex + 1, state.diff.returnTo)
				return false
			} else if (key === 'p' && state.diff.fileIndex > 0) {
				await openDiff(state.diff.hash, state.diff.files, state.diff.fileIndex - 1, state.diff.returnTo)
				return false
			}
			return true
		}

		if (state.view === 'details' && state.details) {
			const btn = buttonBar?.buttons.find((b) => b.key === key)
			if (btn) { await pressButton(btn); return false }
			const maxFile = Math.max(0, state.details.files.length - 1)
			state.details.wheeled = key.startsWith('wheel')
			if (key === 'wheel-down') state.details.scroll++
			else if (key === 'wheel-up') state.details.scroll = Math.max(0, state.details.scroll - 1)
			else if (key === 'j' || key === '\x1b[B') state.details.selectedFile = Math.min(maxFile, state.details.selectedFile + 1)
			else if (key === 'k' || key === '\x1b[A') state.details.selectedFile = Math.max(0, state.details.selectedFile - 1)
			else if (key === 'g') state.details.selectedFile = 0
			else if (key === 'G') state.details.selectedFile = maxFile
			else if (key === 'a') { openActionsMenu('details'); return false }
			else if (key === 'y') await copyHash(state.details.hash)
			else if (key === '\r' || key === '\n' || key === 'd') {
				if (state.details.files.length > 0) {
					await openDiff(state.details.hash, state.details.files, state.details.selectedFile, 'details')
					return false
				}
			}
			return true
		}

		// Graph view
		const maxItem = Math.max(0, state.items.length - 1)
		if (key === 'j' || key === '\x1b[B' || key === 'wheel-down') {
			state.selected = Math.min(maxItem, state.selected + 1)
			if (state.page?.more && !state.loading && state.searchQuery === null && state.selected >= state.items.length - 5) {
				state.pageSize += PAGE_STEP
				await reload()
				return false
			}
		} else if (key === 'k' || key === '\x1b[A' || key === 'wheel-up') {
			state.selected = Math.max(0, state.selected - 1)
		} else if (key === '\x1b[6~') {
			state.selected = Math.min(maxItem, state.selected + pageJump)
		} else if (key === '\x1b[5~') {
			state.selected = Math.max(0, state.selected - pageJump)
		} else if (key === 'g') {
			state.selected = 0
		} else if (key === 'G') {
			state.selected = maxItem
		} else if (key === '\r' || key === '\n') {
			await openDetails()
			return false
		} else if (key === 'd') {
			await openDiffFromGraph()
			return false
		} else if (key === 'a') {
			openActionsMenu('graph')
			return false
		} else if (key === 'h') {
			await jumpToHead()
			return false
		} else if (key === 'B') {
			await openBranches()
			return false
		} else if (key === 'p') {
			await pull()
			return false
		} else if (key === 'P') {
			await push()
			return false
		} else if (key === 'y') {
			await copyHash(state.items[state.selected]?.hash)
		} else if (key === 'b') {
			state.branchOnly = !state.branchOnly
			state.selectHeadOnLoad = true
			state.graphScroll = 0
			state.notice = state.branchOnly ? 'Showing this branch only · b for all' : 'Showing all branches'
			await reload()
			return false
		} else if (key === 'f') {
			state.confirm = {
				title: 'Fetch all remotes (--prune)',
				command: 'git fetch --all --prune',
				destructive: false,
				blockedReason: null,
				op: { kind: 'fetchAll' },
				returnTo: 'graph'
			}
			state.view = 'confirm'
			return true
		} else if (key === 'i') {
			if (settings.ci === 'off') state.notice = 'CI is turned off · s for settings'
			else if (!Object.keys(checks).length) state.notice = 'No CI results for these commits'
			else {
				showCi = !showCi
				state.graphCache = null
				state.imageStripCache = null
				state.notice = showCi ? 'CI marks shown · i to hide' : 'CI marks hidden · i to show'
			}
		} else if (key === 's') {
			state.view = 'settings'
		} else if (key === 'v') {
			state.view = 'pulls'
			void refreshPulls(true)
		} else if (key === 'w') {
			state.view = 'runs'
			void refreshRuns(true)
		} else if (key === '/') {
			state.searchingInput = true
			state.searchDraft = state.searchQuery ?? ''
		} else if (key === 'o') {
			// Remote branches on/off ("origin"). Stay on the same commit; if it was only on a remote, go to HEAD.
			const keep = state.items[state.selected]?.hash
			state.remotes = !state.remotes
			await reload()
			const idx = keep ? state.items.findIndex((i) => i.hash === keep) : -1
			const head = headIndex()
			state.selected = idx >= 0 ? idx : head >= 0 ? head : 0
			state.notice = state.remotes ? 'Remote branches shown · o to hide' : 'Remote branches hidden · o to show'
			render()
			return false
		} else if (key === 'r' || key === 'R') {
			await reload()
			void refreshChecks(true)
			void refreshPulls(true)
			if (!state.error) state.notice = 'Refreshed'
			render()
			return false
		} else if (key === 'M' && state.page?.more && state.searchQuery === null) {
			state.pageSize += PAGE_STEP
			await reload()
			return false
		}
		return true
	}

	let processing = Promise.resolve()
	const onData = (chunk: string) => {
		const keys = parseInputKeys(chunk)
		if (keys.length === 0) return
		processing = processing.then(async () => {
			let needsRender = false
			for (const k of keys) {
				if (await handleKey(k)) needsRender = true
			}
			if (needsRender) render()
		}).catch(failExit)
	}

	// ?7l turns off auto-wrap so a line can never spill into the row below; cleanup turns it back on.
	process.stdout.write('\x1b[?1049h\x1b[?7l\x1b[?25l\x1b[?1000h\x1b[?1006h')
	if (process.stdin.setRawMode) process.stdin.setRawMode(true)
	process.stdin.resume()
	process.stdin.setEncoding('utf8')

	const background = queryBackground()
	if (requestedGraphMode !== 'text') {
		const graphics = await queryGraphics()
		state.cellSize = graphics.cell
		protocol = graphics.cell && pickImageProtocol(requestedGraphMode, graphics.kitty)
		if (protocol) state.graphMode = 'image'
	}

	const { tone, hex } = await background
	setLightBackground(tone === 'light', hex)

	process.stdin.on('data', onData)
	process.stdout.on('resize', onResize)
	process.on('SIGINT', () => { cleanup(); process.exit(0) })
	process.on('SIGTERM', () => { cleanup(); process.exit(0) })

	await reload()
	// Start on your commit even when other people's newer commits pushed it past the first page.
	if (headIndex() < 0 && state.page?.more && state.searchQuery === null) await jumpToHead()
	void watcher.watch(repo)
	void refreshChecks()
	// A running check finishes without any change on disk.
	const checkTimer = setInterval(() => { if (Object.values(checks).some((c) => c.state === 'pending')) void refreshChecks() }, 60_000)
	checkTimer.unref()
	newVersion = await opts.update ?? null
	if (newVersion && !cleanedUp) render()
}

/** Narrow windows get only the version; the help screen always has the command. */
function updateText(update: Update, width: number): string {
	return width >= 110 ? `${update.version} is out · ${update.command}` : `${update.version} is out`
}

function clampScroll(scroll: number, totalLines: number, viewHeight: number): number {
	const maxScroll = Math.max(0, totalLines - viewHeight)
	return Math.max(0, Math.min(scroll, maxScroll))
}

function keepInView(scroll: number, targetLine: number, viewHeight: number, totalLines: number): number {
	let s = scroll
	if (targetLine < s) s = targetLine
	else if (targetLine >= s + viewHeight) s = targetLine - viewHeight + 1
	return clampScroll(s, totalLines, viewHeight)
}

/** The graph picture fits when it leaves room for at least a short subject beside it. */
export function imageFits(graphCols: number, width: number): boolean {
	return 1 + graphCols + 2 + 12 <= width
}

/**
 * Terminal output that turns the previous frame into the next one. A full redraw rewrites every row; otherwise only
 * changed rows are rewritten. In picture mode (imageCols > 0) body rows are rewritten from just right of the graph,
 * because clearing the graph cells would erase the picture and force it to be sent (and flash) again.
 */
export function frameUpdate(prev: readonly string[] | null, next: readonly string[], opts: { full: boolean; imageCols: number; bodyRows: number; bodyTop?: number }): string {
	const top = opts.bodyTop ?? 1
	if (opts.full || !prev || prev.length !== next.length) {
		return `\x1b[H${next.map((l) => `\x1b[2K${l}`).join('\n')}`
	}
	let out = ''
	for (let i = 0; i < next.length; i++) {
		if (next[i] === prev[i]) continue
		const isBody = i >= top && i < top + opts.bodyRows
		if (opts.imageCols > 0 && isBody) {
			const from = 1 + opts.imageCols
			out += `\x1b[${i + 1};${from + 1}H\x1b[K${sliceCols(next[i], from)}`
		} else {
			out += `\x1b[${i + 1};1H\x1b[2K${next[i]}`
		}
	}
	return out
}
