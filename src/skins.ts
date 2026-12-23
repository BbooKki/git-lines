// Panel themes. Each one only replaces Orca's colour variables and a few shapes, under body[data-theme=…],
// so `classic` looks exactly like styles.ts, unless it is set to light or dark against Orca's own mode (data-forced). No gradients: depth comes from edges, blur and shadow.
import type { PanelTheme } from './core/themes'

interface Colors {
	bg: string; card: string; raised: string; fg: string; strong: string; muted: string; border: string
	accent: string; onAccent: string; selected: string; hover: string
}

const colors = (theme: PanelTheme, scheme: 'dark' | 'light', c: Colors, when = '') => `
html body[data-theme="${theme}"]${when} { color-scheme: ${scheme};
	--orca-background: ${c.bg}; --orca-card: ${c.card}; --orca-popover: ${c.card}; --orca-secondary: ${c.raised}; --orca-accent: ${c.raised};
	--orca-foreground: ${c.fg}; --orca-card-foreground: ${c.fg}; --orca-popover-foreground: ${c.fg}; --orca-secondary-foreground: ${c.fg}; --orca-accent-foreground: ${c.fg};
	--orca-muted-foreground: ${c.muted}; --orca-border: ${c.border}; --orca-input: ${c.border};
	--orca-primary: ${c.accent}; --orca-ring: ${c.accent}; --orca-primary-foreground: ${c.onAccent}; }
html body[data-theme="${theme}"]${when} .gl { --fg-strong: ${c.strong}; --warn-text: color-mix(in srgb, var(--warn) ${scheme === 'light' ? 38 : 80}%, ${c.strong}); }
html body[data-theme="${theme}"]${when} input::placeholder { color: ${c.muted}; opacity: 1; }
html body[data-theme="${theme}"]${when} .gl-row:not(.gl-row-uncommitted):hover { --row-bg: ${c.hover}; }
html body[data-theme="${theme}"]${when} .gl-row.gl-row-selected, html body[data-theme="${theme}"]${when} .gl-row.gl-row-selected:hover { --row-bg: ${c.selected}; }
`

const classic = colors('classic', 'light', {
	bg: '#fafafa', card: '#ffffff', raised: '#eeeeef', fg: '#33343a', strong: '#212226', muted: '#6c6e76', border: '#dcdce0',
	accent: '#2f6fe0', onAccent: '#ffffff', selected: '#dae4f6', hover: '#f0f0f1'
}, '[data-forced="light"]') + colors('classic', 'dark', {
	bg: '#1b1b26', card: '#20202c', raised: '#2a2a38', fg: '#c8cbe0', strong: '#e9eaf3', muted: '#8489a8', border: '#30303f',
	accent: '#60a5fa', onAccent: '#14141c', selected: '#262f46', hover: '#24242f'
}, '[data-forced="dark"]')

const midnight = colors('midnight', 'dark', {
	bg: '#0b0b0c', card: '#131315', raised: '#1c1c1f', fg: '#d6d6da', strong: '#f4f4f6', muted: '#96969f', border: '#222226',
	accent: '#93a7c4', onAccent: '#0b0b0c', selected: '#1d1f24', hover: '#141416'
}) + `
body[data-theme="midnight"] .gl-colhead { background: var(--orca-background); }
body[data-theme="midnight"] .gl-row-selected { box-shadow: inset 2px 0 0 var(--orca-primary); }
body[data-theme="midnight"] .gl-toolbar .gl-btn:not(.gl-btn-ghost), body[data-theme="midnight"] .gl-picker { background: #151517; }
body[data-theme="midnight"] .gl-toolbar .gl-btn:not(.gl-btn-ghost):hover { background: var(--orca-secondary); }
`

const tokyo = colors('tokyo', 'dark', {
	bg: '#171925', card: '#12141f', raised: '#252b44', fg: '#b1bddf', strong: '#d3ddfa', muted: '#8891b5', border: '#2f3550',
	accent: '#7aa2f7', onAccent: '#16161e', selected: '#283457', hover: '#20243a'
}) + `
body[data-theme="tokyo"] .gl { --danger: #f7768e; --ok: #9ece6a; }
body[data-theme="tokyo"] .gl-toolbar, body[data-theme="tokyo"] .gl-filterbar, body[data-theme="tokyo"] .gl-colhead, body[data-theme="tokyo"] .gl-status { background: #12141f; }
body[data-theme="tokyo"] .gl-row-selected { box-shadow: inset 2px 0 0 var(--orca-primary); }
body[data-theme="tokyo"] .gl-group-label { color: #bb9af7; }
body[data-theme="tokyo"] .gl-row .gl-cell-date { color: #7fb4d6; }
body[data-theme="tokyo"] .gl-row .gl-cell-hash { color: #d9966c; opacity: 1; }
body[data-theme="tokyo"] .gl-add { color: #9ece6a; } body[data-theme="tokyo"] .gl-del { color: #f7768e; }
`

const charcoal = colors('charcoal', 'dark', {
	bg: '#1f1f24', card: '#2a2a2f', raised: '#3d3d43', fg: '#dfdfe0', strong: '#f2f2f3', muted: '#93939b', border: '#36363c',
	accent: '#4b8dff', onAccent: '#ffffff', selected: '#2b59b8', hover: '#26262c'
}) + `
body[data-theme="charcoal"] .gl-toolbar, body[data-theme="charcoal"] .gl-filterbar { background: #2a2a2f; }
body[data-theme="charcoal"] .gl-toolbar .gl-btn:not(.gl-btn-ghost), body[data-theme="charcoal"] .gl-picker { border-color: transparent; background: #3a3a40; }
body[data-theme="charcoal"] .gl-toolbar .gl-btn:not(.gl-btn-ghost):hover { background: #45454c; }
body[data-theme="charcoal"] .gl-group-label { text-transform: none; letter-spacing: 0; font-size: 11.5px; }
body[data-theme="charcoal"] .gl-row .gl-cell-author { color: #7cc4b2; }
body[data-theme="charcoal"] .gl-row .gl-cell-hash { color: #d0bf69; opacity: 1; }
body[data-theme="charcoal"] .gl-row-selected .gl-subject, body[data-theme="charcoal"] .gl-row-selected > div { color: #ffffff !important; }
body[data-theme="charcoal"] .gl-row-selected :is(.gl-pill, .gl-badge-wip) { background: #1f1f24; }
`

/** Shared by both glass themes: controls float over the list, rows are rounded, labels lose their outlines. */
const glass = (t: PanelTheme) => {
	const b = `body[data-theme="${t}"]`
	return `
${b} .gl-toolbar, ${b} .gl-filterbar, ${b} .gl-banner { position: relative; z-index: 5; }
/* Solid: commits scroll underneath, and the warning must stay readable. */
${b} .gl-banner { background: color-mix(in srgb, #ef6f6c 12%, var(--orca-background)); }
${b} .gl-loadbar { z-index: 6; }
${b} .gl-list { margin-top: calc(-1 * var(--chrome-h, 0px)); padding: var(--chrome-h, 0px) 8px 8px; scroll-padding-top: var(--chrome-h, 0px); }
${b} .gl-toolbar, ${b} .gl-filterbar { border: 0; }
${b} .gl-colhead, ${b} .gl-group { position: static; background: none; border: 0; }
${b} .gl-colhead { font-weight: 500; }
${b} .gl-group-label { box-shadow: none; text-transform: none; letter-spacing: 0; font-size: 11.5px; }
${b} .gl-row { border-radius: 9px; }
${b} .gl-expand { border: 0; border-radius: 12px; box-shadow: none; background: var(--orca-card); }
${b} .gl-pill { border: 0; padding: 0 8px; }
${b} .gl-pill-head { background: color-mix(in srgb, var(--lane) 12%, transparent); }
${b} .gl-pill-current { background: color-mix(in srgb, var(--lane) 28%, transparent); }
${b} .gl-pill-remote, ${b} .gl-pill-tag { background: color-mix(in srgb, var(--orca-foreground) 5%, transparent); color: color-mix(in srgb, var(--orca-foreground) 72%, var(--orca-background)); }
${b} .gl-pill-tag { border-radius: 5px; }
${b} .gl-status { border: 0; padding: 5px 18px 7px; }
${b} .gl-menu, ${b} .gl-dialog, ${b} .gl-suggest { border-radius: 14px; }
${b} .gl-menu-item, ${b} .gl-suggest-item { border-radius: 9px; }
`
}

const CLEAR = 'body[data-theme="clear-glass"]'
const SHAPES = `${CLEAR} .gl-toolbar :is(.gl-picker, .gl-search-wrap, .gl-btn-cluster, .gl-view-cluster), ${CLEAR} .gl-sync > .gl-btn, ${CLEAR} .gl-filterbar :is(.gl-picker, .gl-search-wrap)`
const clear = colors('clear-glass', 'dark', {
	bg: '#17181b', card: '#202226', raised: '#2c2e33', fg: '#dcdde1', strong: '#f3f4f6', muted: '#92959d', border: '#303238',
	accent: '#6ea8fe', onAccent: '#10131a', selected: '#282a30', hover: '#1e1f23'
}) + colors('clear-glass', 'light', {
	bg: '#f3f4f6', card: '#ffffff', raised: '#e6e8ec', fg: '#2c2e34', strong: '#17181c', muted: '#666a73', border: '#d9dce1',
	accent: '#1f6fe5', onAccent: '#ffffff', selected: '#e1e5eb', hover: '#eaecf0'
}, '[data-scheme="light"]') + glass('clear-glass') + `
${CLEAR} { --glass: #ffffff14; --glass-hover: #ffffff1c; --edge: #ffffff2e; --rim: #ffffff52; --drop: #00000052; }
${CLEAR}[data-scheme="light"] { --glass: #ffffffa6; --glass-hover: #0000000d; --edge: #ffffff; --rim: #ffffff; --drop: #1c253324; }
/* A light veil behind the capsules, so commits passing between them are blurred too, not cut into fragments. */
${CLEAR} .gl-toolbar { padding: 9px 10px 8px; gap: 6px; }
${CLEAR} .gl-toolbar > .gl-search-wrap { flex-basis: 100px; }
${CLEAR} .gl-sync .gl-btn-cluster > .gl-btn { padding: 0 9px; }
${CLEAR} .gl-filterbar { padding: 0 14px 10px; background: none; }
${CLEAR} :is(.gl-toolbar, .gl-filterbar)::before { content: ''; position: absolute; inset: 0; z-index: -1; background: color-mix(in srgb, var(--orca-background) 62%, transparent); backdrop-filter: blur(10px) saturate(1.4); }
${SHAPES} { height: 30px; border: 0; border-radius: 15px; background: var(--glass);
	box-shadow: inset 0 0 0 .5px var(--edge), inset 0 1px 0 var(--rim), 0 3px 12px var(--drop), 0 1px 2px var(--drop); }
${CLEAR} .gl-sync > .gl-btn-icon { width: 30px; padding: 0; }
${CLEAR} .gl-sync > .gl-btn { color: var(--orca-foreground); }
${CLEAR} :is(.gl-btn-cluster, .gl-view-cluster) { display: inline-flex; flex: none; flex-wrap: nowrap; align-items: center; gap: 1px; padding: 2px; }
${CLEAR} :is(.gl-btn-cluster, .gl-view-cluster) > .gl-btn { height: 24px; border-color: transparent; border-radius: 12px; background: none; }
${CLEAR} .gl-toolbar :is(.gl-btn-cluster, .gl-view-cluster) > .gl-btn:hover { background: var(--glass-hover); }
${CLEAR} .gl-view-cluster > .gl-btn[aria-pressed="true"] { background: color-mix(in srgb, var(--orca-primary) 18%, transparent); }
${CLEAR} .gl-x-actions .gl-btn-cluster { flex-wrap: wrap; gap: 4px; padding: 0; }
${CLEAR} .gl-x-actions .gl-btn { border-radius: 12px; background: var(--orca-secondary); }
${CLEAR} .gl-picker > .gl-ico:first-child { left: 12px; } ${CLEAR} .gl-picker > .gl-ico:last-child { right: 11px; }
${CLEAR} .gl-select { padding: 0 29px 0 31px; }
${CLEAR} .gl-search-wrap { padding: 0 13px; }
${CLEAR} :is(.gl-menu, .gl-suggest) { background: color-mix(in srgb, var(--orca-card) 78%, transparent); backdrop-filter: blur(18px) saturate(1.5); border: 0;
	box-shadow: inset 0 0 0 .5px var(--edge), inset 0 1px 0 var(--rim), 0 12px 32px var(--drop); }
`

const FROST = 'body[data-theme="frosted-glass"]'
const frosted = colors('frosted-glass', 'dark', {
	bg: '#2a2e34', card: '#333840', raised: '#454b55', fg: '#d5dae1', strong: '#eef1f5', muted: '#a0a7b1', border: '#434953',
	accent: '#8fb8e8', onAccent: '#1d2229', selected: '#3c434d', hover: '#30353c'
}) + glass('frosted-glass') + `
${FROST} .gl-toolbar { padding: 14px 15px 12px; }
${FROST} .gl-filterbar { padding: 2px 15px 10px; background: none; }
${FROST} .gl-toolbar::before { content: ''; position: absolute; inset: 8px 8px 6px; z-index: -1; border-radius: 12px; background: #4a515bb8; backdrop-filter: blur(20px); box-shadow: 0 0 0 1px #ffffff12, 0 4px 14px #00000033; }
${FROST} .gl-filterbar::before { content: ''; position: absolute; inset: 0 8px 4px; z-index: -1; border-radius: 0 0 12px 12px; background: #4a515bb8; backdrop-filter: blur(20px); box-shadow: 0 4px 14px #00000033; }
/* With the filter bar open, both read as one slab. */
${FROST} .gl-filterbar:not([hidden]) { margin-top: -6px; }
${FROST} .gl:has(.gl-filterbar:not([hidden])) .gl-toolbar::before { border-radius: 12px 12px 0 0; box-shadow: none; }
${FROST} :is(.gl-toolbar, .gl-filterbar) :is(.gl-picker, .gl-search-wrap), ${FROST} .gl-toolbar .gl-btn:not(.gl-btn-ghost) { border-color: transparent; border-radius: 7px; background: #ffffff12; }
${FROST} .gl-toolbar .gl-btn:not(.gl-btn-ghost):hover { background: #ffffff1f; }
${FROST} .gl-row { border-radius: 6px; }
`

export const SKINS = classic + midnight + tokyo + charcoal + clear + frosted
