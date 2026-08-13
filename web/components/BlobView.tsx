import hljs from "highlight.js/lib/common"
import { useMemo } from "react"

interface Props {
  content: string | null
  missingReason?: string
  path: string
  truncated: boolean
}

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

function languageFor(path: string): string | undefined {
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
function splitHighlightedLines(html: string): string[] {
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

export function BlobView({ content, missingReason, path, truncated }: Props): React.JSX.Element {
  const lines = useMemo(() => {
    if (content === null) return []
    const language = languageFor(path)
    const highlighted = language
      ? hljs.highlight(content, { language, ignoreIllegals: true }).value
      : hljs.highlightAuto(content).value
    return splitHighlightedLines(highlighted)
  }, [content, path])

  if (content === null) {
    return (
      <p className="empty">
        The file does not exist at this commit.
        {missingReason && <code className="empty-detail">{missingReason}</code>}
      </p>
    )
  }

  return (
    <div className="blob">
      {truncated && <p className="empty">File truncated for display.</p>}
      <table className="blob-table hljs">
        <tbody>
          {lines.map((line, index) => (
            <tr key={index}>
              <td className="gutter">{index + 1}</td>
              <td
                className="line-content"
                dangerouslySetInnerHTML={{ __html: line || "&nbsp;" }}
              />
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
