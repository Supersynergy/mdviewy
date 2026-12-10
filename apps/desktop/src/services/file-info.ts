import type { FileSysResult, IFile } from '@/helper/filesys'
import { invoke } from '@tauri-apps/api/core'

// Only the first editor mount consumes an open-time read. Reopening a
// workspace tab must read the disk again, not reuse its old contents.
export const initialFileContent = new WeakMap<IFile, string>()

export interface FileWindowResult extends FileSysResult {
  offset: number
  bytes_read: number
  total_bytes: number
  has_more: boolean
}

export const getFileContent = (filePath: string) =>
  invoke<FileSysResult>('get_file_content', { filePath })

export const readFileWindow = (filePath: string, offset: number, maxBytes = 2 * 1024 * 1024) =>
  invoke<FileWindowResult>('read_file_window', { filePath, offset, maxBytes })

export const readFileTail = (filePath: string, maxBytes = 2 * 1024 * 1024) =>
  invoke<FileWindowResult>('read_file_tail', { filePath, maxBytes })
