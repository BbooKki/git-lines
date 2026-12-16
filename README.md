# Git Lanes for Orca

A commit graph in Orca's right sidebar: every branch as a coloured lane, with commit
details, uncommitted changes and quick branch actions.

## Features

- Lane graph for all branches, tags and (optionally) remote branches
- Date groups (Today, Yesterday, This week, ...) and short PR rows (`PR #174 branch-name`)
- Search the whole history by message, author or hash
- Repo picker that follows the focused Orca workspace
- Branch filter, load-more paging, auto-refresh when the repo changes
- Commit details: message, author, changed files with +/- counts
- Uncommitted changes row; click a file to open its diff in Orca
- Right-click: check out a branch (remote branches get a local tracking branch),
  create a branch at any commit, copy hash / subject / branch name
- Double-click a branch label to check it out; Fetch button for all remotes

## Install

    orca plugin install BbooKki/git-lanes

Orca shows what the plugin asks for (read your workspaces, keep its own settings) and
the command to approve it.

## Develop

    orca plugin dev watch . --check --shot .orca/shots
    orca plugin test .

`src/graph.ts` is the lane layout (pure, unit-tested), `src/git.ts` builds git arguments
and parses output, `src/worker.ts` runs git, `src/panel.ts` draws the panel.

## License

MIT
