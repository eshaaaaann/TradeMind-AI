import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { errorMessage } from '../api/client'
import AuthShell from '../components/AuthShell'
import { Button, Notice } from '../components/ui'

export default function RegisterPage() {
  const [form, setForm] = useState({ username: '', email: '', password: '', confirm: '' })
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const { register } = useAuth()
  const navigate = useNavigate()

  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }))

  const validate = () => {
    if (!/^[a-zA-Z0-9_.-]{3,30}$/.test(form.username.trim())) {
      return 'Username must be 3–30 characters: letters, numbers, dots, dashes or underscores.'
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) return 'Enter a valid email address.'
    if (form.password.length < 6) return 'Password must be at least 6 characters.'
    if (form.password !== form.confirm) return 'The two passwords do not match.'
    return ''
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    const problem = validate()
    setError(problem)
    if (problem) return
    setLoading(true)
    try {
      await register(form.username.trim(), form.email.trim(), form.password)
      navigate('/', { replace: true })
    } catch (err) {
      setError(errorMessage(err, 'Could not create the account. Try again.'))
      setLoading(false)
    }
  }

  return (
    <AuthShell
      title="Create your account"
      subtitle="You start with $100,000 in virtual cash."
      footer={
        <>
          Already have an account?{' '}
          <Link to="/login" className="font-medium text-fg underline decoration-fg-3 underline-offset-4 transition-colors hover:decoration-fg">
            Sign in
          </Link>
        </>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        {error && <Notice tone="error">{error}</Notice>}
        <div>
          <label className="label" htmlFor="username">Username</label>
          <input id="username" className="field" autoComplete="username" value={form.username} onChange={set('username')} autoFocus />
        </div>
        <div>
          <label className="label" htmlFor="email">Email</label>
          <input id="email" type="email" className="field" autoComplete="email" value={form.email} onChange={set('email')} />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="password">Password</label>
            <input id="password" type="password" className="field" autoComplete="new-password" value={form.password} onChange={set('password')} />
          </div>
          <div>
            <label className="label" htmlFor="confirm">Confirm password</label>
            <input id="confirm" type="password" className="field" autoComplete="new-password" value={form.confirm} onChange={set('confirm')} />
          </div>
        </div>
        <Button type="submit" variant="primary" className="w-full" loading={loading}>
          Create account
        </Button>
      </form>
    </AuthShell>
  )
}
