# Link click convention and open policy

Date: 2026-11-23

## Click rule

Reading surfaces (GitHub-style preview, RTF preview, sidebars, dialogs) open a
link on a plain click. Editing surfaces (the rich editor and the source editor,
every `contenteditable="true"` area) keep a plain click for the caret and open
on Cmd/Ctrl+click or Cmd/Ctrl+Enter with the caret on the link, as VS Code,
Obsidian and Typora do. A hover hint shows the target and, in editors, the
modifier to press. Anchors outside a document surface (router links) are not
touched unless they point at http, https, mailto or tel.

## Open policy

One module, `apps/desktop/src/helper/link-actions.ts`, decides what a link is
and whether it may be opened: scheme allow-list (http, https, mailto, tel),
`file:` only for the local machine, executable extensions blocked, existence
checked before any handler runs, relative links refused for unsaved documents.
Effects are injected, so the order is testable.

The webview has no `opener:allow-open-path` permission. Opening a file with the
system default app goes through the Rust command `open_path_external`, which
requires an absolute existing path and refuses executable extensions, also
after symlinks are resolved. The extension list exists twice (TypeScript for
messages, Rust for enforcement); keep both in step.

## Recognition

Markdown links, `<autolinks>`, `[[wiki]]` links, bare `http(s)://` and `www.`
URLs, and bare file paths are found by `findLinksInText`. A path becomes a link
only when it contains a slash and an extension (or starts with `~/`, `./`,
`../`, `/`) and exists on disk. Code spans, fenced code and images are skipped.
