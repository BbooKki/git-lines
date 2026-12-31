# Git Lines for Claude Code

Your git branches as coloured lines beside the chat. The graph updates after Claude runs a command, and commits made in
the session get a ✦.

<img src="images/pane.png" alt="The pane with a commit open and its menu" width="540">

## Install

At the prompt of a terminal session of Claude Code:

    /plugin install git-lines --marketplace BbooKki/git-lines

Installed for your user, it also works in the Code tab of the desktop app. You can add it there directly too: **+** next to
the message box, **Plugins**, **Add marketplace**, `BbooKki/git-lines`.

You need git. Pull requests and CI marks also need the [GitHub CLI](https://cli.github.com), signed in.

## Use

    /gitlines             the repository the chat is working in
    /gitlines ~/my/repo   another one

The desktop app's **New session** screen does not suggest `/gitlines`: type it in full and send it.

- **Switch repository** (desktop app) with the first button. It lists the repositories next to the current one and the ones you
  opened in the pane before. For any other, use `/gitlines <folder>`.
- **Click a commit** for its message, files and diffs. Click it again to close it.
- **Double-click a branch label** (desktop app) to check the branch out. Elsewhere, open the commit first.
- **Actions on a commit:** branch, tag, cherry-pick, revert, reset; merge, rebase, push, rename and delete too. Anything that
  changes your history or could lose work asks first and shows the exact command.
- **Uncommitted changes:** stage, unstage, discard and commit. It warns about secrets and very large files first.
- **Fetch / Pull / Push** (Pull always fetches first), open pull requests, CI marks and the latest workflow runs.
- **Search and filters:** message, author, hash, file and date.
- **Settings:** themes, graph colours, protected branches and more.

In the terminal, the letter beside each button presses it.

## Good to know

- It runs `git` and `gh` on your computer. Nothing is sent anywhere else, and it stores no token.
- While the pane is open it fetches every 20 minutes. **Settings > Auto fetch** turns that off.
- `main`, `master`, `dev`, `develop`, `release/*`, `hotfix/*`, `*-dev` and `*-prod` can't be renamed, deleted or force-pushed
  from the pane. Change the list in the settings.
- ✦ follows commands that mention `git`, in the chat's repository and the one the pane shows.
- It looks best in the desktop app. VS Code and the mobile apps get a simpler list, which has had less testing.

MIT. Part of [Git Lines](https://github.com/BbooKki/git-lines), which is also a terminal app and an Orca panel. It is not
made by Anthropic.
