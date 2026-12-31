import type { Act, Ask, Label, View } from '../types'
import { countFiles } from './changes'
import { commands, isDestructive, protectionProblem, validate, type Action } from './core/actions'
import type { Git } from './repo'
import { isGuarded, protectedPatterns } from './settings'

type Repo = Exclude<View, { error: string }>

export const RESET_MODES = { soft: 'Soft: keep all changes, staged', mixed: 'Mixed: keep all changes, unstaged', hard: 'Hard: throw away all changes' } as const

/** The matching action of the Git Lines panel, or null for the ones it builds elsewhere. */
function coreOf(a: Act): Action | null {
  switch (a.kind) {
    case 'checkoutRef': case 'createBranch': return null
    case 'createTag': return { ...a, name: a.name || 'NAME' }
    case 'renameBranch': return { kind: a.kind, from: a.from, to: a.to || 'NAME' }
    case 'stashBranch': return { kind: a.kind, ref: a.ref, name: a.name || 'NAME' }
    case 'deleteBranch': return { kind: a.kind, name: a.name, force: a.force }
    case 'deleteTag': return { kind: a.kind, name: a.name, remote: a.isRemoteToo ? a.remote : null }
    case 'reset': return { kind: a.kind, hash: a.hash, mode: a.mode }
    default: return a
  }
}

export function actCommands(a: Act): string[][] {
  if (a.kind === 'checkoutRef') return [a.isNew ? ['checkout', '-b', a.local, '--track', `refs/remotes/${a.ref}`] : ['checkout', a.local, '--']]
  if (a.kind === 'createBranch') return [a.checkout ? ['checkout', '-b', a.name || 'NAME', a.hash] : ['branch', a.name || 'NAME', a.hash]]
  const list = commands(coreOf(a) as Action)
  return a.kind === 'deleteBranch' && a.remote && a.isRemoteToo ? [...list, ...commands({ kind: 'deleteRemoteBranch', remote: a.remote, name: a.name })] : list
}

export const isActHarmful = (a: Act): boolean => {
  const core = coreOf(a)
  return core !== null && (isDestructive(core) || (a.kind === 'deleteBranch' && a.isRemoteToo))
}

const short = (ref: string) => (/^[0-9a-f]{40,64}$/.test(ref) ? ref.slice(0, 7) : ref)
const commits = (n: number) => `${n} ${n === 1 ? 'commit' : 'commits'}`

const TITLE: Record<Act['kind'], string> = {
  checkoutRef: 'Check out', checkoutCommit: 'Check out', createBranch: 'New branch', createTag: 'New tag', cherryPick: 'Cherry-pick', revert: 'Revert', reset: 'Reset',
  merge: 'Merge', rebase: 'Rebase', stash: 'Stash', clean: 'Clean', abort: 'Abort', renameBranch: 'Rename', deleteBranch: 'Delete branch', deleteRemoteBranch: 'Delete remote branch',
  push: 'Push', pushTag: 'Push tag', deleteTag: 'Delete tag', stashApply: 'Apply stash', stashPop: 'Pop stash', stashDrop: 'Drop stash', stashBranch: 'Branch from stash'
}
export const actTitle = (a: Act) => TITLE[a.kind]

/** The heading and the button of an action's dialog, in the words of the Git Lines panel. */
export function dialogWords(a: Act): { title: string; ok: string } {
  switch (a.kind) {
    case 'createBranch': return { title: 'Create branch', ok: 'Create' }
    case 'createTag': return { title: 'Create tag', ok: 'Create tag' }
    case 'renameBranch': return { title: 'Rename branch', ok: 'Rename' }
    case 'deleteBranch': case 'deleteRemoteBranch': case 'deleteTag': return { title: TITLE[a.kind], ok: 'Delete' }
    case 'clean': return { title: 'Clean untracked files', ok: 'Clean untracked files' }
    case 'abort': return { title: `Abort ${a.op}`, ok: 'Abort' }
    case 'stashApply': return { title: TITLE[a.kind], ok: 'Apply' }
    case 'stashPop': return { title: TITLE[a.kind], ok: 'Pop' }
    case 'stashDrop': return { title: TITLE[a.kind], ok: 'Drop' }
    case 'stashBranch': return { title: TITLE[a.kind], ok: 'Create' }
    default: return { title: TITLE[a.kind], ok: TITLE[a.kind] }
  }
}

export function explainAct(a: Act, v: Repo): { text: string; warnings: string[] } {
  const here = v.branch ?? 'the checked-out commit'
  const dirty = v.uncommitted > 0
  const guard = isGuarded(v.branch) && `${v.branch} is a protected branch.`
  const say = (text: string, ...warnings: (string | false)[]) => ({ text, warnings: warnings.filter((w) => w !== false) })
  switch (a.kind) {
    case 'checkoutRef': return a.isNew ? say(`Creates ${a.local} from ${a.ref} and switches to it.`) : say(`Switches to ${a.local}.`, a.ref !== a.local && `You already have a ${a.local}. It can be behind ${a.ref}: pull afterwards.`)
    case 'checkoutCommit': return say(`Switches to ${short(a.hash)} without a branch (detached HEAD).`, 'Commits made there are easy to lose: create a branch first to keep them.')
    case 'createBranch': return say(`Creates a branch at ${short(a.hash)}${a.checkout ? ' and switches to it' : ''}.`)
    case 'createTag': return say(`Creates a tag at ${short(a.hash)}. It stays on this computer until you push it.`)
    case 'cherryPick': return say(`Applies ${short(a.hash)} on top of ${here}.`, guard)
    case 'revert': return say(`Adds a new commit on ${here} that undoes ${short(a.hash)}.`, guard)
    case 'reset': return say(`Moves ${here} to ${short(a.hash)}.${a.dropped > 0 ? ` ${commits(a.dropped)} ${a.dropped === 1 ? 'leaves' : 'leave'} the branch.` : ''}`,
      a.mode === 'hard' && dirty && `The uncommitted changes in ${countFiles(v.uncommitted)} are lost, and this cannot be undone.`,
      a.dropped > 0 && v.upstream !== null && a.dropped > v.ahead && `${commits(a.dropped - v.ahead)} of them ${a.dropped - v.ahead === 1 ? 'is' : 'are'} already pushed. Use Revert if others work on ${here}.`, guard)
    case 'merge': return say(`Merges ${short(a.ref)} into ${here}.`, guard)
    case 'rebase': return say(`Replays the commits of ${here} on top of ${short(a.ref)}.`, 'Rewrites history: avoid it on branches others work on.', guard)
    case 'stash': return say(`Puts away your changes in ${countFiles(a.untracked ? v.uncommitted : v.uncommitted - v.untracked)} and cleans the folder. Pop the stash to get them back.`, !a.untracked && v.untracked > 0 && `${countFiles(v.untracked)} git does not know yet ${v.untracked === 1 ? 'stays' : 'stay'} where ${v.untracked === 1 ? 'it is' : 'they are'}.`)
    case 'clean': return say(`Deletes ${countFiles(v.untracked)} git does not know yet. Ignored files are kept. This cannot be undone.`)
    case 'abort': return say(`Stops the ${a.op} and returns ${here} to how it was before it started.`, 'Conflicts you already resolved are lost.')
    case 'renameBranch': return say(`Renames ${a.from} on this computer. Its remote branch keeps its name.`)
    case 'deleteBranch': return say(`Deletes the branch ${a.name} on this computer.`, a.force && `Commits only on ${a.name} are lost.`, a.isRemoteToo && `Also deletes ${a.remote}/${a.name} for everyone.`)
    case 'deleteRemoteBranch': return say(`Deletes ${a.name} on ${a.remote} for everyone. Branches on this computer are kept.`)
    case 'push': return say(`Pushes ${a.branch} to ${a.remote}/${a.branch}.`, isGuarded(a.branch) && `${a.branch} is a protected branch: check that a direct push is wanted.`)
    case 'pushTag': return say(`Pushes the tag ${a.name} to ${a.remote}.`)
    case 'deleteTag': return say(`Deletes the tag ${a.name}${a.isRemoteToo ? ` here and on ${a.remote}, for everyone` : ' on this computer'}.`)
    case 'stashApply': return say(`Brings back the changes of ${a.ref} and keeps it in the list.`)
    case 'stashPop': return say(`Brings back the changes of ${a.ref} and removes it from the list.`)
    case 'stashDrop': return say(`Deletes ${a.ref}. This cannot be undone.`)
    case 'stashBranch': return say(`Creates a branch where ${a.ref} was made, switches to it and brings the changes back.`)
  }
}

/** The name still to be typed, or null when the action needs none. */
export const nameOf = (a: Act): string | null => a.kind === 'createBranch' || a.kind === 'createTag' || a.kind === 'stashBranch' ? a.name : a.kind === 'renameBranch' ? a.to : null
export const withName = (a: Act, name: string): Act => a.kind === 'renameBranch' ? { ...a, to: name } : a.kind === 'createBranch' || a.kind === 'createTag' || a.kind === 'stashBranch' ? { ...a, name } : a

/** What is wrong with the typed name, or null. */
export async function nameProblem(git: Git, repo: string, a: Act): Promise<string | null> {
  const name = nameOf(a)
  if (name === null) return null
  if (!name) return 'Type a name first.'
  const isTag = a.kind === 'createTag'
  const isValid = !name.startsWith('-') && (await git(isTag ? ['check-ref-format', `refs/tags/${name}`] : ['check-ref-format', '--branch', name], repo)).ok
  if (!isValid) return `"${name}" is not a valid ${isTag ? 'tag' : 'branch'} name.`
  if (a.kind === 'renameBranch' && name === a.from) return 'That is its name already.'
  const isTaken = (await git(['show-ref', '--verify', '-q', `refs/${isTag ? 'tags' : 'heads'}/${name}`], repo)).ok
  return isTaken ? `There is already a ${isTag ? 'tag' : 'branch'} called ${name}.` : null
}

/** Why the action must not run (any more), or null. */
export async function actRefusal(git: Git, repo: string, a: Act): Promise<string | null> {
  const core = coreOf(a)
  const problem = core && (validate(core) ?? protectionProblem(core, protectedPatterns()))
  if (problem) return problem
  if (a.kind === 'deleteBranch' && a.isRemoteToo && isGuarded(a.name)) return `${a.name} is a protected branch.`
  // stash@{0} is only a place in the list: a newer stash moves all of them.
  if ('stash' in a && (await git(['rev-parse', '-q', '--verify', a.ref], repo)).out.trim() !== a.stash) return `${a.ref} is another stash now. Nothing was run: open it again.`
  return null
}

export function actDone(a: Act): string {
  switch (a.kind) {
    case 'checkoutRef': return `Checked out ${a.local}.`
    case 'checkoutCommit': return `Checked out ${short(a.hash)} (detached HEAD).`
    case 'createBranch': return `Created ${a.name}${a.checkout ? ' and checked it out' : ''}.`
    case 'createTag': return `Created the tag ${a.name}.`
    case 'cherryPick': return `Cherry-picked ${short(a.hash)}.`
    case 'revert': return `Reverted ${short(a.hash)}.`
    case 'reset': return `Reset to ${short(a.hash)} (${a.mode}).`
    case 'merge': return `Merged ${short(a.ref)}.`
    case 'rebase': return `Rebased onto ${short(a.ref)}.`
    case 'stash': return 'Stashed your changes.'
    case 'clean': return 'Deleted the files git did not know.'
    case 'abort': return `Aborted the ${a.op}.`
    case 'renameBranch': return `Renamed ${a.from} to ${a.to}.`
    case 'deleteBranch': return `Deleted ${a.name}${a.isRemoteToo ? ` here and on ${a.remote}` : ''}.`
    case 'deleteRemoteBranch': return `Deleted ${a.name} on ${a.remote}.`
    case 'push': return `Pushed ${a.branch} to ${a.remote}/${a.branch}.`
    case 'pushTag': return `Pushed ${a.name} to ${a.remote}.`
    case 'deleteTag': return `Deleted the tag ${a.name}${a.isRemoteToo ? ` here and on ${a.remote}` : ''}.`
    case 'stashApply': return `Applied ${a.ref}.`
    case 'stashPop': return `Popped ${a.ref}.`
    case 'stashDrop': return `Dropped ${a.ref}.`
    case 'stashBranch': return `Created ${a.name} from ${a.ref}.`
  }
}

/** Tells two questions apart, whatever was typed or ticked in them. */
export const targetOf = (a: Act): string => [a.kind, 'ref' in a ? a.ref : a.kind === 'renameBranch' ? a.from : 'branch' in a ? a.branch : nameOf(a) === null && 'name' in a ? a.name : '', a.kind === 'pushTag' ? a.remote : ''].join(' ')

export type Offer = { label: string; act: Act }

/** What can be done with a commit and the branches and tags on it: one group per name, the commit itself last. */
export function offers(commit: { hash: string; parents: string[] }, labels: readonly Label[], v: Repo): { name: string; list: Offer[] }[] {
  const { hash } = commit
  const isMerge = commit.parents.length > 1
  const isHead = hash === v.head
  const free = (name: string) => !isGuarded(name)
  const split = (name: string) => { const remote = v.remotes.find((r) => name.startsWith(`${r}/`)); return remote ? { remote, branch: name.slice(remote.length + 1) } : null }
  const joins = (ref: string): Offer[] => isHead || !v.branch ? [] : [{ label: 'Merge', act: { kind: 'merge', ref, noFastForward: false } }, { label: 'Rebase onto', act: { kind: 'rebase', ref } }]
  const groups = labels.map((l): { name: string; list: Offer[] } => {
    const remote = v.remotes[0]
    if (l.kind === 'tag') return { name: `#${l.name}`, list: [
      ...v.remotes.map((r): Offer => ({ label: `Push to ${r}`, act: { kind: 'pushTag', remote: r, name: l.name } })),
      { label: 'Delete', act: { kind: 'deleteTag', name: l.name, remote: remote ?? null, isRemoteToo: false } }
    ] }
    if (l.kind === 'remote') {
      const at = split(l.name)
      return { name: l.name, list: !at ? [] : [
        { label: 'Check out', act: { kind: 'checkoutRef', ref: l.name, local: at.branch, isNew: true } }, ...joins(l.name),
        ...(free(at.branch) ? [{ label: 'Delete', act: { kind: 'deleteRemoteBranch', remote: at.remote, name: at.branch } } as Offer] : [])
      ] }
    }
    const isCurrent = l.kind === 'current'
    return { name: l.name, list: [
      ...(isCurrent ? [] : [{ label: 'Check out', act: { kind: 'checkoutRef', ref: l.name, local: l.name, isNew: false } } as Offer, ...joins(l.name)]),
      ...(isCurrent || !remote ? [] : [{ label: 'Push', act: { kind: 'push', remote, branch: l.name, setUpstream: true, force: false } } as Offer]),
      ...(free(l.name) ? [{ label: 'Rename', act: { kind: 'renameBranch', from: l.name, to: l.name } } as Offer] : []),
      ...(free(l.name) && !isCurrent ? [{ label: 'Delete', act: { kind: 'deleteBranch', name: l.name, force: false, remote: remote ?? null, isRemoteToo: false } } as Offer] : [])
    ] }
  }).filter((g) => g.list.length > 0)
  const hasBranch = labels.some((l) => l.kind === 'branch' || l.kind === 'remote')
  return [...groups, { name: hash.slice(0, 7), list: [
    { label: 'New branch', act: { kind: 'createBranch', name: '', hash, checkout: true } },
    { label: 'New tag', act: { kind: 'createTag', name: '', hash, message: '' } },
    ...(hasBranch ? [] : joins(hash)),
    ...(isHead ? [] : [{ label: 'Check out', act: { kind: 'checkoutCommit', hash } } as Offer, { label: 'Cherry-pick', act: { kind: 'cherryPick', hash, merge: isMerge } } as Offer]),
    { label: 'Revert', act: { kind: 'revert', hash, merge: isMerge } },
    { label: 'Reset', act: { kind: 'reset', hash, mode: 'mixed', dropped: 0 } }
  ] }]
}

/** The same, for the desktop's card: one way to check out, which goes to the commit's branch if it has one. The rest is in the menu. */
export function cardOffers(groups: ReturnType<typeof offers>, current: string | null): { branch: Act | null; main: { name: string; list: Offer[] } } {
  const own = groups[groups.length - 1] as { name: string; list: Offer[] }
  const ways = groups.slice(0, -1).flatMap((g) => g.list.map((o) => o.act)).filter((a) => a.kind === 'checkoutRef' && a.local !== current)
  const branch = ways.find((a) => a.kind === 'checkoutRef' && !a.isNew) ?? ways[0] ?? null
  return { branch, main: { name: own.name, list: own.list.filter((o) => o.act.kind !== 'merge' && o.act.kind !== 'rebase' && !(o.act.kind === 'checkoutCommit' && branch)) } }
}

export type MenuEntry = { label: string; isHarmful?: boolean; isLocked?: boolean; does: { act: Act } | { copy: string } | { only: string } } | null

/** The right-click menu of the Git Lines panel, for a commit and all its labels. Null is a line between groups. */
export function menuOf(commit: { hash: string; subject: string; parents: string[] }, labels: readonly Label[], v: Repo): MenuEntry[] {
  const { hash } = commit
  const isHead = hash === v.head
  const isMerge = commit.parents.length > 1
  const here = v.branch ?? 'HEAD'
  const act = (label: string, a: Act, more: { isHarmful?: boolean; isLocked?: boolean } = {}): MenuEntry => ({ label, does: { act: a }, ...more })
  const split = (name: string) => { const remote = v.remotes.find((r) => name.startsWith(`${r}/`)); return remote ? { remote, branch: name.slice(remote.length + 1) } : null }
  const branches = labels.filter((l) => l.kind === 'branch' || (l.kind === 'remote' && split(l.name)))
  const target = branches[0]?.name ?? hash
  const out: MenuEntry[] = [
    ...branches.map((l) => { const at = l.kind === 'remote' ? split(l.name) : null; return act(`Check out ${l.name}`, { kind: 'checkoutRef', ref: l.name, local: at?.branch ?? l.name, isNew: at !== null }) }),
    ...(isHead ? [] : [act('Check out this commit (detached)…', { kind: 'checkoutCommit', hash })]),
    null,
    act('Create branch here…', { kind: 'createBranch', name: '', hash, checkout: true }),
    act('Create tag here…', { kind: 'createTag', name: '', hash, message: '' }),
    null,
    ...(isHead ? [] : [
      act(`Merge ${short(target)} into ${here}…`, { kind: 'merge', ref: target, noFastForward: false }),
      act(`Rebase ${here} onto ${short(target)}…`, { kind: 'rebase', ref: target }),
      act('Cherry-pick…', { kind: 'cherryPick', hash, merge: isMerge })
    ]),
    act('Revert…', { kind: 'revert', hash, merge: isMerge }),
    act(`Reset ${here} to here…`, { kind: 'reset', hash, mode: 'mixed', dropped: 0 }, { isHarmful: true }),
    null,
    { label: 'Copy commit hash', does: { copy: hash } },
    { label: 'Copy subject', does: { copy: commit.subject } },
    ...labels.flatMap((l): MenuEntry[] => [{ label: `Copy name "${l.name}"`, does: { copy: l.name } }, ...(l.kind === 'tag' ? [] : [{ label: `Show ${l.name} only`, does: { only: l.name } }])])
  ]
  for (const l of labels) {
    const remote = v.remotes[0]
    if (l.kind === 'tag') out.push(null, ...v.remotes.map((r) => act(`Push tag ${l.name} to ${r}…`, { kind: 'pushTag', remote: r, name: l.name })),
      act(`Delete tag ${l.name}…`, { kind: 'deleteTag', name: l.name, remote: remote ?? null, isRemoteToo: false }, { isHarmful: true }))
    else if (l.kind === 'remote') {
      const at = split(l.name)
      if (at) out.push(null, act(`Delete ${at.branch} on ${at.remote}…`, { kind: 'deleteRemoteBranch', remote: at.remote, name: at.branch }, { isHarmful: true, isLocked: isGuarded(at.branch) }))
    } else out.push(null,
      ...(remote ? [act(`Push ${l.name}…`, { kind: 'push', remote, branch: l.name, setUpstream: true, force: false })] : []),
      act(`Rename ${l.name}…`, { kind: 'renameBranch', from: l.name, to: l.name }, { isLocked: isGuarded(l.name) }),
      act(`Delete ${l.name}…`, { kind: 'deleteBranch', name: l.name, force: false, remote: remote ?? null, isRemoteToo: false }, { isHarmful: true, isLocked: l.kind === 'current' || isGuarded(l.name) }))
  }
  return out.filter((x, i) => x !== null || (i > 0 && out[i - 1] !== null && i < out.length - 1))
}

export const stashOffers = (s: Repo['stashes'][number]): Offer[] => [
  { label: 'Apply', act: { kind: 'stashApply', ref: s.ref, stash: s.hash, index: false } },
  { label: 'Pop', act: { kind: 'stashPop', ref: s.ref, stash: s.hash } },
  { label: 'New branch', act: { kind: 'stashBranch', ref: s.ref, stash: s.hash, name: '' } },
  { label: 'Drop', act: { kind: 'stashDrop', ref: s.ref, stash: s.hash } }
]

/** Facts only the repository knows, read when the question opens. */
export async function prepareAct(git: Git, repo: string, a: Act): Promise<Act> {
  if (a.kind === 'reset') return { ...a, dropped: Number((await git(['rev-list', '--count', `${a.hash}..HEAD`, '--'], repo)).out.trim()) || 0 }
  if (a.kind === 'checkoutRef' && a.isNew) return { ...a, isNew: !(await git(['show-ref', '--verify', '-q', `refs/heads/${a.local}`], repo)).ok }
  if (a.kind === 'push') return { ...a, setUpstream: !(await git(['rev-parse', '-q', '--verify', `${a.branch}@{upstream}`], repo)).ok }
  if ((a.kind === 'deleteBranch' && a.remote) && !(await git(['show-ref', '--verify', '-q', `refs/remotes/${a.remote}/${a.name}`], repo)).ok) return { ...a, remote: null }
  return a
}

/** Files must still be as they were when the question opened. */
export const losesFiles = (a: Ask): boolean => a.kind === 'act' && (a.act.kind === 'clean' || (a.act.kind === 'reset' && a.act.mode === 'hard'))
