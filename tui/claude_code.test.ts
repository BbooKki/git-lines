import { execFileSync } from 'node:child_process'
import { test } from 'node:test'

test('the Claude Code plugin carries the same core files as src/core', () => {
	execFileSync(process.execPath, ['tools/claude-code.mjs', '--check'])
})
