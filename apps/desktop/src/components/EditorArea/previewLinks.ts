import { linkifyElement } from '@/helper/link-dom'
import { expandUserPath } from '@/helper/pathCandidates'
import { invoke } from '@tauri-apps/api/core'

/** Turns bare URLs and existing file paths in a rendered preview into links. */
export const linkifyPreview = (root: HTMLElement, docPath?: string, isCancelled?: () => boolean) =>
  linkifyElement(root, {
    docPath,
    isCancelled,
    expand: expandUserPath,
    exists: (path) => invoke<boolean>('file_exists', { filePath: path }),
  })
