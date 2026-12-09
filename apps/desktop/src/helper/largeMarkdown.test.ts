import { describe, expect, it } from 'vitest'
import type { EditorViewType } from 'rme'
import {
  classifyMarkdownSize,
  extractFrontmatter,
  formatDocSizeLabel,
  HUGE_MARKDOWN_SOURCE_CHARS,
  LARGE_MARKDOWN_PREVIEW_CHARS,
  recommendedModeForMarkdown,
} from './largeMarkdown'

const WYSIWYG = 'wysiwyg' as EditorViewType
const PREVIEW = 'preview' as EditorViewType
const SOURCE = 'sourceCode' as EditorViewType

describe('largeMarkdown helpers', () => {
  it('classifies normal, large, and huge markdown sizes accurately', () => {
    expect(classifyMarkdownSize('# short')).toBe('normal')
    expect(classifyMarkdownSize('a'.repeat(LARGE_MARKDOWN_PREVIEW_CHARS))).toBe('large')
    expect(classifyMarkdownSize('a'.repeat(HUGE_MARKDOWN_SOURCE_CHARS))).toBe('huge')
  })

  it('routes large markdown away from slow WYSIWYG into fast Preview', () => {
    const largeBook = 'a'.repeat(670_000)
    expect(recommendedModeForMarkdown(largeBook, WYSIWYG)).toEqual({
      mode: PREVIEW,
      reason: 'large-preview',
    })
    expect(recommendedModeForMarkdown(largeBook, SOURCE)).toEqual({
      mode: SOURCE,
    })
    expect(recommendedModeForMarkdown('# Normal doc', WYSIWYG)).toEqual({
      mode: WYSIWYG,
    })
  })

  it('routes multi-megabyte markdown into virtualized Source mode', () => {
    const hugeBook = 'a'.repeat(HUGE_MARKDOWN_SOURCE_CHARS + 10)
    expect(recommendedModeForMarkdown(hugeBook, WYSIWYG)).toEqual({
      mode: SOURCE,
      reason: 'huge-source',
    })
    expect(recommendedModeForMarkdown(hugeBook, PREVIEW)).toEqual({
      mode: SOURCE,
      reason: 'huge-source',
    })
  })

  it('formats human-readable size labels', () => {
    expect(formatDocSizeLabel(512)).toBe('512 B')
    expect(formatDocSizeLabel(670_452)).toBe('670 KB')
    expect(formatDocSizeLabel(13_280_044)).toBe('13.3 MB')
  })

  it('extracts YAML frontmatter cleanly without affecting regular horizontal rules', () => {
    const book = `---
source: " Sample Book - Edition .pdf"
converted: 2025-12-14 03:40:23
method: pymupdf-fast
pages: 320
---

# Title

Body text.`
    const result = extractFrontmatter(book)
    expect(result.frontmatter).toEqual([
      { key: 'source', value: 'Sample Book - Edition .pdf' },
      { key: 'converted', value: '2025-12-14 03:40:23' },
      { key: 'method', value: 'pymupdf-fast' },
      { key: 'pages', value: '320' },
    ])
    expect(result.body.trimStart().startsWith('# Title')).toBe(true)

    const plainRule = `---\n\nJust a thematic break\n\n---`
    expect(extractFrontmatter(plainRule)).toEqual({ frontmatter: [], body: plainRule })
  })
})
