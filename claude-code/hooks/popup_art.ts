import { iconAt } from './icons'
import { mix, svg, textWidth, words, type Paint, type Picture } from './pill'

/** The menus and dialogs of the Git Lines panel (.gl-menu and .gl-dialog in its src/styles.ts), as pictures. */
export const ITEM_H = 30
export const SEP_H = 9
export const DIALOG_W = 400
export const DIALOG_IN = DIALOG_W - 34
const SIZE = 12.5
const MONO = 11.5
const MONO_W = MONO * 0.602
const RED = '#e5534b'
const ink = (p: Paint) => (p.isLight ? '#000000' : '#ffffff')

const cut = (text: string, max: number): string => {
  let kept = text
  while (kept.length > 1 && textWidth(kept, SIZE, 400) > max) kept = `${kept.replace(/…$/, '').slice(0, -1)}…`
  return kept
}

export type Item = { text: string; isHarmful?: boolean; isLocked?: boolean; isChecked?: boolean }
/** As wide as the longest item, between the smallest menu and `max`. A list to pick from keeps room for its check mark. */
export const menuWidth = (texts: readonly string[], isPick: boolean, max: number, min = 180): number =>
  Math.min(max, Math.max(min, Math.ceil(Math.max(0, ...texts.map((t) => textWidth(t, SIZE, 400)))) + (isPick ? 21 : 0) + 30))

export function itemSvg(x: Item, width: number, isPick: boolean, p: Paint): Picture {
  const left = isPick ? 31 : 10
  const color = x.isHarmful ? (p.isLight ? '#c93c37' : RED) : p.strong
  const text = cut(x.text, width - left - 10 - (x.isLocked ? 20 : 0))
  return svg(width, ITEM_H, `<rect width="${width}" height="${ITEM_H}" fill="#000000" fill-opacity="0"/><g opacity="${x.isLocked ? 0.45 : 1}">${x.isChecked ? iconAt('check', 10, 8.5, 13, p.link ?? p.strong) : ''}`
    + `${words(text, left, 19.3, SIZE, 400, color)}${x.isLocked ? iconAt('lock', width - 21, 9.5, 11, color) : ''}</g>`)
}
export const sepSvg = (width: number, p: Paint): Picture => svg(width, SEP_H, `<path d="M2 4.5H${width - 2}" stroke="${mix(ink(p), p.card, 0.13)}"/>`)

export const suggestSvg = (name: string, width: number, p: Paint): Picture =>
  svg(width, 26, `<rect width="${width}" height="26" fill="#000000" fill-opacity="0"/>${iconAt('user', 8, 7, 12, p.muted)}${words(cut(name, width - 35), 27, 17.3, SIZE, 400, p.strong)}`)

export function tickSvg(isOn: boolean, text: string, p: Paint): Picture {
  const box = isOn ? `<rect x="1" y="3" width="13" height="13" rx="3" fill="${p.link ?? p.strong}"/><path d="M4 9.7l2.500 2.500 4.700-5.200" fill="none" stroke="${p.card}" stroke-width="1.800"/>`
    : `<rect x="1.500" y="3.500" width="12" height="12" rx="2.500" fill="none" stroke="${p.muted}"/>`
  const shown = cut(text, DIALOG_IN - 24)
  return svg(Math.ceil(21 + textWidth(shown, SIZE, 400)) + 1, 19, `${box}${words(shown, 21, 13.8, SIZE, 400, p.strong)}`)
}

export function dialogButtonSvg(text: string, kind: 'main' | 'harmful' | 'quiet', p: Paint): Picture {
  const w = Math.ceil(textWidth(text, SIZE, 500)) + 24
  const fill = kind === 'harmful' ? RED : p.link ?? p.strong
  const color = kind === 'quiet' ? p.muted : kind === 'harmful' || p.isLight ? '#ffffff' : '#10131a'
  return svg(w, 28, `<rect width="${w}" height="28" rx="7" fill="${kind === 'quiet' ? '#000000' : fill}" fill-opacity="${kind === 'quiet' ? 0 : 1}"/>${words(text, 12, 18.3, SIZE, 500, color)}`)
}

export const runsSvg = (p: Paint): Picture => svg(40, 15, words('RUNS', 0, 11, 10.5, 600, p.muted))
export const commandBoxSvg = (lines: number, p: Paint): Picture => {
  const h = commandHeight(lines)
  return svg(DIALOG_IN, h, `<rect x=".5" y=".5" width="${DIALOG_IN - 1}" height="${h - 1}" rx="6" fill="${mix(p.card, p.isLight ? '#e9ebee' : '#000000', p.isLight ? 0.5 : 0.75)}" stroke="${mix(ink(p), p.card, 0.13)}"/>`)
}
export const commandHeight = (lines: number) => lines * 17 + 15

/** Text broken into lines that fit, so that the height of the card around it is known. */
export function breakLines(text: string, max: number, widthOf: (s: string) => number): string[] {
  const out: string[] = []
  for (const part of text.split('\n')) {
    let line = ''
    for (const word of part.split(/(?<=\s)/)) {
      if (widthOf((line + word).trimEnd()) <= max) { line += word; continue }
      if (line) out.push(line.trimEnd())
      line = ''
      for (const char of word) {
        if (line && widthOf(line + char) > max) { out.push(line); line = '' }
        line += char
      }
    }
    out.push(line.trimEnd())
  }
  return out
}
// A little under the real width: the app's own text can come out slightly wider.
export const textLines = (text: string, width = DIALOG_IN) => breakLines(text, width * 0.96, (s) => textWidth(s, SIZE, 400))
export const commandLines = (text: string) => breakLines(text, DIALOG_IN - 24, (s) => s.length * MONO_W)
