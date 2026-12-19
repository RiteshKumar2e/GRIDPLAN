import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './styles/index.css'
import App from './App'

// Enforce HTTPS for production builds served from a real host.
if (import.meta.env.PROD && window.location.protocol === 'http:' && !/^(localhost|127\.0\.0\.1|\[::1\])$/.test(window.location.hostname)) {
  window.location.replace(`https://${window.location.host}${window.location.pathname}${window.location.search}${window.location.hash}`)
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
