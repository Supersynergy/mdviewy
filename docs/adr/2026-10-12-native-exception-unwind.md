# Preserve native exception handling in the macOS build

Date: 2026-10-12

## Evidence

The October 3, 9, and 12 crash reports contain a native Objective-C exception
on a Tokio worker. Disassembly of the installed binary maps the failing
calls to the WebKit scheme task's `didReceiveData:` or `didFinish` method.
The caller is Wry's exception-catching helper, but the installed executable
has no `__unwind_info` section.

The project passed `-Wl,-no_compact_unwind` to the linker. A native Objective-C
throw/catch probe reproduced SIGABRT with that flag (exit signal 6) and caught
the exception without it (exit 0). Apple documents that missing unwind data
can prevent an exception from reaching its handler:
[Addressing language exception crashes](https://developer.apple.com/documentation/xcode/addressing-language-exception-crashes).

Separately, `panic.log` records a main-thread broken-pipe panic on October 1.
Rust's print macros can panic after the CLI launcher's output pipe closes.

## Decision

Remove the linker option that disables compact unwind information. Retain
Wry's existing exception handler and the pinned dependencies. Route desktop
startup, file, menu, and window diagnostics through the existing persistent
tracing writer, which handles failed writes without panicking.

## Acceptance

Run `just check`, build the packaged app, and verify that the installed
executable contains `__unwind_info`. Check its signature and perform cold and
warm file opens. Test a CLI launch whose output pipe closes before a second
file open, and confirm that the same process survives without a new panic or
crash report.
