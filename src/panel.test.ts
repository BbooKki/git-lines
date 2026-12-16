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
