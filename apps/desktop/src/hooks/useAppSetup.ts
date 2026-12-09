import { drainOpenPaths, isSafeStart } from '@/boot/recovery'
import bus from '@/helper/eventBus'
import { loadLocalThemeCss } from '@/helper/extensions'
import { getFileObject, getFileObjectByPath } from '@/helper/files'
import { readDirectory } from '@/helper/filesys'
import { logger } from '@/helper/logger'
import { parseOpenedEvent, parseOpenedPaths } from '@/helper/openedPaths'
import { i18nInit } from '@/i18n'
import { appSettingStoreSetup } from '@/services/app-setting'
import { checkUnsavedFiles } from '@/services/checkUnsavedFiles'
import { handleOpenedPaths } from '@/services/openPaths'
import { currentWindow } from '@/services/windows'
import { useCommandStore, useEditorStore } from '@/stores'
import type { DocumentInfo, WorkspaceInfo } from '@/stores/useOpenedCacheStore'
import useOpenedCacheStore from '@/stores/useOpenedCacheStore'
import { useSuspenseQuery } from '@tanstack/react-query'
import { invoke } from '@tauri-apps/api/core'
import { getCurrentWebview } from '@tauri-apps/api/webview'
import { LazyStore } from '@tauri-apps/plugin-store'
import { useCallback, useEffect } from 'react'
import { useGlobalKeyboard, useGlobalOSInfo } from '.'
import __MDVIEWY__ from '../context'
import { isArray } from '../helper'
import useExtensionsManagerStore from '../stores/useExtensionsManagerStore'
import useThemeStore, { isBuiltInTheme } from '../stores/useThemeStore'
import useWorkspaceWatcher from './useWorkspaceWatcher'

declare global {
  interface Window {
    __mdviewyOpenPaths?: (paths: string[]) => void
  }
}

interface LocalTheme {
  id: string
  name: string
  path: string
  css_content: string
}

const onceAsync = <T,>(fn: () => Promise<T>) => {
  let promise: Promise<T> | undefined

  return () => {
    promise ??= fn()
    return promise
  }
}

async function appThemeExtensionsSetup(curTheme: string) {
  if (isBuiltInTheme(curTheme)) {
    useThemeStore.getState().setCurThemeByName(curTheme)
  }

  try {
    const localThemes = await invoke<LocalTheme[]>('load_local_themes')
    if (localThemes.length > 0) loadLocalThemeCss(localThemes.map((theme) => theme.css_content))
  } catch (error) {
    logger.warn('Local theme styles could not be loaded', error)
  }

  const themes = await invoke<unknown>('load_themes')
  if (isArray(themes)) {
    for (const extension of themes) {
      try {
        useExtensionsManagerStore.getState().loadExtension(extension)
      } catch (error) {
        logger.warn('Theme extension could not be loaded', error)
      }
    }
  }
  useThemeStore.getState().setCurThemeByName(curTheme)
}

let openedPathIngress = Promise.resolve(false)

function consumeOpenedPathIngress(eventPaths: string[] = []) {
  const task = openedPathIngress.then(async () => {
    const injectedPaths = parseOpenedPaths(window.openedUrls)
    window.openedUrls = null
    const knownPaths = new Set([...eventPaths, ...injectedPaths])
    const queuedPaths = await drainOpenPaths(invoke<string[]>('take_opened_paths'), (latePaths) => {
      const remaining = [...new Set(latePaths)].filter((path) => !knownPaths.has(path))
      if (remaining.length === 0) return
      openedPathIngress = openedPathIngress.then(async () => {
        await handleOpenedPaths(remaining)
        return true
      }).catch((error) => {
        logger.error('Failed to open delayed native paths', error)
        return false
      })
    })
    const openedPaths = [...new Set([...knownPaths, ...queuedPaths])]
    if (openedPaths.length === 0) return false

    await handleOpenedPaths(openedPaths)
    return true
  })

  openedPathIngress = task.catch((error) => {
    logger.error('Failed to consume opened paths', error)
    return false
  })
  return task
}

// Rust calls this fixed, tiny bridge for warm Finder opens. Tauri events and
// the Rust queue remain fallbacks, but the primary path no longer depends on a
// focus/listener race inside React's effect lifecycle.
const consumeAndFocus = async (paths: string[]) => {
  try {
    if (await consumeOpenedPathIngress(paths)) await currentWindow.setFocus()
  } catch (error) {
    logger.debug('Opened paths could not be consumed or focused', error)
  }
}
window.__mdviewyOpenPaths = (paths) => { void consumeAndFocus(parseOpenedPaths(paths)) }

async function appWorkspaceSetup(safeStart: boolean) {
  const { setRecentWorkspaces, setRecentDocuments } = useOpenedCacheStore.getState()
  const { setFolderData, addOpenedFile, setActiveId } = useEditorStore.getState()

  // Finder/CLI opens are not workspace restoration, even in safe mode. Do
  // not leave them behind a read of optional recent-workspace metadata.
  const explicitlyOpened = await consumeOpenedPathIngress()
  const { opened, activeId, getRootPath } = useEditorStore.getState()
  const rootPath = getRootPath()
  const { recent_workspaces, recent_documents } = await invoke<{
    recent_workspaces: WorkspaceInfo[]
    recent_documents?: DocumentInfo[]
  }>('get_opened_cache')
  const recentWorkspaces = Array.isArray(recent_workspaces) ? recent_workspaces : []
  setRecentWorkspaces(recentWorkspaces)
  setRecentDocuments(Array.isArray(recent_documents) ? recent_documents : [])

  const workspace = recentWorkspaces[0]?.path
  if (safeStart || explicitlyOpened || opened.length > 0 || rootPath || !workspace) return

  const cacheStore = new LazyStore('.mdviewy_workspaces.dat')
  const [cached, files] = await Promise.all([
    cacheStore.get<{ openedFilePaths?: string[]; activeFilePath?: string }>(workspace)
      .catch((error) => { logger.warn('Workspace tabs could not be restored', error) }),
    readDirectory(workspace),
  ])
  // An open in Finder or via the UI may have finished while the old folder
  // was being scanned. Restoring startup state must not replace that work.
  const current = useEditorStore.getState()
  if (current.opened !== opened || current.activeId !== activeId || current.getRootPath() !== rootPath) return
  setFolderData(files)
  const active = typeof cached?.activeFilePath === 'string' && getFileObjectByPath(cached.activeFilePath)
  if (active) {
    setActiveId(active.id)
    addOpenedFile(active.id)
  }
  if (Array.isArray(cached?.openedFilePaths)) {
    for (const path of cached.openedFilePaths) {
      const file = typeof path === 'string' && getFileObjectByPath(path)
      if (file) addOpenedFile(file.id)
    }
  }

  useEditorStore.subscribe((state) => {
    const path = state.getRootPath()
    if (!path) return
    const openedFilePaths = state.opened.flatMap((id) => {
      const file = getFileObject(id)
      return file ? [file.path] : []
    })
    void cacheStore.set(path, {
      openedFilePaths,
      activeFilePath: state.activeId ? getFileObject(state.activeId)?.path : '',
    }).then(() => cacheStore.save()).catch((error) => {
      logger.warn('Workspace tabs could not be saved', error)
    })
  })
}

const listener = (event: MessageEvent) => {
  if (event.origin !== window.location.origin) {
    return
  }

  const { key, payload } = event.data

  switch (key) {
    case 'registerTheme':
      __MDVIEWY__.theme.registerTheme(payload)
      break
  }
}

const appSetup = onceAsync(async function () {
  const safeStart = isSafeStart()
  const settings = await appSettingStoreSetup().catch((error) => {
    logger.warn('Settings unavailable; starting with defaults', error)
    return undefined
  })

  window.addEventListener('message', listener)
  await i18nInit({ lng: typeof settings?.language === 'string' ? settings.language : undefined })

  if (!safeStart && typeof settings?.theme === 'string') {
    void appThemeExtensionsSetup(settings.theme).catch((error) => logger.warn('Theme setup failed', error))
  }
  const zoom = Number(settings?.webview_zoom)
  if (!safeStart && Number.isFinite(zoom) && zoom > 0) {
    void getCurrentWebview().setZoom(zoom).catch((error) => logger.warn('Could not apply webview zoom', error))
  }

  // DEFERRED — run after the shell has painted. Schedule via requestIdleCallback
  // (fallback setTimeout) so the viewer is interactive instantly.
  const schedule = (cb: () => void) => {
    const ric = (window as any).requestIdleCallback as undefined | ((c: () => void, opts?: any) => number)
    if (ric) ric(cb, { timeout: 500 })
    else setTimeout(cb, 0)
  }

  schedule(() => {
    void appWorkspaceSetup(safeStart).catch((error) => logger.warn('Workspace startup failed', error))
  })

  // Pre-warm the WYSIWYG editor delegate during idle time. First md-file-open
  // currently pays the full remirror manager init cost on the critical path;
  // warming it here moves that cost to background time so the first real open
  // is near-instant.
  schedule(async () => {
    try {
      const [editor, opts] = await Promise.all([
        import('@/components/EditorArea/createMdviewyWysiwygDelegate'),
        import('@/components/EditorArea/createWysiwygDelegateOptions'),
      ])
      // Create + discard. Internal caches (schemas, plugins, parsers) stay
      // warm in remirror's module-level singletons.
      editor.createMdviewyWysiwygDelegate(opts.createWysiwygDelegateOptions())
    } catch (e) {
      logger.debug('editor pre-warm failed (non-fatal)', e)
    }
  })

  return null
})

const useFontfamilySetup = () => {
  const { osType } = useGlobalOSInfo()

  if (osType === 'macos') {
    document.body.style.fontFamily = 'SF Pro,-apple-system,BlinkMacSystemFont,sans-serif'
  } else if (osType === 'windows') {
    document.body.style.fontFamily = 'Segoe UI, Roboto, Helvetica, Arial, sans-serif'
  } else if (osType === 'linux') {
    document.body.style.fontFamily = 'Ubuntu, Roboto, Helvetica, Arial, sans-serif'
  }
}

const useAppSetup = () => {
  const eventInit = useCallback(() => {
    const closeRequest = currentWindow.listen('tauri://close-requested', async () => {
      const handleCloseWindow = async () => {
        closeRequest.then((fn) => fn())
        currentWindow.destroy()
      }

      const openedIds = useEditorStore.getState().opened
      if (
        checkUnsavedFiles({
          fileIds: openedIds,
          onSaveAndClose: handleCloseWindow,
          onUnsavedAndClose: () => {
            handleCloseWindow()
          },
        }) > 0
      ) {
        return false
      } else {
        handleCloseWindow()

        return true
      }
    })

    const settingDataUpdate = currentWindow.listen('app_conf_change', () => {
      void appSettingStoreSetup().catch((error) => logger.warn('Settings update failed', error))
    })

    const unListenMenu = currentWindow.listen<string>('native:menu', ({ payload }) => {
      // One channel per id: a registered command wins, otherwise fall back
      // to the bus — firing both double-executed handlers like app_save.
      const { commands, execute } = useCommandStore.getState()
      if (commands[payload]) execute(payload)
      else bus.emit(payload)
    })

    const onOpenOrFocus = (event: unknown) => {
      // Warm macOS opens carry the authoritative paths even if a concurrent
      // focus event drains the shared queue first.
      void consumeAndFocus(parseOpenedEvent(event))
    }
    const unListenOpenedUrls = currentWindow.listen('opened-urls', onOpenOrFocus)
    const unListenWindowFocus = currentWindow.listen('tauri://focus', onOpenOrFocus)
    window.addEventListener('mdviewy-opened-urls', onOpenOrFocus)
    window.addEventListener('focus', onOpenOrFocus)

    // Attach rejection handlers immediately, not only when the effect cleans up.
    const listeners = [unListenMenu, closeRequest, unListenOpenedUrls, unListenWindowFocus, settingDataUpdate]
      .map((registration) => registration.catch((error) => logger.warn('Native event registration failed', error)))
    return () => {
      for (const registration of listeners) {
        void registration.then((unlisten) => unlisten?.())
          .catch((error) => logger.debug('Native event cleanup failed', error))
      }
      window.removeEventListener('mdviewy-opened-urls', onOpenOrFocus)
      window.removeEventListener('focus', onOpenOrFocus)
    }
  }, [])

  // native event listener
  useEffect(() => {
    const unlisten = eventInit()

    return () => {
      unlisten()
    }
  }, [eventInit])

  useSuspenseQuery({
    queryKey: ['appSetup'],
    queryFn: appSetup,
  })

  useGlobalOSInfo()
  useGlobalKeyboard()
  useWorkspaceWatcher()
  useFontfamilySetup()
}

export default useAppSetup
