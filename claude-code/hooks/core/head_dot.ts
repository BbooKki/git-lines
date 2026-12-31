/** How the checked-out commit's dot is drawn. Keep in sync with the headDotStyle enum in orca-plugin.json. */
export const HEAD_DOTS = ['diamond', 'glow', 'rim', 'bullseye', 'none'] as const
export type HeadDot = (typeof HEAD_DOTS)[number]
export const DEFAULT_HEAD_DOT: HeadDot = 'diamond'

export function parseHeadDot(value: unknown): HeadDot {
	return HEAD_DOTS.find((d) => d === value) ?? DEFAULT_HEAD_DOT
}
