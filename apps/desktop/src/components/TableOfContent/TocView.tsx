import { Toc } from '@/components/TableOfContent'
import { getHeadingValue } from '@/helper/string'
import { useCommandStore, useEditorStore } from '@/stores'
import useEditorViewTypeStore from '@/stores/useEditorViewTypeStore'
import { t } from 'i18next'
import type { Node as ProseMirrorNode } from 'prosemirror-model'
import { TextSelection } from 'prosemirror-state'
import type { EditorView } from 'prosemirror-view'
import { useCallback, useEffect, useRef, useState } from 'react'
import { EditorViewType, extractMatches } from 'rme'
import type { TocRef } from 'zens'
import { IHeadingData } from 'zens/lib/TableOfContent/HeadingTree'
import { sourceCodeCodemirrorViewMap } from '../EditorArea/TextEditor'
import QuickSearchBar from '../QuickSearchBar'
import SideBarHeader from '../SideBar/SideBarHeader'
import CustomToc from './CustomToc'
import { TocViewContainer } from './styles'

type HeadingInfo = {
  node: ProseMirrorNode
  pos: number
  level: number
  text: string
  id: string
}

type SourceHeadingInfo = {
  pos: number
  depth: number
  value: string
  id: string
}

const getAllHeadings = (doc: ProseMirrorNode): HeadingInfo[] => {
  const headings: HeadingInfo[] = []

  doc.descendants((node, pos) => {
    if (node.type.name === 'heading') {
      headings.push({
        node,
        pos, // 节点在文档中的位置
        level: node.attrs.level as number, // heading 级别 (1-6)
        text: node.textContent, // 标题文本内容
        id: `heading-${pos}`,
      })
      // 返回 false 表示不进入该节点的子节点（heading 通常没有子节点需要遍历）
      return false
    }
  })

  return headings
}

const jumpToHeading = (
  editorView: EditorView,
  headingPos: number,
  scrollEl?: HTMLElement | null,
) => {
  const { state, dispatch } = editorView

  const tr = state.tr
  const selection = TextSelection.create(tr.doc, headingPos + 1)
  tr.setSelection(selection)

  dispatch(tr)
  editorView.focus()

  const align = () => {
    const { from } = editorView.state.selection
    const coords = editorView.coordsAtPos(from)

    if (scrollEl) {
      scrollToViewportTop(scrollEl, coords.top)
      return
    }

    window.scrollTo({
      top: coords.top + window.scrollY - 100,
      behavior: 'auto',
    })
  }

  align()
  window.setTimeout(align, 0)
  requestAnimationFrame(align)
}

const jumpToSourceHeading = (
  codemirrorView: { cm: { dispatch: (spec: any) => void; focus: () => void; coordsAtPos: (pos: number) => { top: number } | null; scrollDOM: HTMLElement } },
  headingPos: number,
) => {
  codemirrorView.cm.dispatch({
    selection: { anchor: headingPos, head: headingPos },
    scrollIntoView: true,
  })
  codemirrorView.cm.focus()

  const align = () => {
    const coords = codemirrorView.cm.coordsAtPos(headingPos)
    if (coords) {
      scrollToViewportTop(codemirrorView.cm.scrollDOM, coords.top)
    }
  }

  window.setTimeout(align, 0)
  window.setTimeout(align, 80)
  requestAnimationFrame(align)
}

const scrollToViewportTop = (scrollEl: HTMLElement, viewportTop: number, offset = 100) => {
  const containerTop = scrollEl.getBoundingClientRect().top
  const targetTop = scrollEl.scrollTop + viewportTop - containerTop - offset
  scrollEl.scrollTo({
    top: Math.max(0, targetTop),
    behavior: 'auto',
  })
}

const resolveActiveHeadingId = (params: {
  headings: Array<{ pos: number; id: string }>
  scrollEl: HTMLElement | null
  getCoords: (pos: number) => { top: number } | null
  offset?: number
}): string | null => {
  const { headings, scrollEl, getCoords, offset = 120 } = params
  if (!scrollEl || headings.length === 0) {
    return null
  }

  const containerTop = scrollEl.getBoundingClientRect().top
  const activeLine = containerTop + offset
  let currentId: string | null = headings[0]?.id ?? null

  for (const heading of headings) {
    try {
      const coords = getCoords(heading.pos)
      if (!coords) {
        continue
      }

      if (coords.top <= activeLine) {
        currentId = heading.id
      } else {
        break
      }
    } catch (error) {
      continue
    }
  }

  return currentId
}

type PreviewHeadingInfo = {
  el: HTMLElement
  depth: number
  value: string
  id: string
}

type TocViewProps = {
  variant?: 'sidebar' | 'editor'
}

export const TocView = ({ variant = 'sidebar' }: TocViewProps) => {
  const tocRef = useRef<TocRef>(null)
  const [activeHeadingId, setActiveHeadingId] = useState<string | null>(null)
  const activeHeadingIdRef = useRef<string | null>(null)
  const [tocHeadings, setTocHeadings] = useState<IHeadingData[]>([])
  const wysiwygHeadingsRef = useRef<HeadingInfo[]>([])
  const sourceHeadingsRef = useRef<SourceHeadingInfo[]>([])
  const previewHeadingsRef = useRef<PreviewHeadingInfo[]>([])
  const wysiwygScrollElRef = useRef<HTMLElement | null>(null)
  const [sourceScrollEl, setSourceScrollEl] = useState<HTMLElement | null>(null)
  const rafRef = useRef<number | null>(null)
  const scheduleActiveHeadingUpdateRef = useRef<() => void>(() => {})
  // Track the active file. When it changes we wipe stale heading state and
  // schedule a refresh — without this, switching files left the previous
  // doc's TOC visible until the user scrolled or interacted.
  const activeId = useEditorStore((s) => s.activeId)
  const lastActiveIdRef = useRef<string | null | undefined>(undefined)

  const calculateActiveHeadingId = useCallback(() => {
    const activeId = useEditorStore.getState().activeId
    if (!activeId) return null

    const editorViewTypeMap = useEditorViewTypeStore.getState().editorViewTypeMap
    const viewType = editorViewTypeMap.get(activeId)

    if (viewType === EditorViewType.WYSIWYG) {
      const editorDelegate = useEditorStore.getState().getEditorDelegate(activeId)
      const editorView = editorDelegate?.manager?.view
      if (!editorView) {
        return null
      }

      return resolveActiveHeadingId({
        headings: wysiwygHeadingsRef.current,
        scrollEl: wysiwygScrollElRef.current,
        getCoords: (pos) => editorView.coordsAtPos(pos),
      })
    }

    if (viewType === EditorViewType.SOURCECODE) {
      const codemirrorView = sourceCodeCodemirrorViewMap.get(activeId)
      if (!codemirrorView) {
        return null
      }

      return resolveActiveHeadingId({
        headings: sourceHeadingsRef.current,
        scrollEl: sourceScrollEl,
        getCoords: (pos) => codemirrorView.cm.coordsAtPos(pos),
      })
    }

    if (viewType === EditorViewType.PREVIEW) {
      const heads = previewHeadingsRef.current
      if (!heads.length) return null
      return resolveActiveHeadingId({
        headings: heads.map((h, idx) => ({ pos: idx, id: h.id })),
        scrollEl: wysiwygScrollElRef.current,
        getCoords: (idx) => {
          const el = heads[idx]?.el
          return el && el.isConnected ? { top: el.getBoundingClientRect().top } : null
        },
      })
    }

    return null
  }, [sourceScrollEl])

  const scheduleActiveHeadingUpdate = useCallback(() => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current)
    }

    rafRef.current = requestAnimationFrame(() => {
      const nextActiveId = calculateActiveHeadingId()
      setActiveHeadingId(nextActiveId)
    })
  }, [calculateActiveHeadingId])

  useEffect(() => {
    scheduleActiveHeadingUpdateRef.current = scheduleActiveHeadingUpdate
  }, [scheduleActiveHeadingUpdate])

  useEffect(() => {
    activeHeadingIdRef.current = activeHeadingId
  }, [activeHeadingId])

  useEffect(() => {
    const addCommand = useCommandStore.getState().addCommand

    const jumpRelative = (delta: 1 | -1) => {
      const activeId = useEditorStore.getState().activeId
      if (!activeId) return
      const editorViewTypeMap = useEditorViewTypeStore.getState().editorViewTypeMap
      const viewType = editorViewTypeMap.get(activeId)

      if (viewType === EditorViewType.WYSIWYG) {
        const heads = wysiwygHeadingsRef.current
        if (!heads.length) return
        const ed = useEditorStore.getState().getEditorDelegate(activeId)
        const view = ed?.manager?.view
        if (!view) return
        const curId = activeHeadingIdRef.current
        let idx = heads.findIndex((h) => h.id === curId)
        if (idx < 0) idx = 0
        const next = Math.min(Math.max(idx + delta, 0), heads.length - 1)
        jumpToHeading(view, heads[next].pos, wysiwygScrollElRef.current)
        return
      }

      if (viewType === EditorViewType.SOURCECODE) {
        const heads = sourceHeadingsRef.current
        if (!heads.length) return
        const cm = sourceCodeCodemirrorViewMap.get(activeId)
        if (!cm) return
        const curId = activeHeadingIdRef.current
        let idx = heads.findIndex((h) => h.id === curId)
        if (idx < 0) idx = 0
        const next = Math.min(Math.max(idx + delta, 0), heads.length - 1)
        jumpToSourceHeading(cm, heads[next].pos)
        return
      }

      if (viewType === EditorViewType.PREVIEW) {
        const heads = previewHeadingsRef.current
        if (!heads.length) return
        const curId = activeHeadingIdRef.current
        let idx = heads.findIndex((h) => h.id === curId)
        if (idx < 0) idx = 0
        const next = Math.min(Math.max(idx + delta, 0), heads.length - 1)
        const el = heads[next]?.el
        if (el?.isConnected) {
          const scrollEl = wysiwygScrollElRef.current
          if (scrollEl) {
            scrollToViewportTop(scrollEl, el.getBoundingClientRect().top)
          } else {
            el.scrollIntoView({ behavior: 'auto', block: 'start' })
          }
        }
      }
    }

    addCommand({ id: 'app_nextHeading', handler: () => jumpRelative(1) })
    addCommand({ id: 'app_prevHeading', handler: () => jumpRelative(-1) })
    addCommand({
      id: 'app:toc_refresh',
      handler: () => {
        const activeId = useEditorStore.getState().activeId
        const editorViewTypeMap = useEditorViewTypeStore.getState().editorViewTypeMap

        if (!activeId) return

        if (editorViewTypeMap.get(activeId) === EditorViewType.SOURCECODE) {
          const codemirrorView = sourceCodeCodemirrorViewMap.get(activeId)
          if (!codemirrorView) {
            return
          }

          setTimeout(() => {
            const matches = extractMatches(codemirrorView.cm)
            const sourceHeadings: SourceHeadingInfo[] = matches.map((match) => {
              const depth = Number(match.type.split('ATXHeading')?.[1]) || 1
              const value = getHeadingValue(match.value)
              const pos = match.to

              return {
                depth,
                value,
                pos,
                id: `heading-${pos}`,
              }
            })

            sourceHeadingsRef.current = sourceHeadings
            setSourceScrollEl(codemirrorView.cm.scrollDOM)

            const headings: IHeadingData[] = sourceHeadings.map((heading) => {
              return {
                depth: heading.depth,
                value: heading.value,
                id: heading.id,
                htmlNode: null,
                onClick: () => {
                  jumpToSourceHeading(codemirrorView, heading.pos)
                },
              }
            })
            tocRef.current?.refreshByHeadings({ newHeadings: headings })
            setTocHeadings(headings)
            scheduleActiveHeadingUpdateRef.current()
          }, 0)
          return
        }

        if (editorViewTypeMap.get(activeId) === EditorViewType.WYSIWYG) {
          const editorDelegate = useEditorStore.getState().getEditorDelegate(activeId)
          const editorView = editorDelegate?.manager?.view
          if (!editorView) {
            return
          }

          setTimeout(() => {
            const headingInfos = getAllHeadings(editorView.state.doc)
            wysiwygHeadingsRef.current = headingInfos

            const headings = headingInfos.map((heading) => {
              return {
                depth: heading.level,
                value: heading.text,
                id: heading.id,
                htmlNode: null,
                onClick: () => jumpToHeading(editorView, heading.pos, wysiwygScrollElRef.current),
              } as IHeadingData
            })

            tocRef.current?.refreshByHeadings({ newHeadings: headings })
            setTocHeadings(headings)
            scheduleActiveHeadingUpdateRef.current()
          }, 0)
          return
        }

        if (editorViewTypeMap.get(activeId) === EditorViewType.PREVIEW) {
          setTimeout(() => {
            const surface = document.querySelector('[data-mdviewy-active-editor="true"]')
            const previewRoot = surface?.querySelector(
              '[data-testid="github-markdown-preview"]',
            ) as HTMLElement | null
            if (!previewRoot) return
            const nodes = Array.from(
              previewRoot.querySelectorAll('h1, h2, h3, h4, h5, h6'),
            ) as HTMLElement[]
            const previewHeadings: PreviewHeadingInfo[] = nodes.map((el, index) => ({
              el,
              depth: Number(el.tagName.slice(1)) || 1,
              value: (el.textContent || '').trim(),
              id: el.id || `preview-heading-${index}`,
            }))
            previewHeadingsRef.current = previewHeadings
            const headings: IHeadingData[] = previewHeadings.map((h) => ({
              depth: h.depth,
              value: h.value,
              id: h.id,
              htmlNode: h.el,
              onClick: () => {
                const scrollEl =
                  wysiwygScrollElRef.current ||
                  (document.querySelector('#editor-panel') as HTMLElement | null)
                if (scrollEl) {
                  scrollToViewportTop(scrollEl, h.el.getBoundingClientRect().top)
                } else {
                  h.el.scrollIntoView({ behavior: 'auto', block: 'start' })
                }
              },
            }))
            tocRef.current?.refreshByHeadings({ newHeadings: headings })
            setTocHeadings(headings)
            scheduleActiveHeadingUpdateRef.current()
          }, 0)
          return
        }

        setTimeout(() => {
          tocRef.current?.refresh({
            newContainer: document.querySelector('#editor-panel') as HTMLElement,
            newScroll: document.querySelector('#editor-panel') as HTMLElement,
          })
        }, 0)
      },
    })
  }, [])

  useEffect(() => {
    const scrollEl = document.querySelector('#editor-panel') as HTMLElement | null
    if (!scrollEl) return

    wysiwygScrollElRef.current = scrollEl

    const handleScroll = () => scheduleActiveHeadingUpdate()
    scrollEl.addEventListener('scroll', handleScroll, { passive: true })
    handleScroll()

    return () => {
      scrollEl.removeEventListener('scroll', handleScroll)
    }
  }, [scheduleActiveHeadingUpdate])

  // Hard reset + re-extract whenever the active file changes. Editors mount
  // asynchronously, so we retry up to ~600ms until heading-extraction returns
  // a non-empty result. Prevents the "TOC of previous doc" bug.
  useEffect(() => {
    if (lastActiveIdRef.current === activeId) return
    lastActiveIdRef.current = activeId

    // wipe stale state immediately
    wysiwygHeadingsRef.current = []
    sourceHeadingsRef.current = []
    previewHeadingsRef.current = []
    setTocHeadings([])
    setActiveHeadingId(null)

    if (!activeId) return

    let cancelled = false
    let attempts = 0
    const tryRefresh = () => {
      if (cancelled) return
      const ed = useEditorStore.getState().getEditorDelegate(activeId)
      const cmReady = sourceCodeCodemirrorViewMap.get(activeId)
      const wysReady = ed?.manager?.view
      const previewReady = document.querySelector(
        '[data-mdviewy-active-editor="true"] [data-testid="github-markdown-preview"]',
      )
      if (wysReady || cmReady || previewReady) {
        useCommandStore.getState().execute('app:toc_refresh')
        return
      }
      attempts += 1
      if (attempts < 30) setTimeout(tryRefresh, 20)
    }
    tryRefresh()

    return () => {
      cancelled = true
    }
  }, [activeId])

  useEffect(() => {
    if (!sourceScrollEl) return

    const handleScroll = () => scheduleActiveHeadingUpdate()
    sourceScrollEl.addEventListener('scroll', handleScroll, { passive: true })
    handleScroll()

    return () => {
      sourceScrollEl.removeEventListener('scroll', handleScroll)
    }
  }, [sourceScrollEl, scheduleActiveHeadingUpdate])

  useEffect(() => {
    return () => {
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current)
      }
    }
  }, [])

  const containerEl = document.querySelector('#editor-panel') as HTMLElement
  const scrollEl = document.querySelector('#editor-panel') as HTMLElement

  return (
    <TocViewContainer variant={variant}>
      <SideBarHeader name={t('sidebar.table_of_contents')} />
      <QuickSearchBar />
      <div style={{ flex: 1, minHeight: 0, boxSizing: 'border-box' }}>
        <CustomToc
          headings={tocHeadings}
          activeId={activeHeadingId}
          onSelectHeading={(id) => {
            activeHeadingIdRef.current = id
            setActiveHeadingId(id)
            window.setTimeout(() => scheduleActiveHeadingUpdateRef.current(), 120)
          }}
        />
        <div style={{ display: 'none' }}>
          <Toc
            ref={tocRef}
            containerEl={containerEl}
            scrollEl={scrollEl}
            variant={variant}
            compact={false}
            pinned
            activeId={activeHeadingId ?? undefined}
            toolbarFixed
          />
        </div>
      </div>
    </TocViewContainer>
  )
}
