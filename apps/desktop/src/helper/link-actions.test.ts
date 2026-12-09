import { describe, expect, it, vi } from 'vitest'
import {
  classifyLink,
  classifyWikiLink,
  findHeadingIndex,
  findLinksInText,
  headingSlug,
  isBareUrl,
  isPathCandidate,
  linkAtOffset,
  openLinkTarget,
  relativePath,
  resolveImageSource,
  toMarkdownLink,
  type LinkOpenDeps,
} from './link-actions'

const DOC = '/Users/demo/notes/index.md'
const ctx = { docPath: DOC }

describe('classifyLink', () => {
  it('classifies web, mail and tel links', () => {
    expect(classifyLink('https://example.com/a?b=1#c', ctx)).toEqual({
      kind: 'web',
      url: 'https://example.com/a?b=1#c',
    })
    expect(classifyLink('http://localhost:3000', ctx).kind).toBe('web')
    expect(classifyLink('mailto:a@b.de', ctx)).toEqual({ kind: 'mail', url: 'mailto:a@b.de' })
    expect(classifyLink('tel:+4930123', ctx)).toEqual({ kind: 'tel', url: 'tel:+4930123' })
  })

  it('treats #heading as an in-document anchor and decodes it', () => {
    expect(classifyLink('#install', ctx)).toEqual({ kind: 'anchor', anchor: 'install' })
    expect(classifyLink('#Gr%C3%BC%C3%9Fe', ctx)).toEqual({ kind: 'anchor', anchor: 'Grüße' })
    expect(classifyLink('#', ctx)).toEqual({ kind: 'anchor', anchor: '' })
  })

  it('resolves relative and absolute paths with their anchor', () => {
    expect(classifyLink('./docs/a.md#intro', ctx)).toEqual({
      kind: 'file',
      path: '/Users/demo/notes/docs/a.md',
      anchor: 'intro',
    })
    expect(classifyLink('/tmp/x.pdf', ctx)).toEqual({
      kind: 'file',
      path: '/tmp/x.pdf',
      anchor: undefined,
    })
    expect(classifyLink('~/x/y.md', ctx)).toMatchObject({ kind: 'file', path: '/Users/demo/x/y.md' })
  })

  it('keeps spaces, percent escapes and non-ASCII characters in file names', () => {
    expect(classifyLink('./my%20notes/Übersicht%20Größe.md', ctx)).toMatchObject({
      kind: 'file',
      path: '/Users/demo/notes/my notes/Übersicht Größe.md',
    })
    expect(classifyLink('<./a b.md>'.slice(1, -1), ctx)).toMatchObject({
      path: '/Users/demo/notes/a b.md',
    })
    expect(classifyLink('file:///tmp/%E6%97%A5%E6%9C%AC.md', ctx)).toMatchObject({
      kind: 'file',
      path: '/tmp/日本.md',
    })
  })

  it('normalises .. traversal and never walks above the root', () => {
    expect(classifyLink('../../other/z.md', ctx)).toMatchObject({ path: '/Users/other/z.md' })
    expect(classifyLink('../../../../../../etc/hosts', ctx)).toMatchObject({ path: '/etc/hosts' })
  })

  it('blocks every scheme outside the allow-list', () => {
    for (const href of [
      'javascript:alert(1)',
      'JaVaScRiPt:alert(1)',
      'data:text/html;base64,AAAA',
      'vbscript:x',
      'ftp://host/file',
      'ssh://host',
      'obsidian://open?vault=x',
      'vscode://file/x',
      'blob:https://x/1',
      'smb://server/share',
    ]) {
      expect(classifyLink(href, ctx), href).toMatchObject({ kind: 'blocked', reason: 'scheme' })
    }
  })

  it('blocks file urls that name a remote host', () => {
    expect(classifyLink('file://server/share/a.md', ctx)).toMatchObject({
      kind: 'blocked',
      reason: 'remote-file',
    })
  })

  it('blocks executable targets, also behind anchors, escapes and file urls', () => {
    for (const href of [
      './run.command',
      '../tools/Installer.pkg',
      '/Applications/Foo.app',
      'file:///tmp/evil.app',
      './x.sh.APP',
      './payload%2Eexe',
      './a.jar#main',
    ]) {
      expect(classifyLink(href, ctx), href).toMatchObject({ kind: 'blocked', reason: 'exec' })
    }
    // Source files stay linkable; they open as text.
    expect(classifyLink('./build.sh', ctx).kind).toBe('file')
  })

  it('refuses a relative path when the document has no location', () => {
    expect(classifyLink('a.md', {})).toMatchObject({ kind: 'blocked', reason: 'no-document' })
    expect(classifyLink('/tmp/a.md', {}).kind).toBe('file')
    expect(classifyLink('', ctx)).toEqual({ kind: 'empty' })
  })
})

describe('classifyWikiLink', () => {
  it('maps a wiki link to candidates next to the document', () => {
    expect(classifyWikiLink('Daily Note', ctx)).toEqual({
      kind: 'wiki',
      name: 'Daily Note',
      anchor: undefined,
      candidates: [
        '/Users/demo/notes/Daily Note.md',
        '/Users/demo/notes/Daily Note',
      ],
    })
    expect(classifyWikiLink('plan.txt#Goals|the plan', ctx)).toMatchObject({
      name: 'plan.txt',
      anchor: 'Goals',
      candidates: ['/Users/demo/notes/plan.txt', '/Users/demo/notes/plan.txt.md'],
    })
  })

  it('handles heading-only, traversal, scheme and executable names', () => {
    expect(classifyWikiLink('#Goals', ctx)).toEqual({ kind: 'anchor', anchor: 'Goals' })
    expect(classifyWikiLink('../secret', ctx)).toMatchObject({ kind: 'blocked' })
    expect(classifyWikiLink('javascript:x', ctx)).toMatchObject({ kind: 'blocked' })
    expect(classifyWikiLink('Tool.app', ctx)).toMatchObject({ kind: 'wiki', candidates: [expect.stringMatching(/\.app\.md$/)] })
    expect(classifyWikiLink('x', {})).toMatchObject({ kind: 'blocked', reason: 'no-document' })
  })
})

describe('anchors', () => {
  it('builds GitHub-style slugs', () => {
    expect(headingSlug('Hello, World!')).toBe('hello-world')
    expect(headingSlug('Größe & Maß')).toBe('größe-maß')
    expect(headingSlug('Use `code` here')).toBe('use-code-here')
  })

  it('finds headings, including duplicates and hand-written anchors', () => {
    const headings = ['Intro', 'Setup', 'Intro', 'Größe']
    expect(findHeadingIndex(headings, 'setup')).toBe(1)
    expect(findHeadingIndex(headings, 'intro')).toBe(0)
    expect(findHeadingIndex(headings, 'intro-1')).toBe(2)
    expect(findHeadingIndex(headings, 'Setup')).toBe(1)
    expect(findHeadingIndex(headings, 'größe')).toBe(3)
    expect(findHeadingIndex(headings, 'missing')).toBe(-1)
    expect(findHeadingIndex(headings, '')).toBe(-1)
  })
})

describe('findLinksInText', () => {
  const kinds = (text: string) => findLinksInText(text).map((l) => [l.kind, l.href])

  it('finds markdown links, autolinks, wiki links and bare urls', () => {
    expect(kinds('see [docs](./a.md#x "t") and <https://a.dev/x> and [[Note#H|n]]')).toEqual([
      ['markdown', './a.md#x'],
      ['autolink', 'https://a.dev/x'],
      ['wiki', 'Note#H|n'],
    ])
    expect(kinds('go to https://example.com/a_(b), then www.example.org.')).toEqual([
      ['url', 'https://example.com/a_(b)'],
      ['url', 'https://www.example.org'],
    ])
  })

  it('keeps a markdown link target with parentheses and angle brackets', () => {
    expect(kinds('[x](https://en.wikipedia.org/wiki/A_(b))')).toEqual([
      ['markdown', 'https://en.wikipedia.org/wiki/A_(b)'],
    ])
    expect(kinds('[x](<my file.md>)')).toEqual([['markdown', 'my file.md']])
  })

  it('does not treat images as links', () => {
    expect(kinds('![alt](./a.png)')).toEqual([])
  })

  it('recognises bare paths', () => {
    expect(kinds('open docs/a.md, ~/x/y.md and ../up/z.txt now')).toEqual([
      ['path', 'docs/a.md'],
      ['path', '~/x/y.md'],
      ['path', '../up/z.txt'],
    ])
    expect(kinds('folder ~/notes/work')).toEqual([['path', '~/notes/work']])
  })

  it('leaves ordinary words, versions, dates and code alone', () => {
    for (const text of [
      'Node.js and example.com are fine',
      'version 1.2.3 and v2.0.1-beta',
      'and/or, w/o, TCP/IP, 24/7',
      'on 2026/11/23 at 10:30',
      'ratio 3.14/2.71',
      'README.md and Cargo.toml',
      'e.g. this, i.e. that.',
      'use `https://x.dev/a` or `docs/a.md` literally',
      'the user@example.com mailbox',
      'a // b',
    ]) {
      expect(kinds(text), text).toEqual([])
    }
  })

  it('trims sentence punctuation but keeps balanced parentheses', () => {
    expect(kinds('(see https://a.dev/x).')).toEqual([['url', 'https://a.dev/x']])
    expect(kinds('"https://a.dev/x"!')).toEqual([['url', 'https://a.dev/x']])
  })

  it('returns sorted non-overlapping spans and finds the link at an offset', () => {
    const text = 'a [b](https://x.dev/y.md) c'
    const links = findLinksInText(text)
    expect(links).toHaveLength(1)
    expect(linkAtOffset(text, 5)?.href).toBe('https://x.dev/y.md')
    expect(linkAtOffset(text, 0)).toBeUndefined()
    expect(linkAtOffset(text, text.length)).toBeUndefined()
  })

  it('checks bare-url and path shapes directly', () => {
    expect(isBareUrl('https://example.com')).toBe(true)
    expect(isBareUrl('https://localhost:8080/x')).toBe(true)
    expect(isBareUrl('www.example.com/x')).toBe(true)
    expect(isBareUrl('https://999')).toBe(false)
    expect(isBareUrl('www.')).toBe(false)
    expect(isPathCandidate('docs/a.md')).toBe(true)
    expect(isPathCandidate('a.md')).toBe(false)
    expect(isPathCandidate('a//b.md')).toBe(false)
    expect(isPathCandidate('C:\\x\\y.md')).toBe(false)
  })
})

describe('resolveImageSource', () => {
  it('undoes the asset protocol and resolves relative images', () => {
    expect(resolveImageSource('asset://localhost/%2Fproject%2Flogo%20x.png', DOC)).toEqual({
      kind: 'file',
      path: '/project/logo x.png',
    })
    expect(resolveImageSource('http://asset.localhost/%2Fa%2Fb.png', DOC)).toEqual({
      kind: 'file',
      path: '/a/b.png',
    })
    expect(resolveImageSource('./img/a.png', DOC)).toEqual({
      kind: 'file',
      path: '/Users/demo/notes/img/a.png',
    })
    expect(resolveImageSource('https://x.dev/a.png', DOC)).toEqual({
      kind: 'web',
      url: 'https://x.dev/a.png',
    })
    expect(resolveImageSource('data:image/png;base64,AA', DOC)).toEqual({ kind: 'inline' })
    expect(resolveImageSource('javascript:x', DOC)).toEqual({ kind: 'none' })
    expect(resolveImageSource('', DOC)).toEqual({ kind: 'none' })
  })
})

describe('copy helpers', () => {
  it('builds markdown links that survive brackets and spaces', () => {
    expect(toMarkdownLink('Docs', 'https://a.dev')).toBe('[Docs](https://a.dev)')
    expect(toMarkdownLink('a [b]', 'x y.md')).toBe('[a \\[b\\]](<x y.md>)')
    expect(toMarkdownLink('w', 'https://a.dev/A_(b)')).toBe('[w](<https://a.dev/A_(b)>)')
  })

  it('computes relative paths', () => {
    expect(relativePath('/a/b', '/a/b/c.md')).toBe('c.md')
    expect(relativePath('/a/b', '/a/x/c.md')).toBe('../x/c.md')
    expect(relativePath('/a/b', '/z/c.md')).toBe('../../z/c.md')
    expect(relativePath(undefined, '/a/c.md')).toBe('/a/c.md')
    expect(relativePath('/a', 'rel.md')).toBe('rel.md')
  })
})

const deps = (overrides: Partial<LinkOpenDeps> = {}): LinkOpenDeps => ({
  exists: vi.fn().mockResolvedValue(true),
  openUrl: vi.fn().mockResolvedValue(undefined),
  openInApp: vi.fn().mockResolvedValue(true),
  openExternal: vi.fn().mockResolvedValue(undefined),
  scrollToAnchor: vi.fn().mockResolvedValue(true),
  notify: vi.fn(),
  ...overrides,
})

describe('openLinkTarget', () => {
  it('opens web, mail and tel through the system url opener', async () => {
    const d = deps()
    for (const href of ['https://a.dev', 'mailto:a@b.de', 'tel:+49123']) {
      expect((await openLinkTarget(classifyLink(href, ctx), d)).status).toBe('opened')
    }
    expect(d.openUrl).toHaveBeenCalledTimes(3)
    expect(d.exists).not.toHaveBeenCalled()
  })

  it('opens a markdown file in the app and scrolls to its anchor', async () => {
    const d = deps()
    const result = await openLinkTarget(classifyLink('./a.md#intro', ctx), d)
    expect(result).toMatchObject({ status: 'opened', path: '/Users/demo/notes/a.md' })
    expect(d.scrollToAnchor).toHaveBeenCalledWith('intro', '/Users/demo/notes/a.md')
    expect(d.openExternal).not.toHaveBeenCalled()
  })

  it('hands other existing files to the system default app', async () => {
    const d = deps({ openInApp: vi.fn().mockResolvedValue(false) })
    await openLinkTarget(classifyLink('./a.zip', ctx), d)
    expect(d.openExternal).toHaveBeenCalledWith('/Users/demo/notes/a.zip')
  })

  it('names the path that was tried when the file is missing', async () => {
    const d = deps({ exists: vi.fn().mockResolvedValue(false) })
    const result = await openLinkTarget(classifyLink('./nope.md', ctx), d)
    expect(result.status).toBe('missing')
    expect(d.notify).toHaveBeenCalledWith({
      key: 'link.not_found',
      path: '/Users/demo/notes/nope.md',
    })
    expect(d.openInApp).not.toHaveBeenCalled()
    expect(d.openExternal).not.toHaveBeenCalled()
  })

  it('never opens blocked schemes or executables and never even checks the disk', async () => {
    const d = deps()
    for (const href of ['javascript:alert(1)', 'ftp://x/y', './run.command', '/Applications/X.app']) {
      expect((await openLinkTarget(classifyLink(href, ctx), d)).status, href).toBe('blocked')
    }
    expect(d.openUrl).not.toHaveBeenCalled()
    expect(d.exists).not.toHaveBeenCalled()
    expect(d.openInApp).not.toHaveBeenCalled()
    expect(d.openExternal).not.toHaveBeenCalled()
    expect(d.notify).toHaveBeenCalledWith({ key: 'link.blocked_exec', name: 'run.command' })
  })

  it('refuses an executable even when the target is built by hand', async () => {
    const d = deps()
    const result = await openLinkTarget({ kind: 'file', path: '/tmp/x.pkg' }, d)
    expect(result.status).toBe('blocked')
    expect(d.openExternal).not.toHaveBeenCalled()
  })

  it('reports a missing heading', async () => {
    const d = deps({ scrollToAnchor: vi.fn().mockResolvedValue(false) })
    const result = await openLinkTarget(classifyLink('#nowhere', ctx), d)
    expect(result.status).toBe('missing')
    expect(d.notify).toHaveBeenCalledWith({ key: 'link.anchor_missing', anchor: 'nowhere' })
  })

  it('opens the first existing wiki candidate', async () => {
    const exists = vi.fn(async (path: string) => path.endsWith('Note'))
    const d = deps({ exists })
    const result = await openLinkTarget(classifyWikiLink('Note', ctx), d)
    expect(result).toMatchObject({ status: 'opened', path: '/Users/demo/notes/Note' })
    expect(exists).toHaveBeenCalledWith('/Users/demo/notes/Note.md')
  })

  it('turns an opener failure into a message instead of throwing', async () => {
    const d = deps({ openUrl: vi.fn().mockRejectedValue(new Error('denied')) })
    const result = await openLinkTarget(classifyLink('https://a.dev', ctx), d)
    expect(result.status).toBe('failed')
    expect(d.notify).toHaveBeenCalledWith({ key: 'link.open_failed', target: 'https://a.dev' })
  })
})
