import {
  classifyLink,
  classifyWikiLink,
  describeTarget,
  findLinksInText,
  linkAtOffset,
  type LinkTarget,
  type TextLink,
} from './link-actions'

/**
 * DOM side of link handling: which element or text under the pointer is a
 * link, whether the surface is editable, and turning bare URLs / existing file
 * paths in rendered text into real anchors. Pure link logic stays in
 * `link-actions.ts`.
 */

/** Places where a document is shown. Anchors elsewhere are app chrome. */
export const DOCUMENT_SURFACE = '.markdown-body, .ProseMirror, .cm-editor, [data-mdviewy-links]'

/** Rich and source editors. A plain click there places the caret. */
export const EDITABLE_SURFACE = '[contenteditable="true"]'

export const EXTERNAL_SCHEME = /^(https?:|mailto:|tel:)/i

export type DomLink = {
  /** What to classify: an href, or the inner text of a wiki link. */
  href: string
  wiki?: boolean
  text: string
  element?: Element
}

export const isEditableElement = (element: Element | null): boolean =>
  Boolean(element?.closest(EDITABLE_SURFACE))

const WIKI_ATTRIBUTE = 'data-mdviewy-wiki'
const SOURCE_ATTRIBUTE = 'data-mdviewy-href'

/** The link an element is (or sits inside): anchor, wiki anchor or source-editor span. */
export const linkFromElement = (element: Element | null): DomLink | null => {
  if (!element) return null

  const wiki = element.closest(`[${WIKI_ATTRIBUTE}]`)
  if (wiki) {
    return { href: wiki.getAttribute(WIKI_ATTRIBUTE) || '', wiki: true, text: wiki.textContent || '', element: wiki }
  }

  const source = element.closest(`[${SOURCE_ATTRIBUTE}]`)
  if (source) {
    const href = source.getAttribute(SOURCE_ATTRIBUTE) || ''
    const isWiki = source.getAttribute('data-mdviewy-kind') === 'wiki'
    return { href, wiki: isWiki, text: source.textContent || '', element: source }
  }

  const anchor = element.closest('a[href]')
  if (!anchor) return null
  return { href: anchor.getAttribute('href') || '', text: anchor.textContent || '', element: anchor }
}

export const classifyDomLink = (link: DomLink, docPath?: string): LinkTarget =>
  link.wiki ? classifyWikiLink(link.href, { docPath }) : classifyLink(link.href, { docPath })

export const hintFor = (link: DomLink, docPath?: string): string =>
  describeTarget(classifyDomLink(link, docPath), link.href)

const BLOCK = 'p, li, td, th, h1, h2, h3, h4, h5, h6, blockquote, div'

type CaretPosition = { node: Node; offset: number }

const caretAt = (x: number, y: number): CaretPosition | null => {
  const doc = document as Document & {
    caretPositionFromPoint?: (x: number, y: number) => { offsetNode: Node; offset: number } | null
  }
  if (typeof doc.caretRangeFromPoint === 'function') {
    const range = doc.caretRangeFromPoint(x, y)
    return range ? { node: range.startContainer, offset: range.startOffset } : null
  }
  const position = doc.caretPositionFromPoint?.(x, y)
  return position ? { node: position.offsetNode, offset: position.offset } : null
}

/** Text of the block around `node` and the offset of `node`+`offset` inside it. */
const blockOffset = (block: Element, node: Node, offset: number): { text: string; offset: number } | null => {
  const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT)
  let text = ''
  let found = -1
  for (let current = walker.nextNode(); current; current = walker.nextNode()) {
    if (current === node) found = text.length + offset
    text += current.textContent ?? ''
  }
  return found < 0 ? null : { text, offset: found }
}

const linkAtNode = (node: Node, offset: number): DomLink | null => {
  if (node.nodeType !== Node.TEXT_NODE) return null
  const element = node.parentElement
  if (!element || element.closest('pre, code, a, .cm-editor')) return null
  const block = element.closest(BLOCK)
  if (!block) return null

  const placed = blockOffset(block, node, offset)
  if (!placed) return null
  const hit: TextLink | undefined = linkAtOffset(placed.text, placed.offset)
  if (!hit) return null
  return { href: hit.href, wiki: hit.kind === 'wiki', text: placed.text.slice(hit.start, hit.end) }
}

/** Link made of plain text (a bare URL or path) under the pointer. */
export const textLinkAtPoint = (x: number, y: number): DomLink | null => {
  const caret = caretAt(x, y)
  return caret ? linkAtNode(caret.node, caret.offset) : null
}

/** Link under the text caret, for the keyboard route. */
export const linkAtCaret = (): DomLink | null => {
  const selection = window.getSelection()
  if (!selection || selection.rangeCount === 0) return null
  const { anchorNode, anchorOffset } = selection
  if (!anchorNode) return null

  const element = anchorNode instanceof Element ? anchorNode : anchorNode.parentElement
  const real = linkFromElement(element)
  if (real) return real
  return linkAtNode(anchorNode, anchorOffset)
}

// ---------------------------------------------------------------------------
// Turning bare text into anchors (reading surfaces only)

export type LinkifyOptions = {
  docPath?: string
  exists: (path: string) => Promise<boolean>
  /** `~/…` → absolute; identity when unknown. */
  expand?: (path: string) => Promise<string>
  isCancelled?: () => boolean
  /** Upper bound for disk checks per call. */
  maxChecks?: number
}

const SKIP = 'a, code, pre, script, style, textarea, button, [data-mdviewy-bare]'

type Hit = { node: Text; link: TextLink; label: string }

/**
 * Wraps bare URLs and existing file paths found in text nodes in anchors.
 * Words, version numbers and code are never touched, and a path only becomes
 * a link when it exists on disk. Returns how many anchors were created.
 */
export const linkifyElement = async (root: HTMLElement, options: LinkifyOptions): Promise<number> => {
  const { docPath, exists, expand = async (path) => path, maxChecks = 80 } = options

  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode: (node) =>
      node.parentElement?.closest(SKIP) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT,
  })
  const nodes: Text[] = []
  for (let current = walker.nextNode(); current; current = walker.nextNode()) {
    nodes.push(current as Text)
  }

  const cache = new Map<string, Promise<boolean>>()
  let checks = 0
  const check = (path: string): Promise<boolean> => {
    const known = cache.get(path)
    if (known) return known
    if (checks >= maxChecks) return Promise.resolve(false)
    checks++
    const pending = expand(path).then((full) => exists(full)).catch(() => false)
    cache.set(path, pending)
    return pending
  }

  const hits: Hit[] = []
  for (const node of nodes) {
    if (!node.data || node.data.length > 20000) continue
    for (const link of findLinksInText(node.data)) {
      if (link.kind === 'markdown' || link.kind === 'autolink') continue

      if (link.kind === 'url') {
        if (classifyLink(link.href, { docPath }).kind === 'web') {
          hits.push({ node, link, label: link.href })
        }
        continue
      }

      if (link.kind === 'wiki') {
        const target = classifyWikiLink(link.href, { docPath })
        if (target.kind !== 'wiki') continue
        const present = await Promise.all(target.candidates.map(check))
        if (present.some(Boolean)) hits.push({ node, link, label: describeTarget(target, link.href) })
        continue
      }

      const target = classifyLink(link.href, { docPath })
      if (target.kind !== 'file') continue
      if (await check(target.path)) hits.push({ node, link, label: describeTarget(target, link.href) })
    }
  }

  if (options.isCancelled?.()) return 0

  const byNode = new Map<Text, Hit[]>()
  for (const hit of hits) byNode.set(hit.node, [...(byNode.get(hit.node) ?? []), hit])

  let created = 0
  for (const [node, found] of byNode) {
    if (!node.isConnected) continue
    const fragment = document.createDocumentFragment()
    let cursor = 0
    for (const { link, label } of found.sort((a, b) => a.link.start - b.link.start)) {
      if (link.start > cursor) fragment.append(node.data.slice(cursor, link.start))
      const anchor = document.createElement('a')
      anchor.textContent = node.data.slice(link.start, link.end)
      anchor.setAttribute('data-mdviewy-bare', link.kind)
      anchor.title = label
      if (link.kind === 'wiki') {
        anchor.setAttribute('href', '#')
        anchor.setAttribute(WIKI_ATTRIBUTE, link.href)
      } else {
        anchor.setAttribute('href', link.href)
      }
      fragment.append(anchor)
      cursor = link.end
      created++
    }
    if (cursor < node.data.length) fragment.append(node.data.slice(cursor))
    node.replaceWith(fragment)
  }
  return created
}

export { SOURCE_ATTRIBUTE as SOURCE_LINK_ATTRIBUTE }
