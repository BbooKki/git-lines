import { atom, read, update } from 'claude-code'
import type { BoxProps, ButtonProps, EngineInterface, Register, RenderElement, TextProps } from 'claude-code'

import type { Act, Ask, Commit, Details, Draft, FileRow, Filters, Found, Hub, Info, Job, Label, Opened, PaneSettings as Settings, Repository, Stash, Tools, View } from '../types'
import { RESET_MODES, actTitle, cardOffers, dialogWords, isActHarmful, menuOf, nameOf, nameProblem, offers, prepareAct, stashOffers, targetOf, withName, type Offer } from './acts'
import { commitRisks, commitProblem, countFiles, fingerprint, stageArgs, unstageArgs } from './changes'
import { findBranches } from './core/branches'
import { CHECK_GLYPH, checkSummary, duration, rowChecks, runsState, type CheckState } from './core/checks'
import { dateGroup, buildFileTree, landedInfo, shortTime, type FileTree } from './core/format'
import { SINCE_CHOICES, UNCOMMITTED } from './core/git'
import type { Row } from './core/graph'
import { PULL_SHORT, PULL_WORD, pullBy, pullsAt, type Pull } from './core/prs'
import { loadDetails, loadDiff } from './details'
import { ROW_H, entries, fitLabels, graphWidth, headLane, laneColor, laneWidths, plainEntries, relativeTime, rowTime, setLook, shorten, shortenBranch, shortenPath, svgGutter, svgRow, textGutter, textRow, wipColor, wrapLines } from './draw'
import { NO_FILTERS, describe, isSearching, listAllBranches, listBranches, searchCommits, suggestAuthors } from './find'
import type { IconName } from './icons'
import { PROBLEM, isWaiting, loadHub, newMemory, type Gh } from './github'
import { clearSvg, eitherMode, loadBarSvg, mix, pillSvg, shortName, titleSvg, toolSvg, type Paint, type Picture, type PillKind, type Tool } from './pill'
import { GREEN, RED, actionSvg, closeSvg, folderSvg, linkSvg, refSvg, segmentSvg, statusSvg } from './card_art'
import { buttonColors, fixedTone, isAlwaysDark, lookIn, lookOf, textColor, type ButtonLook, type Tone } from './look'
import { DIALOG_IN, DIALOG_W, ITEM_H, SEP_H, commandBoxSvg, commandHeight, commandLines, dialogButtonSvg, itemSvg, menuWidth, runsSvg, sepSvg, suggestSvg, textLines, tickSvg, type Item } from './popup_art'
import { CHIP_GAP, CHIP_H, LIST_W, MENU_W, cardSvg, chipLines, chipSvg, chipWidth, dotSvg, findSvg, labelSvg, sectionSvg, switchSvg } from './setting_art'
import { DEFAULTS, SETTINGS, applySettings, isGuarded, parseSettings, patternsOf } from './settings'
import { PULL_MODES, doneText, errorText, explain, isSafe, propose, refusal, shellCommand, shownCommand, stoppedOn } from './sync'
import { isLocked } from './core/actions'
import { findRepos, remember } from './repos'
import { commitsSince, stampOf, loadView, repoRoot, type Git } from './repo'

const PANE = 'git-lines'
const PAGE = 100
const NO_LINES: Row = { col: 0, color: 0, segments: [] }
const MARK = '#d97757'
const TAG = '#8f9bb3'
const TALL = 600
/** How far a row's button reaches past what is shown of it. */
const RING = 8
const GAP = 0.6
const STAR = 1.6
const CARD_TINT = '#80808014'
const FILE_OPEN = '#80808026'
const HARMFUL = ['Reset', 'Delete', 'Drop']
/** Checking out comes first and what can lose work last, as in the Orca panel. */
const placeOf = (x: Offer) => (x.label === 'Check out' ? 0 : HARMFUL.includes(x.label) ? 2 : 1)
/** The open commit's card starts this much above its row, as in the Orca panel. */
const CARD_TOP = 3
// The desktop app's row in pixels. Each picture stands in a box of its own height: the app draws pictures anew on every
// scroll step, and one without a height is gone for a moment, which moves the scroll position, which is one more step.
const ROW_PX = 20
// About as wide as the desktop app's column.
const CELL_PX = 8.8
// Narrower than this, the toolbar takes a third line.
const TIGHT_BELOW = 64
// Drawn as low as the app allows, which is one row.
const PILL_ROWS = 0.7
const ROOMY_FROM = 70
// Where the Git Lines panel shows authors and whole branch names.
const AUTHOR_FROM = 75
const WIDE_FROM = 98
const AUTHOR_COLUMNS = 10
const MAX_FILES = 200
/** An action's icon and its words in the Orca panel. */
const ACTION_ART: Record<string, [IconName | null, string?]> = {
  'Check out': ['checkout'], 'New branch': ['branch', 'Branch'], 'New tag': ['tag', 'Tag'], 'Cherry-pick': ['cherry'], Revert: ['revert'], Reset: ['reset', 'Reset…'],
  Push: ['push'], Delete: ['trash', 'Delete…'], Rename: ['pencil', 'Rename…'], Merge: ['branch', 'Merge…'], 'Rebase onto': ['branch', 'Rebase onto…'],
  Apply: ['pull'], Pop: ['stash'], Drop: ['trash', 'Drop…'], Stash: ['stash', 'Stash…'], More: ['chevron', 'More'], 'Discard all': ['trash', 'Discard all…'], 'Delete new files': ['clean', 'Clean…']
}
const MAX_BODY = 60
const MAX_BRANCHES = 30
// How far down the graph is read to show a commit found elsewhere.
const MAX_REVEAL = 3000
const TYPING_PAUSE = 300
const ROWS_ABOVE = 3
/** Where the branch picker's button starts, in pixels. */
const BRANCHES_LEFT = 186
/** The desktop app's text field and list, in pixels. */
const FIELD_H = 34
const POLL = 60_000
const LOOK_EVERY = 10_000
// A load is often over before anyone could see it.
const MIN_SPIN = 600
// As long as a Mac waits for the second half of a double-click.
const DOUBLE_PRESS = 500
const FETCH_WAIT = 5000
// As long as the Git Lines panel shows a message.
const MESSAGE_FOR = 2500
const MINUTE = 60_000
const SYNC_TIMEOUT = 300_000
const MAX_CHECK_ROWS = 20
// Below this the buttons get a row of their own.
const ONE_ROW_FROM = 120
// The desktop app may start without Homebrew's folder on its path.
const GH_PLACES = ['gh', '/opt/homebrew/bin/gh', '/usr/local/bin/gh', '/usr/bin/gh']
const CHECK_COLOR: Record<CheckState, string | undefined> = { success: 'success', failure: 'error', pending: 'warning', skipped: undefined }
const PULL_COLOR: Record<Pull['state'], string> = { draft: '#8f9bb3', open: '#6ea8fe', approved: '#3fb950', changes: '#d29922' }

const view = atom({ plugin: 'git-lines', key: 'view' } as const, null as View | null, { shape: 'view-6' })
const tools = atom({ plugin: 'git-lines', key: 'tools' } as const, { open: null, filters: NO_FILTERS, seed: NO_FILTERS, round: 0, branchQuery: '', branches: [], repos: [], from: null, only: null } as Tools, { shape: 'tools-4' })
const found = atom({ plugin: 'git-lines', key: 'found' } as const, null as Found | null, { shape: 'found-2' })
const hub = atom({ plugin: 'git-lines', key: 'hub' } as const, null as Hub | null, { shape: 'hub-3' })
const settings = atom({ plugin: 'git-lines', key: 'settings' } as const, DEFAULTS as Settings, { shape: 'settings-1' })
const page = atom({ plugin: 'git-lines', key: 'page' } as const, 'all' as 'all' | 'protected', { shape: 'page-2' })
const closed = atom({ plugin: 'git-lines', key: 'closed' } as const, [] as string[], { shape: 'closed-1' })
const ask = atom({ plugin: 'git-lines', key: 'ask' } as const, null as Ask | null, { shape: 'ask-1' })
const job = atom({ plugin: 'git-lines', key: 'job' } as const, null as Job | null, { shape: 'job-1' })
const draft = atom({ plugin: 'git-lines', key: 'draft' } as const, { repo: '', text: '', seed: '', round: 0 } as Draft, { shape: 'draft-1' })
const opened = atom({ plugin: 'git-lines', key: 'opened' } as const, null as Opened | null, { shape: 'opened-1' })
const mine = atom({ plugin: 'git-lines', key: 'mine' } as const, [] as string[], { shape: 'mine-1' })
const pinned = atom({ plugin: 'git-lines', key: 'pinned' } as const, null as string | null, { shape: 'pinned-1' })
const limit = atom({ plugin: 'git-lines', key: 'limit' } as const, PAGE as number, { shape: 'limit-1' })
const isLoadShown = atom({ plugin: 'git-lines', key: 'isLoadShown' } as const, false as boolean, { shape: 'isLoadShown-1' })
const isOpen = atom({ plugin: 'git-lines', key: 'isOpen' } as const, false as boolean, { shape: 'isOpen-1' })

const gitOf = ($: EngineInterface): Git => async (args, cwd, stdin) => {
  try {
    const r = await $.process.run(['git', ...args], { cwd, ...(stdin === undefined ? {} : { stdin }), env: { GIT_TERMINAL_PROMPT: '0', GIT_OPTIONAL_LOCKS: '0' } })
    return { ok: r.exitCode === 0, out: r.stdout }
  } catch {
    return { ok: false, out: '' }
  }
}

const ghOf = ($: EngineInterface): Gh => async (args, cwd) => {
  for (const place of GH_PLACES) {
    try {
      const r = await $.process.run([place, ...args], { cwd, timeoutMs: 15_000, env: { GH_PROMPT_DISABLED: '1', NO_COLOR: '1' } })
      const isSignedOut = r.exitCode === 4 || /gh auth login|HTTP 401/.test(r.stderr)
      return { ok: r.exitCode === 0, out: r.stdout, problem: r.exitCode === 0 ? null : isSignedOut ? 'signin' : 'failed' }
    } catch (error) {
      // Anything but a timeout means it could not start there.
      if (/time/i.test(String(error))) return { ok: false, out: '', problem: 'failed' }
    }
  }
  return { ok: false, out: '', problem: 'missing' }
}

/** Completed each time: a pane open since before an update still holds settings without the newer ones. */
const readSettings = async ($: EngineInterface): Promise<Settings> => parseSettings(await read($, settings))

/** The saved settings, read again each time: another session may have changed them. */
async function loadSettings($: EngineInterface): Promise<Settings> {
  const next = parseSettings(await $.store.get('settings').catch(() => undefined))
  applySettings(next)
  if (JSON.stringify(next) !== JSON.stringify(await readSettings($))) await update($, settings, () => next)
  return next
}

async function changeSetting($: EngineInterface, part: Partial<Settings>): Promise<void> {
  const before = await readSettings($)
  const next = parseSettings({ ...before, ...part })
  applySettings(next)
  await update($, settings, () => next)
  await $.store.set('settings', next).catch(() => $.ui.toast('The setting works now but could not be saved'))
  if (next.fetchMinutes !== before.fetchMinutes) keepUpToDate($)
  if (next.remotes !== before.remotes) await refresh($)
  if (next.ci !== before.ci) { if (next.ci === 'off') await update($, hub, () => null); else askSoon($) }
}

const memory = newMemory()
let polls = 0
let askedFor = ''

/** Asks GitHub in the background: the graph never waits for it. */
async function askGithub($: EngineInterface, isFresh = false): Promise<void> {
  const now = await read($, view)
  if (!(await read($, isOpen)) || !now || 'error' in now) return
  askedFor = now.repo
  if ((await readSettings($)).ci === 'off') return
  const results = await read($, found)
  const next = await loadHub(gitOf($), ghOf($), memory, now, results && 'commits' in results ? results.commits : [], await $.clock.now(), isFresh)
  const after = await read($, view)
  if (!after || 'error' in after || after.repo !== now.repo) return
  const had = await read($, hub)
  const version = had?.version ?? 0
  if (JSON.stringify(next && { ...next, version }) !== JSON.stringify(had)) await update($, hub, () => next && { ...next, version: version + 1 })
  const turn = ++polls
  if (next && isWaiting(next)) $.clock.after(POLL, () => { if (turn === polls) void askGithub($).catch(() => undefined) })
}
const askSoon = ($: EngineInterface, isFresh = false) => { $.clock.after(1, () => { void askGithub($, isFresh).catch(() => undefined) }) }

/** A pressed button that goes away takes a terminal's keyboard focus to the chat, where the next keys would be typed. */
const keepFocus = ($: EngineInterface, surface: string, key = 'refresh') => {
  if (surface === 'terminal') $.clock.after(50, () => { void $.ui.focus({ requestId: PANE, key }).catch(() => undefined) })
}

let isBusy = false
let isOnDesktop = false
/** On the desktop a message about something that worked goes away by itself. */
function fadeJob($: EngineInterface): void {
  if (isOnDesktop) $.clock.after(MESSAGE_FOR, () => { void update($, job, (j) => (j?.state === 'done' ? null : j)).catch(() => undefined) })
}

/** git fetch, once more a little later when another app is fetching at the same moment and holds its locks. */
async function runFetch($: EngineInterface, repo: string, args: string[]): Promise<string | null> {
  for (let wait = 300; ; wait *= 2) {
    const r = await $.process.run(['git', 'fetch', ...args], { cwd: repo, timeoutMs: SYNC_TIMEOUT, env: { GIT_TERMINAL_PROMPT: '0' } })
    if (r.exitCode === 0) return null
    if (wait > 1200 || !isLocked(r.stderr)) return `Fetch failed:\n${errorText(r.stderr)}`
    await new Promise<void>((done) => { $.clock.after(wait, done) })
  }
}

const FETCHING = 'Fetching…'
let fetching: Promise<void> | null = null
/** Lets a running fetch finish, since two at once fail on each other's locks, but not for long: a remote that is down must not hold up the rest. */
const letFetchFinish = async ($: EngineInterface) => {
  if (fetching) await Promise.race([fetching.catch(() => undefined), new Promise<void>((done) => { $.clock.after(FETCH_WAIT, done) })])
}
/** Downloads what is new on every remote. On its own it stays quiet, even when it fails. */
function fetchAll($: EngineInterface, isQuiet: boolean): Promise<void> {
  if (fetching) return fetching
  const mine = fetchNow($, isQuiet).finally(() => { if (fetching === mine) fetching = null })
  fetching = mine
  return mine
}

async function fetchNow($: EngineInterface, isQuiet: boolean): Promise<void> {
  const now = await read($, view)
  if (isBusy || !now || 'error' in now || now.remotes.length === 0) return
  const { repo } = now
  // Something else may have run, and failed, while this fetched: its message stays.
  const say = (state: Job['state'], text: string) => isQuiet ? Promise.resolve() : update($, job, (j) => (state === 'running' || !j || j.text === FETCHING ? { repo, state, text } : j))
  try {
    await say('running', FETCHING)
    const failed = await runFetch($, repo, ['--all', '--prune'])
    await (failed === null ? say('done', 'Fetched.').then(() => { if (!isQuiet) fadeJob($) }) : say('failed', failed))
  } catch (error) {
    await say('failed', `Fetch failed:\n${errorText(String(error))}`)
  }
  await (isQuiet ? refresh($) : refreshShown($))
}

/** Asks before anything is thrown away. The files are read again, since the drawn ones can be old. */
async function askDiscard($: EngineInterface, repo: string, path: string | null): Promise<void> {
  const now = await read($, view)
  if (!now || 'error' in now || now.repo !== repo) return
  const had = await read($, ask)
  if (path === null ? had?.kind === 'discardAll' : had?.kind === 'discard' && had.path === path) return void (await update($, ask, () => null))
  const details = await loadDetails(gitOf($), repo, UNCOMMITTED)
  if ('error' in details) return void (await $.ui.toast(details.error))
  const files = path === null ? details.files : details.files.filter((f) => f.path === path)
  const [file] = files
  if (!file) return void (await refresh($))
  const base = { repo, branch: now.branch, seen: fingerprint(files) }
  const untracked = files.filter((f) => f.status === 'U').length
  const next: Ask = path === null
    // With only new files, discarding without deleting them would do nothing.
    ? { ...base, kind: 'discardAll', clean: untracked === files.length, tracked: files.length - untracked, added: files.filter((f) => f.status === 'A').length, untracked }
    : { ...base, kind: 'discard', path: file.path, status: file.status, ...(file.oldPath ? { oldPath: file.oldPath } : {}) }
  if (!isBusy) await update($, job, () => null)
  await update($, ask, () => next)
}

async function stage($: EngineInterface, repo: string, file: FileRow, isOn: boolean): Promise<void> {
  if (isBusy) return void (await $.ui.toast('Wait for the running git command to finish'))
  const r = await $.process.run(['git', ...(isOn ? stageArgs(file) : unstageArgs(file))], { cwd: repo })
  await update($, job, () => (r.exitCode === 0 ? null : { repo, state: 'failed', text: `${isOn ? 'Stage' : 'Unstage'} failed:\n${errorText(r.stderr)}` } as Job))
  await update($, ask, (a) => (a?.kind === 'pull' || a?.kind === 'push' ? a : null))
  await refresh($)
}

/** Commits what the pane showed, or first asks about secrets, keys and very large files. */
async function sendCommit($: EngineInterface, repo: string, message: string, seen: string): Promise<void> {
  const now = await read($, view)
  if (!now || 'error' in now || now.repo !== repo || isBusy) return
  // Enter empties the field: draw it again with the message, which is only cleared once committed.
  await update($, draft, (d) => ({ repo, text: message, seed: message, round: d.round + 1 }))
  const git = gitOf($)
  const fail = (text: string) => update($, job, () => ({ repo, state: 'failed', text }) as Job)
  const details = await loadDetails(git, repo, UNCOMMITTED)
  if ('error' in details) return void (await fail(details.error))
  if (fingerprint(details.files) !== seen) {
    await refresh($)
    return void (await fail('The changed files are not the ones you saw. Nothing was committed: check them and commit again.'))
  }
  const problem = await commitProblem(git, repo, message, details.files)
  if (problem) return void (await fail(problem))
  const risks = await commitRisks(git, {
    size: async (path) => { try { const s = await $.fs.stat(path); return s.kind === 'file' && !s.isLink ? s.size : null } catch { return null } },
    read: async (path) => { try { return await $.fs.read(path) } catch { return null } }
  }, repo, details.files)
  const staged = details.files.filter((f) => f.staged).length
  const next: Ask = { kind: 'commit', repo, branch: now.branch, seen, message, all: staged === 0, files: staged || details.files.length, risks }
  if (risks.length === 0) return runAsk($, next)
  await update($, job, () => null)
  await update($, ask, () => next)
}

let fetchTurn = 0
let stamp = ''
/** While the pane is open: fetches now and then, and notices what other windows did to the repository. */
function keepUpToDate($: EngineInterface): void {
  const turn = ++fetchTurn
  const look = () => $.clock.after(LOOK_EVERY, () => {
    void (async () => {
      if (turn !== fetchTurn || !(await read($, isOpen))) return
      const now = await read($, view)
      if (!isBusy && now && !('error' in now) && stamp !== (await stampOf(gitOf($), now.repo))) await refresh($)
      // "5m ago" goes on counting.
      else if (now && !('error' in now)) { const at = await $.clock.now(); if (at - now.loadedAt >= MINUTE) await update($, view, (v) => (v && !('error' in v) ? { ...v, loadedAt: at } : v)) }
      look()
    })().catch(() => undefined)
  })
  look()
  const wait = async () => {
    const minutes = (await readSettings($)).fetchMinutes
    if (minutes > 0) $.clock.after(minutes * MINUTE, () => {
    void (async () => {
      if (turn !== fetchTurn || !(await read($, isOpen))) return
      await fetchAll($, true)
      await wait()
    })().catch(() => undefined)
    })
  }
  void wait().catch(() => undefined)
}

/** Fetches before a pull, so that what happens next follows from what is on the remote now. False when there is nothing to pull. */
async function fetchForPull($: EngineInterface, repo: string): Promise<boolean> {
  await letFetchFinish($)
  if (isBusy) { await $.ui.toast('Wait for the running git command to finish'); return false }
  isBusy = true
  const say = (state: Job['state'], text: string) => update($, job, () => ({ repo, state, text }))
  try {
    await say('running', 'Pulling…')
    const failed = await runFetch($, repo, ['--prune'])
    if (failed !== null) { await say('failed', failed); return false }
  } catch (error) {
    await say('failed', `Fetch failed:\n${errorText(String(error))}`)
    return false
  } finally {
    isBusy = false
  }
  await refresh($)
  const now = await read($, view)
  if (!now || 'error' in now || now.repo !== repo) return false
  if (now.upstream && now.behind === 0) { await say('done', 'Already up to date.'); fadeJob($); return false }
  await update($, job, () => null)
  return true
}

/** A pull waits for the network first, longer than a press may take. */
const openAsk = ($: EngineInterface, kind: 'pull' | 'push') => kind === 'push' ? askSync($, kind) : void $.clock.after(1, () => { void askSync($, kind).catch(() => undefined) })

async function askSync($: EngineInterface, kind: 'pull' | 'push'): Promise<void> {
  let now = await read($, view)
  if (!now || 'error' in now) return
  const before = await read($, ask)
  if (before?.kind === kind) return void (await update($, ask, () => null))
  if (kind === 'pull' && typeof propose(kind, now) !== 'string') {
    if (!(await fetchForPull($, now.repo))) return
    // Another question may have been opened while it fetched: what is typed there stays.
    const asked = await read($, ask)
    if (asked && JSON.stringify(asked) !== JSON.stringify(before)) return void (await $.ui.toast('There is something to pull: press Pull again when you are done here'))
    const { branch } = now
    now = await read($, view)
    if (!now || 'error' in now) return
    if (now.branch !== branch) return void (await $.ui.toast(`${branch ?? 'No branch'} is no longer checked out. Nothing was pulled`))
  }
  const next = propose(kind, now)
  if (typeof next === 'string') return void (await $.ui.toast(next))
  if (!(await readSettings($)).confirm && isSafe(next, now)) return runAsk($, next)
  await update($, tools, (t) => ({ ...t, open: null }))
  if (!isBusy) await update($, job, () => null)
  await update($, ask, () => next)
  $.clock.after(50, () => { void $.ui.focus({ requestId: PANE, key: 'ask-run' }).catch(() => undefined) })
}

const SAY: Record<Exclude<Ask['kind'], 'act'>, { running: string; name: string }> = {
  pull: { running: 'Pulling…', name: 'Pull' }, push: { running: 'Pushing…', name: 'Push' }, commit: { running: 'Committing…', name: 'Commit' },
  discard: { running: 'Discarding…', name: 'Discard' }, discardAll: { running: 'Discarding…', name: 'Discard' }
}

const titleOf = (a: Ask) => (a.kind === 'act' ? actTitle(a.act) : SAY[a.kind].name)

/** Opens the question for an action: under the row `at`, or at the top when that is empty. A second press closes it. */
async function askAct($: EngineInterface, repo: string, at: string, act: Act, surface: string): Promise<void> {
  const now = await read($, view)
  if (!now || 'error' in now || now.repo !== repo) return
  const had = await read($, ask)
  if (had?.kind === 'act' && had.at === at && targetOf(had.act) === targetOf(act)) return void (await update($, ask, () => null))
  const git = gitOf($)
  const [ready, details] = await Promise.all([prepareAct(git, repo, act), loadDetails(git, repo, UNCOMMITTED)])
  const seen = 'files' in details ? fingerprint(details.files) : ''
  if (!isBusy) await update($, job, () => null)
  await update($, ask, () => ({ kind: 'act', repo, branch: now.branch, seen, act: ready, at }) as Ask)
  if (nameOf(ready) !== null) $.clock.after(50, () => { void $.ui.focus({ requestId: PANE, key: 'act-name' }).catch(() => undefined) })
  else keepFocus($, surface, isActHarmful(ready) ? 'ask-cancel' : 'ask-run')
}

/** Runs what was shown and confirmed. */
async function runAsk($: EngineInterface, shown: Ask, isQuiet = false): Promise<void> {
  if (isBusy) return void (await $.ui.toast('Wait for the running git command to finish'))
  isBusy = true
  const { repo } = shown
  const git = gitOf($)
  let done = ''
  const say = (state: Job['state'], text: string) => {
    if (isQuiet && state !== 'failed') done = state === 'done' ? text : ''
    return update($, job, () => (isQuiet && state !== 'failed' ? null : { repo, state, text }))
  }
  try {
    const problem = shown.kind === 'act' ? await nameProblem(git, repo, shown.act) : null
    if (problem) return void (await update($, ask, (a) => (a?.kind === 'act' ? { ...a, problem } : a)))
    await update($, ask, () => null)
    const no = await refusal(git, shown)
    if (no) return void (await say('failed', no))
    await say('running', shown.kind === 'act' ? `${actTitle(shown.act)}…` : SAY[shown.kind].running)
    if (shown.kind === 'pull' || shown.kind === 'push') await letFetchFinish($)
    const before = await git(['rev-parse', '--verify', '-q', 'HEAD'], repo)
    // Through the Bash tool: $.process.run turns git hooks off, and a commit or push must not skip its checks.
    const r = await $.tool.call({ tool: 'Bash', command: shellCommand(shown), description: `${titleOf(shown)} from Git Lines`, timeout: SYNC_TIMEOUT })
    if (r.deny !== undefined || r.isError) {
      const why = r.deny ?? r.text ?? ''
      // Nothing was staged before, so a commit that failed leaves nothing staged.
      if (shown.kind === 'commit' && shown.all) await git(['reset', '-q'], repo)
      const stopped = shown.kind === 'pull' || shown.kind === 'act' ? await stoppedOn(git, repo) : null
      await say('failed', stopped ?? `${titleOf(shown)} failed:\n${errorText(why)}`)
    } else {
      if (shown.kind === 'commit') await update($, draft, (d) => ({ repo, text: '', seed: '', round: d.round + 1 }))
      await say('done', await doneText(git, shown, before.ok ? before.out.trim() : null, r.text ?? ''))
      if (!isQuiet) fadeJob($)
    }
  } catch (error) {
    await say('failed', errorText(String(error)))
  } finally {
    isBusy = false
    await refresh($, true)
    if (done) await $.ui.toast(done)
    // The result stands at the top, which can be out of view from a row further down.
    const last = shown.kind === 'act' && shown.at && !isOnDesktop ? await read($, job) : null
    if (last && last.state !== 'running') await $.ui.toast(last.text.split('\n').slice(0, 2).join(' '))
  }
}

const switchTo = async ($: EngineInterface, repo: string, branch: string | null, at: string, act: Act) =>
  runAsk($, { kind: 'act', repo, branch, act: await prepareAct(gitOf($), repo, act), at }, true)

let lastPress = { key: '', turn: 0 }
/** A pane has no double-click: a second press on the same label soon after the first switches. One does nothing, as in the Orca panel. */
function pressLabel($: EngineInterface, repo: string, branch: string | null, hash: string, act: Extract<Act, { kind: 'checkoutRef' }>): void {
  const key = `${repo} ${hash} ${act.ref}`
  const isSecond = lastPress.key === key
  const turn = lastPress.turn + 1
  lastPress = { key: isSecond ? '' : key, turn }
  if (isSecond) $.clock.after(1, () => { void switchTo($, repo, branch, hash, act).catch(() => undefined) })
  else $.clock.after(DOUBLE_PRESS, () => { if (lastPress.turn === turn) lastPress = { key: '', turn } })
}

async function refresh($: EngineInterface, isFresh = false): Promise<void> {
  if (!(await read($, isOpen))) return
  const dir = (await read($, pinned)) ?? (await $.session.cwd())
  // Taken before the reading, so that a change during it is seen at the next look.
  const root = await repoRoot(gitOf($), dir)
  if (root) stamp = await stampOf(gitOf($), root)
  const { remotes } = await loadSettings($)
  let { only } = await read($, tools)
  if (only && root && !(await gitOf($)(['rev-parse', '-q', '--verify', `${only}^{commit}`], root)).ok) {
    only = null
    await update($, tools, (t) => ({ ...t, only: null }))
  }
  const next = await loadView(gitOf($), dir, await read($, limit), await $.clock.now(), only, remotes)
  await update($, view, () => next)
  askSoon($, isFresh)
  const had = await read($, tools)
  if (isSearching(had.filters)) {
    const last = await read($, found)
    if (!('error' in next) && last && last.repo !== next.repo) await setFilters($, NO_FILTERS)
    else await search($)
  }
  if (had.open === 'branches' && !('error' in next)) {
    const branches = await listBranches(gitOf($), next.repo)
    await update($, tools, (t) => ({ ...t, branches }))
  }
  const open = await read($, opened)
  if (open?.hash === UNCOMMITTED && open.details) await load($, open)
}

let spinTurn = 0
/** A refresh the person asked for: the icon spins and the bar runs, long enough to be seen. */
async function refreshShown($: EngineInterface): Promise<void> {
  const turn = ++spinTurn
  const started = await $.clock.now()
  await update($, isLoadShown, () => true)
  try { await refresh($, true) } finally {
    $.clock.after(Math.max(1, MIN_SPIN - ((await $.clock.now()) - started)), () => {
      if (turn === spinTurn) void update($, isLoadShown, () => false).catch(() => undefined)
    })
  }
}

async function search($: EngineInterface): Promise<void> {
  const now = await read($, view)
  const { filters } = await read($, tools)
  if (!now || 'error' in now || !isSearching(filters)) return void (await update($, found, () => null))
  const result = await searchCommits(gitOf($), now.repo, now.branch, filters, (await readSettings($)).remotes)
  // Someone may have typed on while git was reading.
  if (JSON.stringify((await read($, tools)).filters) === JSON.stringify(filters)) { await update($, found, () => result); askSoon($) }
}

/** Changes the filters from outside their fields, which are drawn again with the new text. */
async function setFilters($: EngineInterface, filters: Filters): Promise<void> {
  await update($, tools, (t) => ({ ...t, filters, seed: filters, round: t.round + 1 }))
  await search($)
}

/** The repositories to choose from, the chat's own among them. */
async function listRepos($: EngineInterface, repo: string): Promise<Repository[]> {
  const own = await repoRoot(gitOf($), await $.session.cwd())
  const shown = remember(await $.store.get('repos').catch(() => undefined), repo)
  return findRepos({ list: (path) => $.fs.list(path), exists: (path) => $.fs.exists(path) }, [...new Set([repo, ...(own ? [own] : [])])], shown, (await $.env.get('HOME')) ?? null)
}

/** Shows a repository, or the chat's own without one, from the start: nothing opened or searched in the last one stays. */
async function showRepo($: EngineInterface, root: string | null): Promise<void> {
  await update($, pinned, () => root)
  await update($, limit, () => PAGE)
  await update($, opened, () => null)
  await update($, tools, (t) => ({ ...t, open: null, from: null, only: null, filters: NO_FILTERS, seed: NO_FILTERS, round: t.round + 1 }))
  await update($, ask, () => null)
  if (!isBusy) await update($, job, () => null)
  await refresh($)
  const now = await read($, view)
  if (now && !('error' in now)) await $.store.set('repos', remember(await $.store.get('repos').catch(() => undefined), now.repo)).catch(() => undefined)
  $.clock.after(1, () => { void fetchAll($, true).catch(() => undefined) })
  keepUpToDate($)
}

async function openTool($: EngineInterface, name: NonNullable<Tools['open']>): Promise<void> {
  const now = await read($, view)
  const isOpenNow = (await read($, tools)).open === name
  const branches = name === 'branches' && !isOpenNow && now && !('error' in now) ? await (isOnDesktop ? listAllBranches : listBranches)(gitOf($), now.repo) : []
  const repos = name === 'repos' && !isOpenNow && now && !('error' in now) ? await listRepos($, now.repo) : []
  await update($, ask, () => null)
  await update($, tools, (t) => ({ ...t, open: isOpenNow ? null : name, seed: t.filters, round: t.round + 1, branchQuery: '', branches, repos }))
  const { round } = await read($, tools)
  if (name === 'settings') return void (await update($, page, () => 'all' as const))
  if (name === 'pulls' || name === 'runs') return isOpenNow ? undefined : askSoon($)
  if (!isOpenNow) $.clock.after(50, () => { void $.ui.focus({ requestId: PANE, key: `${name === 'search' ? 'query' : name === 'repos' ? 'repo' : 'branch'}:${round}` }).catch(() => undefined) })
}

const FLOATING: readonly Tools['open'][] = ['settings', 'pulls', 'runs', 'branches', 'repos']
/** Writes only when there is something to close: any write draws the pane again and holds up the drawing after it. */
async function closeFloat($: EngineInterface): Promise<void> {
  if (FLOATING.includes((await read($, tools)).open)) await update($, tools, (t) => (FLOATING.includes(t.open) ? { ...t, open: null } : t))
}

/** Leaves the search, opens the commit in the graph and brings it into view. */
async function reveal($: EngineInterface, repo: string, hash: string): Promise<void> {
  const has = async () => {
    const now = await read($, view)
    return now !== null && !('error' in now) && now.commits.some((c) => c.hash === hash)
  }
  if ((await read($, tools)).only) {
    await update($, tools, (t) => ({ ...t, only: null }))
    await refresh($)
  }
  if (!(await has())) {
    const { remotes } = await readSettings($)
    const r = await gitOf($)(['rev-list', '--date-order', '--branches', '--tags', ...(remotes ? ['--remotes'] : []), 'HEAD', `--max-count=${MAX_REVEAL}`, '--'], repo)
    const at = r.out.split('\n').indexOf(hash)
    if (at === -1) {
      const isHere = (await gitOf($)(['cat-file', '-e', `${hash}^{commit}`], repo)).ok
      return void (await $.ui.toast(isHere ? (remotes ? `That commit is more than ${MAX_REVEAL} commits back` : 'That commit may be on a remote branch only, and those are hidden. See Settings.') : 'That commit is not in this clone yet. Fetch to get it.'))
    }
    await update($, limit, (n) => Math.max(n, Math.ceil((at + 1) / PAGE) * PAGE))
  }
  await update($, tools, (t) => ({ ...t, open: null, filters: NO_FILTERS, seed: NO_FILTERS, from: hash }))
  await update($, found, () => null)
  if (!(await has())) await refresh($)
  const now = await read($, opened)
  if (now?.hash !== hash || now.repo !== repo) await toggleCommit($, repo, hash)
  // The desktop app scrolls only part of the way to a far row, so the graph starts near the commit instead.
  $.clock.after(100, () => { void $.ui.scroll({ to: 'start', in: PANE }).catch(() => undefined) })
}

/** Reads the opened commit again, with the diffs shown in it. */
async function load($: EngineInterface, { repo, hash, diffs }: Opened): Promise<void> {
  const details = await loadDetails(gitOf($), repo, hash)
  const files = 'files' in details ? details.files : []
  const again = await Promise.all(diffs.flatMap((d) => {
    const file = files.find((f) => f.path === d.path)
    return file ? [loadDiff(gitOf($), repo, hash, file)] : []
  }))
  await update($, opened, (now) => (now?.hash === hash && now.repo === repo ? { ...now, details, diffs: again } : now))
}

let opening = 0
async function closeCommit($: EngineInterface, repo: string, hash: string): Promise<void> {
  opening++
  await update($, opened, (now) => (now?.hash === hash && now.repo === repo ? null : now))
}

/** Commits never change, so one that was read before opens at once. */
const loaded = new Map<string, Details>()
async function detailsOf($: EngineInterface, repo: string, hash: string): Promise<Details> {
  const key = `${repo} ${hash}`
  const had = loaded.get(key)
  if (had) return had
  const details = await loadDetails(gitOf($), repo, hash)
  if (hash !== UNCOMMITTED && !('error' in details)) {
    loaded.set(key, details)
    if (loaded.size > 50) loaded.delete(loaded.keys().next().value as string)
  }
  return details
}

/** The commit open before stays until the new one can be drawn whole, so the rows below move once. */
async function toggleCommit($: EngineInterface, repo: string, hash: string): Promise<void> {
  const now = await read($, opened)
  if (now?.hash === hash && now.repo === repo) return closeCommit($, repo, hash)
  const turn = ++opening
  const details = await detailsOf($, repo, hash)
  if (turn !== opening) return
  // The field is drawn anew, with what was typed before.
  if (hash === UNCOMMITTED) await update($, draft, (d) => (d.repo === repo ? { ...d, seed: d.text, round: d.round + 1 } : { repo, text: '', seed: '', round: d.round + 1 }))
  await update($, opened, () => ({ repo, hash, details, diffs: [] }))
}

/** One diff at a time: a drawing holds a limited amount of code. */
async function toggleDiff($: EngineInterface, { repo, hash }: Opened, file: FileRow): Promise<void> {
  const now = await read($, opened)
  if (now?.diffs.some((d) => d.path === file.path)) return void (await update($, opened, (o) => o && { ...o, diffs: [] }))
  const diff = await loadDiff(gitOf($), repo, hash, file)
  await update($, opened, (o) => (o?.hash === hash && o.repo === repo ? { ...o, diffs: [diff] } : o))
}

const fullDate = (seconds: number) => {
  const d = new Date(seconds * 1000)
  const two = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}:${two(d.getMinutes())}`
}

/** As the Orca panel writes it: Wed, Dec 30, 2026, 19:32. */
const longDate = (seconds: number) => {
  const d = new Date(seconds * 1000)
  const day = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d.getDay()]
  const month = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][d.getMonth()]
  return `${day}, ${month} ${d.getDate()}, ${d.getFullYear()}, ${fullDate(seconds).slice(-5)}`
}

/** Marks what a git command of Claude's just committed, in the session's repository and the pinned one. */
async function mark($: EngineInterface, since: number): Promise<void> {
  const dirs = new Set([await $.session.cwd(), await read($, pinned)].filter((d): d is string => d !== null))
  const found = (await Promise.all([...dirs].map((d) => commitsSince(gitOf($), d, since)))).flat()
  if (found.length > 0) await update($, mine, (old) => [...new Set([...old, ...found])].slice(-500))
}

export const register: Register = (on) => {
  // The desktop app asks for a drawing on every scroll step, so the rows are kept until something in them changes.
  let kept: { key: string; rows: RenderElement[]; count: number; titleLanes: number; timeWidth: number; authorWidth: number } | null = null
  /** The menu that hangs on something in the list: a commit's other actions, or its checks. */
  let popup: { hash: string; kind: 'more' | 'checks' } | null = null
  let typing = 0
  let isLoading = false

  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: 'gitlines',
      description: 'Show your git branches as lines beside the chat',
      argumentHint: '[folder]'
    })
    // An update in the middle of a refresh would leave it spinning.
    await update($, isLoadShown, () => false)
    // This also runs after an update, and the app closes the pane of a plugin that was gone for a moment.
    $.clock.after(1000, () => { void (async () => { if (await read($, isOpen)) await $.ui.open({ id: PANE, title: 'Git Lines' }) })().catch(() => undefined) })
    return next(e)
  })

  on('command.run', { command: 'gitlines' }, async ($, e) => {
    const typed = e.args.trim()
    if (typed) {
      const home = (await $.env.get('HOME')) ?? '~'
      const dir = typed.replace(/^~(?=\/|$)/, home)
      const root = await repoRoot(gitOf($), dir)
      if (!root) return { text: `${typed} is not in a git repository.` }
      await update($, isOpen, () => true)
      await showRepo($, root)
    } else {
      await update($, isOpen, () => true)
      await showRepo($, null)
    }
    await $.ui.open({ id: PANE, title: 'Git Lines' })
    return { text: 'Git Lines is open.' }
  })

  on('ui.close', { id: PANE }, async ($, e, next) => {
    const result = await next(e)
    await update($, isOpen, () => false)
    return result
  })

  on('tool.call', { tool: 'Bash' }, async ($, e, next) => {
    const isGit = /\bgit\b/.test(e.command)
    const since = Math.floor((await $.clock.now()) / 1000)
    const result = await next(e)
    // On a timer, so Claude never waits for the graph.
    $.clock.after(1, () => {
      void (async () => {
        if (isGit) await mark($, since)
        await refresh($)
      })().catch(() => undefined)
    })
    return result
  })

  on('turn.complete', async ($, e, next) => {
    const result = await next(e)
    $.clock.after(1, () => { void refresh($).catch(() => undefined) })
    return result
  })

  // The other buttons of the toolbar open something else in place of the card.
  on('ui.press', async ($, e, next) => {
    if (e.surface === 'desktop' && popup) { popup = null; $.ui.invalidate('ui.render') }
    if (e.surface === 'desktop' && ['refresh', 'fetch', 'pull', 'push'].includes(e.element)) await closeFloat($)
    return next(e)
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const ui = $.ui.resolve(e)
    const { Box, Code, Input, Link, Select } = ui
    const chosen = await readSettings($)
    applySettings(chosen)
    // The other apps have backgrounds this can't know, so there a theme gives only its line colours.
    const look = e.surface === 'desktop' ? lookOf(chosen) : null
    const Text = !look ? ui.Text : ((p: TextProps) => {
      const { dimColor: _, ...rest } = p
      return ui.Text({ ...rest, color: textColor(look, p) })
    }) as typeof ui.Text
    // The desktop app's own buttons are large, so there each holds a small drawing of its own. Without the
    // hotkey: the app would draw its letter outside the drawing.
    const Button = ((p: ButtonProps & { tool?: Tool | ((p: Paint) => Tool); look?: ButtonLook }) => {
      const { tool: drawn, look: asked, ...rest } = p
      const { label, variant, dimColor, onPress } = rest
      const key = rest.key ?? label
      if (e.surface !== 'desktop' || label === undefined) return ui.Button(rest)
      if (drawn) return <ui.Button key={key} label={label} plain onPress={onPress}><Box>{picture(art((p) => toolSvg(typeof drawn === 'function' ? drawn(p) : drawn, p)), label)}</Box></ui.Button>
      const kind: ButtonLook = variant === 'primary' ? 'filled' : asked ?? (rest.plain && dimColor ? 'quiet' : 'soft')
      const c = buttonColors(look, kind, !dimColor)
      return (
        <ui.Button key={key} label={label} plain onPress={onPress}>
          <Box key={`pill:${key}`} flexDirection="row" gap="xs" alignItems="center" flexShrink={0} height={PILL_ROWS} paddingX="sm" borderStyle="round" borderColor={c.border} backgroundColor={c.fill} hover={{ backgroundColor: c.hover }}>
            <ui.Text size="caption" color={c.text}>{label}</ui.Text>
          </Box>
        </ui.Button>
      )
    }) as (p: ButtonProps & { tool?: Tool | ((p: Paint) => Tool); look?: ButtonLook }) => RenderElement
    const now = await read($, view)
    if (now === null) {
      // An update that changes what is stored leaves an open pane with nothing to draw.
      if (!isLoading) {
        isLoading = true
        $.clock.after(1, () => {
          void (async () => { await update($, isOpen, () => true); await refresh($) })().catch(() => undefined).finally(() => { isLoading = false })
        })
      }
      return <Text dimColor>Loading…</Text>
    }
    if ('error' in now) {
      return (
        <Box flexDirection="column">
          <Text>{now.error}</Text>
          <Text dimColor>Open one with /gitlines and its folder.</Text>
        </Box>
      )
    }

    // An update of the plugin keeps the drawn graph but not what GitHub said.
    if (askedFor !== now.repo) {
      $.clock.after(1, () => {
        // Set here and not while drawing: a timer from a drawing that is thrown away may never run.
        if (askedFor === now.repo) return
        askedFor = now.repo
        keepUpToDate($)
        void (async () => { await update($, isOpen, () => true); await askGithub($) })().catch(() => { askedFor = '' })
      })
    }
    const shut = await read($, closed)
    const made = new Set(await read($, mine))
    const open = await read($, opened)
    const tool = await read($, tools)
    const isFiltered = isSearching(tool.filters)
    const results = isFiltered ? await read($, found) : null
    const stored = await read($, hub)
    const github = stored?.repo === now.repo && chosen.ci !== 'off' ? stored : null
    const listed = !isFiltered ? now.commits : results && 'commits' in results ? results.commits : []
    const columns = e.props.bodyColumns - (look ? 2 : 0)
    // The terminal's element table lists Svg too, but nothing is drawn for it there.
    const isText = e.surface === 'terminal'
    const madeHere = now.commits.filter((c) => made.has(c.hash)).length

    const label = (l: Label, color: string) =>
      l.kind === 'current' ? <Text bold inverse color={color}>{` ${l.text} `}</Text>
        : l.kind === 'branch' ? <Text bold color={color}>{l.text}</Text>
          : <Text dimColor>{l.kind === 'tag' ? `#${l.text}` : l.text}</Text>

    const isPill = e.surface === 'desktop'
    if (isPill) isOnDesktop = true
    const isMonoColors = chosen.colors === 'mono'
    const paintOf = (tone: Tone): Paint => {
      const isLight = tone === 'light'
      const { text, muted, card, accent } = lookIn(chosen.theme, tone)
      return { isLight, strong: text, muted, card, link: isMonoColors ? text : accent, accent: !isMonoColors ? null : isLight ? { fill: '#26272a', text: '#ffffff' } : { fill: '#e4e5e8', text: '#141517' } }
    }
    const tone = fixedTone(chosen)
    const paint = paintOf(tone ?? 'dark')
    /** A picture for the pane's mode, or for both. Colours have to be read inside `make`, which runs once for each. */
    const art = (make: (p: Paint) => Picture): Picture => {
      if (tone) return make(paint)
      const dark = make(paint)
      setLook(chosen, 'light')
      const light = make(paintOf('light'))
      setLook(chosen, 'dark')
      return eitherMode(dark, light)
    }
    const picture = (p: { source: string; width: number; height: number }, alt: string) => 'Svg' in ui
      ? <Box flexShrink={0} height={p.height / ROW_PX}><ui.Svg source={p.source} alt={alt} width={p.width} height={p.height} /></Box> : <Text>{alt}</Text>
    const isWide = columns >= WIDE_FROM
    const isNarrow = columns < AUTHOR_FROM
    const isTight = columns < TIGHT_BELOW
    const pillArt = (kind: PillKind, text: string, color: (p: Paint) => string) => art((p) => pillSvg(kind, text, color(p), p, isNarrow ? 190 : 220))
    const pill = (kind: PillKind, text: string, color: (p: Paint) => string, alt = text) => picture(pillArt(kind, text, color), alt)
    const labelArt = (l: Label, color: () => string) => {
      const kind = l.kind === 'tag' || l.kind === 'remote' || l.kind === 'current' ? l.kind : 'branch'
      // Beside its local branch a remote one says nothing new, so only its icon stays.
      const isRepeat = l.kind === 'remote' && l.text !== l.name
      return pillArt(kind, isRepeat && !isWide ? '' : !isNarrow || l.kind === 'tag' ? l.name : shortName(l.name, l.kind === 'remote'), color)
    }
    const pullColor = (p: Pull, by: Paint = paint) => !isMonoColors ? PULL_COLOR[p.state] : p.state === 'draft' || p.state === 'open' ? by.muted : by.strong
    const mark = (state: CheckState) => isMonoColors && state !== 'pending' ? <Text dimColor={state !== 'failure' || undefined} weight={state === 'failure' ? 'bold' : undefined}>{CHECK_GLYPH[state]}</Text> : <Text color={CHECK_COLOR[state]} dimColor={state === 'success' || state === 'skipped' || undefined}>{CHECK_GLYPH[state]}</Text>

    // Only the desktop app is known to follow the mode inside a picture.
    const graphArt = (make: () => string, lanes: number, height = ROW_H): string =>
      isPill ? art(() => ({ source: make(), width: graphWidth(lanes), height })).source : make()
    const gutter = (row: Row, lanes: number) => !isText && 'Svg' in ui
      ? <Box flexShrink={0} height={ROW_H / ROW_PX}><ui.Svg source={graphArt(() => svgGutter(row, lanes), lanes)} alt="" width={graphWidth(lanes)} height={ROW_H} /></Box>
      : <Box flexShrink={0}><Text>{textGutter(row, lanes).map((r) => <Text color={r.color}>{r.text}</Text>)}</Text></Box>

    // VS Code and phones draw a button that holds a Box as its bare label, so there it holds the text alone.
    const isCard = isText || e.surface === 'desktop'
    /**
     * An unseen button over a whole row. The app draws a fill and a focus ring on each button, which made the text in it look
     * like one: over the row the fill is the row's highlight, and the ring and round corners fall outside what is shown.
     */
    const cover = (key: string, label: string, onPress: () => void) => (
      <Box position="absolute" top={0} left={0} right={0} height={ROW_H / ROW_PX} overflow="hidden">
        <Box position="absolute" top={-RING / ROW_PX} left={-RING / CELL_PX}>
          <ui.Button key={key} label={label} plain onPress={onPress}><Box>{picture(clearSvg(Math.ceil(columns * CELL_PX) + 80, ROW_H + 2 * RING), '')}</Box></ui.Button>
        </Box>
      </Box>
    )
    const names = isPill && tool.open === 'search' ? suggestAuthors(now.commits, tool.filters.author) : []
    /** A menu hangs in the list. What comes after it may then not be placed itself, or it would lie over the menu. */
    const isAnchored = isPill && (popup !== null || names.length > 0)
    const pressable = (key: string, content: RenderElement, onPress: () => void, label = key.slice(key.indexOf(':') + 1)) => isAnchored ? <Box flexGrow={1} flexShrink={1} minWidth={0} minHeight={ROW_H / ROW_PX} flexDirection="column" justifyContent="center">{content}</Box> : isPill ? (
      <Box flexGrow={1} flexShrink={1} minWidth={0} position="relative" minHeight={ROW_H / ROW_PX} flexDirection="column" justifyContent="center">{content}{cover(key, label, onPress)}</Box>
    ) : (
      <Box flexGrow={1} flexShrink={1} minWidth={0}>
        <ui.Button key={key} plain onPress={onPress}>{isCard ? <Box>{content}</Box> : content}</ui.Button>
      </Box>
    )

    const lastJob = await read($, job)
    const isRunning = lastJob?.repo === now.repo && lastJob.state === 'running'
    const waiting = await read($, ask)
    const asking = waiting?.repo === now.repo && !isRunning ? waiting : null
    const writing = await read($, draft)
    type Field = { key: string; label: string } & (
      { kind: 'text'; short: string; hint: string; value?: string; onInput: (text: string) => void; onSubmit: (text: string) => void } |
      { kind: 'pick'; short: string; value: string; options: [string, string][]; onPick: (value: string) => void } |
      { kind: 'tick'; isOn: boolean; onPress: () => void })
    /** What a question lets you choose. The command below follows each change. */
    const fieldsOf = (a: Ask, run: (shown: Ask) => void): Field[] => {
      const change = (next: Ask) => { void update($, ask, () => next) }
      if (a.kind === 'pull') return [{ kind: 'pick', key: 'pull-mode', label: 'How', short: 'How', value: a.mode, options: Object.entries(PULL_MODES), onPick: (mode) => change({ ...a, mode: mode as typeof a.mode }) }]
      if (a.kind === 'push') return [
        ...(now.remotes.length > 1 ? [{ kind: 'pick', key: 'push-remote', label: 'Remote', short: 'Remote', value: a.remote, options: now.remotes.map((r) => [r, r]), onPick: (remote) => change({ ...a, remote, setUpstream: now.upstream !== `${remote}/${a.branch}` }) } as Field] : []),
        { kind: 'tick', key: 'push-upstream', label: 'Set as upstream (-u)', isOn: a.setUpstream, onPress: () => change({ ...a, setUpstream: !a.setUpstream }) },
        ...(isGuarded(a.branch) ? [] : [{ kind: 'tick', key: 'push-force', label: 'Force with lease (only if nobody else pushed)', isOn: a.force, onPress: () => change({ ...a, force: !a.force }) } as Field])
      ]
      if (a.kind === 'discardAll') return a.untracked > 0 && a.tracked > 0 ? [{ kind: 'tick', key: 'discard-clean', label: `Also delete the ${countFiles(a.untracked)} git does not know yet`, isOn: a.clean, onPress: () => change({ ...a, clean: !a.clean }) }] : []
      if (a.kind !== 'act') return []
      const { act } = a
      const to = (next: Act): Ask => ({ kind: 'act', repo: a.repo, branch: a.branch, act: next, at: a.at, ...(a.seen === undefined ? {} : { seen: a.seen }) })
      const set = (next: Act) => { void update($, ask, (had) => (had?.kind === 'act' ? to(next) : had)) }
      const tick = (key: string, isOn: boolean, label: string, next: Act) => out.push({ kind: 'tick', key, label, isOn, onPress: () => set(next) })
      const out: Field[] = []
      if (nameOf(act) !== null) out.push({ kind: 'text', key: 'act-name', label: act.kind === 'renameBranch' ? 'New name' : act.kind === 'stashBranch' ? 'Branch name' : act.kind === 'createTag' ? 'Name' : '', short: 'Name',
        hint: act.kind === 'createTag' ? 'v1.2.0' : 'feature/my-change', ...(act.kind === 'renameBranch' ? { value: act.from } : {}), onInput: (text) => set(withName(act, text.trim())), onSubmit: (text) => run(to(withName(act, text.trim()))) })
      if (act.kind === 'createTag' || act.kind === 'stash') out.push({ kind: 'text', key: 'act-message', label: act.kind === 'stash' ? 'Message (optional)' : 'Message (optional, makes an annotated tag)', short: 'Message',
        hint: isPill ? (act.kind === 'stash' ? 'wip: …' : '') : 'Message (optional)', onInput: (message) => set({ ...act, message }), onSubmit: (message) => run(to({ ...act, message })) })
      if (act.kind === 'reset') out.push({ kind: 'pick', key: 'act-mode', label: 'Mode', short: 'Mode', value: act.mode, options: Object.entries(RESET_MODES), onPick: (mode) => set({ ...act, mode: mode as typeof act.mode }) })
      if (act.kind === 'createBranch') tick('act-checkout', act.checkout, 'Check it out', { ...act, checkout: !act.checkout })
      if (act.kind === 'merge') tick('act-no-ff', act.noFastForward, 'Always create a merge commit (--no-ff)', { ...act, noFastForward: !act.noFastForward })
      if (act.kind === 'stash' && now.untracked > 0 && now.untracked < now.uncommitted) tick('act-untracked', act.untracked, 'Include files git does not know yet', { ...act, untracked: !act.untracked })
      if (act.kind === 'stashApply') tick('act-index', act.index, 'Bring staged files back as staged (--index)', { ...act, index: !act.index })
      if (act.kind === 'deleteBranch') tick('act-force', act.force, 'Force (delete even if not merged)', { ...act, force: !act.force })
      if ((act.kind === 'deleteBranch' || act.kind === 'deleteTag') && act.remote) tick('act-remote', act.isRemoteToo, `Also delete it on ${act.remote}`, { ...act, isRemoteToo: !act.isRemoteToo })
      return out
    }
    const drawField = (f: Field): RenderElement => f.kind === 'tick' ? <Button key={f.key} label={`${f.isOn ? '☑' : '☐'} ${f.label}`} look="quiet" plain onPress={f.onPress} />
      : f.kind === 'pick' ? <Select key={f.key} label={isText ? f.short : undefined} value={f.value} options={f.options.map(([value, label]) => ({ value, label }))} onSelect={f.onPick} />
        : <Input key={f.key} label={isText ? f.short : undefined} placeholder={f.hint} value={f.value} submitLabel="↵" onInput={f.onInput} onSubmit={f.onSubmit} />
    /** A button of the open commit, as in the Orca panel: an icon and its word. */
    const actionButton = (key: string, label: string, isHarmful: boolean, onPress: NonNullable<ButtonProps['onPress']>) => {
      const [icon, text] = ACTION_ART[label] ?? [null]
      return <ui.Button key={key} label={label} plain onPress={onPress}><Box>{picture(art((p) => actionSvg(text ?? label, icon, isHarmful, p)), label)}</Box></ui.Button>
    }
    const offerButtons = (name: string, list: Offer[], at: string) => [...list].sort((a, b) => placeOf(a) - placeOf(b))
      .map((x) => actionButton(`act:${name}:${x.label}`, x.label, isActHarmful(x.act) || HARMFUL.includes(x.label), (press) => askAct($, now.repo, at, x.act, press.surface)))
    const offerRow = (name: string, list: Offer[], at: string, hasName = true) => isPill ? (
      <Box flexDirection="column" gap={0.2} paddingBottom={0.35}>
        {hasName && <Text dimColor size="caption" wrap="truncate-end">{name}</Text>}
        <Box flexDirection="row" flexWrap="wrap" columnGap={0.5} rowGap={0.3} alignItems="center">
          {offerButtons(name, list, at)}
        </Box>
      </Box>
    ) : (
      <Box flexDirection="row" flexWrap="wrap" columnGap={1} rowGap={0} alignItems="center">
        {name && <Text dimColor>{shortenBranch(name, 32)}</Text>}
        {list.map((x) => <Button key={`act:${name}:${x.label}`} label={x.label} look="soft" plain dimColor={isActHarmful(x.act) || undefined} onPress={(press) => askAct($, now.repo, at, x.act, press.surface)} />)}
      </Box>
    )
    const isAskHarmful = (a: Ask) => a.kind === 'discard' || a.kind === 'discardAll' || a.kind === 'commit' || (a.kind === 'push' && a.force) || (a.kind === 'act' && isActHarmful(a.act))
    const runSoon = (shown: Ask) => { $.clock.after(1, () => { void runAsk($, shown).catch(() => undefined) }) }
    const drawAsk = (a: Ask) => {
      const { text, warnings } = explain(a, now)
      const verb = a.kind === 'commit' ? 'Commit anyway' : a.kind === 'push' && a.force ? 'Force push' : a.kind === 'discardAll' ? 'Discard all' : a.kind === 'act' && a.act.kind === 'reset' && a.act.mode === 'hard' ? 'Reset and lose changes' : titleOf(a)
      return (
        <Box flexDirection="column" gap={isText ? 0 : 'sm'} paddingY={isText ? 0 : 1}>
          <Text><Text bold>{titleOf(a)}</Text> {text}</Text>
          {fieldsOf(a, runSoon).map(drawField)}
          {a.kind === 'act' && a.problem && <Text color="error">{a.problem}</Text>}
          {warnings.map((w) => <Text color={isAskHarmful(a) ? 'error' : 'warning'}>{w}</Text>)}
          <Text mono>{shownCommand(a)}</Text>
          <Box flexDirection="row" gap={1}>
            <Button key="ask-run" label={verb} variant="primary" onPress={(press) => { runSoon(a); keepFocus($, press.surface, a.kind === 'act' && nameOf(a.act) !== null ? 'ask-run' : 'refresh') }} />
            <Button key="ask-cancel" label="Cancel" onPress={async (press) => { await update($, ask, () => null); keepFocus($, press.surface) }} />
          </Box>
        </Box>
      )
    }
    const room = Math.floor(columns * CELL_PX)
    /** A card over the rest. Every row has a set height, so the picture behind them fits. */
    const cardOver = (width: number, rows: readonly { px: number; content: RenderElement }[], place: BoxProps, padX = 12, padY = 8) => {
      const height = rows.reduce((sum, x) => sum + x.px, 0) + padY * 2 + 2
      const element = (
        <Box position="absolute" {...place} width={width / CELL_PX} height={height / ROW_PX}>
          <Box position="absolute" top={-4 / ROW_PX} left={-12 / CELL_PX}>{picture(art((p) => cardSvg(width, height, p)), '')}</Box>
          <Box position="absolute" top={0} left={0} flexDirection="column" width={width / CELL_PX} height={height / ROW_PX} paddingX={padX / CELL_PX}><Box height={padY / ROW_PX} flexShrink={0} />{rows.map((x) => x.content)}</Box>
        </Box>
      )
      return { element, height }
    }
    type MenuRow = Item & { key: string; url?: string; onPress?: () => unknown } | null
    const drawMenuOf = (items: readonly MenuRow[], isPick: boolean, max: number, place: BoxProps, min?: number, above: { px: number; content: RenderElement }[] = []) => {
      const width = menuWidth(items.flatMap((x) => (x ? [x.text] : [])), isPick, max, min)
      return cardOver(width, [...above, ...items.map((x) => {
        if (!x) return { px: SEP_H, content: picture(art((p) => sepSvg(width - 10, p)), '') }
        const drawn = picture(art((p) => itemSvg(x, width - 10, isPick, p)), x.text)
        return { px: ITEM_H, content: x.url ? <Box key={`link:${x.key}`} height={ITEM_H / ROW_PX} paddingX={10 / CELL_PX} flexDirection="column" justifyContent="center"><Text size="footnote" wrap="truncate-end"><Link href={x.url}><Text color="text" size="footnote">{x.text}</Text></Link></Text></Box>
          : x.isLocked || !x.onPress ? drawn : <ui.Button key={x.key} label={x.text} plain onPress={() => { void x.onPress?.() }}><Box>{drawn}</Box></ui.Button> }
      })], place, 5, 4)
    }
    const showOnly = async (name: string | null) => {
      await closeFloat($)
      if (tool.only === name) return
      await update($, tools, (t) => ({ ...t, only: name, from: null }))
      await refresh($)
    }
    /** A commit's right-click menu in the panel. A pane hears no right click, so it hangs under a button. */
    const drawMore = (commit: Commit, names: Label[]) => drawMenuOf(menuOf(commit, names, now).map((x): MenuRow => x && {
      key: `menu:${x.label}`, text: x.label, isHarmful: x.isHarmful, isLocked: x.isLocked,
      onPress: async () => {
        const { does } = x
        if ('only' in does) return showOnly(does.only)
        if ('act' in does) return does.act.kind === 'checkoutRef' ? void $.clock.after(1, () => { void switchTo($, now.repo, now.branch, commit.hash, does.act).catch(() => undefined) }) : askAct($, now.repo, commit.hash, does.act, 'desktop')
        const r = await $.ui.copy({ text: does.copy, surface: 'desktop' })
        await $.ui.toast(r.isCopied ? 'Copied' : 'That could not be copied')
      }
    }), false, Math.min(420, room - 40), { top: 28 / ROW_PX, right: 0 }).element

    const facts = (i: Info): [string, string][] => [
      ['Author', `${i.author} <${i.authorEmail}>`],
      ['Date', fullDate(i.authorDate)],
      ...(i.committer !== i.author || i.committerEmail !== i.authorEmail ? [['Committer', `${i.committer} <${i.committerEmail}>`] as [string, string]] : []),
      ...(Math.abs(i.commitDate - i.authorDate) > 60 ? [['Committed', fullDate(i.commitDate)] as [string, string]] : [])
    ]

    const drawOpened = (o: Opened, commit: Commit, row: Row, lanes: number, names: Label[], stash?: Stash): RenderElement[] => {
      // Beside something taller than a row the lines are drawn long and cut off at its end.
      const blank = () => isPill ? <Box height={8 / ROW_PX} /> : line(<Text> </Text>)
      const tall = (content: RenderElement) => isPill ? content : isText || !('Svg' in ui) ? line(content) : (
        <Box flexDirection="row" gap={1} alignItems="stretch">
          <Box flexShrink={0} position="relative" overflow="hidden">
            <Box height={ROW_H / ROW_PX}><ui.Svg source={svgGutter(NO_LINES, lanes)} alt="" width={graphWidth(lanes)} height={ROW_H} /></Box>
            <Box position="absolute" top={0} left={0}><ui.Svg source={graphArt(() => svgGutter(row, lanes, TALL), lanes, TALL)} alt="" width={graphWidth(lanes)} height={TALL} /></Box>
          </Box>
          <Box flexGrow={1} flexShrink={1} minWidth={0} paddingLeft={1}>{content}</Box>
        </Box>
      )
      const line = (content: RenderElement) => isPill ? content : (
        <Box flexDirection="row" gap={1} alignItems="center">
          {gutter(row, lanes)}
          <Box flexGrow={1} flexShrink={1} minWidth={0} paddingLeft={1}>{content}</Box>
        </Box>
      )
      // The apps draw a proportional font, which fits more letters than the columns they report.
      const room = Math.floor((columns - lanes * 2 - 4) * (isText ? 1 : 1.2))
      const d = o.details
      if (d === null) return [line(<Text dimColor>Loading…</Text>)]
      if ('error' in d) return [line(<Text color="error">{d.error}</Text>)]
      const out: RenderElement[] = []
      const title = (text: string) => (
        <Box flexDirection="row" paddingRight={3}><Text bold>{text}</Text></Box>
      )
      const spacer = (px: number) => <Box height={px / ROW_PX} />
      if (isPill) out.push(spacer(4))
      if (d.info && isPill) {
        const { info } = d
        const lines = info.body.split('\n')
        const link = (text: string) => picture(art((p) => linkSvg(text, p)), text)
        const fact = (name: string, value: RenderElement, isOneLine = true) => (
          <Box flexDirection="row" alignItems={isOneLine ? 'center' : 'flex-start'} columnGap={1} height={isOneLine ? 19 / ROW_PX : undefined}>
            <Box flexShrink={0} width={7}><Text size="footnote" dimColor>{name}</Text></Box>
            <Box flexGrow={1} flexShrink={1} minWidth={0}>{value}</Box>
          </Box>
        )
        const person = (name: string, email: string) => <Text size="footnote" wrap="truncate-end">{name} <Text size="footnote" dimColor>{`<${email}>`}</Text></Text>
        const date = (seconds: number) => <Text size="footnote" wrap="truncate-end">{longDate(seconds)}<Text size="footnote" dimColor>{` · ${relativeTime(seconds, now.loadedAt)}`}</Text></Text>
        out.push(title(lines[0] || '(no message)'), spacer(4))
        out.push(fact('Commit', (
          <Box flexDirection="row" gap={1} alignItems="center">
            <ui.Button key="copy" label="Copy hash" plain onPress={async (press) => {
              const r = await $.ui.copy({ text: info.hash, surface: press.surface })
              await $.ui.toast(r.isCopied ? 'Hash copied' : 'The hash could not be copied')
            }}><Box>{link(info.hash)}</Box></ui.Button>
            {isFiltered && <Button key="reveal" label="Show in graph" plain dimColor onPress={() => reveal($, o.repo, info.hash)} />}
          </Box>
        )))
        out.push(fact(info.parents.length > 1 ? 'Parents' : 'Parent', info.parents.length === 0 ? <Text size="footnote">none (first commit)</Text> : (
          <Box flexDirection="row" flexWrap="wrap" columnGap={1}>
            {info.parents.map((p) => <Text size="footnote">{p.slice(0, 7)}</Text>)}
          </Box>
        )))
        out.push(fact('Author', person(info.author, info.authorEmail)))
        out.push(fact('Date', date(info.authorDate)))
        if (info.committer !== info.author || info.committerEmail !== info.authorEmail) out.push(fact('Committer', person(info.committer, info.committerEmail)))
        if (Math.abs(info.commitDate - info.authorDate) > 60) out.push(fact('Committed', date(info.commitDate)))
        if (names.length > 0) out.push(fact('Branches', (
          <Box flexDirection="row" flexWrap="wrap" columnGap={0.7} rowGap={0.2}>
            {names.map((l) => picture(art((p) => refSvg(l.name, l.kind === 'remote' || l.kind === 'tag' ? l.kind : 'branch', p)), l.name))}
          </Box>
        ), false))
        const body = lines.slice(1).join('\n').trim()
        if (body) {
          const shown = body.split('\n')
          out.push(spacer(5), (
            <Box flexDirection="row" alignItems="stretch">
              <Box flexShrink={0} width={2 / CELL_PX} backgroundColor="#80808059" />
              <Box flexDirection="column" flexGrow={1} flexShrink={1} minWidth={0} paddingLeft={1.2}>
                {shown.slice(0, MAX_BODY).map((text) => <Text>{text || ' '}</Text>)}
                {shown.length > MAX_BODY && <Text dimColor>{`${shown.length - MAX_BODY} more lines`}</Text>}
              </Box>
            </Box>
          ))
        }
        out.push(spacer(6))
      } else if (d.info) {
        const { info } = d
        const body = wrapLines(info.body, Math.max(20, room))
        for (const text of body.slice(0, MAX_BODY)) out.push(line(<Text wrap="truncate-end">{text || ' '}</Text>))
        if (body.length > MAX_BODY) out.push(line(<Text dimColor>{`${body.length - MAX_BODY} more lines`}</Text>))
        out.push(blank())
        out.push(line(
          <Box flexDirection="row" gap={1}>
            <Text dimColor>Commit</Text><Text>{info.hash.slice(0, 10)}</Text>
            <Button key="copy" label="Copy hash" hotkey="y" plain dimColor onPress={async (press) => {
              const r = await $.ui.copy({ text: info.hash, surface: press.surface })
              await $.ui.toast(r.isCopied ? 'Hash copied' : 'The hash could not be copied')
            }} />
            {isFiltered && <Button key="reveal" label="Show in graph" hotkey="g" plain dimColor onPress={() => reveal($, o.repo, info.hash)} />}
          </Box>
        ))
        for (const [name, value] of facts(info)) out.push(line(<Text wrap="truncate-end"><Text dimColor>{name}</Text> {value}</Text>))
        out.push(line(
          <Box flexDirection="row" gap={1}>
            <Text dimColor>{info.parents.length > 1 ? 'Parents' : 'Parent'}</Text>
            {info.parents.length === 0 && <Text>none (first commit)</Text>}
            {info.parents.map((p) => <Text>{p.slice(0, 7)}</Text>)}
          </Box>
        ))
        out.push(blank())
      }
      if (d.info) {
        const groups = stash ? [{ name: stash.ref, list: stashOffers(stash) }] : offers(commit, names, now)
        if (isPill && stash) for (const g of groups) out.push(offerRow(g.name, g.list, commit.hash, false))
        else if (isPill) {
          const { branch, main } = cardOffers(groups, now.branch)
          const isMore = popup?.kind === 'more' && popup.hash === commit.hash
          out.push(
            <Box flexDirection="row" flexWrap="wrap" columnGap={0.5} rowGap={0.3} paddingBottom={0.35}>
              {branch && actionButton('checkout', 'Check out', false, () => { $.clock.after(1, () => { void switchTo($, now.repo, now.branch, commit.hash, branch).catch(() => undefined) }) })}
              {offerButtons(main.name, main.list, commit.hash)}
              <Box position="relative" flexShrink={0}>
                {actionButton('more', 'More', false, () => { popup = isMore ? null : { hash: commit.hash, kind: 'more' }; $.ui.invalidate('ui.render') })}
                {isMore && drawMore(commit, names)}
              </Box>
            </Box>
          )
        }
        else for (const g of groups) out.push(tall(offerRow(g.name, g.list, commit.hash)))
        if (!isPill && asking?.kind === 'act' && asking.at === commit.hash) out.push(tall(drawAsk(asking)))
        const landed = github ? /^PR #(\d+)$/.exec(landedInfo(commit, true)?.badge ?? '')?.[1] : undefined
        const pulls = pullsAt(github?.pulls ?? null, commit.hash)
        if (github && landed && !pulls.some((p) => String(p.number) === landed)) out.push(line(<Text wrap="truncate-end"><Text dimColor>Pull request</Text> <Link href={`https://github.com/${github.slug}/pull/${landed}`}><Text color="text">{`#${landed}`}</Text></Link></Text>))
        for (const p of pulls) out.push(line(
          <Text wrap="truncate-end"><Text dimColor>Pull request</Text> {p.url ? <Link href={p.url}><Text color="text">{`#${p.number} ${p.title}`}</Text></Link> : `#${p.number} ${p.title}`} <Text color={isMonoColors ? undefined : pullColor(p)}>{PULL_WORD[p.state]}</Text></Text>
        ))
        const checks = github && rowChecks(commit, github.checks)
        if (checks) {
          out.push(blank())
          out.push(line(<Text wrap="truncate-end"><Text bold>Checks</Text> <Text dimColor>{checkSummary(checks)}</Text></Text>))
          for (const c of checks.checks.slice(0, MAX_CHECK_ROWS)) out.push(line(<Text wrap="truncate-end">{mark(c.state)} {c.url ? <Link href={c.url}><Text color="text">{c.name}</Text></Link> : c.name}</Text>))
          if (checks.checks.length > MAX_CHECK_ROWS) out.push(line(<Text dimColor>{`${checks.checks.length - MAX_CHECK_ROWS} more checks`}</Text>))
        }
        out.push(blank())
      }
      const isUncommitted = d.info === null
      if (isUncommitted && isPill) out.push(title('Uncommitted changes'))
      if (isUncommitted && d.files.length > 0) {
        const staged = d.files.filter((f) => f.staged).length
        const unstaged = d.files.filter((f) => f.unstaged).length
        const seen = fingerprint(d.files)
        const notes = [isGuarded(now.branch) && `${now.branch} is a protected branch`, !now.branch && 'You are not on a branch: this commit is easy to lose'].filter((n) => n !== false)
        out.push(tall(
          <Input key={`message:${writing.round}`} label={isText ? 'Message' : undefined} rows={2} placeholder={now.branch ? `Commit message for ${shorten(now.branch, 40)}` : 'Commit message'} value={writing.seed}
            submitLabel={`Commit ${staged ? `${staged} staged` : d.files.length === 1 ? '1 file' : `all ${d.files.length} files`}`}
            onInput={(text) => update($, draft, (w) => ({ ...w, repo: o.repo, text }))}
            onSubmit={(text, e) => { $.clock.after(1, () => { void sendCommit($, o.repo, text, seen).then(async () => { if (await read($, ask)) keepFocus($, e.surface, 'ask-cancel'); else keepFocus($, e.surface) }).catch(() => undefined) }) }} />
        ))
        for (const n of notes) out.push(line(<Text color="warning">{n}</Text>))
        out.push(line(<Text dimColor>{staged === 0 ? 'Nothing is staged, so everything goes in (git add -A).' : unstaged > 0 ? `${countFiles(unstaged)} with changes that are not staged, left out.` : 'All changes are staged.'}</Text>))
        if (asking?.kind === 'commit') out.push(tall(drawAsk(asking)))
        out.push(blank())
      }
      const added = d.files.reduce((n, f) => n + (f.additions ?? 0), 0)
      const removed = d.files.reduce((n, f) => n + (f.deletions ?? 0), 0)
      if (isPill) {
        const half = (text: 'Tree' | 'List', value: 'tree' | 'list') => (
          <ui.Button key={`files:${value}`} label={text} plain onPress={() => changeSetting($, { files: value })}><Box>{picture(art((p) => segmentSvg(text, chosen.files === value, p)), text)}</Box></ui.Button>
        )
        out.push(
          <Box flexDirection="row" alignItems="center" gap={1} height={26 / ROW_PX}>
            <Box flexShrink={0}><Text size="footnote">{`${countFiles(d.files.length)} changed`}</Text></Box>
            {added > 0 && <Box flexShrink={0}><Text size="footnote" color={GREEN}>+{added}</Text></Box>}
            {removed > 0 && <Box flexShrink={0}><Text size="footnote" color={RED}>−{removed}</Text></Box>}
            <Box flexGrow={1} flexShrink={1} minWidth={0}><Text size="caption" dimColor wrap="truncate-end">{isNarrow ? ' ' : 'click a file for its diff'}</Text></Box>
            <Box flexDirection="row" flexShrink={0} gap={0}>{half('Tree', 'tree')}{half('List', 'list')}</Box>
          </Box>
        )
      } else out.push(line(<Text><Text bold>{`${d.files.length} ${d.files.length === 1 ? 'file' : 'files'}`}</Text> <Text color="success">+{added}</Text> <Text color="error">−{removed}</Text></Text>))
      if (isPill && isUncommitted && d.files.length > 0) out.push(
        <Box flexDirection="row" flexWrap="wrap" columnGap={0.5} rowGap={0.3}>
          {actionButton('stash', 'Stash', false, (press) => askAct($, o.repo, UNCOMMITTED, { kind: 'stash', message: '', untracked: true }, press.surface))}
          {actionButton('discard-all', 'Discard all', true, async (press) => { await askDiscard($, o.repo, null); keepFocus($, press.surface, 'ask-cancel') })}
          {now.untracked > 0 && now.untracked < now.uncommitted && actionButton('clean', 'Delete new files', true, (press) => askAct($, o.repo, UNCOMMITTED, { kind: 'clean' }, press.surface))}
        </Box>
      )
      else if (isUncommitted && d.files.length > 0) out.push(line(
        <Box flexDirection="row" flexWrap="wrap" columnGap={1} rowGap={0}>
          <Button key="stash" label="Stash" look="soft" plain dimColor onPress={(press) => askAct($, o.repo, UNCOMMITTED, { kind: 'stash', message: '', untracked: true }, press.surface)} />
          <Button key="discard-all" label="Discard all" look="soft" plain dimColor onPress={async (press) => { await askDiscard($, o.repo, null); keepFocus($, press.surface, 'ask-cancel') }} />
          {now.untracked > 0 && now.untracked < now.uncommitted && <Button key="clean" label="Delete new files" look="soft" plain dimColor onPress={(press) => askAct($, o.repo, UNCOMMITTED, { kind: 'clean' }, press.surface)} />}
        </Box>
      ))
      if (!isPill && isUncommitted && asking?.kind === 'act' && asking.at === UNCOMMITTED) out.push(tall(drawAsk(asking)))
      if (!isPill && asking?.kind === 'discardAll') out.push(tall(drawAsk(asking)))
      // Words where there is room, signs where there is not.
      const isRoomy = columns >= ROOMY_FROM
      const tools = (f: FileRow) => !isUncommitted ? [] : [
        ...(f.unstaged ? [<Button key={`stage:${f.path}`} label={isRoomy ? 'Stage' : '+'} plain dimColor onPress={async (press) => { await stage($, o.repo, f, true); keepFocus($, press.surface, `unstage:${f.path}`) }} />] : []),
        ...(f.staged ? [<Button key={`unstage:${f.path}`} label={isRoomy ? 'Unstage' : '−'} plain dimColor onPress={async (press) => { await stage($, o.repo, f, false); keepFocus($, press.surface, `stage:${f.path}`) }} />] : []),
        <Button key={`discard:${f.path}`} label={isRoomy ? 'Discard' : '✕'} plain dimColor onPress={async (press) => { await askDiscard($, o.repo, f.path); keepFocus($, press.surface, 'ask-cancel') }} />
      ]
      const drawFile = (file: FileRow, depth: number) => {
        const diff = o.diffs.find((x) => x.path === file.path)
        const color = file.status === 'A' || file.status === 'U' ? 'success' : file.status === 'D' ? 'error' : 'warning'
        const name = file.path.split('/').pop() as string
        const dot = name.lastIndexOf('.')
        const stat = (n: number | null, sign: string, tint: string) => (
          <Box flexShrink={0} width={34 / CELL_PX} flexDirection="row" justifyContent="flex-end"><Text size="caption" color={tint}>{n ? `${sign}${n}` : ' '}</Text></Box>
        )
        const stats = <Box flexDirection="row" flexShrink={0} gap={0.5}>{stat(file.additions, '+', GREEN)}{stat(file.deletions, '−', RED)}</Box>
        const row = isPill ? pressable(`file:${file.path}`, (
          <Box flexDirection="row" alignItems="center" gap={0.9} minWidth={0} height={26 / ROW_PX} paddingX={isUncommitted ? 0 : 0.6}>
            {picture(art((p) => statusSvg(file.status, p)), file.status)}
            <Box flexGrow={1} flexShrink={1} minWidth={0}>
              <Text wrap="truncate-end">{dot > 0 ? name.slice(0, dot) : name}{dot > 0 && <Text dimColor>{name.slice(dot)}</Text>}{chosen.files === 'list' && name !== file.path && <Text dimColor>{`  ${file.path.slice(0, -name.length)}`}</Text>}</Text>
            </Box>
            {!isUncommitted && stats}
          </Box>
        ), () => toggleDiff($, o, file)) : pressable(`file:${file.path}`, (
          <Text wrap="truncate-end">
            {diff ? '▾' : '▸'} <Text color={color}>{file.status}</Text> {chosen.files === 'tree' ? shorten(file.path.split('/').pop() as string, Math.max(16, room - depth * 2 - (isUncommitted ? (isRoomy ? 42 : 26) : 20))) : shortenPath(file.path, Math.max(16, room - (isUncommitted ? (isRoomy ? 42 : 26) : 20)))}
            {file.additions !== null && <Text color="success"> +{file.additions}</Text>}
            {file.deletions !== null && <Text color="error"> −{file.deletions}</Text>}
            {file.staged && <Text color="success">{file.unstaged ? ' partly staged' : ' staged'}</Text>}
          </Text>
        ), () => toggleDiff($, o, file))
        const whole = isPill ? (
          <Box key={`file-row:${file.path}`} flexDirection="row" gap={0.5} alignItems="center" paddingX={isUncommitted ? 0.6 : 0} backgroundColor={diff ? FILE_OPEN : undefined}>
            {row}
            {file.staged && <Box flexShrink={0}><Text size="caption" color={GREEN}>{file.unstaged ? 'partly staged' : 'staged'}</Text></Box>}
            {tools(file)}
            {isUncommitted && stats}
          </Box>
        ) : isUncommitted ? <Box flexDirection="row" gap={1} alignItems="center" width="100%">{row}{tools(file)}</Box> : row
        out.push(line(depth > 0 ? <Box paddingLeft={depth * 2} width="100%">{whole}</Box> : whole))
        if (!isPill && asking?.kind === 'discard' && asking.path === file.path) out.push(tall(drawAsk(asking)))
        if (diff?.source) out.push(<Box paddingY={isText ? 0 : 1} backgroundColor={look ? 'inverseText' : undefined}><Code source={diff.source} format="diff" path={file.path} /></Box>)
        if (diff?.note) out.push(line(<Text dimColor>{diff.note}</Text>))
      }
      const drawTree = (nodes: FileTree<FileRow>[], depth: number) => {
        for (const n of nodes) {
          if (n.kind === 'file') { drawFile(n.file, isPill ? 0 : depth); continue }
          const isShut = shut.includes(n.path)
          if (isPill) {
            const most = Math.max(120, columns * CELL_PX - graphWidth(lanes) - 60 - depth * 21)
            out.push(pressable(`dir:${n.path}`, picture(art((p) => folderSvg(n.name, n.count, isShut, most, p)), `${n.name} ${n.count}`),
              () => update($, closed, (list) => (list.includes(n.path) ? list.filter((p) => p !== n.path) : [...list, n.path]))))
            if (isShut) continue
            const from = out.length
            drawTree(n.children, depth + 1)
            const inside = out.splice(from)
            out.push(
              <Box flexDirection="row" alignItems="stretch" paddingLeft={11 / CELL_PX}>
                <Box flexShrink={0} width={1 / CELL_PX} backgroundColor="#80808038" />
                <Box flexDirection="column" flexGrow={1} flexShrink={1} minWidth={0} paddingLeft={9 / CELL_PX}>{inside}</Box>
              </Box>
            )
            continue
          }
          out.push(line(<Box paddingLeft={depth * 2} width="100%">{pressable(`dir:${n.path}`, <Text wrap="truncate-end">{isShut ? '▸' : '▾'} {shortenPath(n.name, Math.max(16, room - depth * 2 - 10))} <Text dimColor>{n.count}</Text></Text>,
            () => update($, closed, (list) => (list.includes(n.path) ? list.filter((p) => p !== n.path) : [...list, n.path])))}</Box>))
          if (!isShut) drawTree(n.children, depth + 1)
        }
      }
      const files = d.files.slice(0, MAX_FILES)
      if (chosen.files === 'tree') drawTree(buildFileTree(files), 0)
      else for (const file of files) drawFile(file, 0)
      if (d.files.length > MAX_FILES) out.push(line(<Text dimColor>{`${d.files.length - MAX_FILES} more files`}</Text>))
      out.push(isPill ? spacer(6) : line(<Text> </Text>))
      return out
    }

    const draw = () => {
      const small = isPill ? 'footnote' as const : undefined
      const { list, width } = isFiltered ? plainEntries(listed, now.head) : entries(now)
      const labels = results && 'labels' in results ? results.labels : now.labels
      const widths = laneWidths(list.slice(start), Math.min(width, Math.max(3, Math.floor(columns / 6))))
      const times = list.map((c) => rowTime(c.commit.committed, now.loadedAt))
      const authorColumns = isPill ? Math.min(AUTHOR_COLUMNS, Math.max(6, ...list.map((c) => c.commit.author.length))) : AUTHOR_COLUMNS
      const timeColumns = Math.max(0, ...list.map((c, i) => (c.kind.isUncommitted ? 0 : (times[i] as string).length)))
      const hasMarks = github !== null && Object.keys(github.checks).length > 0
      const isInline = chosen.ci === 'inline'
      const hasAuthor = columns >= AUTHOR_FROM
      let group = ''
      const rows = list.slice(start).flatMap(({ commit, row, kind, stash }, i) => {
        const lanes = widths[i] as number
        const { shown, hidden } = fitLabels(labels[commit.hash] ?? [], columns)
        const color = laneColor(headLane(row.color, kind.isHead))
        const merge = landedInfo(commit, github !== null)
        const pulls = chosen.numbers ? pullsAt(github?.pulls ?? null, commit.hash) : []
        const checks = github && hasMarks && !kind.isUncommitted ? rowChecks(commit, github.checks) : null
        const pullText = (p: Pull) => `#${p.number} ${PULL_SHORT[p.state]}`
        const isOpened = open?.hash === commit.hash && open.repo === now.repo
        const rows: RenderElement[] = []
        const date = kind.isUncommitted ? group : dateGroup(commit.committed, now.loadedAt)
        if (date !== group && chosen.dates) {
          group = date
          const above = list[start + i - 1]
          rows.push(
            <Box key={`date:${commit.hash}`} flexDirection="row" gap={1} alignItems="center">
              {gutter(above?.row ?? NO_LINES, lanes)}
              <Text dimColor size="caption" weight="semibold">{date}</Text>
            </Box>
          )
        }
        // A squashed pull request keeps its title as plain as any other message.
        const badge = merge?.badge.replace(/^PR /, '') ?? ''
        const isNumber = badge !== '' && badge !== 'Merge'
        const isBadge = isPill && isNumber && chosen.numbers
        const subject = !merge ? commit.subject : merge.title ? (isBadge || !chosen.numbers ? merge.branch : commit.subject)
          : <Text dimColor>{isBadge || (isNumber && !chosen.numbers) ? merge.branch : `${merge.badge} ${merge.branch}`}</Text>
        const star = made.has(commit.hash) && <Text color={MARK}>✦ </Text>
        const openRow = async () => { if (isPill) await closeFloat($); await toggleCommit($, now.repo, commit.hash) }
        const pills = isPill && !kind.isUncommitted ? shown.map((l) => ({ l, art: labelArt(l, () => laneColor(headLane(row.color, kind.isHead))) })) : []
        /** Buttons over the labels that can be switched to; any other label is part of the row. */
        const labelButtons = (from: number) => {
          let at = from + (star ? STAR + GAP : 0)
          return pills.map(({ l, art: { width, height } }) => {
            const left = at
            at += width / CELL_PX + GAP
            const act = offers(commit, [l], now)[0]?.list.find((o) => o.act.kind === 'checkoutRef')?.act
            return act?.kind === 'checkoutRef' && (
              <Box position="absolute" top={(ROW_H - height) / 2 / ROW_PX} left={left} width={width / CELL_PX} height={height / ROW_PX}>
                <ui.Button key={`label:${commit.hash}:${l.name}`} label={`${l.name}, double-click to check out`} plain onPress={() => pressLabel($, now.repo, now.branch, commit.hash, act)}>
                  <Box>{picture(clearSvg(width, height), '')}</Box>
                </ui.Button>
              </Box>
            )
          })
        }
        const content = isPill ? (
          <Box flexDirection="row" gap={GAP} alignItems="center" minWidth={0}>
            {star && <Box flexShrink={0} width={STAR}>{star}</Box>}
            {pills.map((x) => picture(x.art, x.l.kind === 'tag' ? `#${x.l.name}` : x.l.name))}
            {stash && pill('stash', 'Stash', () => TAG, stash.ref)}
            {kind.isUncommitted && pill('wip', 'Uncommitted', wipColor)}
            {hidden > 0 && <Box flexShrink={0}><Text dimColor size="caption">+{hidden}</Text></Box>}
            {pulls.map((p) => pill('number', isNarrow ? `#${p.number}` : pullText(p), (by) => pullColor(p, by), pullText(p)))}
            {isBadge && pill('number', badge, (p) => (isMonoColors ? p.muted : '#6ea8fe'))}
            {isInline && checks && <Box flexShrink={0}>{mark(checks.state)}</Box>}
            <Box flexShrink={1} minWidth={0}>
              <Text size="footnote" wrap="truncate-end">{kind.isUncommitted ? `${now.uncommitted} changed ${now.uncommitted === 1 ? 'file' : 'files'}` : subject}</Text>
            </Box>
          </Box>
        ) : (
          <Text wrap="truncate-end" bold={isOpened || undefined}>
            {star}
            {stash && <Text color={TAG}>{stash.ref} </Text>}
            {shown.map((l) => <Text>{label(l, color)} </Text>)}
            {hidden > 0 && <Text dimColor>+{hidden} </Text>}
            {pulls.map((p) => <Text color={isMonoColors ? undefined : pullColor(p)}>{pullText(p)} </Text>)}
            {isInline && checks && <Text>{mark(checks.state)} </Text>}
            {kind.isUncommitted ? <Text color={wipColor()}>{commit.subject}</Text> : subject}
          </Text>
        )
        const graph = !isText && 'Svg' in ui
              ? <Box flexShrink={0} height={ROW_H / ROW_PX}><ui.Svg source={graphArt(() => svgRow(row, lanes, kind), lanes)} alt="" width={graphWidth(lanes)} height={ROW_H} /></Box>
              : <Box flexShrink={0}><Text>{textRow(row, lanes, kind).map((r) => <Text color={r.color} bold={r.isBold}>{r.text}</Text>)}</Text></Box>
        const main = isPill ? <Box flexGrow={1} flexShrink={1} minWidth={0}>{content}</Box> : pressable(`commit:${commit.hash}`, content, openRow)
        const isListed = popup?.kind === 'checks' && popup.hash === commit.hash
        /** The CI mark's button, which lists the checks. */
        const checksButton = () => checks && checks.checks.length > 0 && (
          <Box position="absolute" top={0} right={timeColumns + 1 + (hasAuthor ? authorColumns + 1 : 0) - 0.4} width={2.4} height={ROW_H / ROW_PX}>
            <ui.Button key={`checks:${commit.hash}`} label={checkSummary(checks)} plain onPress={() => { popup = isListed ? null : { hash: commit.hash, kind: 'checks' }; $.ui.invalidate('ui.render') }}><Box>{picture(clearSvg(20, ROW_H), '')}</Box></ui.Button>
          </Box>
        )
        // While a menu hangs in the list, nothing below it may lie over it.
        const over = (from: number) => isPill && (isAnchored ? [isListed && checks && drawMenuOf(checks.checks.slice(0, MAX_CHECK_ROWS).map((c, n): MenuRow => ({ key: `check:${n}`, text: `${CHECK_GLYPH[c.state]}  ${c.name}`, url: c.url ?? undefined })), false, Math.min(420, room - 20), { top: ROW_H / ROW_PX, right: 0 }).element]
          : [cover(`commit:${commit.hash}`, commit.subject, openRow), ...labelButtons(from), !isInline && checksButton()])
        const cells = [
          !kind.isUncommitted && hasMarks && !isInline && <Box flexShrink={0} width={2}>{checks ? mark(checks.state) : <Text> </Text>}</Box>,
          !kind.isUncommitted && hasAuthor && <Box flexShrink={0} width={authorColumns}><Text dimColor size={small} wrap="truncate-end">{commit.author}</Text></Box>,
          !kind.isUncommitted && <Box flexShrink={0} width={timeColumns}><Text dimColor tabular size={small}>{times[start + i]}</Text></Box>,
        ]
        if (isOpened && isPill && 'Svg' in ui) {
          const details = drawOpened(open, commit, row, lanes, labels[commit.hash] ?? [], stash)
          const count = open.details && 'files' in open.details ? open.details.files.length : 0
          const tile = graphArt(() => svgGutter(row, lanes, TALL), lanes, TALL)
          const tiles = 3 + Math.ceil((count * 56) / TALL) + open.diffs.length * 8
          rows.push(
            <Box key={commit.hash} flexDirection="row" alignItems="stretch">
              <Box flexShrink={0} position="relative" overflow="hidden" width={graphWidth(lanes) / CELL_PX}>
                {graph}
                {Array.from({ length: tiles }, (_, n) => (
                  <Box position="absolute" top={(ROW_H + n * TALL) / ROW_PX} left={0} height={TALL / ROW_PX}><ui.Svg source={tile} alt="" width={graphWidth(lanes)} height={TALL} /></Box>
                ))}
              </Box>
              <Box flexDirection="column" flexGrow={1} flexShrink={1} minWidth={0} position="relative" marginTop={-CARD_TOP / ROW_PX} marginBottom={0.5} marginRight={-0.5} paddingTop={(CARD_TOP - 1) / ROW_PX} paddingLeft={1 - 1 / CELL_PX} paddingRight={0.5 - 1 / CELL_PX} paddingBottom={0.3}
                borderStyle="round" borderColor={look ? mix(look.text, look.card, 0.14) : '#80808040'} backgroundColor={look ? look.card : CARD_TINT}>
                <Box key={`row:${commit.hash}`} flexDirection="row" gap={1} alignItems="center" height={ROW_H / ROW_PX} position="relative">{main}{cells}{over(0)}</Box>
                <Box position="relative" flexDirection="column" gap={0.05}>
                  {details}
                  {!isAnchored && <Box position="absolute" top={0.2} right={0}>
                    <ui.Button key="close-details" label="Close details" plain onPress={() => closeCommit($, now.repo, commit.hash)}><Box>{picture(art(closeSvg), 'Close details')}</Box></ui.Button>
                  </Box>}
                </Box>
              </Box>
            </Box>
          )
          return rows
        }
        rows.push(
          <Box key={commit.hash} flexDirection="row" gap={1} alignItems="center" position={isPill ? 'relative' : undefined}>{graph}{main}{cells}{over(graphWidth(lanes) / CELL_PX + 1)}</Box>
        )
        return isOpened ? [...rows, ...drawOpened(open, commit, row, lanes, labels[commit.hash] ?? [], stash)] : rows
      })
      return { rows, titleLanes: widths[0] ?? 1, timeWidth: timeColumns, authorWidth: authorColumns }
    }
    const at = isFiltered || !tool.from ? -1 : now.commits.findIndex((c) => c.hash === tool.from)
    // A few rows near the top need no cut.
    const start = at > 10 ? at - ROWS_ABOVE : 0
    const key = JSON.stringify([e.surface, columns, now, [...made], open, results, isFiltered, start, github?.version, asking, isRunning, writing.seed, writing.round, chosen, shut, popup, isAnchored])
    if (kept?.key !== key) kept = { key, count: listed.length, ...draw() }
    const { rows, count, titleLanes, timeWidth, authorWidth } = kept
    const hasMarkColumn = github !== null && Object.keys(github.checks).length > 0 && chosen.ci === 'column'

    const change = async (part: Partial<Filters>, delay: number) => {
      await update($, tools, (t) => ({ ...t, filters: { ...t.filters, ...part } }))
      const turn = ++typing
      $.clock.after(delay, () => { if (turn === typing) void search($).catch(() => undefined) })
    }
    const field = (name: 'query' | 'author' | 'path', label: string, placeholder: string) => (
      <Input key={`${name}:${tool.round}`} label={isText ? label.padEnd(6) : undefined} placeholder={placeholder} value={tool.seed[name]} submitLabel="↵"
        onInput={(text) => change({ [name]: text }, TYPING_PAUSE)} onSubmit={(text) => change({ [name]: text }, 1)} />
    )

    const drawSearch = () => {
      const chips = isPill ? [] : suggestAuthors(now.commits, tool.filters.author)
      return (
        <Box flexDirection="column" gap={isText ? 0 : 1} paddingY={isText ? 0 : 1}>
          {field('query', 'Search', 'Message, author, hash')}
          <Box flexDirection={isText ? 'column' : 'row'} flexWrap={isText ? undefined : 'wrap'} gap={isText ? 0 : 1}>
            {!isPill ? field('author', 'Author', 'Author') : (
              <Box position="relative" flexShrink={0}>
                {field('author', 'Author', 'Author')}
                {names.length > 0 && cardOver(180, names.map((n) => ({ px: 26, content: <ui.Button key={`name:${n}`} label={n} plain onPress={() => setFilters($, { ...tool.filters, author: n })}><Box>{picture(art((p) => suggestSvg(n, 170, p)), n)}</Box></ui.Button> })), { top: 1.9, left: 0 }, 5, 4).element}
              </Box>
            )}
            {field('path', 'File', 'File or folder')}
          </Box>
          {chips.length > 0 && (
            <Box flexDirection="row" flexWrap="wrap" gap={1}>
              {chips.map((n) => <Button key={`name:${n}`} label={n} onPress={() => setFilters($, { ...tool.filters, author: n })} />)}
            </Box>
          )}
          <Box flexDirection="row" gap={2} alignItems="center">
            <Select key={`since:${tool.round}`} label={isText ? 'Date  ' : undefined} value={tool.filters.since || 'any'}
              options={Object.entries(SINCE_CHOICES).map(([value, label]) => ({ value: value || 'any', label }))}
              onSelect={(value) => change({ since: value === 'any' ? '' : value }, 1)} />
            {isFiltered && <Button key="clear" label="Clear" plain dimColor onPress={async (press) => { await setFilters($, NO_FILTERS); keepFocus($, press.surface, 'search') }} />}
          </Box>
        </Box>
      )
    }

    const drawBranches = () => {
      const matches = findBranches(tool.branches, tool.branchQuery, now.branch)
      const width = Math.max(20, Math.floor(columns * 0.6))
      return (
        <Box flexDirection="column" paddingY={isText ? 0 : 1}>
          <Input key={`branch:${tool.round}`} label={isText ? 'Branch' : undefined} placeholder="Part of a branch name" submitLabel="↵"
            onInput={(text) => update($, tools, (t) => ({ ...t, branchQuery: text }))}
            onSubmit={(text) => { const first = findBranches(tool.branches, text, now.branch)[0]; if (first) void reveal($, now.repo, first.hash) }} />
          {matches.slice(0, MAX_BRANCHES).map((b) => (
            <Box key={`row:${b.name}`} flexDirection="row" gap={1} alignItems="center">
              {pressable(`branch-row:${b.name}`, (
                <Text wrap="truncate-end">
                  {!b.remote && b.name === now.branch ? '◆ ' : ''}<Text bold={!b.remote || undefined} dimColor={b.remote || undefined}>{shorten(b.name, width)}</Text> <Text dimColor>{b.subject}</Text>
                </Text>
              ), () => reveal($, now.repo, b.hash))}
              <Box flexShrink={0}><Text dimColor>{shortTime(b.date, now.loadedAt)}</Text></Box>
              {b.name !== tool.only && <Button key={`branch-only:${b.name}`} label="Only this" plain dimColor onPress={async (press) => { await update($, tools, (t) => ({ ...t, only: b.name, from: null, open: null })); await refresh($); keepFocus($, press.surface, 'show-all') }} />}
              {b.name !== now.branch && <Button key={`branch-checkout:${b.name}`} label="Check out" plain dimColor onPress={(press) => askAct($, now.repo, '',
                { kind: 'checkoutRef', ref: b.name, local: b.remote ? b.name.slice((now.remotes.find((r) => b.name.startsWith(`${r}/`)) ?? '').length + 1) : b.name, isNew: b.remote }, press.surface)} />}
            </Box>
          ))}
          {matches.length === 0 && <Text dimColor>No branch has that in its name.</Text>}
          {matches.length > MAX_BRANCHES && <Text dimColor>{`${matches.length - MAX_BRANCHES} more: type part of the name`}</Text>}
        </Box>
      )
    }

    const listRow = (key: string, state: CheckState | null, title: string, url: string | null, under: string, right: RenderElement, rightUnder: string, action?: RenderElement) => (
      <Box key={key} flexDirection="row" gap={1} alignItems="flex-start">
        <Box flexShrink={0} width={2}>{state ? mark(state) : <Text> </Text>}</Box>
        <Box flexDirection="column" flexGrow={1} flexShrink={1} minWidth={0}>
          <Text wrap="truncate-end">{url ? <Link href={url}><Text color="text">{title}</Text></Link> : title}</Text>
          <Text wrap="truncate-end" dimColor>{under}</Text>
        </Box>
        <Box flexDirection="column" flexShrink={0} alignItems="flex-end">{right}<Text dimColor>{rightUnder}</Text></Box>
        {action}
      </Box>
    )
    const listOf = (rows: RenderElement[] | null, empty: string, more?: string) => (
      <Box flexDirection="column" gap={isText ? 0 : 'sm'} paddingY={isText ? 0 : 1}>
        {github?.problem && <Text color="warning">{PROBLEM[github.problem]}</Text>}
        {rows ?? (!github?.problem && <Text dimColor>Loading…</Text>)}
        {rows?.length === 0 && <Text dimColor>{empty}</Text>}
        {more && <Text dimColor>{more}</Text>}
      </Box>
    )
    const drawPulls = () => {
      const list = github?.pulls ?? null
      return listOf(list && list.pulls.map((p) => listRow(`pull:${p.number}`, p.ci, p.title, p.url, `${pullBy(p)} · ${p.branch} → ${p.base}`,
        <Text color={isMonoColors ? undefined : pullColor(p)}>{PULL_WORD[p.state]}</Text>, relativeTime(p.updated, now.loadedAt),
        <Button key={`pull-graph:${p.number}`} label="Show in graph" plain dimColor onPress={async (press) => { await reveal($, now.repo, p.hash); keepFocus($, press.surface, `commit:${p.hash}`) }} />)),
      'No open pull requests.', list && list.total > list.pulls.length ? `${list.total - list.pulls.length} more on GitHub` : undefined)
    }
    const drawRuns = () => listOf(github?.runs?.map((r, i) => listRow(`run:${i}`, r.state, r.title, r.url, [r.workflow, r.manual && 'manual', r.branch].filter(Boolean).join(' · '),
      <Text dimColor>{relativeTime(r.started, now.loadedAt)}</Text>, duration(r.seconds))) ?? null, 'No workflow runs.')
    const runs = github?.runs ? runsState(github.runs, now.loadedAt) : null

    const drawJob = (j: Job) => (
      <Box flexDirection="row" gap={1} justifyContent="space-between" alignItems="flex-start">
        <Box flexDirection="column" flexShrink={1} minWidth={0}>{j.text.split('\n').map((l) => <Text color={j.state === 'failed' ? 'error' : j.state === 'done' ? 'success' : undefined} dimColor={j.state === 'running' || undefined}>{l}</Text>)}</Box>
        {j.state !== 'running' && <Button key="job-close" label="Dismiss" plain dimColor onPress={async (press) => { await update($, job, () => null); keepFocus($, press.surface) }} />}
      </Box>
    )
    const menuPage = await read($, page)
    const floatTop = isTight ? 114 : 76
    const pad = look ? 1 : 0
    /** A card that hangs under the toolbar, as the menus of the Git Lines panel. */
    const floatCard = (width: number, rows: readonly { px: number; content: RenderElement }[], isRight: boolean) => {
      const { element, height } = cardOver(width, rows, { top: floatTop / ROW_PX + pad, ...(isRight ? { right: 0 } : { left: pad }) })
      return { element, rows: (floatTop + height + 24) / ROW_PX }
    }
    /** A picker of the panel. With many choices a field on top narrows them, since a list in a pane can't scroll on its own. */
    const floatPicker = (o: { name: 'branch' | 'repo'; first: MenuRow[]; choices: { key: string; text: string; isChecked: boolean; onPress: () => void }[]; from: number; min: number; none: string }) => {
      const isLong = o.choices.length > MAX_BRANCHES
      const match = (query: string) => o.choices.filter((x) => x.text.toLowerCase().includes(query.trim().toLowerCase()))
      const hits = match(tool.branchQuery)
      const items: MenuRow[] = [
        ...(tool.branchQuery.trim() ? [] : o.first), ...hits.slice(0, MAX_BRANCHES),
        ...(hits.length === 0 ? [{ key: 'none', text: o.none }] : []),
        ...(hits.length > MAX_BRANCHES ? [{ key: 'rest', text: `${hits.length - MAX_BRANCHES} more: type part of the name` }] : [])
      ]
      const max = Math.min(420, room - 8)
      const width = menuWidth(items.flatMap((x) => (x ? [x.text] : [])), true, max, isLong ? 300 : o.min)
      const left = Math.max(0, Math.min(o.from, room - width - 4))
      const { element, height } = drawMenuOf(items, true, max, { top: 34 / ROW_PX + pad, left: left / CELL_PX + pad }, width, !isLong ? [] : [{ px: 44, content: (
        <Box height={44 / ROW_PX} alignItems="center"><Input key={`${o.name}:${tool.round}`} placeholder={o.name === 'repo' ? 'Part of a name' : 'Part of a branch name'} submitLabel="↵"
          onInput={(text) => update($, tools, (t) => ({ ...t, branchQuery: text }))} onSubmit={(text) => match(text)[0]?.onPress()} /></Box>
      ) }])
      return { element, rows: (34 + height + 24) / ROW_PX }
    }
    const floatBranches = () => floatPicker({
      name: 'branch', from: BRANCHES_LEFT, min: 190, none: 'No branch has that in its name',
      first: [{ key: 'branch-all', text: 'All branches', isChecked: !tool.only, onPress: () => showOnly(null) }],
      choices: tool.branches.filter((b) => !b.remote || chosen.remotes).map((b) => ({ key: `branch-row:${b.name}`, text: b.name, isChecked: tool.only === b.name, onPress: () => { void showOnly(b.name) } }))
    })
    const floatRepos = () => floatPicker({
      name: 'repo', from: 0, min: 180, none: 'No repository has that in its name', first: [],
      choices: tool.repos.map((r) => ({ key: `repo-row:${r.path}`, text: r.label, isChecked: r.path === now.repo, onPress: () => { $.clock.after(1, () => { void (r.path === now.repo ? closeFloat($) : showRepo($, r.path)).catch(() => undefined) }) } }))
    })
    const { offset, bodyRows } = e.props.scroll
    const asked = isPill && asking && asking.kind !== 'commit' ? asking : null
    /** The dialog of the panel: in the middle of what is on screen, over a darkened graph. */
    const drawDialog = (a: Ask) => {
      const { text, warnings } = explain(a, now)
      const words = a.kind === 'act' ? dialogWords(a.act) : a.kind === 'discardAll' ? { title: 'Discard all changes', ok: 'Discard' } : a.kind === 'discard' ? { title: 'Discard changes', ok: 'Discard' } : { title: titleOf(a), ok: titleOf(a) }
      const rows: { px: number; content: RenderElement }[] = []
      const add = (px: number, content: RenderElement | null = null) => rows.push({ px, content: <Box height={px / ROW_PX} flexShrink={0}>{content}</Box> })
      const lines = (value: string, color?: string) => { for (const l of textLines(value)) add(18, <Text size="footnote" color={color} dimColor={color === undefined || undefined}>{l}</Text>) }
      const subject = a.kind === 'act' && 'hash' in a.act ? now.commits.find((c) => c.hash === (a.act as { hash: string }).hash)?.subject : undefined
      add(19, <Text weight="semibold">{words.title}</Text>)
      add(10)
      lines(a.kind === 'act' && subject && (a.act.kind === 'createBranch' || a.act.kind === 'createTag') ? `At ${a.act.hash.slice(0, 7)} · ${subject}` : text)
      for (const w of warnings) { add(6); lines(w, isAskHarmful(a) ? 'error' : 'warning') }
      for (const f of fieldsOf(a, runSoon)) {
        add(10)
        if (f.kind === 'tick') { add(19, <ui.Button key={f.key} label={f.label} plain onPress={f.onPress}><Box>{picture(art((p) => tickSvg(f.isOn, f.label, p)), f.label)}</Box></ui.Button>); continue }
        if (f.label) add(22, <Text size="footnote" dimColor>{f.label}</Text>)
        add(FIELD_H, drawField(f))
      }
      if (a.kind === 'act' && a.problem) { add(6); lines(a.problem, 'error') }
      // As in the panel, a new branch needs no command to be understood.
      if (!(a.kind === 'act' && a.act.kind === 'createBranch')) {
        const command = commandLines(shownCommand(a))
        add(10)
        add(19, picture(art(runsSvg), 'Runs'))
        rows.push({ px: commandHeight(command.length), content: (
          <Box position="relative" flexShrink={0} height={commandHeight(command.length) / ROW_PX} width={DIALOG_IN / CELL_PX}>
            <Box position="absolute" top={0} left={0}>{picture(art((p) => commandBoxSvg(command.length, p)), '')}</Box>
            <Box position="absolute" top={7.5 / ROW_PX} left={10 / CELL_PX} flexDirection="column">{command.map((l) => <Box height={17 / ROW_PX}><Text mono size="caption">{l}</Text></Box>)}</Box>
          </Box>
        ) })
      }
      add(14)
      const button = (key: string, label: string, kind: 'main' | 'harmful' | 'quiet', onPress: () => unknown) =>
        <ui.Button key={key} label={label} plain onPress={() => { void onPress() }}><Box>{picture(art((p) => dialogButtonSvg(label, kind, p)), label)}</Box></ui.Button>
      add(28, (
        <Box flexDirection="row" justifyContent="flex-end" columnGap={6 / CELL_PX} width={DIALOG_IN / CELL_PX}>
          {button('ask-cancel', 'Cancel', 'quiet', () => update($, ask, () => null))}
          {button('ask-run', words.ok, isAskHarmful(a) ? 'harmful' : 'main', () => runSoon(a))}
        </Box>
      ))
      const height = rows.reduce((sum, x) => sum + x.px, 0) + 34
      const top = offset + Math.max(0.5, (bodyRows - height / ROW_PX) / 2)
      return { element: cardOver(DIALOG_W, rows, { top, left: Math.max(0, (room - DIALOG_W) / 2) / CELL_PX + pad }, 17, 16).element, rows: Math.max(offset + bodyRows - 2, top + height / ROW_PX + 1) }
    }
    /** What the panel says in a message at its lower edge. */
    const drawMessage = (j: Job) => {
      const width = Math.min(460, room - 16)
      const lines = j.text.split('\n').flatMap((l) => textLines(l, width - 62)).slice(0, 12)
      const height = lines.length * 18 + 18
      return cardOver(width, [{ px: lines.length * 18, content: (
        <Box flexDirection="row" height={(lines.length * 18) / ROW_PX} justifyContent="space-between">
          <Box flexDirection="column">{lines.map((l) => <Box height={18 / ROW_PX}><Text size="footnote" color={j.state === 'failed' ? 'error' : undefined}>{l}</Text></Box>)}</Box>
          {j.state !== 'running' && <Box flexShrink={0} height={18 / ROW_PX}><ui.Button key="job-close" label="Dismiss" plain onPress={() => { void update($, job, () => null) }}><Box>{picture(art(closeSvg), 'Dismiss')}</Box></ui.Button></Box>}
        </Box>
      ) }], { top: offset + Math.max(0, bodyRows - (height + 24) / ROW_PX), left: Math.max(0, (room - width) / 2) / CELL_PX + pad }, 14, 8).element
    }
    /** A menu near the end of the list needs more room than the commits after it leave. */
    const roomBelow = () => {
      const from = listed.findIndex((c) => c.hash === popup?.hash)
      const commit = listed[from]
      if (!commit) return 0
      const items = popup?.kind === 'more' ? menuOf(commit, now.labels[commit.hash] ?? [], now) : github ? rowChecks(commit, github.checks)?.checks.slice(0, MAX_CHECK_ROWS) ?? [] : []
      return Math.max(0, items.reduce((sum, x) => sum + (x ? ITEM_H : SEP_H), 40) - (listed.length - from - 1) * ROW_H)
    }
    /** Pull requests and workflow runs: two lines each, the result before them, state and time behind. */
    const drawList = (heading: string, entries: readonly { key: string; state: CheckState | null; title: string; url: string | null; under: string; right: RenderElement; rightUnder: string; action?: RenderElement }[] | null, more?: string) => {
      const width = Math.max(280, Math.min(LIST_W, Math.floor(columns * CELL_PX) - 8))
      const rows: { px: number; content: RenderElement }[] = []
      const note = (px: number, content: RenderElement) => rows.push({ px, content: <Box height={px / ROW_PX}>{content}</Box> })
      note(30, <Text size="footnote" weight="semibold">{heading}</Text>)
      if (github?.problem) note(44, <Text size="caption" color="warning">{PROBLEM[github.problem]}</Text>)
      for (const x of entries ?? []) rows.push({ px: 48, content: (
        <Box key={x.key} flexDirection="row" gap={0.8} height={48 / ROW_PX} alignItems="flex-start">
          <Box flexShrink={0} width={1.6}>{x.state ? mark(x.state) : <Text> </Text>}</Box>
          <Box flexDirection="column" flexGrow={1} flexShrink={1} minWidth={0}>
            <Box height={1}><Text size="footnote" wrap="truncate-end">{x.url ? <Link href={x.url}><Text color="text">{x.title}</Text></Link> : x.title}</Text></Box>
            <Box height={1}><Text size="caption" wrap="truncate-end" dimColor>{x.under}</Text></Box>
          </Box>
          <Box flexDirection="column" flexShrink={0} alignItems="flex-end">
            <Box height={1}>{x.right}</Box>
            <Box height={1}><Text size="caption" dimColor>{x.rightUnder}</Text></Box>
          </Box>
          {x.action}
        </Box>
      ) })
      if (more) note(24, <Text size="caption" dimColor>{more}</Text>)
      return floatCard(width, rows, false)
    }
    const floatPulls = () => {
      const list = github?.pulls ?? null
      const rest = list ? list.total - list.pulls.length : 0
      return drawList(!list ? (github?.problem ? 'Pull requests' : 'Loading…') : list.pulls.length > 0 ? 'Open pull requests' : 'No open pull requests', list && list.pulls.map((p) => ({
        key: `pull:${p.number}`, state: p.ci, title: p.title, url: p.url, under: `${pullBy(p)} · ${p.branch} → ${p.base}`,
        right: <Text size="caption" color={isMonoColors ? undefined : p.state === 'open' || p.state === 'draft' ? undefined : pullColor(p)} dimColor={p.state === 'draft' || undefined}>{PULL_WORD[p.state]}</Text>,
        rightUnder: relativeTime(p.updated, now.loadedAt),
        action: <ui.Button key={`pull-graph:${p.number}`} label="Show in graph" plain onPress={() => reveal($, now.repo, p.hash)}><Box>{picture(art(findSvg), 'Show in graph')}</Box></ui.Button>
      })), rest > 0 ? `and ${rest} older` : undefined)
    }
    const floatRuns = () => drawList(!github?.runs ? (github?.problem ? 'Actions' : 'Loading…') : github.runs.length > 0 ? 'Actions' : 'No workflow runs', github?.runs?.map((x, i) => ({
      key: `run:${i}`, state: x.state, title: x.title, url: x.url, under: [x.workflow, x.manual && 'manual', x.branch].filter(Boolean).join(' · '),
      right: <Text size="caption">{x.state === 'pending' ? 'running' : relativeTime(x.started, now.loadedAt)}</Text>, rightUnder: duration(x.seconds)
    })) ?? null)
    /** The settings as in the Git Lines panel. */
    const drawMenu = () => {
      const rows: { px: number; content: RenderElement }[] = []
      const show = (make: (p: Paint) => Picture, alt: string) => picture(art(make), alt)
      const press = (key: string, label: string, make: (p: Paint) => Picture, onPress: () => unknown) =>
        <ui.Button key={key} label={label} plain onPress={() => { void onPress() }}><Box>{show(make, label)}</Box></ui.Button>
      const line = (items: RenderElement[]) => <Box flexDirection="row" flexShrink={0} columnGap={CHIP_GAP / CELL_PX}>{items}</Box>
      const add = (px: number, content: RenderElement) => rows.push({ px, content })
      const beside = (label: string, control: RenderElement) => add(30, <Box flexDirection="row" height={30 / ROW_PX} justifyContent="space-between" alignItems="center">{show((p) => labelSvg(label, p), label)}{control}</Box>)
      const under = (label: string, lines: RenderElement[][]) => {
        add(22, <Box height={22 / ROW_PX}>{show((p) => labelSvg(label, p), label)}</Box>)
        for (const items of lines) add(CHIP_H + CHIP_GAP, <Box height={(CHIP_H + CHIP_GAP) / ROW_PX}>{line(items)}</Box>)
      }
      const section = (title: string) => { const isFirst = rows.length === 0; add(isFirst ? 22 : 38, show((p) => sectionSvg(title, isFirst, p), title)) }
      if (menuPage === 'protected') {
        const list = patternsOf(chosen.protect)
        const setList = (next: string[]) => changeSetting($, { protect: next.join(', ') })
        section('Protected branches')
        add(22, <Box height={22 / ROW_PX}>{show((p) => labelSvg('No rename, delete or force push. * is any text.', p), 'No rename, delete or force push. * is any text.')}</Box>)
        for (const items of chipLines(list, (x) => chipWidth(`${x}  ✕`))) {
          add(CHIP_H + CHIP_GAP, <Box height={(CHIP_H + CHIP_GAP) / ROW_PX}>{line(items.map((x) => press(`unprotect:${x}`, `Remove ${x}`, (p) => chipSvg(`${x}  ✕`, false, false, p), () => setList(list.filter((y) => y !== x)))))}</Box>)
        }
        add(44, <Box height={44 / ROW_PX} alignItems="center"><Input key={`set:protect:${list.length}`} placeholder="Add one, like release/*" submitLabel="Add"
          onSubmit={(text) => { const more = patternsOf(text).filter((x) => !list.includes(x)); if (more.length > 0) void setList([...list, ...more]) }} /></Box>)
        add(30, <Box height={30 / ROW_PX} alignItems="center">{press('page:all', 'Back', (p) => chipSvg('‹ back', false, false, p), () => update($, page, () => 'all' as const))}</Box>)
      } else for (const [title, list] of SETTINGS) {
        section(title)
        for (const { key, label, options } of list) {
          const now = chosen[key]
          const isOff = key === 'appearance' && isAlwaysDark(chosen.theme)
          if (typeof now === 'boolean' && key !== 'remotes') { beside(label, press(`set:${key}:${!now}`, `${label}: ${now ? 'on' : 'off'}`, (p) => switchSvg(now, p), () => changeSetting($, { [key]: !now }))); continue }
          const chipOf = ([value, name]: readonly [string | number | boolean, string]) => {
            const isOn = now === value
            const make = (p: Paint) => (key === 'headDot' ? dotSvg(value as Settings['headDot'], isOn, p) : chipSvg(name, isOn, isOff, p))
            return isOff ? show(make, `${name}: ${chosen.theme} is always dark`) : press(`set:${key}:${value}`, name, make, () => changeSetting($, { [key]: value }))
          }
          if (key === 'theme' || key === 'colors') under(label, chipLines(options, ([, name]) => chipWidth(name)).map((x) => x.map(chipOf)))
          else beside(label, line(options.map(chipOf)))
        }
        if (title === 'Sync') beside('Protected branches', press('page:protected', 'Edit protected branches', (p) => chipSvg('edit', false, false, p), () => update($, page, () => 'protected' as const)))
      }
      return floatCard(MENU_W, rows, true)
    }
    const drawSettings = () => (
      <Box flexDirection="column" gap={isText ? 0 : 'sm'} paddingY={isText ? 0 : 1}>
        {SETTINGS.map(([title, list]) => [
          <Text bold>{title}</Text>,
          ...list.map((s) => (
            <Box flexDirection="row" gap={1} alignItems={isText ? 'flex-start' : 'center'}>
              <Box width={isText ? 20 : 26} flexShrink={0}><Text dimColor>{s.label}</Text></Box>
              <Box flexDirection="row" flexWrap="wrap" columnGap={isText ? 1 : 'xs'} rowGap={isText ? 0 : 'xs'} flexGrow={1} flexShrink={1} minWidth={0}>
              {s.options.map(([value, label]) => {
                const isOn = chosen[s.key] === value
                return <Button key={`set:${s.key}:${value}`} label={isText && isOn ? `● ${label}` : label} dimColor={!isOn || undefined} look="soft" variant={isOn ? 'primary' : undefined} onPress={() => changeSetting($, { [s.key]: value })} />
              })}
              </Box>
            </Box>
          ))
        ])}
        {isAlwaysDark(chosen.theme) && <Text dimColor>{`${chosen.theme} is always dark, whatever Light or dark says.`}</Text>}
        <Text><Text dimColor>Protected branches (no rename, delete or force push):</Text> {chosen.protect || 'none'}</Text>
        <Input key="set:protect" value={chosen.protect} submitLabel="Save" onSubmit={async (text) => { await changeSetting($, { protect: text }); await $.ui.toast('Protected branches saved') }} />
      </Box>
    )

    const hits = results && 'commits' in results ? results : null
    const summary = !results ? 'Searching…' : !hits ? ('error' in results ? results.error : '')
      : `${hits.commits.length}${hits.isCut ? '+' : ''} ${hits.commits.length === 1 && !hits.isCut ? 'commit' : 'commits'} for ${describe(results.filters)}`

    /** An unseen button beside or over the rest, so that a click outside the card closes it. */
    const outside = (key: string, width: number, height: number, box: BoxProps) => (
      <Box key={`${key}-box`} width={width / CELL_PX} {...box}>
        <ui.Button key={key} label="Close" plain onPress={() => closeFloat($)}><Box>{picture(clearSvg(width, height), '')}</Box></ui.Button>
      </Box>
    )
    const isSpinning = isPill && (await read($, isLoadShown))
    const barWidth = Math.floor(columns * CELL_PX)
    const float = !isPill ? null : tool.open === 'settings' ? drawMenu() : tool.open === 'pulls' && github ? floatPulls() : tool.open === 'runs' && github ? floatRuns() : tool.open === 'branches' ? floatBranches() : tool.open === 'repos' ? floatRepos() : null
    const dialog = asked && drawDialog(asked)
    const sync = [now.ahead > 0 && `↑${now.ahead}`, now.behind > 0 && `↓${now.behind}`].filter(Boolean).join(' ')
    return (
      <Box flexDirection="column" backgroundColor={look?.bg} padding={look ? 1 : 0} position="relative" minHeight={dialog?.rows ?? float?.rows}>
        {isPill ? (
          <Box flexDirection="column" gap="xs" position="relative">
            <Box flexDirection="row" flexWrap="wrap" columnGap="xs" rowGap="xs" alignItems="center">
              <Button key="repos" tool={{ icon: 'folder', text: now.repo.split('/').pop() ?? '', hasChevron: true, isOn: tool.open === 'repos', width: 180 }} label={now.repo.split('/').pop() ?? 'Repository'} plain dimColor onPress={() => openTool($, 'repos')} />
              <Button key="branches" tool={{ icon: 'branch', text: tool.only ? shortName(tool.only) : 'All branches', hasChevron: true, isOn: tool.open === 'branches', width: 190 }} label="Branches" hotkey="b" plain dimColor={tool.open !== 'branches'} onPress={() => openTool($, 'branches')} />
              <Button key="search" tool={{ icon: 'search', text: 'Search message, author or hash', isHint: true, isOn: tool.open === 'search', width: isWide ? 280 : isNarrow ? 178 : 220 }} label="Search" hotkey="/" plain dimColor={tool.open !== 'search'} onPress={() => openTool($, 'search')} />
            </Box>
            <Box flexDirection="row" flexWrap="wrap" columnGap="xs" rowGap="xs" alignItems="center">
              {now.remotes.length > 0 && <Box flexDirection="row" columnGap={0}>
                <Button key="fetch" tool={{ icon: 'fetch', text: 'Fetch', side: 'left', isOff: isRunning }} label="Fetch" hotkey="f" plain dimColor onPress={() => { $.clock.after(1, () => { void fetchAll($, false).catch(() => undefined) }) }} />
                <Button key="pull" tool={{ icon: 'pull', text: 'Pull', side: 'middle', count: now.behind, isOn: asking?.kind === 'pull', isOff: !now.upstream }} label={now.behind > 0 ? `Pull ${now.behind}` : 'Pull'} hotkey="p" plain dimColor={now.behind === 0 && asking?.kind !== 'pull'} onPress={() => openAsk($, 'pull')} />
                <Button key="push" tool={{ icon: 'push', text: 'Push', side: 'right', count: now.ahead, isOn: asking?.kind === 'push', isOff: !now.branch }} label={now.ahead > 0 ? `Push ${now.ahead}` : 'Push'} hotkey="u" plain dimColor={now.ahead === 0 && now.upstream !== null && asking?.kind !== 'push'} onPress={() => openAsk($, 'push')} />
              </Box>}
              {github && <Button key="pulls" tool={{ icon: 'pr', text: 'PR', count: github.pulls?.total ?? 0, isOn: tool.open === 'pulls' }} label={github.pulls?.total ? `PRs ${github.pulls.total}` : 'PRs'} hotkey="v" plain dimColor={tool.open !== 'pulls'} onPress={() => openTool($, 'pulls')} />}
              {github && <Button key="runs" tool={(p) => ({ icon: 'actions', isOn: tool.open === 'runs', ...(runs ? { dot: isMonoColors ? p.strong : runs === 'failure' ? '#f85149' : '#d29922' } : {}) })} label={runs ? `Actions ${CHECK_GLYPH[runs]}` : 'Actions'} hotkey="w" plain dimColor={tool.open !== 'runs'} onPress={() => openTool($, 'runs')} />}
              <Button key="refresh" tool={{ icon: 'refresh', isBusy: isSpinning }} label="Refresh" hotkey="r" plain dimColor onPress={() => refreshShown($)} />
              <Button key="settings" tool={{ icon: 'settings', isOn: tool.open === 'settings' }} label="Settings" hotkey="s" plain dimColor={tool.open !== 'settings'} onPress={() => openTool($, 'settings')} />
              {float && <Box key="outside-end" flexGrow={1} flexShrink={1} minWidth={0} height={30 / ROW_PX} position="relative" overflow="hidden">{outside('outside-tools', barWidth, 30, { position: 'absolute', top: 0, left: 0 })}</Box>}
            </Box>
            {isSpinning && (
              <Box position="absolute" bottom={-4 / ROW_PX} left={0} width={barWidth / CELL_PX} height={2 / ROW_PX}>
                {picture(art((p) => loadBarSvg(barWidth, isMonoColors ? p.accent?.fill ?? p.strong : lookIn(chosen.theme, p.isLight ? 'light' : 'dark').accent)), 'Refreshing')}
              </Box>
            )}
          </Box>
        ) : (
          <Box flexDirection={columns < ONE_ROW_FROM ? 'column' : 'row'} justifyContent="space-between" gap={columns < ONE_ROW_FROM ? 0 : 1}>
            <Text wrap="truncate-end"><Text bold>{now.repo.split('/').pop()}</Text> <Text dimColor>{now.branch ?? 'no branch'}{sync && ` ${sync}`}</Text></Text>
            <Box flexDirection="row" flexWrap="wrap" columnGap={1} rowGap={0} flexShrink={0}>
              <Button key="search" label="Search" hotkey="/" plain dimColor={tool.open !== 'search'} onPress={() => openTool($, 'search')} />
              <Button key="branches" label="Branches" hotkey="b" plain dimColor={tool.open !== 'branches'} onPress={() => openTool($, 'branches')} />
              {now.remotes.length > 0 && <Button key="fetch" label="Fetch" hotkey="f" plain dimColor onPress={() => { $.clock.after(1, () => { void fetchAll($, false).catch(() => undefined) }) }} />}
              {now.remotes.length > 0 && <Button key="pull" label={now.behind > 0 ? `Pull ${now.behind}` : 'Pull'} hotkey="p" plain dimColor={now.behind === 0 && asking?.kind !== 'pull'} onPress={() => openAsk($, 'pull')} />}
              {now.remotes.length > 0 && <Button key="push" label={now.ahead > 0 ? `Push ${now.ahead}` : 'Push'} hotkey="u" plain dimColor={now.ahead === 0 && now.upstream !== null && asking?.kind !== 'push'} onPress={() => openAsk($, 'push')} />}
              {github && <Button key="pulls" label={github.pulls?.total ? `PRs ${github.pulls.total}` : 'PRs'} hotkey="v" plain dimColor={tool.open !== 'pulls'} onPress={() => openTool($, 'pulls')} />}
              {github && <Button key="runs" label={runs ? `Actions ${CHECK_GLYPH[runs]}` : 'Actions'} hotkey="w" plain dimColor={tool.open !== 'runs'} onPress={() => openTool($, 'runs')} />}
              <Button key="refresh" label="Refresh" hotkey="r" plain dimColor onPress={() => refresh($, true)} />
              <Button key="settings" label="Settings" hotkey="s" plain dimColor={tool.open !== 'settings'} onPress={() => openTool($, 'settings')} />
            </Box>
          </Box>
        )}
        {now.inProgress && (
          <Box flexDirection="row" flexWrap="wrap" columnGap={1} rowGap={0} alignItems="center">
            <Text color="warning"><Text bold color="warning">{`${now.inProgress[0]?.toUpperCase()}${now.inProgress.slice(1)} in progress.`}</Text> {now.inProgress === 'rebase' ? 'Resolve the conflicts and stage the files, then run git rebase --continue. Or abort.' : 'Resolve the conflicts, stage the files and commit. Or abort.'}</Text>
            <Button key="abort" label={`Abort ${now.inProgress}`} onPress={(press) => askAct($, now.repo, '', { kind: 'abort', op: now.inProgress as NonNullable<typeof now.inProgress> }, press.surface)} />
          </Box>
        )}
        {!isPill && lastJob?.repo === now.repo && drawJob(lastJob)}
        {!isPill && asking?.kind === 'act' && asking.at === '' && drawAsk(asking)}
        {!isPill && (asking?.kind === 'pull' || asking?.kind === 'push') && drawAsk(asking)}
        {tool.open === 'search' && drawSearch()}
        {tool.open === 'branches' && !isPill && drawBranches()}
        {tool.open === 'pulls' && github && !isPill && drawPulls()}
        {tool.open === 'runs' && github && !isPill && drawRuns()}
        {tool.open === 'settings' && !isPill && drawSettings()}
        {!isPill && !isFiltered && tool.only && (
          <Box flexDirection="row" gap={1} alignItems="center">
            <Text wrap="truncate-end" dimColor>{`Only ${shorten(tool.only, 48)}`}</Text>
            <Button key="show-all" label="Show all branches" plain onPress={async (press) => { await update($, tools, (t) => ({ ...t, only: null })); await refresh($); keepFocus($, press.surface) }} />
          </Box>
        )}
        {isFiltered && (
          <Box flexDirection="row" justifyContent="space-between" gap={1} alignItems="center">
            <Text wrap="truncate-end" dimColor>{summary}</Text>
            {tool.open !== 'search' && <Button key="clear" label="Clear" plain dimColor onPress={async (press) => { await setFilters($, NO_FILTERS); keepFocus($, press.surface, 'search') }} />}
          </Box>
        )}
        {!isFiltered && madeHere > 0 && <Text dimColor><Text color={MARK}>✦</Text> {madeHere} made in this session</Text>}
        {popup && isPill && outside('outside-list', barWidth, (listed.length + 20) * ROW_H, { position: 'absolute', top: floatTop / ROW_PX + pad, left: 0, bottom: 0, overflow: 'hidden' })}
        <Box flexDirection="column" overflowY={isText ? 'scroll' : undefined} paddingRight={isText ? 2 : 0}>
          {start > 0 && <Button key="newer" label={`↑ ${start} newer commits`} plain dimColor onPress={async (press) => { await update($, tools, (t) => ({ ...t, from: null })); keepFocus($, press.surface) }} />}
          {isPill && count > 0 && (
            <Box flexDirection="row" gap={1} alignItems="center">
              <Box flexShrink={0}>{picture(art((p) => titleSvg('Graph', graphWidth(titleLanes), p)), '')}</Box>
              <Box flexGrow={1} flexShrink={1} minWidth={0}><Text dimColor size="caption" weight="semibold">Description</Text></Box>
              {hasMarkColumn && <Box flexShrink={0} width={2}><Text dimColor size="caption" weight="semibold">CI</Text></Box>}
              {columns >= AUTHOR_FROM && <Box flexShrink={0} width={authorWidth}><Text dimColor size="caption" weight="semibold">Author</Text></Box>}
              <Box flexShrink={0} width={timeWidth}><Text dimColor size="caption" weight="semibold">Date</Text></Box>
            </Box>
          )}
          {rows}
          {count === 0 && !isFiltered && <Text dimColor>No commits yet.</Text>}
          {now.hasMore && !isFiltered && (
            <Button key="more" label="Show more" hotkey="m" onPress={async () => {
              await update($, limit, (n) => n + PAGE)
              await refresh($)
            }} />
          )}
          {isPill && !isFiltered && (
            <Box paddingTop="sm"><Text dimColor size="caption">{[`${now.commits.length}${now.hasMore ? '+' : ''} commits`, now.branch ? `on ${now.branch}` : 'detached HEAD',
              now.upstream ? (sync || 'in sync') : now.branch ? 'not pushed yet' : ''].filter(Boolean).join(' · ')}</Text></Box>
          )}
        </Box>
        {popup && isPill && <Box height={roomBelow() / ROW_PX} />}
        {float && outside('outside', barWidth, (count + 20) * ROW_H + float.rows * ROW_PX, { position: 'absolute', top: (floatTop - 6) / ROW_PX + (look ? 1 : 0), left: 0, bottom: 0, overflow: 'hidden' })}
        {float?.element}
        {isPill && lastJob?.repo === now.repo && drawMessage(lastJob)}
        {dialog && <Box position="absolute" top={-1} left={-1} right={-1} bottom={0} backgroundColor="#00000073" />}
        {dialog?.element}
      </Box>
    )
  })
}
