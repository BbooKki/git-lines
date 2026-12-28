// Minimal Node.js globals/modules for type-checking tui/ without @types/node.
declare function setTimeout(fn: () => void, ms: number): unknown
declare function clearTimeout(id: unknown): void
declare function setInterval(fn: () => void, ms: number): { unref(): void }
declare function fetch(url: string, options?: { signal?: unknown }): Promise<{ ok: boolean; json(): Promise<unknown> }>
declare const AbortSignal: { timeout(ms: number): unknown }

interface Buffer extends Uint8Array {
	toString(encoding?: 'base64' | 'utf8' | 'ascii'): string
	subarray(begin?: number, end?: number): Buffer
	writeUInt32BE(value: number, offset: number): number
	readUInt32BE(offset: number): number
}
declare const Buffer: {
	alloc(size: number): Buffer
	from(data: Uint8Array | readonly number[] | string, encoding?: string): Buffer
	concat(list: readonly Uint8Array[]): Buffer
}

declare module 'node:zlib' {
	export function deflateSync(buf: Uint8Array): Buffer
	export function inflateSync(buf: Uint8Array): Buffer
}

declare const process: {
	argv: string[]
	execPath: string
	cwd(): string
	env: Record<string, string | undefined>
	platform: string
	exit(code?: number): never
	on(event: string, listener: (...args: unknown[]) => void): void
	stdin: {
		isTTY?: boolean
		setRawMode?(mode: boolean): void
		resume(): void
		pause(): void
		setEncoding(enc: string): void
		on(event: 'data', listener: (chunk: string) => void): void
		off(event: string, listener: (chunk: string) => void): void
	}
	stdout: {
		isTTY?: boolean
		columns?: number
		rows?: number
		write(chunk: string): boolean
		on(event: 'resize', listener: () => void): void
		off(event: 'resize', listener: () => void): void
	}
}

declare module 'node:test' {
	export function test(name: string, fn: () => void | Promise<void>): void
}

declare module 'node:assert/strict' {
	const assert: {
		equal(actual: unknown, expected: unknown, message?: string): void
		deepEqual(actual: unknown, expected: unknown, message?: string): void
		ok(value: unknown, message?: string): void
		match(value: string, regex: RegExp, message?: string): void
	}
	export default assert
}

declare module 'node:child_process' {
	interface ChildProcess { stdin: { end(data?: string): void } | null }
	export function execFile(
		file: string,
		args: readonly string[],
		options: { cwd?: string; timeout?: number; maxBuffer?: number; env?: Record<string, string | undefined> },
		callback: (error: Error | null, stdout: string, stderr: string) => void
	): ChildProcess
	export function execFileSync(
		file: string,
		args: readonly string[],
		options?: { cwd?: string; env?: Record<string, string | undefined> }
	): { toString(): string }
	export function spawn(file: string, args: readonly string[], options?: { env?: Record<string, string | undefined> }): {
		stdin: { write(data: string): void }
		stdout: { on(event: 'data', listener: (chunk: unknown) => void): void }
		kill(): void
	}
}

declare module 'node:fs' {
	interface FSWatcher { close(): void }
	const fs: {
		existsSync(path: string): boolean
		lstatSync(path: string, options: { throwIfNoEntry: false }): { size: number; isFile(): boolean } | undefined
		readFileSync(path: string, encoding: 'utf8'): string
		watch(path: string, options: { recursive?: boolean }, listener: (event: string, file: string | null) => void): FSWatcher
		mkdtempSync(prefix: string): string
		mkdirSync(path: string, options?: { recursive?: boolean }): void
		writeFileSync(path: string, data: string): void
		rmSync(path: string, options?: { recursive?: boolean; force?: boolean }): void
	}
	export type { FSWatcher }
	export default fs
}

declare module 'node:os' {
	const os: { tmpdir(): string; homedir(): string }
	export default os
}

declare module 'node:path' {
	const path: {
		resolve(...parts: string[]): string
		dirname(p: string): string
		join(...parts: string[]): string
	}
	export default path
}

declare class URL { constructor(url: string, base?: string) }
interface ImportMeta { url: string }

declare module 'node:url' {
	export function fileURLToPath(url: URL): string
}
