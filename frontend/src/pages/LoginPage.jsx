import { useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { errorMessage } from '../api/client'
import AuthShell from '../components/AuthShell'
import { Button, Notice } from '../components/ui'

export default function LoginPage() {
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const { login } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError('')
    setLoading(true)
    try {
      await login(username.trim(), password)
      navigate(location.state?.from || '/', { replace: true })
    } catch (err) {
      setError(errorMessage(err, 'Sign-in failed. Check your username and password.'))
      setLoading(false)
    }
  }

  return (
    <AuthShell
      title="Sign in"
      subtitle="Use your username or email."
      footer={
        <>
          New to TradeMind?{' '}
          <Link to="/register" className="font-medium text-fg underline decoration-fg-3 underline-offset-4 transition-colors hover:decoration-fg">
            Create an account
          </Link>
        </>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        {error && <Notice tone="error">{error}</Notice>}
        <div>
          <label className="label" htmlFor="username">Username or email</label>
          <input
            id="username"
            className="field"
            autoComplete="username"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            required
            autoFocus
          />
        </div>
        <div>
          <label className="label" htmlFor="password">Password</label>
          <input
            id="password"
            type="password"
            className="field"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
        </div>
        <Button type="submit" variant="primary" className="w-full" loading={loading} disabled={!username.trim() || !password}>
          Sign in
        </Button>
      </form>
    </AuthShell>
  )
}
