import { classifyLink, findLinksInText, linkAtOffset, type TextLinkKind } from '@/helper/link-actions'
import { SOURCE_LINK_ATTRIBUTE } from '@/helper/link-dom'
import { Prec, RangeSetBuilder, StateEffect, type Extension } from '@codemirror/state'
import { Decoration, EditorView, keymap, ViewPlugin, type DecorationSet, type ViewUpdate } from '@codemirror/view'
import type { MfCodemirrorView } from 'rme'

/**
 * Links in the Markdown source editor: URLs, `[text](target)`, `<autolinks>`,
 * `[[wiki]]` and file paths that exist are underlined; Cmd/Ctrl+click opens
 * them (the click itself is handled by the document-level link hook, which
 * reads the `data-mdviewy-href` attribute set here) and Cmd/Ctrl+Enter opens
 * the one under the caret. Fenced and inline code are never decorated.
 */

export type SourceLinkHost = {
  docPath: () => string | undefined
  /** `~/x` → absolute. */
  expand: (path: string) => Promise<string>
  exists: (path: string) => Promise<boolean>
  open: (href: string, wiki: boolean) => void
}

const refresh = StateEffect.define<null>()

const MAX_DECORATED_CHARS = 600_000

const linkMark = (href: string, kind: TextLinkKind) =>
  Decoration.mark({
    class: 'cm-mdviewy-link',
    attributes: { [SOURCE_LINK_ATTRIBUTE]: href, 'data-mdviewy-kind': kind },
  })

/** Line numbers (1-based) that sit inside a fenced code block. */
const fencedLines = (view: EditorView, upTo: number): Set<number> => {
  const fenced = new Set<number>()
  let fence = ''
  const { doc } = view.state
  for (let n = 1; n <= Math.min(upTo, doc.lines); n++) {
    const text = doc.line(n).text
    const delimiter = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(text)
    if (delimiter) {
      if (!fence && !(delimiter[1][0] === '`' && delimiter[2].includes('`'))) fence = delimiter[1]
      else if (fence && delimiter[1].startsWith(fence) && !delimiter[2].trim()) fence = ''
      fenced.add(n)
      continue
    }
    if (fence || /^(?: {4}| {0,3}\t)/.test(text)) fenced.add(n)
  }
  return fenced
}

const createPlugin = (host: SourceLinkHost) =>
  ViewPlugin.fromClass(
    class {
      decorations: DecorationSet = Decoration.none
      private known = new Map<string, boolean>()
      private pending = new Set<string>()
      private destroyed = false

      constructor(private view: EditorView) {
        this.decorations = this.build()
      }

      update(update: ViewUpdate) {
        if (
          update.docChanged ||
          update.viewportChanged ||
          update.transactions.some((tr) => tr.effects.some((effect) => effect.is(refresh)))
        ) {
          this.decorations = this.build()
        }
      }

      destroy() {
        this.destroyed = true
      }

      private checkPath(href: string) {
        const target = classifyLink(href, { docPath: host.docPath() })
        if (target.kind !== 'file') return
        const key = target.path
        if (this.known.has(key) || this.pending.has(key) || this.pending.size > 40) return
        this.pending.add(key)
        void host
          .expand(key)
          .then((full) => host.exists(full))
          .catch(() => false)
          .then((present) => {
            this.pending.delete(key)
            this.known.set(key, present)
            if (present && !this.destroyed) this.view.dispatch({ effects: refresh.of(null) })
          })
      }

      private build(): DecorationSet {
        const { doc } = this.view.state
        if (doc.length > MAX_DECORATED_CHARS) return Decoration.none

        const ranges = this.view.visibleRanges
        if (!ranges.length) return Decoration.none
        const lastLine = doc.lineAt(ranges[ranges.length - 1].to).number
        const fenced = fencedLines(this.view, lastLine)
        const builder = new RangeSetBuilder<Decoration>()
        const seen = new Set<number>()

        for (const { from, to } of ranges) {
          for (let pos = from; pos <= to; ) {
            const line = doc.lineAt(pos)
            pos = line.to + 1
            if (seen.has(line.number)) continue
            seen.add(line.number)
            if (fenced.has(line.number) || line.length > 4000) continue

            for (const link of findLinksInText(line.text)) {
              if (link.kind === 'path') {
                const target = classifyLink(link.href, { docPath: host.docPath() })
                if (target.kind !== 'file') continue
                if (!this.known.get(target.path)) {
                  this.checkPath(link.href)
                  continue
                }
              }
              builder.add(line.from + link.start, line.from + link.end, linkMark(link.href, link.kind))
            }
          }
        }
        return builder.finish()
      }
    },
    { decorations: (plugin) => plugin.decorations },
  )

const openAtCaret = (host: SourceLinkHost) => (view: EditorView): boolean => {
  const head = view.state.selection.main.head
  const line = view.state.doc.lineAt(head)
  if (fencedLines(view, line.number).has(line.number)) return false
  const link = linkAtOffset(line.text, head - line.from)
  if (!link) return false
  host.open(link.href, link.kind === 'wiki')
  return true
}

export const sourceLinks = (host: SourceLinkHost): Extension => [
  createPlugin(host),
  // Ahead of the Sublime "insert blank line" binding; falls through when the
  // caret is not on a link.
  Prec.high(keymap.of([{ key: 'Mod-Enter', run: openAtCaret(host) }])),
  EditorView.baseTheme({
    '.cm-mdviewy-link': {
      textDecoration: 'underline dotted',
      textUnderlineOffset: '3px',
    },
  }),
]

export function installSourceLinks(view: MfCodemirrorView, host: SourceLinkHost) {
  view.cm.dispatch({ effects: StateEffect.appendConfig.of(sourceLinks(host)) })
}
