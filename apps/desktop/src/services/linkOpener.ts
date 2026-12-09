import { getFileObject } from '@/helper/files'
import {
  classifyLink,
  classifyWikiLink,
  openLinkTarget,
  type LinkMessage,
  type LinkOpenDeps,
  type LinkTarget,
  type OpenResult,
} from '@/helper/link-actions'
import { isDangerousExecPath } from '@/helper/localLink'
import { expandUserPath } from '@/helper/pathCandidates'
import useEditorStore from '@/stores/useEditorStore'
import { invoke } from '@tauri-apps/api/core'
import { openUrl } from '@tauri-apps/plugin-opener'
import i18next from 'i18next'
import { toast } from 'zens'

/**
 * Effects behind `openLinkTarget`: the one place that turns a link into an
 * action. Every surface (clicks, keyboard, context menu) comes through here,
 * so the allow-list, the executable block and the "not found" message are the
 * same everywhere.
 */

export const ANCHOR_EVENT = 'mdviewy:scroll-anchor'

export type AnchorRequest = { anchor: string; path?: string; handled: boolean }

const DEFAULT_MESSAGES: Record<LinkMessage['key'], string> = {
  'link.not_found': 'File not found: {{path}}',
  'link.blocked_exec': 'Not opened: {{name}} would execute on open',
  'link.blocked_scheme': 'Not opened: {{href}} uses a link type MDMaster does not open',
  'link.blocked_remote': 'Not opened: {{href}} points to another computer',
  'link.no_document': 'Save the document first: {{href}} is relative to its folder',
  'link.anchor_missing': 'No heading “{{anchor}}” in this document',
  'link.open_failed': 'Could not open {{target}}',
}

export const formatLinkMessage = (message: LinkMessage): string => {
  const { key, ...params } = message
  return i18next.t(key, { defaultValue: DEFAULT_MESSAGES[key], ...params })
}

/** Path of the document currently shown, if it has been saved. */
export const activeDocumentPath = (): string | undefined => {
  const { activeId } = useEditorStore.getState()
  return activeId ? getFileObject(activeId)?.path : undefined
}

const nextFrame = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

/**
 * Asks the active editor to scroll to a heading. A file that was just opened
 * needs a moment to mount, so a request that names a path is retried.
 */
export const scrollToAnchor = async (anchor: string, path?: string): Promise<boolean> => {
  const attempts = path ? 12 : 1
  for (let attempt = 0; attempt < attempts; attempt++) {
    const request: AnchorRequest = { anchor, path, handled: false }
    window.dispatchEvent(new CustomEvent<AnchorRequest>(ANCHOR_EVENT, { detail: request }))
    if (request.handled) return true
    if (attempt < attempts - 1) await nextFrame(150)
  }
  return false
}

export const linkOpenDeps = (): LinkOpenDeps => ({
  exists: async (path) => {
    try {
      return await invoke<boolean>('file_exists', { filePath: await expandUserPath(path) })
    } catch {
      return false
    }
  },
  openUrl: (url) => openUrl(url),
  openInApp: async (path) => (await import('@/services/openPaths')).openPathInApp(path),
  openExternal: async (path) => {
    await invoke('open_path_external', { path: await expandUserPath(path) })
  },
  scrollToAnchor,
  notify: (message) => {
    toast.error(formatLinkMessage(message))
  },
})

/** `~/x` is expanded here so the executable check sees the real path. */
const withHome = async (target: LinkTarget): Promise<LinkTarget> => {
  if (target.kind === 'file' && target.path.startsWith('~')) {
    return { ...target, path: await expandUserPath(target.path) }
  }
  if (target.kind === 'wiki') {
    return { ...target, candidates: await Promise.all(target.candidates.map(expandUserPath)) }
  }
  return target
}

export const openLinkHref = async (href: string, docPath = activeDocumentPath()): Promise<OpenResult> =>
  openLinkTarget(await withHome(classifyLink(href, { docPath })), linkOpenDeps())

export const openWikiLink = async (inner: string, docPath = activeDocumentPath()): Promise<OpenResult> =>
  openLinkTarget(await withHome(classifyWikiLink(inner, { docPath })), linkOpenDeps())

/** System default app for an existing file or folder; refuses executables. */
export const openWithDefaultApp = async (path: string): Promise<void> => {
  const full = await expandUserPath(path)
  if (isDangerousExecPath(full)) {
    toast.error(formatLinkMessage({ key: 'link.blocked_exec', name: full.split('/').pop() ?? full }))
    return
  }
  try {
    await invoke('open_path_external', { path: full })
  } catch (error) {
    toast.error(String(error))
  }
}

/**
 * Puts the image on the clipboard as PNG through the Web Clipboard API
 * (no extra Tauri permission or dependency). Returns false when the webview
 * refuses, for example a tainted canvas or a missing clipboard permission.
 */
export const copyImageToClipboard = async (src: string): Promise<boolean> => {
  try {
    const image = new Image()
    image.crossOrigin = 'anonymous'
    image.src = src
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = image.naturalWidth
    canvas.height = image.naturalHeight
    canvas.getContext('2d')?.drawImage(image, 0, 0)
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'))
    if (!blob) return false
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })])
    return true
  } catch {
    return false
  }
}
