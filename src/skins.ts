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

const COAL = 'body[data-theme="charcoal"]'
const charcoal = colors('charcoal', 'dark', {
	bg: '#1d1d1d', card: '#262626', raised: '#313131', fg: '#d8d8d6', strong: '#f1f1ef', muted: '#989895', border: '#363636',
	accent: '#62a9cf', onAccent: '#121212', selected: '#26353d', hover: '#242424'
}) + colors('charcoal', 'light', {
	bg: '#fcfcfb', card: '#ffffff', raised: '#ebebea', fg: '#343432', strong: '#1a1a19', muted: '#6b6b68', border: '#dededc',
	accent: '#2b7da6', onAccent: '#ffffff', selected: '#dcebf3', hover: '#f3f3f2'
}, '[data-scheme="light"]') + `
${COAL} .gl { --danger: #e5786f; --ok: #6dbb8e; }
${COAL}[data-scheme="light"] .gl { --danger: #c4473f; --ok: #2c7d55; }
${COAL} .gl-colhead { background: var(--orca-background); font-weight: 500; }
${COAL} .gl-toolbar .gl-btn:not(.gl-btn-ghost), ${COAL} .gl-picker { background: var(--orca-card); }
${COAL} .gl-toolbar .gl-btn:not(.gl-btn-ghost):hover { background: var(--orca-secondary); }
${COAL} .gl-group-label { text-transform: none; letter-spacing: 0; font-size: 11.5px; }
${COAL} .gl-pill { border-radius: 5px; }
${COAL} .gl-badge:not(.gl-badge-wip) { background: var(--orca-secondary); }
${COAL} .gl-row-selected { box-shadow: inset 2px 0 0 var(--orca-primary); }
${COAL} .gl-add { color: var(--ok); } ${COAL} .gl-del { color: var(--danger); }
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
${b} .gl-commit-msg { border-radius: 9px; }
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
/* ---- glass in the content: only what floats (open commit, selected row, labels, buttons, status), never the text rows ---- */
${CLEAR} { --lift: inset 0 0 0 .5px var(--edge), inset 0 1px 0 var(--rim), 0 3px 12px var(--drop), 0 1px 2px var(--drop); --lift-sm: inset 0 0 0 .5px var(--edge), inset 0 1px 0 color-mix(in srgb, var(--rim) 70%, transparent), 0 1px 3px var(--drop); }
${CLEAR} .gl-list { padding-bottom: 46px; margin-bottom: -38px; scroll-padding-bottom: 46px; }
${CLEAR} .gl-status { position: relative; z-index: 5; margin: 0 10px 8px; height: 30px; padding: 0 6px 0 14px; border-radius: 15px; background: none; isolation: isolate; }
/* The same veil as under the toolbar, so rows fade out below the capsule instead of showing as cut strips. */
${CLEAR} .gl-status::before { content: ''; position: absolute; inset: -5px -10px -8px; z-index: -2; background: color-mix(in srgb, var(--orca-background) 62%, transparent); backdrop-filter: blur(10px) saturate(1.4); }
${CLEAR} .gl-status::after { content: ''; position: absolute; inset: 0; z-index: -1; border-radius: inherit; background: var(--glass); box-shadow: var(--lift); }
${CLEAR} .gl-toast { bottom: 48px; border-radius: 15px; }
${CLEAR} .gl-status .gl-theme-btn { width: 24px; height: 22px; border-radius: 11px; }
/* One card for the row and its details. It starts right of the graph, so the branch lines pass beside it, not through its edge. */
${CLEAR} .gl-row { position: relative; border-radius: 13px; }
html ${CLEAR} .gl-list .gl-row.gl-row-selected { --row-bg: var(--orca-background); z-index: 1; background: none; }
/* Quieter than the buttons on it: the card groups, it does not ask for attention. */
${CLEAR} .gl-row-selected:not(:has(+ .gl-expand))::before, ${CLEAR} .gl-x-body::before { content: ''; position: absolute; z-index: -1; background: color-mix(in srgb, var(--orca-card) 72%, var(--orca-background));
	box-shadow: inset 0 0 0 .5px color-mix(in srgb, var(--edge) 55%, transparent), inset 0 1px 0 color-mix(in srgb, var(--rim) 45%, transparent), 0 4px 16px color-mix(in srgb, var(--drop) 60%, transparent); }
${CLEAR} .gl-row-selected::before { inset: 0 0 0 calc(var(--graph-w) - 10px); border-radius: 13px; }
${CLEAR} .gl-x-body { position: relative; z-index: 0; padding-top: 8px; padding-left: 0; }
${CLEAR} .gl-head-arrow { transform: translateX(-7px); }
${CLEAR} .gl-x-body::before { inset: -26px 0 0 -10px; border-radius: 16px; }
${CLEAR} .gl-expand { margin: 0 0 calc(10px + var(--whole, 0px)); border-radius: 0; background: none; box-shadow: none; }
${CLEAR} .gl-x-graph svg { height: calc(100% + 11px); }
${CLEAR} .gl-row-cursor { outline: none; }
${CLEAR} .gl-row-cursor::after { content: ''; position: absolute; inset: 0 0 0 calc(var(--graph-w) - 10px); border: 1.5px solid var(--orca-ring); border-radius: 13px; pointer-events: none; }
${CLEAR} .gl-pill, ${CLEAR} .gl-badge { box-shadow: inset 0 0 0 .5px color-mix(in srgb, var(--lane, var(--edge)) 45%, transparent), inset 0 1px 0 color-mix(in srgb, var(--rim) 55%, transparent); }
${CLEAR} .gl-badge { border-radius: 9px; }
${CLEAR} .gl-pill-head { background: color-mix(in srgb, var(--lane) 16%, var(--glass)); }
${CLEAR} .gl-pill-current { background: color-mix(in srgb, var(--lane) 34%, var(--glass)); }
${CLEAR} .gl-x-actions .gl-btn, ${CLEAR} .gl-commit-foot .gl-btn { border-color: transparent; border-radius: 14px; box-shadow: var(--lift-sm); }
${CLEAR} .gl-x-actions .gl-btn { background: var(--glass); }
${CLEAR} .gl-x-actions .gl-btn:hover { background: var(--glass-hover); }
${CLEAR} .gl-seg { padding: 2px; border-radius: 13px; background: var(--glass); box-shadow: var(--lift-sm); } ${CLEAR} .gl-seg .gl-btn { border-radius: 11px; }
${CLEAR} .gl-x-msg { padding: 2px 0 2px 11px; border: 0; border-left: 2px solid color-mix(in srgb, var(--orca-foreground) 18%, transparent); border-radius: 0; background: none; color: var(--orca-foreground); }
${CLEAR} .gl-x-actions { border-top-color: transparent; padding-top: 4px; }
${CLEAR} .gl-commit-msg { border-color: transparent; border-radius: 12px; background: color-mix(in srgb, var(--orca-background) 70%, transparent); box-shadow: inset 0 1px 3px var(--drop), inset 0 0 0 .5px var(--edge); }
${CLEAR} .gl-file, ${CLEAR} .gl-dir { border-radius: 9px; } ${CLEAR} .gl-diff { border-radius: 12px; }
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
