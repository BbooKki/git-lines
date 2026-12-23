// What to point out before a commit: secrets, keys and very large files. Pure and unit-tested.

export interface CommitRisk { path: string; reason: string }

export const BIG_FILE = 10 * 1024 * 1024

const SECRET_FILE = /^(\.env(\..+)?|\.netrc|id_(rsa|dsa|ecdsa|ed25519)|credentials\.json|service-?account.*\.json|key\.properties|.+\.(pem|key|p8|p12|pfx|jks|keystore))$/i
const TEMPLATE = /\.(example|sample|template|dist)$/i

export function isSecretFile(path: string): boolean {
	const name = path.slice(path.lastIndexOf('/') + 1)
	return SECRET_FILE.test(name) && !TEMPLATE.test(name)
}

const SECRET_TEXT: [RegExp, string][] = [
	[/-----BEGIN [A-Z ]*PRIVATE KEY-----/, 'contains a private key'],
	[/\bAKIA[0-9A-Z]{16}\b/, 'contains an AWS key'],
	[/\b(gh[pousr]_[A-Za-z0-9]{36}|github_pat_[A-Za-z0-9_]{60})/, 'contains a GitHub token'],
	[/\bglpat-[A-Za-z0-9_-]{20}/, 'contains a GitLab token'],
	[/\bsk-(ant-|proj-)?[A-Za-z0-9_-]{32}/, 'contains an API key'],
	[/\bxox[abprs]-[A-Za-z0-9-]{20}/, 'contains a Slack token'],
	[/\bnpm_[A-Za-z0-9]{36}/, 'contains an npm token']
]

export function secretInText(text: string): string | null {
	return SECRET_TEXT.find(([re]) => re.test(text))?.[1] ?? null
}

/** Added lines per file from `git diff -U0` with a/ and b/ prefixes. */
export function addedLines(diff: string): Map<string, string> {
	const out = new Map<string, string>()
	let path = ''
	let header = true
	for (const line of diff.split('\n')) {
		if (line.startsWith('diff --git ')) { header = true; path = '' }
		else if (line.startsWith('@@')) header = false
		else if (header && line.startsWith('+++ b/')) path = line.slice(6).replace(/\t$/, '')
		else if (!header && path && line.startsWith('+')) out.set(path, `${out.get(path) ?? ''}${line.slice(1)}\n`)
	}
	return out
}
