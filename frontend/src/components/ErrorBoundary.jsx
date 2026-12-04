import { Component } from 'react'

export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props)
    this.state = { error: null }
  }

  static getDerivedStateFromError(error) {
    return { error }
  }

  componentDidCatch(error, info) {
    console.error('TradeMind UI error:', error, info)
  }

  render() {
    if (!this.state.error) return this.props.children
    return (
      <div className="flex min-h-screen items-center justify-center bg-ink-950 p-6">
        <div className="panel w-full max-w-md p-6">
          <h1 className="text-lg font-medium text-fg">This screen failed to load</h1>
          <p className="mt-2 text-sm text-fg-2">{this.state.error?.message || 'An unexpected error occurred.'}</p>
          <div className="mt-5 flex gap-2">
            <button
              onClick={() => this.setState({ error: null })}
              className="h-10 rounded-ctl bg-fg px-4 text-base font-medium text-ink-950 transition-colors hover:bg-white"
            >
              Try again
            </button>
            <button
              onClick={() => window.location.assign(import.meta.env.BASE_URL)}
              className="h-10 rounded-ctl border border-line bg-ink-800 px-4 text-base font-medium text-fg transition-colors hover:bg-ink-750"
            >
              Go to overview
            </button>
          </div>
        </div>
      </div>
    )
  }
}
