const UNITS: [limit: number, seconds: number, name: Intl.RelativeTimeFormatUnit][] = [
  [60, 1, "second"],
  [3600, 60, "minute"],
  [86_400, 3600, "hour"],
  [2_592_000, 86_400, "day"],
  [31_536_000, 2_592_000, "month"],
  [Number.POSITIVE_INFINITY, 31_536_000, "year"],
]

const relative = new Intl.RelativeTimeFormat(undefined, { numeric: "auto" })

const absolute = new Intl.DateTimeFormat(undefined, {
  dateStyle: "medium",
  timeStyle: "short",
})

export function relativeTime(iso: string): string {
  const elapsed = (Date.now() - new Date(iso).getTime()) / 1000
  for (const [limit, seconds, name] of UNITS) {
    if (elapsed < limit) return relative.format(-Math.round(elapsed / seconds), name)
  }
  return iso
}

export function absoluteTime(iso: string): string {
  return absolute.format(new Date(iso))
}

/** Stable hue per author so the graph reads as a diagram rather than a list. */
export function authorHue(email: string): number {
  let hash = 0
  for (let index = 0; index < email.length; index += 1) {
    hash = (hash * 31 + email.charCodeAt(index)) | 0
  }
  return Math.abs(hash) % 360
}

export function splitPath(path: string): { dir: string; name: string } {
  const index = path.lastIndexOf("/")
  return index === -1
    ? { dir: "", name: path }
    : { dir: path.slice(0, index + 1), name: path.slice(index + 1) }
}
