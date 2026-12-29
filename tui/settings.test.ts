import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { visibleWidth } from './ansi.ts'
import { detectGraphTheme } from './image_graph.ts'
import { renderSettingsBar } from './render.ts'
import { readSettings, saveSetting, SETTINGS, settingsFile, stepValue, THEME_CHOICES, withSaved } from './settings.ts'

test('settings are remembered one by one, and a broken file is ignored', () => {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gl-settings-'))
	const file = settingsFile({ XDG_CONFIG_HOME: dir })
	assert.deepEqual(readSettings(file), {})
	assert.equal(saveSetting(file, 'theme', 'mono'), null)
	assert.equal(saveSetting(file, 'remotes', false), null)
	assert.deepEqual(readSettings(file), { theme: 'mono', remotes: false })
	fs.writeFileSync(file, '{"theme":"nope","ci":"inline","remotes":"yes","other":1}')
	assert.deepEqual(readSettings(file), { ci: 'inline' })
	fs.writeFileSync(file, 'not json')
	assert.deepEqual(readSettings(file), {})
	fs.rmSync(dir, { recursive: true, force: true })
	assert.match(saveSetting('/dev/null/x/settings.json', 'theme', 'mono') ?? '', /Could not save/)
})

test('a flag beats a saved choice, which beats the environment', () => {
	const env = withSaved({ GIT_LINES_THEME: 'colorblind' }, { theme: 'mono' })
	assert.equal(detectGraphTheme([], env), 'mono')
	assert.equal(detectGraphTheme(['--theme=pastel'], env), 'pastel')
	assert.equal(detectGraphTheme([], withSaved({ GIT_LINES_THEME: 'colorblind' }, {})), 'colorblind')
	assert.equal(withSaved({ GIT_LINES_NO_UPDATE_CHECK: '1' }, { updateNotice: true }).GIT_LINES_NO_UPDATE_CHECK, '1', 'an opt-out in the environment stays')
})

test('values step both ways and wrap; the light palettes are not offered', () => {
	const theme = SETTINGS[0]
	assert.equal(stepValue(theme, THEME_CHOICES[THEME_CHOICES.length - 1], 1), THEME_CHOICES[0])
	assert.equal(stepValue(theme, THEME_CHOICES[0], -1), THEME_CHOICES[THEME_CHOICES.length - 1])
	assert.ok(THEME_CHOICES.includes('mono') && !THEME_CHOICES.some((t) => t.endsWith('-light')))
})

test('the settings strip fits the window', () => {
	const values = { theme: 'colorblind', headDot: 'bullseye', ci: 'column', remotes: true, updateNotice: false } as const
	for (const width of [50, 80, 140]) for (const line of renderSettingsBar(values, 2, width, 'truecolor')) assert.ok(visibleWidth(line) <= width, `${width}: ${line}`)
})

test('the terminal setting has the same name as the panel one: graph colors, not a theme', () => {
	const manifest = JSON.parse(fs.readFileSync('orca-plugin.json', 'utf8'))
	const panel = manifest.contributes.settings.find((s: { key: string }) => s.key === 'graphTheme')
	assert.equal(SETTINGS.find((s) => s.key === 'theme')?.label, panel.title)
})
