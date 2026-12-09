# mdviewy UI Map

Status: verified against the 0.92 desktop interface on 2026-07-15.

## Layout

```text
Root
|-- Left SideBar
|   |-- Explorer
|   |-- Bookmarks
|   `-- Search trigger -> CommandPalette content mode
|-- Center EditorArea
|   |-- tabs
|   |-- WYSIWYG / source / preview toolbars
|   `-- editor panel
|-- RightBar
|   |-- QuickSearchBar
|   `-- CustomToc
`-- StatusBar
    |-- PaletteBtn
    |-- WorkspaceBtn
    |-- EditorModeBtn
    `-- layout toggles
```

## Commands

| Shortcut | Command |
| --- | --- |
| Cmd+K | Command palette |
| Cmd+P | Quick-open files |
| Cmd+Shift+P | Commands palette |
| Cmd+Shift+F | Find in files |
| Cmd+F | Focus right-sidebar quick find |
| Cmd+Shift+M | Toggle editor mode |
| Alt+Up / Alt+Down | Previous / next heading |
| Cmd+Alt+Left / Cmd+Alt+Right | Previous / next tab |

## Components

- `components/CommandPalette`: fuzzy file, command, recent, and content search.
- `components/QuickSearchBar`: active-document quick find with history.
- `components/Explorer`: file filter, tree/flat views, and frecency list.
- `components/TableOfContent/CustomToc`: chapter-numbered TOC renderer.
- `hooks/useLinkInteractions`: one document-level handler for clicks, Cmd/Ctrl+Enter, hover hints and modifier state; opens links through `services/linkOpener` (policy in `helper/link-actions`, DOM helpers in `helper/link-dom`).
- `components/EditorArea/editorContextMenu`: context-menu builder for the editor, the previews and (via `helper/pathMenuItems`) tabs and the file tree.

## Verification Recipes

```sh
rg -l 'CommandPalette' apps/desktop/src
ast-grep --lang ts --pattern 'addCommand({ id: $ID, handler: $$$ })' apps/desktop/src
ast-grep --lang tsx --pattern 'useEffect($$$, [])' apps/desktop/src
rg 'KeybindingInfo::new' apps/desktop/src-tauri/src/app/keybindings.rs
```
