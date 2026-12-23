import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { stripAnsi } from './ansi.ts'
import { renderHelpView } from './render.ts'
import { findUpdate, isNewer, updateCacheFile, updateCommand } from './update_check.ts'

test('only a higher plain x.y.z counts as newer', () => {
	for (const [latest, current] of [['0.12.1', '0.12.0'], ['0.13.0', '0.12.9'], ['1.0.0', '0.99.99'], ['0.10.0', '0.9.0']]) assert.equal(isNewer(latest, current), true, latest)
	for (const latest of ['0.12.0', '0.11.9', '0.9.0', '1.0.0-beta', '', 'undefined', '\x1b[2J9.9.9', '9.9.9\n']) assert.equal(isNewer(latest, '0.12.0'), false, JSON.stringify(latest))
})

test('installed copies get the matching update command; clones, CI and opted-out people get none', () => {
	assert.equal(updateCommand('/opt/lib/node_modules/git-lines/tui/cli.js', {}), 'npm i -g git-lines@latest')
	assert.equal(updateCommand('C:\\npm\\node_modules\\git-lines\\tui\\cli.js', {}), 'npm i -g git-lines@latest')
	assert.equal(updateCommand('/home/me/.npm/_npx/ab12/node_modules/git-lines/tui/cli.js', {}), 'npx git-lines@latest')
	assert.equal(updateCommand('/home/me/git-lines/tui/cli.ts', {}), null)
	for (const name of ['GIT_LINES_NO_UPDATE_CHECK', 'NO_UPDATE_NOTIFIER', 'CI']) assert.equal(updateCommand('/opt/lib/node_modules/git-lines/tui/cli.js', { [name]: '1' }), null)
	assert.equal(updateCacheFile({ XDG_CACHE_HOME: '/c' }), '/c/git-lines/update.json')
})

test('npm is asked once a day, and a failure stays silent', async () => {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gitlines-update-'))
	const file = path.join(dir, 'sub', 'update.json')
	const day = 86_400_000
	let asked = 0
	const ask = async () => { asked++; return '0.13.0' }
	const at = (now: number, current = '0.12.0') => findUpdate(current, 'cmd', file, ask, now)
	assert.deepEqual(await at(day), { version: '0.13.0', command: 'cmd' })
	assert.deepEqual(await at(day * 2 - 1), { version: '0.13.0', command: 'cmd' })
	assert.equal(await at(day * 2 - 1, '0.13.0'), null)
	assert.equal(asked, 1)
	await at(day * 2)
	assert.equal(asked, 2)
	fs.writeFileSync(file, 'broken')
	await at(day * 2)
	assert.equal(asked, 3)
	assert.equal(await findUpdate('0.12.0', 'cmd', file, async () => { throw new Error('offline') }, day * 9), null)
	fs.rmSync(dir, { recursive: true, force: true })
})

test('the help screen shows how to update only when there is an update', () => {
	assert.ok(renderHelpView('none', 'text', { version: '0.13.0', command: 'npm i -g git-lines@latest' }).map(stripAnsi).join('\n').includes('0.13.0 is out. To update: npm i -g git-lines@latest'))
	assert.ok(!renderHelpView('none').join('\n').includes('is out'))
})
