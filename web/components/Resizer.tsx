import { useEffect, useRef, useState } from "react"

interface Props {
  onResize: (deltaX: number) => void
  onReset: () => void
  label: string
}

export function Resizer({ onResize, onReset, label }: Props): React.JSX.Element {
  const [dragging, setDragging] = useState(false)
  const lastX = useRef(0)

  // Tracked on the window rather than the handle: a fast drag outruns a 6px
  // element, and the pointer must keep steering the column once it has.
  useEffect(() => {
    if (!dragging) return

    const onMove = (event: PointerEvent): void => {
      const delta = event.clientX - lastX.current
      if (delta === 0) return
      lastX.current = event.clientX
      onResize(delta)
    }
    const stop = (): void => setDragging(false)

    window.addEventListener("pointermove", onMove)
    window.addEventListener("pointerup", stop)
    window.addEventListener("pointercancel", stop)
    return () => {
      window.removeEventListener("pointermove", onMove)
      window.removeEventListener("pointerup", stop)
      window.removeEventListener("pointercancel", stop)
    }
  }, [dragging, onResize])

  return (
    <div
      className="resizer"
      role="separator"
      aria-orientation="vertical"
      aria-label={label}
      data-dragging={dragging}
      onDoubleClick={onReset}
      onPointerDown={(event) => {
        event.preventDefault()
        lastX.current = event.clientX
        setDragging(true)
      }}
    >
      <span className="resizer-grip" />
    </div>
  )
}
