// A small set of 24x24 line icons drawn for Git Lines. Each is one or more SVG path strings,
// stroked with the current text colour so they follow the theme.
const circle = (cx: number, cy: number, r: number) => `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`

export const ICONS = {
	alert: ['M12 4.5l8.5 14.5H3.5z', 'M12 10v4.2', 'M12 16.6v.1'],
	// Actions: a play button in a circle, as on GitHub's Actions tab.
	actions: [circle(12, 12, 8.5), 'M10 8.5l5.5 3.5-5.5 3.5z'],
	settings: ['M10.2 5.6L10.5 3.2L13.5 3.2L13.8 5.6L15.3 6.3L17.1 4.7L19.3 6.9L17.7 8.7L18.4 10.2L20.8 10.5L20.8 13.5L18.4 13.8L17.7 15.3L19.3 17.1L17.1 19.3L15.3 17.7L13.8 18.4L13.5 20.8L10.5 20.8L10.2 18.4L8.7 17.7L6.9 19.3L4.7 17.1L6.3 15.3L5.6 13.8L3.2 13.5L3.2 10.5L5.6 10.2L6.3 8.7L4.7 6.9L6.9 4.7L8.7 6.3z', circle(12, 12, 2.7)],
	dot: [circle(12, 12, 4)],
	// Smaller than `close`, so a failed check is as tall as a passed one.
	cross: ['M7.3 7.3l9.4 9.4', 'M16.7 7.3l-9.4 9.4'],
	check: ['M5.5 12.5l4.2 4.2 8.8-9.2'],
	search: [circle(11, 11, 6.5), 'M20 20l-4.2-4.2'],
	// Fetch: a cloud with an arrow coming down out of it (download only, unlike pull's arrow into a tray).
	fetch: ['M7.5 16.5H7a4.25 4.25 0 0 1-.5-8.47A5.75 5.75 0 0 1 17.6 8.4a4.1 4.1 0 0 1 .4 8.1h-.5', 'M12 11.5v9', 'M9 17.5l3 3 3-3'],
	user: [circle(12, 8.5, 3.5), 'M5 19.5c.8-3.3 3.6-5.2 7-5.2s6.2 1.9 7 5.2'],
	clock: [circle(12, 12, 8), 'M12 7.5V12l3 2'],
	// Pull request: a branch line from a commit, and an arrow bringing it back into the target branch.
	pr: [circle(6.5, 6, 2.2), circle(6.5, 18, 2.2), 'M6.5 8.2v7.6', circle(17.5, 18, 2.2), 'M17.5 15.8V10a3 3 0 0 0-3-3h-3.5', 'M13 4.5L10.5 7l2.5 2.5'],
	// CI marks: a check in a circle.
	ci: [circle(12, 12, 8.5), 'M8.3 12.3l2.6 2.6 4.8-5.2'],
	pencil: ['M4.5 19.5l1-4.2L15.8 5a1.7 1.7 0 0 1 2.4 0l.8.8a1.7 1.7 0 0 1 0 2.4L8.7 18.5z', 'M13.5 7.3l3.2 3.2'],
	filter: ['M4 5.5h16l-6.2 7.4V18l-3.6 1.6v-6.7z'],
	refresh: ['M19.5 12a7.5 7.5 0 1 1-2.2-5.3', 'M19.5 4.5V9H15'],
	cloud: ['M7.5 18.5h9.5a4 4 0 0 0 .5-7.97A5.75 5.75 0 0 0 6.4 9.8a4.35 4.35 0 0 0 1.1 8.7z'],
	checkout: ['M13.5 5.5h4.5a1.5 1.5 0 0 1 1.5 1.5v10a1.5 1.5 0 0 1-1.5 1.5h-4.5', 'M10 16l4-4-4-4', 'M14 12H4.5'],
	branch: [circle(7, 5.5, 2), circle(7, 18.5, 2), circle(17, 7.5, 2), 'M7 7.5v9', 'M17 9.5c0 4.5-6 3.5-9.4 7.4'],
	tag: ['M4 12.2V4.5a.5.5 0 0 1 .5-.5h7.7l7.6 7.6a1 1 0 0 1 0 1.4l-6.8 6.8a1 1 0 0 1-1.4 0z', circle(8.5, 8.5, 1.2)],
	cherry: [circle(7.5, 16.5, 3), circle(16.5, 17.5, 3), 'M7.5 13.5c.5-4.5 3.5-8 8.5-9.5', 'M16.5 14.5c-1-3.5-1-7 -.5-10.5'],
	revert: ['M9 13.5L4.5 9 9 4.5', 'M4.5 9h10a5 5 0 0 1 0 10H11'],
	reset: ['M4 12a8 8 0 1 0 2.4-5.7L4 8.7', 'M4 4v4.7h4.7', 'M12 8v4.2l2.8 1.8'],
	stash: ['M3.5 5h17v4h-17z', 'M5 9v9.5a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9', 'M10 13h4'],
	trash: ['M4.5 7h15', 'M9.5 7V4.5h5V7', 'M6.5 7l.8 12a1 1 0 0 0 1 1h7.4a1 1 0 0 0 1-1l.8-12'],
	clean: ['M4 20h8', 'M13.6 4.4l6 6a1 1 0 0 1 0 1.4L12 19.4H7.6l-3.3-3.3a1 1 0 0 1 0-1.4l7.9-7.9', 'M9 9.5l5.5 5.5'],
	open: ['M14 4.5h5.5V10', 'M19.5 4.5L11 13', 'M17.5 14v4.5a1 1 0 0 1-1 1h-11a1 1 0 0 1-1-1v-11a1 1 0 0 1 1-1H10'],
	plus: ['M12 5.5v13', 'M5.5 12h13'],
	minus: ['M5.5 12h13'],
	undo: ['M9 13.5L4.5 9 9 4.5', 'M4.5 9h10a5 5 0 0 1 0 10H11'],
	close: ['M6.5 6.5l11 11', 'M17.5 6.5l-11 11'],
	chevron: ['M7 10l5 5 5-5'],
	copy: ['M9 9.5h9.5a1 1 0 0 1 1 1V20a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1v-9.5a1 1 0 0 1 1-1z', 'M15.5 9.5V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v9.5a1 1 0 0 0 1 1h3'],
	pull: ['M12 3.5v11', 'M7.5 10l4.5 4.5 4.5-4.5', 'M4.5 15.5v3a1.5 1.5 0 0 0 1.5 1.5h12a1.5 1.5 0 0 0 1.5-1.5v-3'],
	push: ['M12 15V4', 'M7.5 8.5L12 4l4.5 4.5', 'M4.5 15.5v3a1.5 1.5 0 0 0 1.5 1.5h12a1.5 1.5 0 0 0 1.5-1.5v-3'],
	folder: ['M3.5 7a1.5 1.5 0 0 1 1.5-1.5h4.2l2 2.2H19a1.5 1.5 0 0 1 1.5 1.5v8.8a1.5 1.5 0 0 1-1.5 1.5H5a1.5 1.5 0 0 1-1.5-1.5z'],
	lock: ['M6.5 11h11a1 1 0 0 1 1 1v7a1 1 0 0 1-1 1h-11a1 1 0 0 1-1-1v-7a1 1 0 0 1 1-1z', 'M8.5 11V8a3.5 3.5 0 0 1 7 0v3'],
	merge: [circle(6.5, 5.5, 2), circle(6.5, 18.5, 2), circle(17.5, 12, 2), 'M6.5 7.5v9', 'M6.5 7.5c0 3.5 4 4.5 9 4.5']
} as const

export type IconName = keyof typeof ICONS

const SVGNS = 'http://www.w3.org/2000/svg'

export function icon(name: IconName, size = 14): SVGSVGElement {
	const svg = document.createElementNS(SVGNS, 'svg')
	svg.setAttribute('width', String(size))
	svg.setAttribute('height', String(size))
	svg.setAttribute('viewBox', '0 0 24 24')
	svg.setAttribute('fill', 'none')
	svg.setAttribute('stroke', 'currentColor')
	svg.setAttribute('stroke-width', '1.8')
	svg.setAttribute('stroke-linecap', 'round')
	svg.setAttribute('stroke-linejoin', 'round')
	svg.setAttribute('aria-hidden', 'true')
	svg.setAttribute('class', 'gl-ico')
	for (const d of ICONS[name]) {
		const p = document.createElementNS(SVGNS, 'path')
		p.setAttribute('d', d)
		svg.append(p)
	}
	return svg
}
