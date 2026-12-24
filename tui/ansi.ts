// Terminal ANSI colour, styling, and display-width helpers.

import { GRAPH_THEMES } from '../src/core/themes.ts'

export type ColorMode = 'truecolor' | '256' | 'none'

/** Accent colours of the app's own text; lanes follow the chosen graph theme (laneHex in render.ts). */
export const LANE_HEX = GRAPH_THEMES.vivid

export const UNCOMMITTED_HEX = '#fbbf24'
export const UNCOMMITTED_TEXT_HEX = '#d9b96a'
export const TAG_HEX = '#b6c2d1'
export const STASH_HEX = '#8f9bb3'
export const TEXT_HEX = '#e6edf3'
export const MUTED_HEX = '#8b949e'
export const HEADER_HEX = '#7d8590'
export const SEL_BG_HEX = '#222732'
export const BADGE_PR_HEX = '#60a5fa'
export const DIFF_ADD_HEX = '#3fb950'
export const DIFF_DEL_HEX = '#f85149'
export const DIFF_HUNK_HEX = '#60a5fa'

export function detectColorMode(env: Record<string, string | undefined> = process.env): ColorMode {
	if (env.NO_COLOR !== undefined && env.NO_COLOR !== '') return 'none'
	if (env.TERM === 'dumb') return 'none'
	const ct = (env.COLORTERM ?? '').toLowerCase()
	if (ct === 'truecolor' || ct === '24bit') return 'truecolor'
	const term = (env.TERM ?? '').toLowerCase()
	if (term.includes('256color') || term.includes('kitty') || term.includes('wezterm') || term.includes('iterm') || env.TERM_PROGRAM) {
		return env.TERM_PROGRAM === 'Apple_Terminal' ? '256' : 'truecolor'
	}
	return '256'
}

export function parseHex(hex: string): [number, number, number] {
	const h = hex.startsWith('#') ? hex.slice(1) : hex
	const n = Number.parseInt(h, 16)
	return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

/** Map RGB (0-255) to the nearest xterm-256 palette index (16-255). */
export function rgbTo256(r: number, g: number, b: number): number {
	if (r === g && g === b) {
		if (r < 8) return 16
		if (r > 248) return 231
		return Math.round(((r - 8) / 247) * 24) + 232
	}
	const to6 = (v: number) => Math.round((v / 255) * 5)
	return 16 + 36 * to6(r) + 6 * to6(g) + to6(b)
}

/** Text and selection colours on a light terminal; every other text colour is darkened until it is readable. */
const LIGHT_HEX: Record<string, string> = { [TEXT_HEX]: '#1f2328', [SEL_BG_HEX]: '#dde5ef' }
let lightBackground = false
export const isLightBackground = () => lightBackground
/** mono: the app's accents turn grey; warnings, destructive actions and diffs keep their colours. */
const MONO_HEX: Record<string, string> = { [LANE_HEX[0]]: TEXT_HEX, [LANE_HEX[3]]: TEXT_HEX, [LANE_HEX[4]]: TEXT_HEX }
let monoText = false
export function setMonoText(on: boolean): void {
	monoText = on
	setLightBackground(lightBackground, backgroundHex)
}
let backgroundHex: string | null = null
let selectedRowHex: string | null = null
const darkened = new Map<string, string>()
/** One background per process, asked from the terminal at startup. */
export function setLightBackground(light: boolean, hex: string | null = null): void {
	lightBackground = light
	backgroundHex = hex
	// A fixed colour can equal the terminal's own background and vanish, so the selected row is tinted from it.
	const tint = monoText ? (light ? '#000000' : '#ffffff') : light ? '#2f6fdb' : '#8fb4ff'
	selectedRowHex = hex && mixHex(hex, tint, light ? 0.13 : 0.18)
}

function mixHex(from: string, to: string, share: number): string {
	const b = parseHex(to)
	return `#${parseHex(from).map((v, i) => Math.round(v + (b[i] - v) * share).toString(16).padStart(2, '0')).join('')}`
}

export function contrast(a: string, b: string): number {
	const [x, y] = [a, b].map((hex) => {
		const [r, g, bl] = parseHex(hex).map((v) => v / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
		return 0.2126 * r + 0.7152 * g + 0.0722 * bl
	}).sort((m, n) => n - m)
	return (x + 0.05) / (y + 0.05)
}

/** The colour to use for `hex` as text on this terminal. */
export function textHex(hex: string): string {
	if (!lightBackground) return hex
	if (LIGHT_HEX[hex]) return LIGHT_HEX[hex]
	let out = darkened.get(hex)
	if (!out) {
		out = hex
		for (let k = 0.95; contrast(out, LIGHT_HEX[SEL_BG_HEX]) < 4.5; k -= 0.05) {
			out = `#${parseHex(hex).map((v) => Math.round(v * k).toString(16).padStart(2, '0')).join('')}`
		}
		darkened.set(hex, out)
	}
	return out
}

export function fg(hex: string, mode: ColorMode): string {
	if (mode === 'none') return ''
	const [r, g, b] = parseHex(textHex((monoText && MONO_HEX[hex]) || hex))
	if (mode === 'truecolor') return `\x1b[38;2;${r};${g};${b}m`
	return `\x1b[38;5;${rgbTo256(r, g, b)}m`
}

export function bg(hex: string, mode: ColorMode): string {
	if (mode === 'none') return ''
	const isRow = hex === SEL_BG_HEX && selectedRowHex
	const plainRow = monoText && hex === SEL_BG_HEX && (lightBackground ? '#e3e3e5' : '#2a2b2e')
	let [r, g, b] = parseHex(isRow || plainRow || (lightBackground && LIGHT_HEX[hex]) || hex)
	// The 256-colour cube has no dark tints; its greys do.
	if (isRow && mode === '256') r = g = b = Math.round((r + g + b) / 3)
	if (mode === 'truecolor') return `\x1b[48;2;${r};${g};${b}m`
	return `\x1b[48;5;${rgbTo256(r, g, b)}m`
}

/** Text on a filled label: dark, or white when the fill itself is dark. */
export function onFill(fill: string, mode: ColorMode): string {
	if (mode === 'none' || contrast(fill, '#0d1117') >= 4.5) return fg('#0d1117', mode)
	return mode === 'truecolor' ? '\x1b[38;2;255;255;255m' : '\x1b[38;5;231m'
}

export const RESET = '\x1b[0m'
export const BOLD = '\x1b[1m'
export const DIM = '\x1b[2m'

export function style(text: string, mode: ColorMode, ...codes: string[]): string {
	if (mode === 'none' || text.length === 0) return text
	const prefix = codes.filter(Boolean).join('')
	return prefix ? `${prefix}${text}${RESET}` : text
}

export function stripAnsi(s: string): string {
	return s.replace(/\x1b\[[0-9;]*m/g, '')
}

/** Terminal column width for a Unicode code point (2 for Hangul/CJK/fullwidth, 1 otherwise). */
export function charWidth(cp: number): number {
	if (cp === 0 || (cp < 32) || (cp >= 0x7f && cp < 0xa0)) return 0
	// Combining diacritical marks
	if (cp >= 0x0300 && cp <= 0x036f) return 0
	if (
		(cp >= 0x1100 && cp <= 0x115f) || // Hangul Jamo
		(cp >= 0x2e80 && cp <= 0x303e) || // CJK Radicals / Symbols
		(cp >= 0x3040 && cp <= 0x33ff) || // Hiragana / Katakana / CJK
		(cp >= 0x3400 && cp <= 0x4dbf) || // CJK Ext A
		(cp >= 0x4e00 && cp <= 0x9fff) || // CJK Unified
		(cp >= 0xac00 && cp <= 0xd7a3) || // Hangul Syllables
		(cp >= 0xf900 && cp <= 0xfaff) || // CJK Compatibility
		(cp >= 0xff01 && cp <= 0xff60) || // Fullwidth ASCII
		(cp >= 0xffe0 && cp <= 0xffe6) ||
		(cp >= 0x1f300 && cp <= 0x1f9ff) // Emoji
	) {
		return 2
	}
	return 1
}

export function visibleWidth(s: string): number {
	const plain = stripAnsi(s)
	let w = 0
	for (const ch of plain) {
		const cp = ch.codePointAt(0)
		if (cp !== undefined) w += charWidth(cp)
	}
	return w
}

/** Truncate plain text to fit within `maxWidth` terminal columns, appending `…` if needed. */
export function truncateText(s: string, maxWidth: number): string {
	if (maxWidth <= 0) return ''
	if (visibleWidth(s) <= maxWidth) return s
	if (maxWidth === 1) return '…'
	let w = 0
	let out = ''
	for (const ch of s) {
		const cw = charWidth(ch.codePointAt(0) ?? 0)
		if (w + cw > maxWidth - 1) break
		out += ch
		w += cw
	}
	return `${out}…`
}

/**
 * Clip a styled line to at most `width` terminal columns, keeping its ANSI codes. A line that is cut ends with
 * RESET so its colours never bleed into the next line. This is what stops text from wrapping into the row below.
 */
export function fitLine(s: string, width: number): string {
	if (width <= 0) return s.includes('\x1b[') ? RESET : ''
	if (visibleWidth(s) <= width) return s
	let w = 0
	let out = ''
	let i = 0
	while (i < s.length) {
		if (s[i] === '\x1b') {
			const m = /^\x1b\[[0-9;?]*[A-Za-z]/.exec(s.slice(i))
			if (m) {
				out += m[0]
				i += m[0].length
				continue
			}
		}
		const cp = s.codePointAt(i) ?? 0
		const ch = String.fromCodePoint(cp)
		const cw = charWidth(cp)
		if (w + cw > width) break
		out += ch
		w += cw
		i += ch.length
	}
	return out.includes('\x1b[') ? `${out}${RESET}` : out
}

/**
 * The part of a styled line between visible columns `from` (inclusive) and `to` (exclusive), keeping the colours
 * in effect at `from`. A wide character that straddles a boundary is left out.
 */
export function sliceCols(s: string, from: number, to = Infinity): string {
	let col = 0
	let out = ''
	let sgr = ''
	let started = false
	let i = 0
	while (i < s.length && col < to) {
		if (s[i] === '\x1b') {
			const m = /^\x1b\[[0-9;?]*[A-Za-z]/.exec(s.slice(i))
			if (m) {
				if (m[0].endsWith('m')) sgr = m[0] === RESET || m[0] === '\x1b[m' ? '' : sgr + m[0]
				if (started) out += m[0]
				i += m[0].length
				continue
			}
		}
		const cp = s.codePointAt(i) ?? 0
		const ch = String.fromCodePoint(cp)
		const w = charWidth(cp)
		if (col >= from && col + w <= to) {
			if (!started) { out += sgr; started = true }
			out += ch
		}
		col += w
		i += ch.length
	}
	return out.includes('\x1b[') ? `${out}${RESET}` : out
}

export function padRight(s: string, width: number): string {
	const w = visibleWidth(s)
	return w >= width ? s : s + ' '.repeat(width - w)
}

export function padLeft(s: string, width: number): string {
	const w = visibleWidth(s)
	return w >= width ? s : ' '.repeat(width - w) + s
}
