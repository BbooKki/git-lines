import type { PaneSettings as Settings } from '../types'
import { resolveGraphTheme, type GraphTheme } from './core/themes'

/** The colours of a pane that has a background of its own. The values of the Orca panel's themes (src/skins.ts). */
export type Look = { bg: string; text: string; muted: string; card: string; accent: string; date?: string; time?: string; success?: string; error?: string }
export type Tone = 'dark' | 'light'

const LOOKS: Record<Settings['theme'], { dark: Look; light?: Look }> = {
  claude: { dark: { bg: '#1a1a1a', text: '#ececec', muted: '#9a9a9a', card: '#262626', accent: '#6ea8fe' }, light: { bg: '#faf9f5', text: '#1c1c1c', muted: '#666666', card: '#ffffff', accent: '#1f6fe5' } },
  'clear-glass': { dark: { bg: '#17181b', text: '#f3f4f6', muted: '#92959d', card: '#202226', accent: '#6ea8fe' }, light: { bg: '#f3f4f6', text: '#17181c', muted: '#666a73', card: '#ffffff', accent: '#1f6fe5' } },
  'frosted-glass': { dark: { bg: '#2a2e34', text: '#eef1f5', muted: '#a0a7b1', card: '#333840', accent: '#8fb8e8' } },
  charcoal: { dark: { bg: '#1d1d1d', text: '#f1f1ef', muted: '#989895', card: '#262626', accent: '#62a9cf' }, light: { bg: '#fcfcfb', text: '#1a1a19', muted: '#6b6b68', card: '#ffffff', accent: '#2b7da6' } },
  midnight: { dark: { bg: '#0b0b0c', text: '#f4f4f6', muted: '#96969f', card: '#131315', accent: '#93a7c4' } },
  tokyo: { dark: { bg: '#171925', text: '#d3ddfa', muted: '#8891b5', card: '#12141f', accent: '#7aa2f7', date: '#bb9af7', time: '#7fb4d6', success: '#9ece6a', error: '#f7768e' } }
}

export const isAlwaysDark = (theme: Settings['theme']): boolean => LOOKS[theme].light === undefined
export const lookIn = (theme: Settings['theme'], tone: Tone): Look => LOOKS[theme][tone] ?? LOOKS[theme].dark

/** The one mode the pane is drawn in, or null when it follows Claude: a plugin can't ask which one that is. */
export const fixedTone = (s: Settings): Tone | null => (isAlwaysDark(s.theme) ? 'dark' : s.appearance === 'auto' ? null : s.appearance)

/** Null leaves the background and the text to Claude, which is the only way to follow its mode. */
export function lookOf(s: Settings): Look | null {
  const tone = fixedTone(s)
  return tone && lookIn(s.theme, tone)
}

export const lineColors = (s: Settings, tone: Tone): GraphTheme =>
  resolveGraphTheme(s.colors === 'theme' ? 'auto' : s.colors, s.theme === 'claude' ? 'clear-glass' : s.theme, tone === 'light')

/** The colour a text gets, from the one it asked for. */
export function textColor(look: Look, p: { color?: unknown; dimColor?: unknown; size?: unknown; weight?: unknown; tabular?: unknown }): string {
  if (p.color === 'success' && look.success) return look.success
  if (p.color === 'error' && look.error) return look.error
  if (typeof p.color === 'string' && p.color !== 'text') return p.color
  if (!p.dimColor) return look.text
  const own = p.size === 'caption' && p.weight === 'semibold' ? look.date : p.tabular ? look.time : undefined
  return own ?? look.muted
}

export type ButtonLook = 'soft' | 'quiet' | 'filled'

/** Colours for the desktop app's small buttons, over Claude's background or a theme's. */
export function buttonColors(look: Look | null, kind: ButtonLook, isStrong: boolean): { fill: string; border: string; hover: string; text: string } {
  // Over Claude's own background its named colours follow light and dark mode, and a grey tint shows on both.
  const strong = look?.text ?? 'text'
  // The app draws a border named "transparent" in the text colour.
  const none = '#00000000'
  const base = { border: none, hover: '#8080804d', text: isStrong ? strong : look?.muted ?? 'inactive' }
  if (kind === 'filled') return { ...base, fill: strong, hover: strong, text: look?.bg ?? 'inverseText' }
  return { ...base, fill: kind === 'soft' ? '#80808033' : none }
}
