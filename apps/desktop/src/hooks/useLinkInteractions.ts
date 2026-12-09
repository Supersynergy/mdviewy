import {
  classifyDomLink,
  DOCUMENT_SURFACE,
  EXTERNAL_SCHEME,
  hintFor,
  isEditableElement,
  linkAtCaret,
  linkFromElement,
  textLinkAtPoint,
  type DomLink,
} from '@/helper/link-dom'
import { activeDocumentPath, openLinkHref, openWikiLink } from '@/services/linkOpener'
import i18next from 'i18next'
import { useEffect } from 'react'

const MOD_CLASS = 'mdviewy-mod-down'
const HINT_ID = 'mdviewy-link-hint'

const isMac = () => typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.userAgent)
const hasModifier = (event: { metaKey: boolean; ctrlKey: boolean }) =>
  isMac() ? event.metaKey : event.ctrlKey

const openDomLink = (link: DomLink) =>
  link.wiki ? void openWikiLink(link.href) : void openLinkHref(link.href)

let hint: HTMLDivElement | null = null

const showHint = (text: string, x: number, y: number, editable: boolean) => {
  if (!hint) {
    hint = document.createElement('div')
    hint.id = HINT_ID
    hint.setAttribute('role', 'tooltip')
    Object.assign(hint.style, {
      position: 'fixed',
      zIndex: '2147483000',
      maxWidth: 'min(60vw, 560px)',
      padding: '4px 8px',
      borderRadius: '6px',
      font: '12px/1.4 -apple-system, BlinkMacSystemFont, sans-serif',
      background: 'rgba(30, 32, 36, 0.94)',
      color: '#f2f3f5',
      boxShadow: '0 4px 14px rgba(0,0,0,0.28)',
      pointerEvents: 'none',
      overflow: 'hidden',
      textOverflow: 'ellipsis',
      whiteSpace: 'nowrap',
    })
    document.body.appendChild(hint)
  }
  const action = editable
    ? `${i18next.t('link.hint_open', { key: isMac() ? '⌘' : 'Ctrl', defaultValue: '{{key}}+click to open' })} · `
    : ''
  hint.textContent = `${action}${text}`
  hint.style.display = 'block'
  const width = hint.offsetWidth
  hint.style.left = `${Math.max(8, Math.min(x + 12, window.innerWidth - width - 8))}px`
  hint.style.top = `${Math.min(y + 18, window.innerHeight - 32)}px`
}

const hideHint = () => {
  if (hint) hint.style.display = 'none'
}

/**
 * One document-level handler set for every link in the app.
 *
 * Click rule: reading surfaces (preview, RTF, sidebars, dialogs) open on a
 * plain click. Editing surfaces (rich and source editor) keep a plain click
 * for the caret and open on Cmd/Ctrl+click or Cmd/Ctrl+Enter at the caret,
 * the convention of VS Code, Obsidian and Typora.
 *
 * Anchors outside a document surface (router links, app chrome) are left
 * alone unless they point at http/https/mailto/tel.
 */
export const useLinkInteractions = () => {
  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      if (event.button !== 0 || !(event.target instanceof Element)) return
      const modifier = hasModifier(event)
      const element = event.target
      let link = linkFromElement(element)

      if (link) {
        const inDocument = Boolean(element.closest(DOCUMENT_SURFACE))
        if (!inDocument && !EXTERNAL_SCHEME.test(link.href)) return

        if (isEditableElement(element) && !modifier) {
          // Keep the caret; only stop the webview from navigating.
          event.preventDefault()
          return
        }
        event.preventDefault()
        event.stopPropagation()
        openDomLink(link)
        return
      }

      // Bare URL or path typed into the rich editor.
      if (modifier && element.closest('.ProseMirror')) {
        link = textLinkAtPoint(event.clientX, event.clientY)
        if (link) {
          event.preventDefault()
          event.stopPropagation()
          openDomLink(link)
        }
      }
    }

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Meta' || event.key === 'Control') {
        document.documentElement.classList.add(MOD_CLASS)
        return
      }
      if (event.key !== 'Enter' || !hasModifier(event) || event.shiftKey || event.altKey) return
      const active = document.activeElement
      if (!active?.closest('.ProseMirror')) return
      const link = linkAtCaret()
      if (!link) return
      event.preventDefault()
      event.stopPropagation()
      openDomLink(link)
    }

    const clearModifier = () => document.documentElement.classList.remove(MOD_CLASS)
    const onKeyUp = (event: KeyboardEvent) => {
      if (event.key === 'Meta' || event.key === 'Control') clearModifier()
    }

    const onOver = (event: MouseEvent) => {
      if (!(event.target instanceof Element)) return
      const link = linkFromElement(event.target)
      if (!link) return
      if (!event.target.closest(DOCUMENT_SURFACE) && !EXTERNAL_SCHEME.test(link.href)) return
      const docPath = activeDocumentPath()
      if (classifyDomLink(link, docPath).kind === 'empty') return
      showHint(hintFor(link, docPath), event.clientX, event.clientY, isEditableElement(event.target))
    }

    const onOut = (event: MouseEvent) => {
      if (event.target instanceof Element && linkFromElement(event.target)) hideHint()
    }

    const onMove = (event: MouseEvent) => {
      if (!hasModifier(event) || !(event.target instanceof Element)) return
      if (!event.target.closest('.ProseMirror') || linkFromElement(event.target)) return
      const link = textLinkAtPoint(event.clientX, event.clientY)
      const surface = event.target.closest('.ProseMirror') as HTMLElement
      if (link) {
        surface.setAttribute('data-mdviewy-link-hover', '')
        showHint(hintFor(link, activeDocumentPath()), event.clientX, event.clientY, true)
      } else {
        surface.removeAttribute('data-mdviewy-link-hover')
      }
    }

    document.addEventListener('click', onClick, true)
    document.addEventListener('keydown', onKeyDown, true)
    document.addEventListener('keyup', onKeyUp, true)
    document.addEventListener('mouseover', onOver, true)
    document.addEventListener('mouseout', onOut, true)
    document.addEventListener('mousemove', onMove, { capture: true, passive: true })
    window.addEventListener('blur', clearModifier)
    window.addEventListener('scroll', hideHint, true)
    return () => {
      document.removeEventListener('click', onClick, true)
      document.removeEventListener('keydown', onKeyDown, true)
      document.removeEventListener('keyup', onKeyUp, true)
      document.removeEventListener('mouseover', onOver, true)
      document.removeEventListener('mouseout', onOut, true)
      document.removeEventListener('mousemove', onMove, true)
      window.removeEventListener('blur', clearModifier)
      window.removeEventListener('scroll', hideHint, true)
      hideHint()
    }
  }, [])
}
