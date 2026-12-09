import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const { invoke, unregisterCallback } = vi.hoisted(() => ({
  invoke: vi.fn(),
  unregisterCallback: vi.fn(),
}))

import { listen } from '@tauri-apps/api/event'

describe('Tauri listener cleanup before registration eval', () => {
  const unregisterListener = vi.fn(() => {
    throw new TypeError("undefined is not an object (evaluating 'listeners[eventId].handlerId')")
  })

  beforeEach(() => {
    vi.stubGlobal('window', {
      __TAURI_INTERNALS__: { invoke, transformCallback: () => 91, unregisterCallback },
      __TAURI_EVENT_PLUGIN_INTERNALS__: { unregisterListener },
    })
    invoke.mockResolvedValue(7)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.clearAllMocks()
  })

  it('releases the callback and backend listener even when the registry entry is missing', async () => {
    const stop = await listen('native:menu', () => {})
    await expect(stop()).resolves.toBeUndefined()

    expect(unregisterCallback).toHaveBeenCalledWith(91)
    expect(invoke.mock.calls.at(-1)?.slice(0, 2)).toEqual([
      'plugin:event|unlisten', { event: 'native:menu', eventId: 7 },
    ])
    expect(unregisterListener).not.toHaveBeenCalled()
  })

  it('allows repeated cleanup after the callback is gone', async () => {
    const stop = await listen('native:menu', () => {})
    await stop()
    await expect(stop()).resolves.toBeUndefined()
    expect(unregisterCallback).toHaveBeenCalledTimes(2)
  })

  it('releases the callback and preserves registration errors', async () => {
    const denied = new Error('event listen denied')
    invoke.mockRejectedValueOnce(denied)
    await expect(listen('native:menu', () => {})).rejects.toBe(denied)
    expect(unregisterCallback).toHaveBeenCalledWith(91)
  })
})
