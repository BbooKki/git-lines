// Panel styles. Colours come from Orca's theme variables so light and dark themes both work.
// Type scale: 13.5 title · 12.5 body · 11.5 small/mono · 10.5 caps labels; weights 400 / 500 / 600 only.
export const STYLES = `
* { box-sizing: border-box; }
html, body { margin: 0; height: 100%; background: var(--orca-background); color: var(--orca-foreground);
	font: 12.5px/1.4 var(--orca-font-sans); overflow: hidden; -webkit-font-smoothing: antialiased; }
button { font: inherit; color: inherit; }
/* Strong text: the theme colour pushed towards white (dark themes) or black (light themes). */
html.dark .gl { --fg-strong: color-mix(in srgb, var(--orca-foreground) 62%, #ffffff); }
html.light .gl { --fg-strong: color-mix(in srgb, var(--orca-foreground) 65%, #000000); --warn-text: color-mix(in srgb, var(--warn) 38%, var(--fg-strong)); }
.gl { --fg-strong: var(--orca-foreground); --warn-text: color-mix(in srgb, var(--warn) 80%, var(--fg-strong)); }
.gl { display: flex; flex-direction: column; height: 100vh; container-type: inline-size;
	--danger: #e5534b; --ok: #3fb27f; --warn: #fbbf24; --wip: var(--warn); --row-bg: var(--orca-background);
	--hover: color-mix(in srgb, var(--orca-foreground) 6%, transparent); --press: color-mix(in srgb, var(--orca-foreground) 10%, transparent); }
.gl-ico { flex: none; display: block; }
/* Thin scrollbars in the theme's colours (the default ones are bright on dark themes). */
* { scrollbar-width: thin; scrollbar-color: color-mix(in srgb, var(--orca-foreground) 22%, transparent) transparent; }
::-webkit-scrollbar { width: 10px; height: 10px; }
::-webkit-scrollbar-track { background: transparent; }
::-webkit-scrollbar-thumb { background: color-mix(in srgb, var(--orca-foreground) 18%, transparent); border-radius: 6px; border: 3px solid transparent; background-clip: content-box; }
::-webkit-scrollbar-thumb:hover { background-color: color-mix(in srgb, var(--orca-foreground) 32%, transparent); }
::-webkit-scrollbar-corner { background: transparent; }
/* Label text trimmed to its capital height, so flex centring centres the letters themselves
   (a plain line box carries descender space and makes text sit low). */
.gl-t { display: block; line-height: 1; text-box: trim-both cap alphabetic; }

/* ---- buttons: one system (default · primary · ghost · danger), two sizes ---- */
.gl-btn { display: inline-flex; align-items: center; justify-content: center; gap: 6px; flex: none; white-space: nowrap;
	border: 1px solid var(--orca-border); border-radius: 6px; background: color-mix(in srgb, var(--orca-secondary) 70%, transparent);
	color: var(--orca-secondary-foreground); font-weight: 500; cursor: pointer; user-select: none;
	transition: background-color .12s ease, border-color .12s ease, color .12s ease, box-shadow .12s ease; }
.gl-btn-md { height: 28px; padding: 0 11px; font-size: 12.5px; }
.gl-btn-sm { height: 24px; padding: 0 9px; font-size: 11.5px; gap: 5px; border-radius: 5px; }
.gl-btn-icon.gl-btn-md { width: 28px; padding: 0; }
.gl-btn-icon.gl-btn-sm { width: 24px; padding: 0; }
.gl-btn:hover { background: var(--orca-secondary); border-color: color-mix(in srgb, var(--orca-foreground) 22%, var(--orca-border)); }
.gl-btn:active { background: var(--press); }
.gl-btn:focus-visible { outline: 2px solid var(--orca-ring); outline-offset: 1px; }
.gl-btn[disabled] { opacity: .5; cursor: default; pointer-events: none; }
.gl-btn .gl-ico { opacity: .85; }
.gl-btn-primary { background: var(--orca-primary); color: var(--orca-primary-foreground); border-color: transparent;
	box-shadow: inset 0 1px 0 rgba(255,255,255,.12); }
.gl-btn-primary:hover { background: color-mix(in srgb, var(--orca-primary) 88%, #fff); border-color: transparent; }
.gl-btn-ghost { background: transparent; border-color: transparent; color: var(--orca-muted-foreground); }
.gl-btn-ghost:hover { background: var(--hover); border-color: transparent; color: var(--orca-foreground); }
/* On/off buttons stay neutral: the accent colour belongs to the graph and the checked-out branch. */
.gl-btn-ghost[aria-pressed="true"] { color: var(--orca-foreground); background: color-mix(in srgb, var(--orca-foreground) 13%, transparent); }
.gl-btn-ghost[aria-pressed="true"] .gl-ico { color: var(--orca-foreground); opacity: 1; }
.gl-btn-ghost[aria-pressed="false"]:not(:hover) .gl-ico { opacity: .5; }
.gl-btn-danger { background: transparent; color: var(--danger); border-color: color-mix(in srgb, var(--danger) 38%, var(--orca-border)); }
.gl-btn-danger:hover { background: color-mix(in srgb, var(--danger) 14%, transparent); border-color: color-mix(in srgb, var(--danger) 60%, transparent); color: var(--danger); }
.gl-btn-danger-solid { background: var(--danger); color: #fff; border-color: transparent; }
.gl-btn-danger-solid:hover { background: color-mix(in srgb, var(--danger) 88%, #000); }
.gl-busy .gl-ico { animation: gl-spin 1s linear infinite; }
@keyframes gl-spin { to { transform: rotate(360deg); } }
.gl-btn-cluster { display: inline-flex; flex-wrap: wrap; gap: 4px; }
/* Wraps as one, so Refresh never sits on a line alone. */
.gl-sync { display: flex; flex: none; align-items: center; gap: 6px; }
.gl-sync > .gl-btn-cluster { flex-wrap: nowrap; }
/* Only the glass themes draw this group as one shape. */
.gl-view-cluster { display: contents; }
/* Groups line up from the left in reading order and are separated by extra space (not a divider, which
   would start a wrapped line; not right-pushing, which looked random once the row wrapped).
   Red styling alone marks the destructive group. */


/* ---- toolbar ---- */
.gl-toolbar { display: flex; align-items: center; gap: 6px; padding: 7px 8px; flex-wrap: wrap; border-bottom: 1px solid var(--orca-border); }
.gl-picker { position: relative; display: inline-flex; align-items: center; height: 28px; border: 1px solid var(--orca-border); border-radius: 6px;
	background: color-mix(in srgb, var(--orca-secondary) 70%, transparent); color: var(--orca-muted-foreground); transition: border-color .12s ease; }
.gl-picker:hover { border-color: color-mix(in srgb, var(--orca-foreground) 22%, var(--orca-border)); }
.gl-picker:focus-within { outline: 2px solid var(--orca-ring); outline-offset: 1px; }
.gl-picker > .gl-ico:first-child { position: absolute; left: 8px; pointer-events: none; }
.gl-picker > .gl-ico:last-child { position: absolute; right: 7px; pointer-events: none; }
.gl-select { appearance: none; -webkit-appearance: none; height: 100%; max-width: 190px; padding: 0 26px 0 27px; border: 0; outline: none;
	background: transparent; color: var(--orca-foreground); font: 500 12.5px var(--orca-font-sans); cursor: pointer; text-overflow: ellipsis; }
.gl-select option { background: var(--orca-popover); color: var(--orca-popover-foreground); }
.gl-search-wrap { flex: 1 1 140px; min-width: 110px; display: flex; align-items: center; gap: 6px; height: 28px; padding: 0 9px;
	border: 1px solid var(--orca-input); border-radius: 6px; background: var(--orca-background); color: var(--orca-muted-foreground); }
.gl-search-wrap:focus-within { border-color: var(--orca-ring); box-shadow: 0 0 0 3px color-mix(in srgb, var(--orca-ring) 25%, transparent); }
.gl-search { flex: 1; min-width: 0; height: 100%; border: 0; outline: none; background: transparent; color: var(--orca-foreground); font: inherit; }
/* ---- history filter bar (opened by the Filter button) ---- */
.gl-filterbar { display: flex; align-items: center; gap: 6px; padding: 6px 8px; flex-wrap: wrap; border-bottom: 1px solid var(--orca-border);
	background: color-mix(in srgb, var(--orca-secondary) 35%, transparent); }
.gl-filterbar[hidden] { display: none; }
.gl-filter-label { font-size: 10.5px; font-weight: 600; letter-spacing: .07em; text-transform: uppercase; color: var(--orca-muted-foreground); padding: 0 2px; }
.gl-fwrap { flex: 0 1 170px; }
.gl-suggest-anchor { position: relative; display: flex; }
.gl-suggest-anchor > .gl-search-wrap { flex: 1; }
/* Author suggestions: a small popover right under the box. */
.gl-suggest { position: absolute; top: calc(100% + 4px); left: 0; min-width: 100%; max-width: 280px; z-index: 30; padding: 4px;
	background: var(--orca-popover); color: var(--orca-popover-foreground); border: 1px solid var(--orca-border); border-radius: 7px;
	box-shadow: 0 8px 24px color-mix(in srgb, #000 35%, transparent); }
.gl-suggest[hidden] { display: none; }
.gl-suggest-item { display: flex; align-items: center; gap: 7px; height: 26px; padding: 0 8px; border-radius: 5px; cursor: pointer; white-space: nowrap; }
.gl-suggest-item > .gl-ico { flex: none; opacity: .6; }
.gl-suggest-item:hover, .gl-suggest-item[aria-selected="true"] { background: var(--hover); }
.gl-fwrap-path { flex: 1 1 220px; }
.gl-finput { flex: 1; min-width: 0; height: 100%; border: 0; outline: none; background: transparent; color: var(--orca-foreground); font: inherit; }
.gl-check { display: inline-flex; align-items: center; gap: 6px; color: var(--orca-foreground); user-select: none; }

/* ---- list ---- */
.gl-list { flex: 1; overflow: auto; outline: none; scroll-padding-top: 52px; }
.gl-colhead { position: sticky; top: 0; z-index: 3; display: grid; grid-template-columns: auto minmax(0, 1fr) var(--ci, ) var(--w-author, 110px) var(--w-date, 74px) var(--w-hash, 62px); align-items: center;
	height: 26px; padding-right: 8px; background: color-mix(in srgb, var(--orca-card) 60%, var(--orca-background));
	border-bottom: 1px solid var(--orca-border); font-size: 11.5px; font-weight: 600; color: var(--orca-muted-foreground); user-select: none; white-space: nowrap; }
.gl-colhead > div { height: 100%; display: flex; align-items: center; overflow: hidden; }
.gl-colhead > .gl-cell-hash { font-family: inherit; opacity: 1; }
.gl-colhead > .gl-cell-graph { justify-content: center; }
.gl-colhead > .gl-cell-msg { padding-left: 8px; }
/* The edge between two titles: a wide invisible handle with a thin line in it. */
.gl-grip { position: absolute; z-index: 1; top: 0; bottom: 0; left: -5px; width: 11px; cursor: col-resize; touch-action: none; }
.gl-grip-graph { grid-column: 2; } .gl-grip-author { grid-column: 3; } .gl-grip-date { grid-column: 4; } .gl-grip-hash { grid-column: 5; }
.gl-cell-ci { display: flex; justify-content: center; }
.gl-ci { --ci: 30px; }
.gl-list:not(.gl-ci) .gl-cell-ci { display: none; }
.gl-ci .gl-grip-author { grid-column: 4; } .gl-ci .gl-grip-date { grid-column: 5; } .gl-ci .gl-grip-hash { grid-column: 6; }
.gl-grip::after { content: ''; position: absolute; left: 5px; top: 6px; bottom: 6px; width: 1px; border-radius: 1px; background: color-mix(in srgb, var(--orca-foreground) 14%, transparent); transition: background-color .12s ease; }
.gl-grip:hover::after, .gl-resizing .gl-grip:active::after { left: 4px; width: 2px; background: var(--orca-primary); }
.gl-resizing, .gl-resizing * { cursor: col-resize !important; user-select: none !important; }
.gl-group { position: sticky; top: 26px; z-index: 2; display: flex; align-items: stretch; height: 24px; background: var(--orca-background);
	font-size: 10.5px; font-weight: 600; letter-spacing: .07em; text-transform: uppercase; color: var(--orca-muted-foreground); user-select: none; }
.gl-group-graph { position: relative; flex: none; height: auto; }
.gl-group-graph svg { position: absolute; inset: 0; height: 100%; }
/* The divider runs under the label only, never across the lanes. */
.gl-group-label { flex: 1; display: flex; align-items: center; box-shadow: inset 0 -1px 0 color-mix(in srgb, var(--orca-border) 60%, transparent); }
.gl-badge { flex: none; display: inline-flex; align-items: center; height: 18px; padding: 0 6px; border-radius: 5px; font-size: 11.5px; font-weight: 500; line-height: 1;
	color: var(--fg-strong); background: color-mix(in srgb, var(--orca-primary) 22%, transparent); }
.gl-mark { flex: none; display: inline-flex; align-items: center; justify-content: center; width: 18px; height: 18px; padding: 0; border: 0; border-radius: 5px; color: var(--mark); background: none; cursor: pointer; }
.gl-mark .gl-ico { stroke-width: 2.4; }
.gl-mark-success { --mark: #2ea043; }
.gl-mark-failure { --mark: #f85149; }
.gl-mark-pending { --mark: #d29922; }
.gl-mark-pending .gl-ico { fill: currentColor; }
.gl-mark-skipped { --mark: var(--orca-muted-foreground); }
/* Calm: a pass stays faint, so only a failure or a running check catches the eye. */
.gl-mark-success, .gl-mark-skipped { opacity: .6; }
.gl-mark:hover { opacity: 1; background: color-mix(in srgb, var(--mark) 16%, transparent); }
.gl-runs-btn { position: relative; }
.gl-btn[hidden] { display: none !important; }
.gl-runs-btn[data-state="failure"]::after, .gl-runs-btn[data-state="pending"]::after { content: ''; position: absolute; top: 3px; right: 3px; width: 6px; height: 6px; border-radius: 50%; background: #f85149; }
.gl-runs-btn[data-state="pending"]::after { background: #d29922; }
.gl-runs { width: min(440px, calc(100vw - 8px)); overflow-y: auto; }
.gl-runs-head { padding: 4px 10px 6px; font-weight: 600; }
.gl-menu-item.gl-run { display: flex; align-items: flex-start; gap: 8px; }
.gl-run > .gl-mark { margin-top: 1px; cursor: inherit; }
.gl-run-main { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
.gl-run-title, .gl-run-main .gl-run-sub { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.gl-run-time { flex: none; display: flex; flex-direction: column; align-items: flex-end; gap: 2px; font-size: 11.5px; }
.gl-run-sub { font-size: 11.5px; opacity: .65; }
.gl-row { --row-bg: var(--orca-background); display: grid; grid-template-columns: auto minmax(0, 1fr) var(--ci, ) var(--w-author, 110px) var(--w-date, 74px) var(--w-hash, 62px); align-items: center;
	height: 26px; padding-right: 8px; cursor: default; white-space: nowrap; background: var(--row-bg); transition: background-color .08s ease; }
.gl-row:hover { --row-bg: color-mix(in srgb, var(--orca-foreground) 5%, var(--orca-background)); }
/* One card for a row and its details, in every theme (--card*). It starts right of the graph, so the branch lines pass
   beside it, never through its edge. */
.gl { --card: color-mix(in srgb, var(--orca-card) 75%, var(--orca-background)); --card-edge: var(--orca-border); --card-shadow: inset 0 0 0 1px var(--card-edge); --card-r: 15px; --card-right: 6px; }
.gl-row { position: relative; }
.gl-list .gl-row.gl-row-selected, .gl-list .gl-row.gl-row-selected:hover { --row-bg: var(--orca-background); z-index: 1; background: none; }
.gl-x-body::before { content: ''; position: absolute; z-index: -1; background: var(--card); box-shadow: var(--card-shadow); }
.gl-list .gl-group:has(+ .gl-row-selected) .gl-group-label { box-shadow: none; }
/* The card reaches 3px into the heading above it: keep the heading's background off that strip. */
.gl-list .gl-group:has(+ .gl-row-selected) { background: none; }
.gl-group:has(+ .gl-row-selected)::before { content: ''; position: absolute; inset: 0 0 3px; z-index: -1; background: var(--orca-background); }
.gl-x-sliding .gl-x-cols { height: 100%; min-height: 0; padding-bottom: 0; overflow: hidden; } .gl-x-sliding { pointer-events: none; }
.gl-x-folding { height: 0; margin: 0 !important; overflow: hidden; pointer-events: none; } .gl-x-folding > :not(.gl-cell-graph) { display: none; }
/* A little higher than its row and closer on the left, so labels sit evenly in its corner without the row moving. */
.gl-x-body::before { inset: -29px var(--card-right) 0 -8px; border-radius: var(--card-r); }
.gl-row-cursor::after { content: ''; position: absolute; inset: 0 var(--card-right) 0 calc(var(--graph-w) - 8px); border: 1.5px solid var(--orca-ring); border-radius: min(13px, var(--card-r)); pointer-events: none; }
.gl-cell-graph { display: flex; height: 26px; width: var(--graph-w) !important; overflow-x: clip; }
.gl-cell-graph:has(> .gl-head-arrow) { position: relative; }
.gl-head-arrow { position: absolute; top: 0; left: var(--arrow-x); width: calc(var(--graph-w) - 11px - var(--arrow-x)); height: 26px; overflow: visible; pointer-events: none; } .gl-no-arrow .gl-head-arrow { display: none; }
@keyframes gl-arrow-draw { from { clip-path: inset(0 0 0 100%); } to { clip-path: inset(0 -2px 0 -2px); } }
@media (prefers-reduced-motion: no-preference) { .gl-arrow-draw { animation: gl-arrow-draw .4s ease-out; } }
.gl-graph-slim .gl-colhead > .gl-cell-graph { font-size: 0; }
.gl-graph { display: block; overflow: visible; }
.gl-cell-msg { display: flex; align-items: center; gap: 5px; min-width: 0; overflow: hidden; }
.gl-subject { overflow: hidden; text-overflow: ellipsis; color: var(--fg-strong); }
.gl-row-merge .gl-subject { color: color-mix(in srgb, var(--orca-muted-foreground) 60%, var(--orca-foreground)); }
.gl-row-uncommitted { --row-bg: color-mix(in srgb, var(--wip) 4%, var(--orca-background)); }
.gl-row-uncommitted .gl-subject { font-weight: 600; color: var(--fg-strong); }
.gl-badge-wip { color: var(--warn-text); background: color-mix(in srgb, var(--wip) 16%, transparent); }
.gl-badge-stash { color: var(--orca-foreground); background: color-mix(in srgb, #8f9bb3 28%, transparent); }
.gl-row-stash .gl-subject { color: var(--orca-muted-foreground); }
.gl-btn-attn { border-color: color-mix(in srgb, var(--orca-primary) 55%, var(--orca-border)); color: var(--orca-foreground); }
.gl-btn-attn .gl-ico { color: var(--orca-primary); opacity: 1; }
.gl-cell-author, .gl-cell-date, .gl-cell-hash { overflow: hidden; text-overflow: ellipsis; color: color-mix(in srgb, var(--orca-muted-foreground) 72%, var(--orca-foreground)); padding-left: 8px; }
.gl-cell-date { font-variant-numeric: tabular-nums; }
.gl-cell-hash { font-family: var(--orca-font-mono); font-size: 11.5px; opacity: .9; }

.gl-pill { flex: none; display: inline-flex; align-items: center; justify-content: center; max-width: 220px;
	padding: 0 7px; height: 18px; line-height: 1; border-radius: 9px; font-size: 11.5px; border: 1px solid var(--lane); cursor: default; }
.gl-pill-text { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
/* Label icons: small, in the label's own colour, a touch quieter than the text. */
.gl-pill > .gl-ico, .gl-badge > .gl-ico { flex: none; opacity: .9; stroke-width: 2.1; }
.gl-pill:has(> .gl-ico) { --name-gap: 4px; gap: 4px; padding-left: 6px; }
.gl-badge:has(> .gl-ico) { gap: 4px; padding-left: 5px; }
/* A name in parts (nameParts): its start ends in … before its last word gives way. */
.gl-pill > .gl-name-start { flex: 0 10000 auto; min-width: 1.2em; }
.gl-pill > .gl-name-end { flex: 0 1 auto; min-width: 0; margin-left: calc(-1 * var(--name-gap, 0px)); }
/* Room for descenders (g, p, y) inside the clipped, cap-trimmed box, without moving the text. */
.gl-pill-text.gl-t { padding-block: 4px; margin-block: -4px; }
/* Only the checked-out branch is loud. Other refs preserve their meaning without competing with the message. */
.gl-pill-head { background: color-mix(in srgb, var(--lane) 10%, transparent); border-color: color-mix(in srgb, var(--lane) 34%, transparent); color: color-mix(in srgb, var(--lane) 32%, var(--fg-strong)); }
.gl-pill-current { background: color-mix(in srgb, var(--lane) 24%, transparent); border: 1.5px solid color-mix(in srgb, var(--lane) 80%, transparent); color: color-mix(in srgb, var(--lane) 35%, var(--fg-strong)); font-weight: 600; --name-gap: 5px; gap: 5px; }
.gl-pill-current::before { content: ''; flex: none; width: 6px; height: 6px; border-radius: 50%; background: var(--lane); }
/* Remote: dashed border, text in the lane colour (lifted towards white so it stays readable). */
.gl-pill-remote { max-width: 180px; border-style: dashed; border-color: color-mix(in srgb, var(--lane) 32%, transparent); color: color-mix(in srgb, var(--lane) 32%, var(--orca-muted-foreground)); background: transparent; }
.gl-pill-tag { border-color: color-mix(in srgb, var(--orca-foreground) 30%, transparent); color: color-mix(in srgb, var(--orca-muted-foreground) 40%, var(--orca-foreground)); border-radius: 3px; }

.gl-more-row { display: flex; justify-content: center; padding: 10px; }
.gl-empty { padding: 24px 16px; color: var(--orca-muted-foreground); text-align: center; }

.gl-expand { position: relative; margin-bottom: calc(10px + var(--whole, 0px)); display: flex; align-items: stretch; color: var(--orca-card-foreground); }
.gl-x-graph svg { height: calc(100% + 11px) !important; }
.gl-expand .gl-cell-graph { height: auto; flex: none; position: relative; }
.gl-x-graph svg { position: absolute; top: 0; left: 0; height: 100%; }
/* Measured by itself: a wide graph can leave it little room in a wide panel. */
.gl-x-body { flex: 1; min-width: 0; position: relative; z-index: 0; container: details / inline-size; }
/* Shorter than its content: text and files scroll on their own side by side, together when stacked. */
.gl-x-limited :is(.gl-x-info, .gl-x-files) { max-height: calc(var(--x-h) - 12px); padding-right: 8px; padding-bottom: 12px; overflow: hidden auto; }
/* The inner scrollbars show only while the mouse is there. */
.gl-x-limited :is(.gl-x-cols, .gl-x-info, .gl-x-files) { scrollbar-color: transparent transparent; }
.gl-x-limited :is(.gl-x-cols, .gl-x-info, .gl-x-files):hover { scrollbar-color: color-mix(in srgb, var(--orca-foreground) 18%, transparent) transparent; }
.gl-x-limited .gl-x-info { margin-left: -6px; padding-left: 6px; }
.gl-x-limited :is(.gl-x-info, .gl-x-files) > * { flex: none; }
.gl-x-grip { position: absolute; z-index: 2; left: 0; right: 0; bottom: -5px; height: 12px; cursor: ns-resize; touch-action: none; }
.gl-x-grip::after { content: ''; position: absolute; left: 50%; bottom: 4px; width: 34px; height: 3px; margin-left: -17px; border-radius: 2px; background: color-mix(in srgb, var(--orca-foreground) 20%, transparent); transition: background-color .12s ease, width .12s ease, margin-left .12s ease; }
.gl-x-grip:hover::after, .gl-resizing-y .gl-x-grip::after { width: 56px; margin-left: -28px; background: var(--orca-primary); }
.gl-resizing-y, .gl-resizing-y * { cursor: ns-resize !important; user-select: none !important; }
.gl-x-cols { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.25fr); gap: 16px; padding: 8px 40px 14px 0; }
.gl-x-limited .gl-x-cols { padding-bottom: 2px; }
/* Below the text the list may use the room the close button needs beside it. */
@container details (max-width: 690px) { .gl-x-cols { grid-template-columns: minmax(0, 1fr); } .gl-x-limited .gl-x-cols { max-height: calc(var(--x-h) - 2px); margin-bottom: 2px; padding-bottom: 14px; overflow: hidden auto; } .gl-x-limited :is(.gl-x-info, .gl-x-files) { max-height: none; padding-right: 0; padding-bottom: 0; overflow: visible; } .gl-x-files { margin-right: -26px; } }
.gl-x-info { display: flex; flex-direction: column; gap: 6px; min-width: 0; }
.gl-x-title { font-weight: 600; font-size: 13.5px; overflow-wrap: anywhere; color: var(--fg-strong); }
.gl-x-meta { color: var(--orca-muted-foreground); font-size: 12.5px; }
.gl-x-msg { margin: 4px 0 0; padding: 2px 0 2px 11px; border-left: 2px solid color-mix(in srgb, var(--orca-foreground) 18%, transparent); white-space: pre-wrap; overflow-wrap: anywhere; font: inherit; line-height: 1.45; color: var(--orca-foreground); max-height: 220px; overflow: auto; }
.gl-x-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 16px; padding-top: 6px; margin-top: 2px; }
.gl-commit { display: flex; flex-direction: column; gap: 8px; margin-top: 2px; }
.gl-commit-msg { width: 100%; min-height: 48px; max-height: 180px; padding: 7px 9px; resize: none; border: 1px solid var(--orca-input); border-radius: 6px;
	background: var(--orca-background); color: var(--fg-strong); font: inherit; line-height: 1.45; }
.gl-commit-msg::placeholder { color: var(--orca-muted-foreground); opacity: 1; }
.gl-commit-msg:focus { outline: none; border-color: var(--orca-ring); box-shadow: 0 0 0 3px color-mix(in srgb, var(--orca-ring) 25%, transparent); }
.gl-commit-notes { display: flex; flex-direction: column; gap: 3px; color: var(--warn-text); font-size: 11.5px; }
.gl-commit-note { display: flex; align-items: center; gap: 6px; }
.gl-commit-foot { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 10px; font-size: 11.5px; }
.gl-x-files { min-width: 0; display: flex; flex-direction: column; gap: 1px; }
.gl-x-sub { color: var(--orca-muted-foreground); font-size: 12.5px; margin-bottom: 4px; }
.gl-strong { color: var(--fg-strong); }
.gl-muted { color: var(--orca-muted-foreground); }
.gl-kv { display: grid; grid-template-columns: max-content minmax(0, 1fr); gap: 4px 14px; font-size: 12.5px; align-items: baseline; margin-top: 2px; }
.gl-kv-k { color: var(--orca-muted-foreground); }
.gl-kv-v { min-width: 0; overflow-wrap: anywhere; color: var(--fg-strong); }
.gl-kv-v .gl-link { font-size: 11.5px; text-align: left; }
/* A wrapped hash: line its label up with the first line, not the last. */
.gl-kv-v > .gl-link:only-child { display: block; }
.gl-kv-list { display: inline-flex; flex-wrap: wrap; gap: 4px 8px; }
.gl-kv-ref { padding: 0 6px; border-radius: 4px; font-size: 11.5px; background: color-mix(in srgb, var(--orca-primary) 16%, transparent); }
.gl-kv-ref-remote { background: transparent; border: 1px dashed var(--orca-border); color: var(--orca-muted-foreground); }
.gl-kv-ref-tag { background: color-mix(in srgb, var(--orca-foreground) 10%, transparent); }
.gl-x-fhead { display: flex; align-items: center; gap: 8px; height: 26px; margin-bottom: 4px; font-size: 12.5px; }
.gl-x-fhint { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--orca-muted-foreground); font-size: 11.5px; }
.gl-seg { display: inline-flex; gap: 2px; padding: 2px; border-radius: 6px; background: color-mix(in srgb, var(--orca-foreground) 6%, transparent); }
.gl-seg .gl-btn-sm { height: 20px; padding: 0 8px; font-size: 11.5px; }
.gl-x-tree { display: flex; flex-direction: column; gap: 1px; }
.gl-dir { display: flex; align-items: center; gap: 6px; height: 26px; padding: 0 6px; border-radius: 5px; cursor: pointer; color: var(--orca-muted-foreground); user-select: none; }
.gl-dir:hover { background: var(--hover); color: var(--orca-foreground); }
.gl-dir-name { flex: 0 1 auto; min-width: 0; color: var(--orca-foreground); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 500; }
.gl-dir-parent { color: var(--orca-muted-foreground); font-weight: 400; }
.gl-dir-count { flex: none; min-width: 17px; height: 16px; padding: 0 5px; border-radius: 8px; display: inline-flex; align-items: center; justify-content: center; font-size: 10.5px; font-weight: 500; line-height: 1;
	color: var(--orca-muted-foreground); background: color-mix(in srgb, var(--orca-foreground) 8%, transparent); }
/* A thin line from the folder down shows what is inside it. */
.gl-dir-files { margin-left: 11px; padding-left: 9px; border-left: 1px solid color-mix(in srgb, var(--orca-foreground) 11%, transparent); }
.gl-dir-chev { display: inline-flex; transform: rotate(-90deg); transition: transform .12s ease; }
.gl-dir-chev.gl-open { transform: none; }
.gl-x-close { position: absolute; top: 8px; right: 8px; }
.gl-file { display: flex; align-items: center; gap: 8px; height: 28px; padding: 0 6px; border-radius: 5px; white-space: nowrap; }
.gl-file-link { cursor: pointer; }
.gl-file-link:hover { background: var(--hover); }
.gl-file[aria-expanded="true"] { background: color-mix(in srgb, var(--orca-primary) 14%, transparent); }
.gl-st { --st: var(--orca-muted-foreground); flex: none; width: 17px; height: 17px; border-radius: 5px; display: inline-flex; align-items: center; justify-content: center; font-size: 10.5px; font-weight: 600; line-height: 1; color: var(--st); background: color-mix(in srgb, var(--st) 17%, transparent); }
.gl-st-A, .gl-st-U { --st: #3fb27f; } .gl-st-M, .gl-st-T { --st: var(--warn-text); } .gl-st-D { --st: #ef6f6c; } .gl-st-R, .gl-st-C { --st: #4f8ff7; }
.gl-file-name { flex: 0 1 auto; min-width: 60px; overflow: hidden; text-overflow: ellipsis; color: var(--fg-strong); }
.gl-file-ext { color: var(--orca-muted-foreground); }
.gl-file-dir { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; color: var(--orca-muted-foreground); }
.gl-staged { flex: none; font-size: 10.5px; padding: 0 5px; border-radius: 4px; color: #3fb27f; border: 1px solid color-mix(in srgb, #3fb27f 50%, transparent); }
.gl-file-tools { flex: none; display: inline-flex; gap: 1px; opacity: .55; transition: opacity .12s ease; }
.gl-file:hover .gl-file-tools, .gl-file:focus-within .gl-file-tools { opacity: 1; }
.gl-file-tool.gl-btn-sm { width: 22px; height: 22px; }
.gl-x-count { flex: none; white-space: nowrap; }
.gl-x-total { flex: none; display: flex; gap: 7px; font-size: 12px; font-weight: 500; font-variant-numeric: tabular-nums; }
/* Fixed columns, so the numbers of all files line up. */
.gl-file-stat { flex: none; display: grid; grid-template-columns: repeat(2, minmax(34px, auto)); gap: 4px; text-align: right; font-size: 11.5px; font-variant-numeric: tabular-nums; }
.gl-add { color: #3fb27f; } .gl-del { color: #ef6f6c; }
.gl-diff { margin: 3px 0 8px 0; max-height: 360px; overflow: auto; border: 1px solid var(--orca-border); border-radius: 6px;
	background: var(--orca-background); font-family: var(--orca-font-mono); font-size: 11.5px; line-height: 1.5; }
.gl-diff-error { padding: 6px 8px; color: #ef6f6c; font-family: inherit; }
.gl-dl { display: flex; white-space: pre; min-width: max-content; }
.gl-dn { flex: none; width: 38px; padding-right: 6px; text-align: right; color: var(--orca-muted-foreground); opacity: .7; user-select: none; }
.gl-dt { flex: 1; padding-right: 10px; }
.gl-dl-add { background: color-mix(in srgb, #3fb27f 16%, transparent); }
.gl-dl-del { background: color-mix(in srgb, #ef6f6c 16%, transparent); }
.gl-dl-hunk { color: var(--orca-muted-foreground); background: color-mix(in srgb, var(--orca-primary) 8%, transparent); }

.gl-banner { display: flex; align-items: center; gap: 10px; padding: 7px 10px; border-bottom: 1px solid color-mix(in srgb, #ef6f6c 40%, var(--orca-border));
	background: color-mix(in srgb, #ef6f6c 12%, transparent); }
.gl-banner > span { flex: 1; }
.gl-banner[hidden] { display: none; }

.gl-dialog-text { color: var(--orca-muted-foreground); line-height: 1.45; }
.gl-field { display: flex; flex-direction: column; gap: 4px; color: var(--orca-muted-foreground); font-size: 12.5px; }
.gl-dialog-field { height: 30px; padding: 0 8px; border: 1px solid var(--orca-input); border-radius: 6px; background: var(--orca-background);
	color: var(--orca-foreground); font: inherit; cursor: pointer; }
.gl-dialog-field:focus-visible, .gl-input:focus-visible { outline: none; border-color: var(--orca-ring); box-shadow: 0 0 0 3px color-mix(in srgb, var(--orca-ring) 25%, transparent); }
.gl-cmd-wrap { display: flex; flex-direction: column; gap: 4px; }
.gl-cmd-label { font-size: 10.5px; font-weight: 600; letter-spacing: .07em; text-transform: uppercase; color: var(--orca-muted-foreground); }
.gl-cmd { display: block; padding: 7px 9px; border-radius: 6px; background: var(--orca-background); border: 1px solid var(--orca-border);
	font-family: var(--orca-font-mono); font-size: 11.5px; color: var(--orca-foreground); white-space: pre-wrap; overflow-wrap: anywhere; }
.gl-menu-danger { color: var(--danger); }
.gl-menu-danger:hover { background: color-mix(in srgb, var(--danger) 14%, transparent) !important; color: var(--danger) !important; }
.gl-link { background: none; border: 0; padding: 0; color: var(--orca-primary); cursor: pointer; font-family: var(--orca-font-mono); font-size: 11.5px; }
.gl-link:hover { text-decoration: underline; }

.gl-status { flex: none; display: flex; align-items: center; gap: 8px; padding: 3px 8px; color: var(--orca-muted-foreground); font-size: 11.5px; border-top: 1px solid var(--orca-border); }
.gl-status-text { flex: 1; min-width: 0; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.gl-status-text:has(> span) { display: flex; }
.gl-status-text > span { flex: none; }
.gl-status-text > span + span::before { content: '·'; margin: 0 5px; }
/* One line at any width: the branch name gives way first. */
.gl-status-text > .gl-status-branch { flex: 0 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; }
.gl-status-version { flex: none; white-space: nowrap; }
.gl-status-updated { transition: color .6s ease; }
.gl-status-updated.gl-flash { color: var(--orca-primary); transition: none; }
/* A thin bar under the toolbar while a refresh runs. */
.gl-loadbar { position: relative; flex: none; height: 2px; margin-top: -2px; overflow: hidden; pointer-events: none; }
.gl-loadbar[hidden] { display: none; }
.gl-loadbar::after { content: ''; position: absolute; top: 0; bottom: 0; width: 35%; background: var(--orca-primary); border-radius: 2px;
	animation: gl-load 0.9s ease-in-out infinite; }
@keyframes gl-load { from { left: -35%; } to { left: 100%; } }
@media (prefers-reduced-motion: reduce) { .gl-loadbar::after { animation: none; left: 0; width: 100%; opacity: .6; } }

.gl-menu { position: fixed; z-index: 20; min-width: 180px; padding: 4px; background: var(--orca-popover); color: var(--orca-popover-foreground);
	border: 1px solid var(--orca-border); border-radius: var(--orca-radius); box-shadow: 0 8px 24px rgba(0,0,0,.35); }
.gl-menu-item:disabled { opacity: .45; cursor: default; background: none !important; color: inherit !important; }
.gl-menu-note { float: right; margin-left: 12px; margin-top: 2px; }
.gl-menu-item { display: block; width: 100%; text-align: left; background: none; border: 0; padding: 6px 10px; border-radius: 5px; cursor: pointer; }
.gl-menu-item:hover { background: var(--orca-accent); color: var(--orca-accent-foreground); }
.gl-menu-choice { display: flex; align-items: center; gap: 8px; }
.gl-menu-check { flex: none; width: 13px; color: var(--orca-primary); }
.gl-menu-item:hover .gl-menu-check { color: inherit; }
.gl-pick-menu { max-width: min(420px, calc(100vw - 8px)); overflow-y: auto; overscroll-behavior: contain; }
.gl-pick-menu .gl-menu-item:focus { outline: none; background: var(--orca-accent); color: var(--orca-accent-foreground); }
.gl-pick-menu .gl-menu-item:focus .gl-menu-check { color: inherit; }
.gl-pick-label { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.gl-settings { box-sizing: border-box; width: min(346px, calc(100vw - 12px)); padding: 6px 12px 10px; overflow-y: auto; overscroll-behavior: contain; font-size: 12px; }
.gl-set-title { margin: 8px 0 2px; font-size: 11px; font-weight: 600; color: var(--orca-muted-foreground); }
.gl-set-title:not(:first-child) { margin-top: 10px; padding-top: 10px; border-top: 1px solid var(--orca-border); }
.gl-set-row { display: flex; align-items: center; justify-content: space-between; gap: 10px; min-height: 30px; }
.gl-set-pick { flex-wrap: wrap; row-gap: 4px; padding: 4px 0; }
.gl-chips { display: flex; flex-wrap: wrap; gap: 4px; }
.gl-chip { display: inline-flex; align-items: center; justify-content: center; height: 22px; padding: 0 8px; border: 1px solid var(--orca-border); border-radius: 11px; background: none; color: var(--orca-muted-foreground); font: inherit; font-size: 11.5px; cursor: pointer; }
.gl-chip:has(svg) { padding: 0 5px; }
.gl-chip:hover:not(:disabled) { color: var(--orca-foreground); background: var(--hover); }
.gl-chip[aria-checked="true"] { color: var(--orca-foreground); border-color: color-mix(in srgb, var(--orca-foreground) 45%, transparent); background: color-mix(in srgb, var(--orca-foreground) 12%, transparent); }
.gl-set-off { opacity: .45; } .gl-set-off .gl-chip { cursor: default; }
.gl-switch { position: relative; flex: none; width: 36px; height: 22px; padding: 0; border: 0; border-radius: 11px; background: color-mix(in srgb, var(--orca-foreground) 22%, transparent); cursor: pointer; transition: background-color .12s ease; }
.gl-switch::after { content: ''; position: absolute; top: 3px; left: 3px; width: 16px; height: 16px; border-radius: 50%; background: var(--orca-popover); transition: transform .12s ease; }
.gl-switch[aria-checked="true"] { background: var(--orca-foreground); } .gl-switch[aria-checked="true"]::after { transform: translateX(14px); }
.gl-menu-label { padding: 4px 10px; font-size: 11.5px; color: var(--orca-muted-foreground); }
.gl-menu-sep { height: 1px; margin: 4px 2px; background: var(--orca-border); }

.gl-backdrop { position: fixed; inset: 0; z-index: 30; display: flex; align-items: center; justify-content: center; background: rgba(0,0,0,.35); }
.gl-dialog { width: min(400px, calc(100vw - 24px)); display: flex; flex-direction: column; gap: 10px; padding: 16px; box-shadow: 0 18px 48px rgba(0,0,0,.45);
	background: var(--orca-popover); color: var(--orca-popover-foreground); border: 1px solid var(--orca-border); border-radius: var(--orca-radius); }
.gl-dialog-title { font-weight: 600; font-size: 13.5px; color: var(--fg-strong); }
.gl-dialog-sub { color: var(--orca-muted-foreground); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.gl-input { height: 30px; background: var(--orca-background); color: var(--orca-foreground); border: 1px solid var(--orca-input);
	border-radius: 6px; padding: 0 9px; font: inherit; }
.gl-dialog-actions { display: flex; justify-content: flex-end; gap: 6px; padding-top: 4px; }

.gl-toast { position: fixed; left: 50%; bottom: 30px; transform: translateX(-50%); z-index: 40; max-width: calc(100vw - 24px);
	padding: 6px 12px; border-radius: var(--orca-radius); background: var(--orca-popover); color: var(--orca-popover-foreground);
	border: 1px solid var(--orca-border); box-shadow: 0 6px 18px rgba(0,0,0,.3); white-space: pre-wrap; }
.gl-toast-error { border-color: var(--orca-destructive); }

/* Medium width: toolbar buttons become icon-only (their tooltips keep the names). */
@container (max-width: 1100px) { .gl-collapsible > span:not(.gl-count) { display: none; } .gl-collapsible.gl-btn-md { padding: 0 8px; } }
@container (max-width: 560px) { .gl-collapsible-late > span:not(.gl-count) { display: none; } .gl-collapsible-late.gl-btn-md { padding: 0 8px; } }
/* Pull / Push counts: a small badge that stays when the label is hidden. */
.gl-count { min-width: 16px; height: 16px; padding: 0 4px; border-radius: 8px; display: inline-flex; align-items: center; justify-content: center;
	font-size: 10.5px; font-weight: 600; line-height: 1; background: var(--orca-primary); color: var(--orca-primary-foreground, #fff); }
.gl-count:empty { display: none; }
/* Sidebars prioritise the description: hash first, then author, then date. All remain in commit details. */
@container (max-width: 900px) { .gl-row, .gl-colhead { grid-template-columns: auto minmax(0, 1fr) var(--ci, ) var(--w-author, 100px) var(--w-date, 70px); } .gl-cell-hash, .gl-grip-hash { display: none !important; } }
@container (max-width: 680px) { .gl-row, .gl-colhead { grid-template-columns: auto minmax(0, 1fr) var(--ci, ) var(--w-date, 68px); } .gl-cell-author, .gl-grip-author { display: none !important; } .gl-grip-date { grid-column: 3; } }
@container (max-width: 680px) { .gl-ci .gl-grip-date { grid-column: 4; } }
/* Labels shrink, remote ones first, so the message keeps about a third of the column. Short names stay whole. */
@container (max-width: 680px) { .gl-pill { flex: 0 1 auto; min-width: min(calc(var(--chars) * 1ch + 27px), 76px); max-width: 60%; }
	.gl-name-key { font-size: 0; } .gl-name-key:not(:has(+ .gl-name-key))::after { content: '…'; font-size: 11.5px; } .gl-name-more { display: none; }
	.gl-pill-remote { flex-shrink: 6; min-width: 44px; } .gl-pill-repeat, .gl-pill-short { flex: none; min-width: 0; } .gl-cell-msg > .gl-subject { flex: 1 1 0; min-width: 30%; } }
/* A remote label that repeats the local branch beside it becomes a titled icon; remote-only branches keep their name. */
@container (max-width: 900px) { .gl-pill-repeat .gl-pill-text { display: none; } .gl-pill-repeat:has(> .gl-ico) { gap: 0; padding: 0 5px; } }
@container (max-width: 340px) { .gl-status-text > .gl-status-updated, .gl-status-version { display: none; } }
@container (max-width: 440px) { .gl-status-count { display: none; } .gl-status-text > .gl-status-branch::before { display: none; } }
@container details (max-width: 400px) { .gl-x-count > span { display: none; } .gl-dir-files { margin-left: 8px; padding-left: 4px; } .gl-file { gap: 6px; } .gl-file-stat { grid-template-columns: repeat(2, minmax(28px, auto)); gap: 2px; } }
@container (max-width: 460px) { .gl-name-folder, .gl-name-words { display: none; } .gl-pill:has(.gl-name-key) { flex: none; min-width: 0; } }
@container details (max-width: 460px) { .gl-x-fhint { visibility: hidden; } }
@container (max-width: 420px) { .gl-row, .gl-colhead { grid-template-columns: auto minmax(0, 1fr) var(--ci, ); } .gl-cell-date, .gl-grip-date { display: none !important; } }
/* Open pull requests are outlined or tinted; merged ones keep the filled badge. */
.gl .gl-pr { --pr: var(--orca-muted-foreground); background: none !important; box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--pr) 55%, transparent); color: color-mix(in srgb, var(--pr) 30%, var(--fg-strong)); }
.gl .gl-pr-draft { color: var(--orca-muted-foreground); box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--pr) 30%, transparent); }
.gl .gl-pr-approved { --pr: #2ea043; background: color-mix(in srgb, var(--pr) 16%, transparent) !important; }
.gl .gl-pr-changes { --pr: #d29922; background: color-mix(in srgb, var(--pr) 16%, transparent) !important; }
.gl-pr-word { font-weight: 400; opacity: .85; }
.gl-pr-detail { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; font-size: 12.5px; }
.gl-pr-detail > * { min-width: 0; max-width: 100%; overflow-wrap: anywhere; } .gl-pr-detail > .gl-btn { flex: 0 1 auto; overflow: hidden; }
.gl-toolbar .gl-sync > .gl-prs-btn.gl-btn { width: auto; padding: 0 9px; gap: 5px; }
.gl-prs-btn > .gl-count { background: color-mix(in srgb, var(--orca-foreground) 16%, transparent); color: var(--fg-strong); }
.gl-prs-state { color: var(--orca-muted-foreground); }
.gl-prs-open { color: inherit; }
.gl-prs-approved { color: color-mix(in srgb, #2ea043 70%, var(--fg-strong)); }
.gl-prs-changes { color: color-mix(in srgb, #d29922 70%, var(--fg-strong)); }
.gl-prs-row { display: flex; align-items: center; gap: 2px; padding-right: 4px; } .gl-prs-row > .gl-run { flex: 1; min-width: 0; } .gl-prs-row > .gl-btn { flex: none; }
/* The branch gives way first, so where the pull request goes stays readable. */
.gl-run-main .gl-prs-sub { display: flex; gap: 4px; }
.gl-prs-sub > span { overflow: hidden; text-overflow: ellipsis; }
.gl-prs-by { flex: none; max-width: 50%; } .gl-prs-branch { flex: 0 1 auto; min-width: 0; } .gl-prs-base { flex: none; max-width: 40%; }
/* Beside a pull request, the cloud icon says nothing new: that branch is on the remote. */
@container (max-width: 680px) { .gl-row .gl-pr-word { display: none; } .gl-row .gl-pill-repeat:has(~ .gl-pr) { display: none; } }
`
