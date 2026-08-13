import { execFile } from "node:child_process"
import { promisify } from "node:util"
import type { ChangeKind, Commit, TreeEntry } from "../shared/types.js"

const run = promisify(execFile)

const MAX_BUFFER = 64 * 1024 * 1024
const MAX_TEXT = 2 * 1024 * 1024

/** git's canonical empty tree, used as the diff base for a root commit. */
const EMPTY_TREE = "4b825dc642cb6eb9a060e54bf8d69288fbee4904"

const SEP = "\x1f"
const REC = "\x1e"
const FORMAT = `${REC}%H${SEP}%h${SEP}%an${SEP}%ae${SEP}%aI${SEP}%cI${SEP}%P${SEP}%s${SEP}%b${SEP}`

export class GitError extends Error {}

async function git(cwd: string, args: string[]): Promise<string> {
  try {
    const { stdout } = await run("git", args, { cwd, maxBuffer: MAX_BUFFER, encoding: "utf8" })
    return stdout
  } catch (error) {
    const err = error as { stderr?: string; message: string }
    throw new GitError((err.stderr || err.message).trim())
  }
}

/** execFile takes no shell, so the only injection risk left is a value read as a flag. */
function assertArgument(value: string, label: string): void {
  if (!value || value.startsWith("-")) throw new GitError(`Invalid ${label}: ${value}`)
}

function truncate(text: string): { text: string; truncated: boolean } {
  if (text.length <= MAX_TEXT) return { text, truncated: false }
  return { text: text.slice(0, MAX_TEXT), truncated: true }
}

export async function resolveRepoRoot(fromDir: string): Promise<string> {
  return (await git(fromDir, ["rev-parse", "--show-toplevel"])).trim()
}

export async function currentRef(repo: string): Promise<string> {
  const ref = (await git(repo, ["rev-parse", "--abbrev-ref", "HEAD"])).trim()
  return ref === "HEAD" ? (await git(repo, ["rev-parse", "--short", "HEAD"])).trim() : ref
}

export async function listBranches(repo: string): Promise<string[]> {
  const out = await git(repo, [
    "for-each-ref",
    "--sort=-committerdate",
    "--format=%(refname:short)",
    "refs/heads",
    "refs/remotes",
  ])
  return out
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line && !line.endsWith("/HEAD"))
}

export async function refExists(repo: string, ref: string): Promise<boolean> {
  assertArgument(ref, "ref")
  try {
    await git(repo, ["rev-parse", "--verify", "--quiet", `${ref}^{commit}`])
    return true
  } catch {
    return false
  }
}

function parseKind(status: string): ChangeKind {
  switch (status[0]) {
    case "A":
      return "added"
    case "D":
      return "deleted"
    case "R":
      return "renamed"
    case "C":
      return "copied"
    default:
      return "modified"
  }
}

/**
 * History of a single file, following it back through renames.
 *
 * `--follow` reports each commit's change against the path the file had at that
 * point, so the walk carries the path backwards: a rename entry names the older
 * path, which every commit below it must use.
 */
export async function fileHistory(
  repo: string,
  relPath: string,
  ref: string,
  limit: number,
): Promise<{ commits: Commit[]; truncated: boolean }> {
  assertArgument(relPath, "path")
  assertArgument(ref, "ref")

  const out = await git(repo, [
    "log",
    ref,
    "--follow",
    "--find-renames",
    "--name-status",
    `--max-count=${limit + 1}`,
    `--format=${FORMAT}`,
    "--",
    relPath,
  ])

  const commits: Commit[] = []
  let currentPath = relPath

  for (const chunk of out.split(REC).slice(1)) {
    const fields = chunk.split(SEP)
    const [sha, short, authorName, authorEmail, authoredAt, committedAt, parents, subject, body] =
      fields
    if (!sha || !short) continue

    const statuses = fields
      .slice(9)
      .join(SEP)
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => line.split("\t"))

    const rename = statuses.find((entry) => /^[RC]\d*$/.test(entry[0] ?? "") && entry[2] === currentPath)
      ?? statuses.find((entry) => /^[RC]\d*$/.test(entry[0] ?? ""))
    const direct = statuses.find((entry) => entry[1] === currentPath) ?? statuses[0]

    const status = rename?.[0] ?? direct?.[0] ?? "M"
    const previousPath = rename?.[1]
    const similarity = rename ? Number.parseInt(status.slice(1), 10) : Number.NaN

    commits.push({
      sha,
      short,
      authorName: authorName ?? "",
      authorEmail: authorEmail ?? "",
      authoredAt: authoredAt ?? "",
      committedAt: committedAt ?? "",
      parents: (parents ?? "").split(" ").filter(Boolean),
      subject: subject ?? "",
      body: (body ?? "").trim(),
      path: currentPath,
      previousPath,
      kind: parseKind(status),
      similarity: Number.isNaN(similarity) ? undefined : similarity,
      isMerge: (parents ?? "").split(" ").filter(Boolean).length > 1,
    })

    if (previousPath) currentPath = previousPath
  }

  const truncated = commits.length > limit
  return { commits: truncated ? commits.slice(0, limit) : commits, truncated }
}

/**
 * Patch a commit applied to the file. Both paths are passed across a rename so
 * git pairs them instead of reporting a delete and an unrelated add.
 */
export async function commitPatch(
  repo: string,
  sha: string,
  path: string,
  previousPath?: string,
): Promise<{ patch: string; binary: boolean; truncated: boolean }> {
  assertArgument(sha, "commit")
  assertArgument(path, "path")

  const revList = await git(repo, ["rev-list", "--parents", "-n", "1", sha])
  const firstParent = revList.trim().split(/\s+/)[1] ?? EMPTY_TREE

  const paths = previousPath && previousPath !== path ? [previousPath, path] : [path]
  const raw = await git(repo, [
    "diff",
    "--find-renames",
    "--patch",
    firstParent,
    sha,
    "--",
    ...paths,
  ])

  const { text, truncated } = truncate(raw)
  return { patch: text, binary: /^Binary files /m.test(raw), truncated }
}

/**
 * One directory level at `ref`. `ls-tree <ref>:<dir>` yields bare names, and `-z`
 * keeps paths literal instead of git's quoted form for spaces and non-ASCII.
 */
export async function listTree(repo: string, ref: string, dir: string): Promise<TreeEntry[]> {
  assertArgument(ref, "ref")

  const out = await git(repo, [
    "ls-tree",
    "-z",
    `${ref}:${dir}`,
    "--format=%(objecttype)%x09%(path)",
  ])

  const entries: TreeEntry[] = []
  for (const record of out.split("\0")) {
    if (!record) continue
    const tab = record.indexOf("\t")
    const type = record.slice(0, tab)
    const name = record.slice(tab + 1)
    // Submodules come back as `commit` and cannot be walked or read here.
    if (type !== "blob" && type !== "tree") continue
    entries.push({ name, path: dir ? `${dir}/${name}` : name, type })
  }

  return entries.sort((a, b) =>
    a.type === b.type ? a.name.localeCompare(b.name) : a.type === "tree" ? -1 : 1,
  )
}

/** Keyed by commit sha, so it self-invalidates when a branch moves on. */
const fileIndex = new Map<string, string[]>()
const MAX_INDEXED_REFS = 8

async function trackedFiles(repo: string, ref: string): Promise<string[]> {
  const sha = (await git(repo, ["rev-parse", "--verify", `${ref}^{commit}`])).trim()

  const cached = fileIndex.get(sha)
  if (cached) return cached

  const out = await git(repo, ["ls-tree", "-r", "-z", "--name-only", sha])
  const paths = out.split("\0").filter(Boolean)

  if (fileIndex.size >= MAX_INDEXED_REFS) fileIndex.clear()
  fileIndex.set(sha, paths)
  return paths
}

export async function findFiles(
  repo: string,
  ref: string,
  query: string,
  limit: number,
): Promise<{ matches: string[]; total: number }> {
  assertArgument(ref, "ref")
  const paths = await trackedFiles(repo, ref)
  const needle = query.trim().toLowerCase()
  if (!needle) return { matches: [], total: paths.length }

  const scored: { path: string; rank: number }[] = []
  for (const path of paths) {
    const at = path.toLowerCase().indexOf(needle)
    if (at === -1) continue
    // A hit in the file name beats one buried in a parent directory.
    const inName = at > path.lastIndexOf("/")
    scored.push({ path, rank: (inName ? 0 : 1000) + path.length })
  }

  scored.sort((a, b) => a.rank - b.rank || a.path.localeCompare(b.path))
  return { matches: scored.slice(0, limit).map((entry) => entry.path), total: paths.length }
}

export async function blobAt(
  repo: string,
  sha: string,
  path: string,
): Promise<{ content: string | null; missingReason?: string; truncated: boolean }> {
  assertArgument(sha, "commit")
  assertArgument(path, "path")
  try {
    const raw = await git(repo, ["show", `${sha}:${path}`])
    const { text, truncated } = truncate(raw)
    return { content: text, truncated }
  } catch (error) {
    return {
      content: null,
      missingReason: error instanceof GitError ? error.message : String(error),
      truncated: false,
    }
  }
}
