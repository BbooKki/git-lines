import { assert, test } from 'orca/testing'
import fs from 'node:fs'
import path from 'node:path'

function resolveLocal(fromFile: string, spec: string): string | null {
	if (!spec.startsWith('.')) return null
	const base = path.resolve(path.dirname(fromFile), spec)
	for (const candidate of [base, `${base}.ts`, `${base}.tsx`, path.join(base, 'index.ts')]) {
		if (fs.existsSync(candidate)) return candidate
	}
	return null
}

function collectImports(source: string): string[] {
	const specs: string[] = []
	const re = /^\s*(?:import|export)\s+(?:[^'"]*?\s+from\s+)?['"]([^'"]+)['"]/gm
	for (const m of source.matchAll(re)) specs.push(m[1])
	return specs
}

test('panel import graph never reaches node: modules or core/runner', () => {
	const entry = path.resolve('src/panel.ts')
	const seen = new Set<string>()
	const queue = [entry]
	const forbidden: string[] = []

	while (queue.length > 0) {
		const file = queue.pop()!
		if (seen.has(file)) continue
		seen.add(file)
		const src = fs.readFileSync(file, 'utf8')
		for (const spec of collectImports(src)) {
			if (spec.startsWith('node:')) {
				forbidden.push(`${path.basename(file)} -> ${spec}`)
				continue
			}
			const resolved = resolveLocal(file, spec)
			if (!resolved) continue
			if (resolved.replace(/\\/g, '/').endsWith('/core/runner.ts')) {
				forbidden.push(`${path.basename(file)} -> ${spec}`)
				continue
			}
			queue.push(resolved)
		}
	}

	assert.deepEqual(forbidden, [])
	assert.ok(seen.size >= 5, 'expected to walk panel.ts and its local dependencies')
})

test('the panel imports JSON with a type, or the browser refuses it and the panel stays blank', () => {
	const lines = fs.readFileSync('src/panel.ts', 'utf8').split('\n').filter((l) => /^import .*\.json'/.test(l))
	assert.ok(lines.length > 0)
	for (const line of lines) assert.match(line, /^import \w+ from .* with \{ type: 'json' \}/)
})

test('the settings menu only offers settings and values that Orca knows', () => {
	const src = fs.readFileSync('src/panel.ts', 'utf8')
	const menu = src.slice(src.indexOf('const SETTINGS:'), src.indexOf('async function changeSetting'))
	const known = new Map(JSON.parse(fs.readFileSync('orca-plugin.json', 'utf8')).contributes.settings.map((s: { key: string; enum?: string[] }) => [s.key, s.enum]))
	const rows = [...menu.matchAll(/key: '(\w+)'(.*)/g)]
	assert.ok(rows.length >= 9)
	for (const [, key, rest] of rows) {
		assert.ok(known.has(key), key)
		const list = /named\(\[([^\]]*)\]\)/.exec(rest)
		if (list) assert.deepEqual(list[1].split(',').map((v) => v.trim().replace(/'/g, '')), known.get(key), key)
	}
})

test('a settings row is not a label, so clicking its text or empty space changes nothing', () => {
	const src = fs.readFileSync('src/panel.ts', 'utf8')
	const row = src.slice(src.indexOf('function settingRow'), src.indexOf('function fillSettings'))
	assert.equal(row.match(/class: ['`]gl-set-row/g)?.length, 2)
	assert.ok(!row.includes("h('label'"))
})
