import { nameParts } from './core/format'
import { iconAt, type IconName } from './icons'

/** Labels and buttons drawn as pictures, in the sizes of the Git Lines panel: the desktop app draws no box this low. */
export type Picture = { source: string; width: number; height: number }
/** What the colours are mixed from. `accent` fills the checked-out branch in mono, where tints of grey look alike. */
export type Paint = { isLight: boolean; strong: string; muted: string; card: string; accent: { fill: string; text: string } | null; link?: string }

// Widths per letter for a size of 1, from space to ~, as the system font of the Mac draws them.
const REGULAR = [0.284,0.314,0.481,0.633,0.633,0.928,0.715,0.3,0.384,0.384,0.475,0.633,0.3,0.475,0.3,0.308,0.633,0.467,0.606,0.63,0.646,0.621,0.64,0.572,0.642,0.64,0.3,0.3,0.633,0.633,0.633,0.516,0.921,0.677,0.66,0.719,0.73,0.598,0.575,0.75,0.745,0.27,0.541,0.662,0.57,0.877,0.745,0.775,0.638,0.775,0.657,0.64,0.637,0.74,0.677,0.97,0.682,0.658,0.664,0.384,0.308,0.384,0.633,0.586,0.503,0.555,0.617,0.563,0.617,0.574,0.364,0.612,0.591,0.25,0.25,0.546,0.256,0.873,0.586,0.594,0.613,0.612,0.383,0.526,0.366,0.586,0.545,0.777,0.527,0.546,0.542,0.384,0.262,0.384,0.633]
const MEDIUM = [0.27,0.323,0.505,0.641,0.641,0.959,0.72,0.311,0.394,0.394,0.473,0.641,0.311,0.473,0.311,0.311,0.645,0.477,0.614,0.638,0.655,0.63,0.65,0.578,0.654,0.65,0.311,0.311,0.641,0.641,0.641,0.525,0.918,0.69,0.666,0.721,0.73,0.602,0.578,0.748,0.753,0.282,0.556,0.673,0.574,0.882,0.748,0.774,0.645,0.774,0.664,0.647,0.64,0.742,0.686,0.978,0.693,0.67,0.663,0.394,0.311,0.394,0.641,0.595,0.497,0.562,0.623,0.566,0.623,0.578,0.374,0.618,0.6,0.258,0.258,0.559,0.264,0.888,0.595,0.598,0.62,0.619,0.396,0.534,0.377,0.595,0.553,0.796,0.54,0.558,0.546,0.394,0.27,0.394,0.641]
const BOLD = [0.269,0.344,0.542,0.661,0.661,1.002,0.737,0.334,0.416,0.416,0.483,0.661,0.334,0.483,0.334,0.328,0.67,0.498,0.633,0.657,0.676,0.651,0.671,0.596,0.678,0.671,0.334,0.334,0.661,0.661,0.661,0.545,0.927,0.716,0.684,0.736,0.743,0.617,0.592,0.759,0.772,0.304,0.583,0.696,0.589,0.898,0.763,0.784,0.663,0.784,0.683,0.665,0.654,0.756,0.709,0.998,0.716,0.693,0.674,0.416,0.328,0.416,0.661,0.616,0.503,0.58,0.642,0.581,0.642,0.594,0.396,0.637,0.621,0.277,0.277,0.585,0.283,0.915,0.616,0.613,0.637,0.637,0.42,0.555,0.399,0.616,0.572,0.826,0.565,0.582,0.56,0.416,0.289,0.416,0.661]
const FONT = "system-ui,-apple-system,'Segoe UI',sans-serif"

type Weight = 400 | 500 | 600
export function textWidth(text: string, size: number, weight: Weight): number {
  const table = weight === 600 ? BOLD : weight === 500 ? MEDIUM : REGULAR
  let sum = 0
  for (const char of text) {
    const code = char.codePointAt(0) as number
    sum += table[code - 32] ?? (code > 0x10ff ? 0.87 : 0.62)
  }
  return sum * size
}

function cut(text: string, max: number, size: number, weight: Weight): string {
  if (textWidth(text, size, weight) <= max) return text
  let kept = text
  while (kept.length > 1 && textWidth(`${kept}…`, size, weight) > max) kept = kept.slice(0, -1)
  return `${kept.replace(/[-_/]$/, '')}…`
}

/** A long name in a narrow pane keeps its folder, ticket number and first words: `fix/…1423-manual-input`. */
export function shortName(name: string, isRemote = false): string {
  const parts = nameParts(name, isRemote)
  if (!parts.some((p) => p.role === 'number')) return name
  return parts.map((p, i) => (p.role === 'key' ? (parts[i + 1]?.role === 'key' ? '' : '…') : p.role === 'more' ? '' : p.text)).join('')
}

const escape = (text: string) => text.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`)
const channels = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
/** `share` of the first colour, the rest of the second. */
export const mix = (a: string, b: string, share: number): string => {
  const [x, y] = [channels(a), channels(b)]
  return `#${x.map((v, i) => Math.round(v * share + (y[i] as number) * (1 - share)).toString(16).padStart(2, '0')).join('')}`
}
// A picture's text comes out bolder than the same text beside it, hence a little less weight. The width is given too, so that another system's font still fits its shape.
export const words = (text: string, x: number, y: number, size: number, weight: Weight, color: string) =>
  `<text x="${x}" y="${y}" font-family="${FONT}" font-size="${size}" font-weight="${weight - 50}" fill="${color}" textLength="${textWidth(text, size, weight).toFixed(1)}" lengthAdjust="spacingAndGlyphs">${escape(text)}</text>`
export const svg = (width: number, height: number, body: string): Picture =>
  ({ source: `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${body}</svg>`, width, height })

export type PillKind = 'branch' | 'current' | 'remote' | 'tag' | 'number' | 'wip' | 'stash'
const PILL_ICON: Record<PillKind, IconName | null> = { branch: 'branch', current: null, remote: 'cloud', tag: 'tag', number: 'pr', wip: 'pencil', stash: 'stash' }

/** One label. An empty `text` leaves the icon alone. */
export function pillSvg(kind: PillKind, text: string, color: string, paint: Paint, max = 220): Picture {
  const ink = paint.isLight ? '#000000' : '#ffffff'
  const isSolid = kind === 'current' && paint.accent !== null
  const isPlain = kind === 'remote' || kind === 'tag'
  const weight: Weight = kind === 'current' ? 600 : 400
  const fg = isSolid ? (paint.accent as { text: string }).text : isPlain ? mix(paint.strong, paint.isLight ? '#ffffff' : '#000000', 0.72) : kind === 'wip' ? mix(color, paint.strong, 0.8) : mix(color, paint.strong, 0.33)
  const icon = PILL_ICON[kind]
  const left = !text ? 6 : icon ? 7 : 8
  const lead = icon ? 12 : 6
  const shown = text ? cut(text, max - left - lead - 13, 11.5, weight) : ''
  const width = Math.ceil(left + lead + (shown ? (icon ? 4 : 5) + textWidth(shown, 11.5, weight) + 8 : 6))
  const radius = kind === 'tag' ? 5 : 9
  const shape = `x=".5" y=".5" width="${width - 1}" height="17" rx="${radius - 0.5}"`
  const tint = kind === 'current' ? 0.34 : kind === 'number' ? 0.22 : 0.16
  const fill = isSolid ? `<rect width="${width}" height="18" rx="${radius}" fill="${(paint.accent as { fill: string }).fill}"/>`
    : `<rect ${shape} fill="${ink}" fill-opacity="${isPlain ? 0.05 : 0.07}"/>${isPlain ? '' : `<rect ${shape} fill="${color}" fill-opacity="${tint}"/>`}<rect ${shape} fill="none" stroke="${color}" stroke-opacity=".45"/>`
  return svg(width, 18, `${fill}${icon ? iconAt(icon, left, 3, 12, fg) : `<circle cx="${left + 3}" cy="9" r="3" fill="${isSolid ? fg : color}"/>`}${shown ? words(shown, left + lead + (icon ? 4 : 5), 13, 11.5, weight, fg) : ''}`)
}

/** `side` is where a button sits in a group that shares one shape. */
export type Tool = { icon?: IconName; text?: string; count?: number; side?: 'left' | 'middle' | 'right'; dot?: string; hasChevron?: boolean; isOn?: boolean; isOff?: boolean; isHint?: boolean; isBusy?: boolean; width?: number }
const TOOL_H = 30

const spinning = (icon: string, cx: number, cy: number) =>
  `<style>@keyframes spin{to{transform:rotate(360deg)}}.spin{transform-origin:${cx}px ${cy}px;animation:spin 1s linear infinite}</style><g class="spin">${icon}</g>`

/** Nothing to see, but it takes clicks. */
export const clearSvg = (width: number, height: number): Picture => svg(width, height, `<rect width="${width}" height="${height}" fill="#000000" fill-opacity="0"/>`)

/** The thin bar under the toolbar while a refresh runs. */
export function loadBarSvg(width: number, color: string): Picture {
  const own = width * 0.35
  return svg(width, 2, `<style>@keyframes load{from{transform:translateX(${-own}px)}to{transform:translateX(${width}px)}}.load{animation:load .9s ease-in-out infinite}@media (prefers-reduced-motion:reduce){.load{animation:none;width:${width}px;opacity:.6}}</style><rect class="load" width="${own}" height="2" rx="1" fill="${color}"/>`)
}

export function toolSvg(t: Tool, paint: Paint): Picture {
  const ink = paint.isLight ? '#000000' : '#ffffff'
  const fg = t.isHint ? paint.muted : mix(paint.strong, paint.muted, 0.8)
  const count = t.count ? String(t.count) : ''
  const pad = t.text || count ? 12 : 8
  const badge = count ? Math.max(16, textWidth(count, 10.5, 600) + 8) : 0
  const fixed = pad * 2 + (t.icon ? 14 : 0) + (t.icon && t.text ? 6 : 0) + (count ? badge + 6 : 0) + (t.hasChevron ? 18 : 0)
  const text = t.text ? cut(t.text, (t.width ?? 240) - fixed, 12.5, 400) : ''
  const w = t.width ?? Math.ceil(fixed + (text ? textWidth(text, 12.5, 400) : 0))
  const r = TOOL_H / 2 - 0.5
  const [l, rt] = [t.side === 'middle' || t.side === 'right', t.side === 'middle' || t.side === 'left']
  // An open side carries on into its neighbour.
  const outline = `M${l ? 0 : r + 0.5} .5H${rt ? w : w - r - 0.5}${rt ? `M${w} ${TOOL_H - 0.5}` : `a${r} ${r} 0 0 1 0 ${TOOL_H - 1}`}H${l ? 0 : r + 0.5}${l ? '' : `a${r} ${r} 0 0 1 0 -${TOOL_H - 1}`}`
  const body = `M${l ? 0 : r + 0.5} .5H${rt ? w : w - r - 0.5}${rt ? `V${TOOL_H - 0.5}` : `a${r} ${r} 0 0 1 0 ${TOOL_H - 1}`}H${l ? 0 : r + 0.5}${l ? 'V.5' : `a${r} ${r} 0 0 1 0 -${TOOL_H - 1}`}z`
  let x = pad
  const parts = [`<path d="${body}" fill="${ink}" fill-opacity="${t.isOn ? 0.2 : 0.08}"/><path d="${outline}" fill="none" stroke="${ink}" stroke-opacity=".24"/>`]
  if (t.icon) { parts.push(t.isBusy ? spinning(iconAt(t.icon, x, 8, 14, fg), x + 7, 15) : iconAt(t.icon, x, 8, 14, fg)); x += 14 + (text ? 6 : 0) }
  if (text) { parts.push(words(text, x, 19.5, 12.5, 400, fg)); x += textWidth(text, 12.5, 400) }
  if (count) parts.push(`<rect x="${x + 6}" y="7" width="${badge}" height="16" rx="8" fill="${ink}" fill-opacity=".18"/>${words(count, x + 6 + (badge - textWidth(count, 10.5, 600)) / 2, 18.7, 10.5, 600, paint.strong)}`)
  if (t.hasChevron) parts.push(iconAt('chevron', w - pad - 12, 9, 12, paint.muted))
  if (t.dot) parts.push(`<circle cx="${w - 8}" cy="7" r="3.2" fill="${t.dot}"/>`)
  return svg(w, TOOL_H, `<g opacity="${t.isOff ? 0.45 : 1}">${parts.join('')}</g>`)
}

/** The title over the graph, in the middle of its column. */
export const titleSvg = (text: string, width: number, paint: Paint): Picture => {
  const own = textWidth(text, 11.5, 500)
  return svg(width, 26, words(text, Math.max(0, (width - own) / 2), 17, 11.5, 500, paint.muted))
}

const bodyOf = (p: Picture) => p.source.slice(p.source.indexOf('>') + 1, p.source.lastIndexOf('</svg>'))

/** One picture that shows its dark or its light drawing, whichever the app around it is in: a plugin can't ask. */
export function eitherMode(dark: Picture, light: Picture): Picture {
  if (dark.source === light.source) return dark
  // Masks and filters are found by their names, so the two drawings need their own.
  const other = bodyOf(light).replace(/id="([ms])"/g, 'id="$1l"').replace(/url\(#([ms])\)/g, 'url(#$1l)')
  return svg(dark.width, dark.height, `<style>.l{display:none}@media (prefers-color-scheme:light){.d{display:none}.l{display:inline}}</style><g class="d">${bodyOf(dark)}</g><g class="l">${other}</g>`)
}
