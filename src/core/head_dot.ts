/** How the checked-out commit's dot is drawn. Keep in sync with the headDotStyle enum in orca-plugin.json. */
export const HEAD_DOTS = ['bullseye', 'glow', 'rim', 'diamond'] as const
export type HeadDot = (typeof HEAD_DOTS)[number]

export function parseHeadDot(value: unknown): HeadDot {
	return HEAD_DOTS.find((d) => d === value) ?? 'bullseye'
}
