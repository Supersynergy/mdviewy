import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { HoxRoot } from 'hox'
import { enableMapSet } from 'immer'
import { StrictMode, Suspense, useEffect } from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter } from 'react-router'
import App from './App'
import { markStartupReady } from './boot/recovery'
import { AppErrorBoundary } from './components/AppErrorBoundary'
import { initErrorReporting } from './errorReporting'
import './atom.css'
import './normalize.css'
import './remixicon-subset.css'

void initErrorReporting(import.meta.env.VITE_SENTRY_DSN).catch(() => {})
enableMapSet()

const queryClient = new QueryClient()

function StartupReady() {
  useEffect(markStartupReady, [])
  return null
}

const rootElement = document.getElementById('root')!
rootElement.addEventListener('dragover', (e) => {
  e.preventDefault()
})
rootElement.addEventListener('drop', (event) => {
  event.preventDefault()
})

// Native drag-drop is enabled (no disable_drag_drop_handler), so Tauri
// emits real filesystem paths — the DOM drop above only suppresses
// navigation defaults.
void import('@tauri-apps/api/webview').then(({ getCurrentWebview }) => {
  return getCurrentWebview().onDragDropEvent((event) => {
    const payload = event.payload
    if (payload.type !== 'drop' || payload.paths.length === 0) return
    void import('@/services/openPaths').then(({ handleOpenedPaths }) =>
      handleOpenedPaths(payload.paths),
    ).catch((error) => console.error('[mdviewy] Dropped files could not be opened', error))
  })
}).catch((error) => console.warn('[mdviewy] Drag and drop unavailable', error))

ReactDOM.createRoot(rootElement).render(
  <StrictMode>
    <AppErrorBoundary>
      <HoxRoot>
        <QueryClientProvider client={queryClient}>
          <BrowserRouter>
            <Suspense fallback={null}>
              <App />
              <StartupReady />
            </Suspense>
          </BrowserRouter>
        </QueryClientProvider>
      </HoxRoot>
    </AppErrorBoundary>
  </StrictMode>,
)
