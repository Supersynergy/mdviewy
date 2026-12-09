import { describe, expect, it, vi } from 'vitest'
import { buildPathMenuItems } from './pathMenuItems'

const labels = (items: ReturnType<typeof buildPathMenuItems>) =>
  items.map((item) => ('label' in item ? item.label : ''))

describe('buildPathMenuItems', () => {
  it('offers open, reveal and both copy entries for a file row', () => {
    const copy = vi.fn()
    const reveal = vi.fn()
    const open = vi.fn()
    const items = buildPathMenuItems({
      path: '/w/docs/a.md',
      rootPath: '/w',
      copy,
      reveal,
      open,
    })
    expect(labels(items)).toEqual(['Open', 'Reveal in Finder', 'Copy path', 'Copy relative path'])

    for (const item of items) if ('handler' in item) item.handler?.()
    expect(open).toHaveBeenCalledWith('/w/docs/a.md')
    expect(reveal).toHaveBeenCalledWith('/w/docs/a.md')
    expect(copy).toHaveBeenNthCalledWith(1, '/w/docs/a.md')
    expect(copy).toHaveBeenNthCalledWith(2, 'docs/a.md')
  })

  it('leaves out entries without an action and returns nothing without a path', () => {
    expect(labels(buildPathMenuItems({ path: '/w/a.md', copy: vi.fn() }))).toEqual([
      'Copy path',
      'Copy relative path',
    ])
    expect(buildPathMenuItems({ path: '', copy: vi.fn() })).toEqual([])
  })

  it('uses the translator', () => {
    const items = buildPathMenuItems({
      path: '/w/a.md',
      copy: vi.fn(),
      t: (key, fallback) => (key === 'linkmenu.copy_path' ? 'Pfad kopieren' : fallback),
    })
    expect(labels(items)[0]).toBe('Pfad kopieren')
  })
})
