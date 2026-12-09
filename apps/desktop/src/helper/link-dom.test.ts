import { beforeEach, describe, expect, it, vi } from 'vitest'
import { classifyDomLink, hintFor, isEditableElement, linkFromElement, linkifyElement } from './link-dom'

const DOC = '/Users/demo/notes/index.md'

const mount = (html: string) => {
  document.body.innerHTML = `<div id="root">${html}</div>`
  return document.getElementById('root') as HTMLElement
}

describe('linkFromElement', () => {
  beforeEach(() => mount(''))

  it('reads anchors, wiki anchors and source-editor spans', () => {
    const root = mount(`
      <a id="a" href="./x.md"><b id="inner">X</b></a>
      <a id="w" href="#" data-mdviewy-wiki="Note#H">Note</a>
      <span id="s" data-mdviewy-href="https://a.dev" data-mdviewy-kind="url">https://a.dev</span>
      <span id="plain">plain</span>`)
    const get = (id: string) => linkFromElement(root.querySelector(`#${id}`))

    expect(get('inner')).toMatchObject({ href: './x.md', text: 'X' })
    expect(get('w')).toMatchObject({ href: 'Note#H', wiki: true })
    expect(get('s')).toMatchObject({ href: 'https://a.dev', wiki: false })
    expect(get('plain')).toBeNull()
  })

  it('tells editable from reading surfaces and builds hints', () => {
    const root = mount(`<div contenteditable="true"><a id="e" href="https://a.dev">e</a></div>
      <article data-mdviewy-links><a id="r" href="#intro">r</a></article>`)
    expect(isEditableElement(root.querySelector('#e'))).toBe(true)
    expect(isEditableElement(root.querySelector('#r'))).toBe(false)

    const link = linkFromElement(root.querySelector('#e'))!
    expect(hintFor(link, DOC)).toBe('https://a.dev')
    expect(classifyDomLink(linkFromElement(root.querySelector('#r'))!, DOC)).toEqual({
      kind: 'anchor',
      anchor: 'intro',
    })
  })
})

describe('linkifyElement', () => {
  const exists = (known: string[]) => vi.fn(async (path: string) => known.includes(path))

  it('links existing paths and bare urls, leaves everything else alone', async () => {
    const root = mount(
      `<p>See docs/a.md, docs/missing.md and https://example.com/x. Version 1.2.3 of Node.js.</p>` +
        `<p><code>docs/a.md</code> <a href="/x">docs/a.md</a></p><pre>~/x/y.md</pre>`,
    )
    const check = exists(['/Users/demo/notes/docs/a.md'])
    const created = await linkifyElement(root, { docPath: DOC, exists: check })

    const anchors = Array.from(root.querySelectorAll('a[data-mdviewy-bare]'))
    expect(created).toBe(2)
    expect(anchors.map((a) => a.textContent)).toEqual(['docs/a.md', 'https://example.com/x'])
    expect(anchors[0].getAttribute('href')).toBe('docs/a.md')
    expect(anchors[0].getAttribute('title')).toBe('/Users/demo/notes/docs/a.md')
    // Untouched: missing file, code, pre, existing anchors, versions.
    expect(root.textContent).toContain('docs/missing.md and ')
    expect(root.querySelectorAll('code a, pre a').length).toBe(0)
    expect(root.querySelectorAll('a').length).toBe(3)
    expect(root.textContent).toContain('Version 1.2.3 of Node.js.')
  })

  it('links wiki links only when a candidate exists', async () => {
    const root = mount('<p>[[Daily]] and [[Nope]]</p>')
    const created = await linkifyElement(root, {
      docPath: DOC,
      exists: exists(['/Users/demo/notes/Daily.md']),
    })
    expect(created).toBe(1)
    const anchor = root.querySelector('a[data-mdviewy-wiki]')!
    expect(anchor.getAttribute('data-mdviewy-wiki')).toBe('Daily')
    expect(anchor.getAttribute('href')).toBe('#')
  })

  it('never links executables, blocked schemes or paths without a document', async () => {
    const root = mount('<p>/Applications/Foo.app and ./run.command and ftp://x.dev/a and docs/a.md</p>')
    const check = exists(['/Applications/Foo.app', '/Users/demo/notes/run.command'])
    expect(await linkifyElement(root, { docPath: DOC, exists: check })).toBe(0)
    expect(await linkifyElement(root, { exists: async () => true })).toBe(0)
  })

  it('caps disk checks and honours cancellation', async () => {
    const many = Array.from({ length: 30 }, (_, i) => `docs/f${i}.md`).join(' ')
    const root = mount(`<p>${many}</p>`)
    const check = vi.fn(async () => true)
    await linkifyElement(root, { docPath: DOC, exists: check, maxChecks: 5 })
    expect(check).toHaveBeenCalledTimes(5)

    const second = mount('<p>docs/a.md</p>')
    expect(
      await linkifyElement(second, { docPath: DOC, exists: async () => true, isCancelled: () => true }),
    ).toBe(0)
    expect(second.querySelector('a')).toBeNull()
  })
})
