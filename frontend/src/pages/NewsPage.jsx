import { useState } from 'react'
import { Search, ExternalLink, ChevronLeft, ChevronRight } from 'lucide-react'
import api from '../api/client'
import useLoad from '../lib/useLoad'
import { timeAgo, dateTime, num } from '../lib/format'
import { PageHeader, Panel, PanelHeader, Segmented, Empty, Skeleton, Notice, Button, Modal, Dot, cx } from '../components/ui'
import SentimentScale from '../components/SentimentScale'
import GradientPanel from '../components/GradientPanel'
import LiquidGlass from '../components/LiquidGlass'

const CATEGORIES = [
  { value: 'business', label: 'Business' },
  { value: 'markets', label: 'Markets' },
  { value: 'stocks', label: 'Stocks' },
  { value: 'technology', label: 'Technology' },
  { value: 'crypto', label: 'Crypto' },
]

const SENTIMENT = {
  positive: { tone: 'up', label: 'Positive' },
  negative: { tone: 'down', label: 'Negative' },
  neutral: { tone: 'flat', label: 'Neutral' },
  mixed: { tone: 'brass', label: 'Mixed' },
}

function SentimentTag({ sentiment }) {
  const key = (typeof sentiment === 'string' ? sentiment : sentiment?.label || 'neutral').toLowerCase()
  const s = SENTIMENT[key] || SENTIMENT.neutral
  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-fg-2">
      <Dot tone={s.tone} />
      {s.label}
    </span>
  )
}

export default function NewsPage() {
  const [category, setCategory] = useState('business')
  const [query, setQuery] = useState('')
  const [submitted, setSubmitted] = useState('')
  const [page, setPage] = useState(1)
  const [selected, setSelected] = useState(null)

  const news = useLoad(
    () =>
      api
        .get('/news/financial-news', { params: { category, page, query: submitted || undefined } })
        .then((r) => r.data),
    [category, page, submitted]
  )
  const topics = useLoad(() => api.get('/news/trending-topics').then((r) => r.data), [])

  const articles = news.data?.articles || []
  const maxMentions = Math.max(1, ...(topics.data || []).map((t) => t.mentions || 0))

  const pickCategory = (c) => {
    setCategory(c)
    setSubmitted('')
    setQuery('')
    setPage(1)
  }

  const search = (e) => {
    e.preventDefault()
    setSubmitted(query.trim())
    setPage(1)
  }

  const pickTopic = (t) => {
    setQuery(t.query || t.topic)
    setSubmitted(t.query || t.topic)
    setPage(1)
  }

  return (
    <>
      <PageHeader
        title="News"
        meta={
          news.data
            ? news.data.live
              ? 'Live headlines from Finnhub, each scored for sentiment'
              : 'Sample headlines. Add a Finnhub key to the backend for live news.'
            : 'Financial headlines, each scored for sentiment'
        }
      />

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Segmented options={CATEGORIES} value={submitted ? '' : category} onChange={pickCategory} label="News category" />
        <form onSubmit={search} className="relative ml-auto w-full sm:w-72" role="search">
          <Search size={16} strokeWidth={1.5} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-fg-3" aria-hidden />
          <label htmlFor="news-search" className="sr-only">Search news</label>
          <input
            id="news-search"
            className="field pl-9"
            placeholder="Search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </form>
      </div>

      <div className="grid gap-4 lg:grid-cols-12">
        <Panel className="lg:col-span-8">
          {submitted && (
            <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-3 text-sm">
              <span className="text-fg-2">
                Results for <span className="text-fg">{submitted}</span>
              </span>
              <button onClick={() => pickCategory(category)} className="text-fg-2 underline decoration-fg-3 underline-offset-4 hover:text-fg">
                Clear search
              </button>
            </div>
          )}

          {news.error ? (
            <div className="p-5"><Notice tone="error">{news.error}</Notice></div>
          ) : news.loading && !news.data ? (
            <div className="space-y-5 p-5">{[...Array(6)].map((_, i) => <Skeleton key={i} className="h-14" />)}</div>
          ) : articles.length === 0 ? (
            <Empty title="No articles found" body="Try another category or a broader search." />
          ) : (
            <ul className={cx('divide-y divide-line transition-opacity', news.loading && 'opacity-60')}>
              {articles.map((a, i) => (
                <li key={`${a.url || a.title}-${i}`}>
                  <button
                    onClick={() => setSelected(a)}
                    className="block w-full px-5 py-4 text-left transition-colors hover:bg-ink-800/60 focus-visible:bg-ink-800/60"
                  >
                    <div className="flex items-center gap-3 text-xs text-fg-3">
                      <span className="text-fg-2">{a.source}</span>
                      <span>{timeAgo(a.published_at)}</span>
                      <span className="ml-auto"><SentimentTag sentiment={a.sentiment} /></span>
                    </div>
                    <h3 className="mt-1.5 text-md font-medium leading-snug text-fg">{a.title}</h3>
                    {a.description && <p className="mt-1 line-clamp-2 text-sm text-fg-2">{a.description}</p>}
                  </button>
                </li>
              ))}
            </ul>
          )}

          {(page > 1 || news.data?.has_more) && (
            <div className="flex items-center justify-between border-t border-line px-5 py-3">
              <Button size="sm" variant="ghost" onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={page <= 1 || news.loading}>
                <ChevronLeft size={16} strokeWidth={1.5} aria-hidden />
                Newer
              </Button>
              <span className="num text-sm text-fg-3">Page {page}</span>
              <Button size="sm" variant="ghost" onClick={() => setPage((p) => p + 1)} disabled={!news.data?.has_more || news.loading}>
                Older
                <ChevronRight size={16} strokeWidth={1.5} aria-hidden />
              </Button>
            </div>
          )}
        </Panel>

        <Panel className="self-start lg:col-span-4">
          <PanelHeader title="Trending topics" meta="Mentions across today's coverage" />
          <div className="px-3 pb-3 pt-2">
            {topics.error ? (
              <div className="px-2"><Notice tone="error">{topics.error}</Notice></div>
            ) : !topics.data ? (
              <div className="space-y-3 px-2">{[...Array(6)].map((_, i) => <Skeleton key={i} className="h-9" />)}</div>
            ) : (
              <ul>
                {topics.data.map((t) => (
                  <li key={t.topic}>
                    <button
                      onClick={() => pickTopic(t)}
                      className={cx(
                        'w-full rounded-ctl px-2 py-2.5 text-left transition-colors hover:bg-ink-800',
                        submitted === (t.query || t.topic) && 'bg-ink-800'
                      )}
                    >
                      <div className="flex items-center justify-between gap-3">
                        <span className="text-sm text-fg">{t.topic}</span>
                        <SentimentTag sentiment={t.sentiment} />
                      </div>
                      <div className="mt-2 flex items-center gap-3">
                        <div className="h-1 flex-1 rounded-full bg-ink-700">
                          <div className="h-full rounded-full bg-fg-3" style={{ width: `${(t.mentions / maxMentions) * 100}%` }} />
                        </div>
                        <span className="num w-12 text-right text-xs text-fg-3">{num(t.mentions)}</span>
                      </div>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </Panel>
      </div>

      <Modal open={!!selected} onClose={() => setSelected(null)} title={selected?.title || ''} width="max-w-2xl">
        {selected && (
          <div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-fg-3">
              <span className="text-fg-2">{selected.source}</span>
              {selected.author && <span>{selected.author}</span>}
              <span>{dateTime(selected.published_at)}</span>
            </div>
            <GradientPanel score={selected.sentiment?.score ?? 0} rounded="rounded-ctl" className="mt-4" contentClassName="p-1">
              <LiquidGlass radius={4} tint={0.3} className="flex-1 p-4">
                <div className="flex items-center justify-between text-sm">
                  <span className="text-fg-2">Headline sentiment</span>
                  <SentimentTag sentiment={selected.sentiment} />
                </div>
                <SentimentScale value={selected.sentiment?.score} size="lg" showEnds className="mt-3" />
              </LiquidGlass>
            </GradientPanel>
            <p className="mt-4 whitespace-pre-line text-base leading-relaxed text-fg-2">
              {(selected.content || selected.description || 'No preview is available for this article.').replace(/\s*\[\+\d+ chars\]$/, '')}
            </p>
            {selected.url && /^https?:\/\//.test(selected.url) && (
              <a
                href={selected.url}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-5 inline-flex items-center gap-1.5 text-sm font-medium text-fg underline decoration-fg-3 underline-offset-4 hover:decoration-fg"
              >
                Read the full article
                <ExternalLink size={14} strokeWidth={1.5} aria-hidden />
              </a>
            )}
          </div>
        )}
      </Modal>
    </>
  )
}
