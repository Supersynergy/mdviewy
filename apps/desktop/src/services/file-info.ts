import type { FileSysResult, IFile } from '@/helper/filesys'
import { invoke } from '@tauri-apps/api/core'

// Only the first editor mount consumes an open-time read. Reopening a
// workspace tab must read the disk again, not reuse its old contents.
export const initialFileContent = new WeakMap<IFile, string>()

export const getFileContent = (filePath: string) =>
  invoke<FileSysResult>('get_file_content', { filePath })
