const FIND_MARK_ATTR = 'data-mdviewy-find'
const ACTIVE_MARK_ATTR = 'data-mdviewy-find-active'
const SKIP_ANCESTORS = 'script, style, textarea, input, select, mark[data-mdviewy-find]'

export interface PreviewSearchOptions {
  caseSensitive?: boolean
  maxMatches?: number
}

export interface PreviewSearchResult {
  marks: HTMLElement[]
  total: number
  capped: boolean
}

/**
 * Unwraps every search highlight mark inside `root` and merges adjacent text
 * nodes back to their original DOM structure.
 */
export function clearPreviewHighlights(root: HTMLElement | null): void {
  if (!root) return
  const marks = root.querySelectorAll(`mark[${FIND_MARK_ATTR}]`)
  if (marks.length === 0) return

  const parents = new Set<Node>()
  marks.forEach((mark) => {
    const parent = mark.parentNode
    if (!parent) return
    parents.add(parent)
    while (mark.firstChild) {
      parent.insertBefore(mark.firstChild, mark)
    }
    parent.removeChild(mark)
  })
  parents.forEach((parent) => parent.normalize())
}

/**
 * Highlights matches of `query` inside text nodes of `root` using `<mark>`
 * elements. Caps DOM replacements at `maxMatches` so searching a common letter
 * in a 670 KB+ book stays instantaneous.
 */
export function highlightPreviewMatches(
  root: HTMLElement | null,
  query: string,
  options: PreviewSearchOptions = {},
): PreviewSearchResult {
  if (!root) return { marks: [], total: 0, capped: false }
  clearPreviewHighlights(root)

  const needle = query
  if (!needle) return { marks: [], total: 0, capped: false }

  const caseSensitive = Boolean(options.caseSensitive)
  const maxMatches = options.maxMatches ?? 500
  const searchNeedle = caseSensitive ? needle : needle.toLocaleLowerCase()
  const needleLen = needle.length

  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode: (node) =>
      node.parentElement?.closest(SKIP_ANCESTORS)
        ? NodeFilter.FILTER_REJECT
        : NodeFilter.FILTER_ACCEPT,
  })

  const textNodes: Text[] = []
  for (let current = walker.nextNode(); current; current = walker.nextNode()) {
    const textNode = current as Text
    if (textNode.data.length >= needleLen) {
      textNodes.push(textNode)
    }
  }

  const marks: HTMLElement[] = []
  let total = 0
  let capped = false

  for (const node of textNodes) {
    const raw = node.data
    const haystack = caseSensitive ? raw : raw.toLocaleLowerCase()
    let pos = haystack.indexOf(searchNeedle)
    if (pos === -1) continue

    const fragment = document.createDocumentFragment()
    let cursor = 0
    let mutated = false

    while (pos !== -1) {
      total += 1
      if (marks.length < maxMatches) {
        if (pos > cursor) {
          fragment.append(raw.slice(cursor, pos))
        }
        const mark = document.createElement('mark')
        mark.setAttribute(FIND_MARK_ATTR, 'match')
        mark.textContent = raw.slice(pos, pos + needleLen)
        fragment.append(mark)
        marks.push(mark)
        cursor = pos + needleLen
        mutated = true
      } else {
        capped = true
      }
      pos = haystack.indexOf(searchNeedle, pos + needleLen)
    }

    if (mutated) {
      if (cursor < raw.length) {
        fragment.append(raw.slice(cursor))
      }
      node.replaceWith(fragment)
    }
  }

  return { marks, total, capped }
}

/**
 * Activates a single highlighted match and scrolls it smoothly into view inside
 * `scrollContainer` (or the element's own scroll ancestor).
 */
export function activatePreviewMatch(
  marks: HTMLElement[],
  index: number,
  scrollContainer?: HTMLElement | null,
): number | null {
  marks.forEach((mark) => mark.removeAttribute(ACTIVE_MARK_ATTR))
  if (marks.length === 0) return null

  const normalized = ((index % marks.length) + marks.length) % marks.length
  const target = marks[normalized]
  if (!target) return null

  target.setAttribute(ACTIVE_MARK_ATTR, 'true')
  if (scrollContainer && target.isConnected) {
    const containerRect = scrollContainer.getBoundingClientRect()
    const targetRect = target.getBoundingClientRect()
    const nextTop =
      scrollContainer.scrollTop +
      targetRect.top -
      containerRect.top -
      Math.max(80, scrollContainer.clientHeight * 0.35)
    scrollContainer.scrollTo({ top: Math.max(0, nextTop), behavior: 'smooth' })
  } else if (target.isConnected && typeof target.scrollIntoView === 'function') {
    target.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }
  return normalized
}
