# Clean up Tauri callbacks before their registry eval lands

Date: 2026-10-12

## Evidence

Warm file-open testing recorded two unhandled rejections:
`undefined is not an object (evaluating 'listeners[eventId].handlerId')`.
Tauri 2.11.2's unregister function checks the event registry but assumes that
the listener entry exists, even when `listen()` resolves before the queued
eval writes that entry. Early cleanup then throws before removing the backend
listener. The same race is documented in
[Tauri issue 15799](https://github.com/tauri-apps/tauri/issues/15799).

## Decision

Patch the pinned `@tauri-apps/api` 2.11.0 through the desktop's existing
patch-package mechanism. The callback identifier is already known. Reuse it
directly during unsubscribe, without waiting for the registration eval to
populate a second lookup table. Always send the
backend unlisten request. If registration fails, release the callback and
rethrow the original error. Public API signatures and native dependencies
stay unchanged.

## Verification

A test against the installed event API reproduced the rejection before the
patch. Regression tests cover cleanup before the registry eval, repeated
cleanup, and a failed registration. Run the full frontend suite and rebuild
the installed app before claiming runtime verification.
