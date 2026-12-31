import type { Repository } from '../types'

export type Folders = { list: (path: string) => Promise<readonly { name: string; kind: string }[]>; exists: (path: string) => Promise<boolean> }

export const MAX_KEPT = 20
const MAX_LOOKED = 200
const parentOf = (path: string) => path.slice(0, path.lastIndexOf('/'))
const nameOf = (path: string) => path.slice(path.lastIndexOf('/') + 1)

/**
 * The repositories to choose from: the ones shown before and those in the same folder as one of `open`. Claude has no list
 * of workspaces to ask for, as Orca does. The home folder is never looked through: it holds everything a person has.
 */
export async function findRepos(folders: Folders, open: readonly string[], shown: readonly string[], home: string | null): Promise<Repository[]> {
  // Only a main checkout has a folder named .git with a HEAD in it, so its extra worktrees are not listed.
  const isRepo = (path: string) => folders.exists(`${path}/.git/HEAD`).catch(() => false)
  const near = [...new Set(open.map(parentOf))].filter((p) => p !== '' && p !== home)
  const beside = (await Promise.all(near.map(async (parent) => {
    const entries = await folders.list(parent).catch(() => [])
    return entries.filter((x) => x.kind === 'dir' && !x.name.startsWith('.')).slice(0, MAX_LOOKED).map((x) => `${parent}/${x.name}`)
  }))).flat()
  const maybe = [...new Set([...shown, ...beside])].filter((p) => !open.includes(p))
  const are = await Promise.all(maybe.map(isRepo))
  const paths = [...new Set([...open, ...maybe.filter((_, i) => are[i])])]
  const count = (name: string) => paths.filter((p) => nameOf(p) === name).length
  return paths.map((path) => ({ path, label: count(nameOf(path)) > 1 ? `${nameOf(path)} (${nameOf(parentOf(path))})` : nameOf(path) }))
    .sort((a, b) => a.label.localeCompare(b.label))
}

/** The last ones shown, newest first. What is stored may come from another version. */
export const remember = (stored: unknown, repo: string): string[] =>
  [...new Set([repo, ...(Array.isArray(stored) ? stored.filter((x): x is string => typeof x === 'string') : [])])].slice(0, MAX_KEPT)
