import { useEffect, useState } from "react"
import type { BlobResponse, HistoryResponse, PatchResponse, RepoInfo, Target } from "../shared/types"
import { getBlob, getHistory, getPatch, getRepo, getTarget } from "./api"
import { BlobView } from "./components/BlobView"
import { BranchPicker } from "./components/BranchPicker"
import { CommitGraph } from "./components/CommitGraph"
import { DiffView } from "./components/DiffView"
import { FileTree } from "./components/FileTree"
import { absoluteTime, relativeTime, splitPath } from "./format"

type View = "diff" | "file"

const POLL_MS = 2000

export function App(): React.JSX.Element {
  const [target, setTarget] = useState<Target | null>(null)
  const [repo, setRepo] = useState<RepoInfo | null>(null)
  const [ref, setRef] = useState("")
  /** Seeded from the CLI's target, then owned by the file tree. */
  const [path, setPath] = useState("")
  const [treeOpen, setTreeOpen] = useState(() => localStorage.getItem("file-tree") !== "closed")
  const [history, setHistory] = useState<HistoryResponse | null>(null)
  const [selected, setSelected] = useState(0)
  const [view, setView] = useState<View>("diff")
  const [patch, setPatch] = useState<PatchResponse | null>(null)
  const [blob, setBlob] = useState<BlobResponse | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(true)
  const [highlight, setHighlight] = useState(
    () => localStorage.getItem("syntax-highlight") !== "off",
  )

  useEffect(() => {
    localStorage.setItem("syntax-highlight", highlight ? "on" : "off")
  }, [highlight])

  useEffect(() => {
    localStorage.setItem("file-tree", treeOpen ? "open" : "closed")
  }, [treeOpen])

  // The CLI retargets this server when it is launched again from the editor.
  useEffect(() => {
    let seen = -1
    let stopped = false

    const poll = async (): Promise<void> => {
      try {
        const next = await getTarget()
        if (stopped || next.version === seen) return
        seen = next.version
        setTarget(next)
        setRef(next.ref)
        setPath(next.path)
        setError(null)
      } catch (cause) {
        if (!stopped) setError(String(cause))
      }
    }

    void poll()
    const timer = setInterval(() => void poll(), POLL_MS)
    return () => {
      stopped = true
      clearInterval(timer)
    }
  }, [])

  useEffect(() => {
    if (!target) return
    getRepo(target.repoRoot)
      .then(setRepo)
      .catch((cause: unknown) => setError(String(cause)))
  }, [target])

  useEffect(() => {
    if (!target || !ref || !path) return
    setBusy(true)
    let stale = false

    getHistory(target.repoRoot, path, ref)
      .then((next) => {
        if (stale) return
        setHistory(next)
        setSelected(0)
        setError(null)
      })
      .catch((cause: unknown) => {
        if (stale) return
        setHistory(null)
        setError(String(cause))
      })
      .finally(() => !stale && setBusy(false))

    return () => {
      stale = true
    }
  }, [target, ref, path])

  const commits = history?.commits ?? []
  const commit = commits[selected]

  useEffect(() => {
    if (!target || !commit) return
    let stale = false

    if (view === "diff") {
      setPatch(null)
      getPatch(target.repoRoot, commit.sha, commit.path, commit.previousPath)
        .then((next) => !stale && setPatch(next))
        .catch((cause: unknown) => !stale && setError(String(cause)))
    } else {
      setBlob(null)
      getBlob(target.repoRoot, commit.sha, commit.path)
        .then((next) => !stale && setBlob(next))
        .catch((cause: unknown) => !stale && setError(String(cause)))
    }

    return () => {
      stale = true
    }
  }, [target, commit, view])

  useEffect(() => {
    const total = commits.length

    const onKey = (event: KeyboardEvent): void => {
      if (event.metaKey || event.ctrlKey || event.altKey) return
      const tag = (event.target as HTMLElement | null)?.tagName
      if (tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA") return

      switch (event.key) {
        case "ArrowDown":
        case "ArrowRight":
        case "j":
          setSelected((index) => Math.min(index + 1, total - 1))
          break
        case "ArrowUp":
        case "ArrowLeft":
        case "k":
          setSelected((index) => Math.max(index - 1, 0))
          break
        case "Home":
          setSelected(0)
          break
        case "End":
          setSelected(Math.max(total - 1, 0))
          break
        case "d":
          setView("diff")
          return
        case "f":
          setView("file")
          return
        case "s":
          setHighlight((enabled) => !enabled)
          return
        case "e":
          setTreeOpen((open) => !open)
          return
        default:
          return
      }
      event.preventDefault()
    }

    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [commits.length])

  const { dir, name } = splitPath(path)

  return (
    <div className="app">
      <header className="header">
        <button
          type="button"
          className="tree-toggle"
          data-open={treeOpen}
          onClick={() => setTreeOpen((open) => !open)}
          title="Toggle file tree (e)"
          aria-label="Toggle file tree"
        >
          ☰
        </button>

        <div className="header-file">
          <h1 title={path}>
            <span className="path-dir">{dir}</span>
            <span className="path-name">{name}</span>
          </h1>
          {repo && <span className="repo-root">{repo.root}</span>}
        </div>

        <div className="header-controls">
          <BranchPicker value={ref} branches={repo?.branches ?? []} onSelect={setRef} />

          <div className="stepper">
            <button
              type="button"
              onClick={() => setSelected((index) => Math.max(index - 1, 0))}
              disabled={selected === 0}
              title="Newer commit (←)"
            >
              ←
            </button>
            <span className="position">
              {commits.length === 0 ? "0 / 0" : `${selected + 1} / ${commits.length}`}
            </span>
            <button
              type="button"
              onClick={() => setSelected((index) => Math.min(index + 1, commits.length - 1))}
              disabled={selected >= commits.length - 1}
              title="Older commit (→)"
            >
              →
            </button>
          </div>
        </div>
      </header>

      {error && <div className="banner banner--error">{error}</div>}

      <main className="panes" data-tree={treeOpen}>
        {treeOpen && target && (
          <section className="pane pane--tree">
            <FileTree repo={target.repoRoot} refName={ref} selected={path} onSelect={setPath} />
          </section>
        )}

        <section className="pane pane--graph">
          {busy && commits.length === 0 && <p className="empty">Reading history…</p>}
          {!busy && commits.length === 0 && !error && (
            <p className="empty">No commits touch this file on {ref}.</p>
          )}
          <CommitGraph
            commits={commits}
            selected={selected}
            truncated={history?.truncated ?? false}
            onSelect={setSelected}
          />
        </section>

        <section className="pane pane--detail">
          {commit ? (
            <>
              <div className="detail-head">
                <h2>{commit.subject}</h2>
                {commit.body && <pre className="detail-body">{commit.body}</pre>}
                <dl className="detail-meta">
                  <div>
                    <dt>Author</dt>
                    <dd>
                      {commit.authorName} <span className="muted">{commit.authorEmail}</span>
                    </dd>
                  </div>
                  <div>
                    <dt>Date</dt>
                    <dd title={commit.authoredAt}>
                      {absoluteTime(commit.authoredAt)}{" "}
                      <span className="muted">({relativeTime(commit.authoredAt)})</span>
                    </dd>
                  </div>
                  <div>
                    <dt>Commit</dt>
                    <dd>
                      <button
                        type="button"
                        className="sha-copy"
                        onClick={() => void navigator.clipboard.writeText(commit.sha)}
                        title="Copy full SHA"
                      >
                        <code>{commit.short}</code>
                      </button>
                    </dd>
                  </div>
                  <div>
                    <dt>Path at this commit</dt>
                    <dd>
                      <code>{commit.path}</code>
                    </dd>
                  </div>
                </dl>
              </div>

              <div className="tabs">
                <button
                  type="button"
                  data-active={view === "diff"}
                  onClick={() => setView("diff")}
                >
                  Diff <kbd>d</kbd>
                </button>
                <button
                  type="button"
                  data-active={view === "file"}
                  onClick={() => setView("file")}
                >
                  File at this commit <kbd>f</kbd>
                </button>

                <label className="toggle" title="Syntax highlighting (s)">
                  <input
                    type="checkbox"
                    checked={highlight}
                    onChange={(event) => setHighlight(event.target.checked)}
                  />
                  Syntax <kbd>s</kbd>
                </label>
              </div>

              <div className="content">
                {view === "diff" ? (
                  patch ? (
                    <DiffView
                      patch={patch.patch}
                      binary={patch.binary}
                      truncated={patch.truncated}
                      path={commit.path}
                      highlight={highlight}
                    />
                  ) : (
                    <p className="empty">Loading diff…</p>
                  )
                ) : blob ? (
                  <BlobView
                    content={blob.content}
                    missingReason={blob.missingReason}
                    path={commit.path}
                    truncated={blob.truncated}
                    highlight={highlight}
                  />
                ) : (
                  <p className="empty">Loading file…</p>
                )}
              </div>
            </>
          ) : (
            <p className="empty">Select a commit.</p>
          )}
        </section>
      </main>
    </div>
  )
}
