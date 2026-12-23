// Is a newer version on npm? Asked at most once a day, in the background; any problem means no message.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const DAY_MS = 86_400_000

export interface Update { version: string; command: string }

/** Only plain x.y.z counts: the answer comes from the network and is printed to the terminal. */
export function isNewer(latest: string, current: string): boolean {
	const parse = (v: string) => /^(\d{1,6})\.(\d{1,6})\.(\d{1,6})$/.exec(v)?.slice(1).map(Number)
	const a = parse(latest), b = parse(current)
	if (!a || !b) return false
	const i = a.findIndex((n, k) => n !== b[k])
	return i >= 0 && a[i] > b[i]
}

/** The command that updates this copy, or null when there is nothing to update (a clone) or the person opted out. */
export function updateCommand(file: string, env: Record<string, string | undefined> = process.env): string | null {
	if (env.GIT_LINES_NO_UPDATE_CHECK || env.NO_UPDATE_NOTIFIER || env.CI) return null
	const dirs = file.split(/[\\/]/)
	if (!dirs.includes('node_modules')) return null
	return dirs.includes('_npx') ? 'npx git-lines@latest' : 'npm i -g git-lines@latest'
}

export function updateCacheFile(env: Record<string, string | undefined> = process.env): string {
	return path.join(env.XDG_CACHE_HOME || path.join(os.homedir(), '.cache'), 'git-lines', 'update.json')
}

async function askNpm(): Promise<string> {
	const res = await fetch('https://registry.npmjs.org/git-lines/latest', { signal: AbortSignal.timeout(3000) })
	return res.ok ? String((await res.json() as { version?: unknown }).version) : ''
}

export async function findUpdate(current: string, command: string, cacheFile: string, ask: () => Promise<string> = askNpm, now = Date.now()): Promise<Update | null> {
	try {
		let latest = readCache(cacheFile, now)
		if (latest === null) {
			latest = await ask()
			fs.mkdirSync(path.dirname(cacheFile), { recursive: true })
			fs.writeFileSync(cacheFile, JSON.stringify({ checkedAt: now, latest }))
		}
		return isNewer(latest, current) ? { version: latest, command } : null
	} catch {
		return null
	}
}

function readCache(file: string, now: number): string | null {
	try {
		const c = JSON.parse(fs.readFileSync(file, 'utf8')) as { checkedAt?: unknown; latest?: unknown }
		const age = now - Number(c.checkedAt)
		return typeof c.latest === 'string' && age >= 0 && age < DAY_MS ? c.latest : null
	} catch {
		return null
	}
}
