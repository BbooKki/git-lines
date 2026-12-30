/** Lane colours, shared by the panel and the terminal app. The first three and mono are "Graph colors" choices; the rest belong to a panel theme. */
export const GRAPH_THEMES = {
	vivid: ['#60a5fa', '#f0648f', '#a78bfa', '#2dd4bf', '#fb923c', '#e879f9', '#f87171', '#a3e635'],
	pastel: ['#8ab4f8', '#f08ba8', '#a5ecc4', '#a88bec', '#6fc3cf', '#f7c79b'],
	// Every pair stays apart under protan and deutan vision; re-measure before changing a colour.
	colorblind: ['#0bcba5', '#c981f8', '#b63e20', '#317181', '#b69820', '#8134f4'],
	midnight: ['#93a7c4', '#cc8b8a', '#ba95c5', '#d9b480', '#5daeae', '#99c191'],
	tokyo: ['#7aa2f7', '#f7768e', '#bb9af7', '#ff9e64', '#41a6b5', '#9ece6a'],
	charcoal: ['#62a9cf', '#ec8a80', '#a68be0', '#6dbb8e', '#dcae52', '#d98abf'],
	'charcoal-light': ['#2b7da6', '#c4473f', '#6a4bb8', '#2c7d55', '#a06c10', '#b04a8f'],
	'clear-glass': ['#6ea8fe', '#e08ca6', '#ad97e6', '#74c5a5', '#cf8ad2', '#e3a673'],
	'clear-glass-light': ['#1f6fe5', '#bb4f70', '#7560b8', '#2f8a6c', '#b5652a', '#1f8aa3'],
	// Greys, evenly spaced in lightness. The first, the main line, stands furthest from the rest.
	mono: ['#f5f5f5', '#868686', '#bebebe', '#666666', '#a1a1a1'],
	'mono-light': ['#161616', '#898989', '#525252', '#a8a8a8', '#6c6c6c'],
	'frosted-glass': ['#8fb8e8', '#e697aa', '#b59be8', '#8ccfae', '#62b3bf', '#e8bc8c']
} as const
export type GraphTheme = keyof typeof GRAPH_THEMES

export function parseGraphTheme(value: unknown): GraphTheme {
	return typeof value === 'string' && Object.hasOwn(GRAPH_THEMES, value) ? (value as GraphTheme) : 'vivid'
}

/** Looks for the whole panel. Keep in sync with the panelTheme enum in orca-plugin.json and the styles in src/skins.ts. */
export const PANEL_THEMES = ['clear-glass', 'frosted-glass', 'charcoal', 'midnight', 'tokyo', 'classic'] as const
export type PanelTheme = (typeof PANEL_THEMES)[number]
export const DEFAULT_PANEL_THEME: PanelTheme = 'clear-glass'

export function parsePanelTheme(value: unknown): PanelTheme {
	return PANEL_THEMES.find((t) => t === value) ?? DEFAULT_PANEL_THEME
}

export const APPEARANCES = ['auto', 'light', 'dark'] as const
export type Appearance = (typeof APPEARANCES)[number]
export function parseAppearance(value: unknown): Appearance {
	return APPEARANCES.find((a) => a === value) ?? 'auto'
}

export const hasLight = (panel: PanelTheme): boolean => panel === 'classic' || panel === 'charcoal' || panel === 'clear-glass'
export function isLight(panel: PanelTheme, appearance: Appearance, orcaLight: boolean): boolean {
	return hasLight(panel) && (appearance === 'auto' ? orcaLight : appearance === 'light')
}

/** The "Graph colors" setting. Keep in sync with the graphTheme enum in orca-plugin.json. */
export const GRAPH_CHOICES = ['auto', 'vivid', 'pastel', 'colorblind', 'mono'] as const

/** mono was a panel theme until 0.19: clear-glass in greys. What to save instead, or null when there is nothing to move. */
export function moveOldMono(settings: Record<string, unknown>): { graphTheme: 'mono'; panelTheme: 'clear-glass' } | null {
	return settings.panelTheme === 'mono' ? { graphTheme: 'mono', panelTheme: 'clear-glass' } : null
}

/** The lane colours to draw: the person's "Graph colors" choice, or on auto the ones made for the panel theme. */
export function resolveGraphTheme(choice: unknown, panel: PanelTheme, light: boolean): GraphTheme {
	if (choice === 'mono') return light ? 'mono-light' : 'mono'
	if (typeof choice === 'string' && Object.hasOwn(GRAPH_THEMES, choice)) return choice as GraphTheme
	if (panel === 'classic') return 'vivid'
	return light && (panel === 'charcoal' || panel === 'clear-glass') ? `${panel}-light` : panel
}

/** Colours repeat on long histories, but never the first: it belongs to the main line, which runs beside every branch. */
export function themeColor(theme: GraphTheme, index: number): string {
	const colors = GRAPH_THEMES[theme]
	return colors[index < colors.length ? index : 1 + ((index - 1) % (colors.length - 1))]
}

/** The lane whose colour marks the checked-out branch: its own, but in mono the main line's, because a grey one looks like every other label. */
export function headLane(theme: GraphTheme, index: number): number {
	return theme === 'mono' || theme === 'mono-light' ? 0 : index
}
