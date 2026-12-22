import fs from 'node:fs'
import { HEAD_DOTS, type HeadDot } from '../src/core/head_dot.ts'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { inflateSync } from 'node:zlib'
import { SIDE, layoutGraph } from '../src/core/graph.ts'
import { detectGraphMode, detectHeadDot, formatIterm2Image, imageGraphCols, parseCellSizeResponse, renderGraphStripPng } from './image_graph.ts'
import { Canvas } from './raster.ts'
import { renderGraphView } from './render.ts'

test('Canvas.encodePng writes valid PNG signature, IHDR, IDAT (zlib roundtrip), and IEND', () => {
	const c = new Canvas(10, 8)
	c.fillCircle(5, 4, 2, '#c9a227')
	const png = c.encodePng()

	// PNG signature
	assert.deepEqual([...png.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10])

	// IHDR chunk at offset 8
	assert.equal(png.readUInt32BE(8), 13)
	assert.equal(png.subarray(12, 16).toString('ascii'), 'IHDR')
	assert.equal(png.readUInt32BE(16), 10) // width
	assert.equal(png.readUInt32BE(20), 8) // height
	assert.equal(png[24], 8) // bit depth
	assert.equal(png[25], 6) // RGBA

	// IDAT chunk at offset 33
	const idatLen = png.readUInt32BE(33)
	assert.equal(png.subarray(37, 41).toString('ascii'), 'IDAT')
	const raw = inflateSync(png.subarray(41, 41 + idatLen))
	assert.equal(raw.length, (1 + 10 * 4) * 8)

	// IEND chunk at end
	const iendOff = 33 + 12 + idatLen
	assert.equal(png.readUInt32BE(iendOff), 0)
	assert.equal(png.subarray(iendOff + 4, iendOff + 8).toString('ascii'), 'IEND')
})

test('Canvas primitives: fillCircle, clearCircle, drawSegment, and dashed strokes', () => {
	const c = new Canvas(40, 40)
	c.fillCircle(20, 20, 4, '#d9558c')
	const center = (20 * 40 + 20) * 4
	assert.equal(c.data[center], 0xd9)
	assert.equal(c.data[center + 1], 0x55)
	assert.equal(c.data[center + 2], 0x8c)
	assert.equal(c.data[center + 3], 255)

	c.clearCircle(20, 20, 3)
	assert.equal(c.data[center + 3], 0)

	// Quarter-circle segment from (10, 20) to (25, 40)
	c.drawSegment(10, 20, 25, 40, false, 2, '#3cb3a3')
	const hasCurvePixel = c.data[(20 * 40 + 10) * 4 + 3] > 200 && c.data[(39 * 40 + 25) * 4 + 3] > 200
	assert.ok(hasCurvePixel, 'segment should draw start and end pixels')

	// Dashed vertical line has both opaque and transparent pixels
	const d = new Canvas(10, 30)
	d.drawLine(5, 0, 5, 30, 2, '#f0a33a', [3, 3])
	const alphas: number[] = []
	for (let y = 0; y < 30; y++) alphas.push(d.data[(y * 10 + 5) * 4 + 3])
	assert.ok(alphas.some((a) => a > 200) && alphas.some((a) => a === 0), 'dashed line should alternate on/off')
})

test('detectGraphMode and parseCellSizeResponse handle flags, env, and CSI replies', () => {
	assert.equal(detectGraphMode(['--graph=image'], { TERM_PROGRAM: 'Apple_Terminal' }), 'image')
	assert.equal(detectGraphMode(['--graph=text'], { TERM_PROGRAM: 'Orca', ORCA_TERMINAL_HANDLE: 'term_1' }), 'text')
	assert.equal(detectGraphMode([], { GIT_LINES_GRAPH: 'image' }), 'image')
	assert.equal(detectGraphMode([], { ORCA_TERMINAL_HANDLE: 'term_1' }), 'image')
	assert.equal(detectGraphMode([], { TERM_PROGRAM: 'iTerm.app' }), 'image')
	assert.equal(detectGraphMode([], { TERM_PROGRAM: 'Apple_Terminal', TERM: 'xterm-256color' }), 'text')

	assert.deepEqual(parseCellSizeResponse('\x1b[6;18;9t'), { width: 9, height: 18 })
	assert.deepEqual(parseCellSizeResponse('\x1b[4;540;900t', 100, 30), { width: 9, height: 18 })
	assert.equal(parseCellSizeResponse('\x1b[6;0;0t'), null)
})

test('renderGraphStripPng renders layout-to-pixels PNG and OSC 1337 sequence', () => {
	const page = {
		commits: [
			{
				hash: '1111111000000000000000000000000000000000',
				parents: ['2222222000000000000000000000000000000000', '3333333000000000000000000000000000000000'],
				author: 'Dylan',
				email: 'd@e.com',
				date: 1_765_872_000,
				committed: 1_765_872_000,
				subject: 'Merge PR #1'
			},
			{
				hash: '3333333000000000000000000000000000000000',
				parents: ['2222222000000000000000000000000000000000'],
				author: 'Dylan',
				email: 'd@e.com',
				date: 1_765_872_000,
				committed: 1_765_872_000,
				subject: 'branch work'
			},
			{
				hash: '2222222000000000000000000000000000000000',
				parents: [],
				author: 'Dylan',
				email: 'd@e.com',
				date: 1_765_785_600,
				committed: 1_765_785_600,
				subject: 'base'
			}
		],
		refs: { heads: [], remotes: [], tags: [] },
		head: { hash: '1111111000000000000000000000000000000000', branch: 'dev', upstream: null, ahead: 0, behind: 0 },
		stashes: [],
		uncommitted: 1
	}

	const out = renderGraphView(page, {
		width: 80,
		selectedIndex: -1,
		mode: 'truecolor',
		now: 1_765_872_000_000,
		blankGraph: true
	})
	assert.equal(out.rowDescriptors.length, out.lines.length)
	assert.equal(layoutGraph(page.commits).width, out.graphWidth)
	assert.ok(SIDE === -1)

	assert.equal(imageGraphCols(3, { width: 9, height: 18 }), 6) // 16px lanes, as in the panel
	assert.equal(imageGraphCols(6, { width: 9, height: 18 }), 9)

	const png = renderGraphStripPng(out.rowDescriptors, out.graphWidth, out.graphCols, { width: 9, height: 18 }, 2)
	assert.equal(png.readUInt32BE(16), out.graphCols * 9 * 2)
	assert.equal(png.readUInt32BE(20), out.rowDescriptors.length * 18 * 2)

	const seq = formatIterm2Image(png, out.graphCols, out.rowDescriptors.length)
	assert.ok(seq.startsWith(`\x1b]1337;File=inline=1;width=${out.graphCols};height=${out.rowDescriptors.length};preserveAspectRatio=0:`))
	assert.ok(seq.endsWith('\x07'))
})

test('detectHeadDot: flag beats env, unknown values fall back to bullseye', () => {
	assert.equal(detectHeadDot([], {}), 'bullseye')
	assert.equal(detectHeadDot([], { GIT_LINES_HEAD_DOT: 'Glow' }), 'glow')
	assert.equal(detectHeadDot(['--head-dot=diamond'], { GIT_LINES_HEAD_DOT: 'glow' }), 'diamond')
	assert.equal(detectHeadDot(['--head-dot=nope'], {}), 'bullseye')
})

test('every head dot style draws its own picture, and merges differ except with glow', () => {
	const strip = (style: HeadDot, isMerge: boolean) => renderGraphStripPng(
		[{ kind: 'commit', row: { col: 0, color: 0, segments: [] }, isHead: true, isMerge, isSide: false, belowWip: false }],
		1, 4, { width: 9, height: 18 }, 2, style
	).toString('base64')
	assert.equal(new Set(HEAD_DOTS.map((d) => strip(d, false))).size, HEAD_DOTS.length)
	for (const d of HEAD_DOTS) assert.equal(strip(d, true) === strip(d, false), d === 'glow', d)
})

test('the headDotStyle setting offers exactly the styles the code draws', () => {
	const manifest = JSON.parse(fs.readFileSync('orca-plugin.json', 'utf8'))
	const setting = manifest.contributes.settings.find((s: { key: string }) => s.key === 'headDotStyle')
	assert.deepEqual(setting.enum, [...HEAD_DOTS])
	assert.equal(setting.default, 'bullseye')
})
