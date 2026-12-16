// Lane layout for a commit graph.
//
// Input: commits ordered children-before-parents (as `git log --date-order` prints them).
// Output: one Row per commit, describing what to draw inside that row's band:
// the commit's dot and every line segment that crosses the band.
//
// Columns are stable while a lane is open (no compaction), and a freed column is
// reused by the next lane that needs one, so lines never jump sideways mid-lane.

export interface GraphCommit {
	hash: string
	parents: string[]
	/** Side entries such as stashes: their lane gets colour SIDE and never colours a real commit. */
	side?: boolean
}

/** Colour index for side lanes (stashes); the panel draws it dashed and grey. */
export const SIDE = -1

/** One line inside a row band. `y` positions: 'top' | 'mid' | 'bottom'. */
export interface Segment {
	fromCol: number
	fromY: 'top' | 'mid'
	toCol: number
	toY: 'mid' | 'bottom'
	color: number
}

export interface Row {
	/** Column of the commit dot. */
	col: number
	/** Colour index of the commit's lane. */
	color: number
	segments: Segment[]
}

export interface Layout {
	rows: Row[]
	/** Number of columns the widest row needs. */
	width: number
}

interface Lane {
	/** Hash this lane is waiting for (the next commit drawn in it). */
	hash: string
	color: number
}

export function layoutGraph(commits: readonly GraphCommit[]): Layout {
	const lanes: (Lane | null)[] = []
	const rows: Row[] = []
	let nextColor = 0
	let width = 0

	const freeSlot = (): number => {
		const i = lanes.indexOf(null)
		return i === -1 ? lanes.length : i
	}

	for (const commit of commits) {
		const segments: Segment[] = []

		// Lanes that were waiting for this commit: the first becomes its column,
		// the others (children from other branches) close here.
		const waiting: number[] = []
		lanes.forEach((lane, i) => {
			if (lane && lane.hash === commit.hash) waiting.push(i)
		})

		let col: number
		let color: number
		if (waiting.length > 0) {
			// Prefer a real lane over a side lane (a stash) for this commit's column and colour.
			col = waiting.find((i) => (lanes[i] as Lane).color !== SIDE) ?? waiting[0]
			color = (lanes[col] as Lane).color
			if (color === SIDE && !commit.side) color = nextColor++
			const ordered = [col, ...waiting.filter((i) => i !== col)]
			waiting.splice(0, waiting.length, ...ordered)
			segments.push({ fromCol: col, fromY: 'top', toCol: col, toY: 'mid', color })
			for (const j of waiting.slice(1)) {
				segments.push({ fromCol: j, fromY: 'top', toCol: col, toY: 'mid', color: (lanes[j] as Lane).color })
				lanes[j] = null
			}
		} else {
			// A branch tip nobody above points to: start a new lane.
			col = freeSlot()
			color = commit.side ? SIDE : nextColor++
		}

		// Lanes just passing through this row.
		lanes.forEach((lane, j) => {
			if (lane && j !== col && lane.hash !== commit.hash) {
				segments.push({ fromCol: j, fromY: 'top', toCol: j, toY: 'bottom', color: lane.color })
			}
		})

		// Parents: the first continues this lane, the others join or open lanes.
		const [first, ...others] = commit.parents
		if (first === undefined) {
			lanes[col] = null
		} else {
			// Keep drawing in this lane even when another lane waits for the same parent:
			// the lanes join at the parent's row, so the left-most lane keeps the line.
			lanes[col] = { hash: first, color }
			segments.push({ fromCol: col, fromY: 'mid', toCol: col, toY: 'bottom', color })
		}
		for (const parent of others) {
			let target = lanes.findIndex((lane) => lane !== null && lane.hash === parent)
			if (target === -1) {
				target = freeSlot()
				lanes[target] = { hash: parent, color: nextColor++ }
			}
			segments.push({ fromCol: col, fromY: 'mid', toCol: target, toY: 'bottom', color: (lanes[target] as Lane).color })
		}

		while (lanes.length > 0 && lanes[lanes.length - 1] === null) lanes.pop()
		for (const s of segments) width = Math.max(width, s.fromCol + 1, s.toCol + 1)
		width = Math.max(width, col + 1)
		rows.push({ col, color, segments })
	}

	return { rows, width }
}
