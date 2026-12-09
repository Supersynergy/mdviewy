import { findHeadingIndex } from '@/helper/link-actions'

/**
 * Scrolls the active document to the heading an `#anchor` names.
 * Rich editor and preview read headings from the DOM; the source editor reads
 * them from the Markdown text, skipping fenced code.
 */

export type SourceHeading = { text: string; line: number }

/** ATX headings (`## Title`) outside fenced code, 0-based line numbers. */
export const collectSourceHeadings = (lines: string[]): SourceHeading[] => {
  const headings: SourceHeading[] = []
  let fence = ''
  lines.forEach((text, line) => {
    const delimiter = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(text)
    if (delimiter) {
      if (!fence && !(delimiter[1][0] === '`' && delimiter[2].includes('`'))) fence = delimiter[1]
      else if (fence && delimiter[1].startsWith(fence) && !delimiter[2].trim()) fence = ''
      return
    }
    if (fence) return
    const match = /^ {0,3}#{1,6}[ \t]+(.+?)(?:[ \t]+#+)?[ \t]*$/.exec(text)
    if (match) headings.push({ text: match[1], line })
  })
  return headings
}

/** Index into `collectSourceHeadings(lines)` for an anchor, or -1. */
export const findSourceHeading = (lines: string[], anchor: string): SourceHeading | undefined => {
  const headings = collectSourceHeadings(lines)
  const index = findHeadingIndex(
    headings.map((heading) => heading.text),
    anchor,
  )
  return index < 0 ? undefined : headings[index]
}

/** Heading element in a rendered document (rich editor or preview). */
export const findRenderedHeading = (root: Element, anchor: string): Element | undefined => {
  const headings = Array.from(root.querySelectorAll('h1, h2, h3, h4, h5, h6'))
  const index = findHeadingIndex(
    headings.map((heading) => heading.textContent ?? ''),
    anchor,
  )
  return index < 0 ? undefined : headings[index]
}
