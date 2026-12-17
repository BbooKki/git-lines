// Image-mode graph renderer (OSC 1337 inline PNG) and terminal capability detection.
import { SIDE, type Row, type Segment } from '../src/core/graph.ts'
import { STASH_HEX, UNCOMMITTED_HEX } from './ansi.ts'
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

const IMAGE_TERM_PROGRAMS = new Set(['Orca', 'iTerm.app', 'WezTerm', 'ghostty'])

export function detectGraphMode(
	args: readonly string[] = process.argv.slice(2),
	env: Record<string, string | undefined> = process.env
): GraphMode {
	for (const a of args) {
		if (a === '--graph=image') return 'image'
		if (a === '--graph=text') return 'text'
	}
	const envGraph = (env.GIT_LINES_GRAPH ?? '').toLowerCase()
	if (envGraph === 'image') return 'image'
	if (envGraph === 'text') return 'text'

	if (env.ORCA_TERMINAL_HANDLE) return 'image'
	if (env.TERM_PROGRAM && IMAGE_TERM_PROGRAMS.has(env.TERM_PROGRAM)) return 'image'
	if (env.TERM === 'xterm-kitty') return 'image'
	return 'text'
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

/** Query terminal cell pixel dimensions via CSI 16 t (fallback CSI 14 t). */
export function queryCellSize(timeoutMs = 150): Promise<CellSize | null> {
	if (!process.stdin.isTTY || !process.stdout.isTTY) return Promise.resolve(null)
	return new Promise((resolve) => {
		let buf = ''
		let done = false
		const finish = (res: CellSize | null) => {
			if (done) return
			done = true
			clearTimeout(timer)
			process.stdin.off('data', onData)
			resolve(res)
		}
		const onData = (chunk: string) => {
			buf += chunk
			const parsed = parseCellSizeResponse(buf, process.stdout.columns, process.stdout.rows)
			if (parsed) finish(parsed)
		}
		const timer = setTimeout(() => finish(null), timeoutMs)
		process.stdin.on('data', onData)
		process.stdout.write('\x1b[16t\x1b[14t')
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
	scale = 2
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
		canvas.clearCircle(cx, mid, (isHead ? 9.5 : 8.5) * u)
		if (isSide) {
			canvas.strokeRoundedSquare(cx, mid, 6 * u, 3 * u, lineW, STASH_HEX)
		} else if (isHead) {
			// Like the panel: a filled dot with a soft glow, not a ring.
			canvas.fillCircle(cx, mid, 9.5 * u, color, 0.22)
			canvas.fillCircle(cx, mid, 6.2 * u, color)
		} else if (isMerge) {
			canvas.strokeCircle(cx, mid, 5.8 * u, lineW, color)
		} else {
			canvas.fillCircle(cx, mid, 5.6 * u, color)
		}
	}

	return canvas.encodePng()
}

/** Encode a PNG buffer as an iTerm2 / Orca OSC 1337 inline image escape sequence. */
export function formatIterm2Image(png: Buffer, widthCells: number, heightCells: number): string {
	return `\x1b]1337;File=inline=1;width=${widthCells};height=${heightCells};preserveAspectRatio=0:${png.toString('base64')}\x07`
}
