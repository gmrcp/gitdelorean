export type ChangeKind = "added" | "modified" | "deleted" | "renamed" | "copied"

export interface Commit {
  sha: string
  short: string
  authorName: string
  authorEmail: string
  authoredAt: string
  committedAt: string
  parents: string[]
  subject: string
  body: string
  /** Path the file had *at* this commit. Blob lookups fail with any other path. */
  path: string
  /** Path the file had before this commit, when it renamed or copied the file. */
  previousPath?: string
  kind: ChangeKind
  similarity?: number
  isMerge: boolean
}

export interface Target {
  repoRoot: string
  /** Repo-relative path of the file as it exists at the tip of `ref`. */
  path: string
  ref: string
  /** Bumped whenever the CLI retargets a running server, so the page can refresh. */
  version: number
}

export interface RepoInfo {
  root: string
  currentRef: string
  branches: string[]
}

export interface HistoryResponse {
  path: string
  ref: string
  commits: Commit[]
  truncated: boolean
}

export interface PatchResponse {
  patch: string
  binary: boolean
  truncated: boolean
}

export interface TreeEntry {
  name: string
  path: string
  type: "blob" | "tree"
}

export interface TreeResponse {
  entries: TreeEntry[]
}

export interface FindResponse {
  matches: string[]
  /** Total tracked files at this ref, so the UI can say how much it searched. */
  total: number
}

export interface BlobResponse {
  content: string | null
  /** Set when the blob does not exist at this commit, e.g. the commit deleted the file. */
  missingReason?: string
  truncated: boolean
}
