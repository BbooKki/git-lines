import type { Commit, Label, PaneSettings as Settings, Stash, View } from '../types'
import { dateGroup, shortTime } from './core/format'
import { SIDE, layoutGraph, type Layout, type Row } from './core/graph'
import { UNCOMMITTED } from './core/git'
import { themeColor, type GraphTheme } from './core/themes'
import { lineColors, type Tone } from './look'

let wip = '#d9b96a'
export const wipColor = () => wip
let palette: GraphTheme = 'clear-glass'
let isLight = false
let headDot: Settings['headDot'] = 'diamond'
export function setLook(s: Settings, tone: Tone): void {
  palette = lineColors(s, tone)
  isLight = tone === 'light'
  wip = s.colors !== 'mono' ? '#d9b96a' : isLight ? '#6c6c6c' : '#a1a1a1'
  headDot = s.headDot
}
export const laneColor = (index: number) => (index === SIDE ? wip : themeColor(palette, index))

export type Run = { text: string; color?: string; isBold?: boolean }
export type Kind = { isHead: boolean; isMerge: boolean; isUncommitted: boolean; isStash?: boolean }

export type Entry = { commit: Commit; row: Row; kind: Kind; stash?: Stash }

export function entries(view: Exclude<View, { error: string }>): { list: Entry[]; width: number } {
  const wip: Commit[] = view.uncommitted > 0 && view.head
    ? [{ hash: UNCOMMITTED, parents: [view.head], author: '', committed: 0, subject: `Uncommitted changes (${view.uncommitted} ${view.uncommitted === 1 ? 'file' : 'files'})` }]
    : []
  const commits = [...wip, ...view.commits]
  // By date, but always above the commit the stash was made on.
  const stashes = new Map(view.stashes.map((s) => [s.hash, s]))
  for (const s of view.stashes) {
    const base = commits.findIndex((c) => c.hash === s.base)
    const at = commits.findIndex((c, i) => i <= base && c.hash !== UNCOMMITTED && c.committed <= s.created)
    commits.splice(at === -1 ? base : at, 0, { hash: s.hash, parents: [s.base], author: '', committed: s.created, subject: s.message.replace(/^(WIP on|On) [^:]+: /, '') })
  }
  const layout: Layout = layoutGraph(commits.map((c) => ({ hash: c.hash, parents: c.parents, side: c.hash === UNCOMMITTED || stashes.has(c.hash) })))
  return {
    width: layout.width,
    list: commits.map((commit, i) => ({
      commit, row: layout.rows[i] as Row, ...(stashes.has(commit.hash) ? { stash: stashes.get(commit.hash) as Stash } : {}),
      kind: { isHead: commit.hash === view.head, isMerge: commit.parents.length > 1, isUncommitted: commit.hash === UNCOMMITTED, isStash: stashes.has(commit.hash) }
    }))
  }
}

/** Search results: one dot each and no lines, since the commits between them are missing. */
export function plainEntries(commits: readonly Commit[], head: string | null): { list: Entry[]; width: number } {
  return {
    width: 1,
    list: commits.map((commit) => ({
      commit, row: { col: 0, color: 0, segments: [] },
      kind: { isHead: commit.hash === head, isMerge: commit.parents.length > 1, isUncommitted: false }
    }))
  }
}

/** Lanes to draw per row, at most `most`: the graph starts narrow and widens only where its lines do. */
export function laneWidths(list: readonly Entry[], most: number): number[] {
  let width = Math.min(2, most)
  return list.map(({ row }) => {
    const needed = 1 + Math.max(row.col, ...row.segments.flatMap((s) => [s.fromCol, s.toCol]))
    return (width = Math.max(width, Math.min(needed, most)))
  })
}

/** One row in box-drawing characters; lane c sits at column 2c. Same shapes as the Git Lines terminal app. */
export function textRow(row: Row, lanes: number, kind: Kind): Run[] {
  const n = Math.max(lanes, 1) * 2 - 1
  const cells: Run[] = Array.from({ length: n }, () => ({ text: ' ' }))
  const at = (col: number) => col * 2
  for (const s of row.segments) {
    if (s.fromY === 'top' && s.toY === 'bottom' && s.fromCol !== row.col && at(s.fromCol) < n) {
      cells[at(s.fromCol)] = { text: s.color === SIDE ? '┆' : '│', color: laneColor(s.color) }
    }
  }
  const joins = row.segments.filter((s) => s.fromCol !== s.toCol)
  for (const s of joins) {
    const other = s.fromY === 'top' ? s.fromCol : s.toCol
    const [lo, hi] = other > row.col ? [at(row.col) + 1, at(other) - 1] : [at(other) + 1, at(row.col) - 1]
    for (let i = lo; i <= hi && i < n; i++) {
      const cell = cells[i] as Run
      if ('│┆┼'.includes(cell.text)) cells[i] = { ...cell, text: '┼' }
      else if (cell.text === ' ') cells[i] = { text: '─', color: laneColor(s.color) }
    }
  }
  for (const s of joins) {
    const isMerge = s.fromY === 'top'
    const other = isMerge ? s.fromCol : s.toCol
    if (at(other) >= n) continue
    const isRight = other > row.col
    const corner = isMerge ? (isRight ? '╯' : '╰') : isRight ? '╮' : '╭'
    const both = [(cells[at(other)] as Run).text, corner].sort().join('')
    const text = both === ['╯', '╮'].sort().join('') ? '┤' : both === ['╰', '╭'].sort().join('') ? '├' : corner
    cells[at(other)] = { text, color: laneColor(s.color) }
  }
  const dot = kind.isUncommitted ? '◌' : kind.isHead ? (kind.isMerge ? '◇' : '◆') : kind.isMerge ? '○' : '●'
  if (at(row.col) < n) cells[at(row.col)] = { text: dot, color: laneColor(row.color), isBold: kind.isHead }
  else cells[n - 1] = { text: '›', color: laneColor(row.color) }

  const runs: Run[] = []
  for (const cell of cells) {
    const last = runs[runs.length - 1]
    if (last && last.color === cell.color && last.isBold === cell.isBold) last.text += cell.text
    else runs.push({ ...cell })
  }
  return runs
}

/** The lines that carry on below a row, for what is drawn between it and the next one. */
const below = (row: Row) => new Map(row.segments.filter((s) => s.toY === 'bottom').map((s) => [s.toCol, s.color]))

export function textGutter(row: Row, lanes: number): Run[] {
  const lines = below(row)
  return Array.from({ length: Math.max(lanes, 1) * 2 - 1 }, (_, i) => {
    const color = i % 2 === 0 ? lines.get(i / 2) : undefined
    return color === undefined ? { text: ' ' } : { text: color === SIDE ? '┆' : '│', color: laneColor(color) }
  })
}

// The desktop app draws no label lower than this, and a shorter row would leave gaps in the lines.
export const ROW_H = 26
/** In mono the checked-out commit is always the brightest, whatever its line. */
export const headLane = (lane: number, isHead: boolean) => (isHead && palette.startsWith('mono') ? 0 : lane)
const RIM = { dark: '#ffffff', light: '#1a1a1a' }
export const LANE_W = 16
export const graphWidth = (lanes: number) => lanes * LANE_W + 8

/** The checked-out commit's dot; a merge has a hollow centre. */
export function headShape(look: Settings['headDot'], cx: number, cy: number, color: string, isMerge: boolean, isLight: boolean): string {
  const half = isMerge ? 4.25 : 3.4
  switch (look) {
    case 'glow': return `<circle cx="${cx}" cy="${cy}" r="7.6" fill="${color}" opacity=".32"/><circle cx="${cx}" cy="${cy}" r="4.6" fill="${color}"/>`
    case 'rim': return `<circle cx="${cx}" cy="${cy}" r="5" fill="${isMerge ? 'none' : color}" stroke="${RIM[isLight ? 'light' : 'dark']}" stroke-width="2"/>`
    case 'bullseye': return `<circle cx="${cx}" cy="${cy}" r="6" fill="none" stroke="${color}" stroke-width="2"/><circle cx="${cx}" cy="${cy}" r="2.2" fill="${color}"/>`
    case 'diamond': return `<rect x="${cx - half}" y="${cy - half}" width="${half * 2}" height="${half * 2}" rx="1" transform="rotate(45 ${cx} ${cy})" fill="${isMerge ? 'none' : color}" stroke="${color}" stroke-width="2"/>`
    case 'none': return `<circle cx="${cx}" cy="${cy}" r="4.6" fill="${color}"/>`
  }
}

/** One row as an SVG, for the apps that draw smooth lines. */
export function svgRow(row: Row, lanes: number, kind: Kind): string {
  const w = graphWidth(lanes)
  const x = (col: number) => 4 + col * LANE_W + LANE_W / 2
  const y = { top: 0, mid: ROW_H / 2, bottom: ROW_H }
  const parts: string[] = []
  for (const s of row.segments) {
    const [x1, y1, x2, y2] = [x(s.fromCol), y[s.fromY], x(s.toCol), y[s.toY]]
    const dir = x2 > x1 ? 1 : -1
    const r = Math.min(Math.abs(x2 - x1), y2 - y1)
    const d = x1 === x2 ? `M${x1} ${y1}V${y2}`
      : s.fromY === 'top' ? `M${x1} ${y1}V${y2 - r}A${r} ${r} 0 0 ${dir > 0 ? 0 : 1} ${x1 + dir * r} ${y2}H${x2}`
        : `M${x1} ${y1}H${x2 - dir * r}A${r} ${r} 0 0 ${dir > 0 ? 1 : 0} ${x2} ${y1 + r}V${y2}`
    parts.push(`<path d="${d}" fill="none" stroke="${laneColor(s.color)}" stroke-width="2"${s.color === SIDE ? ' stroke-dasharray="3 2.5"' : ''}/>`)
  }
  const cx = x(row.col), cy = y.mid, color = laneColor(headLane(row.color, kind.isHead))
  // userSpaceOnUse: by default a mask drops a straight line, whose own box has no width.
  // The hollow shapes show what is behind them, so the line is cut out with a mask rather than painted over.
  const look = kind.isHead ? headDot : 'none'
  const hole = look === 'none' ? 7 : 8
  const dot = kind.isStash ? `<rect x="${cx - 5}" y="${cy - 5}" width="10" height="10" rx="2.5" fill="none" stroke="${color}" stroke-width="2"/>`
    : kind.isUncommitted ? `<circle cx="${cx}" cy="${cy}" r="4.8" fill="none" stroke="${color}" stroke-width="2" stroke-dasharray="3 2"/>`
    : look !== 'none' ? headShape(look, cx, cy, color, kind.isMerge, isLight)
      : kind.isMerge ? `<circle cx="${cx}" cy="${cy}" r="4.8" fill="none" stroke="${color}" stroke-width="2"/>`
        : `<circle cx="${cx}" cy="${cy}" r="4.6" fill="${color}"/>`
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${ROW_H}" viewBox="0 0 ${w} ${ROW_H}"><mask id="m" maskUnits="userSpaceOnUse" x="0" y="0" width="${w}" height="${ROW_H}"><rect width="${w}" height="${ROW_H}" fill="white"/><circle cx="${cx}" cy="${cy}" r="${hole}" fill="black"/></mask><g mask="url(#m)">${parts.join('')}</g>${dot}</svg>`
}

/** The same for a row of any height; an empty `row` only holds the place. */
export function svgGutter(row: Row, lanes: number, height = ROW_H): string {
  const w = graphWidth(lanes)
  const lines = [...below(row)].map(([col, color]) => {
    const x = 4 + col * LANE_W + LANE_W / 2
    return `<path d="M${x} 0V${height}" fill="none" stroke="${laneColor(color)}" stroke-width="2"${color === SIDE ? ' stroke-dasharray="3 2.5"' : ''}/>`
  })
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${height}" viewBox="0 0 ${w} ${height}">${lines.join('')}</svg>`
}

const isWide = (char: string) => /[\u1100-\u115f\u2e80-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe30-\ufe6f\uff00-\uff60\uffe0-\uffe6\u{1f300}-\u{1faff}\u{20000}-\u{3fffd}]/u.test(char)

/** Text broken at spaces into lines of at most `width` columns; Korean, Chinese and Japanese letters take two. */
export function wrapLines(text: string, width: number): string[] {
  const out: string[] = []
  for (const line of text.split('\n')) {
    let row = '', used = 0
    for (const char of line) {
      const size = isWide(char) ? 2 : 1
      if (used + size > width) {
        const space = char === ' ' ? row.length : row.lastIndexOf(' ')
        const at = space > row.length / 3 ? space : row.length
        out.push(row.slice(0, at))
        row = row.slice(at).trimStart()
        used = [...row].reduce((n, c) => n + (isWide(c) ? 2 : 1), 0)
        if (char === ' ' && row === '') continue
      }
      row += char
      used += size
    }
    out.push(row)
  }
  return out
}

/** A long path loses its first folders, never its file name. */
export function shortenPath(path: string, max: number): string {
  if (path.length <= max) return path
  const parts = path.split('/')
  let kept = parts.pop() as string
  while (parts.length > 0 && kept.length + (parts[parts.length - 1] as string).length + 3 <= max) kept = `${parts.pop()}/${kept}`
  return parts.length > 0 ? `…/${kept}` : kept
}

export function shorten(text: string, max: number): string {
  return text.length <= max ? text : `${text.slice(0, Math.ceil((max - 1) / 2))}…${text.slice(-Math.floor((max - 1) / 2))}`
}

/** "3h ago", as in the Git Lines panel. */
export function relativeTime(seconds: number, nowMs: number): string {
  const diff = nowMs / 1000 - seconds
  for (const [size, unit] of [[31536000, 'y'], [2592000, 'mo'], [604800, 'w'], [86400, 'd'], [3600, 'h'], [60, 'm']] as const) if (diff >= size) return `${Math.floor(diff / size)}${unit} ago`
  return 'just now'
}

/** "4h ago" within this month; under a month header the date itself. */
export const rowTime = (seconds: number, nowMs: number): string =>
  /^(Today|Yesterday|This month)$/.test(dateGroup(seconds, nowMs)) ? relativeTime(seconds, nowMs) : shortTime(seconds, nowMs)

/** A long branch name keeps its ticket number; without one it loses its middle. */
export function shortenBranch(name: string, max: number): string {
  if (name.length <= max) return name
  const ticket = /^(?:.*\/)?[A-Za-z][A-Za-z0-9]*[-_]\d+/.exec(name)
  return ticket && ticket[0].length < max ? `${name.slice(0, max - 1).replace(/[-_]$/, '')}…` : shorten(name, max)
}

/** The labels a row has room for, and how many are left out. */
export function fitLabels(labels: readonly Label[], columns: number): { shown: Label[]; hidden: number } {
  const count = columns < 60 ? 2 : 4
  const width = columns < 60 ? 18 : columns < 110 ? 24 : 32
  return { shown: labels.slice(0, count).map((l) => ({ ...l, text: shortenBranch(l.text, width) })), hidden: Math.max(0, labels.length - count) }
}
