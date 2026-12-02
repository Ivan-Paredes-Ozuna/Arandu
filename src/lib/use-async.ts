import { useCallback, useEffect, useRef, useState } from "react"

export type AsyncState<T> =
  | { status: "loading" }
  | { status: "error"; error: Error }
  | { status: "ready"; data: T }

/** Ejecuta `load` al montar (y cada vez que cambian `deps`) y expone su estado. */
export function useAsync<T>(load: () => Promise<T>, deps: unknown[] = []) {
  const [state, setState] = useState<AsyncState<T>>({ status: "loading" })
  const [attempt, setAttempt] = useState(0)
  const loadRef = useRef(load)
  loadRef.current = load

  useEffect(() => {
    let cancelled = false
    setState({ status: "loading" })
    loadRef
      .current()
      .then((data) => !cancelled && setState({ status: "ready", data }))
      .catch(
        (error: unknown) =>
          !cancelled &&
          setState({
            status: "error",
            error: error instanceof Error ? error : new Error(String(error)),
          }),
      )
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, attempt])

  const reload = useCallback(() => setAttempt((n) => n + 1), [])
  return { state, reload }
}
