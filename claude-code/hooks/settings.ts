import type { PaneSettings as Settings } from '../types'
import { CI_PLACES } from './core/checks'
import { DEFAULT_PROTECTED, isProtected } from './core/actions'
import { HEAD_DOTS } from './core/head_dot'
import { APPEARANCES } from './core/themes'
import { fixedTone } from './look'
import { setLook } from './draw'

export const DEFAULTS: Settings = {
  theme: 'claude', colors: 'theme', appearance: 'auto', headDot: 'diamond', dates: true, numbers: true, ci: 'column', remotes: true,
  confirm: true, fetchMinutes: 20, protect: DEFAULT_PROTECTED.join(', '), files: 'list'
}

type Choice = { key: Exclude<keyof Settings, 'protect'>; label: string; options: readonly (readonly [string | number | boolean, string])[] }
const named = (names: readonly string[]) => names.map((n) => [n, n] as const)
const onOff = [[true, 'on'], [false, 'off']] as const
export const SETTINGS: readonly (readonly [string, readonly Choice[]])[] = [
  ['Look', [
    { key: 'theme', label: 'Theme', options: named(['claude', 'clear-glass', 'frosted-glass', 'charcoal', 'midnight', 'tokyo']) },
    { key: 'appearance', label: 'Light or dark', options: named(APPEARANCES) },
    { key: 'colors', label: 'Graph colors', options: named(['theme', 'vivid', 'pastel', 'colorblind', 'mono']) },
    { key: 'headDot', label: 'Current commit', options: named(HEAD_DOTS) }
  ]],
  ['List', [
    { key: 'dates', label: 'Date headers', options: onOff },
    { key: 'numbers', label: 'PR numbers', options: onOff },
    { key: 'ci', label: 'CI marks', options: named(CI_PLACES) },
    { key: 'remotes', label: 'Remote branches', options: [[true, 'shown'], [false, 'hidden']] },
    { key: 'files', label: 'Changed files', options: [['list', 'list'], ['tree', 'folders']] }
  ]],
  ['Sync', [
    { key: 'confirm', label: 'Confirm before pull and push', options: onOff },
    { key: 'fetchMinutes', label: 'Auto fetch', options: [[0, 'off'], [5, '5 min'], [20, '20 min'], [60, '1 h']] }
  ]]
]

/** Unknown keys and values are dropped, so settings of another version can never break the pane. */
export function parseSettings(raw: unknown): Settings {
  const saved = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>
  const known = SETTINGS.flatMap(([, list]) => list).filter((s) => s.options.some(([value]) => value === saved[s.key])).map((s) => [s.key, saved[s.key]])
  return { ...DEFAULTS, ...Object.fromEntries(known), ...(typeof saved['protect'] === 'string' ? { protect: saved['protect'] } : {}) } as Settings
}

export const patternsOf = (protect: string): string[] => protect.split(',').map((p) => p.trim()).filter(Boolean)

let patterns: readonly string[] = DEFAULT_PROTECTED
export const protectedPatterns = () => patterns
export const isGuarded = (branch: string | null) => branch !== null && isProtected(branch, patterns)

/** The parts of the settings that drawing and checking read from here. */
export function applySettings(s: Settings): void {
  patterns = patternsOf(s.protect)
  setLook(s, fixedTone(s) ?? 'dark')
}
