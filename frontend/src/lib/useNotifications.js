import { useEffect } from 'react'
import api, { notify } from '../api/client'

const POLL_MS = 60_000

/**
 * Asks the server once a minute (and when the tab regains focus) whether any limit/stop
 * order filled or price alert triggered, shows each as a toast and tells open pages to refresh.
 */
export default function useNotifications() {
  useEffect(() => {
    let busy = false
    const check = async () => {
      if (busy || document.visibilityState === 'hidden') return
      busy = true
      try {
        const { events = [] } = (await api.get('/notifications')).data
        events.forEach((e) => notify(e.message, e.tone, 12_000))
        if (events.length) window.dispatchEvent(new CustomEvent('tm:account-changed'))
      } catch {
        /* offline or server asleep: try again next time */
      } finally {
        busy = false
      }
    }
    check()
    const timer = setInterval(check, POLL_MS)
    window.addEventListener('focus', check)
    return () => {
      clearInterval(timer)
      window.removeEventListener('focus', check)
    }
  }, [])
}
