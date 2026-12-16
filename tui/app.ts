// Interactive terminal controller for Git Lanes (read-only TUI v1).
import path from 'node:path'
import type { CommitInfo, FileChange } from '../src/core/git.ts'
import { commitDetails, fileDiff, loadRepo, searchCommits, type RepoPage } from '../src/core/runner.ts'
import { detectColorMode, type ColorMode } from './ansi.ts'
import {
	buildItems, renderDetailsView, renderDiffView, renderFooterBar, renderGraphView, renderHeaderBar, renderHelpView,
	type ListItem
} from './render.ts'

type ViewMode = 'graph' | 'details' | 'diff' | 'help'

interface DetailsState {
	hash: string
	info: CommitInfo | null
	files: FileChange[]
	selectedFile: number
	scroll: number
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
	searchQuery: string | null
	searchDraft: string
	searchingInput: boolean
	searchTruncated: boolean
	details: DetailsState | null
	diff: DiffState | null
	helpScroll: number
	helpReturnTo: ViewMode
	loading: boolean
	error: string | null
}

const PAGE_STEP = 200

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
		searchQuery: null,
		searchDraft: '',
		searchingInput: false,
		searchTruncated: false,
		details: null,
		diff: null,
		helpScroll: 0,
		helpReturnTo: 'graph',
		loading: true,
		error: null
	}
}

export async function runTui(repo: string): Promise<void> {
	if (!process.stdin.isTTY || !process.stdout.isTTY) {
		throw new Error('git-lanes TUI requires an interactive terminal (TTY).')
	}

	const state = createInitialState(repo)
	let cleanedUp = false

	const cleanup = () => {
		if (cleanedUp) return
		cleanedUp = true
		process.stdout.off('resize', onResize)
		process.stdin.off('data', onData)
		if (process.stdin.setRawMode) process.stdin.setRawMode(false)
		process.stdin.pause()
		process.stdout.write('\x1b[?25h\x1b[?1049l')
	}

	const failExit = (err: unknown) => {
		cleanup()
		const msg = err instanceof Error ? err.message : String(err)
		process.stdout.write(`git-lanes: ${msg}\n`)
		process.exit(1)
	}

	const render = () => {
		const width = Math.max(40, process.stdout.columns ?? 100)
		const height = Math.max(10, process.stdout.rows ?? 30)
		const bodyHeight = Math.max(1, height - 2)

		const head = state.page?.head ?? { hash: null, branch: null, upstream: null, ahead: 0, behind: 0 }
		const header = renderHeaderBar({
			repoName: state.repoName,
			branch: head.branch,
			upstream: head.upstream,
			ahead: head.ahead,
			behind: head.behind,
			remotes: state.remotes,
			searchQuery: state.searchQuery,
			inProgress: state.page?.inProgress ?? null,
			width,
			mode: state.mode
		})

		let bodyLines: string[] = []
		let scroll = 0

		if (state.error) {
			bodyLines = [` Error: ${state.error}`]
		} else if (state.loading && !state.page) {
			bodyLines = [' Loading repository…']
		} else if (state.view === 'help') {
			bodyLines = renderHelpView(state.mode)
			scroll = clampScroll(state.helpScroll, bodyLines.length, bodyHeight)
			state.helpScroll = scroll
		} else if (state.view === 'details' && state.details && state.page) {
			const out = renderDetailsView(state.details.info, state.details.files, state.page.refs, {
				width,
				selectedFileIndex: state.details.selectedFile,
				mode: state.mode
			})
			bodyLines = out.lines
			const selLine = out.fileEntries[state.details.selectedFile]?.lineIndex ?? 0
			state.details.scroll = keepInView(state.details.scroll, selLine, bodyHeight, bodyLines.length)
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
				const out = renderGraphView(state.page, {
					width,
					selectedIndex: state.selected,
					mode: state.mode
				})
				bodyLines = out.lines
				const selLine = out.itemLineMap[state.selected] ?? 0
				state.graphScroll = keepInView(state.graphScroll, selLine, bodyHeight, bodyLines.length)
				scroll = state.graphScroll
			}
		}

		const visibleBody = bodyLines.slice(scroll, scroll + bodyHeight)
		while (visibleBody.length < bodyHeight) visibleBody.push('')

		let statusText = ''
		if (state.loading) {
			statusText = 'loading…'
		} else if (state.view === 'graph' && state.page) {
			const count = state.page.commits.length
			const suffix = state.searchQuery !== null ? (state.searchTruncated ? '+' : '') : (state.page.more ? '+ (M more)' : '')
			statusText = `${count}${suffix} commits`
		} else if (state.view === 'details' && state.details) {
			statusText = `${state.details.files.length} files`
		} else if (state.view === 'diff' && state.diff) {
			statusText = `line ${scroll + 1}/${Math.max(1, bodyLines.length)}`
		}

		const footer = renderFooterBar({
			view: state.searchingInput ? 'search-input' : state.view,
			statusText,
			searchDraft: state.searchDraft,
			width,
			mode: state.mode
		})

		const frame = [header, ...visibleBody, footer].map((l) => `\x1b[2K${l}`).join('\n')
		process.stdout.write(`\x1b[H${frame}`)
	}

	const reload = async () => {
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
			const res = await loadRepo({ repo: state.repo, branches: [], remotes: state.remotes, max: state.pageSize, skip: 0 })
			state.loading = false
			if ('error' in res) { state.error = res.error; render(); return }
			state.page = res
		}
		state.items = buildItems(state.page)
		state.selected = Math.min(state.selected, Math.max(0, state.items.length - 1))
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

	const onResize = () => render()

	const handleKey = async (key: string) => {
		if (key === '\x03') { cleanup(); process.exit(0) }

		if (state.searchingInput) {
			if (key === '\x1b') {
				state.searchingInput = false
				state.searchDraft = ''
				render()
				return
			}
			if (key === '\r' || key === '\n') {
				const q = state.searchDraft.trim()
				state.searchingInput = false
				state.searchQuery = q || null
				state.selected = 0
				state.graphScroll = 0
				await reload()
				return
			}
			if (key === '\x7f' || key === '\b') {
				state.searchDraft = state.searchDraft.slice(0, -1)
				render()
				return
			}
			if (key.length === 1 && key >= ' ') {
				state.searchDraft += key
				render()
			}
			return
		}

		if (key === 'q') { cleanup(); process.exit(0) }

		if (key === '?') {
			if (state.view === 'help') {
				state.view = state.helpReturnTo
			} else {
				state.helpReturnTo = state.view
				state.helpScroll = 0
				state.view = 'help'
			}
			render()
			return
		}

		if (key === '\x1b') {
			if (state.error) { state.error = null; render(); return }
			if (state.view === 'help') { state.view = state.helpReturnTo; render(); return }
			if (state.view === 'diff' && state.diff) { state.view = state.diff.returnTo; state.diff = null; render(); return }
			if (state.view === 'details') { state.view = 'graph'; state.details = null; render(); return }
			if (state.searchQuery !== null) {
				state.searchQuery = null
				state.searchDraft = ''
				state.selected = 0
				state.graphScroll = 0
				await reload()
			}
			return
		}

		const height = Math.max(10, process.stdout.rows ?? 30)
		const pageJump = Math.max(5, Math.floor((height - 2) / 2))

		if (state.view === 'help') {
			if (key === 'j' || key === '\x1b[B') state.helpScroll++
			else if (key === 'k' || key === '\x1b[A') state.helpScroll = Math.max(0, state.helpScroll - 1)
			else if (key === '\x1b[6~') state.helpScroll += pageJump
			else if (key === '\x1b[5~') state.helpScroll = Math.max(0, state.helpScroll - pageJump)
			render()
			return
		}

		if (state.view === 'diff' && state.diff) {
			if (key === 'j' || key === '\x1b[B') state.diff.scroll++
			else if (key === 'k' || key === '\x1b[A') state.diff.scroll = Math.max(0, state.diff.scroll - 1)
			else if (key === '\x1b[6~') state.diff.scroll += pageJump
			else if (key === '\x1b[5~') state.diff.scroll = Math.max(0, state.diff.scroll - pageJump)
			else if (key === 'g') state.diff.scroll = 0
			else if (key === 'G') state.diff.scroll = 1_000_000
			else if (key === 'n' && state.diff.fileIndex < state.diff.files.length - 1) {
				await openDiff(state.diff.hash, state.diff.files, state.diff.fileIndex + 1, state.diff.returnTo)
				return
			} else if (key === 'p' && state.diff.fileIndex > 0) {
				await openDiff(state.diff.hash, state.diff.files, state.diff.fileIndex - 1, state.diff.returnTo)
				return
			}
			render()
			return
		}

		if (state.view === 'details' && state.details) {
			const maxFile = Math.max(0, state.details.files.length - 1)
			if (key === 'j' || key === '\x1b[B') state.details.selectedFile = Math.min(maxFile, state.details.selectedFile + 1)
			else if (key === 'k' || key === '\x1b[A') state.details.selectedFile = Math.max(0, state.details.selectedFile - 1)
			else if (key === 'g') state.details.selectedFile = 0
			else if (key === 'G') state.details.selectedFile = maxFile
			else if (key === '\r' || key === '\n' || key === 'd') {
				if (state.details.files.length > 0) {
					await openDiff(state.details.hash, state.details.files, state.details.selectedFile, 'details')
					return
				}
			}
			render()
			return
		}

		// Graph view
		const maxItem = Math.max(0, state.items.length - 1)
		if (key === 'j' || key === '\x1b[B') {
			state.selected = Math.min(maxItem, state.selected + 1)
			if (state.page?.more && !state.loading && state.searchQuery === null && state.selected >= state.items.length - 5) {
				state.pageSize += PAGE_STEP
				await reload()
				return
			}
		} else if (key === 'k' || key === '\x1b[A') {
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
			return
		} else if (key === 'd') {
			await openDiffFromGraph()
			return
		} else if (key === '/') {
			state.searchingInput = true
			state.searchDraft = state.searchQuery ?? ''
		} else if (key === 'r') {
			state.remotes = !state.remotes
			state.selected = 0
			state.graphScroll = 0
			await reload()
			return
		} else if (key === 'R') {
			await reload()
			return
		} else if (key === 'M' && state.page?.more && state.searchQuery === null) {
			state.pageSize += PAGE_STEP
			await reload()
			return
		}
		render()
	}

	const onData = (chunk: string) => {
		// Split concatenated keys except escape sequences.
		if (chunk.startsWith('\x1b')) {
			void handleKey(chunk).catch(failExit)
			return
		}
		for (const ch of chunk) {
			void handleKey(ch).catch(failExit)
		}
	}

	process.stdout.write('\x1b[?1049h\x1b[?25l')
	if (process.stdin.setRawMode) process.stdin.setRawMode(true)
	process.stdin.resume()
	process.stdin.setEncoding('utf8')
	process.stdin.on('data', onData)
	process.stdout.on('resize', onResize)
	process.on('SIGINT', () => { cleanup(); process.exit(0) })
	process.on('SIGTERM', () => { cleanup(); process.exit(0) })

	await reload()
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
