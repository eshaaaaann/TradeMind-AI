import { useEffect, useRef, useState } from 'react'
import { SendHorizontal } from 'lucide-react'
import api, { errorMessage } from '../api/client'
import useLoad from '../lib/useLoad'
import { PageHeader, Panel, Button, Notice, cx } from '../components/ui'

const SUGGESTIONS = [
  'Why did my portfolio change today?',
  'What is my best position?',
  'How is TSLA doing?',
  'What orders and alerts do I have open?',
]

export default function AssistantPage() {
  const status = useLoad(() => api.get('/assistant/status').then((r) => r.data), [])
  const [messages, setMessages] = useState([])
  const [text, setText] = useState('')
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')
  const endRef = useRef(null)
  const inputRef = useRef(null)

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'end' })
  }, [messages, sending])

  const send = async (question) => {
    const q = question.trim()
    if (!q || sending) return
    const next = [...messages, { role: 'user', content: q }]
    setMessages(next)
    setText('')
    setError('')
    setSending(true)
    try {
      const { reply, source } = (await api.post('/assistant/chat', { messages: next.map(({ role, content }) => ({ role, content })) })).data
      setMessages((m) => [...m, { role: 'assistant', content: reply, source }])
    } catch (err) {
      setError(errorMessage(err, 'The assistant could not answer. Try again.'))
      setMessages((m) => m.slice(0, -1))
      setText(q)
    } finally {
      setSending(false)
      inputRef.current?.focus()
    }
  }

  const meta = status.data
    ? status.data.ai
      ? 'Answers come from an AI model that reads your portfolio, orders, alerts and news sentiment.'
      : 'Built-in answers from your portfolio, orders, alerts and news sentiment. Set LLM_API_KEY on the server for full AI answers.'
    : 'Ask about your portfolio, orders and the stocks you follow.'

  return (
    <>
      <PageHeader title="Assistant" meta={meta} />

      <Panel className="flex min-h-[calc(100vh-220px)] flex-col">
        <div className="flex-1 space-y-4 overflow-y-auto p-5" aria-live="polite">
          {messages.length === 0 && (
            <div className="flex h-full flex-col justify-end">
              <p className="text-sm text-fg-2">Try one of these, or type your own question.</p>
              <div className="mt-3 flex flex-wrap gap-2">
                {SUGGESTIONS.map((s) => (
                  <button
                    key={s}
                    onClick={() => send(s)}
                    className="rounded-ctl border border-line bg-ink-900 px-3 py-2 text-left text-sm text-fg-2 transition-colors hover:border-line-strong hover:text-fg"
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>
          )}
          {messages.map((m, i) => (
            <div key={i} className={cx('flex', m.role === 'user' ? 'justify-end' : 'justify-start')}>
              <div
                className={cx(
                  'max-w-[min(640px,90%)] whitespace-pre-line rounded-panel px-4 py-3 text-base leading-relaxed',
                  m.role === 'user' ? 'bg-ink-750 text-fg' : 'border border-line bg-ink-900 text-fg'
                )}
              >
                {m.content}
              </div>
            </div>
          ))}
          {sending && (
            <div className="flex justify-start">
              <div className="rounded-panel border border-line bg-ink-900 px-4 py-3 text-sm text-fg-3">Looking at your account…</div>
            </div>
          )}
          <div ref={endRef} />
        </div>

        <form
          className="border-t border-line p-3"
          onSubmit={(e) => {
            e.preventDefault()
            send(text)
          }}
        >
          {error && <Notice tone="error" className="mb-3">{error}</Notice>}
          <div className="flex items-end gap-2">
            <label htmlFor="ask" className="sr-only">Your question</label>
            <textarea
              id="ask"
              ref={inputRef}
              rows={1}
              maxLength={2000}
              className="field min-h-10 flex-1 resize-none py-2"
              placeholder="Ask about your portfolio"
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault()
                  send(text)
                }
              }}
            />
            <Button type="submit" variant="primary" disabled={!text.trim()} loading={sending} aria-label="Send">
              <SendHorizontal size={16} strokeWidth={1.75} aria-hidden />
            </Button>
          </div>
          <p className="mt-2 px-1 text-xs text-fg-3">Virtual money only. Answers can be wrong and are not financial advice.</p>
        </form>
      </Panel>
    </>
  )
}
