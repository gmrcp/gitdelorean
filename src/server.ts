import { randomBytes } from "node:crypto"
import { createReadStream } from "node:fs"
import { stat } from "node:fs/promises"
import { createServer, type IncomingMessage, type ServerResponse } from "node:http"
import { dirname, extname, join, normalize, resolve } from "node:path"
import { fileURLToPath } from "node:url"
import type { Target } from "../shared/types.js"
import {
  blobAt,
  commitPatch,
  currentRef,
  fileHistory,
  findFiles,
  GitError,
  listBranches,
  listTree,
} from "./git.js"
import { writeRecord } from "./record.js"

const WEB_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "web")

const CONTENT_TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".json": "application/json; charset=utf-8",
}

const IDLE_SHUTDOWN_MS = 60 * 60 * 1000

let target: Target | null = null
let version = 0

export function setTarget(next: Omit<Target, "version">): Target {
  version += 1
  target = { ...next, version }
  return target
}

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  const payload = JSON.stringify(body)
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
  })
  res.end(payload)
}

/**
 * The server exposes repository contents on the loopback interface, so any page
 * the user visits could otherwise read it. The token gates the API and the Host
 * check rejects DNS-rebinding, which resolves an attacker domain to 127.0.0.1.
 */
function authorize(req: IncomingMessage, url: URL, token: string): boolean {
  const host = (req.headers.host ?? "").split(":")[0]
  if (host !== "127.0.0.1" && host !== "localhost") return false
  return url.searchParams.get("token") === token || req.headers["x-fh-token"] === token
}

async function serveStatic(url: URL, res: ServerResponse): Promise<void> {
  const requested = normalize(decodeURIComponent(url.pathname)).replace(/^(\.\.[/\\])+/, "")
  let filePath = join(WEB_ROOT, requested)

  try {
    if (!filePath.startsWith(WEB_ROOT)) throw new Error("outside web root")
    const info = await stat(filePath)
    if (info.isDirectory()) filePath = join(filePath, "index.html")
  } catch {
    filePath = join(WEB_ROOT, "index.html")
  }

  try {
    await stat(filePath)
  } catch {
    res.writeHead(404).end("Not found")
    return
  }

  res.writeHead(200, {
    "content-type": CONTENT_TYPES[extname(filePath)] ?? "application/octet-stream",
  })
  createReadStream(filePath).pipe(res)
}

function requireParam(url: URL, name: string): string {
  const value = url.searchParams.get(name)
  if (!value) throw new GitError(`Missing parameter: ${name}`)
  return value
}

async function handleApi(url: URL, res: ServerResponse): Promise<void> {
  const route = url.pathname.replace(/^\/api\//, "")

  if (route === "ping") return sendJson(res, 200, { ok: true })

  if (route === "target") {
    if (!target) return sendJson(res, 404, { error: "No file targeted yet" })
    return sendJson(res, 200, target)
  }

  const repo = url.searchParams.get("repo") ?? target?.repoRoot
  if (!repo) return sendJson(res, 400, { error: "No repository" })

  switch (route) {
    case "repo": {
      const [ref, branches] = await Promise.all([currentRef(repo), listBranches(repo)])
      return sendJson(res, 200, { root: repo, currentRef: ref, branches })
    }
    case "history": {
      const path = requireParam(url, "path")
      const ref = requireParam(url, "ref")
      const limit = Number.parseInt(url.searchParams.get("limit") ?? "400", 10)
      const { commits, truncated } = await fileHistory(repo, path, ref, limit)
      return sendJson(res, 200, { path, ref, commits, truncated })
    }
    case "patch": {
      const result = await commitPatch(
        repo,
        requireParam(url, "sha"),
        requireParam(url, "path"),
        url.searchParams.get("previousPath") ?? undefined,
      )
      return sendJson(res, 200, result)
    }
    case "blob": {
      const result = await blobAt(repo, requireParam(url, "sha"), requireParam(url, "path"))
      return sendJson(res, 200, result)
    }
    case "tree": {
      const entries = await listTree(repo, requireParam(url, "ref"), url.searchParams.get("dir") ?? "")
      return sendJson(res, 200, { entries })
    }
    case "find": {
      const limit = Number.parseInt(url.searchParams.get("limit") ?? "200", 10)
      const result = await findFiles(
        repo,
        requireParam(url, "ref"),
        url.searchParams.get("q") ?? "",
        limit,
      )
      return sendJson(res, 200, result)
    }
    default:
      return sendJson(res, 404, { error: `Unknown route: ${route}` })
  }
}

export async function startServer(initial: Omit<Target, "version">): Promise<{
  port: number
  token: string
}> {
  setTarget(initial)
  const token = randomBytes(24).toString("hex")

  let idleTimer: NodeJS.Timeout
  const resetIdle = (): void => {
    clearTimeout(idleTimer)
    idleTimer = setTimeout(() => process.exit(0), IDLE_SHUTDOWN_MS)
    idleTimer.unref()
  }

  const server = createServer((req, res) => {
    resetIdle()
    const url = new URL(req.url ?? "/", `http://${req.headers.host ?? "127.0.0.1"}`)

    if (url.pathname.startsWith("/api/")) {
      if (!authorize(req, url, token)) return sendJson(res, 403, { error: "Forbidden" })
      handleApi(url, res).catch((error: unknown) => {
        sendJson(res, error instanceof GitError ? 400 : 500, { error: String(error) })
      })
      return
    }

    if (req.method === "POST" && url.pathname === "/retarget") {
      if (!authorize(req, url, token)) return sendJson(res, 403, { error: "Forbidden" })
      let body = ""
      req.on("data", (chunk) => (body += chunk))
      req.on("end", () => {
        try {
          sendJson(res, 200, setTarget(JSON.parse(body) as Omit<Target, "version">))
        } catch (error) {
          sendJson(res, 400, { error: String(error) })
        }
      })
      return
    }

    serveStatic(url, res).catch(() => res.writeHead(500).end("Internal error"))
  })

  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done))
  resetIdle()

  const address = server.address()
  if (!address || typeof address === "string") throw new Error("Failed to bind server")

  await writeRecord({ port: address.port, token, pid: process.pid })
  return { port: address.port, token }
}
