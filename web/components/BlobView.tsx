import { useMemo } from "react"
import { autoHighlightToLines, highlightToLines, languageFor } from "../highlight"

interface Props {
  content: string | null
  missingReason?: string
  path: string
  truncated: boolean
  highlight: boolean
}

export function BlobView({
  content,
  missingReason,
  path,
  truncated,
  highlight,
}: Props): React.JSX.Element {
  const lines = useMemo(() => {
    if (content === null) return []
    if (!highlight) return content.split("\n")
    const language = languageFor(path)
    return language ? highlightToLines(content, language) : autoHighlightToLines(content)
  }, [content, path, highlight])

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
      <table className="blob-table">
        <tbody>
          {lines.map((line, index) => (
            <tr key={index}>
              <td className="gutter">{index + 1}</td>
              {highlight ? (
                <td
                  className="line-content"
                  dangerouslySetInnerHTML={{ __html: line || "&nbsp;" }}
                />
              ) : (
                <td className="line-content">{line || " "}</td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
