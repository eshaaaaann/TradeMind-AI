import axios from 'axios'

export const TOKEN_KEY = 'token'

// VITE_API_URL is set for the hosted build (e.g. https://trademind-api.onrender.com).
// Locally it's empty, so requests go to /api and the Vite dev proxy forwards them to the backend.
const API_URL = (import.meta.env.VITE_API_URL || '').replace(/\/+$/, '')
const IS_HOSTED = Boolean(API_URL)

const api = axios.create({
  baseURL: `${API_URL}/api`,
  headers: { 'Content-Type': 'application/json' },
  // A free hosted backend sleeps when idle and can take ~1 minute to wake up
  timeout: IS_HOSTED ? 90000 : 20000,
})

/** Show a toast from anywhere: notify('Saved') or notify('Failed', 'error'); duration in ms is optional */
export function notify(message, tone = 'info', duration) {
  window.dispatchEvent(new CustomEvent('tm:toast', { detail: { message, tone, duration } }))
}

/** Human-readable message for any request error */
const BACKEND_DOWN = IS_HOSTED
  ? 'Cannot reach the TradeMind server. It may still be waking up. Wait a minute and try again.'
  : 'Cannot reach the TradeMind backend. Start it from the backend folder with start.bat (or: npm start).'
const DB_DOWN = 'The backend is running but cannot reach MongoDB. Start MongoDB (net start MongoDB, or open MongoDB Compass) and try again.'

export function errorMessage(error, fallback = 'Something went wrong. Try again.') {
  const status = error?.response?.status
  const data = error?.response?.data
  const serverText = typeof data?.error === 'string' ? data.error : ''
  // MongoDB not running: pymongo reports the host:port it could not reach
  if (/27017|ServerSelectionTimeout|Connection refused|No connection could be made/i.test(serverText)) return DB_DOWN
  // The Vite dev proxy answers 500/502/504 with no JSON body when the backend isn't running
  if (status >= 500 && !serverText && !data?.msg) return BACKEND_DOWN
  if (serverText) return serverText
  if (error?.response?.data?.msg) return error.response.data.msg
  if (error?.code === 'ECONNABORTED') return 'The server took too long to respond.'
  if (error?.message === 'Network Error' || (error?.request && !error?.response)) return BACKEND_DOWN
  if (error?.response?.status >= 500) return 'The server hit an error. Check the backend console.'
  return fallback
}

api.interceptors.request.use((config) => {
  const token = localStorage.getItem(TOKEN_KEY)
  if (token && token !== 'undefined') {
    config.headers.Authorization = `Bearer ${token}`
  }
  return config
})

const isAuthCall = (url = '') => url.includes('/auth/login') || url.includes('/auth/register')

api.interceptors.response.use(
  (response) => response,
  (error) => {
    const status = error.response?.status
    // Expired or invalid session: clear it and let the router send the user to sign in.
    // Wrong-password responses from /auth/login are handled by the form, not here.
    if ((status === 401 || status === 422) && !isAuthCall(error.config?.url)) {
      if (localStorage.getItem(TOKEN_KEY)) {
        localStorage.removeItem(TOKEN_KEY)
        window.dispatchEvent(new CustomEvent('tm:unauthorized'))
        notify('Your session ended. Sign in again.', 'error')
      }
    }
    return Promise.reject(error)
  }
)

export default api
