import type { EditorViewType } from 'rme'

/**
 * Thresholds measured against real book-length Markdown files (670 KB – 13 MB):
 * - At 200 KB+, RME's ProseMirror WYSIWYG parser takes >1s to mount and >7s
 *   per `docToString` serialization, freezing the WebView. GitHub Preview
 *   (`marked`) renders 670 KB in ~170 ms with full typography and outline.
 * - At 2.5 MB+, even a full HTML DOM preview creates tens of thousands of DOM
 *   nodes, whereas CodeMirror 6 (`sourceCode`) virtualizes the viewport and
 *   opens in milliseconds.
 */
export const LARGE_MARKDOWN_PREVIEW_CHARS = 200_000
export const HUGE_MARKDOWN_SOURCE_CHARS = 2_500_000

/**
 * Above this ProseMirror nodeSize, live word-count updates read plain text
 * directly from the document instead of running `delegate.docToString`.
 */
export const LARGE_WYSIWYG_NODE_SIZE = 50_000

export type MarkdownSizeClass = 'normal' | 'large' | 'huge'
export type LargeModeReason = 'large-preview' | 'huge-source'

export function classifyMarkdownSize(content: string): MarkdownSizeClass {
  const len = content.length
  if (len >= HUGE_MARKDOWN_SOURCE_CHARS) return 'huge'
  if (len >= LARGE_MARKDOWN_PREVIEW_CHARS) return 'large'
  return 'normal'
}

export function recommendedModeForMarkdown(
  content: string,
  preferredMode: EditorViewType,
): { mode: EditorViewType; reason?: LargeModeReason } {
  const sizeClass = classifyMarkdownSize(content)
  if (sizeClass === 'huge') {
    if (preferredMode !== ('sourceCode' as EditorViewType)) {
      return { mode: 'sourceCode' as EditorViewType, reason: 'huge-source' }
    }
    return { mode: preferredMode, reason: 'huge-source' }
  }
  if (sizeClass === 'large' && preferredMode === ('wysiwyg' as EditorViewType)) {
    return { mode: 'preview' as EditorViewType, reason: 'large-preview' }
  }
  return { mode: preferredMode }
}

export function formatDocSizeLabel(chars: number): string {
  if (chars >= 1_000_000) {
    return `${(chars / 1_000_000).toFixed(1)} MB`
  }
  if (chars >= 1_000) {
    return `${Math.round(chars / 1_000)} KB`
  }
  return `${chars} B`
}

export interface FrontmatterEntry {
  key: string
  value: string
}

/**
 * Splits leading YAML frontmatter (`---\nkey: value\n---\n`) for clean preview
 * rendering without touching ordinary horizontal rules (`---`) in the body.
 */
export function extractFrontmatter(markdown: string): {
  frontmatter: FrontmatterEntry[]
  body: string
} {
  const match = /^---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/.exec(markdown)
  if (!match) {
    return { frontmatter: [], body: markdown }
  }

  const rawBlock = match[1]
  const lines = rawBlock.split(/\r?\n/)
  const entries: FrontmatterEntry[] = []

  for (const line of lines) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('#')) continue
    const sep = trimmed.indexOf(':')
    if (sep <= 0) {
      // Not simple key: value YAML frontmatter — leave untouched.
      return { frontmatter: [], body: markdown }
    }
    const key = trimmed.slice(0, sep).trim()
    let value = trimmed.slice(sep + 1).trim()
    if (
      (value.startsWith('"') && value.endsWith('"') && value.length >= 2) ||
      (value.startsWith("'") && value.endsWith("'") && value.length >= 2)
    ) {
      value = value.slice(1, -1).trim()
    }
    if (key) {
      entries.push({ key, value })
    }
  }

  if (entries.length === 0) {
    return { frontmatter: [], body: markdown }
  }

  return {
    frontmatter: entries,
    body: markdown.slice(match[0].length),
  }
}
