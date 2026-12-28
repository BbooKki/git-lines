import { assert, test } from 'orca/testing'
import { dragGraph, graphWidth, naturalGraphWidth } from './columns'

const cases = [1, 2, 3, 6].flatMap((lanes) => [false, true].flatMap((arrow) => [1, lanes].map((head) => ({ lanes, arrow, head }))))
const dragTo = (wanted: number, lanes: number, head: number, arrow: boolean) => graphWidth(dragGraph(wanted, lanes, arrow), lanes, head, arrow)

test('the graph edge follows the pointer both ways while all lanes fit, with or without the arrow', () => {
	for (const { lanes, arrow, head } of cases) {
		const full = naturalGraphWidth(lanes, false)
		for (let wanted = full; wanted <= full + 300; wanted++) {
			const { width } = dragTo(wanted, lanes, head, arrow)
			assert.ok(Math.abs(width - wanted) <= 2, `${lanes} lanes, arrow ${arrow}: ${wanted} gave ${width}`)
		}
	}
})

test('dragging one way never moves the edge the other way, down to one lane', () => {
	for (const { lanes, arrow, head } of cases) {
		let last = Infinity
		for (let wanted = 400; wanted >= 0; wanted--) {
			const { width } = dragTo(wanted, lanes, head, arrow)
			assert.ok(width <= last, `${lanes} lanes, arrow ${arrow}: ${wanted} gave ${width} after ${last}`)
			last = width
		}
		assert.equal(last, lanes === 1 ? 24 : 22)
	}
})

test('without a choice the column is as wide as the graph needs, and a width set in a small repo never cuts a big one', () => {
	assert.deepEqual(graphWidth({}, 3, 1, true), { width: 86, arrow: true })
	for (const w of [24, 35, 60, 120]) assert.ok(graphWidth(dragGraph(w, 1, true), 6, 1, true).width >= naturalGraphWidth(6, false))
})

test('the arrow only shows where it fits right of the lanes on its row', () => {
	assert.equal(dragTo(50, 1, 1, true).arrow, true)
	assert.equal(dragTo(44, 1, 1, true).arrow, false)
	for (const { lanes, arrow, head } of cases) for (let w = 0; w < 200; w++) {
		const r = dragTo(w, lanes, head, arrow)
		if (r.arrow) assert.ok(arrow && r.width >= head * 16 + 34)
	}
})
