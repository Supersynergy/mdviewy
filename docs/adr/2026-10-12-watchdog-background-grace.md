# Webview watchdog grace after backgrounding and sleep

Date: 2026-10-12

## Problem

The installed app logged repeated watchdog reloads after its JavaScript
heartbeat went silent for 150 seconds. The watchdog excluded hidden and
minimized windows, but still checked visible background windows whose timers
can pause. Reloading such a window discards the in-memory editor state.

## Decision

Recover only a visible, focused window. Reset its heartbeat deadline and
recovery strikes while it is inactive. If the watchdog itself pauses for more
than two polling intervals, reset deadlines on the first poll after resuming.
This gives JavaScript time to send a heartbeat after system sleep.

Keep recovery for a focused window that remains silent: reload, then restart
after three failed checks. Saturate the strike counter to avoid overflow.

## Verification

Regression tests cover background return, a suspended watchdog, escalation
for an active unresponsive window, and recovery after a new heartbeat.
The project oracle is `just check`. Packaged-app acceptance additionally
requires cold and warm file opens plus preservation of an unsaved test edit
after more than 150 seconds in the background.
