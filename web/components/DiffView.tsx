import { countChanges, parsePatch } from "../diff"

interface Props {
  patch: string
  binary: boolean
  truncated: boolean
}

export function DiffView({ patch, binary, truncated }: Props): React.JSX.Element {
  if (binary) return <p className="empty">Binary file — no textual diff.</p>

  const files = parsePatch(patch)
  if (files.length === 0) return <p className="empty">No changes to this file in this commit.</p>

  const { added, removed } = countChanges(files)
  const pureMove = added === 0 && removed === 0

  return (
    <div className="diff">
      <div className="diff-summary">
        <span className="stat stat--add">+{added}</span>
        <span className="stat stat--del">−{removed}</span>
        {truncated && <span className="stat stat--warn">truncated</span>}
      </div>

      {pureMove && (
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
                {hunk.lines.map((line, lineIndex) => (
                  <tr className={`line line--${line.kind}`} key={lineIndex}>
                    <td className="gutter">{line.oldNumber ?? ""}</td>
                    <td className="gutter">{line.newNumber ?? ""}</td>
                    <td className="line-content">
                      <span className="line-marker">
                        {line.kind === "add" ? "+" : line.kind === "del" ? "−" : " "}
                      </span>
                      {line.text || " "}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ))}
        </div>
      ))}
    </div>
  )
}
