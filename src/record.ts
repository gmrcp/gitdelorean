import { mkdir, readFile, writeFile } from "node:fs/promises"
import { homedir } from "node:os"
import { dirname, join } from "node:path"

export interface ServerRecord {
  port: number
  token: string
  pid: number
}

const RECORD_PATH = join(homedir(), ".config", "zed-file-history", "server.json")

export async function readRecord(): Promise<ServerRecord | null> {
  try {
    return JSON.parse(await readFile(RECORD_PATH, "utf8")) as ServerRecord
  } catch {
    return null
  }
}

export async function writeRecord(record: ServerRecord): Promise<void> {
  await mkdir(dirname(RECORD_PATH), { recursive: true })
  await writeFile(RECORD_PATH, JSON.stringify(record, null, 2), { mode: 0o600 })
}
