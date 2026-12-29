// The terminal app's settings: what they are, and the file that remembers them. Only choices the person made are saved.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { CI_PLACES, type CiPlace } from '../src/core/checks.ts'
import { HEAD_DOTS, type HeadDot } from '../src/core/head_dot.ts'
import { GRAPH_THEMES, type GraphTheme } from '../src/core/themes.ts'

export interface Settings { theme: GraphTheme; headDot: HeadDot; ci: CiPlace; remotes: boolean; updateNotice: boolean }

/** The `-light` palettes belong to the Orca panel; here the terminal's background decides. */
export const THEME_CHOICES = (Object.keys(GRAPH_THEMES) as GraphTheme[]).filter((t) => !t.endsWith('-light'))

export const SETTINGS: { key: keyof Settings; label: string; values: readonly (string | boolean)[]; words?: [on: string, off: string]; help: string }[] = [
	{ key: 'theme', label: 'Graph colors', values: THEME_CHOICES, help: 'Lines, dots and labels; mono turns the whole app grey' },
	{ key: 'headDot', label: 'Current commit', values: HEAD_DOTS, help: 'How your checked-out commit is drawn' },
	{ key: 'ci', label: 'CI marks', values: CI_PLACES, help: 'Own column, next to the message, or never ask GitHub' },
	{ key: 'remotes', label: 'Remote branches', values: [true, false], words: ['shown', 'hidden'], help: 'Branches such as origin/main' },
	{ key: 'updateNotice', label: 'Update notice', values: [true, false], words: ['on', 'off'], help: 'Asks npm once a day; applies from the next start' }
]

export function settingWord(s: (typeof SETTINGS)[number], value: string | boolean): string {
	return typeof value === 'string' ? value : (s.words ?? ['on', 'off'])[value ? 0 : 1]
}

export function stepValue(s: (typeof SETTINGS)[number], current: string | boolean, by: 1 | -1): string | boolean {
	const n = s.values.length
	return s.values[(s.values.indexOf(current) + by + n) % n]
}

export function settingsFile(env: Record<string, string | undefined> = process.env): string {
	return path.join(env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config'), 'git-lines', 'settings.json')
}

/** Unknown keys and values are ignored, so an old or hand-edited file can never break the app. */
export function readSettings(file: string): Partial<Settings> {
	try {
		const raw = JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, unknown>
		return Object.fromEntries(SETTINGS.filter((s) => s.values.includes(raw[s.key] as string | boolean)).map((s) => [s.key, raw[s.key]])) as Partial<Settings>
	} catch {
		return {}
	}
}

export function saveSetting(file: string, key: keyof Settings, value: string | boolean): string | null {
	try {
		fs.mkdirSync(path.dirname(file), { recursive: true })
		fs.writeFileSync(file, `${JSON.stringify({ ...readSettings(file), [key]: value }, null, 2)}\n`)
		return null
	} catch (e) {
		return `Could not save settings: ${e instanceof Error ? e.message : String(e)}`
	}
}

/** Saved choices go in front of the environment variables; command-line flags still win over both. */
export function withSaved(env: Record<string, string | undefined>, saved: Partial<Settings>): Record<string, string | undefined> {
	return {
		...env,
		...(saved.theme ? { GIT_LINES_THEME: saved.theme } : {}),
		...(saved.headDot ? { GIT_LINES_HEAD_DOT: saved.headDot } : {}),
		...(saved.ci ? { GIT_LINES_CI: saved.ci } : {}),
		...(saved.updateNotice === false ? { GIT_LINES_NO_UPDATE_CHECK: '1' } : {})
	}
}
