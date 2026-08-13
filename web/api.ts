import type {
  BlobResponse,
  HistoryResponse,
  PatchResponse,
  RepoInfo,
  Target,
} from "../shared/types"

const token = new URLSearchParams(window.location.search).get("token") ?? ""

async function api<T>(route: string, params: Record<string, string | undefined> = {}): Promise<T> {
  const search = new URLSearchParams({ token })
  for (const [key, value] of Object.entries(params)) {
    if (value) search.set(key, value)
  }

  const response = await fetch(`/api/${route}?${search.toString()}`)
  const body = (await response.json()) as T & { error?: string }
  if (!response.ok) throw new Error(body.error ?? response.statusText)
  return body
}

export const getTarget = (): Promise<Target> => api<Target>("target")

export const getRepo = (repo: string): Promise<RepoInfo> => api<RepoInfo>("repo", { repo })

export const getHistory = (repo: string, path: string, ref: string): Promise<HistoryResponse> =>
  api<HistoryResponse>("history", { repo, path, ref })

export const getPatch = (
  repo: string,
  sha: string,
  path: string,
  previousPath?: string,
): Promise<PatchResponse> => api<PatchResponse>("patch", { repo, sha, path, previousPath })

export const getBlob = (repo: string, sha: string, path: string): Promise<BlobResponse> =>
  api<BlobResponse>("blob", { repo, sha, path })
