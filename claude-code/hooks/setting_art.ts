import type { PaneSettings as Settings } from '../types'
import { headShape } from './draw'
import { iconAt } from './icons'
import { mix, svg, textWidth, words, type Paint, type Picture } from './pill'

/** The settings menu of the Git Lines panel (.gl-settings and .gl-chip in its src/styles.ts), as pictures. */
export const MENU_W = 346
export const MENU_IN = MENU_W - 24
export const CHIP_H = 22
export const CHIP_GAP = 4

const ink = (p: Paint) => (p.isLight ? '#000000' : '#ffffff')
const edge = (p: Paint) => mix(ink(p), p.card, 0.13)

export const LIST_W = 440

/** The floating card: opaque, with the light upper rim and the shadow of the glass themes. */
export function cardSvg(width: number, height: number, p: Paint): Picture {
  const box = `x="12.5" y="4.5" width="${width - 1}" height="${height - 1}" rx="13.5"`
  return svg(width + 24, height + 28, `<defs><filter id="s" x="-10%" y="-10%" width="120%" height="125%"><feDropShadow dx="0" dy="7" stdDeviation="8" flood-color="#000000" flood-opacity="${p.isLight ? 0.18 : 0.5}"/></filter></defs>`
    + `<rect ${box} fill="${p.card}" filter="url(#s)"/><rect ${box} fill="${p.card}" stroke="${mix(ink(p), p.card, p.isLight ? 0.14 : 0.24)}"/>`)
}

export const labelSvg = (text: string, p: Paint): Picture => svg(Math.ceil(textWidth(text, 12, 400)) + 1, 20, words(text, 0, 14, 12, 400, p.strong))

/** A section's name; all but the first have a line above them. */
export const sectionSvg = (text: string, isFirst: boolean, p: Paint): Picture =>
  svg(MENU_IN, isFirst ? 22 : 38, `${isFirst ? '' : `<path d="M0 9.5H${MENU_IN}" stroke="${edge(p)}"/>`}${words(text, 0, isFirst ? 15 : 31, 11, 600, p.muted)}`)

const chip = (w: number, isOn: boolean, isOff: boolean, p: Paint, body: string): Picture =>
  svg(w, CHIP_H, `<g opacity="${isOff ? 0.45 : 1}"><rect x=".5" y=".5" width="${w - 1}" height="${CHIP_H - 1}" rx="10.5" fill="${ink(p)}" fill-opacity="${isOn ? 0.13 : 0}" stroke="${isOn ? p.strong : ink(p)}" stroke-opacity="${isOn ? 0.5 : 0.15}"/>${body}</g>`)

export const chipWidth = (text: string): number => Math.ceil(textWidth(text, 11.5, 400) + 18)
export const chipSvg = (text: string, isOn: boolean, isOff: boolean, p: Paint): Picture =>
  chip(chipWidth(text), isOn, isOff, p, words(text, 9, 15, 11.5, 400, isOn ? p.strong : p.muted))
export const dotSvg = (dot: Settings['headDot'], isOn: boolean, p: Paint): Picture =>
  chip(30, isOn, false, p, `<g transform="translate(15 11) scale(.8)">${headShape(dot, 0, 0, isOn ? p.strong : p.muted, false, p.isLight)}</g>`)

export const switchSvg = (isOn: boolean, p: Paint): Picture =>
  svg(36, 22, `<rect width="36" height="22" rx="11" fill="${isOn ? p.strong : ink(p)}" fill-opacity="${isOn ? 1 : 0.22}"/><circle cx="${isOn ? 25 : 11}" cy="11" r="8" fill="${p.card}"/>`)

/** Chips broken into lines as wide as the menu. */
export function chipLines<T>(items: readonly T[], widthOf: (item: T) => number): T[][] {
  const lines: T[][] = [[]]
  let used = 0
  for (const item of items) {
    const w = widthOf(item)
    if (used > 0 && used + CHIP_GAP + w > MENU_IN) { lines.push([]); used = 0 }
    ;(lines[lines.length - 1] as T[]).push(item)
    used += (used > 0 ? CHIP_GAP : 0) + w
  }
  return lines
}

/** The quiet button that finds a pull request's commit in the graph. */
export const findSvg = (p: Paint): Picture => svg(26, 26, iconAt('branch', 6, 6, 14, p.muted))
