import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { drainOpenPaths, isSafeStart, loadStartup, markStartupReady, withStartupDeadline } from './recovery'

const html = readFileSync(resolve('index.html'), 'utf8')

beforeEach(() => {
  document.documentElement.removeAttribute('data-startup')
  document.body.innerHTML = html.match(/<body>([\s\S]*)<script type="module"/)![1]
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('desktop startup recovery', () => {
  it('uses real navigation links even when the entry script is unavailable', () => {
    const links = document.querySelectorAll<HTMLAnchorElement>('#startup-recovery a')
    expect([...links].map((link) => link.getAttribute('href'))).toEqual(['./', '?mdviewy-safe=1'])
    expect(isSafeStart(links[1].href)).toBe(true)
    expect(isSafeStart(links[0].href)).toBe(false)
    expect(isSafeStart('https://localhost/?mdviewy-safe=0')).toBe(false)
  })

  it('surfaces a failed entry without waiting for React or reloading', async () => {
    const error = new Error('missing app bundle')
    const report = vi.fn()
    await loadStartup(() => Promise.reject(error), report)
    expect(document.documentElement.dataset.startup).toBe('failed')
    expect(report).toHaveBeenCalledExactlyOnceWith(error)
    expect(document.querySelector('#root')?.childElementCount).toBe(0)
  })

  it('distinguishes loading a module from committing the app shell', async () => {
    await loadStartup(() => Promise.resolve(), vi.fn())
    expect(document.documentElement.dataset.startup).toBeUndefined()
    markStartupReady()
    expect(document.documentElement.dataset.startup).toBe('ready')
  })

  it('lets startup continue after an IPC request hangs and ignores late completion', async () => {
    vi.useFakeTimers()
    let resolve!: (value: string) => void
    const stalled = new Promise<string>((done) => { resolve = done })
    const result = withStartupDeadline(stalled, 'Settings', 2000)
    const rejected = expect(result).rejects.toThrow('Settings timed out')
    await vi.advanceTimersByTimeAsync(2000)
    await rejected
    resolve('late')
    await expect(result).rejects.toThrow('Settings timed out')
    expect(vi.getTimerCount()).toBe(0)
  })

  it('uses successful settings immediately and clears the timer on failure', async () => {
    vi.useFakeTimers()
    await expect(withStartupDeadline(Promise.resolve({ theme: 'dark' }), 'Settings', 2000))
      .resolves.toEqual({ theme: 'dark' })
    await expect(withStartupDeadline(Promise.reject(new Error('IPC failed')), 'Settings', 2000))
      .rejects.toThrow('IPC failed')
    expect(vi.getTimerCount()).toBe(0)
  })
})

describe('native file-open queue', () => {
  it('delivers a destructive drain exactly once even after startup continues', async () => {
    vi.useFakeTimers()
    let reply!: (paths: string[]) => void
    const late = vi.fn()
    const first = drainOpenPaths(new Promise(done => { reply = done }), late)
    await vi.advanceTimersByTimeAsync(2000)
    await expect(first).resolves.toEqual([])
    reply(['/tmp/user-document.md'])
    await Promise.resolve()
    expect(late).toHaveBeenCalledExactlyOnceWith(['/tmp/user-document.md'])
    expect(vi.getTimerCount()).toBe(0)
  })

  it('does not redeliver an immediate result or stall after a native error', async () => {
    const late = vi.fn()
    await expect(drainOpenPaths(Promise.resolve(['a.md']), late)).resolves.toEqual(['a.md'])
    await expect(drainOpenPaths(Promise.reject(Error('offline')), late)).resolves.toEqual([])
    expect(late).not.toHaveBeenCalled()
  })
})
