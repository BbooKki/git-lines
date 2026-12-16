// Panel styles. Colours come from Orca's theme variables so light and dark themes both work.
export const STYLES = `
* { box-sizing: border-box; }
html, body { margin: 0; height: 100%; background: var(--orca-background); color: var(--orca-foreground);
	font: 12.5px/1.4 var(--orca-font-sans); overflow: hidden; }
button { font: inherit; color: inherit; }
.gl { display: flex; flex-direction: column; height: 100vh; container-type: inline-size; }

.gl-toolbar { display: flex; align-items: center; gap: 6px; padding: 6px 8px; flex-wrap: wrap;
	border-bottom: 1px solid var(--orca-border); }
.gl-spacer { flex: 0; }
.gl-search { flex: 1 1 160px; min-width: 120px; background: var(--orca-background); color: var(--orca-foreground); border: 1px solid var(--orca-input);
	border-radius: calc(var(--orca-radius) - 2px); padding: 4px 8px; font: inherit; }
.gl-search:focus-visible { outline: 2px solid var(--orca-ring); outline-offset: 1px; }
.gl-group { display: flex; align-items: center; height: 22px; font-size: 11px; font-weight: 600; letter-spacing: .05em; text-transform: uppercase;
	color: var(--orca-muted-foreground); user-select: none; }
.gl-group .gl-cell-graph { height: 22px; }
.gl-badge { flex: none; display: inline-flex; align-items: center; height: 18px; padding: 0 6px; border-radius: 5px; font-size: 11px; font-weight: 700; line-height: 1;
	color: var(--orca-foreground); background: color-mix(in srgb, var(--orca-primary) 22%, transparent); }
.gl-select { background: var(--orca-card); color: var(--orca-foreground); border: 1px solid var(--orca-input);
	border-radius: calc(var(--orca-radius) - 2px); padding: 3px 6px; max-width: 220px; font: inherit; }
.gl-check { display: inline-flex; align-items: center; gap: 4px; color: var(--orca-muted-foreground); user-select: none; }
.gl-btn { background: var(--orca-secondary); color: var(--orca-secondary-foreground); border: 1px solid var(--orca-border);
	border-radius: calc(var(--orca-radius) - 2px); padding: 3px 9px; cursor: pointer; }
.gl-btn:hover { background: var(--orca-accent); color: var(--orca-accent-foreground); }
.gl-btn[disabled] { opacity: .6; cursor: default; }
.gl-primary { background: var(--orca-primary); color: var(--orca-primary-foreground); border-color: transparent; }
.gl-btn:focus-visible, .gl-select:focus-visible, .gl-input:focus-visible { outline: 2px solid var(--orca-ring); outline-offset: 1px; }

.gl-list { flex: 1; overflow: auto; outline: none; }
.gl-row { display: grid; grid-template-columns: auto minmax(0, 1fr) 110px 74px 62px; align-items: center;
	height: 26px; padding-right: 8px; cursor: default; white-space: nowrap; }
.gl-row:hover { background: color-mix(in srgb, var(--orca-accent) 55%, transparent); }
.gl-row-selected, .gl-row-selected:hover { background: var(--orca-accent); color: var(--orca-accent-foreground); }
.gl-cell-graph { display: flex; height: 26px; }
.gl-graph { display: block; }
.gl-cell-msg { display: flex; align-items: center; gap: 4px; min-width: 0; overflow: hidden; }
.gl-subject { overflow: hidden; text-overflow: ellipsis; }
.gl-row-merge .gl-subject { color: var(--orca-muted-foreground); }
.gl-row-uncommitted { background: color-mix(in srgb, #f0a33a 9%, transparent); box-shadow: inset 3px 0 0 #f0a33a; }
.gl-row-uncommitted .gl-subject { font-weight: 600; color: var(--orca-foreground); }
.gl-badge-wip { color: #1c1d26; background: #f0a33a; }
.gl-cell-author, .gl-cell-date, .gl-cell-hash { overflow: hidden; text-overflow: ellipsis; color: var(--orca-muted-foreground); padding-left: 8px; }
.gl-cell-hash { font-family: var(--orca-font-mono); font-size: 11.5px; }

.gl-pill { flex: none; display: inline-flex; align-items: center; justify-content: center; max-width: 220px;
	padding: 0 7px; height: 18px; line-height: 1; border-radius: 9px; font-size: 11px; border: 1px solid var(--lane); cursor: default; }
.gl-pill-text { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; padding-bottom: 1px; }
.gl-pill-head { background: color-mix(in srgb, var(--lane) 22%, transparent); }
.gl-pill-current { background: color-mix(in srgb, var(--lane) 30%, transparent); border: 1.5px solid var(--lane); color: var(--orca-foreground); font-weight: 700; gap: 5px; }
.gl-pill-current::before { content: ''; flex: none; width: 6px; height: 6px; border-radius: 50%; background: var(--lane); }
.gl-pill-remote { border-style: dashed; color: var(--orca-muted-foreground); }
.gl-pill-tag { border-color: var(--orca-border); color: var(--orca-muted-foreground); border-radius: 3px; }

.gl-more-row { display: flex; justify-content: center; padding: 10px; }
.gl-empty { padding: 24px 16px; color: var(--orca-muted-foreground); text-align: center; }

.gl-details { flex: 0 0 auto; max-height: 45%; overflow: auto; border-top: 1px solid var(--orca-border);
	background: var(--orca-card); color: var(--orca-card-foreground); padding: 8px 10px; }
.gl-d-head { display: flex; align-items: flex-start; gap: 8px; }
.gl-d-title { flex: 1; font-weight: 600; font-size: 13px; overflow-wrap: anywhere; }
.gl-close { padding: 0 6px; }
.gl-d-meta { color: var(--orca-muted-foreground); margin: 2px 0 6px; }
.gl-link { background: none; border: 0; padding: 0; color: var(--orca-primary); cursor: pointer; font-family: var(--orca-font-mono); font-size: 11.5px; }
.gl-d-body { white-space: pre-wrap; font: inherit; margin: 0 0 8px; color: var(--orca-foreground); }
.gl-d-sub { color: var(--orca-muted-foreground); margin: 4px 0; }
.gl-file { display: flex; align-items: center; gap: 6px; height: 22px; padding: 0 4px; border-radius: 4px; white-space: nowrap; }
.gl-file-link { cursor: pointer; }
.gl-file-link:hover { background: var(--orca-accent); color: var(--orca-accent-foreground); }
.gl-st { flex: none; width: 15px; text-align: center; font-family: var(--orca-font-mono); font-weight: 700; font-size: 11px; }
.gl-st-A, .gl-st-U { color: #3fb27f; } .gl-st-M, .gl-st-T { color: #f0a33a; } .gl-st-D { color: #ef6f6c; } .gl-st-R, .gl-st-C { color: #4f8ff7; }
.gl-file-name { flex: none; }
.gl-file-dir { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; color: var(--orca-muted-foreground); }
.gl-file-stat { flex: none; display: flex; gap: 6px; font-family: var(--orca-font-mono); font-size: 11px; }
.gl-add { color: #3fb27f; } .gl-del { color: #ef6f6c; }

.gl-status { flex: none; padding: 3px 8px; color: var(--orca-muted-foreground); font-size: 11px; border-top: 1px solid var(--orca-border); }

.gl-menu { position: fixed; z-index: 20; min-width: 180px; padding: 4px; background: var(--orca-popover); color: var(--orca-popover-foreground);
	border: 1px solid var(--orca-border); border-radius: var(--orca-radius); box-shadow: 0 8px 24px rgba(0,0,0,.35); }
.gl-menu-item { display: block; width: 100%; text-align: left; background: none; border: 0; padding: 5px 10px; border-radius: 4px; cursor: pointer; }
.gl-menu-item:hover { background: var(--orca-accent); color: var(--orca-accent-foreground); }
.gl-menu-sep { height: 1px; margin: 4px 2px; background: var(--orca-border); }

.gl-backdrop { position: fixed; inset: 0; z-index: 30; display: flex; align-items: center; justify-content: center; background: rgba(0,0,0,.35); }
.gl-dialog { width: min(380px, calc(100vw - 24px)); display: flex; flex-direction: column; gap: 8px; padding: 14px;
	background: var(--orca-popover); color: var(--orca-popover-foreground); border: 1px solid var(--orca-border); border-radius: var(--orca-radius); }
.gl-dialog-title { font-weight: 600; font-size: 14px; }
.gl-dialog-sub { color: var(--orca-muted-foreground); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.gl-input { background: var(--orca-background); color: var(--orca-foreground); border: 1px solid var(--orca-input);
	border-radius: calc(var(--orca-radius) - 2px); padding: 5px 8px; font: inherit; }
.gl-dialog-actions { display: flex; justify-content: flex-end; gap: 6px; }

.gl-toast { position: fixed; left: 50%; bottom: 30px; transform: translateX(-50%); z-index: 40; max-width: calc(100vw - 24px);
	padding: 6px 12px; border-radius: var(--orca-radius); background: var(--orca-popover); color: var(--orca-popover-foreground);
	border: 1px solid var(--orca-border); box-shadow: 0 6px 18px rgba(0,0,0,.3); white-space: pre-wrap; }
.gl-toast-error { border-color: var(--orca-destructive); }

/* Narrow sidebar: drop author, then hash. */
@container (max-width: 640px) { .gl-row { grid-template-columns: auto minmax(0, 1fr) 70px 62px; } .gl-cell-author { display: none; } }
@container (max-width: 460px) { .gl-row { grid-template-columns: auto minmax(0, 1fr) 64px; } .gl-cell-hash { display: none; } .gl-pill { max-width: 38%; } }
`
