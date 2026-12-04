import { useCallback, useEffect, useRef, useState } from 'react'
import { errorMessage } from '../api/client'

/**
 * Load data with loading/error state. Ignores responses from stale calls,
 * so fast symbol switches never show the wrong data.
 *   const { data, error, loading, reload, setData } = useLoad(() => api.get('/x').then(r => r.data), [dep])
 */
export default function useLoad(loader, deps = [], { enabled = true } = {}) {
  const [state, setState] = useState({ data: null, error: '', loading: enabled })
  const callId = useRef(0)
  const loaderRef = useRef(loader)
  loaderRef.current = loader

  const run = useCallback(async () => {
    const id = ++callId.current
    setState((s) => ({ ...s, loading: true, error: '' }))
    try {
      const data = await loaderRef.current()
      if (id === callId.current) setState({ data, error: '', loading: false })
      return data
    } catch (err) {
      if (id === callId.current) setState((s) => ({ ...s, error: errorMessage(err), loading: false }))
      return undefined
    }
  }, [])

  useEffect(() => {
    if (enabled) run()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, ...deps])

  const setData = useCallback((updater) => {
    setState((s) => ({ ...s, data: typeof updater === 'function' ? updater(s.data) : updater }))
  }, [])

  return { ...state, reload: run, setData }
}
