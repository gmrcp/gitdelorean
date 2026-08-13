#!/usr/bin/env node
import { spawn } from "node:child_process"
import { existsSync } from "node:fs"
import { dirname, isAbsolute, relative, resolve } from "node:path"
import { fileURLToPath } from "node:url"
import type { Target } from "../shared/types.js"
import { currentRef, resolveRepoRoot } from "./git.js"
import { readRecord, type ServerRecord } from "./record.js"

const SELF = fileURLToPath(import.meta.url)

interface Options {
  file: string
  ref?: string
}

function parseArgs(argv: string[]): Options {
  let file = ""
  let ref: string | undefined

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index]
    if (arg === "--ref" || arg === "--branch") {
      index += 1
      ref = argv[index]
    } else if (arg && !arg.startsWith("-")) {
      file = arg
    }
  }

  if (!file) {
    console.error("Usage: zed-file-history <file> [--ref <branch>]")
    process.exit(1)
  }
  return { file, ref }
}

async function buildTarget(options: Options): Promise<Omit<Target, "version">> {
  const absolute = isAbsolute(options.file) ? options.file : resolve(process.cwd(), options.file)
  if (!existsSync(absolute)) {
    console.error(`No such file: ${absolute}`)
    process.exit(1)
  }

  const repoRoot = await resolveRepoRoot(dirname(absolute))
  const path = relative(repoRoot, absolute)
  if (path.startsWith("..")) {
    console.error(`File is outside the repository at ${repoRoot}`)
    process.exit(1)
  }

  return { repoRoot, path, ref: options.ref ?? (await currentRef(repoRoot)) }
}

async function reachable(record: ServerRecord): Promise<boolean> {
  try {
    const response = await fetch(
      `http://127.0.0.1:${record.port}/api/ping?token=${record.token}`,
      { signal: AbortSignal.timeout(700) },
    )
    return response.ok
  } catch {
    return false
  }
}

/** Runs the server in a detached child so the launching terminal can close. */
function spawnServer(target: Omit<Target, "version">): Promise<ServerRecord> {
  return new Promise((done, fail) => {
    const child = spawn(process.execPath, [SELF, "--daemon", JSON.stringify(target)], {
      detached: true,
      stdio: ["ignore", "pipe", "ignore"],
    })

    const timer = setTimeout(() => fail(new Error("Server did not start in time")), 10_000)
    let buffered = ""

    child.stdout.on("data", (chunk: Buffer) => {
      buffered += chunk.toString()
      const newline = buffered.indexOf("\n")
      if (newline === -1) return

      clearTimeout(timer)
      const record = JSON.parse(buffered.slice(0, newline)) as ServerRecord
      child.stdout.destroy()
      child.unref()
      done(record)
    })

    child.on("error", fail)
  })
}

function openBrowser(url: string): void {
  const opener = process.platform === "darwin" ? "open" : "xdg-open"
  spawn(opener, [url], { detached: true, stdio: "ignore" }).unref()
}

async function main(): Promise<void> {
  const argv = process.argv.slice(2)

  if (argv[0] === "--daemon") {
    const { startServer } = await import("./server.js")
    const target = JSON.parse(argv[1] ?? "{}") as Omit<Target, "version">
    const { port, token } = await startServer(target)
    process.stdout.write(`${JSON.stringify({ port, token, pid: process.pid })}\n`)
    return
  }

  const target = await buildTarget(parseArgs(argv))

  let record = await readRecord()
  if (record && (await reachable(record))) {
    await fetch(`http://127.0.0.1:${record.port}/retarget?token=${record.token}`, {
      method: "POST",
      body: JSON.stringify(target),
    })
  } else {
    record = await spawnServer(target)
  }

  const url = `http://127.0.0.1:${record.port}/?token=${record.token}`
  openBrowser(url)
  console.log(url)
}

main().catch((error: unknown) => {
  console.error(String(error))
  process.exit(1)
})
