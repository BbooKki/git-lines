import { run } from '../src/core/runner.ts'

/** Asks the terminal itself to copy (OSC 52): works over SSH, but a terminal may ignore it. */
export const osc52 = (text: string): string => `\x1b]52;c;${Buffer.from(text, 'utf8').toString('base64')}\x07`

/** Copies `text`. `sure` is false when only the terminal could be asked, which never says whether it did. */
export async function copyText(text: string, write: (s: string) => void, env: Record<string, string | undefined> = process.env, platform = process.platform): Promise<{ sure: boolean }> {
	const tool = env.SSH_CONNECTION ? null : platform === 'darwin' ? 'pbcopy' : platform === 'win32' ? 'clip' : null
	if (tool && (await run(tool, [], undefined, text, 3000)).ok) return { sure: true }
	write(osc52(text))
	return { sure: false }
}
