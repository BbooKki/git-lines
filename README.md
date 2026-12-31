# Git Lines

A git commit graph in three places: a panel in Orca's right sidebar, a terminal app, and a pane in Claude Code. Every branch is a
coloured line; commits, branches, tags, pull requests and stashes are easy to tell apart, and every git action
shows the exact command before it runs.

> Working on this repo? Read [AGENTS.md](AGENTS.md) first.

![Git Lines panel in Orca](docs/images/panel.png)

## Install with AI

Copy this into Claude Code, Codex, Cursor or any AI agent that can run commands on your computer:

```text
Install Git Lines (https://github.com/BbooKki/git-lines) for me. Reply in my language.

1. Ask me which one I want: the terminal app, the Orca panel, or both. Offer the Orca panel only if the `orca` command exists.
2. Terminal app: check that git and Node.js 20 or newer are installed. If something is missing, tell me and ask before installing it.
   Then run `npm install -g git-lines` and check it with `git-lines --version`. If it fails on permissions, don't use sudo; explain my options.
3. Orca panel: run `orca plugin install BbooKki/git-lines`. It stops and lists the access the plugin asks for.
   Show me that list, and run the approval command it prints only after I say yes.
4. Don't open `git-lines` yourself: it is a full-screen app. Tell me how to start it, and that Ghostty or iTerm2 draws the sharpest graph.
```

Prefer to do it yourself? See [Orca panel](#install) or [Terminal app](#terminal-app).

## Orca panel

- **Graph:** every branch as a coloured line, with merges and forks drawn as rounded curves; your checked-out
  commit is a diamond (or a glow, rim, bullseye or nothing special: your choice)
- **Status bar button:** **Git Lines** at the bottom of the Orca window opens the panel
- **Labels with icons:** local branches, remote branches (dashed), tags, pull-request merges (`#174`; GitLab: `!12`), stashes and
  uncommitted changes
- **Open pull requests:** the PR button counts and lists them, and a badge marks each one's latest commit (see
  [Open pull requests](#open-pull-requests))
- **History filters:** author (with suggestions), file or folder, and date range, combined with each other and
  with search (message, author or hash)
- **Commit details in place:** message, author, files with +/- counts, and each file's diff
- **Commit:** the staged files, or everything when nothing is staged; warns about secrets, keys, very large files and
  protected branches first, and never pushes
- **Uncommitted changes:** stage, unstage, discard per file; stash, discard all, clean
- **Actions with a command preview:** check out, branch, tag, cherry-pick, revert, reset (soft / mixed / hard),
  merge, rebase, push, pull, fetch; a banner to abort a merge or rebase stopped on conflicts
- **Keyboard:** `↑↓` or `j k` move, `Enter` opens and closes a commit, `Esc` closes, `/` searches; with a commit open,
  moving steps through the details
- **Height of an open commit:** drag its bottom edge to make it shorter; double-click the edge to show everything
- **Column widths:** drag the edge between two column titles; double-click it to reset
- **Fetch / Pull / Push** with ahead / behind counts on the buttons; Pull always fetches first, and both are one click when it is safe
- **Auto fetch:** new remote commits appear when you switch to the panel and every 20 minutes while it is open
- **Protected branches:** no delete, rename or force push from the panel
- Follows the focused Orca workspace, refreshes when the repo changes, uses Orca's theme colours or one of its own themes

![Committing from the panel](docs/images/commit.png)

### Install

    orca plugin install BbooKki/git-lines

Orca shows what the plugin asks for (read your workspaces, keep its own settings) and the command to approve it.

### Themes

![The six themes, with clear-glass, charcoal and classic also in light, and three of them with mono colours](docs/images/themes.png)

The panel starts in `clear-glass`, which follows Orca's light and dark mode. `frosted-glass`, `charcoal`, `midnight` and
`tokyo` are other looks, and `classic` takes its colours from your own Orca theme. Try them with the gear button next to
Refresh. `clear-glass`, `charcoal` and `classic` also come in white: set **Light or dark** there to `light`, or leave it on
`auto` to match Orca.

The line colours match the theme unless you choose others under **Graph colors**. `mono` there turns any theme into calm
greys: your main line is white (black in light mode), a failed check is the brightest mark, and colour is kept for warnings
and diffs.

The `tokyo` colours are based on [Tokyo Night](https://github.com/tokyo-night/tokyo-night-vscode-theme) by enkia (MIT).

### Settings

![The settings menu, open over the charcoal theme with mono colours](docs/images/settings.png)

The gear button next to Refresh opens the settings you may want to change while looking at the graph: theme, colors,
current commit, arrow, date headers, PR numbers, CI marks, and pull, push and fetch. All of them, protected branches included, are in
Orca's **Settings (⌘,) → Plugins → Git Lines**, under **Settings**.

| Setting | Default | What it does |
|---|---|---|
| Auto fetch (minutes) | 20 | While the panel is open, run `git fetch --all --prune` this often, and right away when you switch to the panel (at most once every 20 seconds). 0 turns automatic fetching off; the Fetch button always works. |
| Protected branches | `main, master, dev, develop, release/*, hotfix/*, *-dev, *-prod` | Branch names or globs the panel refuses to delete, rename or force-push. |
| Show the "you are here" arrow | off | Draws an arrow from the branch label to your checked-out commit. It plays once on Refresh and when you check out another commit. |
| Theme | clear-glass | The look of the whole panel (see Themes). |
| Light or dark | auto | For `clear-glass`, `charcoal` and `classic`: `auto` matches Orca, `light` and `dark` stay that way. The other themes are always dark. |
| Graph colors | theme | Colours of the lines, dots and branch labels: `theme` (the colours of the Theme; saved as `auto`), `vivid`, `pastel`, `colorblind` (easy to tell apart with red-green colour blindness) or `mono` (greys, for the rest of the panel too). |
| Current commit dot | diamond | How your checked-out commit is drawn: `diamond`, `glow`, `rim` (bright outline), `bullseye` (a ring with a dot inside) or `none` (like any other commit). A merge gets a hollow centre, except with `glow`. |
| Confirm before pull and push | off | Off: Pull fast-forwards in one click and Push sends new commits in one click. Protected branches, first pushes and diverged histories still open the dialog. On: always ask. |
| Show pull-request numbers | on | Shows the #123 badges on the commits of open and merged pull requests. Off leaves the rows without them; the PR button keeps its list. |
| Show CI marks | on | Shows the results of GitHub checks (see CI check marks). The CI button in the toolbar changes it too. |
| Where CI marks go | column | `column`: their own narrow column. `inline`: next to the message. `off`: never asks GitHub; no marks, no Actions button and no open pull requests. |
| Show date headers | on | Groups commits under Today, Yesterday, This month and month names. Off gives a plain list; the Date column stays. |

## Terminal app

![Git Lines in a terminal](docs/images/terminal.png)

The same graph in your terminal. In Orca, iTerm2, WezTerm, Ghostty and kitty it is drawn as a crisp picture; other
terminals, and tmux, get box-drawing characters. The app asks the terminal what it can show; `--graph=text` or
`--graph=image` decides for it.

> **On a Mac?** The built-in Terminal app works, but it is not the best fit: it can't show the drawn graph, so the lines are
> made of text characters and may have small gaps, and it gets fewer colours. For the best experience use
> [Ghostty](https://ghostty.org), [iTerm2](https://iterm2.com), [WezTerm](https://wezterm.org) or
> [kitty](https://sw.kovidgoyal.net/kitty/), all free, or the terminal in Orca.

You don't need Orca for this one, only git and **Node.js 20 or newer**:

    npx git-lines [path]            # try it
    npm install -g git-lines        # keep it as the `git-lines` command

To run it from a clone of this repo instead: `node tui/cli.ts [path]` (Node.js 22.18 or newer).

To change the graph colours, pass `--colors=NAME` (`--theme=NAME` still works) or set `GIT_LINES_THEME`: `vivid`,
`pastel`, `colorblind`, or the line colours of a panel theme (`midnight`, `tokyo`, `charcoal`, `clear-glass`,
`frosted-glass`), or `mono` for a grey app. To change how your
current commit is drawn, pass `--head-dot=diamond|glow|rim|bullseye|none` or set `GIT_LINES_HEAD_DOT`
(for example in `~/.zshrc`). The app asks the terminal for its background colour and
adjusts its text for light ones. Box-drawing mode shows `◆` (`◇` for a merge) for `diamond`, `●` (`○`) for `none` and `◉` for the others.

| Key | What it does |
|---|---|
| `↑↓` / `j k` | Move |
| `h` | Jump to your commit (HEAD); the app also starts there |
| `B` | Find a branch: type part of its name, `Enter` shows it in the graph, `Tab` checks it out |
| `p` / `P` | Pull (always fetches first) / push. Runs at once only when it is safe: a fast-forward pull, or new commits to the same branch. Otherwise it explains or asks, and it always asks for protected branches and first pushes |
| `y` | Copy the commit hash |
| `b` | This branch only / all branches |
| `o` | Show / hide remote branches (shown by default; `--no-remotes` starts with them hidden) |
| `Enter` / `d` | Commit details / diff |
| Click | Select a commit; click it again to open it |
| `c` | Commit, after `Enter` on uncommitted changes; warns about secrets and very large files first |
| `a` | Git actions, each with the exact command and a confirmation |
| `/` | Search message, author or hash |
| `s` | Settings: graph colors, current-commit style, CI marks, remote branches, update notice |
| `i` / `w` | Show or hide CI marks / latest workflow runs |
| `v` | Open pull requests; `Enter` opens one on GitHub, `g` shows it in the graph |
| `f` / `r` | Fetch / refresh |
| `?` / `q` | Help / quit |

**Settings (`s`)** open under the graph, so you see each change at once. They are remembered in
`~/.config/git-lines/settings.json`. A command-line option such as `--colors=mono` still wins for that run, and a saved
choice wins over the `GIT_LINES_…` variables.

In commit details, a row of buttons (stage, discard, stash, checkout, cherry-pick, revert, reset…) runs with its key
or a mouse click.

Wheel or clicks not working in Mac Terminal? Turn on **View → Allow Mouse Reporting** (Cmd+R switches it).

When a new version is out, the bottom bar says so. For this the app asks npm for the latest version at most once a day
and sends nothing about you or your project. Set `GIT_LINES_NO_UPDATE_CHECK=1` to turn it off. To update:
`npm i -g git-lines@latest`.

## Claude Code

The graph beside the chat, in the Code tab of the desktop app and in the terminal. It updates after Claude runs a command, and
commits made in the session get a ✦. At the prompt of a terminal session:

    /plugin install git-lines --marketplace BbooKki/git-lines

Then type `/gitlines`. More in [claude-code/README.md](claude-code/README.md).

## Open pull requests

For repos on GitHub, the **PR** button in the panel (`v` in the terminal) lists the open pull requests: title, author, branch
and where it goes, review state and checks. Click one (`Enter`) to open it on
GitHub, where you review and merge it. The branch button beside it (`g`) shows its latest commit in the graph, which carries
a badge: draft, open, approved or changes requested.

![The list of open pull requests in the panel](docs/images/pulls.png)

It uses the [GitHub CLI](https://cli.github.com) (`gh`), signed in, like the CI marks below. Git Lines only reads: it never
creates, reviews or merges a pull request. The list shows the 50 most recently updated.

## CI check marks

Commits GitHub has checked get a mark: ✓ passed, ✗ failed, ● running. Passes are faint so failures stand out. A
pull-request merge row with no checks of its own shows its branch's result; the hover text says so. In the panel, click a mark to list the checks and open one
on GitHub; in the terminal, open the commit (Enter) to see them, or press `a` to open one. Nothing shows for repos
without checks.

**Latest runs at a glance:** the Actions button (▶ in a circle) in the panel, or `w` in the terminal, lists the last 15
workflow runs with their result, branch and duration. Click one (Enter in the terminal) to open it on GitHub. The
button's dot is red when something failed and yellow while something runs.

It needs the [GitHub CLI](https://cli.github.com) signed in (`gh auth login`); Git Lines stores no token. It asks
GitHub about the listed commits when the graph loads, and again each minute while a check is running. The CI button (a ✓ in a
circle), or `i` in the terminal, hides and shows the marks. The **Where CI marks go** setting (`--ci=` or `GIT_LINES_CI`
in the terminal) puts them in their own `column` (default), `inline` next to the message, or turns CI `off`.

## Using another tool?

The terminal app works next to OpenCode, Pi, Codex and others: run `git-lines` in a second tab.
Want it built in? [Vote for your tool or suggest one](https://github.com/BbooKki/git-lines/issues/1).

## Develop

    orca plugin dev watch . --check --shot .orca/shots
    orca plugin test .
    node --test tui/*.test.ts
    node tools/npm.mjs               # build the npm package into npm-dist/
    node tools/claude-code.mjs --test  # the Claude Code plugin's tests

`src/core/` holds the shared modules (`graph.ts`, `git.ts`, `actions.ts`, `format.ts`, `runner.ts`) used by both the
Orca plugin (`src/worker.ts`, `src/panel.ts`) and the terminal app (`tui/`). `claude-code/` carries copies of them:
run `node tools/claude-code.mjs` after changing one.

## License

MIT
