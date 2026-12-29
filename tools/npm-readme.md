# Git Lines

See every git branch as a coloured line, and commit, pull and push from your terminal.

    npx git-lines

Run it inside any git repository, or pass a folder: `npx git-lines ~/projects/my-app`. To keep it installed:
`npm install -g git-lines`. It needs Node.js 20 or newer and git, and has no dependencies.

![Git Lines in a terminal](https://raw.githubusercontent.com/BbooKki/git-lines/main/docs/images/terminal.png)

> **On a Mac?** The built-in Terminal app works, but it is not the best fit: it can't show the drawn graph, so the lines are
> made of text characters and may have small gaps, and it gets fewer colours. For the best experience use
> [Ghostty](https://ghostty.org), [iTerm2](https://iterm2.com), [WezTerm](https://wezterm.org) or
> [kitty](https://sw.kovidgoyal.net/kitty/), all free, or the terminal in Orca.

- **Works next to any editor or AI tool:** open it in a second terminal tab
- **Read:** branches, tags, stashes, commit details, files and diffs; search by message, author or hash
- **Do:** commit, stage, stash, check out, branch, tag, merge, rebase, cherry-pick, revert, reset, fetch, pull, push
- **Open pull requests:** `v` lists them with review state and checks; `Enter` opens one on GitHub
- **CI at a glance:** ✓ ✗ ● beside each commit GitHub has checked, and a list of the latest workflow runs. Needs the
  [GitHub CLI](https://cli.github.com) signed in; `--ci=off` turns it off
- **Careful:** shows the exact command and asks before it runs (`p` and `P` skip that only for a plain fast-forward), warns before committing secrets or very large files, and never
  deletes or force-pushes protected branches such as `main`
- Crisp drawn lines in iTerm2, WezTerm, Ghostty, kitty and Orca, box characters everywhere else; light and dark terminals

| Key | What it does |
|---|---|
| `↑↓` / `j k` | Move |
| `Enter` / `d` | Commit details / diff |
| Click | Select a commit; click it again to open it |
| `a` | All actions |
| `c` | Commit (on uncommitted changes, after `Enter`) |
| `/` | Search |
| `B` | Find a branch by name: jump to it or check it out |
| `p` / `P` | Pull / push; at once when safe, otherwise it asks |
| `y` | Copy the commit hash |
| `s` | Settings: graph colors (try `mono`), CI marks and more; remembered |
| `b` / `o` | This branch only / show or hide remote branches |
| `i` / `w` | Show or hide CI marks / latest workflow runs |
| `v` | Open pull requests on GitHub |
| `f` / `r` | Fetch / refresh |
| `?` / `q` | Help / quit |

Wheel or clicks not working in Mac Terminal? Turn on **View → Allow Mouse Reporting** (Cmd+R switches it).

To update: `npm i -g git-lines@latest`. The app asks npm at most once a day whether a new version is out and shows it in
the bottom bar; it sends nothing about you or your project. `GIT_LINES_NO_UPDATE_CHECK=1` turns it off.

There is also a panel for [Orca](https://orca.dev/plugins/bbookki/git-lines). More, and all options:
[github.com/BbooKki/git-lines](https://github.com/BbooKki/git-lines). MIT licence.
