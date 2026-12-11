import { lazy, Suspense } from 'react'
import { Routes, Route, Navigate, useLocation } from 'react-router-dom'
import Layout from './components/Layout'
import ProtectedRoute from './components/ProtectedRoute'
import ErrorBoundary from './components/ErrorBoundary'
import Toasts from './components/Toasts'

// Each screen loads on first visit, so the sign-in page doesn't download every chart
const LoginPage = lazy(() => import('./pages/LoginPage'))
const RegisterPage = lazy(() => import('./pages/RegisterPage'))
const Dashboard = lazy(() => import('./pages/Dashboard'))
const NewsPage = lazy(() => import('./pages/NewsPage'))
const SentimentPage = lazy(() => import('./pages/SentimentPage'))
const TradePage = lazy(() => import('./pages/TradePage'))
const PortfolioPage = lazy(() => import('./pages/PortfolioPage'))
const InsightsPage = lazy(() => import('./pages/InsightsPage'))
const AssistantPage = lazy(() => import('./pages/AssistantPage'))
import { useAuth } from './context/AuthContext'

function GuestOnly({ children }) {
  const { user, loading } = useAuth()
  const location = useLocation()
  if (loading) return null
  return user ? <Navigate to={location.state?.from || '/'} replace /> : children
}

export default function App() {
  return (
    <ErrorBoundary>
      <Toasts />
      <Suspense fallback={<div className="min-h-screen bg-ink-950" />}>
      <Routes>
        <Route path="/login" element={<GuestOnly><LoginPage /></GuestOnly>} />
        <Route path="/register" element={<GuestOnly><RegisterPage /></GuestOnly>} />
        <Route
          element={
            <ProtectedRoute>
              <Layout />
            </ProtectedRoute>
          }
        >
          <Route index element={<Dashboard />} />
          <Route path="news" element={<NewsPage />} />
          <Route path="sentiment" element={<SentimentPage />} />
          <Route path="trade" element={<TradePage />} />
          <Route path="portfolio" element={<PortfolioPage />} />
          <Route path="insights" element={<InsightsPage />} />
          <Route path="assistant" element={<AssistantPage />} />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      </Suspense>
    </ErrorBoundary>
  )
}
