import { assert, test } from 'orca/testing'
import { SIDE, layoutGraph, type GraphCommit } from './core/graph'

const c = (hash: string, ...parents: string[]): GraphCommit => ({ hash, parents })
const cols = (commits: GraphCommit[]) => layoutGraph(commits).rows.map((r) => r.col)

test('a straight history stays in one column', () => {
	const layout = layoutGraph([c('c', 'b'), c('b', 'a'), c('a')])
	assert.deepEqual(layout.rows.map((r) => r.col), [0, 0, 0])
	assert.equal(layout.width, 1)
	// The root commit has a line in from above and none going down.
	assert.deepEqual(layout.rows[2].segments, [{ fromCol: 0, fromY: 'top', toCol: 0, toY: 'mid', color: 0 }])
})

test('a merge opens a lane for the second parent and closes it at the fork', () => {
	// m merges f into main; f and b both come from a.
	const commits = [c('m', 'b', 'f'), c('f', 'a'), c('b', 'a'), c('a')]
	assert.deepEqual(cols(commits), [0, 1, 0, 0])
	const rows = layoutGraph(commits).rows
	// m draws a curve down into column 1.
	assert.ok(rows[0].segments.some((s) => s.fromCol === 0 && s.toCol === 1 && s.toY === 'bottom'))
	// a closes column 1 with a curve from the top of column 1 into its dot.
	assert.ok(rows[3].segments.some((s) => s.fromCol === 1 && s.fromY === 'top' && s.toCol === 0 && s.toY === 'mid'))
})

test('two branch tips get two lanes with different colours', () => {
	const layout = layoutGraph([c('x', 'a'), c('y', 'a'), c('a')])
	assert.deepEqual(layout.rows.map((r) => r.col), [0, 1, 0])
	assert.notEqual(layout.rows[0].color, layout.rows[1].color)
	assert.equal(layout.width, 2)
})

test('a lane passing a commit is drawn straight through that row', () => {
	const rows = layoutGraph([c('x', 'a'), c('y', 'b'), c('b', 'a'), c('a')]).rows
	// Row of y (col 1): lane 0 (waiting for a) passes straight through.
	assert.ok(rows[1].segments.some((s) => s.fromCol === 0 && s.fromY === 'top' && s.toCol === 0 && s.toY === 'bottom'))
})

test('a freed column is reused instead of growing the graph', () => {
	// feature1 merged, then feature2 merged later: both use column 1.
	const commits = [
		c('m2', 'm1', 'f2'), c('f2', 'm1'),
		c('m1', 'a', 'f1'), c('f1', 'a'),
		c('a')
	]
	const layout = layoutGraph(commits)
	assert.deepEqual(layout.rows.map((r) => r.col), [0, 1, 0, 1, 0])
	assert.equal(layout.width, 2)
})

test('an octopus merge opens one lane per extra parent', () => {
	const layout = layoutGraph([c('o', 'a', 'b', 'd'), c('d', 'a'), c('b', 'a'), c('a')])
	assert.deepEqual(layout.rows.map((r) => r.col), [0, 2, 1, 0])
	assert.equal(layout.width, 3)
})

test('lanes waiting for the same parent join at that parent, in the left-most column', () => {
	// Two tips x and y share parent a: y keeps its own lane down to a, where it curves in.
	const rows = layoutGraph([c('x', 'a'), c('y', 'a'), c('a')]).rows
	assert.ok(rows[1].segments.some((s) => s.fromCol === 1 && s.fromY === 'mid' && s.toCol === 1 && s.toY === 'bottom'))
	assert.equal(rows[2].col, 0)
	assert.ok(rows[2].segments.some((s) => s.fromCol === 1 && s.fromY === 'top' && s.toCol === 0 && s.toY === 'mid'))
})

test('parents outside the loaded page keep their lane open to the bottom', () => {
	const rows = layoutGraph([c('b', 'a')]).rows
	assert.ok(rows[0].segments.some((s) => s.fromY === 'mid' && s.toY === 'bottom'))
})

test('a stash hangs off its base with a side colour and never colours the real branch', () => {
	// stash s made on main commit m; feature f also from m's parent a.
	const rows = layoutGraph([{ hash: 's', parents: ['m'], side: true }, c('f', 'a'), c('m', 'a'), c('a')]).rows
	assert.equal(rows[0].color, SIDE)
	assert.notEqual(rows[2].color, SIDE, 'main keeps a real colour')
	assert.equal(rows[2].col, 0, 'main stays in the left column')
	// the stash's line down to m is a side-coloured segment
	assert.ok(rows[1].segments.some((x) => x.color === SIDE && x.fromY === 'top' && x.toY === 'bottom'))
	assert.equal(rows[1].color, 0, 'feature still gets the first real colour')
})
