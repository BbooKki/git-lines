// Is the terminal light or dark? Asked once at startup, so the text stays readable on both.

import { contrast } from './ansi.ts'

export interface Background {
	tone: 'light' | 'dark'
	/** Null when the terminal did not say. */
	hex: string | null
}

/** Reads the reply to OSC 11, e.g. `ESC ] 11 ; rgb:ffff/ffff/ffff BEL`. Null when it holds no colour. */
export function parseBackgroundReply(data: string): Background | null {
	const m = /\x1b\]11;rgba?:([0-9a-f]{1,4})\/([0-9a-f]{1,4})\/([0-9a-f]{1,4})/i.exec(data)
	if (!m) return null
	const hex = `#${m.slice(1).map((v) => Math.round((Number.parseInt(v, 16) / (16 ** v.length - 1)) * 255).toString(16).padStart(2, '0')).join('')}`
	return { tone: contrast(hex, '#000000') > contrast(hex, '#ffffff') ? 'light' : 'dark', hex }
}

/** COLORFGBG is `text;background` in palette numbers; 7 and 15 are the white ones. */
export function backgroundFromEnv(env: Record<string, string | undefined> = process.env): 'light' | 'dark' {
	return /;(7|15)$/.test(env.COLORFGBG ?? '') ? 'light' : 'dark'
}

/** Needs stdin in raw mode. A terminal that stays silent for `timeoutMs` falls back to COLORFGBG, then dark. */
export function queryBackground(timeoutMs = 150): Promise<Background> {
	return new Promise((resolve) => {
		let buf = ''
		const done = (found: Background | null) => {
			clearTimeout(timer)
			process.stdin.off('data', onData)
			resolve(found ?? { tone: backgroundFromEnv(), hex: null })
		}
		const onData = (chunk: string | Buffer) => {
			buf += chunk.toString()
			if (/\x1b\]11;[^\x07\x1b]*(\x07|\x1b\\)/.test(buf)) done(parseBackgroundReply(buf))
		}
		const timer = setTimeout(() => done(null), timeoutMs)
		process.stdin.on('data', onData)
		process.stdout.write('\x1b]11;?\x07')
	})
}
