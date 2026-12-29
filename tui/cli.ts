#!/usr/bin/env node
// Git Lines TUI CLI entrypoint.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseCiPlace } from '../src/core/checks.ts'
import { loadRepo, repoRoot } from '../src/core/runner.ts'
import { setLightBackground, detectColorMode, fitLine } from './ansi.ts'
import { backgroundFromEnv, queryBackground } from './background.ts'
import { runTui } from './app.ts'
import { detectGraphMode, detectGraphTheme, detectHeadDot } from './image_graph.ts'
import { renderGraphView, renderHeaderBar, setGraphTheme } from './render.ts'
import { readSettings, settingsFile, withSaved } from './settings.ts'
import { findUpdate, updateCacheFile, updateCommand } from './update_check.ts'

const ownVersion = (): string => JSON.parse(fs.readFileSync(fileURLToPath(new URL('../package.json', import.meta.url)), 'utf8')).version

async function main(): Promise<void> {
	const args = process.argv.slice(2)
	if (args.includes('--help') || args.includes('-h')) {
		process.stdout.write(
			'Usage: git-lines [path] [--snapshot] [--no-remotes] [--graph=image|text] [--colors=NAME] [--head-dot=STYLE] [--ci=column|inline|off]\n\n' +
			'Options:\n' +
			'  --snapshot           Print one rendered graph frame and exit (non-interactive)\n' +
			'  --no-remotes         Start with remote branches hidden (press o to toggle)\n' +
			'  --graph=image|text   Force drawn lines or box-drawing characters (default: what the terminal can show)\n' +
			'  --colors=NAME        Graph colors: vivid (default), pastel, colorblind, midnight, tokyo,\n' +
			'                       charcoal, clear-glass, frosted-glass or mono (greys)\n' +
			'  --head-dot=STYLE     Current commit dot: diamond (default), glow, rim, bullseye or none\n' +
			'  --ci=column|inline|off  Where ✓ ✗ ● CI marks go (default column; also GIT_LINES_CI)\n' +
			'  Press s in the app to change these and have them remembered.\n' +
			'  -v, --version        Print the version\n' +
			'  -h, --help           Show this help\n'
		)
		return
	}

	if (args.includes('--version') || args.includes('-v')) {
		process.stdout.write(`${ownVersion()}\n`)
		return
	}

	const saved = readSettings(settingsFile())
	const env = withSaved(process.env, saved)
	const theme = detectGraphTheme(args, env)
	setGraphTheme(theme)
	const snapshot = args.includes('--snapshot')
	// Remote branches are shown by default, like the Orca panel.
	const remotes = args.includes('--no-remotes') ? false : args.includes('--remotes') || (saved.remotes ?? true)
	const targetArg = args.find((a) => !a.startsWith('-')) ?? process.cwd()
	const root = await repoRoot(path.resolve(targetArg))
	if (!root) {
		process.stdout.write(`git-lines: "${targetArg}" is not inside a Git repository.\n`)
		process.exit(1)
	}

	if (snapshot) {
		const width = Math.max(1, process.stdout.columns ?? 100)
		const mode = detectColorMode()
		const page = await loadRepo({ repo: root, branches: [], remotes, max: 40, skip: 0 })
		if ('error' in page) {
			process.stdout.write(`git-lines: ${page.error}\n`)
			process.exit(1)
		}
		const repoName = root.split('/').pop() || root
		if (process.stdin.isTTY && process.stdout.isTTY && mode !== 'none') {
			process.stdin.setRawMode?.(true)
			const found = await queryBackground()
			setLightBackground(found.tone === 'light', found.hex)
			process.stdin.setRawMode?.(false)
			process.stdin.pause()
		} else {
			setLightBackground(backgroundFromEnv() === 'light')
		}
		const header = renderHeaderBar({
			repoName,
			branch: page.head.branch,
			upstream: page.head.upstream,
			ahead: page.head.ahead,
			behind: page.head.behind,
			remotes,
			searchQuery: null,
			inProgress: page.inProgress,
			width,
			mode
		})
		const { lines, head } = renderGraphView(page, { width, selectedIndex: 0, mode, showRemotes: remotes, important: page.protected, headDot: detectHeadDot(args, env) })
		process.stdout.write(`${[header, head, ...lines.slice(0, 35)].map((l) => fitLine(l, width)).join('\n')}\n`)
		return
	}

	const command = updateCommand(fileURLToPath(import.meta.url), env)
	const update = command ? findUpdate(ownVersion(), command, updateCacheFile()) : undefined
	await runTui(root, detectGraphMode(args), { settingsFile: settingsFile(), theme, updateNotice: saved.updateNotice, remotes, headDot: detectHeadDot(args, env), ci: parseCiPlace(args.find((a) => a.startsWith('--ci='))?.slice(5) ?? env.GIT_LINES_CI), version: ownVersion(), update })
}

void main()
