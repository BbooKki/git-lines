import { iconAt, type IconName } from './icons'
import { mix, svg, textWidth, words, type Paint, type Picture } from './pill'

/** The parts of an open commit in the Git Lines panel (.gl-x-* and .gl-file in its src/styles.ts), as pictures. */
const ink = (p: Paint) => (p.isLight ? '#000000' : '#ffffff')
export const RED = '#ef6f6c'
export const GREEN = '#3fb27f'

const cut = (text: string, max: number, size: number, weight: 400 | 500): string => {
  let kept = text
  while (kept.length > 1 && textWidth(kept, size, weight) > max) kept = `${kept.replace(/…$/, '').slice(0, -1)}…`
  return kept
}

export function actionSvg(text: string, icon: IconName | null, isHarmful: boolean, p: Paint): Picture {
  const fg = isHarmful ? (p.isLight ? '#c93c37' : '#e5534b') : mix(p.strong, p.muted, 0.8)
  const lead = icon ? 28 : 11
  const w = Math.ceil(lead + textWidth(text, 11.5, 500) + 10)
  return svg(w, 24, `<rect x=".5" y=".5" width="${w - 1}" height="23" rx="11.5" fill="${ink(p)}" fill-opacity=".08" stroke="${ink(p)}" stroke-opacity=".2"/>${icon ? iconAt(icon, 10, 5.5, 13, fg) : ''}${words(text, lead, 16, 11.5, 500, fg)}`)
}

export const linkSvg = (text: string, p: Paint): Picture => svg(Math.ceil(textWidth(text, 12, 400)) + 1, 18, words(text, 0, 13, 12, 400, p.link ?? p.strong))

export function refSvg(name: string, kind: 'branch' | 'remote' | 'tag', p: Paint): Picture {
  const text = cut(kind === 'tag' ? `# ${name}` : name, 300, 11.5, 400)
  const w = Math.ceil(textWidth(text, 11.5, 400)) + 12
  const box = kind === 'remote' ? `fill="none" stroke="${ink(p)}" stroke-opacity=".2" stroke-dasharray="3 2"` : `fill="${kind === 'tag' ? ink(p) : p.link ?? ink(p)}" fill-opacity="${kind === 'tag' ? 0.1 : 0.16}"`
  return svg(w, 18, `<rect x=".5" y="1.5" width="${w - 1}" height="15" rx="4" ${box}/>${words(text, 6, 13, 11.5, 400, kind === 'remote' ? p.muted : p.strong)}`)
}

/** One half of the Tree / List switch. */
export function segmentSvg(text: 'Tree' | 'List', isOn: boolean, p: Paint): Picture {
  const isLeft = text === 'Tree'
  const own = textWidth(text, 11.5, 500)
  const shape = isLeft ? 'M42 .5H12a11.5 11.5 0 0 0 0 23H42' : 'M0 .5H30a11.5 11.5 0 0 1 0 23H0'
  return svg(42, 24, `<path d="${shape}" fill="${ink(p)}" fill-opacity=".08" stroke="${ink(p)}" stroke-opacity=".2"/>${isOn ? `<rect x="${isLeft ? 2 : 0}" y="2" width="40" height="20" rx="10" fill="${ink(p)}" fill-opacity=".14"/>` : ''}${words(text, (isLeft ? 22 : 20) - own / 2, 16, 11.5, 500, isOn ? p.strong : p.muted)}`)
}

const STATUS: Record<string, string> = { A: GREEN, U: GREEN, M: '#e0b341', T: '#e0b341', D: RED, R: '#4f8ff7', C: '#4f8ff7' }
export function statusSvg(status: string, p: Paint): Picture {
  const base = STATUS[status] ?? p.muted
  const color = p.isLight ? mix(base, '#000000', 0.72) : base
  return svg(17, 17, `<rect width="17" height="17" rx="5" fill="${color}" fill-opacity=".17"/>${words(status, 8.5 - textWidth(status, 10.5, 600) / 2, 12.3, 10.5, 600, color)}`)
}

export function folderSvg(path: string, count: number, isShut: boolean, max: number, p: Paint): Picture {
  const name = cut(path, max - 70, 13, 500)
  const slash = name.lastIndexOf('/') + 1
  const [parent, own] = [name.slice(0, slash), name.slice(slash)]
  const from = 42 + textWidth(parent, 13, 400)
  const end = from + textWidth(own, 13, 500)
  const n = String(count)
  const badge = Math.max(17, textWidth(n, 10.5, 500) + 10)
  const chevron = iconAt('chevron', 6, 7.5, 11, p.muted)
  return svg(Math.ceil(end + 6 + badge), 26, `${isShut ? `<g transform="rotate(-90 11.5 13)">${chevron}</g>` : chevron}${iconAt('folder', 23, 6.5, 13, p.muted)}`
    + `${parent ? words(parent, 42, 17.5, 13, 400, p.muted) : ''}${words(own, from, 17.5, 13, 500, p.strong)}`
    + `<rect x="${end + 6}" y="5" width="${badge}" height="16" rx="8" fill="${ink(p)}" fill-opacity=".08"/>${words(n, end + 6 + (badge - textWidth(n, 10.5, 500)) / 2, 16.7, 10.5, 500, p.muted)}`)
}

export const closeSvg = (p: Paint): Picture => svg(24, 24, iconAt('close', 5.5, 5.5, 13, p.muted))
