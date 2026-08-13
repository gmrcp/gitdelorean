export type DiffLineKind = "add" | "del" | "context" | "nonewline"

export interface DiffLine {
  kind: DiffLineKind
  text: string
  oldNumber?: number
  newNumber?: number
}

export interface DiffHunk {
  header: string
  lines: DiffLine[]
}

export interface DiffFile {
  from: string
  to: string
  hunks: DiffHunk[]
  /** `rename from`/`similarity index` and friends, kept for headers with no hunks. */
  notes: string[]
}

const HUNK = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@(.*)$/

export function parsePatch(patch: string): DiffFile[] {
  const files: DiffFile[] = []
  let file: DiffFile | undefined
  let hunk: DiffHunk | undefined
  let oldNumber = 0
  let newNumber = 0

  for (const line of patch.split("\n")) {
    if (line.startsWith("diff --git")) {
      file = { from: "", to: "", hunks: [], notes: [] }
      hunk = undefined
      files.push(file)
      continue
    }
    if (!file) continue

    if (line.startsWith("--- ")) {
      file.from = line.slice(4).replace(/^a\//, "")
      continue
    }
    if (line.startsWith("+++ ")) {
      file.to = line.slice(4).replace(/^b\//, "")
      continue
    }

    const match = HUNK.exec(line)
    if (match) {
      oldNumber = Number.parseInt(match[1] ?? "0", 10)
      newNumber = Number.parseInt(match[2] ?? "0", 10)
      hunk = { header: (match[3] ?? "").trim(), lines: [] }
      file.hunks.push(hunk)
      continue
    }

    if (!hunk) {
      if (line && !line.startsWith("index ")) file.notes.push(line)
      continue
    }

    if (line.startsWith("+")) {
      hunk.lines.push({ kind: "add", text: line.slice(1), newNumber })
      newNumber += 1
    } else if (line.startsWith("-")) {
      hunk.lines.push({ kind: "del", text: line.slice(1), oldNumber })
      oldNumber += 1
    } else if (line.startsWith("\\")) {
      hunk.lines.push({ kind: "nonewline", text: line.slice(2) })
    } else if (line.startsWith(" ")) {
      hunk.lines.push({ kind: "context", text: line.slice(1), oldNumber, newNumber })
      oldNumber += 1
      newNumber += 1
    }
  }

  return files
}

export function countChanges(files: DiffFile[]): { added: number; removed: number } {
  let added = 0
  let removed = 0
  for (const file of files) {
    for (const hunk of file.hunks) {
      for (const line of hunk.lines) {
        if (line.kind === "add") added += 1
        if (line.kind === "del") removed += 1
      }
    }
  }
  return { added, removed }
}
