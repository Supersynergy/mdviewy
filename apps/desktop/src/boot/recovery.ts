export function isSafeStart(href = window.location.href) {
  return new URL(href).searchParams.get('mdviewy-safe') === '1'
}

export function markStartupReady() {
  document.documentElement.dataset.startup = 'ready'
}

// The module loading successfully does not mean React committed the shell.
export async function loadStartup(load: () => Promise<unknown>, report: (error: unknown) => void) {
  try {
    await load()
  } catch (error) {
    document.documentElement.dataset.startup = 'failed'
    report(error)
  }
}

export async function withStartupDeadline<T>(request: Promise<T>, label: string, milliseconds = 2000) {
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    return await Promise.race([
      request,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(`${label} timed out`)), milliseconds)
      }),
    ])
  } finally {
    clearTimeout(timer)
  }
}

// Unlike settings reads, the native file-open drain removes the returned items.
// A slow drain must not block startup or discard paths that eventually arrive.
export function drainOpenPaths(
  pending: Promise<string[]>, onLate: (paths: string[]) => void, milliseconds = 2000,
): Promise<string[]> {
  return new Promise((resolve) => {
    let expired = false
    const timer = setTimeout(() => { expired = true; resolve([]) }, milliseconds)
    pending.then((paths) => {
      clearTimeout(timer)
      if (expired) onLate(paths)
      else resolve(paths)
    }, () => {
      clearTimeout(timer)
      resolve([])
    })
  })
}
