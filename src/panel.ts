// Git Lines panel: an HTML panel drawn with plain DOM and SVG.
import { SIDE, layoutGraph, type Row } from './core/graph'
import { CHECK_GLYPH, CHECK_WORD, checkShas, checkSummary, duration, labelledShas, parseCiPlace, rowChecks, runsState, type Run, type ChecksByCommit, type CiPlace, type CommitChecks } from './core/checks'
import { PULL_SHORT, PULL_WORD, pullBy, pullsAt, type Pull, type PullList } from './core/prs'
import { SINCE_CHOICES, cleanPath, hasFilter, renamedFrom, type FileChange, type HistoryFilter, type LogCommit, type RefInfo, type StashEntry } from './core/git'
import { UNCOMMITTED, type DetailsOutput, type LoadOutput, type RepoEntry } from './protocol'
import { LANE_W, dragGraph, graphWidth, naturalGraphWidth, type GraphChoice } from './columns'
import { STYLES } from './styles'
import { authorSuggestions, buildFileTree, dateGroup, landedInfo, nameParts, repeatsLocalBranch, shortTime, type FileTree } from './core/format'
import { describe, isDestructive, isProtected, firstPullMode, quickPush, seenOn, type Action, type PullMode, type ResetMode } from './core/actions'
import { DEFAULT_HEAD_DOT, HEAD_DOTS, parseHeadDot, type HeadDot } from './core/head_dot'
import { APPEARANCES, DEFAULT_PANEL_THEME, GRAPH_CHOICES, headLane, moveOldMono, hasLight, isLight, PANEL_THEMES, parseAppearance, parsePanelTheme, resolveGraphTheme, themeColor, type Appearance, type GraphTheme, type PanelTheme } from './core/themes'
import { SKINS } from './skins'
import type { CommitRisk } from './core/commit_check'
import { icon, type IconName } from './icons'
import manifest from '../orca-plugin.json' with { type: 'json' }

const PAGE = 200
const ROW_H = 26
const LINE_W = 2
/** Width of the graph column in the lane view. */
const graphPx = () => naturalGraphWidth(state.width, headArrow)
/** The "you are here" arrow, off unless the person turned it on in Settings → Git Lines. */
let headArrow = false
let headDot: HeadDot = DEFAULT_HEAD_DOT
let dateHeaders = true
let confirmSync = false
let autoFetch = 20
let showPrs = true
let graphTheme: GraphTheme = 'vivid'
let panelTheme: PanelTheme = DEFAULT_PANEL_THEME
let graphChoice: unknown = 'auto'
let appearance: Appearance = 'auto'
const laneColor = (i: number) => (i < 0 ? '#8f9bb3' : themeColor(graphTheme, i))
/** Accent for work in progress (the uncommitted row). */
const WIP = 'var(--wip)'

interface DisplayCommit extends LogCommit {
	uncommitted?: boolean
	side?: boolean
	stash?: StashEntry
}
/** Stashes are drawn hanging off the commit they were made on, in a quiet slate colour. */
const STASH = '#8f9bb3'

interface State {
	repos: RepoEntry[]
	repo: string | null
	branch: string // '' = all
	remotes: boolean
	data: LoadOutput | null
	commits: DisplayCommit[]
	rows: Row[]
	width: number
	selected: string | null
	details: DetailsOutput | null
	loading: boolean
	/** Active search text; '' shows the graph. */
	query: string
	/** Search results, or null when not searching. */
	results: LogCommit[] | null
	resultsTruncated: boolean
	/** History filters (author, file or folder, date); any set switches the list to results. */
	filter: HistoryFilter
}

const state: State = {
	repos: [], repo: null, branch: '', remotes: true, data: null,
	commits: [], rows: [], width: 1, selected: null, details: null, loading: false,
	query: '', results: null, resultsTruncated: false, filter: {}
}

// ---------- small DOM helpers ----------
type Attrs = Record<string, string | number | boolean | undefined>
function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Attrs = {}, ...children: (Node | string | null | undefined | false)[]): HTMLElementTagNameMap[K] {
	const el = document.createElement(tag)
	for (const [k, v] of Object.entries(attrs)) {
		if (v === undefined || v === false) continue
		if (k === 'class') el.className = String(v)
		else el.setAttribute(k, v === true ? '' : String(v))
	}
	for (const c of children) if (c !== null && c !== undefined && c !== false) el.append(c)
	return el
}
const SVGNS = 'http://www.w3.org/2000/svg'
function s(tag: string, attrs: Attrs): SVGElement {
	const el = document.createElementNS(SVGNS, tag)
	for (const [k, v] of Object.entries(attrs)) if (v !== undefined) el.setAttribute(k, String(v))
	return el
}

type Variant = 'default' | 'primary' | 'ghost' | 'danger'
interface BtnOpts { icon?: IconName; variant?: Variant; size?: 'sm' | 'md'; title?: string; label?: string; onClick?: (e: MouseEvent) => void }

/** The one button used everywhere: variant + size + optional leading icon (icon-only when there is no text). */
function btn(text: string, o: BtnOpts = {}): HTMLButtonElement {
	const b = h('button', {
		class: `gl-btn gl-btn-${o.variant ?? 'default'} gl-btn-${o.size ?? 'md'}${text ? '' : ' gl-btn-icon'}`,
		title: o.title, 'aria-label': o.label ?? (text ? undefined : o.title), type: 'button'
	})
	if (o.icon) b.append(icon(o.icon, o.size === 'sm' ? 13 : 14))
	if (text) b.append(h('span', {}, text))
	if (o.onClick) b.addEventListener('click', (e) => { e.stopPropagation(); o.onClick?.(e) })
	return b
}

function relativeTime(seconds: number): string {
	const diff = Date.now() / 1000 - seconds
	const units: [number, string][] = [[31536000, 'y'], [2592000, 'mo'], [604800, 'w'], [86400, 'd'], [3600, 'h'], [60, 'm']]
	for (const [size, unit] of units) if (diff >= size) return `${Math.floor(diff / size)}${unit} ago`
	return 'just now'
}
const fullDate = (seconds: number) => new Date(seconds * 1000).toLocaleString()

/** "4h ago" within this month; under a month header, the date itself, so the row matches its header. */
function rowTime(seconds: number): string {
	const now = Date.now()
	return /^(Today|Yesterday|This month)$/.test(dateGroup(seconds, now)) ? relativeTime(seconds) : shortTime(seconds, now)
}

// ---------- worker calls ----------
async function call<T>(p: Promise<T>): Promise<T | null> {
	try { return await p } catch (e) { toast(String((e as Error).message || e), true); return null }
}

async function runAction(p: Promise<{ error: string | null }>, ok?: string): Promise<boolean> {
	const r = await call(p)
	if (!r) return false
	if (r.error) { toast(r.error, true); return false }
	if (ok) toast(ok)
	return true
}

// ---------- layout ----------
const root = h('div', { class: 'gl' })
const toolbar = h('div', { class: 'gl-toolbar' })
const list = h('div', { class: 'gl-list', tabindex: 0 })
const banner = h('div', { class: 'gl-banner', hidden: true })
const status = h('span', { class: 'gl-status-text' })
const filterBar = h('div', { class: 'gl-filterbar', hidden: true, role: 'group', 'aria-label': 'History filters' })
const loadBar = h('div', { class: 'gl-loadbar', hidden: true, role: 'progressbar', 'aria-label': 'Refreshing' })
root.append(toolbar, filterBar, loadBar, banner, list, h('div', { class: 'gl-status' }, status, h('span', { class: 'gl-status-version', title: `Git Lines ${manifest.version}` }, `v${manifest.version}`)))

const repoSelect = h('select', { class: 'gl-select', title: 'Repository', 'aria-label': 'Repository' })
const branchSelect = h('select', { class: 'gl-select', title: 'Branches shown', 'aria-label': 'Branches shown' })
const remotesBtn = btn('Remotes', { icon: 'cloud', variant: 'ghost', title: 'Show or hide remote branches' })
// Hidden for repositories without CI results, where it would do nothing.
const ciBtn = btn('', { icon: 'ci', variant: 'ghost', title: 'Show or hide CI results (✓ ✗ ●)' })
ciBtn.setAttribute('aria-pressed', 'true')
ciBtn.hidden = true
// Open pull requests; hidden where GitHub can't be asked.
let pulls: PullList | null = null
const prBtn = btn('PR', { icon: 'pr', variant: 'ghost', onClick: () => openPulls() })
prBtn.classList.add('gl-prs-btn')
prBtn.setAttribute('aria-haspopup', 'dialog')
prBtn.hidden = true
const prCount = h('span', { class: 'gl-count' })
prBtn.append(prCount)
remotesBtn.setAttribute('aria-pressed', 'true')
const fetchBtn = btn('Fetch', { icon: 'fetch', title: 'Fetch: download new commits and branches from the remote. Never changes your files. (git fetch --all --prune)' })
const refreshBtn = btn('', { icon: 'refresh', variant: 'ghost', title: 'Refresh' })
const settingsBtn = btn('', { icon: 'settings', variant: 'ghost', title: 'Settings' })
settingsBtn.classList.add('gl-settings-btn')
settingsBtn.setAttribute('aria-haspopup', 'dialog')
const pullBtn = btn('Pull', { icon: 'pull', title: 'Pull: bring new remote commits into your current branch (fast-forward at once; asks when histories differ)', onClick: () => void quickSync('pull') })
// Counts live in their own badge so they stay visible when the label collapses on narrow panels.
const pullCount = h('span', { class: 'gl-count' })
pullBtn.append(pullCount)
const pushBtn = btn('Push', { icon: 'push', title: 'Push: upload your new commits to the remote (at once to its own branch; asks for protected branches and first pushes)', onClick: () => void quickSync('push') })
const pushCount = h('span', { class: 'gl-count' })
pushBtn.append(pushCount)
// Latest workflow runs; the button stays hidden for repositories that have none.
let runs: Run[] = []
const runsBtn = btn('', { icon: 'actions', variant: 'ghost', title: 'Actions: the latest workflow runs', onClick: () => openRuns() })
runsBtn.classList.add('gl-runs-btn')
runsBtn.setAttribute('aria-haspopup', 'dialog')
runsBtn.hidden = true
const searchBox = h('input', { class: 'gl-search', type: 'search', placeholder: 'Search message, author or hash', 'aria-label': 'Search commits', spellcheck: false })
const filterBtn = btn('Filter', { icon: 'filter', variant: 'ghost', title: 'Filter history by author, file or folder, and date' })
const filterCount = h('span', { class: 'gl-count' })
filterBtn.append(filterCount)
filterBtn.classList.add('gl-collapsible')
// Our own suggestion list, drawn under the box (the browser's <datalist> popup lands in the wrong place in a panel).
const authorBox = h('input', { class: 'gl-finput', type: 'search', placeholder: 'Author', 'aria-label': 'Filter by author', autocomplete: 'off', spellcheck: false,
	role: 'combobox', 'aria-autocomplete': 'list', 'aria-expanded': 'false', 'aria-controls': 'gl-author-suggest' })
const authorSuggest = h('div', { class: 'gl-suggest', id: 'gl-author-suggest', role: 'listbox', hidden: true })
const pathBox = h('input', { class: 'gl-finput gl-finput-path', type: 'search', placeholder: 'File or folder, e.g. lib/controller', 'aria-label': 'Filter by file or folder', spellcheck: false })
const sinceSelect = h('select', { class: 'gl-select', 'aria-label': 'Filter by date' }, ...Object.entries(SINCE_CHOICES).map(([v, label]) => h('option', { value: v }, label)))
const clearFiltersBtn = btn('Clear', { variant: 'ghost', size: 'sm', title: 'Clear all filters' })
filterBar.append(
	h('span', { class: 'gl-filter-label' }, 'Filter'),
	h('div', { class: 'gl-fwrap gl-suggest-anchor' }, h('label', { class: 'gl-search-wrap' }, icon('user', 13), authorBox), authorSuggest),
	h('label', { class: 'gl-search-wrap gl-fwrap gl-fwrap-path' }, icon('folder', 13), pathBox),
	h('label', { class: 'gl-picker' }, icon('clock', 13), sinceSelect, icon('chevron', 12)),
	clearFiltersBtn
)
const pickerOf = (sel: HTMLSelectElement, ico: IconName) => h('label', { class: 'gl-picker' }, icon(ico, 13), sel, icon('chevron', 12))
// Remotes loses its label first; Fetch / Pull / Push keep theirs until the panel is really narrow.
fetchBtn.classList.add('gl-collapsible-late'); pullBtn.classList.add('gl-collapsible-late'); pushBtn.classList.add('gl-collapsible-late'); remotesBtn.classList.add('gl-collapsible')
toolbar.append(
	pickerOf(repoSelect, 'folder'), pickerOf(branchSelect, 'branch'),
	h('label', { class: 'gl-search-wrap' }, icon('search', 13), searchBox),
	h('div', { class: 'gl-view-cluster' }, filterBtn, ciBtn, remotesBtn), h('div', { class: 'gl-sync' }, h('div', { class: 'gl-btn-cluster' }, fetchBtn, pullBtn, pushBtn), prBtn, runsBtn, refreshBtn, settingsBtn)
)

// ---------- data loading ----------
const RETRY_MS = 3000
async function loadRepos(): Promise<void> {
	const r = await call(orca.plugin.request('lanes.repos', undefined, { timeoutMs: 15000 }))
	// The worker may be restarting: without another try the panel would say Loading… for good.
	if (!r) { if (!state.data) setTimeout(() => void loadRepos(), RETRY_MS); return }
	state.repos = r.repos
	repoSelect.replaceChildren(...r.repos.map((repo) => h('option', { value: repo.path, selected: repo.path === r.selected }, repo.label)))
	if (r.repos.length === 0) {
		list.replaceChildren(h('div', { class: 'gl-empty' }, 'No local Git repositories in Orca yet. Add a project to see its history.'))
		return
	}
	if (r.selected && r.selected !== state.repo) await selectRepo(r.selected)
}

async function selectRepo(repo: string): Promise<void> {
	state.repo = repo
	state.branch = ''
	state.selected = null
	state.details = null
	repoSelect.value = repo
	void orca.plugin.request('lanes.select', { repo }).catch(() => undefined)
	await reload()
}

// A reload asked for while one is running (after an action, a watcher event or a click) runs right after it,
// instead of being dropped and leaving the panel on data from before the change.
let reloadAgain = false

let updatedAt: Date | null = null

let position: { repo: string; at: string } | null = null
/** The arrow draws itself once, from the label to the dot: on Refresh, and when another commit or branch is checked out. */
function playArrow(): void {
	const arrow = list.querySelector('.gl-head-arrow')
	arrow?.classList.add('gl-arrow-draw')
	arrow?.addEventListener('animationend', () => arrow.classList.remove('gl-arrow-draw'), { once: true })
}
/** `visible`: a refresh the person asked for keeps the bar and spinner up long enough to be seen
 *  (loads often take under 100 ms), then flashes the "updated" time. */
async function reload(more = false, visible = false): Promise<void> {
	if (!state.repo) return
	if (state.loading) { if (!more) reloadAgain = true; return }
	state.loading = true
	refreshBtn.classList.add('gl-busy')
	loadBar.hidden = false
	const started = Date.now()
	let ok = false
	try { ok = await load(more) } finally {
		if (visible) await new Promise((r) => setTimeout(r, Math.max(0, 600 - (Date.now() - started))))
		state.loading = false
		refreshBtn.classList.remove('gl-busy')
		loadBar.hidden = true
	}
	if (ok) {
		updatedAt = new Date()
		renderStatus(visible)
		const was = position
		position = { repo: state.repo, at: `${state.data?.head.branch} ${state.data?.head.hash}` }
		if (visible || (was?.repo === position.repo && was.at !== position.at)) playArrow()
		void refreshChecks(visible)
		void refreshRuns(visible)
		void refreshPulls(visible)
	}
	if (reloadAgain) { reloadAgain = false; await reload() }
}

// CI marks arrive after the graph, so a slow or offline GitHub never delays it.
let checks: ChecksByCommit = {}
let ciPlace: CiPlace = 'column'
let showCi = true
let checksFor = ''
async function refreshChecks(fresh = false): Promise<void> {
	const repo = state.repo
	if (!repo || !state.data) return
	if (repo !== checksFor) { checksFor = repo; showChecks({}) }
	const tips = labelledShas(state.data.refs, state.remotes)
	const shas = checkShas([...state.commits.filter((c) => !c.uncommitted && !c.stash), ...(state.results ?? [])], tips)
	const r = await orca.plugin.request('lanes.checks', { repo, shas, tips, fresh }, { timeoutMs: 30000 }).catch(() => null)
	if (!r || repo !== state.repo || JSON.stringify(r.checks) === JSON.stringify(checks)) return
	showChecks(r.checks)
}

function showChecks(next: ChecksByCommit): void {
	const had = Object.keys(checks).length > 0
	checks = next
	const has = Object.keys(checks).length > 0
	ciBtn.hidden = !has
	if (!had && !has) return
	if (state.results) renderResults(); else if (state.data) renderList()
}

function setShowCi(on: boolean): void {
	ciBtn.setAttribute('aria-pressed', String(on))
	if (on === showCi) return
	showCi = on
	if (state.results) renderResults(); else if (state.data) renderList()
}

const ciColumn = () => showCi && ciPlace === 'column' && Object.keys(checks).length > 0

const CHECK_ICON = { success: 'check', failure: 'cross', pending: 'dot', skipped: 'minus' } as const

function checkMark(commit: DisplayCommit): HTMLElement | null {
	if (!showCi || ciPlace === 'off' || commit.uncommitted || commit.stash) return null
	const c = rowChecks(commit, checks)
	if (!c) return null
	const label = checkSummary(c)
	return h('button', { class: `gl-mark gl-mark-${c.state}`, type: 'button', title: `${label} — click to list them`, 'aria-label': label, 'data-check': commit.hash }, icon(CHECK_ICON[c.state]))
}

function checkMenu(c: CommitChecks, x: number, y: number): void {
	openMenu(x, y, c.checks.map((check) => ({
		label: `${CHECK_GLYPH[check.state]}  ${check.name}`,
		run: () => { if (check.url) void runAction(orca.plugin.request('lanes.openUrl', { url: check.url }), 'Opened on GitHub') }
	})))
}

let runsFor = ''
async function refreshRuns(fresh = false): Promise<void> {
	const repo = state.repo
	if (!repo) return
	if (repo !== runsFor) { runsFor = repo; showRuns([]) }
	const r = await orca.plugin.request('lanes.runs', { repo, fresh }, { timeoutMs: 30000 }).catch(() => null)
	if (r && repo === state.repo) showRuns(r.runs)
}

function showRuns(next: Run[]): void {
	runs = next
	runsBtn.hidden = !runs.length
	const dot = runsState(runs)
	runsBtn.dataset.state = dot ?? ''
	runsBtn.title = dot === 'failure' ? 'Actions: a workflow failed' : dot === 'pending' ? 'Actions: a workflow is running' : 'Actions: the latest workflow runs'
}

function openRuns(): void {
	if (menu?.classList.contains('gl-runs')) { closeMenu(); return }
	closeMenu()
	const rows = runs.map((r) => {
		const row = h('button', { class: 'gl-menu-item gl-run', type: 'button', title: `${r.title} — open on GitHub` },
			h('span', { class: `gl-mark gl-mark-${r.state}`, 'aria-label': CHECK_WORD[r.state] }, icon(CHECK_ICON[r.state])),
			h('span', { class: 'gl-run-main' },
				h('span', { class: 'gl-run-title' }, r.title),
				h('span', { class: 'gl-run-sub' }, [r.workflow, r.manual ? 'manual' : '', r.branch].filter(Boolean).join(' · '))),
			h('span', { class: 'gl-run-time' },
				h('span', {}, r.state === 'pending' ? 'running' : relativeTime(r.started)),
				h('span', { class: 'gl-run-sub' }, duration(r.seconds))))
		row.addEventListener('click', () => { closeMenu(); if (r.url) void runAction(orca.plugin.request('lanes.openUrl', { url: r.url }), 'Opened on GitHub') })
		return row
	})
	menu = h('div', { class: 'gl-menu gl-runs', role: 'dialog', 'aria-label': 'Latest workflow runs' }, h('div', { class: 'gl-runs-head' }, 'Actions'), ...rows)
	root.append(menu)
	placeUnder(runsBtn, menu)
	void refreshRuns(true)
}

function placeUnder(button: HTMLElement, el: HTMLElement): void {
	const at = button.getBoundingClientRect()
	el.style.top = `${at.bottom + 4}px`
	el.style.left = `${Math.max(4, Math.min(at.right - el.offsetWidth, window.innerWidth - el.offsetWidth - 4))}px`
	el.style.maxHeight = `${window.innerHeight - at.bottom - 12}px`
}

let pullsFor = ''
async function refreshPulls(fresh = false): Promise<void> {
	const repo = state.repo
	if (!repo) return
	if (repo !== pullsFor) { pullsFor = repo; showPulls(null) }
	const r = await orca.plugin.request('lanes.pulls', { repo, fresh }, { timeoutMs: 30000 }).catch(() => null)
	if (r && repo === state.repo) showPulls(r.list)
}

function showPulls(next: PullList | null): void {
	const same = JSON.stringify(next) === JSON.stringify(pulls)
	pulls = next
	prBtn.hidden = !pulls
	prCount.textContent = pulls?.total ? String(pulls.total) : ''
	prBtn.title = !pulls?.total ? 'No open pull requests' : pulls.total === 1 ? '1 open pull request' : `${pulls.total} open pull requests`
	if (same) return
	if (state.results) renderResults(); else if (state.data) renderList()
	if (menu?.classList.contains('gl-prs')) { closeMenu(); if (pulls) drawPulls() }
}

function pullBadge(p: Pull): HTMLElement {
	return h('span', { class: `gl-badge gl-pr gl-pr-${p.state}`, title: `Pull request #${p.number}: ${p.title} (${PULL_WORD[p.state].toLowerCase()})` },
		icon('pr', 12), h('span', { class: 'gl-t' }, `#${p.number}`), p.state === 'open' ? null : h('span', { class: 'gl-t gl-pr-word' }, PULL_SHORT[p.state]))
}

const openPull = (p: Pull) => { if (p.url) void runAction(orca.plugin.request('lanes.openUrl', { url: p.url }), 'Opened on GitHub') }

function openPulls(): void {
	if (menu?.classList.contains('gl-prs')) { closeMenu(); return }
	closeMenu()
	drawPulls()
	void refreshPulls(true)
}

/** A row opens the pull request on GitHub, where it is reviewed and merged; the button beside it finds its commit in the graph. */
function drawPulls(): void {
	const listed = pulls?.pulls ?? []
	const rows = listed.map((p) => {
		const loaded = (state.results ?? state.commits).some((c) => c.hash === p.hash)
		const row = h('button', { class: 'gl-menu-item gl-run', type: 'button', title: `${p.title} — open on GitHub` },
			h('span', { class: `gl-mark gl-mark-${p.ci ?? 'skipped'}`, 'aria-label': p.ci ? CHECK_WORD[p.ci] : undefined }, p.ci ? icon(CHECK_ICON[p.ci]) : null),
			h('span', { class: 'gl-run-main' },
				h('span', { class: 'gl-run-title' }, p.title),
				h('span', { class: 'gl-run-sub gl-prs-sub' }, h('span', { class: 'gl-prs-by' }, `${pullBy(p)} ·`), h('span', { class: 'gl-prs-branch' }, p.branch), h('span', { class: 'gl-prs-base' }, `→ ${p.base}`))),
			h('span', { class: 'gl-run-time' },
				h('span', { class: `gl-prs-state gl-prs-${p.state}` }, PULL_WORD[p.state]),
				h('span', { class: 'gl-run-sub gl-prs-when' }, relativeTime(p.updated))))
		row.addEventListener('click', () => {
			closeMenu()
			openPull(p)
		})
		const find = btn('', { icon: 'branch', variant: 'ghost', size: 'sm', title: loaded ? 'Show in the graph' : 'Its commit is not in the loaded history', onClick: () => {
			closeMenu()
			if (state.selected === p.hash && expansion) list.querySelector('.gl-row-selected')?.scrollIntoView({ block: 'nearest' })
			else showInGraph(p.hash)
		} })
		find.disabled = !loaded
		return h('div', { class: 'gl-prs-row' }, row, find)
	})
	const rest = (pulls?.total ?? 0) - listed.length
	menu = h('div', { class: 'gl-menu gl-runs gl-prs', role: 'dialog', 'aria-label': 'Open pull requests' },
		h('div', { class: 'gl-runs-head' }, rows.length ? 'Open pull requests' : 'No open pull requests'), ...rows,
		rest > 0 ? h('div', { class: 'gl-menu-label' }, `and ${rest} older`) : null)
	root.append(menu)
	placeUnder(prBtn, menu)
}

async function load(more: boolean): Promise<boolean> {
	if (!state.repo) return false
	// Keep the old status line while refreshing: only a first load says Loading…
	if (!state.data) status.textContent = 'Loading…'
	const skip = more && state.data ? state.data.commits.length : 0
	const max = more ? PAGE : Math.max(PAGE, state.data && !more ? state.data.commits.length : 0)
	const r = await call(orca.plugin.request('lanes.load', {
		repo: state.repo, branches: state.branch ? [state.branch] : [], remotes: state.remotes, max, skip
	}, { timeoutMs: 60000 }))
	if (composing) await composing
	if (!r) { if (!state.data) setTimeout(() => { if (!state.data) void reload() }, RETRY_MS); return false }
	if ('error' in r) { list.replaceChildren(h('div', { class: 'gl-empty' }, r.error)); status.textContent = ''; return false }
	state.data = more && state.data ? { ...r, commits: [...state.data.commits, ...r.commits] } : r
	buildRows()
	renderBranches()
	updateAuthors()
	if (state.query || hasFilter(state.filter)) { await runSearch(); return true }
	renderList()
	renderBanner()
	if (state.selected && !state.commits.some((c) => c.hash === state.selected)) {
		// The selected row is gone (e.g. uncommitted changes were committed or discarded).
		closeDetails()
	} else if (state.selected) {
		// renderList already put the open details back from what we had; now update them in place.
		void showDetails(state.selected, true)
	}
	return true
}

/** A merge, rebase, cherry-pick or revert stopped on conflicts: say so and offer the way out. */
function renderBanner(): void {
	const op = state.data?.inProgress
	if (!op) { banner.hidden = true; banner.replaceChildren(); return }
	const abort = h('button', { class: 'gl-btn gl-btn-danger' }, `Abort ${op}`)
	abort.addEventListener('click', () => confirmAction({ title: `Abort ${op}`, ok: 'Abort', text: `Stops the ${op} and returns the branch to how it was before it started.`, build: () => ({ kind: 'abort', op }) }))
	banner.replaceChildren(h('span', {}, h('b', {}, `${op[0].toUpperCase()}${op.slice(1)} in progress.`), ' Resolve the conflicts, stage the files and commit — or abort.'), abort)
	banner.hidden = false
}

function buildRows(): void {
	const data = state.data as LoadOutput
	const commits: DisplayCommit[] = [...data.commits]
	const showsHead = !state.branch || state.branch === data.head.branch
	if (data.uncommitted > 0 && showsHead && data.head.hash) {
		commits.unshift({ hash: UNCOMMITTED, parents: [data.head.hash], author: '', email: '', date: Date.now() / 1000, committed: Date.now() / 1000, subject: `${data.uncommitted} changed file${data.uncommitted === 1 ? '' : 's'}`, uncommitted: true })
	}
	// Stashes go in by date, above the commit they were made on (children before parents).
	const loaded = new Set(data.commits.map((c) => c.hash))
	for (const st of state.branch ? [] : data.stashes) {
		if (!loaded.has(st.base)) continue
		const row: DisplayCommit = { hash: st.hash, parents: [st.base], author: '', email: '', date: st.created, committed: st.created, subject: st.message.replace(/^(WIP on|On) [^:]+: /, ''), stash: st, side: true }
		const baseAt = commits.findIndex((c) => c.hash === st.base)
		let at = commits.findIndex((c, i) => i <= baseAt && !c.uncommitted && c.committed <= st.created)
		if (at === -1 || at > baseAt) at = baseAt
		commits.splice(at, 0, row)
	}
	const layout = layoutGraph(commits)
	state.commits = commits
	state.rows = layout.rows
	state.width = Math.max(1, layout.width)
}

function renderBranches(): void {
	const refs = (state.data as LoadOutput).refs
	const opts = [h('option', { value: '' }, 'All branches')]
	for (const b of refs.heads) opts.push(h('option', { value: b.name, selected: b.name === state.branch }, b.name))
	if (state.remotes) for (const b of refs.remotes) opts.push(h('option', { value: b.name, selected: b.name === state.branch }, b.name))
	branchSelect.replaceChildren(...opts)
	branchSelect.value = state.branch
}

// ---------- rendering ----------
function refsByCommit(refs: RefInfo): Map<string, { kind: 'head' | 'remote' | 'tag'; name: string }[]> {
	const map = new Map<string, { kind: 'head' | 'remote' | 'tag'; name: string }[]>()
	const add = (hash: string, kind: 'head' | 'remote' | 'tag', name: string) => {
		const list = map.get(hash) ?? []
		list.push({ kind, name })
		map.set(hash, list)
	}
	refs.heads.forEach((r) => add(r.hash, 'head', r.name))
	if (state.remotes) refs.remotes.forEach((r) => add(r.hash, 'remote', r.name))
	refs.tags.forEach((r) => add(r.hash, 'tag', r.name))
	return map
}

/** A lane segment as SVG path data: straight down, or sideways with a rounded corner (railway style). */
function segmentPath(x1: number, y1: number, x2: number, y2: number): string {
	if (x1 === x2) return `M${x1} ${y1}L${x2} ${y2}`
	const dir = x2 > x1 ? 1 : -1
	// As round as the space allows: a quarter circle across the whole gap when it fits.
	const r = Math.min(Math.abs(x2 - x1), Math.abs(y2 - y1))
	return y1 === 0
		// Coming down from above into the dot: down, quarter circle, across.
		? `M${x1} ${y1}L${x1} ${y2 - r}A${r} ${r} 0 0 ${dir > 0 ? 0 : 1} ${x1 + dir * r} ${y2}L${x2} ${y2}`
		// Leaving the dot for another lane: across, quarter circle, down.
		: `M${x1} ${y1}L${x2 - dir * r} ${y1}A${r} ${r} 0 0 ${dir > 0 ? 1 : 0} ${x2} ${y1 + r}L${x2} ${y2}`
}

/** The checked-out commit; merges keep a hollow centre. Solid shapes are ~11px wide and hollow ones ~13px, which look equally big. */
function headDotSvg(cx: number, cy: number, color: string, isMerge: boolean, style = headDot): SVGElement[] {
	const bg = 'var(--row-bg)'
	const fill = isMerge ? bg : color
	switch (style) {
		case 'glow': return [
			s('circle', { cx, cy, r: 6.5, fill: color, 'fill-opacity': 0.3 }),
			s('circle', { cx, cy, r: 4.6, fill: color })
		]
		case 'rim': return [s('circle', { cx, cy, r: isMerge ? 5.5 : 4.5, fill, stroke: 'var(--fg-strong)', 'stroke-width': LINE_W })]
		case 'diamond': {
			const half = isMerge ? 4.25 : 3.4
			return [s('rect', { x: cx - half, y: cy - half, width: half * 2, height: half * 2, rx: isMerge ? 1.25 : 1, transform: `rotate(45 ${cx} ${cy})`, fill, stroke: color, 'stroke-width': LINE_W })]
		}
		default: return [
			s('circle', { cx, cy, r: 5.6, fill: bg, stroke: color, 'stroke-width': 1.8 }),
			isMerge
				? s('circle', { cx, cy, r: 2, fill: bg, stroke: color, 'stroke-width': 1.3 })
				: s('circle', { cx, cy, r: 2.7, fill: color })
		]
	}
}

function graphSvg(row: Row, commit: DisplayCommit, isHead: boolean, belowWip = false): SVGElement {
	const width = graphPx()
	const x = (col: number) => 4 + col * LANE_W + LANE_W / 2
	const y = { top: 0, mid: ROW_H / 2, bottom: ROW_H }
	const svg = s('svg', { width, height: ROW_H, class: 'gl-graph' })
	for (const seg of row.segments) {
		const d = segmentPath(x(seg.fromCol), y[seg.fromY], x(seg.toCol), y[seg.toY])
		const wip = (commit.uncommitted && seg.fromY === 'mid') || (belowWip && seg.fromY === 'top' && seg.fromCol === row.col && seg.toCol === row.col)
		if (seg.color === SIDE) { svg.append(s('path', { d, stroke: STASH, 'stroke-width': LINE_W, fill: 'none', 'stroke-linecap': 'round', 'stroke-dasharray': '2 3' })); continue }
		svg.append(s('path', { d, stroke: wip ? WIP : laneColor(seg.color), 'stroke-width': LINE_W, fill: 'none', 'stroke-linecap': 'round', 'stroke-dasharray': wip ? '3 2.5' : undefined }))
	}
	const color = laneColor(row.color)
	const cx = x(row.col), cy = y.mid
	// A ring of row background around every dot keeps lines from touching it.
	const marked = isHead && headDot !== 'none'
	svg.append(s('circle', { cx, cy, r: marked ? 8.5 : 7.5, fill: 'var(--row-bg)' }))
	if (commit.uncommitted) {
		svg.append(s('circle', { cx, cy, r: 4.8, fill: 'var(--row-bg)', stroke: WIP, 'stroke-width': LINE_W }))
	} else if (commit.stash) {
		// Stash: a small rounded square, so it never reads as a commit.
		svg.append(s('rect', { x: cx - 5, y: cy - 5, width: 10, height: 10, rx: 2.5, fill: 'var(--row-bg)', stroke: STASH, 'stroke-width': LINE_W }))
	} else if (marked) {
		svg.append(...headDotSvg(cx, cy, laneColor(headLane(graphTheme, row.color)), commit.parents.length > 1))
	} else if (commit.parents.length > 1) {
		// Merge commits: hollow rings.
		svg.append(s('circle', { cx, cy, r: 4.8, fill: 'var(--row-bg)', stroke: color, 'stroke-width': LINE_W }))
	} else {
		svg.append(s('circle', { cx, cy, r: 4.6, fill: color }))
	}
	return svg
}

/** "You are here": a dashed arrow in the dot's colour from the branch label to the checked-out row's dot. */
function headArrowSvg(color: string): SVGElement {
	const cy = ROW_H / 2
	const svg = s('svg', { class: 'gl-head-arrow', stroke: color, fill: 'none', 'stroke-width': 1.6, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' })
	svg.append(s('line', { x1: '100%', x2: 2, y1: cy, y2: cy, 'stroke-dasharray': '3 3' }))
	svg.append(s('path', { d: `M5 ${cy - 4}L0 ${cy}L5 ${cy + 4}` }))
	return svg
}

function groupHeader(label: string, passing: Row['segments'], width = graphPx(), wip = false): HTMLElement {
	// Lanes that continue past the header are drawn straight through it.
	// Full-height lines (y2 = 100%), so they meet the rows above and below with no gap at any zoom level.
	const svg = s('svg', { width, height: '100%', class: 'gl-graph', preserveAspectRatio: 'none' })
	for (const seg of passing) {
		const x = 4 + seg.toCol * LANE_W + LANE_W / 2
		svg.append(s('line', { x1: x, x2: x, y1: 0, y2: '100%', stroke: wip ? WIP : laneColor(seg.color), 'stroke-width': LINE_W, 'stroke-dasharray': wip ? '3 2.5' : seg.color === SIDE ? '2 3' : undefined }))
	}
	return h('div', { class: 'gl-group', role: 'heading', 'aria-level': 3 },
		h('div', { class: 'gl-cell-graph gl-group-graph', style: `width:${width}px` }, svg as unknown as Node),
		h('span', { class: 'gl-group-label' }, label))
}

function messageCell(commit: DisplayCommit, pills: HTMLElement[]): HTMLElement {
	const landed = commit.uncommitted || commit.stash ? null : landedInfo(commit, state.data?.github === true)
	const request = landed ? /^[PM]R ([#!]\d+)$/.exec(landed.badge)?.[1] : undefined
	// Without its badge a squashed pull request is a plain commit, number and all.
	if (landed && (landed.title ? showPrs : commit.parents.length > 1)) {
		// A merge icon says "pull request", so the badge only needs the number: "#174".
		return h('div', { class: 'gl-cell-msg', title: commit.subject }, ...pills,
			request && !showPrs ? null : h('span', { class: 'gl-badge', title: request ? `${landed.badge.startsWith('MR') ? 'Merge' : 'Pull'} request ${request}` : landed.badge }, icon(request ? 'pr' : 'merge', 12), h('span', { class: 'gl-t' }, request ?? landed.badge)),
			h('span', { class: 'gl-subject' }, landed.branch))
	}
	if (commit.uncommitted) {
		return h('div', { class: 'gl-cell-msg' }, h('span', { class: 'gl-badge gl-badge-wip' }, icon('pencil', 12), h('span', { class: 'gl-t' }, 'Uncommitted')), h('span', { class: 'gl-subject' }, commit.subject))
	}
	if (commit.stash) {
		return h('div', { class: 'gl-cell-msg', title: `${commit.stash.ref}: ${commit.stash.message}` }, h('span', { class: 'gl-badge gl-badge-stash' }, icon('stash', 12), h('span', { class: 'gl-t' }, 'Stash')), h('span', { class: 'gl-subject' }, commit.subject))
	}
	return h('div', { class: 'gl-cell-msg' }, ...pills, h('span', { class: 'gl-subject', title: commit.subject }, commit.subject))
}

/** Characters a label must keep room for: a ticket's number and its …, or a short name whole. */
const nameLength = (name: string) => {
	const number = nameParts(name).find((p) => p.role === 'number')
	return number ? number.text.length + 2 : name.length
}

function branchName(name: string, remote: boolean): HTMLElement[] {
	const parts = nameParts(name, remote)
	if (parts[0].role === 'start') return [h('span', { class: 'gl-pill-text gl-t gl-name-start' }, parts[0].text), h('span', { class: 'gl-pill-text gl-t gl-name-end' }, parts[1].text)]
	return [h('span', { class: 'gl-pill-text gl-t' }, ...parts.map((p) => (p.role === 'end' || p.role === 'number' ? p.text : h('span', { class: `gl-name-${p.role}` }, p.text))))]
}

function commitRow(commit: DisplayCommit, graph: Node, laneIndex: number): HTMLElement {
	const data = state.data as LoadOutput
	const refMap = refsByCommit(data.refs)
	const refs = refMap.get(commit.hash) ?? []
	const pills = refs.map((ref) => {
		const current = ref.kind === 'head' && ref.name === data.head.branch
		return h('span', {
			class: `gl-pill gl-pill-${ref.kind}${current ? ' gl-pill-current' : ''}${ref.name.length <= 8 ? ' gl-pill-short' : ''}${ref.kind === 'remote' && repeatsLocalBranch(ref.name, refs) ? ' gl-pill-repeat' : ''}`,
			style: `--lane:${laneColor(current ? headLane(graphTheme, laneIndex) : laneIndex)};--chars:${nameLength(ref.name)}`,
			title: ref.kind === 'tag' ? `Tag ${ref.name}` : current ? `${ref.name} (checked out)` : `${ref.kind === 'remote' ? 'Remote branch' : 'Branch'} ${ref.name}\nDouble-click to check out`,
			'data-ref': ref.name, 'data-kind': ref.kind
		},
		// Small line icons tell the kinds apart at a glance; the checked-out branch keeps its dot instead.
		current ? null : icon(ref.kind === 'tag' ? 'tag' : ref.kind === 'remote' ? 'cloud' : 'branch', 12),
		...branchName(ref.name, ref.kind === 'remote'))
	})
	if (showPrs) pills.push(...pullsAt(pulls, commit.hash).map(pullBadge))
	return h('div', {
		class: `gl-row${commit.uncommitted ? ' gl-row-uncommitted' : ''}${commit.stash ? ' gl-row-stash' : ''}${commit.parents.length > 1 ? ' gl-row-merge' : ''}${state.selected === commit.hash ? ' gl-row-selected' : ''}`,
		'data-hash': commit.hash, role: 'row'
	},
		h('div', { class: 'gl-cell-graph' }, graph, headArrow && !state.results && commit.hash === data.head.hash ? headArrowSvg(laneColor(headLane(graphTheme, laneIndex))) as unknown as Node : null),
		messageCell(commit, ciPlace === 'inline' ? [...pills, checkMark(commit)].filter((el): el is HTMLElement => el !== null) : pills),
		h('div', { class: 'gl-cell-ci' }, ciPlace === 'column' ? checkMark(commit) : null),
		h('div', { class: 'gl-cell-author', title: commit.email }, commit.uncommitted ? '' : commit.author),
		h('div', { class: 'gl-cell-date', title: commit.uncommitted ? '' : fullDate(commit.committed) }, commit.uncommitted ? '' : rowTime(commit.committed)),
		h('div', { class: 'gl-cell-hash' }, commit.uncommitted ? '' : commit.hash.slice(0, 7))
	)
}

// ---------- column widths: drag a title's edge, double-click it to reset ----------
type Column = 'graph' | 'author' | 'date' | 'hash'
const COLUMN_MIN: Record<Column, number> = { graph: LANE_W + 6, author: 44, date: 44, hash: 48 }
const MESSAGE_MIN = 120
/** `graph` cuts off the outer lanes; `graphExtra` is the room right of them. At most one is set. */
let columnWidths: Partial<Record<Column | 'graphExtra', number>> = {}
let graphNatural = 0
const graphLanes = () => (state.results ? 1 : state.width)
function setGraphChoice(c: GraphChoice): void {
	delete columnWidths.graph
	delete columnWidths.graphExtra
	if (c.cut !== undefined) columnWidths.graph = c.cut
	if (c.extra !== undefined) columnWidths.graphExtra = c.extra
}
const saveColumnWidths = () => void orca.storage.set('columnWidths', columnWidths as Record<string, number>).catch(() => undefined)
/** The graph's edge goes where it is dragged; only when it gets narrower than the lanes are the outer ones cut off. */
function layoutColumns(natural = graphNatural): void {
	graphNatural = natural
	const head = state.rows[state.commits.findIndex((c) => c.hash === state.data?.head.hash)]
	const headLanes = head ? Math.max(head.col, ...head.segments.flatMap((x) => [x.fromCol, x.toCol])) + 1 : 0
	const { width: chosen, arrow } = graphWidth({ cut: columnWidths.graph, extra: columnWidths.graphExtra }, graphLanes(), headLanes, headArrow && !state.results)
	// A column made wide in a wide panel leaves room for the messages in a narrow one.
	const graph = chosen > natural ? Math.max(natural, Math.min(chosen, Math.round(list.clientWidth * .6))) : chosen
	list.style.setProperty('--graph-w', `${graph}px`)
	// The arrow's tip stays a little right of the lanes on its own row; its tail follows the column's edge.
	list.style.setProperty('--arrow-x', `${headLanes * LANE_W + 8}px`)
	for (const c of ['author', 'date', 'hash'] as const) {
		if (columnWidths[c]) list.style.setProperty(`--w-${c}`, `${columnWidths[c]}px`); else list.style.removeProperty(`--w-${c}`)
	}
	list.classList.toggle('gl-no-arrow', !arrow)
	list.classList.toggle('gl-graph-slim', graph < 48)
}
function grip(column: Column): HTMLElement {
	const el = h('i', { class: `gl-grip gl-grip-${column}`, title: 'Drag to resize, double-click to reset' })
	el.addEventListener('dblclick', () => {
		if (column === 'graph') setGraphChoice({}); else delete columnWidths[column]
		layoutColumns()
		saveColumnWidths()
	})
	el.addEventListener('pointerdown', (e) => {
		if (e.button !== 0) return
		e.preventDefault()
		const widthOf = (cls: string) => list.querySelector<HTMLElement>(`.gl-colhead > .gl-cell-${cls}`)?.offsetWidth ?? 0
		const x = e.clientX, start = widthOf(column)
		const most = start + widthOf('msg') - MESSAGE_MIN
		let moved = false
		const move = (m: PointerEvent) => {
			const dx = m.clientX - x
			if (!moved && Math.abs(dx) < 3) return
			moved = true
			document.body.classList.add('gl-resizing')
			const to = Math.max(COLUMN_MIN[column], Math.min(most, start + (column === 'graph' ? dx : -dx)))
			if (column === 'graph') setGraphChoice(dragGraph(to, graphLanes(), headArrow && !state.results)); else columnWidths[column] = Math.round(to)
			layoutColumns()
		}
		const end = () => {
			window.removeEventListener('pointermove', move)
			window.removeEventListener('pointerup', end)
			window.removeEventListener('pointercancel', end)
			document.body.classList.remove('gl-resizing')
			if (moved) saveColumnWidths()
		}
		window.addEventListener('pointermove', move)
		window.addEventListener('pointerup', end)
		window.addEventListener('pointercancel', end)
	})
	return el
}
async function readColumnWidths(): Promise<void> {
	const saved = await orca.storage.get('columnWidths').catch(() => null)
	if (!saved || typeof saved !== 'object') return
	for (const c of Object.keys(COLUMN_MIN) as Column[]) {
		const w = (saved as Record<string, unknown>)[c]
		if (typeof w === 'number' && w >= COLUMN_MIN[c] && w < 2000) columnWidths[c] = w
	}
	const extra = (saved as Record<string, unknown>).graphExtra
	if (typeof extra === 'number' && extra >= 0 && extra < 2000 && columnWidths.graph === undefined) columnWidths.graphExtra = extra
	layoutColumns()
}

/** Column titles, in the same grid as the rows so each title sits over its column. */
function columnHeader(graphWidth: number): HTMLElement {
	return h('div', { class: 'gl-colhead', role: 'row' },
		h('div', { class: 'gl-cell-graph', style: `width:${graphWidth}px`, role: 'columnheader', 'aria-label': 'Graph' }, 'Graph'),
		h('div', { class: 'gl-cell-msg', role: 'columnheader' }, 'Description'),
		h('div', { class: 'gl-cell-ci', role: 'columnheader', title: 'Results of GitHub checks' }, 'CI'),
		h('div', { class: 'gl-cell-author', role: 'columnheader' }, 'Author'),
		h('div', { class: 'gl-cell-date', role: 'columnheader' }, 'Date'),
		h('div', { class: 'gl-cell-hash', role: 'columnheader' }, 'Commit'),
		grip('graph'), grip('author'), grip('date'), grip('hash'))
}

function renderList(): void {
	list.classList.toggle('gl-ci', ciColumn())
	if (state.results) { renderResults(); return }
	const data = state.data as LoadOutput
	const now = Date.now()
	const rows: HTMLElement[] = [columnHeader(graphPx())]
	let group = ''
	state.commits.forEach((commit, i) => {
		const row = state.rows[i]
		if (!commit.uncommitted) {
			const g = dateGroup(commit.committed, now)
			if (dateHeaders && g !== group) {
				const passing = i > 0 ? state.rows[i - 1].segments.filter((seg) => seg.toY === 'bottom') : []
				rows.push(groupHeader(g, passing, undefined, i > 0 && !!state.commits[i - 1].uncommitted))
				group = g
			}
		}
		rows.push(commitRow(commit, graphSvg(row, commit, commit.hash === data.head.hash, i > 0 && !!state.commits[i - 1].uncommitted) as unknown as Node, row.color))
	})
	if (data.more) {
		rows.push(h('div', { class: 'gl-more-row' }, btn(`Load ${PAGE} more`, { size: 'sm', onClick: () => void reload(true) })))
	}
	if (rows.length === 1) rows.push(h('div', { class: 'gl-empty' }, 'No commits yet.'))
	const anchor = scrollAnchor()
	const caret = keepCaret()
	layoutColumns(graphPx())
	list.replaceChildren(...rows)
	// Put the open details back before restoring the scroll: without them the list is shorter for a moment
	// and the browser clamps scrollTop, which made the view jump on every refresh.
	if (state.selected && state.details && state.commits.some((c) => c.hash === state.selected)) renderDetails(state.selected, state.details)
	restoreScroll(anchor)
	caret()
	markCursor()
	const n = data.commits.length
	const { branch, upstream, ahead, behind } = data.head
	const other = upstream && upstream.slice(upstream.indexOf('/') + 1) !== branch ? ` ${upstream}` : ''
	statusParts = {
		count: `${n}${data.more ? '+' : ''} commits`,
		branch: branch ? `on ${branch}` : 'detached HEAD',
		sync: upstream ? (ahead || behind ? `↑${ahead} ↓${behind}${other}` : other ? `in sync with${other}` : 'in sync') : branch ? 'not pushed yet' : ''
	}
	renderStatus(false)
	updateSyncButtons()
}

let statusParts = { count: '', branch: '', sync: '' }
let flashTimer: ReturnType<typeof setTimeout> | null = null
/** The status line, ending in when the panel last loaded; `flash` lights that time up after a refresh. */
function renderStatus(flash: boolean): void {
	if (state.results) return
	const { count, branch, sync } = statusParts
	const time = updatedAt ? h('span', { class: `gl-status-updated${flash ? ' gl-flash' : ''}`, title: `Updated ${updatedAt.toLocaleTimeString()}` }, `updated ${updatedAt.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`) : null
	status.replaceChildren(
		h('span', { class: 'gl-status-count' }, count), h('span', { class: 'gl-status-branch', title: `${branch}${state.data?.head.upstream ? ` · tracks ${state.data.head.upstream}` : ''}` }, branch),
		...(sync ? [h('span', {}, sync)] : []), ...(time ? [time] : []))
	if (flash && time) {
		if (flashTimer) clearTimeout(flashTimer)
		flashTimer = setTimeout(() => time.classList.remove('gl-flash'), 900)
	}
}

/** Search results: no lanes (their parents are not shown), one dot per commit, grouped by date. */
function renderResults(): void {
	list.classList.toggle('gl-ci', ciColumn())
	const results = state.results as LogCommit[]
	const now = Date.now()
	const rows: HTMLElement[] = [columnHeader(LANE_W + 8)]
	let group = ''
	for (const commit of results) {
		const g = dateGroup(commit.committed, now)
		if (dateHeaders && g !== group) { rows.push(groupHeader(g, [], LANE_W + 8)); group = g }
		const svg = s('svg', { width: LANE_W + 8, height: ROW_H, class: 'gl-graph' })
		svg.append(s('circle', { cx: 4 + LANE_W / 2, cy: ROW_H / 2, r: commit.parents.length > 1 ? 3 : 4, fill: 'var(--orca-muted-foreground)' }))
		rows.push(commitRow(commit, svg as unknown as Node, 0))
	}
	const what = describeSearch()
	if (rows.length === 1) rows.push(h('div', { class: 'gl-empty' }, `No commits match ${what}.`))
	layoutColumns(LANE_W + 8)
	list.replaceChildren(...rows)
	markCursor()
	status.textContent = `${results.length}${state.resultsTruncated ? '+' : ''} result${results.length === 1 && !state.resultsTruncated ? '' : 's'} for ${what} · ${state.query ? 'Esc to clear search' : 'Clear filters to see the graph'}`
}

/** "fix" · author Lee · in lib/ · last 7 days */
function describeSearch(): string {
	const parts: string[] = []
	if (state.query) parts.push(`"${state.query}"`)
	const f = state.filter
	if (f.author?.trim()) parts.push(`author ${f.author.trim()}`)
	if (cleanPath(f.path)) parts.push(`in ${cleanPath(f.path)}`)
	if (f.since && SINCE_CHOICES[f.since] && f.since !== '') parts.push(SINCE_CHOICES[f.since].toLowerCase())
	return parts.join(' · ')
}

function updateFilterUi(): void {
	const f = state.filter
	const n = [f.author?.trim(), cleanPath(f.path), f.since].filter(Boolean).length
	filterCount.textContent = n ? String(n) : ''
	filterBtn.setAttribute('aria-pressed', String(!filterBar.hidden || n > 0))
	clearFiltersBtn.toggleAttribute('disabled', n === 0)
}

let searchKey = ''
async function runSearch(): Promise<void> {
	const query = searchBox.value.trim()
	state.query = query
	const filter = { ...state.filter }
	if ((!query && !hasFilter(filter)) || !state.repo) { state.results = null; if (state.data) { buildRows(); renderList() } return }
	status.textContent = query ? 'Searching…' : 'Filtering…'
	const key = JSON.stringify([query, filter])
	searchKey = key
	const r = await call(orca.plugin.request('lanes.search', { repo: state.repo, query, remotes: state.remotes, max: 300, filter }, { timeoutMs: 60000 }))
	if (!r || searchKey !== key) return
	if ('error' in r) { toast(r.error, true); return }
	state.results = r.commits
	state.resultsTruncated = r.truncated
	state.commits = r.commits
	renderList()
}

// ---------- details: an expansion right under the clicked row ----------
/** The row the keyboard is on. */
let cursor: string | null = null
let expansion: HTMLElement | null = null
const openDiffs = new Set<string>()
/** The last diff shown per open file, so a refresh redraws it at once instead of after a fetch. */
const diffCache = new Map<string, { diff: string; truncated: boolean } | { error: string }>()

const SLIDE_MS = 220
const calm = matchMedia('(prefers-reduced-motion: reduce)')
let slideFrame = 0
/** Closed cards still folding away count too. */
const cards = () => [...list.querySelectorAll<HTMLElement>(':scope > .gl-expand')]
function removeCard(box: HTMLElement): void {
	const row = box.previousElementSibling as HTMLElement | null
	box.remove()
	if (row?.dataset.hash !== state.selected) row?.classList.remove('gl-row-selected')
}
/**
 * Opens one card and folds the others in the same frames, so the rows around them move once, in one direction.
 * Whole pixels only: fractions make the text shake. `still` is the row to keep under the mouse.
 */
function slideCards(open: HTMLElement | null, still: HTMLElement | null, startHeight = 0): void {
	cancelAnimationFrame(slideFrame)
	const moves = cards().map((box) => {
		const opening = box === open
		const exact = box.getBoundingClientRect().height
		const height = Math.ceil(exact)
		const style = getComputedStyle(box)
		const above = !!still && !!(box.compareDocumentPosition(still) & Node.DOCUMENT_POSITION_FOLLOWING)
		return {
			box, above,
			height: opening ? [startHeight, height] : [height, 0],
			margin: opening ? [startHeight ? 10 : 0, 10] : [Math.round(exact + parseFloat(style.marginBottom)) - height, 0],
			opacity: opening ? [startHeight ? 1 : 0, 1] : [Number(style.opacity), 0]
		}
	})
	const gap = moves.reduce((sum, m) => sum + (m.above ? m.height[0] + m.margin[0] : 0), 0)
	// Near the top there may be too little to scroll back: the row then glides the rest of the way.
	const scrollBack = Math.min(gap, Math.floor(list.scrollTop))
	let scrolled = 0
	const draw = (p: number) => {
		const at = ([from, to]: number[]) => from + (to - from) * p
		// Edges are rounded, not each height: single roundings add up to a shake of a pixel.
		let end = 0
		const upTo = (part: number) => { const from = Math.round(end); end += part; return Math.round(end) - from }
		let left = 0
		for (const m of moves) {
			const height = upTo(at(m.height)), margin = upTo(at(m.margin))
			m.box.style.height = `${height}px`
			m.box.style.marginBottom = `${margin}px`
			m.box.style.opacity = String(at(m.opacity))
			if (m.above) left += height + margin
		}
		if (!gap) return
		const target = Math.round((gap - left) * scrollBack / gap)
		if (target !== scrolled) list.scrollTop -= target - scrolled
		scrolled = target
	}
	for (const m of moves) m.box.classList.add('gl-x-sliding')
	if (gap) list.style.overflowAnchor = 'none'
	draw(0)
	let start = 0
	const step = (now: number) => {
		start ||= now
		const t = Math.min(1, (now - start) / SLIDE_MS)
		draw(t < 0.5 ? 2 * t * t : 1 - 2 * (1 - t) ** 2)
		if (t < 1) { slideFrame = requestAnimationFrame(step); return }
		for (const { box } of moves) {
			if (box !== open) { removeCard(box); continue }
			box.classList.remove('gl-x-sliding')
			box.style.height = box.style.marginBottom = box.style.opacity = ''
			if (box.isConnected) wholePixels.observe(box, { box: 'border-box' })
		}
		list.style.overflowAnchor = ''
	}
	slideFrame = requestAnimationFrame(step)
}
function closeDetails(smooth = false): void {
	expansion = null
	innerScroll = { hash: '', tops: {} }
	state.selected = null
	state.details = null
	openDiffs.clear()
	diffCache.clear()
	wholePixels.disconnect()
	if (smooth && !calm.matches && cards().length) { slideCards(null, null); return }
	cards().forEach(removeCard)
	list.querySelectorAll('.gl-row-selected').forEach((r) => r.classList.remove('gl-row-selected'))
}

/** Commits never change, so one that was read before opens at once. */
const loaded = new Map<string, Promise<DetailsOutput | { error: string } | null>>()
function loadDetails(hash: string): Promise<DetailsOutput | { error: string } | null> {
	const had = loaded.get(hash)
	if (had) return had
	const reading = call(orca.plugin.request('lanes.details', { repo: state.repo as string, hash }))
	if (hash === UNCOMMITTED) return reading
	loaded.set(hash, reading)
	if (loaded.size > 50) loaded.delete(loaded.keys().next().value as string)
	void reading.then((r) => { if (!r || 'error' in r) loaded.delete(hash) })
	return reading
}
async function showDetails(hash: string, refresh = false, smooth = false): Promise<void> {
	if (!state.repo) return
	if (!refresh && state.selected === hash && expansion) { closeDetails(smooth); return }
	if (!refresh) { openDiffs.clear(); diffCache.clear() }
	state.selected = hash
	// A row whose card is still open keeps its look until the card is gone.
	list.querySelectorAll('.gl-row-selected').forEach((r) => { if (!r.nextElementSibling?.classList.contains('gl-expand')) r.classList.remove('gl-row-selected') })
	list.querySelector(`.gl-row[data-hash="${CSS.escape(hash)}"]`)?.classList.add('gl-row-selected')
	const r = await loadDetails(hash)
	if (composing) await composing
	if (!r || state.selected !== hash) return
	if ('error' in r) { toast(r.error, true); return }
	state.details = r
	renderDetails(hash, r, smooth && !calm.matches)
}

/** Lanes that continue below the selected row, drawn through the expansion so the graph stays whole. */
function passThrough(hash: string): SVGElement {
	const i = state.commits.findIndex((c) => c.hash === hash)
	const row = state.results ? null : state.rows[i]
	const width = state.results ? LANE_W + 8 : graphPx()
	const svg = s('svg', { width, height: '100%', class: 'gl-graph', preserveAspectRatio: 'none' })
	if (row) for (const seg of row.segments.filter((x) => x.toY === 'bottom')) {
		const x = 4 + seg.toCol * LANE_W + LANE_W / 2
		const wip = !!state.commits[i]?.uncommitted
		svg.append(s('line', { x1: x, x2: x, y1: 0, y2: '100%', stroke: wip ? WIP : laneColor(seg.color), 'stroke-width': LINE_W, 'stroke-dasharray': wip ? '3 2.5' : seg.color === SIDE ? '2 3' : undefined }))
	}
	return svg
}

// A details box with a fractional height puts every row below it between two pixels, and their text off centre.
const wholePixels = new ResizeObserver(([entry]) => {
	const box = entry.target as HTMLElement
	const height = box.getBoundingClientRect().height
	box.style.setProperty('--whole', `${Math.ceil(height) - height}px`)
})

// ---------- height of the open commit: drag its bottom edge, double-click to reset ----------
/** Where the text inside it is scrolled to: a refresh rebuilds the box. */
let innerScroll: { hash: string; tops: Record<string, number> } = { hash: '', tops: {} }
list.addEventListener('scroll', (e) => {
	const el = e.target as HTMLElement
	if (el !== list && /^gl-x-(cols|info|files)$/.test(el.className)) innerScroll.tops[el.className] = el.scrollTop
}, true)
const HEIGHT_MIN = 110
/** The most an open commit may take; a shorter one stays as short as it is. Null: always all of it. */
let detailsHeight: number | null = null
function limitHeight(box: HTMLElement): void {
	box.classList.toggle('gl-x-limited', detailsHeight !== null)
	if (detailsHeight !== null) box.style.setProperty('--x-h', `${detailsHeight}px`)
}
function heightGrip(): HTMLElement {
	const el = h('div', { class: 'gl-x-grip', title: 'Drag to change the height, double-click to show everything' })
	const save = () => void orca.storage.set('detailsHeight', detailsHeight).catch(() => undefined)
	const apply = () => { if (expansion) limitHeight(expansion) }
	el.addEventListener('click', (e) => e.stopPropagation())
	el.addEventListener('dblclick', () => { detailsHeight = null; apply(); save() })
	el.addEventListener('pointerdown', (e) => {
		if (e.button !== 0 || !expansion) return
		e.preventDefault()
		const body = () => expansion?.querySelector<HTMLElement>('.gl-x-body')
		const start = body()?.offsetHeight ?? 0
		const y = e.clientY + list.scrollTop
		expansion.classList.remove('gl-x-limited')
		const full = body()?.offsetHeight ?? 0
		apply()
		let moved = false
		const move = (m: PointerEvent) => {
			const dy = m.clientY + list.scrollTop - y
			if (!moved && Math.abs(dy) < 3) return
			moved = true
			document.body.classList.add('gl-resizing-y')
			const wanted = Math.round(Math.max(HEIGHT_MIN, start + dy))
			detailsHeight = wanted >= full - 4 ? null : wanted
			apply()
		}
		const end = () => {
			window.removeEventListener('pointermove', move)
			window.removeEventListener('pointerup', end)
			window.removeEventListener('pointercancel', end)
			document.body.classList.remove('gl-resizing-y')
			if (moved) save()
		}
		window.addEventListener('pointermove', move)
		window.addEventListener('pointerup', end)
		window.addEventListener('pointercancel', end)
	})
	return el
}
async function readDetailsHeight(): Promise<void> {
	const saved = await orca.storage.get('detailsHeight').catch(() => null)
	if (typeof saved !== 'number' || saved < HEIGHT_MIN || saved > 5000) return
	detailsHeight = saved
	if (expansion) limitHeight(expansion)
}

function renderDetails(hash: string, d: DetailsOutput, smooth = false): void {
	const rowEl = list.querySelector<HTMLElement>(`.gl-row[data-hash="${CSS.escape(hash)}"]`)
	if (!rowEl) return
	const uncommitted = hash === UNCOMMITTED
	const commit = state.commits.find((c) => c.hash === hash) as DisplayCommit
	const close = btn('', { icon: 'close', variant: 'ghost', size: 'sm', title: 'Close details', onClick: () => closeDetails(true) })
	close.classList.add('gl-x-close')

	const stashActions = () => actionBar([[
		btn('Apply', { icon: 'pull', size: 'sm', title: 'Apply and keep the stash', onClick: () => stashApplyDialog(commit.stash as StashEntry) }),
		btn('Pop', { icon: 'stash', size: 'sm', title: 'Apply and remove the stash', onClick: () => confirmAction({ title: 'Pop stash', ok: 'Pop', text: 'Applies the stash to your working tree and removes it from the list.', build: () => ({ kind: 'stashPop', ref: (commit.stash as StashEntry).ref }) }) }),
		btn('Branch', { icon: 'branch', size: 'sm', title: 'Create a branch from the stash', onClick: () => stashBranchDialog(commit.stash as StashEntry) })
	]], [
		btn('Drop…', { icon: 'trash', variant: 'danger', size: 'sm', title: 'Delete the stash', onClick: () => stashDropDialog(commit.stash as StashEntry) })
	])
	const commitActions = () => actionBar([
		[
			btn('Check out', { icon: 'checkout', size: 'sm', title: 'Check out this commit (detached HEAD)', onClick: () => void runAndReload({ kind: 'checkoutCommit', hash }, 'Checked out (detached HEAD)') }),
			btn('Branch', { icon: 'branch', size: 'sm', title: 'Create a branch here', onClick: () => createBranchDialog(commit) }),
			btn('Tag', { icon: 'tag', size: 'sm', title: 'Create a tag here', onClick: () => tagDialog(commit) })
		], [
			btn('Cherry-pick', { icon: 'cherry', size: 'sm', title: `Apply this commit on top of ${currentName()}`, onClick: () => confirmAction({ title: 'Cherry-pick', text: `Applies this commit on top of ${currentName()}.`, build: () => ({ kind: 'cherryPick', hash, merge: commit.parents.length > 1 }) }) }),
			btn('Revert', { icon: 'revert', size: 'sm', title: 'Add a commit that undoes this one', onClick: () => confirmAction({ title: 'Revert', text: `Adds a new commit on ${currentName()} that undoes this one.`, build: () => ({ kind: 'revert', hash, merge: commit.parents.length > 1 }) }) })
		]
	], [
		btn('Reset…', { icon: 'reset', variant: 'danger', size: 'sm', title: `Move ${currentName()} to this commit`, onClick: () => resetDialog(commit) })
	])

	let info: HTMLElement
	if (commit?.stash) {
		const st = commit.stash
		info = h('div', { class: 'gl-x-info' },
			h('div', { class: 'gl-x-title' }, commit.subject || '(no message)'),
			kvTable([
				['Stash', copyable(st.ref, st.ref)],
				['Made on', commitLink(st.base)],
				['Date', dateValue(st.created)]
			]),
			stashActions())
	} else if (uncommitted) {
		info = h('div', { class: 'gl-x-info' },
			h('div', { class: 'gl-x-title' }, 'Uncommitted changes'),
			commitForm(d.files, d.risks ?? []),
			actionBar([
				[btn('Stash…', { icon: 'stash', size: 'sm', title: 'git stash push', onClick: () => stashDialog() })]
			], [
				btn('Discard all…', { icon: 'trash', variant: 'danger', size: 'sm', title: 'git reset --hard', onClick: () => discardAllDialog() }),
				btn('Clean…', { icon: 'clean', variant: 'danger', size: 'sm', title: 'Delete untracked files (git clean)', onClick: () => confirmAction({ title: 'Clean untracked files', text: 'Deletes every untracked file and folder (ignored files are kept). This cannot be undone.', build: () => ({ kind: 'clean' }) }) })
			]))
	} else {
		const i = d.info
		const refs = state.data ? refsByCommit(state.data.refs).get(hash) ?? [] : []
		const body = i ? i.body.split('\n').slice(1).join('\n').trim() : ''
		info = h('div', { class: 'gl-x-info' },
			h('div', { class: 'gl-x-title' }, (i?.body ?? commit.subject).split('\n')[0]),
			...pullsAt(pulls, hash).map(pullDetail),
			i ? kvTable([
				['Commit', copyable(i.hash, i.hash)],
				[i.parents.length > 1 ? 'Parents' : 'Parent', i.parents.length ? i.parents.map((p) => p.slice(0, 7)).join('  ') : 'none (first commit)'],
				['Author', person(i.author, i.authorEmail)],
				['Date', dateValue(i.authorDate)],
				...(i.committer !== i.author || i.committerEmail !== i.authorEmail ? [['Committer', person(i.committer, i.committerEmail)] as [string, Node | string]] : []),
				...(Math.abs(i.commitDate - i.authorDate) > 60 ? [['Committed', dateValue(i.commitDate)] as [string, Node | string]] : []),
				...(refs.length ? [['Branches', h('span', { class: 'gl-kv-list' }, ...refs.map((r) => h('span', { class: `gl-kv-ref gl-kv-ref-${r.kind}` }, r.kind === 'tag' ? `# ${r.name}` : r.name)))] as [string, Node | string]] : [])
			]) : null,
			body ? h('pre', { class: 'gl-x-msg' }, body) : null,
			commitActions())
	}

	const files = filesPanel(hash, d.files)

	const box = h('div', { class: 'gl-expand', 'data-for': hash },
		h('div', { class: 'gl-cell-graph gl-x-graph', style: `width:${state.results ? LANE_W + 8 : graphPx()}px` }, passThrough(hash) as unknown as Node),
		h('div', { class: 'gl-x-body' }, h('div', { class: 'gl-x-cols' }, info, files), heightGrip()),
		close)
	limitHeight(box)
	if (innerScroll.hash !== hash) innerScroll = { hash, tops: {} }
	const anchor = scrollAnchor()
	const caret = keepCaret()
	const rowTop = rowEl.getBoundingClientRect().top
	const opening = expansion?.dataset.for !== hash
	const slides = smooth && opening
	let startHeight = 0
	for (const card of cards()) {
		if (slides && card.dataset.for !== hash) continue
		if (slides) startHeight = card.offsetHeight
		removeCard(card)
	}
	expansion = box
	rowEl.after(box)
	wholePixels.disconnect()
	if (slides) slideCards(box, rowEl, startHeight); else wholePixels.observe(box, { box: 'border-box' })
	for (const [cls, top] of Object.entries(innerScroll.tops)) (box.querySelector(`.${cls}`) as HTMLElement).scrollTop = top
	// The row that was clicked stays under the mouse, even when a commit above it closes.
	if (!opening) restoreScroll(anchor)
	else if (!slides) list.scrollTop += rowEl.getBoundingClientRect().top - rowTop
	caret()
}

type ScrollAnchor = { el: string; offset: number } | null

/** The first commit row or details box at least partly in view, and how far its top is from the list's top. */
function scrollAnchor(): ScrollAnchor {
	// At the very top, stay there: a new Uncommitted row should come into view, not push it away.
	if (list.scrollTop === 0) return null
	const top = list.getBoundingClientRect().top
	for (const el of list.querySelectorAll<HTMLElement>(':scope > .gl-row, :scope > .gl-expand')) {
		const r = el.getBoundingClientRect()
		if (r.bottom > top) return { el: el.dataset.hash ? `row:${el.dataset.hash}` : 'details', offset: r.top - top }
	}
	return null
}

/** Scrolls so the anchor sits where it was, whatever was added or removed above it. */
function restoreScroll(anchor: ScrollAnchor): void {
	if (!anchor) return
	const el = anchor.el === 'details'
		? list.querySelector<HTMLElement>(':scope > .gl-expand')
		: list.querySelector<HTMLElement>(`:scope > .gl-row[data-hash="${CSS.escape(anchor.el.slice(4))}"]`)
	if (!el) return
	list.scrollTop += el.getBoundingClientRect().top - list.getBoundingClientRect().top - anchor.offset
}

/** Label / value rows, like a property sheet. */
function kvTable(rows: [string, Node | string][]): HTMLElement {
	return h('div', { class: 'gl-kv' }, ...rows.flatMap(([k, v]) => [h('div', { class: 'gl-kv-k' }, k), h('div', { class: 'gl-kv-v' }, v)]))
}

function person(name: string, email: string): HTMLElement {
	return h('span', {}, h('span', { class: 'gl-strong' }, name), email ? h('span', { class: 'gl-muted' }, ` <${email}>`) : null)
}

function dateValue(seconds: number): HTMLElement {
	const d = new Date(seconds * 1000)
	const text = d.toLocaleString('en-US', { weekday: 'short', year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false })
	return h('span', {}, h('span', { class: 'gl-strong' }, text), h('span', { class: 'gl-muted' }, ` · ${relativeTime(seconds)}`))
}

/** A short hash that opens that commit when it is in the list, else copies it. */
function pullDetail(p: Pull): HTMLElement {
	return h('div', { class: 'gl-pr-detail' }, pullBadge(p), h('span', {}, p.title), h('span', { class: 'gl-muted' }, `into ${p.base}`),
		p.url ? btn('Open on GitHub', { icon: 'open', size: 'sm', onClick: () => openPull(p) }) : null)
}

const showInGraph = (hash: string) => void showDetails(hash).then(() => list.querySelector(`.gl-row[data-hash="${CSS.escape(hash)}"]`)?.scrollIntoView({ block: 'nearest' }))

function commitLink(full: string): HTMLElement {
	const loaded = state.commits.some((c) => c.hash === full)
	const el = h('button', { class: 'gl-link', title: loaded ? 'Show this commit' : 'Copy hash (not in the loaded history)' }, full.slice(0, 7))
	el.addEventListener('click', (e) => {
		e.stopPropagation()
		if (!loaded) { void runAction(orca.plugin.request('lanes.copy', { text: full }), 'Hash copied'); return }
		showInGraph(full)
	})
	return el
}

let fileView: 'tree' | 'list' = 'tree'
const collapsedDirs = new Set<string>()

/** Changed files: header with totals and a tree / list switch, then the files. */
// ---------- commit form ----------
const drafts = new Map<string, string>()
let committing = false
let composing: Promise<void> | null = null
/** Redrawing the box in the middle of a Korean, Japanese or Chinese character would break it, so refreshes wait. */
function trackComposition(box: HTMLTextAreaElement): void {
	box.addEventListener('compositionstart', () => {
		composing ??= new Promise((resolve) => {
			const end = () => setTimeout(() => { composing = null; resolve() })
			box.addEventListener('compositionend', end, { once: true })
			box.addEventListener('blur', end, { once: true })
		})
	})
}
/** Call before redrawing; the answer puts the cursor back where it was in the commit message. */
function keepCaret(): () => void {
	const old = document.activeElement
	if (!(old instanceof HTMLTextAreaElement) || !old.classList.contains('gl-commit-msg') || !document.hasFocus()) return () => undefined
	const { selectionStart, selectionEnd, scrollTop } = old
	return () => {
		const box = list.querySelector<HTMLTextAreaElement>('.gl-commit-msg')
		if (!box || box === document.activeElement) return
		box.focus({ preventScroll: true })
		box.setSelectionRange(selectionStart, selectionEnd)
		box.scrollTop = scrollTop
	}
}

const countFiles = (n: number) => `${n} file${n === 1 ? '' : 's'}`

function commitForm(files: FileChange[], risks: CommitRisk[]): HTMLElement {
	const repo = state.repo as string
	const data = state.data as LoadOutput
	const staged = files.filter((f) => f.staged).length
	const unstaged = files.filter((f) => f.unstaged).length
	const blocked = !staged && data.inProgress ? `Stage the files for this ${data.inProgress} first` : null
	const what = staged ? `${staged} staged file${staged === 1 ? '' : 's'}` : files.length === 1 ? '1 file' : `all ${files.length} files`
	const notes = risks.map((r) => `${r.path} ${r.reason}`)
	if (data.head.branch && isProtected(data.head.branch, data.protected)) notes.push(`${data.head.branch} is a protected branch`)
	if (!data.head.branch) notes.push('You are not on a branch: this commit is easy to lose')

	const box = h('textarea', { class: 'gl-commit-msg', rows: 2, placeholder: `Commit message${data.head.branch ? ` for ${data.head.branch}` : ''}`, 'aria-label': 'Commit message' })
	box.value = drafts.get(repo) ?? ''
	const go = btn(committing ? 'Committing…' : `Commit ${what}${risks.length ? ' anyway' : ''}`, {
		variant: risks.length ? 'danger' : 'primary',
		title: `${staged ? '' : 'git add -A && '}git commit${risks.length ? '' : ' (⌘ Enter)'}. Stays on this computer until you push.`,
		onClick: () => void commit()
	})
	const sync = () => {
		go.disabled = committing || !!blocked || !box.value.trim()
		box.style.height = 'auto'
		if (box.scrollHeight) box.style.height = `${box.scrollHeight + 2}px`
	}
	async function commit(): Promise<void> {
		if (go.disabled) return
		committing = true
		go.disabled = true
		go.lastElementChild!.textContent = 'Committing…'
		const r = await call(orca.plugin.request('lanes.commit', { repo, message: box.value, all: !staged, accepted: risks }, { timeoutMs: 600000 }))
		committing = false
		if (r?.risks) toast('Not committed yet: check the new warning first.', true)
		else if (r?.error) toast(r.error, true)
		else if (r) { drafts.delete(repo); toast(`Committed ${countFiles(staged || files.length)}`) }
		await reload()
	}
	trackComposition(box)
	box.addEventListener('input', () => { drafts.set(repo, box.value); sync() })
	box.addEventListener('keydown', (e) => {
		if (e.key !== 'Enter' || !(e.metaKey || e.ctrlKey) || e.isComposing) return
		e.preventDefault()
		if (!risks.length) void commit()
	})
	requestAnimationFrame(sync)
	sync()
	return h('div', { class: 'gl-commit' }, box,
		notes.length ? h('div', { class: 'gl-commit-notes' }, ...notes.map((t) => h('div', { class: 'gl-commit-note' }, icon('alert', 13), h('span', {}, t)))) : null,
		h('div', { class: 'gl-commit-foot' }, go,
			h('span', { class: 'gl-muted' }, blocked ?? (staged ? (unstaged ? `${unstaged} not staged, left out` : '') : 'nothing staged, so everything goes in'))))
}

function filesPanel(hash: string, files: FileChange[]): HTMLElement {
	const add = files.reduce((n, f) => n + (f.additions ?? 0), 0)
	const del = files.reduce((n, f) => n + (f.deletions ?? 0), 0)
	const body = h('div', { class: 'gl-x-tree' })
	const draw = () => {
		body.replaceChildren(...(fileView === 'list' ? files.map((f) => fileRow(hash, f, true, 0)) : treeRows(hash, buildFileTree(files), 0)))
		treeBtn.setAttribute('aria-pressed', String(fileView === 'tree'))
		listBtn.setAttribute('aria-pressed', String(fileView === 'list'))
	}
	const treeBtn = btn('Tree', { variant: 'ghost', size: 'sm', onClick: () => { fileView = 'tree'; draw() } })
	const listBtn = btn('List', { variant: 'ghost', size: 'sm', onClick: () => { fileView = 'list'; draw() } })
	const head = h('div', { class: 'gl-x-fhead' },
		h('span', { class: 'gl-strong gl-x-count' }, countFiles(files.length), h('span', {}, ' changed')),
		add || del ? h('span', { class: 'gl-x-total' }, add ? h('span', { class: 'gl-add' }, `+${add}`) : null, del ? h('span', { class: 'gl-del' }, `−${del}`) : null) : null,
		h('span', { class: 'gl-x-fhint' }, 'click a file for its diff'),
		h('span', { class: 'gl-seg' }, treeBtn, listBtn))
	draw()
	return h('div', { class: 'gl-x-files' }, head, body)
}

function treeRows(hash: string, nodes: FileTree<FileChange>[], depth: number): HTMLElement[] {
	const out: HTMLElement[] = []
	for (const n of nodes) {
		if (n.kind === 'file') { out.push(fileRow(hash, n.file, false, depth)); continue }
		const key = `${hash}:${n.path}`
		const open = !collapsedDirs.has(key)
		const slash = n.name.lastIndexOf('/') + 1
		const row = h('div', { class: 'gl-dir', 'aria-expanded': String(open), role: 'button', tabindex: 0, title: n.path },
			h('span', { class: `gl-dir-chev${open ? ' gl-open' : ''}` }, icon('chevron', 11)),
			icon('folder', 13), h('span', { class: 'gl-dir-name' }, slash ? h('span', { class: 'gl-dir-parent' }, n.name.slice(0, slash)) : null, n.name.slice(slash)), h('span', { class: 'gl-dir-count' }, String(n.count)))
		const children = h('div', { class: 'gl-dir-files', hidden: !open }, ...treeRows(hash, n.children, depth + 1))
		row.addEventListener('click', (e) => {
			e.stopPropagation()
			if (collapsedDirs.has(key)) collapsedDirs.delete(key); else collapsedDirs.add(key)
			const nowOpen = !collapsedDirs.has(key)
			children.hidden = !nowOpen
			row.setAttribute('aria-expanded', String(nowOpen))
			row.firstElementChild?.classList.toggle('gl-open', nowOpen)
		})
		out.push(row, children)
	}
	return out
}

/** Actions in related groups, with destructive ones set apart at the end. */
function actionBar(groups: HTMLElement[][], danger: HTMLElement[] = []): HTMLElement {
	return h('div', { class: 'gl-x-actions' },
		...groups.map((g) => h('div', { class: 'gl-btn-cluster' }, ...g)),
		danger.length ? h('div', { class: 'gl-btn-cluster gl-btn-cluster-end' }, ...danger) : null)
}

const STATUS_NAME: Record<string, string> = { A: 'Added', M: 'Modified', D: 'Deleted', R: 'Renamed', C: 'Copied', U: 'New, not tracked yet', T: 'Type changed' }

function fileRow(hash: string, f: FileChange, showDir = true, depth = 0): HTMLElement {
	const uncommitted = hash === UNCOMMITTED
	const name = f.path.split('/').pop() as string
	const dir = f.path.slice(0, f.path.length - name.length)
	const key = `${hash}:${f.path}`
	const tools: HTMLElement[] = []
	if (uncommitted) {
		const add = (ico: IconName, title: string, run: () => void, danger = false) => {
			const b = btn('', { icon: ico, variant: danger ? 'danger' : 'ghost', size: 'sm', title, onClick: run })
			b.classList.add('gl-file-tool')
			tools.push(b)
		}
		add('open', 'Open the diff in an Orca tab', () => void runAction(orca.plugin.request('lanes.openDiff', { repo: state.repo as string, path: f.path, status: f.status })))
		if (f.unstaged) add('plus', 'Stage (git add)', () => void runAndReload({ kind: 'stage', path: f.path }))
		if (f.staged) add('minus', 'Unstage (git restore --staged)', () => void runAndReload({ kind: 'unstage', path: f.path, ...renamedFrom(f) }))
		add('undo', 'Discard this file’s changes', () => confirmAction({
			title: 'Discard changes', text: f.status === 'U' ? `Deletes the untracked file ${f.path}.` : `Restores ${f.path} to the last commit. Your changes to it are lost.`,
			build: () => ({ kind: 'discardFile', path: f.path, ...renamedFrom(f), untracked: f.status === 'U' })
		}), true)
	}
	const dot = name.lastIndexOf('.')
	const stem = dot > 0 ? name.slice(0, dot) : name
	const el = h('div', { class: 'gl-file gl-file-link', title: f.oldPath ? `${f.oldPath} → ${f.path}` : f.path, 'aria-expanded': openDiffs.has(key) ? 'true' : 'false' },
		h('span', { class: `gl-st gl-st-${f.status}`, title: STATUS_NAME[f.status] ?? f.status }, f.status),
		h('span', { class: 'gl-file-name' }, stem, h('span', { class: 'gl-file-ext' }, name.slice(stem.length))),
		h('span', { class: 'gl-file-dir' }, showDir ? dir : (f.oldPath ? `← ${f.oldPath.split('/').pop()}` : '')),
		uncommitted && f.staged ? h('span', { class: 'gl-staged', title: 'Staged' }, 'staged') : null,
		h('span', { class: 'gl-file-tools' }, ...tools),
		h('span', { class: 'gl-file-stat' },
			h('span', { class: 'gl-add' }, f.additions ? `+${f.additions}` : ''),
			h('span', { class: 'gl-del' }, f.deletions ? `−${f.deletions}` : '')))
	const wrap = h('div', {}, el)
	const view = (r: { diff: string; truncated: boolean } | { error: string }) =>
		'error' in r ? h('div', { class: 'gl-diff gl-diff-error' }, r.error) : diffView(r.diff, r.truncated)
	const fetchDiff = async () => {
		const r = await call(orca.plugin.request('lanes.fileDiff', { repo: state.repo as string, hash, path: f.path, ...(f.oldPath ? { oldPath: f.oldPath } : {}), untracked: f.status === 'U' }))
		if (!r || !openDiffs.has(key)) return
		const old = diffCache.get(key)
		diffCache.set(key, r)
		const shown = wrap.querySelector('.gl-diff')
		if (shown && old && JSON.stringify(old) === JSON.stringify(r)) return
		if (shown) shown.replaceWith(view(r))
		else wrap.append(view(r))
	}
	const toggle = () => {
		const existing = wrap.querySelector('.gl-diff')
		if (existing) { existing.remove(); openDiffs.delete(key); diffCache.delete(key); el.setAttribute('aria-expanded', 'false'); return }
		openDiffs.add(key)
		el.setAttribute('aria-expanded', 'true')
		void fetchDiff()
	}
	el.addEventListener('click', (e) => { e.stopPropagation(); toggle() })
	if (openDiffs.has(key)) {
		// Redrawn by a refresh: show the diff we had right away, then update it if it changed.
		const cached = diffCache.get(key)
		if (cached) wrap.append(view(cached))
		void fetchDiff()
	}
	return wrap
}

/** A unified diff, with old/new line numbers. */
function diffView(diff: string, truncated: boolean): HTMLElement {
	const lines: HTMLElement[] = []
	let oldNo = 0, newNo = 0, inHunk = false
	for (const line of diff.split('\n')) {
		const hunk = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@(.*)/.exec(line)
		if (hunk) {
			oldNo = Number(hunk[1]); newNo = Number(hunk[2]); inHunk = true
			lines.push(h('div', { class: 'gl-dl gl-dl-hunk' }, h('span', { class: 'gl-dn' }, ''), h('span', { class: 'gl-dn' }, ''), h('span', { class: 'gl-dt' }, line)))
			continue
		}
		if (!inHunk) { if (line.startsWith('Binary files')) lines.push(h('div', { class: 'gl-dl gl-dl-hunk' }, h('span', { class: 'gl-dt' }, 'Binary file')) ); continue }
		if (line.startsWith('\\')) continue
		const kind = line[0] === '+' ? 'add' : line[0] === '-' ? 'del' : 'ctx'
		if (line === '' && kind === 'ctx') continue
		const o = kind === 'add' ? '' : String(oldNo++)
		const n = kind === 'del' ? '' : String(newNo++)
		lines.push(h('div', { class: `gl-dl gl-dl-${kind}` }, h('span', { class: 'gl-dn' }, o), h('span', { class: 'gl-dn' }, n), h('span', { class: 'gl-dt' }, line.slice(1) || ' ')))
		if (lines.length > 3000) { truncated = true; break }
	}
	if (lines.length === 0) lines.push(h('div', { class: 'gl-dl gl-dl-hunk' }, h('span', { class: 'gl-dt' }, 'No text changes.')))
	if (truncated) lines.push(h('div', { class: 'gl-dl gl-dl-hunk' }, h('span', { class: 'gl-dt' }, 'Diff too long: showing the start only.')))
	return h('div', { class: 'gl-diff' }, ...lines)
}

function copyable(label: string, text: string): HTMLElement {
	const el = h('button', { class: 'gl-link', title: 'Copy full hash' }, label)
	el.addEventListener('click', (e) => { e.stopPropagation(); void runAction(orca.plugin.request('lanes.copy', { text }), 'Copied') })
	return el
}

const currentName = () => state.data?.head.branch ?? 'the detached HEAD'

/** Runs an action and refreshes. Answers 'invalid' when nothing ran (bad input), else whether it succeeded. */
async function runAndReload(action: Action, ok?: string): Promise<boolean | 'invalid'> {
	const r = await call(orca.plugin.request('lanes.run', { repo: state.repo as string, action }, { timeoutMs: 120000 }))
	if (r?.invalid) { toast(r.error ?? 'Invalid input', true); return 'invalid' }
	if (r?.error) toast(r.error, true)
	else if (r && ok) toast(ok)
	await reload()
	return !!r && !r.error
}

// ---------- context menu ----------
let menu: HTMLElement | null = null
function closeMenu(): void { menu?.remove(); menu = null }

type MenuItem = { label: string; run: () => void; danger?: boolean; disabled?: string } | null

function openMenu(x: number, y: number, items: MenuItem[]): void {
	closeMenu()
	menu = h('div', { class: 'gl-menu', role: 'menu' })
	const clean = items.filter((item, i, all) => item !== null || (i > 0 && all[i - 1] !== null && i < all.length - 1))
	for (const item of clean) {
		if (!item) { menu.append(h('div', { class: 'gl-menu-sep' })); continue }
		const el = h('button', { class: `gl-menu-item${item.danger ? ' gl-menu-danger' : ''}`, role: 'menuitem', disabled: !!item.disabled, title: item.disabled }, item.label,
			item.disabled ? h('span', { class: 'gl-menu-note' }, icon('lock', 11)) : null)
		if (!item.disabled) el.addEventListener('click', () => { closeMenu(); item.run() })
		menu.append(el)
	}
	root.append(menu)
	const box = menu.getBoundingClientRect()
	menu.style.left = `${Math.max(4, Math.min(x, window.innerWidth - box.width - 4))}px`
	menu.style.top = `${Math.max(4, Math.min(y, window.innerHeight - box.height - 4))}px`
}

/** Our own list under a toolbar picker: macOS opens a native one over the button, so a late choice pushes it off the screen. */
function openPicker(sel: HTMLSelectElement): void {
	closeMenu()
	const el = h('div', { class: 'gl-menu gl-pick-menu', role: 'listbox', 'aria-label': sel.getAttribute('aria-label') ?? undefined })
	const items = [...sel.options].map((o) => {
		const item = h('button', { class: 'gl-menu-item gl-menu-choice', type: 'button', role: 'option', 'aria-selected': String(o.selected), title: o.label },
			h('span', { class: 'gl-menu-check' }, o.selected ? icon('check', 13) : null), h('span', { class: 'gl-pick-label' }, o.label))
		item.addEventListener('click', () => {
			closeMenu()
			sel.focus()
			if (sel.value === o.value) return
			sel.value = o.value
			sel.dispatchEvent(new Event('change'))
		})
		return item
	})
	el.append(...items)
	let typed = '', typedAt = 0
	el.addEventListener('keydown', (e) => {
		const at = items.indexOf(document.activeElement as HTMLButtonElement)
		const go = (i: number) => items[Math.max(0, Math.min(items.length - 1, i))]?.focus()
		if (e.key === 'ArrowDown') go(at + 1)
		else if (e.key === 'ArrowUp') go(at - 1)
		else if (e.key === 'Home') go(0)
		else if (e.key === 'End') go(items.length - 1)
		else if (e.key === 'Escape' || e.key === 'Tab') { closeMenu(); sel.focus() }
		else if (e.key.length === 1 && e.key !== ' ' && !e.metaKey && !e.ctrlKey && !e.altKey) {
			typed = (e.timeStamp - typedAt > 800 ? '' : typed) + e.key.toLowerCase()
			typedAt = e.timeStamp
			const hit = [...sel.options].findIndex((o) => o.label.toLowerCase().startsWith(typed))
			if (hit >= 0) go(hit)
		} else return
		e.preventDefault()
		e.stopPropagation()
	})
	el.dataset.for = sel.title
	root.append(el)
	menu = el
	const at = (sel.parentElement ?? sel).getBoundingClientRect()
	el.style.minWidth = `${at.width}px`
	el.style.top = `${at.bottom + 4}px`
	el.style.maxHeight = `${Math.max(80, window.innerHeight - at.bottom - 12)}px`
	el.style.left = `${Math.max(4, Math.min(at.left, window.innerWidth - el.getBoundingClientRect().width - 4))}px`
	items[Math.max(0, sel.selectedIndex)]?.focus()
}
for (const sel of [repoSelect, branchSelect]) {
	const picker = sel.parentElement as HTMLElement
	picker.addEventListener('mousedown', (e) => e.preventDefault())
	picker.addEventListener('click', (e) => {
		e.preventDefault()
		e.stopPropagation()
		if (menu?.dataset.for === sel.title) closeMenu(); else openPicker(sel)
	})
	sel.addEventListener('keydown', (e) => {
		if (![' ', 'Enter', 'ArrowDown', 'ArrowUp'].includes(e.key)) return
		e.preventDefault()
		openPicker(sel)
	})
}

/** Stays open after a pick, so themes can be compared; anchored by its bottom edge just above the button. */
// ---------- settings: the ones worth changing while looking at the graph; Orca's own page has all of them ----------
let settings: Record<string, unknown> = {}
interface Setting { key: string; label: string; value: () => string | number | boolean; options?: [string | number, string | Node][]; off?: () => string | null }
const dotSample = (style: HeadDot): Node => {
	const svg = s('svg', { width: 18, height: 18, viewBox: '0 0 18 18', 'aria-hidden': 'true' })
	svg.append(...(style === 'none' ? [s('circle', { cx: 9, cy: 9, r: 4.6, fill: 'currentColor' })] : headDotSvg(9, 9, 'currentColor', false, style)))
	return svg as unknown as Node
}
const named = (names: readonly string[]) => names.map((n): [string, string] => [n, n])
const SETTINGS: [string, Setting[]][] = [
	['Look', [
		{ key: 'panelTheme', label: 'Theme', value: () => panelTheme, options: named(PANEL_THEMES) },
		{ key: 'panelAppearance', label: 'Light or dark', value: () => appearance, options: named(APPEARANCES), off: () => (hasLight(panelTheme) ? null : `${panelTheme} is always dark`) },
		{ key: 'graphTheme', label: 'Graph colors', value: () => GRAPH_CHOICES.find((c) => c === graphChoice) ?? 'auto', options: GRAPH_CHOICES.map((c) => [c, c === 'auto' ? 'theme' : c]) },
		{ key: 'headDotStyle', label: 'Current commit', value: () => headDot, options: HEAD_DOTS.map((d) => [d, dotSample(d)]) },
		{ key: 'showHeadArrow', label: '“You are here” arrow', value: () => headArrow }
	]],
	['List', [
		{ key: 'showDateHeaders', label: 'Date headers', value: () => dateHeaders },
		{ key: 'showPullRequests', label: 'PR numbers', value: () => showPrs },
		{ key: 'ciMarks', label: 'CI marks', value: () => ciPlace, options: named(['column', 'inline', 'off']) }
	]],
	['Sync', [
		{ key: 'confirmPullPush', label: 'Confirm before pull and push', value: () => confirmSync },
		{ key: 'autoFetchMinutes', label: 'Auto fetch', value: () => autoFetch, options: [[0, 'off'], [5, '5 min'], [20, '20 min'], [60, '1 h']] }
	]]
]
async function changeSetting(key: string, value: string | number | boolean): Promise<void> {
	settings = { ...settings, [key]: value }
	applySettings()
	const saved = await orca.settings.set(key, value).then(() => true, () => false)
	if (!saved) { toast('Could not save this setting.', true); return }
	// The worker reads this one itself, so ask again once it is saved.
	if (key === 'ciMarks') { void refreshChecks(); void refreshRuns(); void refreshPulls() }
}
function settingRow(st: Setting): HTMLElement {
	const now = st.value(), off = st.off?.() ?? null
	const id = `gl-set-${st.key}`
	const change = (value: string | number | boolean, focus: string) => (e: Event) => {
		e.stopPropagation()
		void changeSetting(st.key, value)
		fillSettings(focus)
	}
	if (!st.options) {
		const toggle = h('button', { class: 'gl-switch', type: 'button', role: 'switch', 'aria-checked': String(now), 'aria-labelledby': id, 'data-choice': st.key })
		toggle.addEventListener('click', change(!now, st.key))
		return h('div', { class: 'gl-set-row' }, h('span', { id, class: 'gl-set-label' }, st.label), toggle)
	}
	const known = st.options.some(([v]) => v === now)
	const options = known ? st.options : [...st.options, [now as string | number, `${now}`] as [string | number, string]]
	return h('div', { class: `gl-set-row gl-set-pick${off ? ' gl-set-off' : ''}`, title: off ?? undefined },
		h('span', { id, class: 'gl-set-label' }, st.label),
		h('div', { class: 'gl-chips', role: 'radiogroup', 'aria-labelledby': id }, ...options.map(([value, label]) => {
			const choice = `${st.key}:${value}`
			const chip = h('button', { class: 'gl-chip', type: 'button', role: 'radio', 'aria-checked': String(value === now), 'data-choice': choice, title: typeof label === 'string' ? undefined : String(value), 'aria-label': typeof label === 'string' ? undefined : String(value) }, label)
			if (off) chip.disabled = true
			chip.addEventListener('click', change(value, choice))
			return chip
		})))
}
function fillSettings(focus?: string): void {
	const el = menu
	if (!el?.classList.contains('gl-settings')) return
	const top = el.scrollTop
	el.replaceChildren(
		...SETTINGS.flatMap(([title, list]) => [h('div', { class: 'gl-set-title' }, title), ...list.map(settingRow)]))
	el.scrollTop = top
	if (focus) el.querySelector<HTMLElement>(`[data-choice="${focus}"]`)?.focus()
}
settingsBtn.addEventListener('click', (e) => {
	e.stopPropagation()
	const open = menu?.classList.contains('gl-settings')
	closeMenu()
	if (open) return
	menu = h('div', { class: 'gl-menu gl-settings', role: 'dialog', 'aria-label': 'Settings' })
	menu.addEventListener('click', (ev) => ev.stopPropagation())
	root.append(menu)
	fillSettings()
	const at = settingsBtn.getBoundingClientRect(), box = menu.getBoundingClientRect(), below = window.innerHeight - at.bottom - 12
	menu.style.left = `${Math.max(6, Math.min(at.left, window.innerWidth - box.width - 8))}px`
	if (below >= Math.min(box.height, at.top)) { menu.style.top = `${at.bottom + 6}px`; menu.style.maxHeight = `${below}px` }
	else { menu.style.bottom = `${window.innerHeight - at.top + 6}px`; menu.style.maxHeight = `${at.top - 12}px` }
})

function rowMenu(commit: DisplayCommit, x: number, y: number, clickedRef: { name: string; kind: string } | null): void {
	const data = state.data as LoadOutput
	const copy = (label: string, text: string): MenuItem => ({ label, run: () => void runAction(orca.plugin.request('lanes.copy', { text }), 'Copied') })
	if (commit.uncommitted) {
		openMenu(x, y, [
			{ label: 'Show changes', run: () => void showDetails(UNCOMMITTED) },
			null,
			{ label: 'Stash changes…', run: () => stashDialog() },
			{ label: 'Discard all changes…', run: () => discardAllDialog(), danger: true },
			{ label: 'Clean untracked files…', run: () => confirmAction({ title: 'Clean untracked files', text: 'Deletes every untracked file and folder (ignored files are kept). This cannot be undone.', build: () => ({ kind: 'clean' }) }), danger: true }
		])
		return
	}
	if (commit.stash) {
		const st = commit.stash
		openMenu(x, y, [
			{ label: 'Show stash', run: () => void showDetails(commit.hash) },
			null,
			{ label: 'Apply stash…', run: () => stashApplyDialog(st) },
			{ label: 'Pop stash…', run: () => confirmAction({ title: 'Pop stash', ok: 'Pop', text: 'Applies the stash to your working tree and removes it from the list.', build: () => ({ kind: 'stashPop', ref: st.ref }) }) },
			{ label: 'Create branch from stash…', run: () => stashBranchDialog(st) },
			{ label: 'Drop stash…', run: () => stashDropDialog(st), danger: true },
			null,
			copy('Copy stash name', st.ref)
		])
		return
	}
	if (clickedRef?.kind === 'tag') { tagMenu(clickedRef.name, x, y); return }
	const refs = refsByCommit(data.refs).get(commit.hash) ?? []
	const others = refs.filter((r) => r.kind !== 'tag' && !(r.kind === 'head' && r.name === data.head.branch)).filter((r) => !clickedRef || r.name === clickedRef.name)
	const ref = clickedRef && clickedRef.kind !== 'tag' ? clickedRef.name : null
	const isCurrent = ref !== null && ref === data.head.branch
	const target = ref ?? commit.hash
	const targetLabel = ref ?? commit.hash.slice(0, 7)
	openMenu(x, y, [
		...others.map((r): MenuItem => ({ label: `Check out ${r.name}`, run: () => void checkout(r.name, r.kind === 'remote') })),
		{ label: 'Check out this commit (detached)', run: () => void runAndReload({ kind: 'checkoutCommit', hash: commit.hash }, 'Checked out (detached HEAD)') },
		null,
		{ label: 'Create branch here…', run: () => createBranchDialog(commit) },
		{ label: 'Create tag here…', run: () => tagDialog(commit) },
		null,
		...(isCurrent ? [] : [
			{ label: `Merge ${targetLabel} into ${currentName()}…`, run: () => mergeDialog(target, targetLabel) },
			{ label: `Rebase ${currentName()} onto ${targetLabel}…`, run: () => confirmAction({ title: 'Rebase', text: `Replays the commits of ${currentName()} on top of ${targetLabel}. Rewrites history: avoid it on shared branches.`, build: () => ({ kind: 'rebase', ref: target }) }) }
		]),
		{ label: 'Cherry-pick…', run: () => confirmAction({ title: 'Cherry-pick', text: `Applies this commit on top of ${currentName()}.`, build: () => ({ kind: 'cherryPick', hash: commit.hash, merge: commit.parents.length > 1 }) }) },
		{ label: 'Revert…', run: () => confirmAction({ title: 'Revert', text: `Adds a new commit on ${currentName()} that undoes this one.`, build: () => ({ kind: 'revert', hash: commit.hash, merge: commit.parents.length > 1 }) }) },
		{ label: `Reset ${currentName()} to here…`, run: () => resetDialog(commit), danger: true },
		null,
		copy('Copy commit hash', commit.hash),
		copy('Copy subject', commit.subject),
		...(clickedRef ? [copy(`Copy name "${clickedRef.name}"`, clickedRef.name)] : []),
		...(ref ? [{ label: 'Show this branch only', run: () => { state.branch = ref; void reload() } }] : []),
		...(clickedRef ? branchManageItems(clickedRef) : [])
	])
}

/** Rename / push / delete items for a clicked branch label, with protected branches locked. */
function branchManageItems(ref: { name: string; kind: string }): MenuItem[] {
	const data = state.data as LoadOutput
	const guard = (name: string) => (isProtected(name, data.protected) ? `${name} is protected (Settings → Git Lines)` : undefined)
	if (ref.kind === 'head') {
		const isCurrent = ref.name === data.head.branch
		return [
			null,
			{ label: `Push ${ref.name}…`, run: () => pushDialog(ref.name) },
			{ label: 'Rename…', run: () => renameDialog(ref.name), disabled: guard(ref.name) },
			{ label: `Delete ${ref.name}…`, run: () => deleteBranchDialog(ref.name), danger: true, disabled: isCurrent ? 'You cannot delete the branch you are on' : guard(ref.name) }
		]
	}
	if (ref.kind === 'remote') {
		const slash = ref.name.indexOf('/')
		const remote = ref.name.slice(0, slash), name = ref.name.slice(slash + 1)
		return [null, { label: `Delete ${name} on ${remote}…`, run: () => confirmAction({ title: 'Delete remote branch', ok: 'Delete', text: `Deletes ${name} on ${remote} for everyone. Local branches are kept.`, build: () => ({ kind: 'deleteRemoteBranch', remote, name }) }), danger: true, disabled: guard(name) }]
	}
	return []
}

function tagMenu(name: string, x: number, y: number): void {
	const data = state.data as LoadOutput
	openMenu(x, y, [
		...data.remotes.map((r): MenuItem => ({ label: `Push tag to ${r}`, run: () => void runAndReload({ kind: 'pushTag', remote: r, name }, `Pushed ${name} to ${r}`) })),
		{ label: `Delete tag ${name}…`, danger: true, run: () => confirmAction({
			title: 'Delete tag', ok: 'Delete', text: `Deletes the tag ${name}.`,
			fields: data.remotes.length ? [{ kind: 'checkbox', label: `Also delete it on ${data.remotes[0]}`, checked: false }] : [],
			build: ([remote]) => ({ kind: 'deleteTag', name, remote: remote ? data.remotes[0] : null })
		}) },
		null,
		{ label: `Copy name "${name}"`, run: () => void runAction(orca.plugin.request('lanes.copy', { text: name }), 'Copied') }
	])
}

async function checkout(ref: string, remote: boolean): Promise<void> {
	if (await runAction(orca.plugin.request('lanes.checkout', { repo: state.repo as string, ref, remote }), `Checked out ${remote ? ref.slice(ref.indexOf('/') + 1) : ref}`)) void reload()
}

// ---------- confirmation dialogs ----------
interface Field { kind: 'select' | 'checkbox' | 'text'; label: string; options?: [string, string][]; value?: string; checked?: boolean; placeholder?: string }

/** One dialog for every action: explains it, lets options change it and shows the exact git command. */
function confirmAction(o: { title: string; text: string; fields?: Field[]; build: (values: (string | boolean)[]) => Action; after?: (values: (string | boolean)[]) => Action | null; ok?: string; done?: (values: (string | boolean)[]) => string }): void {
	const inputs: (HTMLInputElement | HTMLSelectElement)[] = []
	const rows = (o.fields ?? []).map((f) => {
		if (f.kind === 'select') {
			const sel = h('select', { class: 'gl-dialog-field' }, ...(f.options ?? []).map(([v, l]) => h('option', { value: v, selected: v === f.value }, l)))
			inputs.push(sel)
			return h('label', { class: 'gl-field' }, h('span', {}, f.label), sel)
		}
		if (f.kind === 'checkbox') {
			const box = h('input', { type: 'checkbox', checked: !!f.checked })
			inputs.push(box)
			return h('label', { class: 'gl-check' }, box, f.label)
		}
		const input = h('input', { class: 'gl-input', placeholder: f.placeholder ?? '', value: f.value ?? '', spellcheck: false })
		inputs.push(input)
		return h('label', { class: 'gl-field' }, h('span', {}, f.label), input)
	})
	const values = () => inputs.map((i) => (i instanceof HTMLInputElement && i.type === 'checkbox' ? i.checked : i.value))
	const preview = h('code', { class: 'gl-cmd' })
	const ok = btn(o.ok ?? o.title, { variant: 'primary' })
	const update = () => {
		const a = o.build(values())
		const next = o.after?.(values()) ?? null
		preview.textContent = describe(a) + (next ? ` && ${describe(next)}` : '')
		ok.className = `gl-btn gl-btn-md ${isDestructive(a) || (next && isDestructive(next)) ? 'gl-btn-danger-solid' : 'gl-btn-primary'}`
	}
	const cancel = btn('Cancel', { variant: 'ghost' })
	const backdrop = h('div', { class: 'gl-backdrop' },
		h('div', { class: 'gl-dialog', role: 'dialog', 'aria-label': o.title },
			h('div', { class: 'gl-dialog-title' }, o.title),
			h('div', { class: 'gl-dialog-text' }, o.text),
			...rows,
			h('div', { class: 'gl-cmd-wrap' }, h('span', { class: 'gl-cmd-label' }, 'Runs'), preview),
			h('div', { class: 'gl-dialog-actions' }, cancel, ok)))
	const done = () => backdrop.remove()
	inputs.forEach((i) => { i.addEventListener('input', update); i.addEventListener('change', update) })
	cancel.addEventListener('click', done)
	backdrop.addEventListener('keydown', (e) => { if (e.key === 'Escape') done() })
	ok.addEventListener('click', async () => {
		ok.setAttribute('disabled', '')
		const doneText = o.done?.(values()) ?? `${o.title}: done`
		let result = await runAndReload(o.build(values()), doneText)
		const next = result === true ? o.after?.(values()) ?? null : null
		if (next) result = await runAndReload(next, doneText)
		ok.removeAttribute('disabled')
		// Close unless the input was refused: a conflict or other git error is reported in a toast
		// (and, for merges, in the banner), and the dialog has nothing more to offer.
		if (result !== 'invalid') done()
	})
	update()
	root.append(backdrop)
	;(inputs.find((i) => i instanceof HTMLInputElement && i.type !== 'checkbox') ?? ok).focus()
}

function remoteOptions(): [string, string][] {
	return (state.data?.remotes ?? []).map((r) => [r, r])
}

function pushDialog(branch: string): void {
	const data = state.data
	if (!data || !branch) { toast('Check out a branch to push it.', true); return }
	if (!data.remotes.length) { toast('This repo has no remote to push to.', true); return }
	const isCurrent = branch === data.head.branch
	const hasUpstream = isCurrent && !!data.head.upstream
	const locked = isProtected(branch, data.protected)
	confirmAction({
		title: 'Push', ok: 'Push',
		text: hasUpstream ? `Pushes ${branch} to ${data.head.upstream} (${data.head.ahead} new commit${data.head.ahead === 1 ? '' : 's'}).` : `Pushes ${branch} to a remote.`,
		fields: [
			{ kind: 'select', label: 'Remote', options: remoteOptions(), value: data.head.upstream?.split('/')[0] ?? data.remotes[0] },
			{ kind: 'checkbox', label: 'Set as upstream (-u)', checked: !hasUpstream },
			...(locked ? [] : [{ kind: 'checkbox' as const, label: 'Force with lease (only if nobody else pushed)', checked: false }])
		],
		build: ([remote, upstream, force]) => ({ kind: 'push', remote: String(remote), branch, setUpstream: !!upstream, force: !!force, ...(force ? { seen: seenOn(data.refs.remotes, String(remote), branch) } : {}) })
	})
}

function pullDialog(): void {
	const data = state.data
	if (!data?.head.branch) { toast('Check out a branch to pull.', true); return }
	if (!data.head.upstream) { toast(`${data.head.branch} has no upstream yet: push it first.`, true); return }
	confirmAction({
		title: 'Pull', ok: 'Pull',
		text: `Brings ${data.head.behind || 'the new'} commit${data.head.behind === 1 ? '' : 's'} from ${data.head.upstream} into ${data.head.branch}.`,
		fields: [{ kind: 'select', label: 'How', value: firstPullMode(data.head), options: [
			['ff-only', 'Fast-forward only (safest: stops if histories differ)'],
			['merge', 'Merge (adds a merge commit if needed)'],
			['rebase', 'Rebase (replays your commits on top)']
		] }],
		build: ([mode]) => ({ kind: 'pull', mode: mode as PullMode })
	})
}

function renameDialog(from: string): void {
	confirmAction({
		title: 'Rename branch', ok: 'Rename', text: `Renames ${from} locally. Its remote branch is not renamed.`,
		fields: [{ kind: 'text', label: 'New name', value: from }],
		build: ([to]) => ({ kind: 'renameBranch', from, to: String(to).trim() || from })
	})
}

function deleteBranchDialog(name: string): void {
	const data = state.data as LoadOutput
	const remote = data.refs.remotes.find((r) => r.name.endsWith(`/${name}`))
	confirmAction({
		title: 'Delete branch', ok: 'Delete', text: `Deletes the local branch ${name}.`,
		fields: [
			{ kind: 'checkbox', label: 'Force (delete even if not merged)', checked: false },
			...(remote ? [{ kind: 'checkbox' as const, label: `Also delete ${remote.name}`, checked: false }] : [])
		],
		build: ([force]) => ({ kind: 'deleteBranch', name, force: !!force }),
		after: remote ? (values) => (values[1] ? { kind: 'deleteRemoteBranch', remote: remote.name.split('/')[0], name } : null) : undefined
	})
}

function stashApplyDialog(st: StashEntry): void {
	confirmAction({
		title: 'Apply stash', ok: 'Apply', text: `Applies ${st.ref} to your working tree and keeps it in the list.`,
		fields: [{ kind: 'checkbox', label: 'Restore staged files as staged (--index)', checked: false }],
		build: ([index]) => ({ kind: 'stashApply', ref: st.ref, index: !!index })
	})
}

function stashBranchDialog(st: StashEntry): void {
	confirmAction({
		title: 'Branch from stash', ok: 'Create', text: `Creates a branch at ${st.base.slice(0, 7)}, checks it out, applies ${st.ref} and drops it.`,
		fields: [{ kind: 'text', label: 'Branch name', placeholder: 'wip/my-change' }],
		build: ([name]) => ({ kind: 'stashBranch', ref: st.ref, name: String(name).trim() || 'NAME' })
	})
}

function stashDropDialog(st: StashEntry): void {
	confirmAction({ title: 'Drop stash', ok: 'Drop', text: `Deletes ${st.ref} (${st.message}). This cannot be undone.`, build: () => ({ kind: 'stashDrop', ref: st.ref }) })
}

/** Pulls what is on the remote now; asks only when there is something to choose. */
async function pullNow(): Promise<void> {
	const repo = state.repo as string
	const r = await call(orca.plugin.request('lanes.pull', { repo, branch: state.data?.head.branch ?? null, confirm: confirmSync }, { timeoutMs: 120000 }))
	if (repo !== state.repo) return
	if (r?.error) toast(r.error, true)
	else if (r?.pulled !== undefined) toast(r.pulled ? `Pulled ${r.pulled} commit${r.pulled === 1 ? '' : 's'}` : 'Already up to date')
	await reload()
	// Another dialog may have been opened while it fetched.
	if (r?.ask) { if (root.querySelector('.gl-backdrop')) toast('There is something to pull: press Pull again when you are done here.'); else pullDialog() }
}

/** Pull / Push in one click when nothing can go wrong (see pullLatest / quickPush), else the dialog. */
async function quickSync(which: 'pull' | 'push'): Promise<void> {
	const data = state.data
	const action = !data || confirmSync || which === 'pull' ? null : quickPush(data.head, data.protected)
	if (which === 'push' && (!action || !data)) { pushDialog(data?.head.branch ?? ''); return }
	const b = which === 'pull' ? pullBtn : pushBtn
	b.setAttribute('disabled', '')
	b.classList.add('gl-busy')
	const n = data?.head.ahead
	try { await (action ? runAndReload(action, `Pushed ${n} commit${n === 1 ? '' : 's'} to ${data?.head.upstream}`) : pullNow()) } finally {
		b.classList.remove('gl-busy')
		updateSyncButtons()
	}
}

function updateSyncButtons(): void {
	const head = state.data?.head
	const onBranch = !!head?.branch
	pullBtn.toggleAttribute('disabled', !onBranch || !head?.upstream)
	pushBtn.toggleAttribute('disabled', !onBranch)
	pullCount.textContent = head?.behind ? String(head.behind) : ''
	pushCount.textContent = head?.ahead ? String(head.ahead) : ''
	pullBtn.classList.toggle('gl-btn-attn', !!head?.behind)
	pushBtn.classList.toggle('gl-btn-attn', !!head?.ahead || (onBranch && !head?.upstream))
}

function resetDialog(commit: DisplayCommit): void {
	confirmAction({
		title: 'Reset', ok: 'Reset',
		text: `Moves ${currentName()} to ${commit.hash.slice(0, 7)} (${commit.subject}).`,
		fields: [{ kind: 'select', label: 'Mode', value: 'mixed', options: [
			['soft', 'Soft: keep all changes, staged'],
			['mixed', 'Mixed: keep all changes, unstaged'],
			['hard', 'Hard: throw away all changes']
		] }],
		build: ([mode]) => ({ kind: 'reset', hash: commit.hash, mode: mode as ResetMode })
	})
}

function mergeDialog(ref: string, label: string): void {
	confirmAction({
		title: 'Merge', text: `Merges ${label} into ${currentName()}.`,
		fields: [{ kind: 'checkbox', label: 'Always create a merge commit (--no-ff)', checked: false }],
		build: ([noFf]) => ({ kind: 'merge', ref, noFastForward: !!noFf })
	})
}

function tagDialog(commit: DisplayCommit): void {
	confirmAction({
		title: 'Create tag', ok: 'Create tag', text: `At ${commit.hash.slice(0, 7)} · ${commit.subject}`,
		fields: [{ kind: 'text', label: 'Name', placeholder: 'v1.2.0' }, { kind: 'text', label: 'Message (optional, makes an annotated tag)', placeholder: '' }],
		build: ([name, message]) => ({ kind: 'createTag', name: String(name).trim() || 'NAME', hash: commit.hash, message: String(message) })
	})
}

function stashDialog(): void {
	confirmAction({
		title: 'Stash', ok: 'Stash', text: 'Saves your uncommitted changes and cleans the working tree. Get them back later with git stash pop.',
		fields: [{ kind: 'text', label: 'Message (optional)', placeholder: 'wip: …' }, { kind: 'checkbox', label: 'Include untracked files', checked: true }],
		build: ([message, untracked]) => ({ kind: 'stash', message: String(message), untracked: !!untracked })
	})
}

function discardAllDialog(): void {
	const total = state.data?.uncommitted ?? 0
	const untracked = state.data?.untracked ?? 0
	const tracked = total - untracked
	const files = (n: number) => `${n} file${n === 1 ? '' : 's'}`
	// reset --hard leaves untracked (new) files alone. When they are all there is, discarding without
	// cleaning does nothing, so the box starts ticked; otherwise new work is kept unless asked.
	const text = untracked === 0
		? `Throws away the changes to ${files(tracked)}. This cannot be undone.`
		: tracked === 0
			? `All ${files(untracked)} ${untracked === 1 ? 'is a new, untracked file' : 'are new, untracked files'}: discarding means deleting ${untracked === 1 ? 'it' : 'them'}. This cannot be undone.`
			: `Throws away the changes to ${files(tracked)}. ${files(untracked)} ${untracked === 1 ? 'is' : 'are'} new and untracked, and stay${untracked === 1 ? 's' : ''} unless you tick the box. This cannot be undone.`
	confirmAction({
		title: 'Discard all changes', ok: 'Discard', text,
		fields: untracked ? [{ kind: 'checkbox', label: `Also delete the ${files(untracked)} untracked (git clean -fd)`, checked: tracked === 0 }] : [],
		build: ([clean]) => ({ kind: 'discardAll', clean: !!clean }),
		done: ([clean]) => untracked && !clean ? `Discarded. ${files(untracked)} untracked kept.` : 'Discard all changes: done'
	})
}

// ---------- dialog ----------
function createBranchDialog(commit: DisplayCommit): void {
	const input = h('input', { class: 'gl-input', placeholder: 'feature/my-change', spellcheck: false })
	const checkoutBox = h('input', { type: 'checkbox', checked: true })
	const ok = btn('Create', { variant: 'primary' })
	const cancel = btn('Cancel', { variant: 'ghost' })
	const backdrop = h('div', { class: 'gl-backdrop' },
		h('div', { class: 'gl-dialog', role: 'dialog' },
			h('div', { class: 'gl-dialog-title' }, 'Create branch'),
			h('div', { class: 'gl-dialog-sub' }, `at ${commit.hash.slice(0, 7)} · ${commit.subject}`),
			input,
			h('label', { class: 'gl-check' }, checkoutBox, 'Check it out'),
			h('div', { class: 'gl-dialog-actions' }, cancel, ok)))
	const done = () => backdrop.remove()
	cancel.addEventListener('click', done)
	backdrop.addEventListener('keydown', (e) => { if (e.key === 'Escape') done() })
	const submit = async () => {
		const name = input.value.trim()
		if (!name) { input.focus(); return }
		ok.setAttribute('disabled', '')
		const success = await runAction(orca.plugin.request('lanes.createBranch', { repo: state.repo as string, name, at: commit.hash, checkout: checkoutBox.checked }), `Created ${name}`)
		ok.removeAttribute('disabled')
		if (success) { done(); void reload() }
	}
	ok.addEventListener('click', () => void submit())
	input.addEventListener('keydown', (e) => { if (e.key === 'Enter') void submit() })
	root.append(backdrop)
	input.focus()
}

// ---------- toast ----------
let toastTimer: ReturnType<typeof setTimeout> | undefined
function toast(text: string, error = false): void {
	root.querySelector('.gl-toast')?.remove()
	const el = h('div', { class: `gl-toast${error ? ' gl-toast-error' : ''}`, role: 'status' }, text)
	root.append(el)
	clearTimeout(toastTimer)
	toastTimer = setTimeout(() => el.remove(), error ? 6000 : 2000)
}

// ---------- events ----------
/** The branch label that a double-click checks out. One click on it does nothing: an opening card would move it away. */
function switchablePill(e: Event): HTMLElement | null {
	const pill = (e.target as HTMLElement).closest<HTMLElement>('.gl-pill')
	return pill && pill.dataset.kind !== 'tag' && !pill.classList.contains('gl-pill-current') ? pill : null
}
/** The branch label a series of clicks began on, so a label that slides under the mouse in between is never checked out. */
let pressed: string | null = null
list.addEventListener('mousedown', (e) => {
	if (e.button !== 0 || e.detail > 1) return
	pressed = switchablePill(e)?.dataset.ref ?? null
	if (pressed) return
	// Reading starts with the press, so the details are often there when the button comes up.
	const hash = (e.target as HTMLElement).closest<HTMLElement>('.gl-row')?.dataset.hash
	if (hash && hash !== UNCOMMITTED && hash !== state.selected) void loadDetails(hash)
})
list.addEventListener('dblclick', (e) => {
	const pill = switchablePill(e)
	if (pill && pill.dataset.ref === pressed) void checkout(pressed, pill.dataset.kind === 'remote')
})
list.addEventListener('click', (e) => {
	const mark = (e.target as HTMLElement).closest<HTMLElement>('.gl-mark')
	if (mark) {
		e.stopPropagation() // the document listener would close the menu again
		const commit = [...state.commits, ...(state.results ?? [])].find((c) => c.hash === mark.dataset.check)
		const found = commit && rowChecks(commit, checks)
		if (found) checkMenu(found, e.clientX, e.clientY)
		return
	}
	const row = (e.target as HTMLElement).closest<HTMLElement>('.gl-row')
	if (!row?.dataset.hash) return
	if (switchablePill(e) || (pressed && e.detail > 1)) return
	cursor = row.dataset.hash
	void showDetails(cursor, false, true)
})
list.addEventListener('contextmenu', (e) => {
	const row = (e.target as HTMLElement).closest<HTMLElement>('.gl-row')
	if (!row) return
	e.preventDefault()
	const commit = state.commits.find((c) => c.hash === row.dataset.hash)
	const pill = (e.target as HTMLElement).closest<HTMLElement>('.gl-pill')
	if (commit) rowMenu(commit, e.clientX, e.clientY, pill ? { name: pill.dataset.ref as string, kind: pill.dataset.kind as string } : null)
})
document.addEventListener('click', (e) => { if (menu && !menu.contains(e.target as Node)) closeMenu() })
// Capturing, because many buttons keep their click to themselves. A button that opens a menu closes it itself, else its click would open it again.
document.addEventListener('pointerdown', (e) => {
	const at = e.target as HTMLElement
	if (menu && !menu.contains(at) && !at.closest('[aria-haspopup], .gl-picker')) closeMenu()
}, true)
// Orca shows the panel in a frame of its own, which is not always told by a blur event that a click landed elsewhere.
setInterval(() => { if (menu && !document.hasFocus()) closeMenu() }, 200)

// ---------- keyboard ----------
let stepTimer: ReturnType<typeof setTimeout> | undefined
const rowOf = (hash: string | null) => (hash ? list.querySelector<HTMLElement>(`.gl-row[data-hash="${CSS.escape(hash)}"]`) : null)
/** The outline shows only while the keyboard is in use; a click takes it away. */
function markCursor(): void {
	list.querySelectorAll('.gl-row-cursor').forEach((r) => r.classList.remove('gl-row-cursor'))
	if (list.classList.contains('gl-keys')) rowOf(cursor)?.classList.add('gl-row-cursor')
}
async function openAtCursor(): Promise<void> {
	if (!cursor) return
	const hash = cursor
	await showDetails(hash)
	if (state.selected !== hash) return
	expansion?.scrollIntoView({ block: 'nearest' })
	rowOf(hash)?.scrollIntoView({ block: 'nearest' })
}
function moveCursor(step: 1 | -1): void {
	const rows = [...list.querySelectorAll<HTMLElement>('.gl-row')]
	if (!rows.length) return
	const top = list.getBoundingClientRect().top + parseFloat(getComputedStyle(list).scrollPaddingTop || '0')
	const at = rows.findIndex((r) => r.dataset.hash === (cursor ?? state.selected))
	const firstShown = list.scrollTop > 0 ? rows.find((r) => r.getBoundingClientRect().top >= top - 1) : undefined
	const next = at < 0 ? firstShown ?? rows[0] : rows[Math.max(0, Math.min(rows.length - 1, at + step))]
	cursor = next.dataset.hash as string
	list.classList.add('gl-keys')
	list.focus({ preventScroll: true })
	markCursor()
	next.scrollIntoView({ block: 'nearest' })
	clearTimeout(stepTimer)
	// With details open, stepping shows the next commit's, once you pause on it.
	if (expansion && state.selected !== cursor) stepTimer = setTimeout(() => { if (expansion && state.selected !== cursor) void openAtCursor() }, 120)
}
list.addEventListener('mousedown', () => { list.classList.remove('gl-keys'); markCursor() })
document.addEventListener('keydown', (e) => {
	if (e.key === 'Escape' && menu) { closeMenu(); return }
	// Boxes, buttons, menus and dialogs keep their own keys.
	if (e.defaultPrevented || menu || e.metaKey || e.ctrlKey || e.altKey || (e.target !== list && e.target !== document.body) || document.querySelector('.gl-backdrop')) return
	// By position (code), so they also work while a Korean or other layout is on.
	if (e.key === 'ArrowDown' || e.code === 'KeyJ') moveCursor(1)
	else if (e.key === 'ArrowUp' || e.code === 'KeyK') moveCursor(-1)
	else if (e.key === 'Enter' && cursor) { clearTimeout(stepTimer); void openAtCursor() }
	else if (e.key === 'Escape' && expansion) { clearTimeout(stepTimer); closeDetails(true) }
	else if (e.key === '/' || e.code === 'Slash') searchBox.focus()
	else return
	e.preventDefault()
})
window.addEventListener('blur', closeMenu)

let searchTimer: ReturnType<typeof setTimeout> | undefined
searchBox.addEventListener('input', () => { clearTimeout(searchTimer); searchTimer = setTimeout(() => void runSearch(), 300) })
searchBox.addEventListener('keydown', (e) => {
	if (e.key === 'Enter') { clearTimeout(searchTimer); void runSearch() }
	// Esc clears the search text only; active filters stay (Clear in the filter bar removes them).
	if (e.key === 'Escape') { searchBox.value = ''; clearTimeout(searchTimer); void runSearch() }
})
repoSelect.addEventListener('change', () => { searchBox.value = ''; state.query = ''; state.results = null; setFilter({}); void selectRepo(repoSelect.value) })
// ---------- history filters ----------
let filterTimer: ReturnType<typeof setTimeout> | undefined
function setFilter(f: HistoryFilter, run = false): void {
	state.filter = f
	authorBox.value = f.author ?? ''
	closeSuggest()
	pathBox.value = f.path ?? ''
	sinceSelect.value = f.since ?? ''
	updateFilterUi()
	if (run) { clearTimeout(filterTimer); void runSearch() }
}
function readFilter(): void {
	state.filter = { author: authorBox.value, path: pathBox.value, since: sinceSelect.value }
	updateFilterUi()
	clearTimeout(filterTimer)
	filterTimer = setTimeout(() => void runSearch(), 300)
}
let authorNames: string[] = []
let suggestIndex = -1
function updateAuthors(): void {
	authorNames = (state.data?.commits ?? []).map((c) => c.author)
}
function closeSuggest(): void {
	authorSuggest.hidden = true
	authorSuggest.replaceChildren()
	authorBox.setAttribute('aria-expanded', 'false')
	suggestIndex = -1
}
function openSuggest(): void {
	const names = authorSuggestions(authorNames, authorBox.value)
	if (names.length === 0) { closeSuggest(); return }
	suggestIndex = -1
	authorSuggest.replaceChildren(...names.map((name, i) => {
		const item = h('div', { class: 'gl-suggest-item', role: 'option', id: `gl-author-opt-${i}`, 'aria-selected': 'false' }, icon('user', 12), h('span', {}, name))
		// mousedown, not click: the box must not lose focus (and close the list) before the pick lands.
		item.addEventListener('mousedown', (e) => { e.preventDefault(); pickAuthor(name) })
		return item
	}))
	authorSuggest.hidden = false
	authorBox.setAttribute('aria-expanded', 'true')
}
function moveSuggest(step: number): void {
	const items = [...authorSuggest.children] as HTMLElement[]
	if (!items.length) return
	suggestIndex = (suggestIndex + step + items.length) % items.length
	items.forEach((el, i) => el.setAttribute('aria-selected', String(i === suggestIndex)))
	authorBox.setAttribute('aria-activedescendant', items[suggestIndex].id)
}
function pickAuthor(name: string): void {
	authorBox.value = name
	closeSuggest()
	readFilter()
}
filterBtn.addEventListener('click', () => {
	filterBar.hidden = !filterBar.hidden
	updateFilterUi()
})
authorBox.addEventListener('input', () => { openSuggest(); readFilter() })
authorBox.addEventListener('blur', () => closeSuggest())
authorBox.addEventListener('keydown', (e) => {
	const open = !authorSuggest.hidden
	if (e.key === 'ArrowDown' && open) { e.preventDefault(); moveSuggest(1) }
	else if (e.key === 'ArrowUp' && open) { e.preventDefault(); moveSuggest(-1) }
	else if (e.key === 'Enter' && open && suggestIndex >= 0) { e.preventDefault(); pickAuthor(authorSuggest.children[suggestIndex].textContent ?? '') }
	else if (e.key === 'Escape' && open) { e.preventDefault(); e.stopImmediatePropagation(); closeSuggest() }
})
pathBox.addEventListener('input', readFilter)
sinceSelect.addEventListener('change', readFilter)
clearFiltersBtn.addEventListener('click', () => setFilter({}, true))
for (const box of [authorBox, pathBox]) box.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !e.defaultPrevented) { box.value = ''; readFilter() } })
updateFilterUi()
branchSelect.addEventListener('change', () => { state.branch = branchSelect.value; void reload() })
remotesBtn.addEventListener('click', () => {
	state.remotes = !state.remotes
	remotesBtn.setAttribute('aria-pressed', String(state.remotes))
	if (!state.remotes && state.branch.includes('/')) state.branch = ''
	void reload()
})
refreshBtn.addEventListener('click', () => void reload(false, true))
fetchBtn.addEventListener('click', async () => {
	fetchBtn.setAttribute('disabled', '')
	fetchBtn.lastElementChild!.textContent = 'Fetching…'
	fetchBtn.classList.add('gl-busy')
	const ok = await runAction(orca.plugin.request('lanes.fetch', { repo: state.repo as string }, { timeoutMs: 120000 }), 'Fetched')
	fetchBtn.removeAttribute('disabled')
	fetchBtn.lastElementChild!.textContent = 'Fetch'
	fetchBtn.classList.remove('gl-busy')
	if (ok) void reload(false, true)
})

orca.plugin.on('lanes.changed', ({ repo }) => { if (repo === state.repo) void reload() })
// Orca reaps idle plugin workers, and the repo watcher dies with its worker: re-arm it and catch up on what it missed.
async function ensureWatching(): Promise<void> {
	const repo = state.repo
	if (!repo || state.loading) return
	try {
		const { started } = await orca.plugin.request('lanes.watch', { repo })
		if (started && repo === state.repo) void reload()
	} catch { /* worker restarting: the next tick retries */ }
}
setInterval(() => void ensureWatching(), 60_000)
// A running check finishes without any change on disk, so ask again while one is running and the panel is in view.
setInterval(() => {
	if (document.visibilityState !== 'visible') return
	if (Object.values(checks).some((c) => c.state === 'pending')) void refreshChecks()
	if (runs.some((r) => r.state === 'pending')) void refreshRuns()
}, 60_000)
function panelFocused(): void {
	void ensureWatching()
	if (state.repo) orca.plugin.request('lanes.focused', { repo: state.repo }).catch(() => undefined)
	// A review changes nothing on disk.
	void refreshPulls()
}
window.addEventListener('focus', panelFocused)
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') panelFocused() })
// Follow the focused Orca workspace, but only when focus really moves (not on terminal changes).
let lastWorkspace: string | undefined | null = null
orca.on('workspace.changed', ({ context }) => {
	const id = context?.workspaceId
	if (id === lastWorkspace) return
	lastWorkspace = id
	void loadRepos()
})

let settingsRead = false
function setHeadArrow(on: boolean): void {
	if (on === headArrow) return
	headArrow = on
	// Just turned on: a narrow column from before must not keep the arrow hidden.
	if (on && settingsRead) { setGraphChoice({}); saveColumnWidths() }
	if (state.data && !state.results) renderList()
}
function setHeadDot(style: HeadDot): void {
	if (style === headDot) return
	headDot = style
	if (state.data && !state.results) renderList()
}
function applyTheme(): void {
	const orcaLight = document.documentElement.classList.contains('light')
	const light = isLight(panelTheme, appearance, orcaLight)
	const data = document.body.dataset
	data.theme = panelTheme
	data.scheme = light ? 'light' : 'dark'
	if (panelTheme === 'classic' && light !== orcaLight) data.forced = data.scheme; else delete data.forced
	const lanes = resolveGraphTheme(graphChoice, panelTheme, light)
	if (lanes === 'mono' || lanes === 'mono-light') data.tone = 'mono'; else delete data.tone
	if (lanes === graphTheme) return
	graphTheme = lanes
	if (state.results) renderResults(); else if (state.data) renderList()
}
async function readSettings(): Promise<void> {
	try {
		// One call for all of them: Orca allows a panel 120 messages per 10 seconds.
		settings = await orca.settings.get()
		const moved = moveOldMono(settings)
		if (moved) {
			settings = { ...settings, ...moved }
			for (const [key, value] of Object.entries(moved)) void orca.settings.set(key, value).catch(() => undefined)
		}
		applySettings()
		fillSettings()
	} catch { /* no settings access: keep the defaults */ }
}
function applySettings(): void {
	const all = settings
	setHeadArrow(all.showHeadArrow === true)
	settingsRead = true
	setShowCi(all.showCiMarks !== false)
	panelTheme = parsePanelTheme(all.panelTheme)
	appearance = parseAppearance(all.panelAppearance)
	graphChoice = all.graphTheme
	applyTheme()
	setHeadDot(parseHeadDot(all.headDotStyle))
	confirmSync = all.confirmPullPush === true
	autoFetch = typeof all.autoFetchMinutes === 'number' ? all.autoFetchMinutes : 20
	setShowPrs(all.showPullRequests !== false)
	const place = parseCiPlace(all.ciMarks)
	if (place !== ciPlace) {
		ciPlace = place
		if (state.results) renderResults(); else if (state.data) renderList()
	}
	const headers = all.showDateHeaders !== false
	if (headers !== dateHeaders) {
		dateHeaders = headers
		if (state.results) renderResults(); else if (state.data) renderList()
	}
}
function setShowPrs(on: boolean): void {
	if (on === showPrs) return
	showPrs = on
	if (state.results) renderResults(); else if (state.data) renderList()
}
// The toolbar button and Settings → Git Lines share one value, so either place changes both.
ciBtn.addEventListener('click', () => {
	setShowCi(!showCi)
	void orca.settings.set('showCiMarks', showCi).catch(() => undefined)
})
let settingsTimer: ReturnType<typeof setTimeout> | undefined
orca.settings.onDidChange(() => {
	clearTimeout(settingsTimer)
	settingsTimer = setTimeout(async () => {
		const before = ciPlace
		await readSettings()
		if (ciPlace !== before) { void refreshChecks(); void refreshRuns(); void refreshPulls() }
	}, 150)
})
// Orca switched between light and dark: some themes have line colours for each.
new MutationObserver(applyTheme).observe(document.documentElement, { attributes: true, attributeFilter: ['class'] })
// The glass themes let the list scroll under the controls, so it needs their current height (they wrap when narrow).
const chromeSize = new ResizeObserver(() => {
	root.style.setProperty('--chrome-h', `${toolbar.offsetHeight + filterBar.offsetHeight + banner.offsetHeight}px`)
})
for (const el of [toolbar, filterBar, banner]) chromeSize.observe(el)
new ResizeObserver(() => { if (columnWidths.graphExtra) layoutColumns() }).observe(list)

// ---------- start ----------
const style = document.createElement('style')
style.textContent = STYLES + SKINS
document.head.append(style)
applyTheme()
list.append(h('div', { class: 'gl-empty' }, 'Loading repositories…'))
document.body.append(root)
if (lastWorkspace === null) void loadRepos()
void readSettings()
void readColumnWidths()
void readDetailsHeight()
