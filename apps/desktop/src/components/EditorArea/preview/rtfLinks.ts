import { linkifyElement } from '@/helper/link-dom'
import { expandUserPath } from '@/helper/pathCandidates'
import { invoke } from '@tauri-apps/api/core'

/** Turns bare URLs and existing file paths in an RTF preview into links. */
export const linkifyRtf = (root: HTMLElement, docPath?: string, isCancelled?: () => boolean) =>
  linkifyElement(root, {
    docPath,
    isCancelled,
    expand: expandUserPath,
    exists: (path) => invoke<boolean>('file_exists', { filePath: path }),
  })
