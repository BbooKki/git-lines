import { actCommands, actDone, actRefusal, explainAct, losesFiles } from './acts'
import type { Ask, View } from '../types'
import { countFiles, discardArgs, explainDiscard, explainDiscardAll, fingerprint, commitProblem, inProgress } from './changes'
import { commands, firstPullMode, protectionProblem, quickPull, quickPush, validate, type Action } from './core/actions'
import { UNCOMMITTED } from './core/git'
import { loadDetails } from './details'
import type { Git } from './repo'
import { isGuarded, protectedPatterns } from './settings'

type Repo = Exclude<View, { error: string }>

export const PULL_MODES = {
  'ff-only': 'Fast-forward only (safest: stops if histories differ)',
  merge: 'Merge (adds a merge commit if needed)',
  rebase: 'Rebase (replays your commits on top)'
} as const

const MAX_RISKS = 8
const commits = (n: number) => `${n} ${n === 1 ? 'commit' : 'commits'}`
const remoteOf = (v: Repo) => v.remotes.find((r) => v.upstream?.startsWith(`${r}/`)) ?? v.remotes[0]

/** What a press on Pull or Push proposes, or why it can't. */
export function propose(kind: 'pull' | 'push', v: Repo): Ask | string {
  const remote = remoteOf(v)
  if (!v.branch) return `Check out a branch to ${kind}.`
  if (!remote) return 'This repository has no remote.'
  if (kind === 'pull') return v.upstream ? { kind, repo: v.repo, branch: v.branch, mode: firstPullMode(v) } : `${v.branch} has no upstream yet: push it first.`
  return { kind, repo: v.repo, branch: v.branch, remote, setUpstream: v.upstream !== `${remote}/${v.branch}`, force: false, seenOn: v.seenOn }
}

type Remote = Extract<Ask, { kind: 'pull' | 'push' }>
const actionOf = (a: Remote): Action => a.kind === 'pull' ? { kind: 'pull', mode: a.mode }
  : { kind: 'push', remote: a.remote, branch: a.branch ?? '', setUpstream: a.setUpstream, force: a.force, ...(a.force && a.seenOn ? { seen: a.seenOn[a.remote] ?? '' } : {}) }

/** The git argument lists a yes runs, in order. The question shows these same lists. */
export function commandsOf(a: Ask): string[][] {
  switch (a.kind) {
    case 'act': return actCommands(a.act)
    case 'discard': return [discardArgs(a)]
    case 'discardAll': return [...(a.tracked > 0 ? [['reset', '--hard', 'HEAD']] : []), ...(a.clean ? [['clean', '-fd']] : [])]
    case 'commit': return [...(a.all ? [['add', '-A']] : []), ['commit', '-m', a.message.trim()]]
    default: return commands(actionOf(a))
  }
}

/** Whether a pull or push may run without a question: only what cannot go wrong, by Orca's rules. */
export const isSafe = (a: Ask, v: Repo): boolean => a.kind === 'pull' ? quickPull(v) !== null : a.kind === 'push' ? quickPush(v, protectedPatterns()) !== null : false

/** What will happen in words, then anything worth knowing first. */
export function explain(a: Ask, v: Repo): { text: string; warnings: string[] } {
  if (a.kind === 'act') return explainAct(a.act, v)
  if (a.kind === 'discard') return { text: explainDiscard(a), warnings: [] }
  if (a.kind === 'discardAll') return { text: explainDiscardAll(a), warnings: [] }
  if (a.kind === 'commit') {
    const shown = a.risks.slice(0, MAX_RISKS).map((r) => `${r.path} ${r.reason}`)
    return { text: `Nothing is committed yet. Look at ${a.risks.length === 1 ? 'this' : 'these'} first:`, warnings: [...shown, ...(a.risks.length > MAX_RISKS ? [`${a.risks.length - MAX_RISKS} more`] : [])] }
  }
  if (a.kind === 'pull') {
    const warnings = [
      a.mode === 'ff-only' && v.ahead > 0 && v.behind > 0 && `${a.branch} has ${commits(v.ahead)} of its own, so a fast-forward will stop. Choose Merge or Rebase.`,
      a.mode === 'rebase' && v.ahead > 0 && `Rewrites your ${commits(v.ahead)} that ${v.ahead === 1 ? 'is' : 'are'} not pushed yet.`
    ]
    return { text: `Brings ${v.behind > 0 ? commits(v.behind) : 'any new commits'} from ${v.upstream} into ${a.branch}.`, warnings: warnings.filter((w) => w !== false) }
  }
  const target = `${a.remote}/${a.branch}`
  const isSame = v.upstream === target
  const warnings = [
    isGuarded(a.branch) && `${a.branch} is a protected branch: check that a direct push is wanted.`,
    isSame && v.behind > 0 && !a.force && `${target} has ${commits(v.behind)} you don't have, so the push will be refused. Pull first.`,
    a.force && `Replaces ${target}. ${isSame && v.behind > 0 ? `Its ${commits(v.behind)} that you don't have will be gone from the branch.` : 'Commits only there will be gone from the branch.'}`
  ]
  return { text: isSame ? `Pushes ${v.ahead > 0 ? commits(v.ahead) : 'nothing new'} to ${target}.` : `Pushes ${a.branch} to ${target}.`, warnings: warnings.filter((w) => w !== false) }
}

const quote = (arg: string) => (/^[\w@%+=:,./-]+$/.test(arg) ? arg : `'${arg.replace(/'/g, `'\\''`)}'`)

/** The confirmed command for a shell, aimed at the repository wherever the session is. */
export const shellCommand = (a: Ask): string => commandsOf(a).map((args) => ['git', '-C', a.repo, ...args].map(quote).join(' ')).join(' && ')

/** The same as the person would type it in the repository, with short hashes. */
export const shownCommand = (a: Ask): string => commandsOf(a).map((args) => ['git', ...args].map((x) => quote(/^[0-9a-f]{40,64}$/.test(x) ? x.slice(0, 7) : x.replace(/^(--force-with-lease=.*:[0-9a-f]{7})[0-9a-f]+$/, '$1'))).join(' ')).join(' && ')

/** Why the confirmed action must not run (any more), or null. */
export async function refusal(git: Git, a: Ask): Promise<string | null> {
  if (a.kind === 'pull' || a.kind === 'push') {
    const problem = validate(actionOf(a)) ?? protectionProblem(actionOf(a), protectedPatterns())
    if (problem) return problem
  }
  const problem = a.kind === 'act' ? await actRefusal(git, a.repo, a.act) : null
  if (problem) return problem
  if (a.kind === 'discard' || a.kind === 'discardAll' || a.kind === 'commit' || losesFiles(a)) {
    const now = await loadDetails(git, a.repo, UNCOMMITTED)
    if ('error' in now) return now.error
    const files = a.kind === 'discard' ? now.files.filter((f) => f.path === a.path) : now.files
    if (fingerprint(files) !== a.seen) return `${a.kind === 'discard' ? a.path : 'The changed files'} changed since you looked. Nothing was run: check again.`
    const problem = a.kind === 'commit' ? await commitProblem(git, a.repo, a.message, now.files) : null
    if (problem) return problem
  }
  // Claude or another window can have switched branches while the question was open.
  const head = await git(['symbolic-ref', '-q', '--short', 'HEAD'], a.repo)
  return (head.ok ? head.out.trim() : null) === a.branch ? null : `The checked-out branch is no longer ${a.branch ?? 'the one you saw'}. Nothing was run.`
}

/** Git's own words without the noise, for a failure message. */
export function errorText(text: string): string {
  const lines = text.replace(/^Error: /, '').split('\n').filter((l) => l.trim() && !/^(Exit code \d+|hint:)/.test(l.trim()))
  return lines.slice(-8).join('\n') || 'Git gave no reason.'
}

/** Says that a command stopped on conflicts, or null when it failed for another reason. */
export async function stoppedOn(git: Git, repo: string): Promise<string | null> {
  if (!(await git(['ls-files', '-u'], repo)).out.trim()) return null
  const operation = await inProgress(git, repo)
  return operation ? `The ${operation} stopped on conflicts.` : 'The changes are back, but some conflict with yours. Resolve them in the files. The stash is kept.'
}

export async function doneText(git: Git, a: Ask, before: string | null, output: string): Promise<string> {
  if (a.kind === 'act') return actDone(a.act)
  if (a.kind === 'commit') return `Committed ${countFiles(a.files)}. It stays on this computer until you push.`
  if (a.kind === 'discard') return `Discarded ${a.path}.`
  if (a.kind === 'discardAll') return a.untracked > 0 && !a.clean ? `Discarded. ${countFiles(a.untracked)} git does not know yet kept.` : 'Discarded all changes.'
  if (a.kind === 'push') return /Everything up-to-date/.test(output) ? 'Nothing new to push.' : `Pushed ${a.branch} to ${a.remote}/${a.branch}.`
  const count = before ? Number((await git(['rev-list', '--count', `${before}..@{upstream}`, '--'], a.repo)).out.trim()) : 0
  return count > 0 ? `Pulled ${commits(count)}.` : 'Already up to date.'
}
