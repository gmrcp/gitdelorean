import { Fragment, useEffect, useRef } from "react"
import type { Commit } from "../../shared/types"
import { absoluteTime, authorHue, relativeTime } from "../format"

interface Props {
  commits: Commit[]
  selected: number
  truncated: boolean
  onSelect: (index: number) => void
}

const KIND_LABEL: Record<Commit["kind"], string> = {
  added: "added",
  modified: "modified",
  deleted: "deleted",
  renamed: "renamed",
  copied: "copied",
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/)
  const first = parts[0]?.[0] ?? "?"
  const last = parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? "") : ""
  return (first + last).toUpperCase()
}

function Transfer({ commit }: { commit: Commit }): React.JSX.Element {
  return (
    <li className="transfer" aria-label={`Moved from ${commit.previousPath} to ${commit.path}`}>
      <span className="rail">
        <span className="rail-line rail-line--dashed" />
        <span className="rail-jog" />
      </span>
      <span className="transfer-body">
        <span className="transfer-title">
          {commit.kind === "copied" ? "Copied from" : "Moved from"}
          {typeof commit.similarity === "number" && (
            <em className="transfer-similarity">{commit.similarity}% similar</em>
          )}
        </span>
        <code className="transfer-path">{commit.previousPath}</code>
      </span>
    </li>
  )
}

export function CommitGraph({ commits, selected, truncated, onSelect }: Props): React.JSX.Element {
  const listRef = useRef<HTMLOListElement>(null)

  useEffect(() => {
    const node = listRef.current?.querySelector<HTMLElement>('[data-selected="true"]')
    node?.scrollIntoView({ block: "nearest" })
  }, [selected])

  return (
    <ol className="commits" ref={listRef}>
      {commits.map((commit, index) => {
        const hue = authorHue(commit.authorEmail)
        const isLast = index === commits.length - 1 && !commit.previousPath && !truncated

        return (
          <Fragment key={commit.sha}>
            <li
              className="commit"
              data-selected={index === selected}
              data-kind={commit.kind}
              style={{ "--hue": hue } as React.CSSProperties}
              onClick={() => onSelect(index)}
            >
              <span className="rail">
                <span
                  className="rail-line"
                  data-first={index === 0}
                  data-last={isLast}
                />
                <span className="node" data-merge={commit.isMerge} />
              </span>

              <span className="commit-body">
                <span className="commit-subject">{commit.subject}</span>
                <span className="commit-meta">
                  <span className="avatar" title={commit.authorEmail}>
                    {initials(commit.authorName)}
                  </span>
                  <span className="commit-author">{commit.authorName}</span>
                  <time dateTime={commit.authoredAt} title={absoluteTime(commit.authoredAt)}>
                    {relativeTime(commit.authoredAt)}
                  </time>
                  <code className="sha">{commit.short}</code>
                  <span className="kind-badge">{KIND_LABEL[commit.kind]}</span>
                  {commit.isMerge && <span className="kind-badge kind-badge--merge">merge</span>}
                </span>
              </span>
            </li>

            {commit.previousPath && <Transfer commit={commit} />}
          </Fragment>
        )
      })}

      {truncated && <li className="commits-truncated">Older commits not loaded</li>}
    </ol>
  )
}
