import { toggleContextMenu } from '@/components/ui-v2/ContextMenu'
import { resolveLocalHref } from '@/helper/localLink'
import i18next from 'i18next'
import type { MouseEvent as ReactMouseEvent } from 'react'
import { buildEditorContextMenu, readEditorContextTarget } from './editorContextMenu'

/**
 * Context menu for read-only previews (RTF, images, PDF): the same builder as
 * the editor, with editing entries switched off. Services are imported lazily
 * so the preview chunks stay free of the Tauri bridge until a menu opens.
 */
export const showPreviewContextMenu = async (
  event: ReactMouseEvent<HTMLElement>,
  filePath?: string,
) => {
  const { clientX, clientY } = event
  const element = event.target
  event.preventDefault()
  event.stopPropagation()

  const [{ writeText }, { revealItemInDir }, opener, { toast }, { useEditorStore }] = await Promise.all([
    import('@tauri-apps/plugin-clipboard-manager'),
    import('@tauri-apps/plugin-opener'),
    import('@/services/linkOpener'),
    import('zens'),
    import('@/stores').then((m) => ({ useEditorStore: m.useEditorStore })),
  ])

  const target = readEditorContextTarget(
    { target: element },
    {
      selection: window.getSelection()?.toString() ?? '',
      filePath,
      rootPath: useEditorStore.getState().getRootPath() || undefined,
    },
  )
  target.editable = false
  if (target.link && !target.link.wiki) {
    target.link.resolvedPath = resolveLocalHref(target.link.href, filePath)
  }

  const t = (key: string, fallback: string, params?: Record<string, string>) =>
    i18next.t(key, { defaultValue: fallback, ...params })
  const noop = () => {}

  const items = buildEditorContextMenu(target, {
    available: () => false,
    run: noop,
    copy: (text) => {
      void writeText(text)
      toast.success(t('linkmenu.copied', 'Copied'))
    },
    cut: noop,
    paste: noop,
    pastePlainText: noop,
    findInDocument: noop,
    openLink: (href, wiki) => {
      void (wiki ? opener.openWikiLink(href) : opener.openLinkHref(href))
    },
    revealInFinder: () => {
      if (filePath) void revealItemInDir(filePath).catch(() => toast.error(`Not found: ${filePath}`))
    },
    copyAiPrompt: noop,
    speechEngines: [],
    speak: noop,
    stopSpeaking: noop,
    revealPath: (path) => {
      void revealItemInDir(path).catch(() => toast.error(`Not found: ${path}`))
    },
    openPath: (path) => void opener.openWithDefaultApp(path),
    openPathInTerminal: noop,
    openInApp: async (path) => (await import('@/services/openPaths')).openPathInApp(path),
    askAgent: noop,
    replaceSelection: noop,
    insertText: noop,
    selectAll: () => {
      const root = (element as Element).closest('[data-mdviewy-links]')
      if (root) window.getSelection()?.selectAllChildren(root)
    },
    copyImage: (src) => {
      void opener.copyImageToClipboard(src).then((ok) =>
        ok ? toast.success(t('linkmenu.copied', 'Copied')) : toast.error(t('linkmenu.copy_image_failed', 'Could not copy the image')),
      )
    },
    t,
  })

  toggleContextMenu({ x: clientX, y: clientY, items })
}
