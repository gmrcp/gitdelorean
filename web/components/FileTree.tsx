import { useCallback, useEffect, useRef, useState } from "react"
import type { TreeEntry } from "../../shared/types"
import { findFiles, getTree } from "../api"
import { splitPath } from "../format"

interface Props {
  repo: string
  refName: string
  selected: string
  onSelect: (path: string) => void
}

const SEARCH_DEBOUNCE_MS = 150

function ancestorsOf(path: string): string[] {
  const parts = path.split("/").slice(0, -1)
  return parts.map((_, index) => parts.slice(0, index + 1).join("/"))
}

export function FileTree({ repo, refName, selected, onSelect }: Props): React.JSX.Element {
  const [children, setChildren] = useState<Map<string, TreeEntry[]>>(new Map())
  const [expanded, setExpanded] = useState<Set<string>>(new Set())
  const [query, setQuery] = useState("")
  const [matches, setMatches] = useState<string[] | null>(null)
  const [total, setTotal] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  const loaded = useRef<Map<string, TreeEntry[]>>(new Map())
  loaded.current = children

  const load = useCallback(
    async (dir: string): Promise<void> => {
      if (loaded.current.has(dir)) return
      const { entries } = await getTree(repo, refName, dir)
      setChildren((previous) => new Map(previous).set(dir, entries))
    },
    [repo, refName],
  )

  // Reset and reveal the current file whenever the repo or branch changes.
  useEffect(() => {
    if (!repo || !refName) return
    let stale = false
    loaded.current = new Map()
    setChildren(new Map())

    const reveal = ancestorsOf(selected)
    Promise.all(["", ...reveal].map((dir) => getTree(repo, refName, dir).then(({ entries }) => [dir, entries] as const)))
      .then((pairs) => {
        if (stale) return
        setChildren(new Map(pairs))
        setExpanded(new Set(reveal))
        setError(null)
      })
      .catch((cause: unknown) => !stale && setError(String(cause)))

    return () => {
      stale = true
    }
    // Deliberately not keyed on `selected`: it seeds which directories to reveal,
    // but re-running on every file click would collapse ones opened by hand.
  }, [repo, refName])

  useEffect(() => {
    const needle = query.trim()
    if (!needle) {
      setMatches(null)
      return
    }

    let stale = false
    const timer = setTimeout(() => {
      findFiles(repo, refName, needle)
        .then((result) => {
          if (stale) return
          setMatches(result.matches)
          setTotal(result.total)
        })
        .catch((cause: unknown) => !stale && setError(String(cause)))
    }, SEARCH_DEBOUNCE_MS)

    return () => {
      stale = true
      clearTimeout(timer)
    }
  }, [query, repo, refName])

  const toggle = (dir: string): void => {
    setExpanded((previous) => {
      const next = new Set(previous)
      if (next.has(dir)) next.delete(dir)
      else {
        next.add(dir)
        void load(dir)
      }
      return next
    })
  }

  const renderDir = (dir: string, depth: number): React.JSX.Element[] => {
    const entries = children.get(dir)
    if (!entries) return []

    return entries.flatMap((entry) => {
      const indent = { paddingLeft: `${depth * 12 + 8}px` }

      if (entry.type === "tree") {
        const isOpen = expanded.has(entry.path)
        return [
          <li key={entry.path}>
            <button type="button" className="tree-row" style={indent} onClick={() => toggle(entry.path)}>
              <span className="tree-caret" data-open={isOpen}>
                ▸
              </span>
              {entry.name}
            </button>
          </li>,
          ...(isOpen ? renderDir(entry.path, depth + 1) : []),
        ]
      }

      return [
        <li key={entry.path}>
          <button
            type="button"
            className="tree-row tree-row--file"
            style={{ paddingLeft: `${depth * 12 + 22}px` }}
            data-selected={entry.path === selected}
            onClick={() => onSelect(entry.path)}
          >
            {entry.name}
          </button>
        </li>,
      ]
    })
  }

  return (
    <div className="tree">
      <input
        ref={inputRef}
        type="text"
        className="tree-search"
        placeholder="Search files…"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        onKeyDown={(event) => event.key === "Escape" && setQuery("")}
      />

      {error && <p className="tree-error">{error}</p>}

      {matches ? (
        <>
          <p className="tree-meta">
            {matches.length === 0
              ? `No match in ${total} files`
              : `${matches.length} of ${total} files`}
          </p>
          <ul className="tree-list">
            {matches.map((path) => {
              const { dir, name } = splitPath(path)
              return (
                <li key={path}>
                  <button
                    type="button"
                    className="tree-row tree-row--result"
                    data-selected={path === selected}
                    onClick={() => onSelect(path)}
                    title={path}
                  >
                    <span className="result-name">{name}</span>
                    <span className="result-dir">{dir}</span>
                  </button>
                </li>
              )
            })}
          </ul>
        </>
      ) : (
        <ul className="tree-list">{renderDir("", 0)}</ul>
      )}
    </div>
  )
}
