import { useEffect, useMemo, useRef, useState } from "react"

interface Props {
  value: string
  branches: string[]
  onSelect: (branch: string) => void
}

const VISIBLE = 300

export function BranchPicker({ value, branches, onSelect }: Props): React.JSX.Element {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState("")
  const [active, setActive] = useState(0)
  const rootRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  const matches = useMemo(() => {
    const needle = query.trim().toLowerCase()
    const hits = needle ? branches.filter((b) => b.toLowerCase().includes(needle)) : branches
    return hits.slice(0, VISIBLE)
  }, [branches, query])

  useEffect(() => {
    if (!open) return
    inputRef.current?.focus()

    const onPointerDown = (event: MouseEvent): void => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener("mousedown", onPointerDown)
    return () => document.removeEventListener("mousedown", onPointerDown)
  }, [open])

  useEffect(() => setActive(0), [query])

  const choose = (branch: string): void => {
    onSelect(branch)
    setOpen(false)
    setQuery("")
  }

  const onKeyDown = (event: React.KeyboardEvent<HTMLInputElement>): void => {
    if (event.key === "ArrowDown") setActive((index) => Math.min(index + 1, matches.length - 1))
    else if (event.key === "ArrowUp") setActive((index) => Math.max(index - 1, 0))
    else if (event.key === "Enter" && matches[active]) choose(matches[active])
    else if (event.key === "Escape") setOpen(false)
    else return
    event.preventDefault()
  }

  return (
    <div className="branch-picker" ref={rootRef}>
      <button type="button" className="branch-button" onClick={() => setOpen((v) => !v)}>
        <span className="branch-label">Branch</span>
        <code>{value}</code>
        <span className="branch-caret">▾</span>
      </button>

      {open && (
        <div className="branch-popover">
          <input
            ref={inputRef}
            type="text"
            className="branch-search"
            placeholder={`Search ${branches.length} branches…`}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={onKeyDown}
          />
          <ul className="branch-list">
            {matches.map((branch, index) => (
              <li key={branch}>
                <button
                  type="button"
                  data-active={index === active}
                  data-current={branch === value}
                  onMouseEnter={() => setActive(index)}
                  onClick={() => choose(branch)}
                >
                  {branch}
                </button>
              </li>
            ))}
            {matches.length === 0 && <li className="branch-empty">No branch matches “{query}”</li>}
          </ul>
        </div>
      )}
    </div>
  )
}
