/** Lane width, and the room right of the lanes for the "you are here" arrow. Pure, unit-tested. */
export const LANE_W = 16
export const ARROW_GAP = 30

/**
 * What the person chose by dragging the graph's edge. `extra` is the room right of the lanes, so it suits every
 * repository; `cut` hides the outer lanes. Neither: just as wide as the graph needs.
 */
export interface GraphChoice { extra?: number; cut?: number }
export interface GraphWidth { width: number; arrow: boolean }

const lanesWidth = (lanes: number): number => lanes * LANE_W + 8
export const naturalGraphWidth = (lanes: number, arrow: boolean): number => lanesWidth(lanes) + (arrow ? ARROW_GAP : 0)

/** The graph column's width, and whether the arrow fits right of the lanes on the checked-out row (`headLanes`). */
export function graphWidth(choice: GraphChoice, lanes: number, headLanes: number, arrow: boolean): GraphWidth {
	const cut = choice.cut !== undefined && choice.cut < lanesWidth(lanes) && lanes > 1
	// Cut between two lanes, so the edge never runs through a dot.
	const width = cut
		? Math.max(1, Math.min(lanes - 1, Math.round(((choice.cut as number) - 6) / LANE_W))) * LANE_W + 6
		: choice.extra !== undefined ? lanesWidth(lanes) + choice.extra : naturalGraphWidth(lanes, arrow)
	return { width, arrow: arrow && width >= headLanes * LANE_W + 4 + ARROW_GAP }
}

/** The choice for an edge dragged to `wanted` pixels: it follows the pointer until the lanes themselves are in the way. */
export function dragGraph(wanted: number, lanes: number, arrow: boolean): GraphChoice {
	const full = lanesWidth(lanes)
	if (lanes > 1 && wanted < full - LANE_W / 2) return { cut: Math.round(wanted) }
	const extra = Math.max(0, Math.round(wanted - full))
	return Math.abs(extra - (arrow ? ARROW_GAP : 0)) <= 2 ? {} : { extra }
}
