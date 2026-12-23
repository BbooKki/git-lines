# Git Lines

See every git branch as a coloured line, and commit, pull and push from your terminal.

    npx git-lines

Run it inside any git repository, or pass a folder: `npx git-lines ~/projects/my-app`. To keep it installed:
`npm install -g git-lines`. It needs Node.js 20 or newer and git, and has no dependencies.

![Git Lines in a terminal](https://raw.githubusercontent.com/BbooKki/git-lines/main/docs/images/terminal.png)

- **Works next to any editor or AI tool:** open it in a second terminal tab
- **Read:** branches, tags, stashes, commit details, files and diffs; search by message, author or hash
- **Do:** commit, stage, stash, check out, branch, tag, merge, rebase, cherry-pick, revert, reset, fetch, pull, push
- **Careful:** shows the exact command before it runs, warns before committing secrets or very large files, and never
  deletes or force-pushes protected branches such as `main`
- Crisp drawn lines in iTerm2, WezTerm, Ghostty, kitty and Orca, box characters everywhere else; light and dark terminals

| Key | What it does |
|---|---|
| `↑↓` / `j k` | Move |
| `Enter` / `d` | Commit details / diff |
| `a` | All actions |
| `c` | Commit (on uncommitted changes, after `Enter`) |
| `/` | Search |
| `b` / `o` | This branch only / show or hide remote branches |
| `f` / `r` | Fetch / refresh |
| `?` / `q` | Help / quit |

There is also a panel for [Orca](https://orca.dev/plugins/bbookki/git-lines). More, and all options:
[github.com/BbooKki/git-lines](https://github.com/BbooKki/git-lines). MIT licence.
