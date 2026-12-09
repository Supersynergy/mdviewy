import { isDangerousExecPath, resolveLocalHref } from './localLink'

/**
 * Pure link logic shared by every surface (rich editor, source editor, preview,
 * RTF, context menus): what a link is, where it points, whether it may be
 * opened, and how text is scanned for links nobody wrapped in Markdown.
 *
 * Nothing here touches the disk or the DOM. Callers inject the effects
 * (`LinkOpenDeps`) so the security rules can be tested as plain functions.
 */

/** Schemes that may be handed to the system. Everything else is refused. */
const ALLOWED_SCHEMES = ['http:', 'https:', 'mailto:', 'tel:'] as const

// Two or more characters, so a Windows drive letter (`C:\x`) stays a path.
const SCHEME = /^[a-zA-Z][a-zA-Z0-9+.-]+:/

export type BlockedReason = 'scheme' | 'exec' | 'remote-file' | 'no-document'

export type LinkTarget =
  | { kind: 'empty' }
  | { kind: 'web'; url: string }
  | { kind: 'mail'; url: string }
  | { kind: 'tel'; url: string }
  /** `#heading` inside the current document; `anchor` is decoded, may be ''. */
  | { kind: 'anchor'; anchor: string }
  | { kind: 'file'; path: string; anchor?: string }
  | { kind: 'wiki'; name: string; anchor?: string; candidates: string[] }
  | { kind: 'blocked'; reason: BlockedReason; href: string; path?: string }

export type LinkContext = { docPath?: string }

const safeDecode = (value: string): string => {
  try {
    return decodeURIComponent(value)
  } catch {
    return value
  }
}

const dirOf = (path?: string): string | undefined =>
  path ? path.replace(/[\\/][^\\/]*$/, '') || '/' : undefined

/** The part of an href after its first `#`, decoded. `undefined` when absent. */
const anchorOf = (href: string): string | undefined => {
  const index = href.indexOf('#')
  if (index < 0) return undefined
  const anchor = safeDecode(href.slice(index + 1))
  return anchor || undefined
}

/** Classifies one `href` exactly as a click or a menu would treat it. */
export const classifyLink = (href: string, context: LinkContext = {}): LinkTarget => {
  const raw = (href || '').trim()
  if (!raw) return { kind: 'empty' }

  if (raw.startsWith('#')) return { kind: 'anchor', anchor: safeDecode(raw.slice(1)) }

  if (SCHEME.test(raw)) {
    const scheme = raw.slice(0, raw.indexOf(':') + 1).toLowerCase()

    if (scheme === 'file:') {
      const path = resolveLocalHref(raw, context.docPath)
      if (!path) return { kind: 'blocked', reason: 'remote-file', href: raw }
      return fileTarget(path, anchorOf(raw), raw)
    }

    if (!(ALLOWED_SCHEMES as readonly string[]).includes(scheme)) {
      return { kind: 'blocked', reason: 'scheme', href: raw }
    }

    if (scheme === 'mailto:') return { kind: 'mail', url: raw }
    if (scheme === 'tel:') return { kind: 'tel', url: raw }

    try {
      const url = new URL(raw)
      if (!url.hostname) return { kind: 'blocked', reason: 'scheme', href: raw }
    } catch {
      return { kind: 'blocked', reason: 'scheme', href: raw }
    }
    return { kind: 'web', url: raw }
  }

  const path = resolveLocalHref(raw, context.docPath)
  if (!path) return { kind: 'blocked', reason: 'no-document', href: raw }
  return fileTarget(path, anchorOf(raw), raw)
}

const fileTarget = (path: string, anchor: string | undefined, href: string): LinkTarget =>
  isDangerousExecPath(path)
    ? { kind: 'blocked', reason: 'exec', href, path }
    : { kind: 'file', path, anchor }

/** `[[Note]]`, `[[Note#Heading]]`, `[[Note|label]]` → files next to the document. */
export const classifyWikiLink = (inner: string, context: LinkContext = {}): LinkTarget => {
  const withoutLabel = inner.split('|', 1)[0].trim()
  const hash = withoutLabel.indexOf('#')
  const name = (hash < 0 ? withoutLabel : withoutLabel.slice(0, hash)).trim()
  const anchor = hash < 0 ? undefined : withoutLabel.slice(hash + 1).trim() || undefined

  if (!name) return anchor ? { kind: 'anchor', anchor } : { kind: 'empty' }
  if (/[\\/]\.\.(?:[\\/]|$)|^\.\.[\\/]/.test(name) || SCHEME.test(name)) {
    return { kind: 'blocked', reason: 'scheme', href: `[[${inner}]]` }
  }

  const dir = dirOf(context.docPath)
  if (!dir) return { kind: 'blocked', reason: 'no-document', href: `[[${inner}]]` }

  const hasExtension = /\.[A-Za-z0-9]{1,8}$/.test(name)
  const base = `${dir.replace(/\/$/, '')}/${name}`
  const candidates = (hasExtension ? [base, `${base}.md`] : [`${base}.md`, base]).filter(
    (candidate) => !isDangerousExecPath(candidate),
  )
  return { kind: 'wiki', name, anchor, candidates }
}

// ---------------------------------------------------------------------------
// Anchors

/** GitHub-style heading slug, the same one the preview puts into `id=`. */
export const headingSlug = (value: string): string =>
  value
    .toLocaleLowerCase()
    .replace(/<[^>]*>/g, '')
    .replace(/[^\p{L}\p{N}\s-]/gu, '')
    .trim()
    .replace(/\s+/g, '-')

/**
 * Index of the heading an `#anchor` names, or -1. Repeated headings get the
 * GitHub suffixes (`intro`, `intro-1`, `intro-2`). `#Heading Text` written by
 * hand matches as well as the slug form.
 */
export const findHeadingIndex = (headings: string[], anchor: string): number => {
  const wanted = headingSlug(anchor)
  if (!wanted) return -1

  const seen = new Map<string, number>()
  for (let index = 0; index < headings.length; index++) {
    const base = headingSlug(headings[index])
    const count = seen.get(base) ?? 0
    seen.set(base, count + 1)
    const id = count === 0 ? base : `${base}-${count}`
    if (id === wanted || id === anchor.toLocaleLowerCase()) return index
  }
  return -1
}

// ---------------------------------------------------------------------------
// Opening

export type LinkMessage =
  | { key: 'link.not_found'; path: string }
  | { key: 'link.blocked_exec'; name: string }
  | { key: 'link.blocked_scheme'; href: string }
  | { key: 'link.blocked_remote'; href: string }
  | { key: 'link.no_document'; href: string }
  | { key: 'link.anchor_missing'; anchor: string }
  | { key: 'link.open_failed'; target: string }

export type OpenResult =
  | { status: 'opened'; target: LinkTarget; path?: string }
  | { status: 'blocked' | 'missing' | 'failed'; target: LinkTarget; message?: LinkMessage }

export type LinkOpenDeps = {
  exists: (path: string) => Promise<boolean>
  openUrl: (url: string) => Promise<void>
  /** Opens the file in a tab; false = the app cannot display this type. */
  openInApp: (path: string) => Promise<boolean>
  /** System default app. Receives only existing, non-executable paths. */
  openExternal: (path: string) => Promise<void>
  /** Scrolls the active document; false = no such heading. */
  scrollToAnchor: (anchor: string, path?: string) => Promise<boolean> | boolean
  notify: (message: LinkMessage) => void
}

const fileName = (path: string) => path.split(/[\\/]/).filter(Boolean).pop() ?? path

/**
 * Opens a link. The order is the security contract:
 * scheme allow-list → executable block → existence → app or system handler.
 * A path is never handed to the system before it has passed all three.
 */
export const openLinkTarget = async (
  target: LinkTarget,
  deps: LinkOpenDeps,
): Promise<OpenResult> => {
  const fail = (
    status: 'blocked' | 'missing' | 'failed',
    message: LinkMessage,
  ): OpenResult => {
    deps.notify(message)
    return { status, target, message }
  }

  try {
    switch (target.kind) {
      case 'empty':
        return { status: 'failed', target }
      case 'web':
      case 'mail':
      case 'tel':
        await deps.openUrl(target.url)
        return { status: 'opened', target }
      case 'anchor': {
        if (!target.anchor) {
          await deps.scrollToAnchor('')
          return { status: 'opened', target }
        }
        return (await deps.scrollToAnchor(target.anchor))
          ? { status: 'opened', target }
          : fail('missing', { key: 'link.anchor_missing', anchor: target.anchor })
      }
      case 'blocked':
        if (target.reason === 'exec') {
          return fail('blocked', { key: 'link.blocked_exec', name: fileName(target.path ?? target.href) })
        }
        if (target.reason === 'remote-file') {
          return fail('blocked', { key: 'link.blocked_remote', href: target.href })
        }
        if (target.reason === 'no-document') {
          return fail('blocked', { key: 'link.no_document', href: target.href })
        }
        return fail('blocked', { key: 'link.blocked_scheme', href: target.href })
      case 'wiki': {
        for (const candidate of target.candidates) {
          if (await deps.exists(candidate)) {
            return openLinkTarget({ kind: 'file', path: candidate, anchor: target.anchor }, deps)
          }
        }
        return fail('missing', {
          key: 'link.not_found',
          path: target.candidates[0] ?? target.name,
        })
      }
      case 'file': {
        if (isDangerousExecPath(target.path)) {
          return fail('blocked', { key: 'link.blocked_exec', name: fileName(target.path) })
        }
        if (!(await deps.exists(target.path))) {
          return fail('missing', { key: 'link.not_found', path: target.path })
        }
        if (await deps.openInApp(target.path)) {
          if (target.anchor) await deps.scrollToAnchor(target.anchor, target.path)
          return { status: 'opened', target, path: target.path }
        }
        await deps.openExternal(target.path)
        return { status: 'opened', target, path: target.path }
      }
    }
  } catch {
    const label =
      target.kind === 'file' ? target.path : target.kind === 'web' ? target.url : target.kind
    return fail('failed', { key: 'link.open_failed', target: label })
  }
}

// ---------------------------------------------------------------------------
// Text scanning

export type TextLinkKind = 'markdown' | 'autolink' | 'wiki' | 'url' | 'path'

export type TextLink = {
  start: number
  end: number
  kind: TextLinkKind
  /** What to classify: the href, a `www.` URL made absolute, or the path. */
  href: string
  label?: string
}

const MARKDOWN_LINK =
  /(?<!!)\[([^\]\n]*)\]\(\s*(<[^>\n]*>|(?:[^()\s]|\([^()\s]*\))*)(?:\s+(?:"[^"\n]*"|'[^'\n]*'))?\s*\)/g
const AUTOLINK = /<([a-zA-Z][a-zA-Z0-9+.-]+:[^\s<>]+)>/g
const WIKI_LINK = /\[\[([^\[\]\n]+)\]\]/g
const BARE_URL = /(?<![\w@/.-])(?:(?:https?:\/\/|file:\/\/\/)[^\s<>"'`]+|www\.[^\s<>"'`]+)/gi
const TOKEN = /[^\s"'`<>()\[\]{}|,;]+/g
const CODE_SPAN = /(`+)[^`\n]*?\1/g
const IMAGE = /!\[[^\]\n]*\]\((?:[^()\n]|\([^()\n]*\))*\)/g

const TRAILING = /[.,;:!?'"*_~]+$/

/** Drops sentence punctuation and unbalanced closers from the end of a URL. */
const trimUrl = (value: string): string => {
  let url = value
  for (;;) {
    const before = url
    url = url.replace(TRAILING, '')
    for (const [open, close] of [['(', ')'], ['[', ']'], ['{', '}']] as const) {
      while (url.endsWith(close) && count(url, close) > count(url, open)) url = url.slice(0, -1)
    }
    if (url === before) return url
  }
}

const count = (value: string, char: string) => value.split(char).length - 1

const HOST = /^(?:https?:\/\/)?(?:localhost(?::\d+)?|(?:[A-Za-z0-9-]+\.)+[A-Za-z][A-Za-z0-9-]*(?::\d+)?)(?:[/?#]|$)/i

/** A bare `http(s)://…` or `www.…` string worth turning into a link. */
export const isBareUrl = (value: string): boolean => {
  if (/^file:\/\/\//i.test(value)) return value.length > 8
  const withoutScheme = value.replace(/^www\./i, 'x.')
  return HOST.test(/^https?:\/\//i.test(value) ? value : `https://${withoutScheme}`)
}

const EXTENSION = /\.[A-Za-z][A-Za-z0-9]{0,9}$/

/**
 * A token that names a file: `~/x/y.md`, `./a.md`, `../a/b.txt`, `/abs/p.pdf`,
 * `docs/a.md`. A single word with a dot (`Node.js`, `README.md`, `v1.2.3`,
 * `example.com`) is prose, not a path — and every candidate is still checked
 * against the disk before it becomes a link.
 */
export const isPathCandidate = (value: string): boolean => {
  if (value.length < 3 || value.length > 400) return false
  if (/^[a-zA-Z][a-zA-Z0-9+.-]+:/.test(value) || value.includes('//') || value.includes('\\')) {
    return false
  }
  if (/[*?<>|"]/.test(value)) return false

  const prefixed = /^(?:~\/|\.{1,2}\/|\/)/.test(value)
  const segments = value.replace(/^(?:~\/|\.{1,2}\/|\/)/, '').split('/')
  if (segments.some((segment) => segment === '')) return false
  if (segments.some((segment) => segment.length > 120)) return false

  const last = segments[segments.length - 1]
  if (!EXTENSION.test(last)) {
    // `/Users/me/notes` or `~/notes` are folders: only with an explicit anchor
    // (`~/`, `./`, `/`) and at least two segments or a home prefix.
    return prefixed && (segments.length >= 2 || value.startsWith('~/'))
  }
  if (/^\d+(?:\.\d+)+$/.test(last)) return false
  return prefixed || segments.length >= 2
}

const overlaps = (ranges: Array<[number, number]>, start: number, end: number) =>
  ranges.some(([from, to]) => start < to && end > from)

/**
 * Finds every link-like span in a run of text (one source line, one paragraph).
 * Matches inside inline code are ignored. Results are sorted and do not overlap.
 * Bare paths are only *candidates*; the caller confirms them against the disk.
 */
export const findLinksInText = (text: string): TextLink[] => {
  if (!text) return []

  const taken: Array<[number, number]> = []
  const found: TextLink[] = []
  const codeRanges: Array<[number, number]> = []

  for (const match of text.matchAll(CODE_SPAN)) {
    codeRanges.push([match.index!, match.index! + match[0].length])
  }

  // Images are not links, and their targets must not be re-found as paths.
  for (const match of text.matchAll(IMAGE)) {
    taken.push([match.index!, match.index! + match[0].length])
  }

  const add = (link: TextLink) => {
    if (overlaps(codeRanges, link.start, link.end) || overlaps(taken, link.start, link.end)) return
    taken.push([link.start, link.end])
    found.push(link)
  }

  for (const match of text.matchAll(MARKDOWN_LINK)) {
    const target = match[2].startsWith('<') ? match[2].slice(1, -1) : match[2]
    add({
      start: match.index!,
      end: match.index! + match[0].length,
      kind: 'markdown',
      href: target,
      label: match[1],
    })
  }

  for (const match of text.matchAll(WIKI_LINK)) {
    add({ start: match.index!, end: match.index! + match[0].length, kind: 'wiki', href: match[1] })
  }

  for (const match of text.matchAll(AUTOLINK)) {
    add({
      start: match.index!,
      end: match.index! + match[0].length,
      kind: 'autolink',
      href: match[1],
    })
  }

  for (const match of text.matchAll(BARE_URL)) {
    const url = trimUrl(match[0])
    if (!isBareUrl(url)) continue
    add({
      start: match.index!,
      end: match.index! + url.length,
      kind: /^file:/i.test(url) ? 'path' : 'url',
      href: /^www\./i.test(url) ? `https://${url}` : url,
    })
  }

  for (const match of text.matchAll(TOKEN)) {
    const start = match.index!
    // Characters glued to the token on the left mean it is not a path start
    // (`foo:/bar`, `a=/b`, `http://x/y` was already taken above).
    const before = text[start - 1]
    if (before && /[:=@\w]/.test(before)) continue
    const token = trimUrl(match[0])
    if (!isPathCandidate(token)) continue
    add({ start, end: start + token.length, kind: 'path', href: token })
  }

  return found.sort((a, b) => a.start - b.start)
}

/** The link under `offset` (a caret or a hit-test position), if any. */
export const linkAtOffset = (text: string, offset: number): TextLink | undefined =>
  findLinksInText(text).find((link) => offset >= link.start && offset <= link.end)

// ---------------------------------------------------------------------------
// Copy helpers for the context menu

/** `[text](href)` with the characters that would end the link escaped. */
export const toMarkdownLink = (text: string, href: string): string => {
  const label = text.replace(/\\/g, '\\\\').replace(/([\[\]])/g, '\\$1')
  const needsBrackets = /[\s()<>]/.test(href)
  return `[${label}](${needsBrackets ? `<${href.replace(/[<>]/g, encodeURIComponent)}>` : href})`
}

/** Path of `target` relative to `fromDir`; absolute when they share no root. */
export const relativePath = (fromDir: string | undefined, target: string): string => {
  if (!fromDir || !target.startsWith('/') || !fromDir.startsWith('/')) return target
  const from = fromDir.split('/').filter(Boolean)
  const to = target.split('/').filter(Boolean)

  let shared = 0
  while (shared < from.length && shared < to.length - 1 && from[shared] === to[shared]) shared++

  const up = from.slice(shared).map(() => '..')
  const rest = to.slice(shared)
  const joined = [...up, ...rest].join('/')
  return joined || '.'
}

export type ImageSource =
  | { kind: 'file'; path: string }
  | { kind: 'web'; url: string }
  | { kind: 'inline' }
  | { kind: 'none' }

// What Tauri's convertFileSrc produces: asset://localhost/<encoded path>
// (macOS, Linux) or http(s)://asset.localhost/<encoded path> (Windows).
const ASSET_SOURCE = /^(?:asset:\/\/localhost|https?:\/\/asset\.localhost)\/(.+)$/i

/** Where an `<img src>` really comes from, undoing the asset-protocol wrapping. */
export const resolveImageSource = (src: string, docPath?: string): ImageSource => {
  const raw = (src || '').trim()
  if (!raw) return { kind: 'none' }
  if (/^(?:data|blob):/i.test(raw)) return { kind: 'inline' }

  const asset = ASSET_SOURCE.exec(raw)
  if (asset) {
    const path = safeDecode(asset[1].split(/[?#]/, 1)[0])
    return { kind: 'file', path: path.startsWith('/') || /^[A-Za-z]:/.test(path) ? path : `/${path}` }
  }

  const target = classifyLink(raw, { docPath })
  if (target.kind === 'web') return { kind: 'web', url: target.url }
  if (target.kind === 'file') return { kind: 'file', path: target.path }
  return { kind: 'none' }
}

/** Short text for a hover hint: what the link would open. */
export const describeTarget = (target: LinkTarget, href: string): string => {
  switch (target.kind) {
    case 'web':
    case 'mail':
    case 'tel':
      return target.url
    case 'file':
      return target.anchor ? `${target.path}#${target.anchor}` : target.path
    case 'anchor':
      return `#${target.anchor}`
    case 'wiki':
      return target.candidates[0] ?? target.name
    default:
      return href
  }
}
