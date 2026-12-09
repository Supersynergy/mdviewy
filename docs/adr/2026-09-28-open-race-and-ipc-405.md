# Open-time startup race + IPC 405 resilience

Date: 2026-09-28

## Problem

`open -a mdviewy file.md` (and Finder double-click) intermittently failed with
the toast `Cannot open <path>: only POST and OPTIONS are allowed`, or the app
crashed outright on launch-with-file.

Two distinct root causes were found:

1. **Startup race → SIGABRT.** macOS delivers the open-documents AppleEvent
   during `didFinishLaunching`, i.e. before/concurrently with Tauri's
   `RuntimeRunEvent::Ready`. `RunEvent::Opened` spawned `setup::init` on a tokio
   worker while the `.setup()` hook on the main thread ran `setup::init` too.
   Both passed the "window exists?" check, both called
   `WebviewWindowBuilder::build()` for label `main`; the loser got
   `a webview with label 'main' already exists`, which propagated as a
   setup-hook error and aborted the process (`app.rs` setup panic, SIGABRT).
   Panic evidence: `~/Library/Logs/mdviewy/panic.log`, crash report
   `mdviewy-2026-09-28-161206.ips`.

2. **Wedged renderer → 405 toasts.** Tauri IPC on macOS goes over
   `fetch("ipc://localhost/<cmd>", {method:"POST"})`. When a WKWebView renderer
   is wedged/suspended, requests can be delivered as GET to the IPC scheme
   handler, which answers `405` with body `only POST and OPTIONS are allowed`
   (`tauri/src/ipc/protocol.rs`). Because fetch does not reject on HTTP error
   statuses, Tauri's `postMessage` fallback never engages — every `invoke()`
   then rejects with that body string, surfacing as the open-failure toast.

## Decision

1. **`setup::init` is guarded by a non-blocking mutex** (`INIT_LOCK.try_lock`)
   in `apps/desktop/src-tauri/src/setup.rs`. The losing caller returns `Ok(())`
   early. All callers push their paths into the `OpenedPaths` queue *before*
   calling `init`, so the loser's paths still reach the frontend via
   `take_opened_paths` on mount — no path is dropped.

   **Why `try_lock`, not `lock()`:** `build()` dispatches onto the AppKit main
   thread and waits for it. If a tokio worker held a blocking mutex while the
   main thread's `.setup()` hook waited on the same mutex, the app would
   deadlock — the fix would trade an intermittent crash for an intermittent
   hang. This must not be "simplified" to a blocking lock.

2. **IPC resilience shim** in `apps/desktop/src/main.tsx`: a `fetch` wrapper
   turns a `405` response on the `ipc:` scheme into a rejected promise. Tauri's
   IPC transport then takes its built-in `postMessage` fallback, so a wedged
   custom-scheme path self-heals instead of permanently breaking all IPC.

3. **Missing window permission added:**
   `core:window:allow-set-focus` in
   `apps/desktop/src-tauri/capabilities/main-capability.json`. Warm opens call
   `set_focus()`; without the permission every warm open logged
   `unhandledrejection: Command plugin:window|set_focus not allowed by ACL` and
   the window never raised.

## Consequences

- `open -a`, Finder double-click, CLI arg, deep link, and warm single-instance
  opens all converge on one initializer; queued paths survive the race loser.
- A wedged IPC fetch path degrades to `postMessage` instead of 405 toasts.
- `docs/adr/` invariant: do not change `acquire_init_guard` to a blocking
  `lock()`; do not remove the 405 shim while Tauri IPC uses `fetch` POST.

## Verification

- `just check` green (fmt, check, clippy `-D warnings`, nextest 38/38, audit).
- Frontend `yarn build` (tsc + vite) and vitest green.
- 3× cold `open -a file.md` after install: clean boots, no SIGABRT, no new
  crash reports; warm `open -a` on running instance: no new ACL rejections in
  `frontend.log`.
- Regression test `setup::tests::init_guard_is_non_reentrant` pins the
  non-blocking guard semantics.
