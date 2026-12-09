import { markStartupReady } from '@/boot/recovery'
import { captureError } from '@/errorReporting'
import { invoke } from '@tauri-apps/api/core'
import { Component, type ErrorInfo, type ReactNode } from 'react'

type Props = { children: ReactNode }
type State = { error?: Error }

export class AppErrorBoundary extends Component<Props, State> {
  state: State = {}

  static getDerivedStateFromError(error: Error): State {
    return { error }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    markStartupReady()
    console.error('[MDMaster] UI recovery boundary', error, info)
    void captureError(error).catch(() => {})
    void invoke('frontend_diag_log', {
      message: `react-boundary: ${error.message} | ${info.componentStack?.slice(0, 800) ?? ''}`,
    }).catch(() => {})
  }

  render() {
    if (!this.state.error) return this.props.children

    return (
      <main style={styles.page}>
        <div style={styles.card}>
          <div style={styles.mark}>md</div>
          <h1 style={styles.title}>MDMaster hit a problem</h1>
          <p style={styles.copy}>
            Reload the window, or start without restoring the last workspace, custom themes or
            panel layout. Unsaved edits may be lost.
          </p>
          <div style={styles.actions}>
            <a style={styles.primaryButton} href='./'>Reload</a>
            <a style={styles.secondaryButton} href='?mdviewy-safe=1'>Start safely</a>
          </div>
          <details style={styles.details}>
            <summary>Technical details</summary>
            <code>{this.state.error.message.slice(0, 500)}</code>
          </details>
        </div>
      </main>
    )
  }
}

const styles: Record<string, React.CSSProperties> = {
  page: {
    alignItems: 'center',
    background: '#0d2026',
    color: '#f7fbfa',
    display: 'flex',
    fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
    justifyContent: 'center',
    minHeight: '100vh',
    padding: 24,
  },
  card: { maxWidth: 460, textAlign: 'center' },
  mark: {
    alignItems: 'center',
    background: '#70d4c5',
    borderRadius: 14,
    color: '#0d2c35',
    display: 'inline-flex',
    fontSize: 18,
    fontWeight: 800,
    height: 54,
    justifyContent: 'center',
    width: 54,
  },
  title: { fontSize: 24, letterSpacing: '-0.03em', margin: '20px 0 8px' },
  copy: { color: '#bed0d1', lineHeight: 1.55, margin: 0 },
  actions: { display: 'flex', gap: 10, justifyContent: 'center', marginTop: 24 },
  primaryButton: {
    background: '#70d4c5',
    border: 0,
    borderRadius: 8,
    color: '#0d2c35',
    cursor: 'pointer',
    fontWeight: 700,
    padding: '10px 18px',
  },
  secondaryButton: {
    background: 'transparent',
    border: '1px solid #547177',
    borderRadius: 8,
    color: '#f7fbfa',
    cursor: 'pointer',
    fontWeight: 600,
    padding: '10px 18px',
  },
  details: { color: '#8ba5a8', fontSize: 12, marginTop: 24, textAlign: 'left' },
}
