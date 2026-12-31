// Copies the shared core files the Claude Code plugin uses into claude-code/: a plugin can only read its own folder.
//   node tools/claude-code.mjs           copy
//   node tools/claude-code.mjs --check   fail when a copy differs from src/core/
//   node tools/claude-code.mjs --test    run the plugin's tests (claude plugin test)
// The tests are named *.spec.tsx because `orca plugin test .` runs every *.test.tsx in the repo and cannot load them.
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const to = path.join(root, 'claude-code/hooks/core')
const files = ['actions.ts', 'branches.ts', 'checks.ts', 'commit_check.ts', 'format.ts', 'git.ts', 'graph.ts', 'head_dot.ts', 'prs.ts', 'themes.ts']
const read = (file) => (fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null)
const stale = files.filter((f) => read(path.join(root, 'src/core', f)) !== read(path.join(to, f)))

if (process.argv.includes('--check')) {
	if (stale.length > 0) {
		console.error(`claude-code/hooks/core is out of date: ${stale.join(', ')}. Run: node tools/claude-code.mjs`)
		process.exit(1)
	}
} else if (process.argv.includes('--test')) {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'git-lines-claude-'))
	fs.cpSync(path.join(root, 'claude-code'), dir, { recursive: true })
	for (const f of fs.readdirSync(path.join(dir, 'tests'))) {
		fs.renameSync(path.join(dir, 'tests', f), path.join(dir, 'tests', f.replace('.spec.', '.test.')))
	}
	const { status } = spawnSync('claude', ['plugin', 'test', dir], { stdio: 'inherit' })
	fs.rmSync(dir, { recursive: true, force: true })
	process.exit(status ?? 1)
} else {
	fs.mkdirSync(to, { recursive: true })
	for (const f of stale) fs.copyFileSync(path.join(root, 'src/core', f), path.join(to, f))
	console.log(stale.length > 0 ? `Copied ${stale.join(', ')}` : 'Already up to date')
}
