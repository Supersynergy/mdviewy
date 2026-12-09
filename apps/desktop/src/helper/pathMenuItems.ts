import { relativePath } from './link-actions'
import type { MenuItemData } from 'zens'

type Translate = (key: string, fallback: string) => string

type PathMenuOptions = {
  path: string
  /** Opened folder the relative path is shown against. */
  rootPath?: string
  t?: Translate
  copy: (text: string) => void
  reveal?: (path: string) => void
  open?: (path: string) => void
}

/**
 * Entries every file row offers: Open, Reveal in Finder, Copy path and Copy
 * relative path. Used by the file tree and the editor tabs; rows without a
 * path (unsaved documents) get no entries.
 */
export const buildPathMenuItems = ({
  path,
  rootPath,
  t = (_key, fallback) => fallback,
  copy,
  reveal,
  open,
}: PathMenuOptions): MenuItemData[] => {
  if (!path) return []
  const items: MenuItemData[] = []

  if (open) {
    items.push({ label: t('linkmenu.open', 'Open'), value: 'path-open', handler: () => open(path) })
  }
  if (reveal) {
    items.push({
      label: t('linkmenu.reveal', 'Reveal in Finder'),
      value: 'path-reveal',
      handler: () => reveal(path),
    })
  }
  items.push(
    { label: t('linkmenu.copy_path', 'Copy path'), value: 'path-copy', handler: () => copy(path) },
    {
      label: t('linkmenu.copy_relative_path', 'Copy relative path'),
      value: 'path-copy-relative',
      handler: () => copy(relativePath(rootPath, path)),
    },
  )
  return items
}
