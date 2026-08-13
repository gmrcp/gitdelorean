// The full build, not highlight.js/lib/common: that bundles only ~37 grammars and
// silently omits Elixir, Zig, Nix and plenty more, which reads as "highlighting is
// broken" for exactly the languages an alias here promises to support.
import hljs from "highlight.js"

const ALIASES: Record<string, string> = {
  ts: "typescript",
  tsx: "typescript",
  js: "javascript",
  jsx: "javascript",
  mjs: "javascript",
  cjs: "javascript",
  ex: "elixir",
  exs: "elixir",
  rs: "rust",
  py: "python",
  rb: "ruby",
  yml: "yaml",
  sh: "bash",
  zsh: "bash",
  md: "markdown",
}

export function languageFor(path: string): string | undefined {
  const extension = path.slice(path.lastIndexOf(".") + 1).toLowerCase()
  const name = ALIASES[extension] ?? extension
  return hljs.getLanguage(name) ? name : undefined
}

const TOKEN = /(<span\b[^>]*>)|(<\/span>)|(\n)|([^<\n]+)|(<)/g

/**
 * highlight.js emits one HTML string whose spans run across newlines, so a plain
 * split would leave every line after a multi-line token unbalanced. Close the
 * open spans at each break and re-open them on the next line.
 */
export function splitHighlightedLines(html: string): string[] {
  const lines: string[] = []
  const open: string[] = []
  let buffer = ""

  for (const match of html.matchAll(TOKEN)) {
    const [, openTag, closeTag, newline, text, stray] = match
    if (openTag) {
      open.push(openTag)
      buffer += openTag
    } else if (closeTag) {
      open.pop()
      buffer += closeTag
    } else if (newline) {
      lines.push(buffer + "</span>".repeat(open.length))
      buffer = open.join("")
    } else {
      buffer += text ?? stray ?? ""
    }
  }

  lines.push(buffer + "</span>".repeat(open.length))
  return lines
}

export function highlightToLines(text: string, language: string): string[] {
  return splitHighlightedLines(hljs.highlight(text, { language, ignoreIllegals: true }).value)
}

export function autoHighlightToLines(text: string): string[] {
  return splitHighlightedLines(hljs.highlightAuto(text).value)
}

const DETECT_SAMPLE = 20_000

/** Auto-detection is capped because highlightAuto tries every grammar in turn. */
export function detectLanguage(sample: string): string | undefined {
  return hljs.highlightAuto(sample.slice(0, DETECT_SAMPLE)).language
}
