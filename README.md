# gitdelorean

Travel back through one file's history. Point it at a file and it draws every commit
that touched that file as a graph, then lets you step backwards and forwards through
them showing either the diff or the file exactly as it stood at that commit.

It follows the file across renames and moves, so history does not stop at the point
somebody reorganised the directory tree.

```bash
gitdelorean src/app/server.ts --ref main
```

Opens in your browser. Works on any git repository, from any editor or none.

## Install

Requires node 20+, git, and pnpm.

```bash
git clone https://github.com/gmrcp/gitdelorean.git
cd gitdelorean
pnpm install && pnpm build
```

Then put the launcher on your PATH:

```bash
ln -s "$PWD/bin/gitdelorean" /usr/local/bin/gitdelorean
```

## Use

```bash
gitdelorean <file> [--ref <branch>]
```

`--ref` defaults to the current branch. You can also switch branches from the
dropdown once the page is open. Running it again on a different file retargets the
page you already have open rather than starting a second server.

### Keys

| Key            | Action                     |
| -------------- | -------------------------- |
| `↓` `→` `j`    | Older commit               |
| `↑` `←` `k`    | Newer commit               |
| `Home` / `End` | Newest / oldest commit     |
| `d`            | Diff view                  |
| `f`            | File at this commit        |
| `s`            | Toggle syntax highlighting |
| `e`            | Toggle the file tree       |

### Browsing files and branches

The sidebar (`e`) walks the tree of files tracked at the current branch, expanded to
reveal whatever you opened with. Typing in its box searches every tracked file at that
branch, ranking name matches above directory matches. Picking a file swaps the history
without going back to the terminal.

The branch control searches rather than scrolls, which matters on repositories with a
few thousand branches. Arrow keys move, `Enter` selects, `Escape` closes.

Both read from git's object database at the selected ref, not the working tree, so
build output and ignored files never show up — and the tree reflects the branch you are
looking at rather than the one checked out.

### Resizing panels

Drag the dividers between panels; double-click one to put it back. Widths persist.

They are stored as preferences rather than applied literally, so a narrow window or a
widened neighbour shrinks a panel on screen without discarding the size you chose. The
detail panel always keeps at least 320px, so no drag can squeeze it out of existence.

### Reading the graph

| Node          | Meaning                         |
| ------------- | ------------------------------- |
| Circle        | Modified                        |
| Filled square | Added — the file's first commit |
| Diamond       | Renamed or moved                |
| Dashed circle | Deleted                         |
| Outer ring    | Merge commit                    |

Node and avatar colour comes from the author's email, so one contributor keeps one
colour down the graph. A dashed band under a diamond names the path the file had
before that commit; every commit below the band uses that older path.

## Editor integration

It is a plain CLI taking a path, so anything that can run a command with the current
file's path can launch it.

<details>
<summary>Zed</summary>

In `~/.config/zed/tasks.json`:

```json
[
  {
    "label": "gitdelorean",
    "command": "/absolute/path/to/gitdelorean/bin/gitdelorean",
    "args": ["$ZED_FILE"],
    "cwd": "$ZED_WORKTREE_ROOT",
    "use_new_terminal": false,
    "allow_concurrent_runs": false,
    "reveal": "no_focus",
    "hide": "on_success"
  }
]
```

And in `~/.config/zed/keymap.json`:

```json
[
  {
    "context": "Workspace",
    "bindings": {
      "cmd-shift-h": ["task::Spawn", { "task_name": "gitdelorean" }]
    }
  }
]
```

</details>

<details>
<summary>VS Code</summary>

In `.vscode/tasks.json`, with a keybinding pointing at the task label:

```json
{
  "version": "2.0.0",
  "tasks": [
    {
      "label": "gitdelorean",
      "type": "shell",
      "command": "/absolute/path/to/gitdelorean/bin/gitdelorean",
      "args": ["${file}"],
      "presentation": { "reveal": "silent" }
    }
  ]
}
```

</details>

<details>
<summary>Neovim</summary>

```lua
vim.keymap.set("n", "<leader>gh", function()
  vim.system({ "gitdelorean", vim.fn.expand("%:p") })
end, { desc = "gitdelorean" })
```

</details>

## How rename tracking works

`git log --follow` reports each commit against the path the file had at that point in
history, so the walk carries the path backwards: a rename entry names the older path,
which every commit below it must then use.

This is load-bearing rather than cosmetic. `git show <sha>:<path>` fails outright when
given a file's present-day path for a commit that predates the rename, and a diff
across a rename needs both paths passed so git pairs them instead of reporting an
unrelated delete plus add.

## Syntax highlighting in diffs

A diff line highlighted on its own would break every construct spanning more than one
line, so each hunk is rebuilt into its pre- and post-image, each highlighted whole,
then split back apart. A construct opened above the hunk still starts mid-token, which
is the limit of what a patch alone can support. Press `s` to turn highlighting off; the
choice persists.

## Notes

- The server binds to `127.0.0.1`, requires a random per-run token on every API call,
  and rejects requests whose `Host` header is not loopback, so a page you happen to
  visit cannot read your repository through it.
- It exits after an hour idle. Runtime state lives in `~/.config/gitdelorean`.
- History is capped at 400 commits per file; the graph says so when it truncates.
- `bin/gitdelorean` recovers `PATH` from an interactive login shell when `node` is not
  directly runnable, because editors and GUI launchers spawn commands without one and
  version-manager shims fail there.
