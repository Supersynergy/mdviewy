import {
  classifyLink,
  classifyWikiLink,
  relativePath,
  resolveImageSource,
  toMarkdownLink,
} from '@/helper/link-actions'
import { linkFromElement } from '@/helper/link-dom'
import type { MenuItemData } from 'zens'

/**
 * What the pointer was over when the menu opened. Everything the menu offers
 * has to come from this — an entry that cannot act on the current target is
 * noise, and the WebKit default menu is already full of that.
 */
export type EditorContextTarget = {
  selection: string
  link?: { href: string; text: string; wiki?: boolean; resolvedPath?: string | null }
  image?: { src: string; resolvedPath?: string | null }
  /** False in read-only surfaces (preview): no cut, paste, formatting or insertion. */
  editable?: boolean
  /** Folder that relative paths in the menu are shown against. */
  rootPath?: string
  inCodeBlock: boolean
  inTable: boolean
  filePath?: string
  /** Paths found in the selection or the clicked line, already resolved. */
  paths?: Array<{ label: string; path: string }>
  /** Plain text of the whole document, for reading it aloud. */
  documentText?: string
}

export type SpeechChoice = { id: string; label: string; detail?: string }

export type EditorContextActions = {
  /** Names of the editor commands that exist on this document. */
  available: (command: string) => boolean
  run: (command: string, attrs?: Record<string, unknown>) => void
  copy: (text: string) => void
  cut: () => void
  paste: () => void
  pastePlainText: () => void
  findInDocument: (query: string) => void
  openLink: (href: string, wiki?: boolean) => void
  revealInFinder: () => void
  copyAiPrompt: (selection: string) => void
  /** Voices installed on this machine; empty hides the speech group. */
  speechEngines: SpeechChoice[]
  speak: (engineId: string, text: string) => void
  stopSpeaking: () => void
  revealPath: (path: string) => void
  openPath: (path: string) => void
  openPathInTerminal: (path: string) => void
  /** Opens a resolvable local path in a MDMaster tab; false = not displayable. */
  openInApp: (path: string) => Promise<boolean> | boolean
  askAgent: (agent: 'claude' | 'codex', text: string) => void
  replaceSelection: (text: string) => void
  insertText: (text: string) => void
  selectAll?: () => void
  copyImage?: (src: string) => void
  /** Translates a menu label; defaults to the English text. */
  t?: (key: string, fallback: string, params?: Record<string, string>) => string
}

const divider = { type: 'divider' as const }

/** `Cmd` on macOS, `Ctrl` elsewhere — the menu shows what the user would press. */
const modifier = () =>
  typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.userAgent) ? 'Cmd' : 'Ctrl'

const truncate = (value: string, max = 32) => {
  const flat = value.replace(/\s+/g, ' ').trim()
  return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat
}

/**
 * Builds the editor context menu for one right-click.
 *
 * Rules that keep it useful:
 * - only entries whose command exists (`available`) are added, so nothing is dead;
 * - the target decides the top group — link, image, table, code block, selection;
 * - formatting and block conversion live one level deep, everything else is flat.
 */
export const buildEditorContextMenu = (
  target: EditorContextTarget,
  actions: EditorContextActions,
): MenuItemData[] => {
  const items: MenuItemData[] = []
  const mod = modifier()
  const hasSelection = target.selection.trim().length > 0

  const L = (key: string, fallback: string, params?: Record<string, string>) =>
    actions.t
      ? actions.t(key, fallback, params)
      : fallback.replace(/\{\{(\w+)\}\}/g, (_, name: string) => params?.[name] ?? '')
  const editable = target.editable !== false
  const docDir = target.filePath ? target.filePath.replace(/[\\/][^\\/]*$/, '') : undefined
  const relativeBase = target.rootPath ?? docDir

  if (target.link) {
    const { href, text, resolvedPath, wiki } = target.link
    const linkTarget = wiki
      ? classifyWikiLink(href, { docPath: target.filePath })
      : resolvedPath
        ? ({ kind: 'file', path: resolvedPath } as const)
        : classifyLink(href, { docPath: target.filePath })

    switch (linkTarget.kind) {
      case 'web':
        items.push({
          label: L('linkmenu.link.open_browser', 'Open in browser'),
          value: 'link-open',
          handler: () => actions.openLink(href),
        })
        break
      case 'mail':
      case 'tel':
        items.push({
          label: L('linkmenu.link.open_default', 'Open with default app'),
          value: 'link-open',
          handler: () => actions.openLink(href),
        })
        break
      case 'anchor':
        items.push({
          label: L('linkmenu.link.go_to_heading', 'Go to heading'),
          value: 'link-open',
          handler: () => actions.openLink(href),
        })
        break
      case 'wiki':
        items.push({
          label: L('linkmenu.link.open_in_app', 'Open in MDMaster'),
          value: 'link-open',
          handler: () => actions.openLink(href, true),
        })
        break
      case 'file': {
        const path = linkTarget.path
        items.push(
          {
            label: L('linkmenu.link.open_in_app', 'Open in MDMaster'),
            value: 'link-open-app',
            handler: () =>
              void Promise.resolve(actions.openInApp(path)).then((ok) => {
                if (!ok) actions.openPath(path)
              }),
          },
          {
            label: L('linkmenu.link.open_default', 'Open with default app'),
            value: 'link-open-external',
            handler: () => actions.openPath(path),
          },
          {
            label: L('linkmenu.reveal', 'Reveal in Finder'),
            value: 'link-reveal',
            handler: () => actions.revealPath(path),
          },
          {
            label: L('linkmenu.copy_path', 'Copy path'),
            value: 'link-copy-path',
            handler: () => actions.copy(path),
          },
          {
            label: L('linkmenu.copy_relative_path', 'Copy relative path'),
            value: 'link-copy-relative',
            handler: () => actions.copy(relativePath(relativeBase, path)),
          },
        )
        break
      }
      // Blocked and empty targets get no "Open": the click would only refuse.
      default:
        break
    }

    if (href.trim()) {
      items.push({
        label: L('linkmenu.link.copy_address', 'Copy link address'),
        value: 'link-copy',
        handler: () => actions.copy(href),
      })
      items.push({
        label: L('linkmenu.link.copy_markdown', 'Copy as Markdown link'),
        value: 'link-copy-markdown',
        handler: () => actions.copy(toMarkdownLink(text.trim() || href, href)),
      })
    }
    if (text.trim()) {
      items.push({
        label: L('linkmenu.link.copy_text', 'Copy link text'),
        value: 'link-copy-text',
        handler: () => actions.copy(text),
      })
    }
    items.push(divider)
  }

  if (target.image) {
    const { src } = target.image
    const source = target.image.resolvedPath
      ? ({ kind: 'file', path: target.image.resolvedPath } as const)
      : resolveImageSource(src, target.filePath)

    if (source.kind === 'file') {
      const path = source.path
      items.push(
        {
          label: L('linkmenu.image.open', 'Open image'),
          value: 'image-open',
          handler: () =>
            void Promise.resolve(actions.openInApp(path)).then((ok) => {
              if (!ok) actions.openPath(path)
            }),
        },
        {
          label: L('linkmenu.reveal', 'Reveal in Finder'),
          value: 'image-reveal',
          handler: () => actions.revealPath(path),
        },
        {
          label: L('linkmenu.image.copy_path', 'Copy image path'),
          value: 'image-copy-path',
          handler: () => actions.copy(path),
        },
      )
    } else if (source.kind === 'web') {
      items.push(
        {
          label: L('linkmenu.link.open_browser', 'Open in browser'),
          value: 'image-open',
          handler: () => actions.openLink(source.url),
        },
        {
          label: L('linkmenu.image.copy_address', 'Copy image address'),
          value: 'image-copy-path',
          handler: () => actions.copy(source.url),
        },
      )
    } else if (src) {
      items.push({
        label: L('linkmenu.image.copy_path', 'Copy image path'),
        value: 'image-copy-path',
        handler: () => actions.copy(src),
      })
    }
    if (actions.copyImage && src) {
      items.push({
        label: L('linkmenu.image.copy', 'Copy image'),
        value: 'image-copy',
        handler: () => actions.copyImage?.(src),
      })
    }
    items.push(divider)
  }

  if (target.inTable && editable) {
    const tableItems: MenuItemData[] = []
    const tableCommands: Array<[string, string]> = [
      ['addTableRowBefore', 'Row above'],
      ['addTableRowAfter', 'Row below'],
      ['addTableColumnBefore', 'Column left'],
      ['addTableColumnAfter', 'Column right'],
    ]
    for (const [command, label] of tableCommands) {
      if (actions.available(command)) {
        tableItems.push({ label, value: command, handler: () => actions.run(command) })
      }
    }

    const removals: Array<[string, string]> = [
      ['deleteTableRow', 'Delete row'],
      ['deleteTableColumn', 'Delete column'],
      ['deleteTable', 'Delete table'],
    ]
    const removalItems = removals
      .filter(([command]) => actions.available(command))
      .map(([command, label]) => ({ label, value: command, handler: () => actions.run(command) }))

    if (tableItems.length || removalItems.length) {
      items.push({
        label: 'Table',
        value: 'table',
        children: removalItems.length
          ? [...tableItems, divider, ...removalItems]
          : tableItems,
      })
      items.push(divider)
    }
  }

  if (target.inCodeBlock && hasSelection) {
    items.push(
      { label: 'Copy code selection', value: 'code-copy', handler: () => actions.copy(target.selection) },
      divider,
    )
  }

  if (hasSelection) {
    if (editable) {
      items.push({
        label: L('linkmenu.cut', 'Cut'),
        value: 'cut',
        shortcut: `${mod}+X`,
        handler: actions.cut,
      })
    }
    items.push({
      label: L('linkmenu.copy', 'Copy'),
      value: 'copy',
      shortcut: `${mod}+C`,
      handler: () => actions.copy(target.selection),
    })
  }

  if (editable) {
    items.push(
      { label: L('linkmenu.paste', 'Paste'), value: 'paste', shortcut: `${mod}+V`, handler: actions.paste },
      {
        label: L('linkmenu.paste_plain', 'Paste as plain text'),
        value: 'paste-plain',
        shortcut: `${mod}+Shift+V`,
        handler: actions.pastePlainText,
      },
    )
  }

  if (actions.selectAll) {
    items.push({
      label: L('linkmenu.select_all', 'Select all'),
      value: 'select-all',
      shortcut: `${mod}+A`,
      handler: () => actions.selectAll?.(),
    })
  }

  if (editable && hasSelection && !target.inCodeBlock) {
    const format: MenuItemData[] = []
    const formatCommands: Array<[string, string, string?]> = [
      ['toggleStrong', 'Bold', `${mod}+B`],
      ['toggleEmphasis', 'Italic', `${mod}+I`],
      ['toggleCodeText', 'Inline code'],
      ['toggleDelete', 'Strikethrough'],
    ]
    for (const [command, label, shortcut] of formatCommands) {
      if (actions.available(command)) {
        format.push({ label, value: command, shortcut, handler: () => actions.run(command) })
      }
    }
    if (format.length) {
      items.push(divider, { label: 'Format', value: 'format', children: format })
    }

    const convert: MenuItemData[] = []
    if (actions.available('toggleHeading')) {
      for (const level of [1, 2, 3]) {
        convert.push({
          label: `Heading ${level}`,
          value: `heading-${level}`,
          handler: () => actions.run('toggleHeading', { level }),
        })
      }
    }
    if (actions.available('toggleList')) {
      convert.push(
        { label: 'Bullet list', value: 'list-bullet', handler: () => actions.run('toggleList', { kind: 'bullet' }) },
        { label: 'Numbered list', value: 'list-ordered', handler: () => actions.run('toggleList', { kind: 'ordered' }) },
        { label: 'Task list', value: 'list-task', handler: () => actions.run('toggleList', { kind: 'task' }) },
      )
    }
    if (actions.available('toggleBlockquote')) {
      convert.push({ label: 'Quote', value: 'quote', handler: () => actions.run('toggleBlockquote') })
    }
    if (actions.available('createCodeMirror')) {
      convert.push({ label: 'Code block', value: 'code-block', handler: () => actions.run('createCodeMirror') })
    }
    if (convert.length) {
      items.push({ label: 'Turn into', value: 'turn-into', children: convert })
    }
  }

  if (editable && !hasSelection) {
    const insert: MenuItemData[] = []
    if (actions.available('createTable')) {
      insert.push({
        label: 'Table',
        value: 'insert-table',
        handler: () => actions.run('createTable', { rowsCount: 3, columnsCount: 3, withHeaderRow: true }),
      })
    }
    if (actions.available('createCodeMirror')) {
      insert.push({ label: 'Code block', value: 'insert-code', handler: () => actions.run('createCodeMirror') })
    }
    if (actions.available('insertHorizontalRule')) {
      insert.push({ label: 'Divider', value: 'insert-rule', handler: () => actions.run('insertHorizontalRule') })
    }
    if (insert.length) {
      items.push(divider, { label: 'Insert', value: 'insert', children: insert })
    }
  }

  items.push(divider)

  if (hasSelection) {
    items.push(
      {
        label: L('linkmenu.find_selection', 'Find “{{text}}”', { text: truncate(target.selection, 24) }),
        value: 'find-selection',
        shortcut: `${mod}+F`,
        handler: () => actions.findInDocument(target.selection),
      },
      {
        label: 'Copy as AI prompt',
        value: 'copy-ai-prompt',
        handler: () => actions.copyAiPrompt(target.selection),
      },
    )
  } else {
    items.push({
      label: L('linkmenu.find', 'Find in document'),
      value: 'find',
      shortcut: `${mod}+F`,
      handler: () => actions.findInDocument(''),
    })
  }

  const voiceItems = (spoken: string): MenuItemData[] => [
    ...actions.speechEngines.map((engine) => ({
      label: engine.detail ? `${engine.label} — ${engine.detail}` : engine.label,
      value: `speak-${engine.id}`,
      handler: () => actions.speak(engine.id, spoken),
    })),
    divider,
    { label: 'Stop speaking', value: 'speak-stop', handler: actions.stopSpeaking },
  ]

  if (actions.speechEngines.length > 0) {
    if (hasSelection) {
      items.push({ label: 'Speak selection', value: 'speak', children: voiceItems(target.selection) })
    } else if (target.documentText?.trim()) {
      items.push({ label: 'Speak document', value: 'speak-document', children: voiceItems(target.documentText) })
    }
  }

  if (editable && hasSelection && actions.available('insertText')) {
    const lines = target.selection.split('\n').filter((line) => line.trim().length > 0)
    if (lines.length > 1) {
      items.push({
        label: 'Lines',
        value: 'lines',
        children: [
          {
            label: 'Sort A → Z',
            value: 'lines-sort',
            handler: () =>
              actions.replaceSelection([...lines].sort((a, b) => a.localeCompare(b)).join('\n')),
          },
          {
            label: 'Sort Z → A',
            value: 'lines-sort-desc',
            handler: () =>
              actions.replaceSelection([...lines].sort((a, b) => b.localeCompare(a)).join('\n')),
          },
          {
            label: 'Remove duplicates',
            value: 'lines-dedupe',
            handler: () => actions.replaceSelection([...new Set(lines)].join('\n')),
          },
          {
            label: 'Reverse',
            value: 'lines-reverse',
            handler: () => actions.replaceSelection([...lines].reverse().join('\n')),
          },
        ],
      })
    }
  }

  if (hasSelection) {
    items.push({
      label: 'Ask an agent',
      value: 'ask-agent',
      children: [
        {
          label: 'Claude Code',
          value: 'ask-claude',
          handler: () => actions.askAgent('claude', target.selection),
        },
        {
          label: 'Codex',
          value: 'ask-codex',
          handler: () => actions.askAgent('codex', target.selection),
        },
      ],
    })
  }

  if (target.paths?.length) {
    items.push(divider)
    for (const entry of target.paths.slice(0, 5)) {
      items.push({
        label: entry.label,
        value: `path-${entry.path}`,
        children: [
          { label: 'Reveal in Finder', value: 'path-reveal', handler: () => actions.revealPath(entry.path) },
          { label: 'Open', value: 'path-open', handler: () => actions.openPath(entry.path) },
          {
            label: 'Open terminal here',
            value: 'path-terminal',
            handler: () => actions.openPathInTerminal(entry.path),
          },
          { label: 'Copy path', value: 'path-copy', handler: () => actions.copy(entry.path) },
        ],
      })
    }
  }

  if (editable && !hasSelection && actions.available('insertText')) {
    items.push({
      label: 'Insert today’s date',
      value: 'insert-date',
      handler: () => actions.insertText(new Date().toISOString().slice(0, 10)),
    })
  }

  if (target.filePath) {
    items.push(
      divider,
      { label: L('linkmenu.reveal', 'Reveal in Finder'), value: 'reveal', handler: actions.revealInFinder },
      { label: L('linkmenu.copy_file_path', 'Copy file path'), value: 'copy-path', handler: () => actions.copy(target.filePath!) },
      {
        label: L('linkmenu.copy_relative_path', 'Copy relative path'),
        value: 'copy-relative-path',
        handler: () => actions.copy(relativePath(relativeBase, target.filePath!)),
      },
    )
  }

  return items
}

/** Reads the right-click target out of the DOM event. */
export const readEditorContextTarget = (
  event: { target: EventTarget | null },
  options: { selection: string; filePath?: string; documentText?: string; rootPath?: string },
): EditorContextTarget => {
  const element = event.target instanceof Element ? event.target : null
  const link = linkFromElement(element)
  const image = element?.closest('img') as HTMLImageElement | null

  return {
    selection: options.selection,
    filePath: options.filePath,
    rootPath: options.rootPath,
    documentText: options.documentText,
    link: link ? { href: link.href, text: link.text, wiki: link.wiki } : undefined,
    image: image ? { src: image.getAttribute('src') || '' } : undefined,
    editable: Boolean(element?.closest('[contenteditable="true"]')),
    inCodeBlock: Boolean(element?.closest('.cm-editor, pre')),
    inTable: Boolean(element?.closest('td, th')),
  }
}
