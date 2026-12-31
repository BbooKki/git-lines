# Rules for agents working on Git Lines

This repo holds three apps that share one core:

| Folder | What | Loaded by |
|---|---|---|
| `src/core/` | **Shared**: lane layout, git parsing, actions, formatting, git runner | Orca plugin **and** terminal app |
| `src/` (rest) | Orca plugin: panel, styles, icons, worker | Orca |
| `tui/` | Terminal app (`git-lines` command) | Node |
| `claude-code/` | Claude Code plugin (`/gitlines` pane); `hooks/core/` is a **copy** of `src/core/` files | Claude Code |

## The one rule that protects the Orca plugin

**Any change to `src/core/` must keep the Orca plugin working before it is committed.** Run all of these and
look at the result:

```sh
orca plugin test .                        # plugin tests, including src/panel.test.ts (import guard)
~/node_modules/.bin/tsc -p .              # plugin type-check
~/node_modules/.bin/tsc -p tui/tsconfig.json
node --test tui/*.test.ts                 # terminal tests
orca plugin validate . --json             # manifest
orca plugin shot local.git-lines --panel git-lines --width 1000 --out .orca/shots/check.png
orca plugin logs local.git-lines          # no worker crashes, no "blocked ... node:" lines
```

Open `check.png`: a **blank white panel means the panel is broken**, even when every test passes.

After changing a file in `src/core/`, also run `node tools/claude-code.mjs` (copies it into `claude-code/`),
`claude plugin validate claude-code` and `node tools/claude-code.mjs --test`.

## Things that have bitten us

- The panel is a browser frame: anything it imports (directly or through `src/protocol.ts` / `src/core/*`)
  must not reach a `node:` module or `src/core/runner.ts`. A single re-export did this once and blanked the
  panel. `src/panel.test.ts` now guards it; keep Node-only code in `runner.ts`, constants in pure modules.
- Orca hot-reloads the dev plugin on every save. Moving files mid-edit can crash the worker until Orca marks it
  errored; after finishing, run `orca plugin restart local.git-lines`.
- `src/core/` must not depend on Orca APIs. Pass settings in (for example the protected-branch patterns).

## Working rules

- Never commit or push without Dylan's explicit OK.
- Never put work project names (company, client or ticket names) in this repo, not even in test data.
- Releases: bump `version` in `orca-plugin.json` and `package.json`, commit, then tag `vX.Y.Z` and push the tag.
  Installs (`orca plugin install/update`) use the newest tag, so only tag tested versions.
- The Claude Code plugin has its own `version` in `claude-code/.claude-plugin/plugin.json`: people get a change only when it goes up.
- Test destructive git actions only on throwaway repos (`mktemp -d`), never on real project repos.
- Git Lines is MIT: never copy code from `~/orca-plugins/git-graph-port/` (Git Graph's licence forbids it).
- Ask before adding a dependency.
