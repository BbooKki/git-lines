# Git Lines

A git commit graph in two places: a panel in Orca's right sidebar, and a terminal app. Every branch is a
coloured line; commits, branches, tags, pull requests and stashes are easy to tell apart, and every git action
shows the exact command before it runs.

> Working on this repo? Read [AGENTS.md](AGENTS.md) first.

![Git Lines panel in Orca](docs/images/panel.png)

## Orca panel

- **Graph:** every branch as a coloured line, with merges and forks drawn as rounded curves; your checked-out
  commit glows
- **Labels with icons:** local branches, remote branches (dashed), tags, pull-request merges (`#174`), stashes and
  uncommitted changes
- **History filters:** author (with suggestions), file or folder, and date range, combined with each other and
  with search (message, author or hash)
- **Commit details in place:** message, author, files with +/- counts, and each file's diff
- **Uncommitted changes:** stage, unstage, discard per file; stash, discard all, clean
- **Actions with a command preview:** check out, branch, tag, cherry-pick, revert, reset (soft / mixed / hard),
  merge, rebase, push, pull, fetch; a banner to abort a merge or rebase stopped on conflicts
- **Fetch / Pull / Push** with ahead / behind counts on the buttons
- **Protected branches** (Settings → Git Lines): no delete, rename or force push from the panel
- Follows the focused Orca workspace, refreshes when the repo changes, uses Orca's theme colours

### Install

    orca plugin install BbooKki/git-lines

Orca shows what the plugin asks for (read your workspaces, keep its own settings) and the command to approve it.

## Terminal app

![Git Lines in a terminal](docs/images/terminal.png)

The same graph in your terminal. In Orca, iTerm2, WezTerm and Ghostty it is drawn as a crisp picture; other
terminals get box-drawing characters.

Requires **Node.js 22.18 or newer** (it runs the `.ts` files directly; no dependencies).

    node tui/cli.ts [path]          # run from a clone of this repo
    npm link && git-lines [path]    # or install it as the `git-lines` command

| Key | What it does |
|---|---|
| `↑↓` / `j k` | Move |
| `h` | Jump to your commit (HEAD); the app also starts there |
| `b` | This branch only / all branches |
| `o` | Show / hide remote branches (shown by default; `--no-remotes` starts with them hidden) |
| `Enter` / `d` | Commit details / diff |
| `a` | Git actions, each with the exact command and a confirmation |
| `/` | Search message, author or hash |
| `f` / `r` | Fetch / refresh |
| `?` / `q` | Help / quit |

In commit details, a row of buttons (stage, discard, stash, checkout, cherry-pick, revert, reset…) runs with its key
or a mouse click.

## Develop

    orca plugin dev watch . --check --shot .orca/shots
    orca plugin test .
    node --test tui/*.test.ts

`src/core/` holds the shared modules (`graph.ts`, `git.ts`, `actions.ts`, `format.ts`, `runner.ts`) used by both the
Orca plugin (`src/worker.ts`, `src/panel.ts`) and the terminal app (`tui/`).

## License

MIT
