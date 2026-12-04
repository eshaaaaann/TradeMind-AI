import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import api, { TOKEN_KEY } from '../api/client'

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let cancelled = false
    const token = localStorage.getItem(TOKEN_KEY)
    if (!token || token === 'undefined') {
      localStorage.removeItem(TOKEN_KEY)
      setLoading(false)
      return
    }
    api
      .get('/auth/profile')
      .then((res) => {
        if (!cancelled) setUser(res.data)
      })
      .catch((err) => {
        // Only a rejected token ends the session; a server that is down should not log you out
        const status = err.response?.status
        if (status === 401 || status === 404 || status === 422) localStorage.removeItem(TOKEN_KEY)
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    const onUnauthorized = () => setUser(null)
    window.addEventListener('tm:unauthorized', onUnauthorized)
    return () => window.removeEventListener('tm:unauthorized', onUnauthorized)
  }, [])

  const startSession = (data) => {
    if (!data?.access_token) throw new Error('The server did not return a session token.')
    localStorage.setItem(TOKEN_KEY, data.access_token)
    setUser(data.user)
    return data
  }

  const login = useCallback(async (username, password) => {
    const res = await api.post('/auth/login', { username, password })
    return startSession(res.data)
  }, [])

  const register = useCallback(async (username, email, password) => {
    const res = await api.post('/auth/register', { username, email, password })
    return startSession(res.data)
  }, [])

  const logout = useCallback(() => {
    localStorage.removeItem(TOKEN_KEY)
    setUser(null)
  }, [])

  const value = useMemo(() => ({ user, loading, login, register, logout }), [user, loading, login, register, logout])

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  return useContext(AuthContext)
}
