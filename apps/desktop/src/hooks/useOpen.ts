import { OPEN_DIALOG_EXTENSIONS } from '@/helper/fileTypeHandler'
import { logger } from '@/helper/logger'
import { handleOpenedPaths, openWorkspaceInCurrentWindow } from '@/services/openPaths'
import { currentWindow } from '@/services/windows'
import useOpenedCacheStore from '@/stores/useOpenedCacheStore'
import { invoke } from '@tauri-apps/api/core'
import { open } from '@tauri-apps/plugin-dialog'
import { useCallback } from 'react'
import { toast } from 'zens'

const useOpen = () => {
  const { addRecentWorkspaces } = useOpenedCacheStore()

  /**
   * Opens a workspace in the current window. Picking a folder is a frequent
   * action, so it no longer asks current-window-or-new-window first; a folder
   * that is already open in another window focuses that window instead.
   * Use `openFolderInNewWindow` for the explicit new-window case.
   */
  const openFolder = useCallback(
    async (dir: string) => {
      try {
        const existingWindowLabel = (await invoke('check_window_by_path', {
          path: dir,
        })) as string | null

        if (existingWindowLabel) {
          if (currentWindow.label === existingWindowLabel) {
            return
          }

          await invoke('focus_window_by_label', {
            windowLabel: existingWindowLabel,
          })
          addRecentWorkspaces({ path: dir })

          logger.info('Focused existing window for path:', existingWindowLabel)
          return
        }

        await openWorkspaceInCurrentWindow(dir, () => {
          addRecentWorkspaces({ path: dir })
          logger.info('Opening folder in current window:', dir)
        })
      } catch (error) {
        logger.error('Error opening folder in current window:', error)
        toast.error(`Could not open folder: ${String(error)}`)
      }
    },
    [addRecentWorkspaces],
  )

  const openFolderInNewWindow = useCallback(
    async (dir: string) => {
      try {
        await invoke('create_new_window', { path: dir })
        addRecentWorkspaces({ path: dir })
      } catch (error) {
        logger.error('Error creating new window:', error)
        toast.error(`Could not open folder: ${String(error)}`)
      }
    },
    [addRecentWorkspaces],
  )

  const openFolderDialog = useCallback(async () => {
    const dir = await open({ directory: true, recursive: true })

    if (typeof dir !== 'string') return
    openFolder(dir)
  }, [openFolder])

  const openFile = useCallback(async () => {
    const file = await open({
      multiple: false,
      filters: [
        { name: 'Supported', extensions: OPEN_DIALOG_EXTENSIONS },
        { name: 'All Files', extensions: ['*'] },
      ],
    })

    if (typeof file !== 'string') return

    await handleOpenedPaths([file])
  }, [])

  return {
    openFolderDialog,
    openFolder,
    openFolderInNewWindow,
    openFile,
  }
}

export default useOpen
