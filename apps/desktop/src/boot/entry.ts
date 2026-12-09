import { loadStartup } from './recovery'

declare global {
  interface Window {
    openedUrls: string | string[] | null
  }
}

// Install this before importing the app: some of its modules invoke Tauri
// during evaluation. WKWebView can deliver an ipc:// POST as GET; rejecting
// Tauri's 405 lets its transport fall back to the native message handler.
const fetchFromWebview = window.fetch.bind(window)
window.fetch = (input, init) => {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
  return fetchFromWebview(input, init).then((response) => {
    if (response.status === 405 && (url.startsWith('ipc://') || url.startsWith('http://ipc.localhost'))) {
      throw new TypeError('ipc:// returned 405; switching to native message transport')
    }
    return response
  })
}

const report = (message: string) => {
  console.error(`[mdviewy] ${message}`)
  void import('@tauri-apps/api/core')
    .then(({ invoke }) => invoke('frontend_diag_log', { message: message.slice(0, 1800) }))
    .catch(() => {})
}

window.addEventListener('error', (event) => {
  report(`window.onerror: ${event.message} @${event.filename}:${event.lineno}`)
})
window.addEventListener('unhandledrejection', (event) => {
  report(`unhandledrejection: ${String(event.reason)}`)
})

// Liveness is independent of React and settings: a working recovery screen
// must not be mistaken for a dead renderer by the native watchdog.
void Promise.all([import('@tauri-apps/api/event'), import('@tauri-apps/api/window')])
  .then(([{ emit }, { getCurrentWindow }]) => {
    const label = getCurrentWindow().label
    const heartbeat = () => { void emit('mdviewy:heartbeat', label).catch(() => {}) }
    heartbeat()
    window.setInterval(heartbeat, 10_000)
  })
  .catch(() => {})

void loadStartup(() => import('../main'), (error) => report(`app entry failed: ${String(error)}`))
