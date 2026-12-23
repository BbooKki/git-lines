// Image-mode graph renderer (inline PNG) and terminal capability detection.
import { SIDE, type Row, type Segment } from '../src/core/graph.ts'
import { parseGraphTheme, type GraphTheme } from '../src/core/themes.ts'
import { DEFAULT_HEAD_DOT, parseHeadDot, type HeadDot } from '../src/core/head_dot.ts'
import { STASH_HEX, TEXT_HEX, textHex, UNCOMMITTED_HEX } from './ansi.ts'
import { Canvas } from './raster.ts'
import { laneHex } from './render.ts'

/** Lane spacing in panel pixels (src/panel.ts LANE_W); the picture is drawn at the panel's proportions. */
const LANE_W = 16

export type GraphMode = 'image' | 'text'

export interface CellSize {
	width: number
	height: number
}

export type GraphRowDescriptor =
	| { kind: 'uncommitted' }
	| { kind: 'date'; passing: readonly Segment[]; uncommittedCol?: number }
	| { kind: 'commit'; row: Row; isHead: boolean; isMerge: boolean; isSide: boolean; belowWip: boolean }

/** `auto` asks the terminal what it can draw. */
export type GraphRequest = GraphMode | 'auto'

/** How a picture is sent: iTerm2's OSC 1337, or the Kitty graphics protocol (Ghostty, kitty). */
export type ImageProtocol = 'iterm' | 'kitty'

const ITERM_PROGRAMS = new Set(['Orca', 'iTerm.app', 'WezTerm'])

export function detectGraphMode(
	args: readonly string[] = process.argv.slice(2),
	env: Record<string, string | undefined> = process.env
): GraphRequest {
	for (const a of args) {
		if (a === '--graph=image') return 'image'
		if (a === '--graph=text') return 'text'
	}
	const envGraph = (env.GIT_LINES_GRAPH ?? '').toLowerCase()
	return envGraph === 'image' || envGraph === 'text' ? envGraph : 'auto'
}

/** `kittyReply`: the terminal confirmed the Kitty protocol. Null means it cannot show pictures, so draw with text. */
export function pickImageProtocol(
	request: GraphRequest,
	kittyReply: boolean,
	env: Record<string, string | undefined> = process.env
): ImageProtocol | null {
	if (request === 'text') return null
	// tmux and screen swallow pictures. TERM_PROGRAM beats the Orca handle, which other terminals can inherit.
	const multiplexed = Boolean(env.TMUX || env.STY)
	const known = env.TERM_PROGRAM ? ITERM_PROGRAMS.has(env.TERM_PROGRAM) : Boolean(env.ORCA_TERMINAL_HANDLE)
	if (known && !multiplexed) return 'iterm'
	if (kittyReply) return 'kitty'
	return request === 'image' ? 'iterm' : null
}

/** `--head-dot=` wins over GIT_LINES_HEAD_DOT; anything unknown falls back to the default. */
export function detectHeadDot(
	args: readonly string[] = process.argv.slice(2),
	env: Record<string, string | undefined> = process.env
): HeadDot {
	const flag = args.find((a) => a.startsWith('--head-dot='))
	return parseHeadDot((flag?.slice('--head-dot='.length) ?? env.GIT_LINES_HEAD_DOT ?? '').toLowerCase())
}

/** `--theme=` wins over GIT_LINES_THEME; anything unknown falls back to the default. */
export function detectGraphTheme(
	args: readonly string[] = process.argv.slice(2),
	env: Record<string, string | undefined> = process.env
): GraphTheme {
	const flag = args.find((a) => a.startsWith('--theme='))
	return parseGraphTheme((flag?.slice('--theme='.length) ?? env.GIT_LINES_THEME ?? '').toLowerCase())
}

export function parseCellSizeResponse(data: string, cols?: number, rows?: number): CellSize | null {
	const cellMatch = /\x1b\[6;(\d+);(\d+)t/.exec(data)
	if (cellMatch) {
		const height = Number(cellMatch[1])
		const width = Number(cellMatch[2])
		if (width >= 4 && width <= 64 && height >= 8 && height <= 128) {
			return { width, height }
		}
	}
	const winMatch = /\x1b\[4;(\d+);(\d+)t/.exec(data)
	if (winMatch && cols && rows && cols > 0 && rows > 0) {
		const height = Math.round(Number(winMatch[1]) / rows)
		const width = Math.round(Number(winMatch[2]) / cols)
		if (width >= 4 && width <= 64 && height >= 8 && height <= 128) {
			return { width, height }
		}
	}
	return null
}

export interface TerminalGraphics {
	cell: CellSize | null
	kitty: boolean
}

const KITTY_QUERY = '\x1b_Gi=31,s=1,v=1,a=q,t=d,f=24;AAAA\x1b\\'

export function parseKittyReply(data: string): boolean {
	return /\x1b_G[^;\x1b]*i=31[^;\x1b]*;OK\x1b\\/.test(data)
}

/** Asks for the cell size and Kitty picture support. Every terminal answers the last question, which ends the wait. */
export function queryGraphics(timeoutMs = 300, env: Record<string, string | undefined> = process.env): Promise<TerminalGraphics> {
	if (!process.stdin.isTTY || !process.stdout.isTTY) return Promise.resolve({ cell: null, kitty: false })
	return new Promise((resolve) => {
		let buf = ''
		const finish = () => {
			clearTimeout(timer)
			process.stdin.off('data', onData)
			resolve({ cell: parseCellSizeResponse(buf, process.stdout.columns, process.stdout.rows), kitty: parseKittyReply(buf) })
		}
		const onData = (chunk: string) => {
			buf += chunk
			if (/\x1b\[\?[\d;]*c/.test(buf)) finish()
		}
		const timer = setTimeout(finish, timeoutMs)
		process.stdin.on('data', onData)
		// Terminal.app prints the Kitty question as text.
		process.stdout.write(`${env.TERM_PROGRAM === 'Apple_Terminal' ? '' : KITTY_QUERY}\x1b[16t\x1b[14t\x1b[c`)
	})
}

/** Number of terminal columns needed for `laneCount` lanes at panel proportions, plus a 1-cell margin. */
export function imageGraphCols(laneCount: number, cell: CellSize): number {
	const u = cell.height / 26
	const px = Math.max(1, laneCount) * LANE_W * u + 8 * u
	return Math.max(2, Math.ceil(px / cell.width) + 1)
}

/** Render the visible graph strip as a crisp 2x RGBA PNG buffer. */
export function renderGraphStripPng(
	descriptors: readonly GraphRowDescriptor[],
	graphWidth: number,
	graphCols: number,
	cell: CellSize,
	scale = 2,
	headDot: HeadDot = DEFAULT_HEAD_DOT
): Buffer {
	const rowH = cell.height * scale
	const widthPx = Math.max(1, graphCols * cell.width * scale)
	const heightPx = Math.max(1, descriptors.length * rowH)
	const canvas = new Canvas(widthPx, heightPx)

	const u = rowH / 26
	// Panel proportions (src/panel.ts: 16px lanes, panel-sized dots), with lines a bit heavier than the panel's 2px:
	// terminal rows are shorter, so the picture is scaled down and thin lines would look faint.
	const lineW = Math.max(2.5, 2.5 * u)
	const padX = 4 * u
	const laneW = Math.min(LANE_W * u, (widthPx - padX * 2) / Math.max(graphWidth, 1))
	const xAt = (col: number) => padX + col * laneW + laneW / 2
	const wipDash: readonly [number, number] = [3 * u, 2.5 * u]
	const stashDash: readonly [number, number] = [2 * u, 3 * u]

	for (let i = 0; i < descriptors.length; i++) {
		const d = descriptors[i]
		const top = i * rowH
		const mid = top + rowH / 2
		const bottom = (i + 1) * rowH

		if (d.kind === 'uncommitted') {
			const cx = xAt(0)
			canvas.drawLine(cx, mid, cx, bottom, lineW, UNCOMMITTED_HEX, wipDash)
			canvas.clearCircle(cx, mid, 8.5 * u)
			canvas.strokeCircle(cx, mid, 6.5 * u, Math.max(2.5, 2.5 * u), UNCOMMITTED_HEX, wipDash)
			continue
		}

		if (d.kind === 'date') {
			for (const seg of d.passing) {
				const x = xAt(seg.fromCol)
				const dash = seg.color === SIDE ? stashDash : undefined
				const hex = laneHex(seg.color)
				canvas.drawLine(x, top, x, bottom, lineW, hex, dash)
			}
			if (d.uncommittedCol !== undefined) {
				const x = xAt(d.uncommittedCol)
				canvas.drawLine(x, top, x, bottom, lineW, UNCOMMITTED_HEX, wipDash)
			}
			continue
		}

		const { row, isHead, isMerge, isSide, belowWip } = d
		for (const seg of row.segments) {
			const y1 = seg.fromY === 'top' ? top : mid
			const y2 = seg.toY === 'mid' ? mid : bottom
			const isWipSeg = belowWip && seg.fromY === 'top' && seg.fromCol === row.col && seg.toCol === row.col
			const dash = isWipSeg ? wipDash : seg.color === SIDE ? stashDash : undefined
			const hex = isWipSeg ? UNCOMMITTED_HEX : laneHex(seg.color)
			canvas.drawSegment(xAt(seg.fromCol), y1, xAt(seg.toCol), y2, seg.fromY === 'top', lineW, hex, dash)
		}

		const cx = xAt(row.col)
		const color = laneHex(row.color)
		// Dots ~20% larger than the panel's: they are drawn scaled down to the shorter terminal rows.
		canvas.clearCircle(cx, mid, (isHead ? 11 : 8.5) * u)
		if (isSide) {
			canvas.strokeRoundedSquare(cx, mid, 6 * u, 3 * u, lineW, STASH_HEX)
		} else if (isHead) {
			drawHeadDot(canvas, headDot, cx, mid, u, lineW, color, isMerge)
		} else if (isMerge) {
			canvas.strokeCircle(cx, mid, 5.8 * u, lineW, color)
		} else {
			canvas.fillCircle(cx, mid, 5.6 * u, color)
		}
	}

	return canvas.encodePng()
}

/** Same shapes as headDotSvg in src/panel.ts, ~20% larger like the other terminal dots. */
function drawHeadDot(canvas: Canvas, headDot: HeadDot, cx: number, cy: number, u: number, lineW: number, color: string, isMerge: boolean): void {
	switch (headDot) {
		case 'glow':
			canvas.fillCircle(cx, cy, 9.5 * u, color, 0.22)
			canvas.fillCircle(cx, cy, 6.2 * u, color)
			break
		case 'rim':
			if (!isMerge) canvas.fillCircle(cx, cy, 6.7 * u, color)
			canvas.strokeCircle(cx, cy, 6.7 * u, lineW, textHex(TEXT_HEX))
			break
		case 'diamond':
			canvas.drawDiamond(cx, cy, 6 * u, 1.8 * u, lineW, color, !isMerge)
			break
		default:
			canvas.strokeCircle(cx, cy, 8.4 * u, lineW, color)
			if (isMerge) canvas.strokeCircle(cx, cy, 3.4 * u, 1.9 * u, color)
			else canvas.fillCircle(cx, cy, 4.1 * u, color)
	}
}

/** Encode a PNG buffer as an iTerm2 / Orca OSC 1337 inline image escape sequence. */
export function formatIterm2Image(png: Buffer, widthCells: number, heightCells: number): string {
	return `\x1b]1337;File=inline=1;width=${widthCells};height=${heightCells};preserveAspectRatio=0:${png.toString('base64')}\x07`
}

/** Kitty pictures stay on screen until deleted, even when the text under them is rewritten. */
export const KITTY_CLEAR = '\x1b_Ga=d,d=I,i=1,q=2\x1b\\'

/** Encode a PNG buffer for the Kitty graphics protocol: 4096-byte chunks, no replies, cursor stays put. */
export function formatKittyImage(png: Buffer, widthCells: number, heightCells: number): string {
	const data = png.toString('base64')
	let out = ''
	for (let i = 0; i < data.length; i += 4096) {
		const first = i === 0 ? `a=T,f=100,i=1,p=1,C=1,c=${widthCells},r=${heightCells},` : ''
		out += `\x1b_G${first}q=2,m=${i + 4096 < data.length ? 1 : 0};${data.slice(i, i + 4096)}\x1b\\`
	}
	return out
}
