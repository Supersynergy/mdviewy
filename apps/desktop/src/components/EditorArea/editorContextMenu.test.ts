import { describe, expect, it, vi } from 'vitest'
import {
  buildEditorContextMenu,
  readEditorContextTarget,
  type EditorContextActions,
  type EditorContextTarget,
} from './editorContextMenu'

const ALL_COMMANDS = new Set([
  'insertText',
  'toggleStrong',
  'toggleEmphasis',
  'toggleCodeText',
  'toggleDelete',
  'toggleHeading',
  'toggleList',
  'toggleBlockquote',
  'createCodeMirror',
  'createTable',
  'insertHorizontalRule',
  'addTableRowBefore',
  'addTableRowAfter',
  'addTableColumnBefore',
  'addTableColumnAfter',
  'deleteTableRow',
  'deleteTableColumn',
  'deleteTable',
])

const actions = (overrides: Partial<EditorContextActions> = {}): EditorContextActions => ({
  available: (command) => ALL_COMMANDS.has(command),
  run: vi.fn(),
  copy: vi.fn(),
  cut: vi.fn(),
  paste: vi.fn(),
  pastePlainText: vi.fn(),
  findInDocument: vi.fn(),
  openLink: vi.fn(),
  revealInFinder: vi.fn(),
  copyAiPrompt: vi.fn(),
  speechEngines: [
    { id: 'system', label: 'System voice', detail: 'macOS say, offline' },
    { id: 'jarvis_de', label: 'Jarvis · German', detail: 'Piper / Thorsten' },
  ],
  speak: vi.fn(),
  stopSpeaking: vi.fn(),
  revealPath: vi.fn(),
  openPath: vi.fn(),
  openPathInTerminal: vi.fn(),
  openInApp: vi.fn().mockResolvedValue(true),
  askAgent: vi.fn(),
  replaceSelection: vi.fn(),
  insertText: vi.fn(),
  ...overrides,
})

const target = (overrides: Partial<EditorContextTarget> = {}): EditorContextTarget => ({
  selection: '',
  inCodeBlock: false,
  inTable: false,
  ...overrides,
})

const labels = (items: ReturnType<typeof buildEditorContextMenu>): string[] =>
  items.flatMap((item) =>
    'label' in item ? [item.label, ...(item.children ? labels(item.children) : [])] : [],
  )

describe('buildEditorContextMenu', () => {
  it('offers formatting and block conversion for a selection', () => {
    const items = buildEditorContextMenu(target({ selection: 'lever' }), actions())
    const found = labels(items)

    expect(found).toEqual(expect.arrayContaining(['Cut', 'Copy', 'Bold', 'Italic', 'Heading 1', 'Quote']))
  })

  it('drops copy and formatting when nothing is selected, and offers insertion instead', () => {
    const found = labels(buildEditorContextMenu(target(), actions()))

    expect(found).not.toContain('Cut')
    expect(found).not.toContain('Bold')
    expect(found).toEqual(expect.arrayContaining(['Paste', 'Paste as plain text', 'Table', 'Divider']))
  })

  it('never lists a command the editor does not have', () => {
    const found = labels(
      buildEditorContextMenu(target({ selection: 'x' }), actions({ available: () => false })),
    )

    expect(found).not.toContain('Bold')
    expect(found).not.toContain('Heading 1')
    // Clipboard actions do not depend on editor commands.
    expect(found).toContain('Paste')
  })

  it('puts link actions first when the pointer is on a link', () => {
    const items = buildEditorContextMenu(
      target({ link: { href: 'https://example.com', text: 'Example' } }),
      actions(),
    )

    expect('label' in items[0] && items[0].label).toBe('Open in browser')
    expect(labels(items)).toEqual(expect.arrayContaining(['Copy link address', 'Copy link text']))
  })

  it('offers app-open and Finder reveal for a resolvable local link', () => {
    const openInApp = vi.fn().mockResolvedValue(true)
    const revealPath = vi.fn()
    const items = buildEditorContextMenu(
      target({ link: { href: './a.md', text: 'A', resolvedPath: '/docs/a.md' } }),
      actions({ openInApp, revealPath }),
    )
    const found = labels(items)

    expect('label' in items[0] && items[0].label).toBe('Open in MDMaster')
    expect(found).toEqual(
      expect.arrayContaining(['Reveal in Finder', 'Open with default app', 'Copy path']),
    )

    if ('handler' in items[0]) items[0].handler?.()
    expect(openInApp).toHaveBeenCalledWith('/docs/a.md')
  })

  it('falls back to the system app when the path is not displayable', async () => {
    const openInApp = vi.fn().mockResolvedValue(false)
    const openPath = vi.fn()
    const items = buildEditorContextMenu(
      target({ link: { href: './a.xyz', text: 'A', resolvedPath: '/docs/a.xyz' } }),
      actions({ openInApp, openPath }),
    )

    if ('handler' in items[0]) items[0].handler?.()
    await vi.waitFor(() => expect(openPath).toHaveBeenCalledWith('/docs/a.xyz'))
  })

  it('offers row and column editing inside a table', () => {
    const found = labels(buildEditorContextMenu(target({ inTable: true }), actions()))

    expect(found).toEqual(
      expect.arrayContaining(['Row above', 'Row below', 'Column left', 'Delete row', 'Delete table']),
    )
  })

  it('searches the selected text', () => {
    const findInDocument = vi.fn()
    const items = buildEditorContextMenu(
      target({ selection: 'Distribution first' }),
      actions({ findInDocument }),
    )
    const find = items.find((item) => 'value' in item && item.value === 'find-selection')

    expect(find && 'label' in find && find.label).toContain('Distribution first')
    if (find && 'handler' in find) find.handler?.()
    expect(findInDocument).toHaveBeenCalledWith('Distribution first')
  })

  it('offers file actions only when the document has a path', () => {
    expect(labels(buildEditorContextMenu(target(), actions()))).not.toContain('Reveal in Finder')
    expect(labels(buildEditorContextMenu(target({ filePath: '/docs/a.md' }), actions()))).toContain(
      'Reveal in Finder',
    )
  })

  it('offers every installed voice plus a stop entry', () => {
    const speak = vi.fn()
    const items = buildEditorContextMenu(target({ selection: 'Vorlesen' }), actions({ speak }))
    const speech = items.find((item) => 'value' in item && item.value === 'speak')

    expect(speech && 'children' in speech && labels(speech.children ?? [])).toEqual([
      'System voice — macOS say, offline',
      'Jarvis · German — Piper / Thorsten',
      'Stop speaking',
    ])
  })

  it('hides the speech group when no voice is installed', () => {
    const found = labels(
      buildEditorContextMenu(target({ selection: 'x' }), actions({ speechEngines: [] })),
    )

    expect(found).not.toContain('Speak selection')
  })

  it('reads the whole document aloud when nothing is selected', () => {
    const speak = vi.fn()
    const items = buildEditorContextMenu(
      target({ documentText: 'Ganzer Text des Dokuments.' }),
      actions({ speak }),
    )
    const speech = items.find((item) => 'value' in item && item.value === 'speak-document')

    expect(speech && 'children' in speech && labels(speech.children ?? [])).toEqual([
      'System voice — macOS say, offline',
      'Jarvis · German — Piper / Thorsten',
      'Stop speaking',
    ])

    const speakSystem = speech && 'children' in speech ? speech.children?.[0] : undefined
    if (speakSystem && 'handler' in speakSystem) speakSystem.handler?.()
    expect(speak).toHaveBeenCalledWith('system', 'Ganzer Text des Dokuments.')
  })

  it('offers no document reading without document text', () => {
    expect(labels(buildEditorContextMenu(target(), actions()))).not.toContain('Speak document')
  })

  it('acts on paths found in the selection', () => {
    const revealPath = vi.fn()
    const items = buildEditorContextMenu(
      target({ selection: 'see /repo/docs/SPEC.md', paths: [{ label: 'SPEC.md', path: '/repo/docs/SPEC.md' }] }),
      actions({ revealPath }),
    )
    const entry = items.find((item) => 'value' in item && item.value === 'path-/repo/docs/SPEC.md')

    expect(entry && 'label' in entry && entry.label).toBe('SPEC.md')
    const reveal = entry && 'children' in entry ? entry.children?.[0] : undefined
    if (reveal && 'handler' in reveal) reveal.handler?.()
    expect(revealPath).toHaveBeenCalledWith('/repo/docs/SPEC.md')
  })

  it('offers line tools only for a multi-line selection', () => {
    const single = labels(buildEditorContextMenu(target({ selection: 'one line' }), actions()))
    const multi = labels(buildEditorContextMenu(target({ selection: 'b\na\nb' }), actions()))

    expect(single).not.toContain('Sort A → Z')
    expect(multi).toEqual(expect.arrayContaining(['Sort A → Z', 'Remove duplicates', 'Reverse']))
  })

  it('sorts and dedupes the selected lines', () => {
    const replaceSelection = vi.fn()
    const items = buildEditorContextMenu(
      target({ selection: 'b\na\nb' }),
      actions({ replaceSelection }),
    )
    const lines = items.find((item) => 'value' in item && item.value === 'lines')
    const children = lines && 'children' in lines ? lines.children ?? [] : []

    const sort = children.find((item) => 'value' in item && item.value === 'lines-sort')
    if (sort && 'handler' in sort) sort.handler?.()
    expect(replaceSelection).toHaveBeenCalledWith('a\nb\nb')

    const dedupe = children.find((item) => 'value' in item && item.value === 'lines-dedupe')
    if (dedupe && 'handler' in dedupe) dedupe.handler?.()
    expect(replaceSelection).toHaveBeenCalledWith('b\na')
  })

  it('hands a selection to an agent', () => {
    const askAgent = vi.fn()
    const items = buildEditorContextMenu(target({ selection: 'why?' }), actions({ askAgent }))
    const group = items.find((item) => 'value' in item && item.value === 'ask-agent')
    const claude = group && 'children' in group ? group.children?.[0] : undefined

    if (claude && 'handler' in claude) claude.handler?.()
    expect(askAgent).toHaveBeenCalledWith('claude', 'why?')
  })

  it('leaves out the WebView default noise', () => {
    const found = labels(buildEditorContextMenu(target({ selection: 'x' }), actions()))

    for (const noise of ['Speech', 'Substitutions', 'Transformations', 'Font', 'Services', 'AutoFill']) {
      expect(found).not.toContain(noise)
    }
  })
})

const find = (items: ReturnType<typeof buildEditorContextMenu>, value: string) =>
  items.find((item) => 'value' in item && item.value === value)

const run = (item: ReturnType<typeof find>) => {
  if (item && 'handler' in item) item.handler?.()
}

describe('link menu per target kind', () => {
  const FILE = '/Users/me/notes/index.md'

  it('web link: browser open, address, Markdown link, text; no path entries', () => {
    const openLink = vi.fn()
    const copy = vi.fn()
    const items = buildEditorContextMenu(
      target({ filePath: FILE, link: { href: 'https://a.dev/x', text: 'A [site]' } }),
      actions({ openLink, copy }),
    )
    const found = labels(items)

    expect(found).toEqual(
      expect.arrayContaining([
        'Open in browser',
        'Copy link address',
        'Copy as Markdown link',
        'Copy link text',
      ]),
    )
    expect(found).not.toContain('Copy path')
    expect(found).not.toContain('Open in MDMaster')

    run(find(items, 'link-open'))
    expect(openLink).toHaveBeenCalledWith('https://a.dev/x')
    run(find(items, 'link-copy-markdown'))
    expect(copy).toHaveBeenLastCalledWith('[A \\[site\\]](https://a.dev/x)')
  })

  it('markdown file link: open in MDMaster, reveal, full and relative path', () => {
    const copy = vi.fn()
    const revealPath = vi.fn()
    const items = buildEditorContextMenu(
      target({ filePath: FILE, link: { href: './docs/a.md#intro', text: 'A' } }),
      actions({ copy, revealPath }),
    )

    expect(labels(items)).toEqual(
      expect.arrayContaining([
        'Open in MDMaster',
        'Open with default app',
        'Reveal in Finder',
        'Copy path',
        'Copy relative path',
        'Copy link address',
      ]),
    )
    run(find(items, 'link-reveal'))
    expect(revealPath).toHaveBeenCalledWith('/Users/me/notes/docs/a.md')
    run(find(items, 'link-copy-path'))
    expect(copy).toHaveBeenLastCalledWith('/Users/me/notes/docs/a.md')
    run(find(items, 'link-copy-relative'))
    expect(copy).toHaveBeenLastCalledWith('docs/a.md')
  })

  it('anchor link: jump to the heading, nothing about files', () => {
    const openLink = vi.fn()
    const items = buildEditorContextMenu(
      target({ filePath: FILE, link: { href: '#setup', text: 'Setup' } }),
      actions({ openLink }),
    )

    expect(labels(items)).toContain('Go to heading')
    expect(find(items, 'link-reveal')).toBeUndefined()
    expect(find(items, 'link-copy-path')).toBeUndefined()
    run(find(items, 'link-open'))
    expect(openLink).toHaveBeenCalledWith('#setup')
  })

  it('mail link opens with the default app and offers no path entries', () => {
    const found = labels(
      buildEditorContextMenu(
        target({ filePath: FILE, link: { href: 'mailto:a@b.de', text: 'Mail' } }),
        actions(),
      ),
    )
    expect(found).toEqual(expect.arrayContaining(['Open with default app', 'Copy link address']))
    expect(found).not.toContain('Copy path')
  })

  it('wiki link opens through the wiki route', () => {
    const openLink = vi.fn()
    const items = buildEditorContextMenu(
      target({ filePath: FILE, link: { href: 'Daily', text: '[[Daily]]', wiki: true } }),
      actions({ openLink }),
    )
    run(find(items, 'link-open'))
    expect(openLink).toHaveBeenCalledWith('Daily', true)
  })

  it('blocked links get copy entries but no Open', () => {
    for (const href of ['javascript:alert(1)', './run.command', 'ftp://x/y']) {
      const found = labels(
        buildEditorContextMenu(
          target({ filePath: FILE, link: { href, text: 'x' } }),
          actions(),
        ),
      )
      expect(found, href).toContain('Copy link address')
      expect(found.filter((label) => label.startsWith('Open')), href).toEqual([])
    }
  })

  it('uses translated labels when a translator is given', () => {
    const t = (key: string, fallback: string) => (key === 'linkmenu.link.open_browser' ? 'Im Browser öffnen' : fallback)
    const items = buildEditorContextMenu(
      target({ link: { href: 'https://a.dev', text: 'A' } }),
      actions({ t }),
    )
    expect('label' in items[0] && items[0].label).toBe('Im Browser öffnen')
  })
})

describe('image menu per target kind', () => {
  it('local image: open, reveal, path, copy image', () => {
    const copyImage = vi.fn()
    const revealPath = vi.fn()
    const copy = vi.fn()
    const items = buildEditorContextMenu(
      target({ filePath: '/p/README.md', image: { src: 'asset://localhost/%2Fp%2Flogo.png' } }),
      actions({ copyImage, revealPath, copy }),
    )

    expect(labels(items)).toEqual(
      expect.arrayContaining(['Open image', 'Reveal in Finder', 'Copy image path', 'Copy image']),
    )
    run(find(items, 'image-reveal'))
    expect(revealPath).toHaveBeenCalledWith('/p/logo.png')
    run(find(items, 'image-copy-path'))
    expect(copy).toHaveBeenCalledWith('/p/logo.png')
    run(find(items, 'image-copy'))
    expect(copyImage).toHaveBeenCalledWith('asset://localhost/%2Fp%2Flogo.png')
  })

  it('web image: browser open and address, no Finder entry', () => {
    const found = labels(
      buildEditorContextMenu(target({ image: { src: 'https://x.dev/a.png' } }), actions()),
    )
    expect(found).toEqual(expect.arrayContaining(['Open in browser', 'Copy image address']))
    expect(found).not.toContain('Open image')
  })

  it('omits Copy image when the platform route is missing', () => {
    const found = labels(
      buildEditorContextMenu(target({ image: { src: './a.png' }, filePath: '/p/a.md' }), actions()),
    )
    expect(found).not.toContain('Copy image')
  })
})

describe('selection and empty area', () => {
  it('editable surface offers cut, paste and select all', () => {
    const found = labels(
      buildEditorContextMenu(target({ selection: 'x', editable: true }), actions({ selectAll: vi.fn() })),
    )
    expect(found).toEqual(expect.arrayContaining(['Cut', 'Copy', 'Paste', 'Select all']))
  })

  it('read-only surface offers copy, select all and search but no editing', () => {
    const found = labels(
      buildEditorContextMenu(
        target({ selection: 'word', editable: false, inTable: true }),
        actions({ selectAll: vi.fn() }),
      ),
    )
    expect(found).toEqual(expect.arrayContaining(['Copy', 'Select all']))
    expect(found.some((label) => label.startsWith('Find'))).toBe(true)
    for (const editing of ['Cut', 'Paste', 'Paste as plain text', 'Bold', 'Turn into', 'Insert', 'Row above']) {
      expect(found).not.toContain(editing)
    }
  })

  it('empty read-only area still offers select all and find', () => {
    const found = labels(
      buildEditorContextMenu(target({ editable: false }), actions({ selectAll: vi.fn() })),
    )
    expect(found).toEqual(expect.arrayContaining(['Select all', 'Find in document']))
    expect(found).not.toContain('Paste')
  })

  it('offers the relative path of the document next to the full path', () => {
    const copy = vi.fn()
    const items = buildEditorContextMenu(
      target({ filePath: '/w/docs/a.md', rootPath: '/w' }),
      actions({ copy }),
    )
    run(find(items, 'copy-relative-path'))
    expect(copy).toHaveBeenCalledWith('docs/a.md')
  })
})

describe('readEditorContextTarget', () => {
  it('detects links, images, code blocks, and table cells', () => {
    document.body.innerHTML = `
      <table><tr><td id="cell">value <a id="link" href="/notes.md">Notes</a></td></tr></table>
      <pre class="cm-editor"><span id="code">const a = 1</span></pre>
      <p><img id="pic" src="/img/a.png" /></p>
    `

    const link = readEditorContextTarget({ target: document.getElementById('link') }, { selection: '' })
    expect(link.link?.href).toBe('/notes.md')
    expect(link.inTable).toBe(true)

    const code = readEditorContextTarget({ target: document.getElementById('code') }, { selection: '' })
    expect(code.inCodeBlock).toBe(true)

    const image = readEditorContextTarget({ target: document.getElementById('pic') }, { selection: '' })
    expect(image.image?.src).toBe('/img/a.png')
  })

  it('knows editable from read-only surfaces and reads wiki and bare-link anchors', () => {
    document.body.innerHTML = `
      <div contenteditable="true"><p id="edit">text</p></div>
      <article><p id="read">text <a id="wiki" href="#" data-mdviewy-wiki="Note#H">Note</a></p></article>
    `
    expect(readEditorContextTarget({ target: document.getElementById('edit') }, { selection: '' }).editable).toBe(true)
    const read = readEditorContextTarget({ target: document.getElementById('wiki') }, { selection: '' })
    expect(read.editable).toBe(false)
    expect(read.link).toMatchObject({ href: 'Note#H', wiki: true })
  })
})
