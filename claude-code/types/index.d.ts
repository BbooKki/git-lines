export type Commit = { hash: string; parents: string[]; author: string; committed: number; subject: string; mr?: number }
export type FileRow = { status: string; path: string; oldPath?: string; additions: number | null; deletions: number | null; staged?: boolean; unstaged?: boolean }
export type Info = {
  hash: string; parents: string[]; author: string; authorEmail: string; authorDate: number
  committer: string; committerEmail: string; commitDate: number; body: string
}
/** `info` is null for the uncommitted changes. */
export type Details = { error: string } | { info: Info | null; files: FileRow[] }
export type FileDiff = { path: string; source?: string; note?: string }
/** The commit opened in the graph; `details` is null while it loads. */
export type Opened = { repo: string; hash: string; details: Details | null; diffs: FileDiff[] }
/** `text` is what a row shows, `name` the whole name. */
export type Label = { text: string; name: string; kind: 'current' | 'branch' | 'remote' | 'tag' }
export type Stash = { ref: string; hash: string; base: string; created: number; message: string }
export type Operation = 'merge' | 'rebase' | 'cherry-pick' | 'revert'

export type Filters = { query: string; author: string; path: string; since: string }
export type Found = { repo: string; filters: Filters } & ({ error: string } | { commits: Commit[]; labels: Record<string, Label[]>; isCut: boolean })
export type Repository = { path: string; label: string }
export type Branch = { name: string; remote: boolean; hash: string; date: number; subject: string }
/**
 * What is open above the graph. A field keeps the text it was drawn with (`seed`) while someone types in it, so a
 * redraw never replaces their letters; `round` renames the fields when their text has to change. `from` is the commit the graph starts near,
 * `only` the one branch to show.
 */
export type Tools = { open: 'search' | 'branches' | 'pulls' | 'runs' | 'settings' | 'repos' | null; only: string | null; filters: Filters; seed: Filters; round: number; branchQuery: string; branches: Branch[]; repos: Repository[]; from: string | null }

// The same shapes as hooks/core/checks.ts and prs.ts: a contract may not import.
export type CheckState = 'success' | 'failure' | 'pending' | 'skipped'
export type CommitChecks = { state: 'success' | 'failure' | 'pending'; checks: { name: string; state: CheckState; url: string | null }[] }
export type Pull = {
  number: number; title: string; state: 'draft' | 'open' | 'approved' | 'changes'; author: string; branch: string; base: string
  hash: string; updated: number; url: string | null; ci: CheckState | null
}
export type Run = { title: string; workflow: string; branch: string; state: CheckState; manual: boolean; started: number; seconds: number; url: string | null }

/** What the person chose, kept for every session. `protect` is a comma-separated list of branch names and patterns. */
export type PaneSettings = {
  theme: 'claude' | 'clear-glass' | 'frosted-glass' | 'charcoal' | 'midnight' | 'tokyo'
  colors: 'theme' | 'vivid' | 'pastel' | 'colorblind' | 'mono'; appearance: 'auto' | 'light' | 'dark'
  headDot: 'diamond' | 'glow' | 'rim' | 'bullseye' | 'none'
  dates: boolean; numbers: boolean; ci: 'column' | 'inline' | 'off'; remotes: boolean; files: 'list' | 'tree'
  confirm: boolean; fetchMinutes: number; protect: string
}

/** What GitHub says about the repository. `version` counts changes; `problem` is why the last question went unanswered. */
export type Hub = {
  repo: string; slug: string; version: number; problem: 'missing' | 'signin' | 'failed' | null
  checks: Record<string, CommitChecks>; pulls: { total: number; pulls: Pull[] } | null; runs: Run[] | null
}

/** One git action on a commit, branch, tag or stash. `stash` is the commit behind a stash's place in the list. */
export type Act =
  | { kind: 'checkoutRef'; ref: string; local: string; isNew: boolean }
  | { kind: 'checkoutCommit'; hash: string }
  | { kind: 'createBranch'; name: string; hash: string; checkout: boolean }
  | { kind: 'createTag'; name: string; hash: string; message: string }
  | { kind: 'cherryPick'; hash: string; merge: boolean }
  | { kind: 'revert'; hash: string; merge: boolean }
  | { kind: 'reset'; hash: string; mode: 'soft' | 'mixed' | 'hard'; dropped: number }
  | { kind: 'merge'; ref: string; noFastForward: boolean }
  | { kind: 'rebase'; ref: string }
  | { kind: 'stash'; message: string; untracked: boolean }
  | { kind: 'clean' }
  | { kind: 'abort'; op: Operation }
  | { kind: 'renameBranch'; from: string; to: string }
  | { kind: 'deleteBranch'; name: string; force: boolean; remote: string | null; isRemoteToo: boolean }
  | { kind: 'deleteRemoteBranch'; remote: string; name: string }
  | { kind: 'push'; remote: string; branch: string; setUpstream: boolean; force: false }
  | { kind: 'pushTag'; remote: string; name: string }
  | { kind: 'deleteTag'; name: string; remote: string | null; isRemoteToo: boolean }
  | { kind: 'stashApply'; ref: string; stash: string; index: boolean }
  | { kind: 'stashPop'; ref: string; stash: string }
  | { kind: 'stashDrop'; ref: string; stash: string }
  | { kind: 'stashBranch'; ref: string; stash: string; name: string }

/** Something waiting for a yes. `branch` was checked out when it was asked (null: none), and `seen` says how the files were. */
export type Ask = { repo: string; branch: string | null; seen?: string } & (
  | { kind: 'pull'; mode: 'ff-only' | 'merge' | 'rebase' }
  /** `seen`: where each remote had the branch when the question opened, which is all a force push may replace. */
  | { kind: 'push'; remote: string; setUpstream: boolean; force: boolean; seenOn?: Record<string, string> }
  | { kind: 'discard'; path: string; oldPath?: string; status: string }
  | { kind: 'discardAll'; clean: boolean; tracked: number; added: number; untracked: number }
  | { kind: 'act'; act: Act; at: string; problem?: string }
  | { kind: 'commit'; message: string; all: boolean; files: number; risks: { path: string; reason: string }[] }
)
/** The commit message being written. `seed` and `round` work as in Tools. */
export type Draft = { repo: string; text: string; seed: string; round: number }
/** The command that runs now or ran last. */
export type Job = { repo: string; state: 'running' | 'done' | 'failed'; text: string }

export type View =
  | { error: string }
  | {
      repo: string
      branch: string | null
      head: string | null
      /** `origin/main`, or null when the branch follows none. */
      upstream: string | null
      remotes: string[]
      /** Where each remote had the checked-out branch when this was read: all that a force push may replace. */
      seenOn: Record<string, string>
      ahead: number
      behind: number
      uncommitted: number
      /** How many of those files git does not know yet. */
      untracked: number
      stashes: Stash[]
      /** A merge or the like that stopped halfway. */
      inProgress: Operation | null
      commits: Commit[]
      labels: Record<string, Label[]>
      hasMore: boolean
      loadedAt: number
    }

declare module 'claude-code' {
  interface PluginState {
    'git-lines': {
      view: Shaped<View | null>
      opened: Shaped<Opened | null>
      tools: Shaped<Tools>
      found: Shaped<Found | null>
      /** Null where the repository is not on GitHub. */
      hub: Shaped<Hub | null>
      ask: Shaped<Ask | null>
      settings: Shaped<PaneSettings>
      /** What the settings menu shows. */
      page: Shaped<'all' | 'protected'>
      /** Folders closed in the list of changed files. */
      closed: Shaped<string[]>
      job: Shaped<Job | null>
      draft: Shaped<Draft>
      /** Hashes of the commits Claude made in this session. */
      mine: Shaped<string[]>
      /** The folder given to /gitlines; null follows the session. */
      pinned: Shaped<string | null>
      limit: Shaped<number>
      isOpen: Shaped<boolean>
      /** While a refresh the person asked for is shown as running. */
      isLoadShown: Shaped<boolean>
    }
  }
}
