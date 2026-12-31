import type { On } from 'claude-code'
import { expect, mock, test } from 'claude-code/testing'

import { cardOffers, menuOf, offers } from '../hooks/acts'
import { textLines } from '../hooks/popup_art'
import { clipDiff } from '../hooks/details'
import { describe, suggestAuthors } from '../hooks/find'
import { lineColors, lookOf, textColor } from '../hooks/look'
import { pillSvg, shortName, toolSvg } from '../hooks/pill'
import { chipLines } from '../hooks/setting_art'
import { findRepos, remember } from '../hooks/repos'
import { parseSettings } from '../hooks/settings'
import { laneWidths, shortenBranch, shortenPath, wrapLines } from '../hooks/draw'

const F = '\x1f'
const R = '\x1e'
const A = 'a'.repeat(40), B = 'b'.repeat(40), C = 'c'.repeat(40), D = 'd'.repeat(40), N = 'e'.repeat(40)
const line = (hash: string, parents: string[], at: number, subject: string) =>
  [hash, parents.join(' '), 'dylan', 'd@example.com', at, at, subject].join(F) + R

const PANE = {
  plugin: 'git-lines', component: 'Pane', requestId: 'git-lines',
  props: { title: 'Git Lines', isFocused: false, bodyColumns: 80, placement: 'dock', scroll: { offset: 0, bodyRows: 30 }, view: {} }
} as const

/** A small repository: D merges B into main, on top of A. `commit()` adds one commit, as Claude would. */
function fakeRepo(on: On, clock: { now: () => number }) {
  const s = { commits: [line(D, [C, B], 400, 'Merge topic'), line(C, [A], 300, 'on main'), line(B, [A], 200, 'on topic'), line(A, [], 100, 'first')], head: D, status: '', isRepo: true, searches: [] as string[], remote: '', gh: 'ok' as 'ok' | 'signedOut' | 'homebrew' | 'missing', topicState: 'FAILURE', asked: [] as string[], opens: 0, fetches: 0, fetchError: '', logs: [] as string[], counts: '1\t2', stash: '', midway: '', taken: '', staging: [] as string[], dirs: [] as string[], upstream: 'origin/main', onFetch: null as (() => string | void | Promise<string | void>) | null, hold: null as ((argv: readonly string[]) => Promise<void> | undefined) | null }
  on('process.run', async (_, e) => {
    await s.hold?.(e.argv)
    s.dirs.push(String(e.init?.cwd))
    const args = e.argv.join(' ')
    const ok = (stdout: string) => ({ value: { exitCode: 0, stdout, stderr: '', isStdoutTruncated: false, isStderrTruncated: false } })
    const no = { value: { exitCode: 1, stdout: '', stderr: 'no', isStdoutTruncated: false, isStderrTruncated: false } }
    if (e.argv[0]?.endsWith('gh')) {
      if (s.gh === 'missing' || (s.gh === 'homebrew' && e.argv[0] === 'gh')) throw new Error('process.run failed: ENOENT')
      s.asked.push(args)
      if (s.gh === 'signedOut') return { value: { ...no.value, exitCode: 4, stderr: 'To get started with GitHub CLI, please run:  gh auth login' } }
      if (args.includes('/actions/runs')) return ok(JSON.stringify({ workflow_runs: [{ display_title: 'Build it', name: 'CI', head_branch: 'topic', event: 'workflow_dispatch', status: 'completed', conclusion: 'failure', run_started_at: new Date(clock.now() - 7_300_000).toISOString(), updated_at: new Date(clock.now() - 7_300_000 + 65_000).toISOString(), html_url: 'https://github.com/o/r/actions/runs/1' }] }))
      if (args.includes('pullRequests(')) return ok(JSON.stringify({ data: { repository: { pullRequests: { totalCount: 51, nodes: [{ number: 14, title: 'Filter by author', isDraft: false, reviewDecision: 'APPROVED', headRefName: 'topic', headRefOid: B, baseRefName: 'main', updatedAt: new Date(clock.now() - 10_900_000).toISOString(), url: 'https://github.com/o/r/pull/14', author: { login: 'mina' }, commits: { nodes: [{ commit: { statusCheckRollup: { state: s.topicState } } }] } }] } } } }))
      const alias = new RegExp(`(c\\d+): object\\(oid: "${B}"`).exec(args)?.[1]
      return ok(JSON.stringify({ data: { repository: alias ? { [alias]: { statusCheckRollup: { state: s.topicState, contexts: { nodes: [{ name: 'unit tests', status: s.topicState === 'PENDING' ? 'IN_PROGRESS' : 'COMPLETED', conclusion: s.topicState, detailsUrl: 'https://github.com/o/r/runs/9' }] } } } } : {} } }))
    }
    if (!s.isRepo) return no
    if (args.includes('fetch --prune')) { const problem = await s.onFetch?.(); return problem ? { value: { ...no.value, stderr: problem } } : ok('') }
    if (args.includes('fetch --all')) { s.fetches++; return s.fetchError ? { value: { ...no.value, stderr: s.fetchError } } : ok('') }
    if (args.includes('--abbrev-ref')) return s.remote && s.upstream ? ok(s.upstream) : no
    if (/ add | restore --staged /.test(args)) { s.staging.push(args); return ok('') }
    if (/(MERGE|REBASE|PICK|REVERT)_HEAD/.test(args)) return s.midway && args.includes(s.midway) ? ok('x') : no
    if (args.includes('stash list')) return ok(s.stash)
    if (args.includes('--verify') && args.includes('stash@{0}')) return ok(`${N}\n`)
    if (args.includes('check-ref-format')) return args.endsWith(' bad') ? no : ok('')
    if (args.includes('show-ref')) return s.taken && args.endsWith(s.taken) ? ok('') : no
    if (args.includes('rev-list --count')) return ok('2\n')
    if (args.endsWith('git remote')) return ok(s.remote ? 'origin\n' : '')
    if (args.includes('remote get-url')) return ok(s.remote)
    if (args.includes('--show-toplevel')) return ok('/work/demo\n')
    if (args.includes('show -s')) return args.endsWith(B) ? ok([B, A, 'dylan', 'd@example.com', '200', 'dylan', 'd@example.com', '200', 'on topic'].join(F)) : ok([D, `${C} ${B}`, 'dylan', 'd@example.com', '400', 'dylan', 'd@example.com', '400', 'Merge topic\n\nWhy it was merged'].join(F))
    if (args.includes('--name-status')) return ok('M\0src/app.ts\0A\0logo.png\0')
    if (args.includes('--numstat')) return ok('2\t1\tsrc/app.ts\0-\t-\tlogo.png\0')
    if (args.includes('--no-index')) return { value: { ...ok('diff --git a/b.ts b/b.ts\n@@ -0,0 +1 @@\n+brand new\n').value, exitCode: 1 } }
    if (args.endsWith('logo.png')) return ok('diff --git a/logo.png b/logo.png\nBinary files /dev/null and b/logo.png differ\n')
    if (args.endsWith('src/app.ts')) return ok('diff --git a/src/app.ts b/src/app.ts\n--- a/src/app.ts\n+++ b/src/app.ts\n@@ -1,2 +1,3 @@\n same\n-old\n+new\n+more\n')
    if (args.includes('committerdate')) return ok([`refs/heads/main${F}${D}${F}400${F}Merge topic`, `refs/heads/topic${F}${B}${F}200${F}on topic`, `refs/remotes/origin/main${F}${D}${F}400${F}Merge topic`].join('\n'))
    if (args.includes('rev-list --date-order')) return ok([D, C, B, A].join('\n'))
    if (args.includes('--grep=topic')) { s.searches.push(args); return ok([s.commits[0], s.commits[2]].join('\n')) }
    if (args.includes('--author=') || args.includes('--since=') || args.endsWith('-- src')) { s.searches.push(args); return ok(args.includes('--author=topic') ? '' : s.commits[3] as string) }
    if (args.includes('--branches --format')) return ok(s.commits.map((c) => { const p = c.split(F); return `${p[0]}${F}${p[5]}` }).join('\n'))
    if (args.includes(' log ')) s.logs.push(args)
    if (args.includes(' log ')) return ok(s.commits.join('\n'))
    if (args.includes('for-each-ref')) return ok([`${s.head}${F}${F}refs/heads/main`, `${D}${F}${F}refs/remotes/origin/main`, `${B}${F}${F}refs/heads/topic`, `${A}${F}${F}refs/tags/v1`].join('\n'))
    if (args.includes('--verify')) return ok(`${s.head}\n`)
    if (args.includes('symbolic-ref')) return ok('main\n')
    if (args.includes('status')) return ok(s.status)
    if (args.includes('rev-list')) return ok(`${s.counts}\n`)
    return no
  })
  const kept = new Map<string, unknown>()
  on('store.get', (_, e) => ({ value: kept.get((e as { key: string }).key) }) as never)
  on('store.set', (_, e) => { kept.set((e as { key: string }).key, (e as { value: unknown }).value); return { value: undefined } as never })
  on('session.cwd', () => ({ value: '/work/demo' }))
  on('ui.open', () => { s.opens++; return { value: { isPlaced: true } } })
  on('ui.close', () => ({ value: undefined }))
  on('command.register', () => ({ value: { command: 'gitlines' } }))
  on('env.get', () => ({ value: '/home/me' }))
  return { ...s, asked: s.asked, logs: s.logs, kept, fetches: () => s.fetches, opens: () => s.opens, set: (p: Partial<typeof s>) => Object.assign(s, p), commit: () => { s.commits.unshift(line(N, [D], Math.floor(clock.now() / 1000), 'by claude')); s.head = N } }
}

const run = (args: string) => ({ command: 'gitlines', args, origin: { kind: 'composer' }, presentation: { isFullscreen: true, columns: 160 } }) as const
const open = run('')

/** Finds words on any surface: the desktop draws labels as pictures, with the words as their alternative text. */
const shows = async (ui: { findAll: (q: never) => Promise<readonly { text?: string; props: Readonly<Record<string, unknown>> }[]> }, text: RegExp) =>
  (await ui.findAll({ type: 'Text' } as never)).some((t) => text.test(t.text ?? '')) || (await ui.findAll({ type: 'Svg' } as never)).some((x) => text.test(String(x.props['alt'] ?? '')))
const isIcon = (x: { props: Readonly<Record<string, unknown>> }) => x.props['height'] !== 26 || String(x.props['source']).includes('<text')

test('the pane shows branches, labels and the current commit on every surface', async ($, on) => {
  const clock = mock.clock(on, { now: 1_000_000 })
  fakeRepo(on, clock).set({ remote: 'git@gitlab.com:o/r.git' })
  await $.command.run(open)
  for (const surface of ['terminal', 'desktop', 'vscode', 'mobile'] as const) {
    const ui = await $.ui.mount({ ...PANE, surface })
    for (const text of [/Merge topic/, /on topic/, / ?main ?/, /topic/, /#v1/, /↑1 ↓2/]) expect(await shows(ui, text)).toBe(true)
    if (surface === 'terminal') expect(await ui.find({ type: 'Text', text: /◇ ?─╮/ })).toBeDefined()
    // Four commits and the date above them.
    else expect((await ui.findAll({ type: 'Svg' })).filter((x) => !isIcon(x))).toHaveLength(5)
    expect(await ui.find({ type: 'Text', text: /✦/ })).toBeUndefined()
    await ui.unmount()
  }
})

test('a commit Claude makes appears by itself and is marked', async ($, on) => {
  const clock = mock.clock(on, { now: 1_000_000 })
  const repo = fakeRepo(on, clock)
  on('tool.call', () => { repo.commit(); return { result: {} } as never })
  await $.command.run(open)
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  expect(await ui.find({ type: 'Text', text: /by claude/ })).toBeUndefined()
  await $.tool.call({ tool: 'Bash', command: 'git commit -m x' })
  await clock.advance(5)
  expect(await ui.find({ type: 'Text', text: /✦ .*by claude/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /1 made in this session/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /✦ .*on topic/ })).toBeUndefined()
  await ui.unmount()
})

test('a commit that appears during a command without git is shown but not marked', async ($, on) => {
  const clock = mock.clock(on, { now: 1_000_000 })
  const repo = fakeRepo(on, clock)
  on('tool.call', () => { repo.commit(); return { result: {} } as never })
  await $.command.run(open)
  await $.tool.call({ tool: 'Bash', command: 'npm test' })
  await clock.advance(5)
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  expect(await ui.find({ type: 'Text', text: /by claude/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /✦/ })).toBeUndefined()
  await ui.unmount()
})

test('uncommitted files get their own row, and Refresh picks up a change', async ($, on) => {
  const repo = fakeRepo(on, mock.clock(on, { now: 1_000_000 }))
  await $.command.run(open)
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  expect(await ui.find({ type: 'Text', text: /Uncommitted/ })).toBeUndefined()
  repo.set({ status: ' M a.ts\0?? b.ts\0' })
  await ui.press({ key: 'refresh' })
  expect(await ui.find({ type: 'Text', text: /Uncommitted changes \(2 files\)/ })).toBeDefined()
  await ui.unmount()
})

test('a folder outside git says so', async ($, on) => {
  const repo = fakeRepo(on, mock.clock(on, { now: 1_000_000 }))
  repo.set({ isRepo: false })
  expect((await $.command.run(run('~/nowhere'))).text).toBe('~/nowhere is not in a git repository.')
  await $.command.run(open)
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  expect(await ui.find({ type: 'Text', text: /not in a git repository/ })).toBeDefined()
  await ui.unmount()
})

test('a pull-request merge is shortened, and straight lines survive the mask', async ($, on) => {
  const repo = fakeRepo(on, mock.clock(on, { now: 1_000_000 }))
  repo.commits[0] = line(D, [C, B], 400, 'Merge pull request #7 from someone/fix/login')
  await $.command.run(open)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await shows(ui, /^#7$/)).toBe(true)
  expect(await ui.find({ type: 'Text', text: /^fix\/login$/ })).toBeDefined()
  // The first drawing is the date row's, which has no dot to cut out.
  for (const svg of (await ui.findAll({ type: 'Svg' })).filter((x) => !isIcon(x)).slice(1)) expect(String(svg.props['source'])).toContain('maskUnits="userSpaceOnUse"')
  await ui.unmount()
})

test('a commit opens in place, shows a diff, and closes again, on every surface', async ($, on) => {
  fakeRepo(on, mock.clock(on, { now: 1_000_000 }))
  await $.command.run(open)
  for (const surface of ['terminal', 'desktop', 'vscode', 'mobile'] as const) {
    const ui = await $.ui.mount({ ...PANE, surface })
    await ui.press({ key: `commit:${D}` })
    for (const text of [/Why it was merged/, /dylan <d@example.com>/, /2 files/, surface === 'desktop' ? /^app\.ts/ : /src\/app\.ts/]) expect(await ui.find({ type: 'Text', text })).toBeDefined()
    await ui.press({ key: 'file:src/app.ts' })
    expect((await ui.find({ type: 'Code' }))?.props['source']).toBe('@@ -1,2 +1,3 @@\n same\n-old\n+new\n+more')
    await ui.press({ key: 'file:logo.png' })
    expect(await ui.find({ type: 'Code' })).toBeUndefined()
    expect(await ui.find({ type: 'Text', text: /Binary file/ })).toBeDefined()
    await ui.press({ key: `commit:${D}` })
    expect(await ui.find({ type: 'Text', text: /Why it was merged/ })).toBeUndefined()
    await ui.unmount()
  }
})

test('uncommitted changes open too, and a new file shows its lines', async ($, on) => {
  const repo = fakeRepo(on, mock.clock(on, { now: 1_000_000 }))
  repo.set({ status: '?? b.ts\0' })
  await $.command.run(open)
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  await ui.press({ key: 'commit:*' })
  await ui.press({ key: 'file:b.ts' })
  expect((await ui.find({ type: 'Code' }))?.props['source']).toBe('@@ -0,0 +1 @@\n+brand new')
  repo.set({ status: '?? c.ts\0' })
  await ui.press({ key: 'refresh' })
  expect(await ui.find({ type: 'Text', text: /c\.ts/ })).toBeDefined()
  expect(await ui.find({ type: 'Code' })).toBeUndefined()
  await ui.unmount()
})

test('the parents are plain text, and the hash is copied whole', async ($, on) => {
  fakeRepo(on, mock.clock(on, { now: 1_000_000 }))
  const copied: string[] = []
  on('ui.copy', (_, e) => { copied.push(e.text); return { value: { isCopied: true } } })
  on('ui.toast', () => ({ value: undefined }))
  await $.command.run(open)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: `commit:${D}` })
  await ui.press({ key: 'copy' })
  expect(copied).toEqual([D])
  expect(await ui.find({ type: 'Text', text: /^bbbbbbb$/ })).toBeDefined()
  expect((await ui.findAll({ type: 'Button' })).some((b) => b.props['label'] === 'bbbbbbb')).toBe(false)
  await ui.unmount()
})

test('a long diff is cut with line counts that still match', () => {
  const raw = `diff --git a/x b/x\n@@ -1,1 +1,4 @@ fn\n keep\n+one\r\n+two\n+three\n`
  expect(clipDiff(raw)).toEqual({ source: '@@ -1,1 +1,4 @@ fn\n keep\n+one\n+two\n+three', isCut: false })
  expect(clipDiff(raw, 36)).toEqual({ source: '@@ -1,1 +1,3 @@ fn\n keep\n+one\n+two', isCut: true })
  expect(clipDiff(raw, 5)).toEqual({ source: '', isCut: true })
})

test('Korean letters count as two columns, and no text is lost in wrapping', () => {
  expect(wrapLines('사진이 삭제되던 문제', 10)).toEqual(['사진이', '삭제되던', '문제'])
  expect(wrapLines('one two three', 7)).toEqual(['one two', 'three'])
  expect(wrapLines('가나다라마바사', 6)).toEqual(['가나다', '라마바', '사'])
  expect(wrapLines('a\n\nb', 9)).toEqual(['a', '', 'b'])
})

test('a long path keeps its file name whole', () => {
  expect(shortenPath('lib/ui/page/feed/input_page.dart', 40)).toBe('lib/ui/page/feed/input_page.dart')
  expect(shortenPath('lib/ui/page/feed/input_page.dart', 24)).toBe('…/feed/input_page.dart')
  expect(shortenPath('lib/a_very_long_file_name.dart', 10)).toBe('…/a_very_long_file_name.dart')
})

test('search waits for a pause, lists what it found, and Clear brings the graph back', async ($, on) => {
  const clock = mock.clock(on, { now: 1_000_000 })
  const repo = fakeRepo(on, clock)
  on('ui.focus', () => ({ value: {} }) as never)
  await $.command.run(open)
  for (const surface of ['terminal', 'desktop'] as const) {
    repo.searches.length = 0
    const ui = await $.ui.mount({ ...PANE, surface })
    await ui.press({ key: 'search' })
    const box = (await ui.findAll({ type: 'Input' })).find((i) => i.key?.startsWith('query:'))?.key as string
    for (const text of ['t', 'top', 'topic']) await ui.input({ key: box, text: text, kind: 'change' })
    expect(repo.searches).toHaveLength(0)
    await clock.advance(400)
    expect(repo.searches).toHaveLength(2)
    expect(await ui.find({ type: 'Text', text: /2 commits for “topic”/ })).toBeDefined()
    expect(await ui.find({ key: `commit:${B}` })).toBeDefined()
    expect(await ui.find({ key: `commit:${A}` })).toBeUndefined()
    expect((await ui.findAll({ type: 'Input' })).find((i) => i.key?.startsWith('query:'))?.key).toBe(box)
    await ui.press({ key: 'clear' })
    expect(await ui.find({ key: `commit:${A}` })).toBeDefined()
    expect((await ui.findAll({ type: 'Input' })).find((i) => i.key?.startsWith('query:'))?.key).not.toBe(box)
    await ui.press({ key: 'search' })
    expect(await ui.find({ type: 'Input' })).toBeUndefined()
    await ui.unmount()
  }
})

test('author and date filters combine, and a found commit can be shown in the graph', async ($, on) => {
  const clock = mock.clock(on, { now: 1_000_000 })
  const repo = fakeRepo(on, clock)
  on('ui.focus', () => ({ value: {} }) as never)
  await $.command.run(open)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'search' })
  const key = async (name: string) => (await ui.findAll({})).find((i) => i.key?.startsWith(`${name}:`) && i.type !== 'Button')?.key as string
  await ui.input({ key: await key('author'), text: 'dyl', kind: 'change' })
  await ui.press({ key: 'name:dylan' })
  await ui.select({ key: await key('since'), value: '1.week.ago' })
  await clock.advance(400)
  expect(repo.searches.at(-1)).toMatch(/--author=dylan --since=1\.week\.ago/)
  expect(await ui.find({ type: 'Text', text: /1 commit for by dylan, last 7 days/ })).toBeDefined()
  await ui.press({ key: `commit:${A}` })
  await ui.press({ key: 'reveal' })
  expect(await ui.find({ key: `commit:${D}` })).toBeDefined()
  expect(await ui.find({ key: 'copy' })).toBeDefined()
  await ui.unmount()
})

test('the branch finder narrows by name and shows the branch in the graph', async ($, on) => {
  const clock = mock.clock(on, { now: 1_000_000 })
  fakeRepo(on, clock)
  on('ui.focus', () => ({ value: {} }) as never)
  await $.command.run(open)
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  await ui.press({ key: 'branches' })
  expect(await ui.find({ key: 'branch-row:main' })).toBeDefined()
  expect(await ui.find({ key: 'branch-row:origin/main' })).toBeUndefined()
  const box = (await ui.find({ type: 'Input' }))?.key as string
  await ui.input({ key: box, text: 'top', kind: 'change' })
  expect(await ui.find({ key: 'branch-row:main' })).toBeUndefined()
  await ui.press({ key: 'branch-row:topic' })
  expect(await ui.find({ type: 'Input' })).toBeUndefined()
  expect(await ui.find({ type: 'Text', text: /aaaaaaa/ })).toBeDefined()
  await ui.unmount()
})

test('filters are described in words, and names are suggested until one is typed whole', () => {
  expect(describe({ query: 'fix', author: 'kim', path: './src/', since: '1.day.ago' })).toBe('“fix”, by kim, in src/, last 24 hours')
  const by = (author: string) => ({ hash: '', parents: [], author, committed: 0, subject: '' })
  expect(suggestAuthors([by('Kim A'), by('Kim B'), by('Kim B'), by('Lee')], 'kim')).toEqual(['Kim B', 'Kim A'])
  expect(suggestAuthors([by('Lee')], 'lee')).toEqual([])
})

test('a pane that is open with nothing stored loads by itself', async ($, on) => {
  const clock = mock.clock(on, { now: 1_000_000 })
  fakeRepo(on, clock)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: /Loading/ })).toBeDefined()
  await clock.advance(10)
  expect(await ui.find({ type: 'Text', text: /on topic/ })).toBeDefined()
  await ui.unmount()
})

test('a commit far down is shown with the graph starting near it', async ($, on) => {
  const clock = mock.clock(on, { now: 1_000_000 })
  const repo = fakeRepo(on, clock)
  const hash = (n: number) => String(n).padStart(40, '0')
  repo.commits.splice(0, 4, ...Array.from({ length: 40 }, (_, i) => line(hash(40 - i), i === 39 ? [] : [hash(39 - i)], 1000 - i, `number ${40 - i}`)))
  repo.commits.push(line(B, [], 1, 'on topic'))
  on('ui.focus', () => ({ value: {} }) as never)
  await $.command.run(open)
  const ui = await $.ui.mount({ ...PANE, surface: 'vscode' })
  await ui.press({ key: 'branches' })
  await ui.press({ key: 'branch-row:topic' })
  expect(await ui.find({ key: `commit:${hash(40)}` })).toBeUndefined()
  expect(await ui.find({ key: `commit:${hash(1)}` })).toBeDefined()
  expect(await ui.find({ key: `commit:${B}` })).toBeDefined()
  await ui.press({ key: 'newer' })
  expect(await ui.find({ key: `commit:${hash(40)}` })).toBeDefined()
  expect(await ui.find({ key: 'newer' })).toBeUndefined()
  await ui.unmount()
})

test('the date stands above the first commit of each group, and names show only where there is room', async ($, on) => {
  const DAY = 86_400_000
  const clock = mock.clock(on, { now: 40 * DAY })
  const repo = fakeRepo(on, clock)
  const at = (days: number) => (40 - days) * 86_400
  repo.set({ commits: [line(D, [C, B], at(0), 'Merge topic'), line(C, [A], at(1), 'on main'), line(B, [A], at(1), 'on topic'), line(A, [], at(39), 'first')] })
  await $.command.run(open)
  for (const surface of ['terminal', 'desktop', 'vscode', 'mobile'] as const) {
    const wide = await $.ui.mount({ ...PANE, surface })
    for (const text of ['Today', 'Yesterday', 'January']) expect(await wide.findAll({ type: 'Text', text: new RegExp(`^${text}`) })).toHaveLength(1)
    expect(await wide.findAll({ type: 'Text', text: /^dylan$/ })).toHaveLength(4)
    await wide.unmount()
    const narrow = await $.ui.mount({ ...PANE, surface, props: { ...PANE.props, bodyColumns: 50 } })
    expect(await narrow.findAll({ type: 'Text', text: /^dylan$/ })).toHaveLength(0)
    await narrow.unmount()
  }
})

test('the graph starts narrow and widens only where its lines do', () => {
  const at = (col: number) => ({ row: { col, color: 0, segments: [] } }) as never
  expect(laneWidths([at(0), at(1), at(3), at(0), at(9)], 6)).toEqual([2, 2, 4, 4, 6])
  expect(laneWidths([at(0)], 1)).toEqual([1])
})

test('a long branch name keeps its ticket number', () => {
  expect(shortenBranch('fix/APP-1360-offline-errors-nonfatal', 24)).toBe('fix/APP-1360-offline-er…')
  expect(shortenBranch('fix/APP-1360-offline', 13)).toBe('fix/APP-1360…')
  expect(shortenBranch('feature/survey-autosave-draft', 16)).toBe('feature/…e-draft')
  expect(shortenBranch('main', 16)).toBe('main')
})

const GITHUB = 'git@github.com:o/r.git'

test('GitHub results show on every surface: marks, the pull request badge, both lists and the opened commit', async ($, on) => {
  const clock = mock.clock(on, { now: 1_000_000_000 })
  const repo = fakeRepo(on, clock)
  repo.set({ remote: GITHUB })
  await $.command.run(open)
  await clock.advance(5)
  for (const surface of ['terminal', 'desktop', 'vscode', 'mobile'] as const) {
    const ui = await $.ui.mount({ ...PANE, surface })
    expect(await ui.findAll({ type: 'Text', text: /^✗$/ })).toHaveLength(1)
    expect(await shows(ui, /^#14 Approved ?$/)).toBe(true)
    expect((await ui.find({ type: 'Button', key: 'runs' }))?.props['label']).toBe('Actions ✗')
    expect((await ui.find({ type: 'Button', key: 'pulls' }))?.props['label']).toBe('PRs 51')
    await ui.press({ key: 'pulls' })
    expect((await ui.find({ type: 'Link' }))?.props['href']).toBe('https://github.com/o/r/pull/14')
    for (const text of [/#14 · mina · topic → main/, /3h ago/, /50 more on GitHub|and 50 older/]) expect(await ui.find({ type: 'Text', text })).toBeDefined()
    await ui.press({ key: 'runs' })
    for (const text of [/CI · manual · topic/, /2h ago/, /1m 5s/]) expect(await ui.find({ type: 'Text', text })).toBeDefined()
    await ui.press({ key: 'runs' })
    await ui.press({ key: `commit:${B}` })
    for (const text of [/Checks 1 failed/, /Pull request .*Approved/]) expect(await ui.find({ type: 'Text', text })).toBeDefined()
    expect((await ui.findAll({ type: 'Link' })).map((l) => l.props['href'])).toEqual(['https://github.com/o/r/pull/14', 'https://github.com/o/r/runs/9'])
    await ui.press({ key: `commit:${B}` })
    await ui.unmount()
  }
})

test('"Show in graph" on a pull request closes the list and opens its commit', async ($, on) => {
  const clock = mock.clock(on, { now: 1_100_000_000 })
  fakeRepo(on, clock).set({ remote: GITHUB })
  await $.command.run(open)
  await clock.advance(5)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'pulls' })
  await ui.press({ key: 'pull-graph:14' })
  expect(await ui.find({ type: 'Button', key: 'pull-graph:14' })).toBeUndefined()
  expect(await ui.find({ type: 'Text', text: /Pull request .*Filter by author/ })).toBeDefined()
  await ui.unmount()
})

test('without GitHub there are no GitHub buttons and gh is never run', async ($, on) => {
  const clock = mock.clock(on, { now: 1_200_000_000 })
  const repo = fakeRepo(on, clock)
  repo.set({ remote: 'git@gitlab.com:o/r.git' })
  await $.command.run(open)
  await clock.advance(5)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await ui.find({ type: 'Button', key: 'pulls' })).toBeUndefined()
  expect(repo.asked).toHaveLength(0)
  await ui.unmount()
})

test('signed out or without gh the list says what to do, and gh is found outside the path', async ($, on) => {
  const clock = mock.clock(on, { now: 1_300_000_000 })
  const repo = fakeRepo(on, clock)
  repo.set({ remote: 'git@github.com:o/other.git', gh: 'signedOut' })
  await $.command.run(open)
  await clock.advance(5)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'pulls' })
  expect(await ui.find({ type: 'Text', text: /gh auth login/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /on topic/ })).toBeDefined()
  repo.set({ gh: 'missing' })
  await ui.press({ key: 'refresh' })
  await clock.advance(5)
  await ui.press({ key: 'pulls' })
  expect(await ui.find({ type: 'Text', text: /Install it from cli\.github\.com/ })).toBeDefined()
  repo.set({ gh: 'homebrew' })
  await ui.press({ key: 'refresh' })
  await clock.advance(5)
  await ui.press({ key: 'pulls' })
  expect(await ui.find({ type: 'Text', text: /gh auth login/ })).toBeUndefined()
  expect(await ui.find({ type: 'Text', text: /#14 · mina/ })).toBeDefined()
  await ui.unmount()
})

test('GitHub is asked again each minute only while a check runs, and not after every command', async ($, on) => {
  const clock = mock.clock(on, { now: 1_400_000_000 })
  const repo = fakeRepo(on, clock)
  on('tool.call', () => ({ result: {} }) as never)
  repo.set({ remote: 'git@github.com:o/third.git', topicState: 'PENDING' })
  await $.command.run(open)
  await clock.advance(5)
  const first = repo.asked.length
  expect(first).toBe(3)
  await $.tool.call({ tool: 'Bash', command: 'git status' })
  await clock.advance(5)
  expect(repo.asked).toHaveLength(first)
  repo.set({ topicState: 'SUCCESS' })
  await clock.advance(61_000)
  expect(repo.asked.length).toBeGreaterThan(first)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await ui.findAll({ type: 'Text', text: /^✓$/ })).toHaveLength(1)
  const done = repo.asked.length
  await clock.advance(200_000)
  expect(repo.asked).toHaveLength(done)
  await ui.unmount()
})

test('a graph kept from before an update asks GitHub by itself', async ($, on) => {
  const clock = mock.clock(on, { now: 1_500_000_000 })
  const repo = fakeRepo(on, clock)
  repo.set({ remote: 'git@github.com:o/fourth.git' })
  const commit = (hash: string, parents: string[]) => ({ hash, parents, author: 'dylan', committed: 200, subject: 'on topic' })
  const kept = { repo: '/work/kept', branch: 'main', head: B, upstream: null, remotes: [], ahead: 0, behind: 0, uncommitted: 0, untracked: 0, stashes: [], inProgress: null, commits: [commit(B, [])], labels: {}, hasMore: false, loadedAt: clock.now() }
  on('state.get', (_, e, next) => (JSON.stringify(e).includes('"view"') ? { value: { value: { shape: 'view-6', value: kept }, version: 1 } } as never : next(e)))
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await ui.find({ type: 'Button', key: 'pulls' })).toBeUndefined()
  await clock.advance(5)
  expect(await ui.find({ type: 'Button', key: 'pulls' })).toBeDefined()
  await ui.unmount()
})

test('pull and push show their exact command and run only once confirmed', async ($, on) => {
  const clock = mock.clock(on, { now: 1_600_000_000 })
  fakeRepo(on, clock).set({ remote: 'git@gitlab.com:o/r.git' })
  const ran: string[] = []
  on('tool.call', (_, e) => { ran.push((e as { command?: string }).command ?? ''); return { result: { stdout: '', stderr: '' }, text: 'done' } as never })
  await $.command.run(open)
  await clock.advance(5)
  for (const surface of ['terminal', 'desktop', 'vscode', 'mobile'] as const) {
    ran.length = 0
    const ui = await $.ui.mount({ ...PANE, surface })
    expect((await ui.find({ type: 'Button', key: 'pull' }))?.props['label']).toBe('Pull 2')
    expect((await ui.find({ type: 'Button', key: 'push' }))?.props['label']).toBe('Push 1')
    await ui.press({ key: 'pull' })
    await clock.advance(5)
    // Both sides have commits, so a fast-forward could only fail.
    expect(await ui.find({ type: 'Text', text: /^git pull --no-rebase --no-edit$/ })).toBeDefined()
    await ui.press({ key: 'push' })
    expect(await ui.find({ type: 'Text', text: /^git push origin main:main$/ })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /main is a protected branch/ })).toBeDefined()
    expect(await ui.find({ type: 'Button', key: 'push-force' })).toBeUndefined()
    await ui.press({ key: 'push-upstream' })
    expect(await ui.find({ type: 'Text', text: /^git push -u origin main:main$/ })).toBeDefined()
    await ui.press({ key: 'ask-cancel' })
    await clock.advance(5)
    expect(await ui.find({ type: 'Button', key: 'ask-run' })).toBeUndefined()
    expect(ran).toEqual([])
    await ui.press({ key: 'push' })
    await ui.press({ key: 'ask-run' })
    await clock.advance(5)
    expect(ran).toEqual(['git -C /work/demo push origin main:main'])
    expect(await ui.find({ type: 'Text', text: /^Pushed main to origin\/main\.$/ })).toBeDefined()
    await ui.press({ key: 'job-close' })
    await ui.unmount()
  }
})

test('a push that a hook or a rule stops says why, and pull needs an upstream', async ($, on) => {
  const clock = mock.clock(on, { now: 1_700_000_000 })
  const repo = fakeRepo(on, clock)
  repo.set({ remote: 'git@gitlab.com:o/r.git', upstream: '' })
  const toasts: string[] = []
  on('ui.toast', (_, e) => { toasts.push(JSON.stringify(e)); return { value: undefined } as never })
  let answer: unknown = { result: 'Error: Exit code 1', text: 'Exit code 1\nsecret found\nhint: noise', isError: true }
  on('tool.call', () => answer as never)
  await $.command.run(open)
  await clock.advance(5)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'pull' })
  await clock.advance(5)
  expect(await ui.find({ type: 'Button', key: 'ask-run' })).toBeUndefined()
  expect(toasts.join()).toContain('no upstream yet')
  for (const [next, text] of [[answer, /^secret found$/], [{ deny: 'blocked by a rule' }, /^blocked by a rule$/]] as const) {
    answer = next
    await ui.press({ key: 'push' })
    expect(await ui.find({ type: 'Text', text: /failed/ })).toBeUndefined()
    expect(await ui.find({ type: 'Text', text: /^git push -u origin main:main$/ })).toBeDefined()
    await ui.press({ key: 'ask-run' })
    await clock.advance(5)
    expect(await ui.find({ type: 'Text', text: /^Push failed:$/ })).toBeDefined()
    expect(await ui.find({ type: 'Text', text })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /noise/ })).toBeUndefined()
  }
  await ui.unmount()
})

test('fetch runs on opening, on its button and every 20 minutes, however often the pane is opened', async ($, on) => {
  const clock = mock.clock(on, { now: 1_800_000_000 })
  const repo = fakeRepo(on, clock)
  repo.set({ remote: 'git@gitlab.com:o/r.git', fetchError: 'fatal: no network' })
  await $.command.run(open)
  await clock.advance(5)
  expect(repo.fetches()).toBe(1)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: /no network/ })).toBeUndefined()
  await ui.press({ key: 'fetch' })
  await clock.advance(5)
  expect(repo.fetches()).toBe(2)
  expect(await ui.find({ type: 'Text', text: /no network/ })).toBeDefined()
  await clock.advance(20 * 60_000)
  expect(repo.fetches()).toBe(3)
  await ui.unmount()
  await $.command.run(open)
  await clock.advance(5)
  expect(repo.fetches()).toBe(4)
  await clock.advance(20 * 60_000)
  expect(repo.fetches()).toBe(5)
})

test('a repository without a remote has no fetch, pull or push', async ($, on) => {
  const clock = mock.clock(on, { now: 1_900_000_000 })
  const repo = fakeRepo(on, clock)
  await $.command.run(open)
  await clock.advance(5)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  for (const key of ['fetch', 'pull', 'push']) expect(await ui.find({ type: 'Button', key })).toBeUndefined()
  expect(repo.fetches()).toBe(0)
  await ui.unmount()
})

/** The repository with uncommitted files, opened on them. */
async function openChanges($: Parameters<Extract<Parameters<typeof test>[1], (...args: never[]) => unknown>>[0], on: On, status: string, surface: 'terminal' | 'desktop' | 'vscode' | 'mobile' = 'desktop', at = 2_000_000_000) {
  const clock = mock.clock(on, { now: at })
  const repo = fakeRepo(on, clock)
  repo.set({ status })
  const ran: string[] = []
  const answer = { now: { result: { stdout: '', stderr: '' }, text: '' } as unknown }
  on('tool.call', (_, e) => { ran.push((e as { command?: string }).command ?? ''); return answer.now as never })
  on('fs.stat', () => ({ value: { kind: 'file', size: 10, mtimeMs: 0, isLink: false, version: 1 } }) as never)
  on('fs.read', () => ({ value: 'plain text' }) as never)
  await $.command.run(open)
  const ui = await $.ui.mount({ ...PANE, surface })
  const uncommitted = (await ui.findAll({ type: 'Button' })).map((b) => String(b.key ?? b.props['key'] ?? '')).find((k) => k.startsWith('commit:') && !/^commit:[a-f0-9]{40}$/.test(k)) as string
  await ui.press({ key: uncommitted })
  const field = async () => (await ui.findAll({ type: 'Input' })).find((i) => String(i.key ?? i.props['key']).startsWith('message:'))
  return { clock, repo, ran, answer, ui, field }
}

for (const surface of ['terminal', 'desktop', 'vscode', 'mobile'] as const) test(`changes can be staged, discarded after a yes, and committed (${surface})`, async ($, on) => {
  const { clock, repo, ran, ui, field } = await openChanges($, on, ' M a.ts\0?? b.ts\0M  c.ts\0', surface)
  await ui.press({ key: 'stage:a.ts' })
  await ui.press({ key: 'unstage:c.ts' })
  expect(repo.staging).toEqual(['git add -- a.ts', 'git restore --staged -- c.ts'])
  await ui.press({ key: 'discard:b.ts' })
  expect(await ui.find({ type: 'Text', text: /^git clean -f -- b\.ts$/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /Deletes the new file b\.ts/ })).toBeDefined()
  await ui.press({ key: 'ask-cancel' })
  await clock.advance(5)
  expect(ran).toEqual([])
  await ui.press({ key: 'discard:a.ts' })
  await ui.press({ key: 'ask-run' })
  await clock.advance(5)
  expect(ran).toEqual(['git -C /work/demo restore --source=HEAD --staged --worktree -- a.ts'])
  await ui.press({ key: 'discard-all' })
  expect(await ui.find({ type: 'Text', text: /^git reset --hard HEAD$/ })).toBeDefined()
  await ui.press({ key: 'discard-clean' })
  expect(await ui.find({ type: 'Text', text: /^git reset --hard HEAD && git clean -fd$/ })).toBeDefined()
  await ui.press({ key: 'ask-cancel' })
  const input = await field()
  expect(input?.props['submitLabel']).toBe('Commit 1 staged')
  await ui.input({ key: String(input?.key ?? input?.props['key']), text: "Fix it's bug", kind: 'submit' })
  await clock.advance(5)
  expect(ran[1]).toBe(`git -C /work/demo commit -m 'Fix it'\\''s bug'`)
  expect(await ui.find({ type: 'Text', text: /^Committed 1 file\./ })).toBeDefined()
  await ui.unmount()
})

test('a secrets file is pointed out before anything is committed, and a failed commit keeps the message', async ($, on) => {
  const { clock, ran, answer, ui, field } = await openChanges($, on, '?? .env\0')
  const keyOf = async () => { const f = await field(); return String(f?.key ?? f?.props['key']) }
  expect((await field())?.props['submitLabel']).toBe('Commit 1 file')
  await ui.input({ key: await keyOf(), text: 'Add settings', kind: 'submit' })
  await clock.advance(5)
  expect(ran).toEqual([])
  expect(await ui.find({ type: 'Text', text: /\.env looks like a secrets file/ })).toBeDefined()
  expect((await field())?.props['value']).toBe('Add settings')
  answer.now = { result: 'Error', text: 'Exit code 1\nlint failed', isError: true }
  await ui.press({ key: 'ask-run' })
  await clock.advance(5)
  expect(ran).toEqual(["git -C /work/demo add -A && git -C /work/demo commit -m 'Add settings'"])
  expect(await ui.find({ type: 'Text', text: /^lint failed$/ })).toBeDefined()
  await ui.press({ key: 'job-close' })
  const row = (await ui.findAll({ type: 'Button' })).map((b) => String(b.key ?? b.props['key'])).find((k) => k.startsWith('commit:') && !/^commit:[a-f0-9]{40}$/.test(k)) as string
  await ui.press({ key: row })
  await ui.press({ key: row })
  expect((await field())?.props['value']).toBe('Add settings')
  await ui.unmount()
})

test('changes made in another window show up by themselves', async ($, on) => {
  const { clock, repo, ui, field } = await openChanges($, on, ' M a.ts\0')
  expect(await field()).toBeDefined()
  repo.set({ status: '' })
  await clock.advance(10_100)
  expect(await field()).toBeUndefined()
  expect(await ui.find({ type: 'Text', text: /Uncommitted/ })).toBeUndefined()
  await ui.unmount()
})

for (const surface of ['terminal', 'desktop', 'vscode', 'mobile'] as const) test(`branches, tags and commits offer their actions, each with its command first (${surface})`, async ($, on) => {
  const clock = mock.clock(on, { now: 2_100_000_000 })
  const repo = fakeRepo(on, clock)
  repo.set({ remote: 'git@gitlab.com:o/r.git' })
  const ran: string[] = []
  on('ui.toast', () => ({ value: undefined }) as never)
  on('ui.focus', () => ({ value: {} }) as never)
  on('tool.call', (_, e) => { ran.push((e as { command?: string }).command ?? ''); return { result: { stdout: '', stderr: '' }, text: '' } as never })
  await $.command.run(open)
  await clock.advance(5)
  const ui = await $.ui.mount({ ...PANE, surface })
  const shown = async (text: string) => expect((await ui.findAll({ type: 'Text' })).map((t) => t.text)).toContain(text)
  await ui.press({ key: `commit:${B}` })
  const isDesktop = surface === 'desktop'
  const choose = async (label: string, key: string) => { if (isDesktop) await ui.press({ key: 'more' }); await ui.press({ key: isDesktop ? `menu:${label}` : key }) }
  if (!isDesktop) {
    await ui.press({ key: 'act:topic:Check out' })
    await shown('git checkout topic --')
  }
  await choose('Merge topic into main…', 'act:topic:Merge')
  await ui.press({ key: 'act-no-ff' })
  await shown('git merge --no-edit --no-ff topic')
  await choose('Delete topic…', 'act:topic:Delete')
  await ui.press({ key: 'act-force' })
  await shown('git branch -D topic')
  await ui.press({ key: `act:${B.slice(0, 7)}:New branch` })
  await ui.input({ key: 'act-name', text: 'bad', kind: 'change' })
  // As in the panel, that dialog shows no command.
  if (!isDesktop) await shown('git checkout -b bad bbbbbbb')
  await ui.press({ key: 'ask-run' })
  await clock.advance(5)
  expect(await ui.find({ type: 'Text', text: /"bad" is not a valid branch name/ })).toBeDefined()
  expect(ran).toEqual([])
  repo.set({ taken: 'fix/one' })
  await ui.input({ key: 'act-name', text: 'fix/one', kind: 'submit' })
  await clock.advance(5)
  expect(await ui.find({ type: 'Text', text: /already a branch called fix\/one/ })).toBeDefined()
  await ui.input({ key: 'act-name', text: 'fix/two', kind: 'submit' })
  await clock.advance(5)
  expect(ran).toEqual([`git -C /work/demo checkout -b fix/two ${B}`])
  expect(await ui.find({ type: 'Text', text: /^Created fix\/two and checked it out\.$/ })).toBeDefined()
  await ui.press({ key: `act:${B.slice(0, 7)}:Reset` })
  expect(await ui.find({ type: 'Text', text: /2 commits leave the branch/ })).toBeDefined()
  await ui.select({ key: 'act-mode', value: 'hard' })
  await shown('git reset --hard bbbbbbb')
  await ui.press({ key: `commit:${B}` })
  await ui.press({ key: `commit:${D}` })
  // main is protected and checked out: nothing that would rename, delete or merge it.
  const keys = (await ui.findAll({ type: 'Button' })).map((b) => String(b.key ?? b.props['key'])).filter((k) => k.startsWith('act:main:'))
  expect(keys).toEqual([])
  await ui.unmount()
})

test('a stash has its own row, and a stopped merge offers the way out', async ($, on) => {
  const clock = mock.clock(on, { now: 2_200_000_000 })
  const repo = fakeRepo(on, clock)
  repo.set({ stash: ['stash@{0}', N, `${B} ${A}`, '250', 'On topic: half done'].join(F), midway: 'MERGE_HEAD' })
  const ran: string[] = []
  on('ui.toast', () => ({ value: undefined }) as never)
  on('tool.call', (_, e) => { ran.push((e as { command?: string }).command ?? ''); return { result: { stdout: '', stderr: '' }, text: '' } as never })
  await $.command.run(open)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: /^half done$/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /Merge in progress\./ })).toBeDefined()
  await ui.press({ key: `commit:${N}` })
  await ui.press({ key: 'act:stash@{0}:Pop' })
  await ui.press({ key: 'ask-run' })
  await clock.advance(5)
  await ui.press({ key: 'abort' })
  await ui.press({ key: 'ask-run' })
  await clock.advance(5)
  expect(ran).toEqual(["git -C /work/demo stash pop 'stash@{0}'", 'git -C /work/demo merge --abort'])
  await ui.unmount()
})

test('settings of another version cannot break the pane', () => {
  expect(parseSettings({ colors: 'mono', dates: 'maybe', ci: 7, unknown: 1, protect: 'main' })).toEqual({ ...parseSettings(undefined), colors: 'mono', protect: 'main' })
  expect(parseSettings('nonsense')).toEqual(parseSettings(undefined))
})

for (const surface of ['terminal', 'desktop', 'vscode', 'mobile'] as const) test(`each setting changes what is drawn and is remembered (${surface})`, async ($, on) => {
  const clock = mock.clock(on, { now: 2_300_000_000 })
  const repo = fakeRepo(on, clock)
  repo.commits[0] = line(D, [C, B], 400, 'Merge pull request #7 from someone/fix/login')
  repo.set({ remote: `git@github.com:o/set-${surface}.git` })
  on('ui.toast', () => ({ value: undefined }) as never)
  const ran: string[] = []
  on('tool.call', (_, e) => { ran.push((e as { command?: string }).command ?? ''); return { result: { stdout: '', stderr: '' }, text: '' } as never })
  await $.command.run(open)
  await clock.advance(5)
  const ui = await $.ui.mount({ ...PANE, surface })
  const has = (text: RegExp) => shows(ui, text)
  const look = async () => JSON.stringify((await ui.findAll({ type: surface === 'terminal' ? 'Text' : 'Svg' })).map((x) => x.props))
  await ui.press({ key: 'settings' })
  let before = await look()
  await ui.press({ key: 'set:colors:mono' })
  expect(await look()).not.toBe(before)
  before = await look()
  await ui.press({ key: 'set:appearance:light' })
  expect(await look()).not.toBe(before)
  if (surface !== 'terminal') for (const dot of ['glow', 'rim', 'bullseye', 'none']) { before = await look(); await ui.press({ key: `set:headDot:${dot}` }); expect(await look()).not.toBe(before) }
  expect(await has(/^This month$/)).toBe(true)
  await ui.press({ key: 'set:dates:false' })
  expect(await has(/^This month$/)).toBe(false)
  expect(await has(/#7/)).toBe(true)
  await ui.press({ key: 'set:numbers:false' })
  expect(await has(/#7/)).toBe(false)
  expect(await has(/fix\/login/)).toBe(true)
  expect(await has(/✗/)).toBe(true)
  await ui.press({ key: 'set:ci:inline' })
  expect(await has(/✗/)).toBe(true)
  await ui.press({ key: 'set:ci:off' })
  expect(await has(/✗/)).toBe(false)
  expect(await ui.find({ type: 'Button', key: 'pulls' })).toBeUndefined()
  expect(await has(/origin/)).toBe(true)
  await ui.press({ key: 'set:remotes:false' })
  expect(repo.logs.at(-1)).not.toContain('--remotes')
  expect(await has(/^origin(\/main)? ?$/)).toBe(false)
  if (surface === 'desktop') await ui.press({ key: 'page:protected' })
  const field = (await ui.findAll({ type: 'Input' })).map((x) => String(x.key ?? x.props['key'])).find((k) => k.startsWith('set:protect')) as string
  await ui.input({ key: field, text: 'topic', kind: 'submit' })
  expect(repo.kept.get('settings')).toEqual({ ...parseSettings(undefined), colors: 'mono', appearance: 'light', headDot: surface === 'terminal' ? 'diamond' : 'none', dates: false, numbers: false, ci: 'off', remotes: false, protect: surface === 'desktop' ? `${parseSettings(undefined).protect}, topic` : 'topic' })
  await ui.press({ key: 'settings' })
  await ui.press({ key: `commit:${B}` })
  if (surface === 'desktop') await ui.press({ key: 'more' })
  expect(await ui.find({ type: 'Button', key: surface === 'desktop' ? 'checkout' : 'act:topic:Check out' })).toBeDefined()
  expect(await ui.find({ type: 'Button', key: 'act:topic:Delete' })).toBeUndefined()
  await ui.unmount()
})

test('without the question only a safe push runs at once', async ($, on) => {
  const clock = mock.clock(on, { now: 2_400_000_000 })
  const repo = fakeRepo(on, clock)
  repo.set({ remote: 'git@gitlab.com:o/r.git' })
  repo.kept.set('settings', { confirm: false, protect: '' })
  const ran: string[] = []
  on('tool.call', (_, e) => { ran.push((e as { command?: string }).command ?? ''); return { result: { stdout: '', stderr: '' }, text: '' } as never })
  await $.command.run(open)
  await clock.advance(5)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  // One commit to push and two to pull: neither is safe.
  await ui.press({ key: 'push' })
  await clock.advance(5)
  expect(ran).toEqual([])
  expect(await ui.find({ type: 'Button', key: 'ask-run' })).toBeDefined()
  repo.set({ counts: '1\t0' })
  await ui.press({ key: 'refresh' })
  await ui.press({ key: 'push' })
  await ui.press({ key: 'push' })
  await clock.advance(5)
  expect(ran).toEqual(['git -C /work/demo push origin main:main'])
  await ui.unmount()
})

test('pull fetches first: new commits come in at once, and nothing new needs no question', async ($, on) => {
  const clock = mock.clock(on, { now: 2_450_000_000 })
  const repo = fakeRepo(on, clock)
  repo.set({ remote: 'git@gitlab.com:o/r.git', counts: '0\t0' })
  repo.kept.set('settings', { confirm: false })
  const ran: string[] = []
  on('tool.call', (_, e) => { ran.push((e as { command?: string }).command ?? ''); return { result: { stdout: '', stderr: '' }, text: '' } as never })
  await $.command.run(open)
  await clock.advance(5)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const pull = async (ms = 5) => { await ui.press({ key: 'pull' }); await clock.advance(ms) }
  await pull()
  expect(ran).toEqual([])
  expect(await ui.find({ type: 'Text', text: /^Already up to date\.$/ })).toBeDefined()
  // Not known before the press: a teammate's two commits.
  repo.set({ onFetch: () => { repo.set({ counts: '0\t2' }) } })
  await pull()
  expect(ran.splice(0)).toEqual(['git -C /work/demo pull --ff-only --no-edit'])
  // Another app fetches at the same moment: tried again, not reported.
  let tries = 0
  repo.set({ onFetch: () => (++tries < 3 ? "error: cannot lock ref 'refs/remotes/origin/main': is at 1 but expected 2" : undefined) })
  await pull(2000)
  expect(tries).toBe(3)
  expect(ran.splice(0)).toHaveLength(1)
  repo.set({ onFetch: () => 'fatal: unable to access the remote' })
  await pull()
  expect(ran).toEqual([])
  expect(await ui.find({ type: 'Text', text: /unable to access the remote/ })).toBeDefined()
  await ui.unmount()
})

test('a pull pressed while the pane fetches on its own waits for it', async ($, on) => {
  const clock = mock.clock(on, { now: 2_460_000_000 })
  const repo = fakeRepo(on, clock)
  let finish = () => {}
  repo.set({ remote: 'git@gitlab.com:o/r.git', counts: '0\t2', hold: (argv) => argv.includes('--all') ? new Promise<void>((done) => { finish = done }) : undefined })
  repo.kept.set('settings', { confirm: false })
  const toasts: string[] = [], ran: string[] = []
  on('ui.toast', (_, e) => { toasts.push(JSON.stringify(e)); return { value: undefined } as never })
  on('tool.call', (_, e) => { ran.push((e as { command?: string }).command ?? ''); return { result: { stdout: '', stderr: '' }, text: '' } as never })
  await $.command.run(open)
  await clock.advance(5)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'pull' })
  await clock.advance(5)
  expect(ran).toEqual([])
  finish()
  await clock.advance(5)
  expect(toasts).toEqual([])
  expect(ran).toEqual(['git -C /work/demo pull --ff-only --no-edit'])
  await ui.unmount()
})

test('a question opened while a pull fetches stays, and a fetch that hangs holds nothing up for long', async ($, on) => {
  const clock = mock.clock(on, { now: 2_470_000_000 })
  const repo = fakeRepo(on, clock)
  let finish = () => {}
  repo.set({ remote: 'git@gitlab.com:o/r.git', counts: '0\t2', onFetch: () => new Promise<void>((done) => { finish = done }) })
  repo.kept.set('settings', { confirm: false })
  const ran: string[] = [], toasts: string[] = []
  on('ui.toast', (_, e) => { toasts.push(JSON.stringify(e)); return { value: undefined } as never })
  on('ui.focus', () => ({ value: {} }) as never)
  on('tool.call', (_, e) => { ran.push((e as { command?: string }).command ?? ''); return { result: { stdout: '', stderr: '' }, text: '' } as never })
  await $.command.run(open)
  await clock.advance(5)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: `commit:${B}` })
  await ui.press({ key: 'pull' })
  await clock.advance(5)
  await ui.press({ key: `act:${B.slice(0, 7)}:New branch` })
  finish()
  await clock.advance(50)
  expect(await ui.find({ key: 'act-name' })).toBeDefined()
  expect(toasts.join()).toContain('press Pull again')
  expect(ran).toEqual([])
  await ui.press({ key: 'ask-cancel' })
  // The pane's own fetch never comes back.
  repo.set({ onFetch: null, hold: (argv) => argv.includes('--all') ? new Promise<void>(() => {}) : undefined })
  await ui.press({ key: 'fetch' })
  await clock.advance(5)
  await ui.press({ key: 'pull' })
  await clock.advance(12_000)
  expect(ran).toEqual(['git -C /work/demo pull --ff-only --no-edit'])
  await ui.unmount()
})

test('a fetch that ends does not replace the message of what failed meanwhile, and Pull takes the place of an open Push', async ($, on) => {
  const clock = mock.clock(on, { now: 2_475_000_000 })
  const repo = fakeRepo(on, clock)
  repo.set({ remote: 'git@gitlab.com:o/r.git' })
  on('tool.call', () => ({ deny: 'blocked by a rule' }) as never)
  await $.command.run(open)
  await clock.advance(5)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  let finish = () => {}
  repo.set({ hold: (argv) => argv.includes('--all') ? new Promise<void>((done) => { finish = done }) : undefined })
  await ui.press({ key: 'fetch' })
  await clock.advance(5)
  await ui.press({ key: `commit:${B}` })
  await ui.press({ key: `act:${B.slice(0, 7)}:Revert` })
  await ui.press({ key: 'ask-run' })
  await clock.advance(5)
  expect(await ui.find({ type: 'Text', text: /^Revert failed:$/ })).toBeDefined()
  finish()
  await clock.advance(5000)
  expect(await ui.find({ type: 'Text', text: /^Revert failed:$/ })).toBeDefined()
  await ui.press({ key: 'job-close' })
  await ui.press({ key: 'push' })
  await ui.press({ key: 'pull' })
  await clock.advance(5)
  expect(await ui.find({ type: 'Text', text: /^git pull --no-rebase --no-edit$/ })).toBeDefined()
  await ui.unmount()
})

test('a force push names the commit it may replace', async ($, on) => {
  const clock = mock.clock(on, { now: 2_480_000_000 })
  const repo = fakeRepo(on, clock)
  repo.set({ remote: 'git@gitlab.com:o/r.git' })
  repo.kept.set('settings', { protect: '' })
  await $.command.run(open)
  await clock.advance(5)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'push' })
  await ui.press({ key: 'push-force' })
  expect(await ui.find({ type: 'Text', text: /^git push --force-with-lease=main:ddddddd origin$|^git push --force-with-lease=main:ddddddd origin main:main$/ })).toBeDefined()
  await ui.unmount()
})

test('one branch alone, changed files in folders, and auto fetch off', async ($, on) => {
  const clock = mock.clock(on, { now: 2_500_000_000 })
  const repo = fakeRepo(on, clock)
  repo.set({ remote: 'git@gitlab.com:o/r.git' })
  repo.kept.set('settings', { fetchMinutes: 0, files: 'tree' })
  await $.command.run(open)
  await clock.advance(3 * 3_600_000)
  expect(repo.fetches()).toBe(1)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'branches' })
  await ui.press({ key: 'branch-row:topic' })
  expect(repo.logs.at(-1)).toMatch(/ topic --$/)
  expect(await ui.find({ key: 'branch-all' })).toBeUndefined()
  await ui.press({ key: 'branches' })
  await ui.press({ key: 'branch-all' })
  expect(repo.logs.at(-1)).toContain('--branches')
  await ui.press({ key: `commit:${D}` })
  expect(await ui.find({ type: 'Button', key: 'file:src/app.ts' })).toBeDefined()
  await ui.press({ key: 'dir:src' })
  expect(await ui.find({ type: 'Button', key: 'file:src/app.ts' })).toBeUndefined()
  expect(await ui.find({ type: 'Button', key: 'file:logo.png' })).toBeDefined()
  await ui.unmount()
})

test('a theme brings its colors, and settings from before themes still work', () => {
  const s = parseSettings(undefined)
  expect([lookOf(s), lineColors(s, 'dark')]).toEqual([null, 'clear-glass'])
  expect(parseSettings({ colors: 'clear-glass' }).colors).toBe('theme')
  expect(parseSettings({ colors: 'mono' })).toEqual({ ...s, colors: 'mono' })
  expect(lineColors({ ...s, theme: 'tokyo' }, 'dark')).toBe('tokyo')
  expect(lineColors({ ...s, theme: 'tokyo', colors: 'mono' }, 'dark')).toBe('mono')
  expect(lookOf({ ...s, theme: 'charcoal', appearance: 'light' })?.bg).toBe('#fcfcfb')
  expect(lookOf({ ...s, theme: 'midnight', appearance: 'light' })?.bg).toBe('#0b0b0c')
  // Only Claude knows its mode, so following it means keeping its background.
  expect(lookOf({ ...s, theme: 'charcoal' })).toBeNull()
  const look = lookOf({ ...s, theme: 'tokyo' })
  expect(look && [textColor(look, {}), textColor(look, { dimColor: true }), textColor(look, { color: 'success' }), textColor(look, { color: '#123456' })]).toEqual(['#d3ddfa', '#8891b5', '#9ece6a', '#123456'])
})

test('a theme colors the background on the desktop, and only the lines elsewhere', async ($, on) => {
  const repo = fakeRepo(on, mock.clock(on, { now: 1_000_000 }))
  repo.kept.set('settings', { theme: 'tokyo' })
  await $.command.run(open)
  for (const surface of ['desktop', 'vscode', 'mobile', 'terminal'] as const) {
    const ui = await $.ui.mount({ ...PANE, surface })
    const boxes = (await ui.findAll({ type: 'Box' })).filter((b) => b.props['backgroundColor'] === '#171925')
    expect(boxes).toHaveLength(surface === 'desktop' ? 1 : 0)
    const drawn = JSON.stringify((await ui.findAll({ type: surface === 'terminal' ? 'Text' : 'Svg' })).map((x) => x.props))
    expect(drawn).toContain('#7aa2f7')
    await ui.unmount()
  }
})

test('an open pane that still holds settings from before a new one was added keeps drawing', async ($, on) => {
  const clock = mock.clock(on, { now: 1_000_000 })
  fakeRepo(on, clock)
  const { theme: _, files: __, ...old } = parseSettings({ colors: 'mono' })
  const kept = { repo: '/work/kept', branch: 'main', head: B, upstream: null, remotes: [], ahead: 0, behind: 0, uncommitted: 0, untracked: 0, stashes: [], inProgress: null,
    commits: [{ hash: B, parents: [], author: 'dylan', committed: 200, subject: 'on topic' }], labels: {}, hasMore: false, loadedAt: clock.now() }
  const held = (shape: string, value: unknown) => ({ value: { value: { shape, value }, version: 1 } }) as never
  on('state.get', (_e, e, next) => { const at = JSON.stringify(e); return at.includes('"settings"') ? held('settings-1', old) : at.includes('"view"') ? held('view-6', kept) : next(e) })
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: /on topic/ })).toBeDefined()
  await ui.unmount()
})

test('labels and tools fit what they hold, and take the colors given', () => {
  const paint = { isLight: false, strong: '#ececec', muted: '#9a9a9a', card: '#262626', accent: null }
  expect(shortName('fix/APP-1423-manual-input-comma')).toBe('fix/…1423-manual-input')
  expect(shortName('main')).toBe('main')
  const short = pillSvg('branch', 'dev', '#6ea8fe', paint), long = pillSvg('branch', 'feature/' + 'x'.repeat(90), '#6ea8fe', paint, 190)
  expect([short.height, short.width < 60, long.width <= 190, long.source.includes('…')]).toEqual([18, true, true, true])
  expect(pillSvg('remote', '', '#6ea8fe', paint).source).not.toContain('<text')
  expect(pillSvg('current', 'main', '#6ea8fe', { ...paint, accent: { fill: '#e4e5e8', text: '#141517' } }).source).toContain('#e4e5e8')
  // A branch may be called almost anything, so its name must not become markup.
  expect(pillSvg('branch', 'a<b>&"c', '#6ea8fe', paint).source).not.toMatch(/a<b>/)
  expect(toolSvg({ icon: 'pull', text: 'Pull', count: 12, side: 'middle' }, paint).source).toContain('>12<')
})

test('every picture on the desktop stands in a box of its height, or the scroll position jumps without end', async ($, on) => {
  const clock = mock.clock(on, { now: 2_600_000_000 })
  const repo = fakeRepo(on, clock)
  repo.set({ remote: 'git@github.com:o/still.git', status: ' M a.ts\0', stash: ['stash@{0}', N, `${B} ${A}`, '250', 'On topic: x'].join(F) })
  await $.command.run(open)
  await clock.advance(5)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'settings' })
  await ui.press({ key: `commit:${B}` })
  const pictures = await ui.findAll({ type: 'Svg' })
  const boxes = (await ui.findAll({ type: 'Box' })).map((b) => b.props['height'])
  // The long lines beside a tall row are out of the flow, so they need none.
  for (const px of new Set(pictures.map((x) => Number(x.props['height'])).filter((h) => h !== 600))) {
    const held = boxes.filter((h) => typeof h === 'number' && Math.abs(h * 20 - px) < 0.01).length
    expect([px, held >= pictures.filter((x) => x.props['height'] === px).length]).toEqual([px, true])
  }
  await ui.unmount()
})

test('a pane that was open comes back after an update', async ($, on) => {
  const clock = mock.clock(on, { now: 2_700_000_000 })
  const repo = fakeRepo(on, clock)
  on('session.start', () => ({ cwd: '/work/demo' }) as never)
  await $.session.start({ source: 'startup', cwd: '/work/demo' } as never)
  await clock.advance(1100)
  expect(repo.opens()).toBe(0)
  await $.command.run(open)
  expect(repo.opens()).toBe(1)
  await $.session.start({ source: 'startup', cwd: '/work/demo' } as never)
  await clock.advance(1100)
  expect(repo.opens()).toBe(2)
})

test('on the desktop the settings float over the graph, and protected branches come and go one by one', async ($, on) => {
  const clock = mock.clock(on, { now: 2_800_000_000 })
  const repo = fakeRepo(on, clock)
  repo.kept.set('settings', { protect: 'main, dev', confirm: true })
  await $.command.run(open)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const saved = () => repo.kept.get('settings') as Record<string, unknown>
  const floats = async () => (await ui.findAll({ type: 'Box' })).some((b) => b.props['position'] === 'absolute' && b.props['right'] === 0 && b.props['width'] !== undefined)
  expect(await floats()).toBe(false)
  await ui.press({ key: 'settings' })
  expect(await floats()).toBe(true)
  await ui.press({ key: 'set:confirm:false' })
  expect(saved()['confirm']).toBe(false)
  await ui.press({ key: 'set:confirm:true' })
  expect(saved()['confirm']).toBe(true)
  await ui.press({ key: 'page:protected' })
  await ui.press({ key: 'unprotect:dev' })
  expect(saved()['protect']).toBe('main')
  await ui.input({ key: 'set:protect:1', text: 'main, release/*', kind: 'submit' })
  expect(saved()['protect']).toBe('main, release/*')
  await ui.press({ key: 'page:all' })
  // Opening a commit closes the menu, which would hide it.
  await ui.press({ key: `commit:${B}` })
  expect(await floats()).toBe(false)
  await ui.unmount()
})

test('chips break into lines as wide as the menu', () => {
  expect(chipLines([100, 100, 100, 100], (x) => x)).toEqual([[100, 100, 100], [100]])
  expect(chipLines([400, 10], (x) => x)).toEqual([[400], [10]])
})

test('no saved setting can make the desktop pane unreadable: its pictures hold a dark and a light drawing', async ($, on) => {
  const repo = fakeRepo(on, mock.clock(on, { now: 1_000_000 }))
  const pictures = async (settings: object) => {
    repo.kept.set('settings', settings)
    await $.command.run(open)
    const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
    const all = (await ui.findAll({ type: 'Svg' })).map((x) => String(x.props['source'])).filter((x) => x.length > 200)
    await ui.unmount()
    return all
  }
  const own = await pictures({ colors: 'mono' })
  expect(own.length).toBeGreaterThan(5)
  expect(own.every((x) => x.includes('prefers-color-scheme:light'))).toBe(true)
  expect((await pictures({ colors: 'mono', appearance: 'light' })).some((x) => x.includes('prefers-color-scheme'))).toBe(false)
  // A theme has a background of its own, so one drawing is enough.
  const tokyo = await pictures({ theme: 'tokyo', appearance: 'light' })
  expect(tokyo.some((x) => x.includes('prefers-color-scheme'))).toBe(false)
  expect(tokyo.join('')).toContain('#7aa2f7')
})

test('Light or dark works as in the Orca panel: a choice where a theme has both, switched off where it is always dark', async ($, on) => {
  const repo = fakeRepo(on, mock.clock(on, { now: 1_000_000 }))
  await $.command.run(open)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const saved = () => repo.kept.get('settings') as Record<string, unknown>
  const choices = async () => (await ui.findAll({ type: 'Button' })).map((b) => String(b.key ?? b.props['key'])).filter((k) => k.startsWith('set:appearance:'))
  const background = async (color: string) => (await ui.findAll({ type: 'Box' })).some((b) => b.props['backgroundColor'] === color)
  await ui.press({ key: 'settings' })
  for (const [theme, light] of [['claude', '#faf9f5'], ['clear-glass', '#f3f4f6'], ['charcoal', '#fcfcfb']] as const) {
    await ui.press({ key: `set:theme:${theme}` })
    expect(await choices()).toEqual(['set:appearance:auto', 'set:appearance:light', 'set:appearance:dark'])
    await ui.press({ key: 'set:appearance:light' })
    expect(await background(light)).toBe(true)
  }
  for (const theme of ['frosted-glass', 'midnight', 'tokyo'] as const) {
    await ui.press({ key: `set:theme:${theme}` })
    expect(await choices()).toEqual([])
    expect((await ui.findAll({ type: 'Svg' })).some((x) => x.props['alt'] === `light: ${theme} is always dark`)).toBe(true)
  }
  // The choice is kept for the next theme that has a light version.
  expect(saved()['appearance']).toBe('light')
  await ui.unmount()
})

test('on the desktop the pull requests and workflow runs float over the graph, one at a time', async ($, on) => {
  const clock = mock.clock(on, { now: 2_900_000_000 })
  fakeRepo(on, clock).set({ remote: 'git@github.com:o/float.git' })
  await $.command.run(open)
  await clock.advance(5)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const cards = async () => (await ui.findAll({ type: 'Box' })).filter((b) => b.props['position'] === 'absolute' && b.props['overflow'] !== 'hidden' && (b.props['right'] === 0 || b.props['left'] === 0) && b.props['top'] !== 0).length
  const has = async (text: RegExp) => (await ui.find({ type: 'Text', text })) !== undefined
  expect(await cards()).toBe(0)
  await ui.press({ key: 'pulls' })
  expect([await cards(), await has(/^Open pull requests$/), await has(/^Actions$/)]).toEqual([1, true, false])
  await ui.press({ key: 'runs' })
  expect([await cards(), await has(/^Open pull requests$/), await has(/^Actions$/)]).toEqual([1, false, true])
  await ui.press({ key: 'runs' })
  expect(await cards()).toBe(0)
  await ui.unmount()
})

test('a refresh you asked for spins its icon and runs the bar for 0.6 s, a quiet one does not', async ($, on) => {
  const clock = mock.clock(on, { now: 2_600_000_000 })
  fakeRepo(on, clock)
  await $.command.run(open)
  await clock.advance(5)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const moving = async () => (await ui.findAll({ type: 'Svg' })).map((x) => String(x.props['source'])).filter((x) => x.includes('infinite')).map((x) => (x.includes('class="load"') ? 'bar' : 'icon')).sort()
  expect(await moving()).toEqual([])
  await ui.press({ key: 'refresh' })
  expect(await moving()).toEqual(['bar', 'icon'])
  await clock.advance(500)
  expect(await moving()).toEqual(['bar', 'icon'])
  await clock.advance(200)
  expect(await moving()).toEqual([])
  await $.command.run(open)
  await clock.advance(5)
  expect(await moving()).toEqual([])
  await ui.unmount()
})

test('a click outside a floating card closes it, and so do the other buttons', async ($, on) => {
  const clock = mock.clock(on, { now: 2_700_000_000 })
  fakeRepo(on, clock).set({ remote: 'git@github.com:o/outside.git' })
  await $.command.run(open)
  await clock.advance(5)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const isOn = async () => (await ui.find({ type: 'Button', key: 'outside' })) !== undefined
  expect(await isOn()).toBe(false)
  for (const card of ['settings', 'pulls', 'runs']) {
    for (const away of ['outside', 'outside-tools', 'refresh', 'fetch', card]) {
      await ui.press({ key: card })
      expect(await isOn()).toBe(true)
      await ui.press({ key: away })
      expect(await isOn()).toBe(false)
      await clock.advance(700)
    }
  }
  // A choice inside the card leaves it open.
  await ui.press({ key: 'settings' })
  await ui.press({ key: 'set:dates:false' })
  expect(await isOn()).toBe(true)
  await ui.unmount()
})

test('the open commit stays until the next one is ready, and the last one pressed wins', async ($, on) => {
  const waiting = new Map<string, () => void>()
  const repo = fakeRepo(on, mock.clock(on, { now: 1_000_000 }))
  await $.command.run(open)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: `commit:${D}` })
  repo.set({ hold: (argv) => {
    const hash = [B, C].find((h) => argv.includes(h))
    return hash && argv.includes('show') ? new Promise<void>((done) => waiting.set(hash, done)) : undefined
  } })
  const first = ui.press({ key: `commit:${C}` })
  for (let i = 0; i < 2000 && !waiting.has(C); i++) await Promise.resolve()
  expect(await shows(ui, /Why it was merged/)).toBe(true)
  expect(await shows(ui, /Loading/)).toBe(false)
  const second = ui.press({ key: `commit:${B}` })
  for (let i = 0; i < 2000 && !waiting.has(B); i++) await Promise.resolve()
  waiting.get(B)?.()
  await second
  waiting.get(C)?.()
  await first
  expect(await shows(ui, /Why it was merged/)).toBe(false)
  expect(await shows(ui, new RegExp(B.slice(0, 10)))).toBe(true)
  await ui.unmount()
})

test('on the desktop an open commit is the card of the Orca panel', async ($, on) => {
  const repo = fakeRepo(on, mock.clock(on, { now: 1_000_000 }))
  on('ui.toast', () => ({ value: undefined }) as never)
  await $.command.run(open)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: `commit:${B}` })
  const keys = (await ui.findAll({ type: 'Button' })).map((b) => String(b.key ?? b.props['key'])).filter((k) => k.startsWith('act:bbbbbbb:'))
  expect(keys).toEqual(['New branch', 'New tag', 'Cherry-pick', 'Revert', 'Reset'].map((x) => `act:bbbbbbb:${x}`))
  const checkouts = async () => (await ui.findAll({ type: 'Button' })).filter((b) => b.props['label'] === 'Check out').length
  expect(await checkouts()).toBe(1)
  expect(await shows(ui, /files changed/)).toBe(true)
  await ui.press({ key: 'files:tree' })
  expect(await ui.find({ key: 'dir:src' })).toBeDefined()
  expect((repo.kept.get('settings') as Record<string, unknown>)['files']).toBe('tree')
  await ui.press({ key: 'files:list' })
  expect(await ui.find({ key: 'dir:src' })).toBeUndefined()
  await ui.press({ key: 'close-details' })
  expect(await shows(ui, /files changed/)).toBe(false)
  await ui.unmount()
})

test('one press on Check out in the card switches to the branch', async ($, on) => {
  const clock = mock.clock(on, { now: 2_750_000_000 })
  fakeRepo(on, clock).set({ remote: 'git@gitlab.com:o/r.git' })
  const ran: string[] = []
  on('tool.call', (_, e) => { ran.push((e as { command?: string }).command ?? ''); return { result: { stdout: '', stderr: '' }, text: '' } as never })
  on('ui.toast', () => ({ value: undefined }) as never)
  await $.command.run(open)
  await clock.advance(5)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: `commit:${B}` })
  await ui.press({ key: 'checkout' })
  await clock.advance(1000)
  expect(ran).toEqual(['git -C /work/demo checkout topic --'])
  await ui.unmount()
})

test('two quick presses on a branch label switch to it, and one does nothing', async ($, on) => {
  const clock = mock.clock(on, { now: 2_750_000_000 })
  fakeRepo(on, clock).set({ remote: 'git@gitlab.com:o/r.git' })
  const ran: string[] = []
  on('tool.call', (_, e) => { ran.push((e as { command?: string }).command ?? ''); return { result: { stdout: '', stderr: '' }, text: '' } as never })
  on('ui.toast', () => ({ value: undefined }) as never)
  await $.command.run(open)
  await clock.advance(5)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const isOpened = async () => (await ui.find({ key: 'close-details' })) !== undefined
  const topic = { key: `label:${B}:topic` }
  await ui.press(topic)
  await clock.advance(600)
  expect(await isOpened()).toBe(false)
  // Too slow for a double-click: this is a first press again.
  await ui.press(topic)
  await clock.advance(5)
  expect(ran).toEqual([])
  await clock.advance(395)
  await ui.press(topic)
  await clock.advance(1000)
  expect(ran.splice(0)).toEqual(['git -C /work/demo checkout topic --'])
  expect(await isOpened()).toBe(false)
  // A press on another label in between starts over.
  for (const key of [topic.key, `label:${D}:origin/main`, topic.key]) await ui.press({ key })
  await clock.advance(1000)
  expect(ran).toEqual([])
  // A commit that is open stays open.
  await ui.press({ key: `commit:${D}` })
  await ui.press({ key: `label:${D}:origin/main` })
  await ui.press({ key: `label:${D}:origin/main` })
  await clock.advance(1000)
  expect(ran).toEqual(['git -C /work/demo checkout -b main --track refs/remotes/origin/main'])
  expect(await isOpened()).toBe(true)
  // The current branch and tags have no button of their own: the row under them opens the commit.
  const keys = (await ui.findAll({ type: 'Button' })).map((x) => String(x.key ?? x.props['key'])).filter((k) => k.startsWith('label:'))
  expect(keys).toEqual([`label:${D}:origin/main`, topic.key])
  await ui.unmount()
})

test('a card has one way to check out, and its menu holds the rest', () => {
  const commit = { hash: B, parents: [A], subject: 'on topic' }
  const repo = { head: D, branch: 'main', remotes: ['origin'] } as unknown as Parameters<typeof offers>[2]
  const label = (name: string, kind: 'branch' | 'remote' | 'current' | 'tag') => ({ name, text: name, kind })
  const card = (labels: ReturnType<typeof label>[], v = repo) => {
    const { branch, main } = cardOffers(offers(commit, labels, v), v.branch)
    return { branch: branch?.kind === 'checkoutRef' ? branch.ref : null, main: main.list.map((x) => x.label) }
  }
  const menu = (labels: ReturnType<typeof label>[], v = repo) => menuOf(commit, labels, v).map((x) => (x ? `${x.label}${x.isLocked ? ' (locked)' : ''}` : '-'))
  expect(card([label('fix/a', 'branch'), label('origin/fix/a', 'remote')])).toEqual({ branch: 'fix/a', main: ['New branch', 'New tag', 'Cherry-pick', 'Revert', 'Reset'] })
  expect(card([label('origin/fix/b', 'remote')]).branch).toBe('origin/fix/b')
  // Without a branch the button checks out the commit itself, with a question first.
  expect(card([])).toEqual({ branch: null, main: ['New branch', 'New tag', 'Check out', 'Cherry-pick', 'Revert', 'Reset'] })
  expect(menu([label('fix/a', 'branch'), label('v1', 'tag')])).toEqual([
    'Check out fix/a', 'Check out this commit (detached)…', '-', 'Create branch here…', 'Create tag here…', '-',
    'Merge fix/a into main…', 'Rebase main onto fix/a…', 'Cherry-pick…', 'Revert…', 'Reset main to here…', '-',
    'Copy commit hash', 'Copy subject', 'Copy name "fix/a"', 'Show fix/a only', 'Copy name "v1"', '-',
    'Push fix/a…', 'Rename fix/a…', 'Delete fix/a…', '-', 'Push tag v1 to origin…', 'Delete tag v1…'
  ])
  // On the checked-out, protected branch: nothing to switch to or merge, and its name stays.
  const own = menu([label('main', 'current'), label('origin/main', 'remote')], { ...repo, head: B })
  expect(own.slice(0, 3)).toEqual(['Check out origin/main', '-', 'Create branch here…'])
  expect(own.filter((x) => x.includes('locked'))).toEqual(['Rename main… (locked)', 'Delete main… (locked)', 'Delete main on origin… (locked)'])
  expect(own.some((x) => x.startsWith('Merge') || x.startsWith('Rebase'))).toBe(false)
})

/** What takes room in the pane: the same with a popup open as without, unless the popup pushed something down. */
const flow = (x: unknown): string => {
  const node = x as { type?: string; key?: string; props?: Record<string, unknown>; children?: unknown }
  // The free end of the toolbar.
  if (node && typeof node === 'object' && String(node.key ?? node.props?.['key']) === 'outside-end') { expect(node.props?.['width']).toBeUndefined(); return '' }
  if (Array.isArray(x)) return x.map(flow).join('')
  if (!node || typeof node !== 'object' || node.props?.['position'] === 'absolute') return typeof x === 'string' ? x : ''
  const { source: _, minHeight: __, ...own } = node.props ?? {}
  return `<${node.type} ${JSON.stringify([own['height'], own['alt'], own['label'], own['padding'], own['paddingBottom'], own['gap']])}>${flow(node.children)}`
}

test('on the desktop every menu, list and question floats: the list under it stays where it was', async ($, on) => {
  const clock = mock.clock(on, { now: 2_750_000_000 })
  const repo = fakeRepo(on, clock)
  repo.set({ remote: 'git@github.com:o/r.git' })
  on('ui.toast', () => ({ value: undefined }) as never)
  on('ui.focus', () => ({ value: {} }) as never)
  const copied: string[] = []
  on('ui.copy', (_, e) => { copied.push((e as { text: string }).text); return { value: { isCopied: true } } as never })
  on('tool.call', () => ({ result: { stdout: '', stderr: '' }, text: '', isError: true }) as never)
  await $.command.run(open)
  await clock.advance(50)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const now = async () => flow(await ui.drawn())
  await ui.press({ key: `commit:${B}` })
  const rest = await now()
  const same = async (name: string, press: string[], close: string) => {
    for (const key of press) await ui.press({ key })
    const shown = await now()
    expect(`${name}: ${shown === rest}`).toBe(`${name}: true`)
    if (close) await ui.press({ key: close })
  }
  await same('branches', ['branches'], 'branches')
  await same('reset', [`act:${B.slice(0, 7)}:Reset`], 'ask-cancel')
  await same('new tag', [`act:${B.slice(0, 7)}:New tag`], 'ask-cancel')
  await same('push', ['push'], 'ask-cancel')
  await same('settings', ['settings'], 'settings')
  expect(await now()).toBe(rest)
  // The menus in the list close with a press elsewhere, and do what they say.
  await ui.press({ key: 'more' })
  expect(await ui.find({ key: 'menu:Copy subject' })).toBeDefined()
  await ui.press({ key: 'outside-list' })
  expect(await ui.find({ key: 'menu:Copy subject' })).toBeUndefined()
  await ui.press({ key: 'more' })
  await ui.press({ key: 'menu:Copy subject' })
  expect(copied).toEqual(['on topic'])
  await ui.press({ key: `checks:${B}` })
  expect(await ui.find({ key: 'link:check:0' })).toBeDefined()
  await ui.press({ key: `checks:${B}` }).catch(() => undefined)
  await ui.press({ key: 'outside-list' }).catch(() => undefined)
  expect(await ui.find({ key: 'link:check:0' })).toBeUndefined()
  // A failure stays until it is dismissed, and moves nothing either.
  await ui.press({ key: `act:${B.slice(0, 7)}:Revert` })
  await ui.press({ key: 'ask-run' })
  await clock.advance(5000)
  expect(await ui.find({ type: 'Text', text: /^Revert failed/ })).toBeDefined()
  expect(await now()).toBe(rest)
  await ui.press({ key: 'job-close' })
  expect(await ui.find({ type: 'Text', text: /^Revert failed/ })).toBeUndefined()
  await ui.unmount()
})

test('text for a dialog is broken into lines that fit, and nothing is lost', () => {
  const text = 'Deletes the branch a-very-long-name-without-any-space-in-it-that-goes-on-and-on-and-on-far-past-the-edge on this computer.'
  const lines = textLines(text)
  expect(lines.length).toBeGreaterThan(1)
  expect(lines.join('').replaceAll(' ', '')).toBe(text.replaceAll(' ', ''))
})

test('repositories come from the folder beside the open ones and from what was shown before, never from the home folder', async () => {
  const listed: string[] = []
  const repos = new Set(['/work/demo', '/work/api', '/other/api', '/home/me/notes'])
  const folders = {
    list: async (path: string) => { listed.push(path); return [{ name: 'api', kind: 'dir' }, { name: 'demo', kind: 'dir' }, { name: 'photos', kind: 'dir' }, { name: '.cache', kind: 'dir' }, { name: 'a.txt', kind: 'file' }] },
    exists: async (path: string) => repos.has(path.replace(/\/\.git\/HEAD$/, ''))
  }
  expect(await findRepos(folders, ['/work/demo'], ['/other/api', '/gone'], '/home/me')).toEqual([
    { path: '/other/api', label: 'api (other)' }, { path: '/work/api', label: 'api (work)' }, { path: '/work/demo', label: 'demo' }
  ])
  expect((await findRepos(folders, ['/home/me/notes'], [], '/home/me')).map((r) => r.label)).toEqual(['notes'])
  expect(listed).toEqual(['/work'])
  expect(remember({ from: 'another version' }, '/a')).toEqual(['/a'])
  expect(remember(['/b', '/a', 3], '/a')).toEqual(['/a', '/b'])
})

test('choosing another repository shows it from the start, and the choice is remembered', async ($, on) => {
  const clock = mock.clock(on, { now: 2_750_000_000 })
  const repo = fakeRepo(on, clock)
  on('ui.focus', () => ({ value: {} }) as never)
  on('fs.list', () => ({ value: [{ name: 'demo', kind: 'dir' }, { name: 'shop', kind: 'dir' }] }) as never)
  on('fs.exists', (_, e) => ({ value: (e as { path: string }).path.startsWith('/work/') }) as never)
  await $.command.run(open)
  await clock.advance(5)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: `commit:${B}` })
  await ui.press({ key: 'repos' })
  expect((await ui.findAll({ type: 'Button' })).map((b) => String(b.key ?? b.props['key'])).filter((k) => k.startsWith('repo-row:'))).toEqual(['repo-row:/work/demo', 'repo-row:/work/shop'])
  repo.dirs.length = 0
  await ui.press({ key: 'repo-row:/work/shop' })
  await clock.advance(50)
  expect(repo.dirs).toContain('/work/shop')
  expect(await ui.find({ key: 'close-details' })).toBeUndefined()
  expect(await ui.find({ key: 'repo-row:/work/shop' })).toBeUndefined()
  expect(repo.kept.get('repos')).toBeDefined()
  await ui.unmount()
})
