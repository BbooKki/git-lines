/** Lane colours per graph theme, shared by the panel and the terminal app. Keep the names in sync with orca-plugin.json. */
export const GRAPH_THEMES = {
	vivid: ['#60a5fa', '#f0648f', '#a78bfa', '#2dd4bf', '#fb923c', '#e879f9', '#f87171', '#a3e635'],
	pastel: ['#8ab4f8', '#f08ba8', '#a5ecc4', '#a88bec', '#6fc3cf', '#f7c79b'],
	earth: ['#7fb3cf', '#b9553a', '#93a84f', '#3f8273', '#e0b78c', '#94659a'],
	// Every pair stays apart under protan and deutan vision; re-measure before changing a colour.
	colorblind: ['#0bcba5', '#c981f8', '#b63e20', '#317181', '#b69820', '#8134f4']
} as const
export type GraphTheme = keyof typeof GRAPH_THEMES

export function parseGraphTheme(value: unknown): GraphTheme {
	return typeof value === 'string' && Object.hasOwn(GRAPH_THEMES, value) ? (value as GraphTheme) : 'vivid'
}

/** Colours repeat on long histories, but never the first: it belongs to the main line, which runs beside every branch. */
export function themeColor(theme: GraphTheme, index: number): string {
	const colors = GRAPH_THEMES[theme]
	return colors[index < colors.length ? index : 1 + ((index - 1) % (colors.length - 1))]
}
