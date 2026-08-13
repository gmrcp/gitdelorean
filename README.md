# zed-file-history

Per-file git history explorer. Opens on the file you are editing in Zed, draws the
commits that touched it as a graph, and lets you step backwards and forwards through
them showing either the diff or the file as it stood at that commit. It follows the
file across renames and moves.

## Why this is not a Zed extension

Zed extensions can only provide languages, debuggers, themes, icon themes, snippets
and MCP servers. Custom panels and webviews are an [unimplemented draft
RFC](https://github.com/zed-industries/zed/discussions/53403), so a commit graph with
a diff viewer cannot render inside Zed today. This ships as a standalone app that Zed
launches on the current file via a task and a keybinding.

## Install

```bash
cd zed-file-history && pnpm install && pnpm build
```

The Zed side is already wired up in `~/.config/zed/tasks.json` and
`~/.config/zed/keymap.json`. If you move this directory, update the `command` path in
`tasks.json`.

## Use

Press <kbd>cmd-shift-h</kbd> in Zed with a file open. The app opens in your browser on
that file's history. Pressing it again on a different file retargets the page that is
already open rather than starting a second server.

From a terminal:

```bash
bin/zed-file-history path/to/file.ts --ref production
```

### Keys

| Key                | Action                    |
| ------------------ | ------------------------- |
| `↓` `→` `j`        | Older commit              |
| `↑` `←` `k`        | Newer commit              |
| `Home` / `End`     | Newest / oldest commit    |
| `d`                | Diff view                 |
| `f`                | File at this commit       |

### Reading the graph

| Node            | Meaning                          |
| --------------- | -------------------------------- |
| Circle          | Modified                         |
| Filled square   | Added — the file's first commit   |
| Diamond         | Renamed or moved                 |
| Dashed circle   | Deleted                          |
| Outer ring      | Merge commit                     |

Node and avatar colour is derived from the author's email, so one contributor keeps one
colour down the graph. A dashed band under a diamond names the path the file had before
that commit; every commit below the band uses that older path.

## How rename tracking works

`git log --follow` reports each commit against the path the file had at that point in
history, so the walk carries the path backwards: a rename entry names the older path,
which every commit below it must then use. This matters because `git show <sha>:<path>`
fails outright if given the file's present-day path for a commit that predates the
rename, and diffs across a rename need both paths passed so git pairs them instead of
reporting an unrelated delete and add.

## Notes

- The server binds to `127.0.0.1`, requires a random per-run token on every API call,
  and rejects requests whose `Host` header is not loopback, so a page you visit cannot
  read your repository through it.
- It exits after an hour idle.
- History is capped at 400 commits per file; the graph says so when it truncates.
