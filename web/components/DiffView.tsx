import { useMemo } from "react"
import { countChanges, type DiffHunk, parsePatch } from "../diff"
import { detectLanguage, highlightToLines, languageFor } from "../highlight"

interface Props {
  patch: string
  binary: boolean
  truncated: boolean
  path: string
  highlight: boolean
}

/**
 * Highlighting each diff line on its own would break every construct spanning
 * more than one line, so a hunk is rebuilt into its pre- and post-image, each
 * highlighted whole, then split back apart. A construct opened above the hunk
 * still starts mid-token, which is the limit of what a patch alone can support.
 */
function highlightHunk(hunk: DiffHunk, language: string): (string | null)[] {
  const before: string[] = []
  const after: string[] = []
  const origin: ({ side: "before" | "after"; index: number } | null)[] = []

  for (const line of hunk.lines) {
    if (line.kind === "del") {
      origin.push({ side: "before", index: before.length })
      before.push(line.text)
    } else if (line.kind === "add") {
      origin.push({ side: "after", index: after.length })
      after.push(line.text)
    } else if (line.kind === "context") {
      origin.push({ side: "after", index: after.length })
      before.push(line.text)
      after.push(line.text)
    } else {
      origin.push(null)
    }
  }

  const beforeLines = highlightToLines(before.join("\n"), language)
  const afterLines = highlightToLines(after.join("\n"), language)

  return origin.map((at) => {
    if (!at) return null
    return (at.side === "before" ? beforeLines : afterLines)[at.index] ?? null
  })
}

export function DiffView({ patch, binary, truncated, path, highlight }: Props): React.JSX.Element {
  const files = useMemo(() => parsePatch(patch), [patch])
  const language = useMemo(() => {
    const known = languageFor(path)
    if (known) return known
    // Detect once across the whole patch, so extensionless files still highlight
    // and every hunk agrees on the grammar.
    const sample = files
      .flatMap((file) => file.hunks.flatMap((hunk) => hunk.lines.map((line) => line.text)))
      .join("\n")
    return sample ? detectLanguage(sample) : undefined
  }, [files, path])

  const highlighted = useMemo(() => {
    if (!highlight || !language) return null
    return files.map((file) => file.hunks.map((hunk) => highlightHunk(hunk, language)))
  }, [files, language, highlight])

  if (binary) return <p className="empty">Binary file — no textual diff.</p>
  if (files.length === 0) return <p className="empty">No changes to this file in this commit.</p>

  const { added, removed } = countChanges(files)

  return (
    <div className="diff">
      <div className="diff-summary">
        <span className="stat stat--add">+{added}</span>
        <span className="stat stat--del">−{removed}</span>
        {truncated && <span className="stat stat--warn">truncated</span>}
      </div>

      {added === 0 && removed === 0 && (
        <p className="empty">The file moved without any change to its contents.</p>
      )}

      {files.map((file, fileIndex) => (
        <div className="diff-file" key={`${file.from}:${file.to}:${fileIndex}`}>
          {file.hunks.map((hunk, hunkIndex) => (
            <table className="hunk" key={hunkIndex}>
              <tbody>
                <tr className="hunk-header">
                  <td className="gutter" colSpan={2} />
                  <td>{hunk.header || "…"}</td>
                </tr>
                {hunk.lines.map((line, lineIndex) => {
                  const html = highlighted?.[fileIndex]?.[hunkIndex]?.[lineIndex]
                  return (
                    <tr className={`line line--${line.kind}`} key={lineIndex}>
                      <td className="gutter">{line.oldNumber ?? ""}</td>
                      <td className="gutter">{line.newNumber ?? ""}</td>
                      <td className="line-content">
                        <span className="line-marker">
                          {line.kind === "add" ? "+" : line.kind === "del" ? "−" : " "}
                        </span>
                        {html == null ? (
                          line.text || " "
                        ) : (
                          <span dangerouslySetInnerHTML={{ __html: html || "&nbsp;" }} />
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          ))}
        </div>
      ))}
    </div>
  )
}
