# Desktop startup recovery before React mounts

The native watchdog detects renderer silence, but it cannot distinguish a
working renderer with a broken app bundle from a dead renderer. The old
startup error listener lived inside the app module graph: if that graph
failed to load, the listener was never installed and the splash could spin
indefinitely. An unanswered settings request also held up the first render.

Keep the startup fallback in HTML. It becomes visible immediately when the
bootstrap detects a failed import, or after twelve seconds even if no script
runs. Only a committed React shell or its error boundary dismisses it. The
bootstrap sends renderer heartbeats independently of React and logs import
failures. It does not repeatedly reload a page with missing assets.

Use a URL flag for safe start. It skips automatic workspace, custom theme,
zoom and layout restoration for that window load. Recent items, preferences
and documents stay intact, and explicit file opens still work. Settings IPC
has a two-second deadline; missing settings never get written back as defaults.
