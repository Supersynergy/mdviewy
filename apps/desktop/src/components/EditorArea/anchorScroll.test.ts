import { describe, expect, it } from 'vitest'
import { collectSourceHeadings, findRenderedHeading, findSourceHeading } from './anchorScroll'

describe('anchor scrolling helpers', () => {
  const lines = [
    '# Title',
    'text',
    '```md',
    '# not a heading',
    '```',
    '## Setup  ##',
    '#hashtag',
    '## Setup',
    '    # indented code',
  ]

  it('collects headings outside fences and strips closing hashes', () => {
    expect(collectSourceHeadings(lines)).toEqual([
      { text: 'Title', line: 0 },
      { text: 'Setup', line: 5 },
      { text: 'Setup', line: 7 },
    ])
  })

  it('finds a heading by slug including duplicate suffixes', () => {
    expect(findSourceHeading(lines, 'title')?.line).toBe(0)
    expect(findSourceHeading(lines, 'setup')?.line).toBe(5)
    expect(findSourceHeading(lines, 'setup-1')?.line).toBe(7)
    expect(findSourceHeading(lines, 'not-a-heading')).toBeUndefined()
  })

  it('finds a rendered heading element', () => {
    document.body.innerHTML = '<div id="r"><h1>Intro</h1><p>x</p><h2>Größe &amp; Maß</h2></div>'
    const root = document.getElementById('r')!
    expect(findRenderedHeading(root, 'größe-maß')?.tagName).toBe('H2')
    expect(findRenderedHeading(root, 'nope')).toBeUndefined()
  })
})
