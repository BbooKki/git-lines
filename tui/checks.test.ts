import assert from 'node:assert/strict'
import { test } from 'node:test'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { checkShas, checkSummary, checksQuery, parseCiPlace, rowChecks, duration, githubRepo, labelledShas, parseChecks, parseRuns, runsState } from '../src/core/checks.ts'
import { loadChecks, openUrl } from '../src/core/runner.ts'
import { buildActionMenu } from './actions_menu.ts'

const A = 'a'.repeat(40)
const B = 'b'.repeat(40)
const reply = JSON.stringify({ data: { repository: {
	c0: { statusCheckRollup: { state: 'FAILURE', contexts: { nodes: [
		{ name: 'build', status: 'COMPLETED', conclusion: 'SUCCESS', detailsUrl: 'https://github.com/o/r/runs/1' },
		{ name: 'lint', status: 'IN_PROGRESS', conclusion: null, detailsUrl: null },
		{ context: 'ci/legacy', state: 'ERROR', targetUrl: 'javascript:alert(1)' }
	] } } },
	c1: { statusCheckRollup: null }
} } })

test('githubRepo reads GitHub remotes only', () => {
	for (const url of ['git@github.com:o/r.git', 'https://github.com/o/r', 'ssh://git@github.com/o/r.git\n']) assert.deepEqual(githubRepo(url), { owner: 'o', name: 'r' })
	for (const url of ['https://gitlab.com/o/r', 'https://github.com.evil.test/o/r', 'git@github.com:o/r") { x }', '/tmp/r']) assert.equal(githubRepo(url), null)
})

test('parseChecks: failures first, only https links, commits without checks left out', () => {
	assert.ok(checksQuery('o', 'r', [A, B]).includes(`c1: object(oid: "${B}")`))
	const out = parseChecks(reply, [A, B])
	assert.deepEqual(Object.keys(out), [A])
	assert.equal(out[A].state, 'failure')
	assert.deepEqual(out[A].checks.map((c) => [c.name, c.state, c.url]), [['ci/legacy', 'failure', null], ['lint', 'pending', null], ['build', 'success', 'https://github.com/o/r/runs/1']])
})

test('labelledShas: branch tips once each, remotes only when shown', () => {
	const refs = { heads: [{ name: 'main', hash: A }], remotes: [{ name: 'origin/main', hash: A }, { name: 'origin/x', hash: B }], tags: [{ name: 'v1', hash: B }] }
	assert.deepEqual(labelledShas(refs, true), [A, B])
	assert.deepEqual(labelledShas(refs, false), [A])
})

test('loadChecks asks once, then answers from the cache until asked afresh; failures show nothing', async () => {
	const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'gl-checks-'))
	execFileSync('git', ['init', '-q'], { cwd: repo })
	let asked = 0
	const ask = async () => { asked++; return { ok: true, out: reply, err: '' } }
	assert.deepEqual(await loadChecks(repo, [A], false, ask), {})
	assert.equal(asked, 0, 'no GitHub remote, no request')
	execFileSync('git', ['remote', 'add', 'origin', 'git@github.com:o/r.git'], { cwd: repo })
	assert.equal((await loadChecks(repo, [A, B], false, ask))[A].state, 'failure')
	await loadChecks(repo, [A, B], false, ask)
	assert.equal(asked, 1)
	await loadChecks(repo, [A, B], true, ask)
	assert.equal(asked, 2)
	assert.equal((await loadChecks(repo, [A], true, async () => ({ ok: false, out: '', err: 'offline' })))[A].state, 'failure', 'keeps what it had')
	fs.rmSync(repo, { recursive: true, force: true })
})

test('openUrl refuses anything that is not https', async () => {
	for (const url of ['file:///etc/passwd', '-a Calculator', 'http://example.com']) assert.ok((await openUrl(url)).error)
})

test('the actions menu offers to open each check of the selected commit', () => {
	const item = { kind: 'commit', hash: A, commit: { hash: A, parents: [], subject: 's' } } as never
	const menu = buildActionMenu({ item, file: null, headBranch: 'main', remotes: ['origin'], refs: { heads: [], remotes: [], tags: [] }, stashes: [], inProgress: null, checks: parseChecks(reply, [A]) })
	assert.deepEqual(menu.filter((e) => e.kind === 'openUrl').map((e) => e.label), ['Open ✓ build'])
})

test('parseRuns and runsState: the newest run of a workflow on a branch decides the dot', () => {
	const run = (conclusion: string | null, branch = 'dev') => ({ display_title: 't', name: 'Deploy', head_branch: branch, event: 'push', status: conclusion ? 'completed' : 'in_progress', conclusion, run_started_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:05:37Z', html_url: 'https://github.com/o/r/actions/runs/1' })
	const at = Date.parse('2026-01-01T00:07:00Z')
	const parse = (...list: object[]) => parseRuns(JSON.stringify({ workflow_runs: list }), at)
	assert.equal(parse(run('success'))[0].seconds, 337)
	assert.equal(duration(337), '5m 37s')
	assert.equal(runsState(parse(run('success'), run('failure')), at), null, 'a later success clears it')
	assert.equal(runsState(parse(run('success'), run('failure', 'qa')), at), 'failure')
	assert.equal(runsState(parse(run('failure')), at + 2 * 86_400_000), null, 'old failures do not light the dot')
	assert.equal(runsState(parse(run(null))), 'pending')
	assert.equal(parse(run(null))[0].seconds, 420)
})

test('rowChecks: a pull-request merge shows its branch result, other merges do not', () => {
	const checks = parseChecks(reply, [A])
	const merge = (subject: string) => ({ hash: B, parents: ['c'.repeat(40), A], subject })
	assert.equal(rowChecks(merge('Merge pull request #7 from o/fix'), checks)?.borrowed, true)
	assert.equal(rowChecks(merge("Merge branch 'dev' into fix"), checks), null)
	assert.equal(rowChecks({ hash: A, parents: [], subject: 's' }, checks)?.borrowed, false)
	assert.equal(checkSummary(checks[A]), '1 failed · 1 running · 1 passed')
	assert.deepEqual(checkShas([merge('x')], [A]), [A, B])
	assert.equal(parseCiPlace('nope'), 'column')
})

test('loadChecks sends many commits in batches', async () => {
	const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'gl-batch-'))
	execFileSync('git', ['init', '-q'], { cwd: repo })
	execFileSync('git', ['remote', 'add', 'origin', 'https://github.com/o/batch'], { cwd: repo })
	let asked = 0
	await loadChecks(repo, Array.from({ length: 120 }, (_, i) => i.toString(16).padStart(40, '0')), false, async () => { asked++; return { ok: false, out: '', err: '' } })
	assert.equal(asked, 3)
	fs.rmSync(repo, { recursive: true, force: true })
})
