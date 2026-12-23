// Builds the npm package (the terminal app only) into npm-dist/. Node refuses .ts files inside node_modules, so the types
// are stripped here; nothing is bundled or minified, and there are no dependencies.
//   node tools/npm.mjs && npm publish ./npm-dist
import fs from 'node:fs'
import path from 'node:path'
import { stripTypeScriptTypes } from 'node:module'
import { fileURLToPath } from 'node:url'

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const out = path.join(root, 'npm-dist')
const { version } = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'))
fs.rmSync(out, { recursive: true, force: true })

const done = new Set()
const queue = ['tui/cli.ts']
while (queue.length) {
	const file = queue.pop()
	if (done.has(file)) continue
	done.add(file)
	const code = stripTypeScriptTypes(fs.readFileSync(path.join(root, file), 'utf8'))
		.replace(/(from\s*|import\s*)'(\.[^']+)\.ts'/g, (_, lead, target) => {
			queue.push(path.join(path.dirname(file), `${target}.ts`))
			return `${lead}'${target}.js'`
		})
		.replace(/[ \t]+$/gm, '').replace(/\n{3,}/g, '\n\n')
	const to = path.join(out, file.replace(/\.ts$/, '.js'))
	fs.mkdirSync(path.dirname(to), { recursive: true })
	fs.writeFileSync(to, code, { mode: file === 'tui/cli.ts' ? 0o755 : 0o644 })
}

fs.copyFileSync(path.join(root, 'LICENSE'), path.join(out, 'LICENSE'))
fs.copyFileSync(path.join(root, 'tools/npm-readme.md'), path.join(out, 'README.md'))
fs.writeFileSync(path.join(out, 'package.json'), `${JSON.stringify({
	name: 'git-lines',
	version,
	description: 'See every git branch as a coloured line, and commit, pull and push from your terminal.',
	keywords: ['git', 'commit', 'branch', 'terminal', 'tui', 'cli'],
	license: 'MIT',
	repository: { type: 'git', url: 'git+https://github.com/BbooKki/git-lines.git' },
	homepage: 'https://github.com/BbooKki/git-lines#terminal-app',
	bugs: 'https://github.com/BbooKki/git-lines/issues',
	type: 'module',
	bin: { 'git-lines': 'tui/cli.js' },
	files: ['tui', 'src'],
	engines: { node: '>=20' }
}, null, 2)}\n`)

const text = [...done].map((f) => fs.readFileSync(path.join(out, f.replace(/\.ts$/, '.js')), 'utf8')).join('\n')
if (/\/(Users|home)\/[a-z]/i.test(text)) throw new Error('A path from this computer is in the package.')
console.log(`npm-dist: git-lines ${version}, ${done.size} files`)
