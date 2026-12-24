// The few Node.js APIs the worker and its tests use, so type-checking needs no @types/node.
declare const process: { env: Record<string, string | undefined>; platform: string }

declare module 'node:child_process' {
	interface ChildProcess { stdin: { end(data?: string): void } | null }
	export function execFile(
		file: string,
		args: readonly string[],
		options: { cwd?: string; timeout?: number; maxBuffer?: number; env?: Record<string, string | undefined> },
		callback: (error: Error | null, stdout: string, stderr: string) => void
	): ChildProcess
	export function execFileSync(file: string, args: readonly string[], options?: { cwd?: string; env?: Record<string, string | undefined> }): { toString(): string }
}

declare module 'node:fs' {
	interface FSWatcher { close(): void }
	const fs: {
		existsSync(path: string): boolean
		lstatSync(path: string, options: { throwIfNoEntry: false }): { size: number; isFile(): boolean } | undefined
		rmSync(path: string): void
		chmodSync(path: string, mode: number): void
		watch(path: string, options: { recursive?: boolean }, listener: (event: string, file: string | null) => void): FSWatcher
		mkdtempSync(prefix: string): string
		readFileSync(path: string, encoding: 'utf8'): string
		realpathSync(path: string): string
		writeFileSync(path: string, data: string): void
		appendFileSync(path: string, data: string): void
	}
	export type { FSWatcher }
	export default fs
}

declare module 'node:path' {
	const path: {
		basename(p: string): string
		dirname(p: string): string
		join(...parts: string[]): string
		resolve(...parts: string[]): string
	}
	export default path
}

declare module 'node:os' {
	const os: { tmpdir(): string }
	export default os
}
