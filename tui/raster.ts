// Zero-dependency RGBA rasterizer and PNG encoder for the TUI graph column.
import { deflateSync } from 'node:zlib'

function parseHex(hex: string): [number, number, number] {
	const h = hex.startsWith('#') ? hex.slice(1) : hex
	const n = Number.parseInt(h, 16)
	return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

function clamp01(v: number): number {
	return v < 0 ? 0 : v > 1 ? 1 : v
}

function distToSegment(px: number, py: number, x1: number, y1: number, x2: number, y2: number): number {
	const dx = x2 - x1
	const dy = y2 - y1
	const lenSq = dx * dx + dy * dy
	if (lenSq === 0) return Math.hypot(px - x1, py - y1)
	const t = clamp01(((px - x1) * dx + (py - y1) * dy) / lenSq)
	return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy))
}

function dashAlpha(pos: number, dash?: readonly [number, number]): number {
	if (!dash) return 1
	const [on, off] = dash
	const period = on + off
	if (period <= 0) return 1
	const m = ((pos % period) + period) % period
	// Soft 1px edge on dash boundaries
	if (m < on) return clamp01(Math.min(m + 0.5, on - m + 0.5))
	return 0
}

export class Canvas {
	readonly width: number
	readonly height: number
	readonly data: Uint8Array

	constructor(width: number, height: number) {
		this.width = Math.max(1, Math.round(width))
		this.height = Math.max(1, Math.round(height))
		this.data = new Uint8Array(this.width * this.height * 4)
	}

	blendPixel(x: number, y: number, r: number, g: number, b: number, alpha: number): void {
		if (x < 0 || x >= this.width || y < 0 || y >= this.height || alpha <= 0) return
		const a = clamp01(alpha)
		const idx = (y * this.width + x) * 4
		const da = this.data[idx + 3] / 255
		const outA = a + da * (1 - a)
		if (outA <= 0) return
		this.data[idx] = Math.round((r * a + this.data[idx] * da * (1 - a)) / outA)
		this.data[idx + 1] = Math.round((g * a + this.data[idx + 1] * da * (1 - a)) / outA)
		this.data[idx + 2] = Math.round((b * a + this.data[idx + 2] * da * (1 - a)) / outA)
		this.data[idx + 3] = Math.round(outA * 255)
	}

	/** Erase alpha inside a circle (anti-aliased) to create a clean background gap around dots. */
	clearCircle(cx: number, cy: number, radius: number): void {
		const minX = Math.max(0, Math.floor(cx - radius - 1))
		const maxX = Math.min(this.width - 1, Math.ceil(cx + radius + 1))
		const minY = Math.max(0, Math.floor(cy - radius - 1))
		const maxY = Math.min(this.height - 1, Math.ceil(cy + radius + 1))
		for (let y = minY; y <= maxY; y++) {
			for (let x = minX; x <= maxX; x++) {
				const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy)
				const keep = clamp01(d - (radius - 0.5))
				if (keep < 1) {
					const idx = (y * this.width + x) * 4
					this.data[idx + 3] = Math.round(this.data[idx + 3] * keep)
				}
			}
		}
	}

	/** `opacity` < 1 draws a see-through fill (used for the soft glow around HEAD). */
	fillCircle(cx: number, cy: number, radius: number, hex: string, opacity = 1): void {
		const [r, g, b] = parseHex(hex)
		const minX = Math.max(0, Math.floor(cx - radius - 1))
		const maxX = Math.min(this.width - 1, Math.ceil(cx + radius + 1))
		const minY = Math.max(0, Math.floor(cy - radius - 1))
		const maxY = Math.min(this.height - 1, Math.ceil(cy + radius + 1))
		for (let y = minY; y <= maxY; y++) {
			for (let x = minX; x <= maxX; x++) {
				const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy)
				const cov = clamp01(radius + 0.5 - d)
				if (cov > 0) this.blendPixel(x, y, r, g, b, cov * opacity)
			}
		}
	}

	strokeCircle(cx: number, cy: number, radius: number, strokeW: number, hex: string, dash?: readonly [number, number]): void {
		const [r, g, b] = parseHex(hex)
		const half = strokeW / 2
		const outer = radius + half + 1
		const minX = Math.max(0, Math.floor(cx - outer))
		const maxX = Math.min(this.width - 1, Math.ceil(cx + outer))
		const minY = Math.max(0, Math.floor(cy - outer))
		const maxY = Math.min(this.height - 1, Math.ceil(cy + outer))
		for (let y = minY; y <= maxY; y++) {
			for (let x = minX; x <= maxX; x++) {
				const dx = x + 0.5 - cx
				const dy = y + 0.5 - cy
				const d = Math.abs(Math.hypot(dx, dy) - radius)
				let cov = clamp01(half + 0.5 - d)
				if (cov > 0 && dash) {
					const angle = (Math.atan2(dy, dx) + Math.PI * 2) % (Math.PI * 2)
					cov *= dashAlpha(angle * radius, dash)
				}
				if (cov > 0) this.blendPixel(x, y, r, g, b, cov)
			}
		}
	}

	strokeRoundedSquare(cx: number, cy: number, halfSize: number, cornerR: number, strokeW: number, hex: string): void {
		this.roundedSquare(cx, cy, halfSize, cornerR, strokeW, hex, false, false)
	}

	/** A rounded square turned 45°; `filled` also paints the inside. */
	drawDiamond(cx: number, cy: number, halfSize: number, cornerR: number, strokeW: number, hex: string, filled: boolean): void {
		this.roundedSquare(cx, cy, halfSize, cornerR, strokeW, hex, filled, true)
	}

	private roundedSquare(cx: number, cy: number, halfSize: number, cornerR: number, strokeW: number, hex: string, filled: boolean, turned: boolean): void {
		const [r, g, b] = parseHex(hex)
		const half = strokeW / 2
		const pad = (halfSize + half) * (turned ? Math.SQRT2 : 1) + 1
		const minX = Math.max(0, Math.floor(cx - pad))
		const maxX = Math.min(this.width - 1, Math.ceil(cx + pad))
		const minY = Math.max(0, Math.floor(cy - pad))
		const maxY = Math.min(this.height - 1, Math.ceil(cy + pad))
		const inner = halfSize - cornerR
		for (let y = minY; y <= maxY; y++) {
			for (let x = minX; x <= maxX; x++) {
				const dx = x + 0.5 - cx
				const dy = y + 0.5 - cy
				const qx = Math.abs(turned ? (dx + dy) * Math.SQRT1_2 : dx) - inner
				const qy = Math.abs(turned ? (dy - dx) * Math.SQRT1_2 : dy) - inner
				const sdf = Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - cornerR
				const cov = clamp01(half + 0.5 - (filled ? sdf : Math.abs(sdf)))
				if (cov > 0) this.blendPixel(x, y, r, g, b, cov)
			}
		}
	}

	drawLine(
		x1: number,
		y1: number,
		x2: number,
		y2: number,
		strokeW: number,
		hex: string,
		dash?: readonly [number, number],
		dashOffset = 0
	): void {
		const [r, g, b] = parseHex(hex)
		const half = strokeW / 2
		const pad = half + 1
		const minX = Math.max(0, Math.floor(Math.min(x1, x2) - pad))
		const maxX = Math.min(this.width - 1, Math.ceil(Math.max(x1, x2) + pad))
		const minY = Math.max(0, Math.floor(Math.min(y1, y2) - pad))
		const maxY = Math.min(this.height - 1, Math.ceil(Math.max(y1, y2) + pad))
		const dx = x2 - x1
		const dy = y2 - y1
		const len = Math.hypot(dx, dy)
		for (let y = minY; y <= maxY; y++) {
			for (let x = minX; x <= maxX; x++) {
				const px = x + 0.5
				const py = y + 0.5
				const d = distToSegment(px, py, x1, y1, x2, y2)
				let cov = clamp01(half + 0.5 - d)
				if (cov > 0 && dash && len > 0) {
					const proj = ((px - x1) * dx + (py - y1) * dy) / len
					cov *= dashAlpha(dashOffset + proj, dash)
				}
				if (cov > 0) this.blendPixel(x, y, r, g, b, cov)
			}
		}
	}

	/** Draw a quarter-circle arc centered at (cx, cy) between `startRad` and `endRad` (0 = +x, PI/2 = +y). */
	drawArc(
		cx: number,
		cy: number,
		radius: number,
		startRad: number,
		endRad: number,
		strokeW: number,
		hex: string,
		dash?: readonly [number, number],
		dashOffset = 0
	): void {
		const [r, g, b] = parseHex(hex)
		const half = strokeW / 2
		const outer = radius + half + 1
		const minX = Math.max(0, Math.floor(cx - outer))
		const maxX = Math.min(this.width - 1, Math.ceil(cx + outer))
		const minY = Math.max(0, Math.floor(cy - outer))
		const maxY = Math.min(this.height - 1, Math.ceil(cy + outer))
		const sweep = normAngle(endRad - startRad)
		for (let y = minY; y <= maxY; y++) {
			for (let x = minX; x <= maxX; x++) {
				const dx = x + 0.5 - cx
				const dy = y + 0.5 - cy
				const rel = normAngle(Math.atan2(dy, dx) - startRad)
				// Allow tiny angular margin for round caps at the endpoints
				const angMargin = (half + 0.5) / Math.max(radius, 1)
				if (rel > sweep + angMargin && rel < Math.PI * 2 - angMargin) continue
				const d = Math.abs(Math.hypot(dx, dy) - radius)
				let cov = clamp01(half + 0.5 - d)
				if (cov > 0 && dash) {
					cov *= dashAlpha(dashOffset + Math.min(rel, sweep) * radius, dash)
				}
				if (cov > 0) this.blendPixel(x, y, r, g, b, cov)
			}
		}
	}

	/**
	 * Draw a railway lane segment matching `segmentPath` in src/panel.ts:
	 * straight line, or across/down + quarter-circle of radius min(|dx|, |dy|).
	 */
	drawSegment(
		x1: number,
		y1: number,
		x2: number,
		y2: number,
		isTopStart: boolean,
		strokeW: number,
		hex: string,
		dash?: readonly [number, number]
	): void {
		if (x1 === x2) {
			this.drawLine(x1, y1, x2, y2, strokeW, hex, dash)
			return
		}
		const dir = x2 > x1 ? 1 : -1
		const r = Math.min(Math.abs(x2 - x1), Math.abs(y2 - y1))
		if (isTopStart) {
			// Coming down from top into mid: down, quarter-circle, across.
			const straightY = y2 - r
			let offset = 0
			if (straightY > y1) {
				this.drawLine(x1, y1, x1, straightY, strokeW, hex, dash, offset)
				offset += straightY - y1
			}
			const cx = x1 + dir * r
			const cy = y2 - r
			if (dir > 0) {
				this.drawArc(cx, cy, r, Math.PI / 2, Math.PI, strokeW, hex, dash, offset)
			} else {
				this.drawArc(cx, cy, r, 0, Math.PI / 2, strokeW, hex, dash, offset)
			}
			offset += (Math.PI / 2) * r
			const arcEndX = x1 + dir * r
			if (Math.abs(x2 - arcEndX) > 0.01) {
				this.drawLine(arcEndX, y2, x2, y2, strokeW, hex, dash, offset)
			}
		} else {
			// Leaving mid for bottom: across, quarter-circle, down.
			const arcStartX = x2 - dir * r
			let offset = 0
			if (Math.abs(arcStartX - x1) > 0.01) {
				this.drawLine(x1, y1, arcStartX, y1, strokeW, hex, dash, offset)
				offset += Math.abs(arcStartX - x1)
			}
			const cx = x2 - dir * r
			const cy = y1 + r
			if (dir > 0) {
				this.drawArc(cx, cy, r, (Math.PI * 3) / 2, Math.PI * 2, strokeW, hex, dash, offset)
			} else {
				this.drawArc(cx, cy, r, Math.PI, (Math.PI * 3) / 2, strokeW, hex, dash, offset)
			}
			offset += (Math.PI / 2) * r
			const arcEndY = y1 + r
			if (y2 > arcEndY) {
				this.drawLine(x2, arcEndY, x2, y2, strokeW, hex, dash, offset)
			}
		}
	}

	encodePng(): Buffer {
		const stride = 1 + this.width * 4
		const raw = Buffer.alloc(stride * this.height)
		for (let y = 0; y < this.height; y++) {
			const rowOff = y * stride
			raw[rowOff] = 0 // filter type 0 (None)
			raw.set(this.data.subarray(y * this.width * 4, (y + 1) * this.width * 4), rowOff + 1)
		}
		const compressed = deflateSync(raw)
		const ihdr = Buffer.alloc(13)
		ihdr.writeUInt32BE(this.width, 0)
		ihdr.writeUInt32BE(this.height, 4)
		ihdr[8] = 8 // bit depth
		ihdr[9] = 6 // color type RGBA
		ihdr[10] = 0 // compression
		ihdr[11] = 0 // filter
		ihdr[12] = 0 // interlace

		const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])
		return Buffer.concat([sig, pngChunk('IHDR', ihdr), pngChunk('IDAT', compressed), pngChunk('IEND', Buffer.alloc(0))])
	}
}

function normAngle(a: number): number {
	const twoPi = Math.PI * 2
	return ((a % twoPi) + twoPi) % twoPi
}

const CRC_TABLE = (() => {
	const t = new Uint32Array(256)
	for (let n = 0; n < 256; n++) {
		let c = n
		for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1)
		t[n] = c >>> 0
	}
	return t
})()

function crc32(buf: Uint8Array): number {
	let c = 0xffffffff
	for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8)
	return (c ^ 0xffffffff) >>> 0
}

function pngChunk(type: string, data: Uint8Array): Buffer {
	const out = Buffer.alloc(12 + data.length)
	out.writeUInt32BE(data.length, 0)
	out.set(Buffer.from(type, 'ascii'), 4)
	out.set(data, 8)
	out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length)
	return out
}
