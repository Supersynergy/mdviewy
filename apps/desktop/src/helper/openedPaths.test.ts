import { describe, expect, it } from 'vitest'
import { normalizeOpenedPath, parseOpenedEvent, parseOpenedPaths } from './openedPaths'

describe('openedPaths helpers', () => {
  it('normalizes Finder file URLs into real markdown paths', () => {
    expect(normalizeOpenedPath('file:///Users/demo/My%20Docs/readme.md')).toBe(
      '/Users/demo/My Docs/readme.md',
    )
  })

  it('keeps plus signs significant in file names', () => {
    expect(normalizeOpenedPath('file:///Users/demo/C%2B%2B+notes.md')).toBe(
      '/Users/demo/C+++notes.md',
    )
  })

  it('accepts the new native array payload without splitting commas in paths', () => {
    expect(parseOpenedPaths(['/Users/demo/a,b.md', '/Users/demo/c d.md'])).toEqual([
      '/Users/demo/a,b.md',
      '/Users/demo/c d.md',
    ])
  })

  it('keeps percent escapes significant in native array paths', () => {
    expect(parseOpenedPaths(['/tmp/a%2Fb.md', '/tmp/issue%231.md'])).toEqual([
      '/tmp/a%2Fb.md',
      '/tmp/issue%231.md',
    ])
  })

  it('keeps compatibility with legacy comma-separated payloads', () => {
    expect(parseOpenedPaths('file:///Users/demo/a.md, /Users/demo/b.md,')).toEqual([
      '/Users/demo/a.md',
      '/Users/demo/b.md',
    ])
  })

  it('takes warm-open paths directly from the native event payload', () => {
    expect(parseOpenedEvent({ payload: ['/tmp/README.md', "/tmp/O'Brien.md"] })).toEqual([
      '/tmp/README.md',
      "/tmp/O'Brien.md",
    ])
    expect(parseOpenedEvent(new Event('focus'))).toEqual([])
  })
})
