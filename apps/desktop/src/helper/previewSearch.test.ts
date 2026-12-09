import { describe, expect, it } from 'vitest'
import {
  activatePreviewMatch,
  clearPreviewHighlights,
  highlightPreviewMatches,
} from './previewSearch'

describe('previewSearch helpers', () => {
  it('highlights matches case-insensitively and restores the DOM cleanly on clear', () => {
    const root = document.createElement('article')
    root.innerHTML = '<h1>Secret Societies</h1><p>Secret orders and SECRET lodges.</p>'

    const result = highlightPreviewMatches(root, 'secret')
    expect(result.total).toBe(3)
    expect(result.marks).toHaveLength(3)
    expect(result.capped).toBe(false)
    expect(root.querySelectorAll('mark[data-mdviewy-find]')).toHaveLength(3)

    const active = activatePreviewMatch(result.marks, 1)
    expect(active).toBe(1)
    expect(result.marks[1].getAttribute('data-mdviewy-find-active')).toBe('true')
    expect(result.marks[0].hasAttribute('data-mdviewy-find-active')).toBe(false)

    // Wraps around smoothly when stepping backwards from 0
    expect(activatePreviewMatch(result.marks, -1)).toBe(2)

    clearPreviewHighlights(root)
    expect(root.querySelectorAll('mark')).toHaveLength(0)
    expect(root.textContent).toBe('Secret SocietiesSecret orders and SECRET lodges.')
  })

  it('respects case sensitivity and caps DOM highlights on high-frequency queries', () => {
    const root = document.createElement('article')
    root.innerHTML = `<p>${'Mason mason '.repeat(30)}</p>`

    const sensitive = highlightPreviewMatches(root, 'Mason', { caseSensitive: true })
    expect(sensitive.total).toBe(30)

    const capped = highlightPreviewMatches(root, 'mason', { maxMatches: 10 })
    expect(capped.total).toBe(60)
    expect(capped.marks).toHaveLength(10)
    expect(capped.capped).toBe(true)
  })
})
