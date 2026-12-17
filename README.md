# Git Lanes for Orca

A commit graph in Orca's right sidebar: every branch as a coloured lane, with commit
details, uncommitted changes and quick branch actions.

> Working on this repo? Read [AGENTS.md](AGENTS.md) first.

## Features

- Lane graph for all branches, tags and (optionally) remote branches
- Date groups (Today, Yesterday, This week, ...) and short PR rows (`PR #174 branch-name`)
- Search the whole history by message, author or hash
- Repo picker that follows the focused Orca workspace
- Branch filter, load-more paging, auto-refresh when the repo changes
- Click a commit to expand its details in place: message, author, files with +/- counts, and each file's diff
- Uncommitted changes row: stage, unstage, discard per file, open the diff in Orca; stash, discard all, clean
- Commit actions with a preview of the exact git command: check out, branch, tag, cherry-pick, revert,
  reset (soft / mixed / hard), merge, rebase; a banner to abort a merge or rebase stopped on conflicts
- Right-click: check out a branch (remote branches get a local tracking branch),
  create a branch at any commit, copy hash / subject / branch name
- Double-click a branch label to check it out; Fetch, Pull and Push with ahead/behind counts
- Branch, tag and stash menus: rename, delete (also on the remote), push tags, apply / pop / drop stashes
- Protected branches (Settings → Git Lanes): no delete, rename or force push from the panel

## Install

    orca plugin install BbooKki/git-lanes

Orca shows what the plugin asks for (read your workspaces, keep its own settings) and
the command to approve it.

## Terminal (TUI)

Requires **Node.js >= 22.18** (runs `.ts` files directly with zero dependencies).

    node tui/cli.ts [path]              # run directly from the repo
    npm link && git-lanes [path]        # or install globally as `git-lanes`

Remote branches are shown by default; start with `--no-remotes` to hide them.

Keys: `↑↓` / `j k` move, `h` jump to your commit (HEAD), `b` this branch only, `Enter` commit details, `d` inline diff, `a` git actions (with exact-command confirmation and protected branches), `f` fetch, `/` search, `o` show / hide remote branches, `r` refresh, `M` load more, `Esc` back, `?` help, `q` quit.
In commit details, the action buttons above the footer run with their key or a mouse click.

## Develop

    orca plugin dev watch . --check --shot .orca/shots
    orca plugin test .

`src/core/` holds the shared pure modules (`graph.ts`, `git.ts`, `actions.ts`, `format.ts`, `runner.ts`) used by both the Orca plugin (`src/worker.ts`, `src/panel.ts`) and the terminal UI (`tui/`).

## License

MIT
