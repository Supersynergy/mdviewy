<p align="center">
  <img src="docs/assets/mdmaster-hero.png" alt="MDMaster v0.104.1 illustrated workspace showing GitHub-style Reading Preview, live in-preview Cmd+F search, YAML frontmatter chips, scroll-synced Table of Contents, and Smart Actions." width="960">
</p>

<h1 align="center">MDMaster</h1>

<p align="center">
  <strong>Local-first Markdown editor and GitHub-fidelity preview for real codebases.</strong>
</p>

<p align="center">
  <a href="https://github.com/Supersynergy">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/Supersynergy/Supersynergy/main/assets/supersynergy-logo-dark.png">
      <source media="(prefers-color-scheme: light)" srcset="https://raw.githubusercontent.com/Supersynergy/Supersynergy/main/assets/supersynergy-logo.png">
      <img src="https://raw.githubusercontent.com/Supersynergy/Supersynergy/main/assets/supersynergy-logo.png" alt="Made by SuperSynergy" height="44">
    </picture>
  </a>
</p>

<p align="center">
  <a href="https://github.com/Supersynergy/MDMaster/releases/tag/v0.104.1"><img alt="Release v0.104.1" src="https://img.shields.io/badge/Release-v0.104.1-2563EB?style=flat-square&logo=github"></a>
  <a href="https://github.com/Supersynergy/MDMaster/actions/workflows/ci.yml"><img alt="CI checks" src="https://img.shields.io/github/actions/workflow/status/Supersynergy/MDMaster/ci.yml?branch=main&style=flat-square&label=checks"></a>
  <img alt="Fast Mode for Large Docs and Logs" src="https://img.shields.io/badge/Large_Files-Fast_Mode_%26_Giant_Logs-059669?style=flat-square">
  <img alt="macOS Windows Linux" src="https://img.shields.io/badge/Platforms-macOS_%7C_Windows_%7C_Linux-111827?style=flat-square">
  <a href="LICENSE"><img alt="AGPL-3.0-only" src="https://img.shields.io/badge/License-AGPL--3.0--only-6D28D9?style=flat-square"></a>
</p>

<p align="center">
  <a href="#quick-start--downloads"><strong>Download v0.104.1</strong></a> ·
  <a href="#whats-new-in-v01041">What's New</a> ·
  <a href="#features-at-a-glance">Features</a> ·
  <a href="#how-it-compares">Comparison</a> ·
  <a href="#warm-handoffs--large-files">Warm Handoffs</a> ·
  <a href="#build-from-source">Build</a> ·
  <a href="#privacy-and-security">Privacy</a>
</p>

---

*Illustrated dark-mode workspace overview with synthetic demo files (see the live light-mode desktop screenshot below). Formerly **mdviewy** — existing settings, `com.supersynergy.mdviewy` identifiers, `mdviewy` CLI alias, and `mdviewy://` links stay compatible alongside `mdmaster` and `mdmaster://`.*

<a id="whats-new-in-v01041"></a>

## What's New in v0.104.1

- **Large Docs & Giant Logs:** Eliminated synchronous `docToString` freezes and hidden WYSIWYG mounting during Preview. Large Markdown documents open straight into instant Reading Preview or virtualized Source mode, backed by an `O(1)` seek-based Rust windowed/tail reader for giant logs without loading entire multi-gigabyte files into RAM.
- **In-Preview Search (`⌘F` / `Ctrl+F`), Live TOC & Frontmatter:** Search directly inside Reading Preview with match highlighting and active-match navigation, jump via a scroll-synced Table of Contents, and inspect clean YAML frontmatter headers.
- **One-Click Links & Rich Context Menus:** Open URLs, local paths, and wiki-links in one click from reading surfaces (modifier-click in editors), plus context menus for links, images, selections, tabs, and the workspace tree.
- **Atomic Save & Filename Preservation:** Exact preservation of leading/trailing spaces in filenames, safer autosave queue, startup recovery UI, and non-blocking boot initialization.

---

<a id="features-at-a-glance"></a>

## Features at a Glance

| Area | What You Get |
| --- | --- |
| **GitHub README Fidelity** | Dedicated Reading Preview opens `README.md` automatically with sanitized HTML, GFM tables, task lists, `[!NOTE]`/`[!TIP]`/`[!IMPORTANT]`/`[!WARNING]`/`[!CAUTION]` alerts, relative assets, math, and Mermaid diagrams. |
| **Safe Round-Trip Editing** | Switch freely between Preview, Pretty (WYSIWYG), and Source. If a document uses GitHub-only syntax that WYSIWYG cannot round-trip cleanly, MDMaster opens Source mode instead of silently rewriting your file. |
| **Large-File & Log Engine** | Opens massive specifications, generated docs, and giant logs without stalling the UI, using virtualized Source mode, zero hidden editor mounts, and `O(1)` seek-based Rust windowed/tail reading. |
| **Warm Handoffs** | Open `_handoff-*.md` files to review and answer structured questions inline with live gold/green `>>>Userantwort:` fields and `Alt+Shift+N` jump navigation. |
| **Workspace Navigation** | Scoped file tree, quick open, full-text search, command palette, scroll-synced outline, bookmarks, tabs, and recent files — without indexing your home directory. |
| **Smart Actions** | Metadata and word insights, deterministic document briefs, local-path actions, GitHub repository detection, and agent-ready handoff packs. |
| **Export & Personalization** | Export to HTML, PNG image, or Print / Save as PDF. Light/dark and custom themes, focused/wide/full reading widths, typewriter scroll, spellcheck, and multilingual UI. |
| **Local-First Security** | Strict CSP, sanitized README HTML, atomic file replacement, bounded workspace scans, and recoverable renderer error boundaries. |

---

<a id="how-it-compares"></a>

## How It Compares

| Workflow Need | MDMaster v0.104.1 | Obsidian | Typora | VS Code Markdown |
| --- | --- | --- | --- | --- |
| **Open any folder or `.md` file directly (no vault setup)** | **Yes — instant** | Requires vault | Yes | Yes |
| **Dedicated GitHub README Preview (GFM alerts, relative assets)** | **Auto-opens in Preview** | Plugin needed | Partial | Basic split preview |
| **Massive Markdown files & giant logs without UI freeze** | **Fast Mode + virtualized Source + O(1) log seek** | Can lag on large files | Can lag | Source only |
| **Structured AI/team Warm Handoffs (`>>>Userantwort:`)** | **Built-in (`Alt+Shift+N`)** | No | No | No |
| **Refuses silent syntax mangling on GitHub-only Markdown** | **Falls back to Source** | Plain text | Rewrites on save | Plain text |
| **Open-source license & zero cloud account** | **AGPL-3.0-only · 100% local** | Proprietary core | Proprietary (paid) | MIT / telemetry opts |

---

<a id="warm-handoffs--large-files"></a>

## Warm Handoffs & Large-File Engine

<p align="center">
  <img src="docs/assets/mdmaster-handoff.png" alt="Illustrated overview of MDMaster Warm Handoffs showing green answered and gold open Userantwort fields alongside the large-file and giant-log engine and context menus." width="960">
</p>

Open any file named `_handoff-project.md` in Source mode and put `>>>Userantwort:` on its own line under each question. Empty fields highlight in **gold**; typing an answer on the same line turns the field **green** and updates the open count. Press `Alt+Shift+N` to jump to the next open field, then save as standard Markdown. Standard `[!IMPORTANT]`, `[!WARNING]`, `[!NOTE]`, `[!TIP]`, and `[!CAUTION]` callouts and RTF handoff previews are highlighted automatically.

<details>
<summary><strong>Live light-mode desktop screenshot &amp; shortcuts</strong></summary>

<p align="center">
  <img src="public/showcase.png" alt="Live light-mode MDMaster desktop window showing the clean writing canvas, formatting toolbar, and status bar." width="920">
</p>

- **Mode switching:** `⌘⇧M` / `Ctrl+Shift+M` cycles editing and preview views.
- **In-preview search:** `⌘F` / `Ctrl+F` highlights matches and steps through results with `↑` / `↓`.
- **Command palette & search:** `⌘K` / `Ctrl+K` opens quick navigation across your active workspace.
- **Warm handoffs:** `Alt+Shift+N` jumps directly to the next unanswered `>>>Userantwort:` field.

</details>

---

<a id="quick-start--downloads"></a>

## Quick Start & Downloads

### 1. Download a release build

Get the latest verified Apple Silicon macOS bundle and cross-platform installers from [**Release v0.104.1**](https://github.com/Supersynergy/MDMaster/releases/tag/v0.104.1) (older builds stay in the [release archive](https://github.com/Supersynergy/MDMaster/releases)):

| Platform | Package |
| --- | --- |
| **macOS (Apple Silicon)** | `MDMaster-0.104.1-macOS-arm64.zip` (checksum in `SHA256SUMS-macos-arm64.txt`) or `_aarch64.dmg` |
| **macOS (Intel)** | DMG ending in `_x64.dmg` (attached via CI release workflow) |
| **Windows x64** | `*_x64-setup.exe`, MSI for managed installs, or `*_offline_*_x64-setup.exe` (no WebView2) |
| **Linux x64** | AppImage, `.deb`, or `.rpm` |

Verify the macOS Apple Silicon archive before opening:

```sh
shasum -a 256 -c SHA256SUMS-macos-arm64.txt
```

> **Signing notice:** macOS builds are ad-hoc signed and not Apple-notarized; Windows installers are unsigned. Your OS may ask you to confirm opening the app on first launch.

### 2. Open from Finder or Terminal

```sh
# Open a single Markdown file or an entire docs workspace:
mdmaster README.md
mdmaster ./docs
# Legacy alias remains supported:
mdviewy README.md
```

<a id="build-from-source"></a>

### 3. Build from source

Requirements: **Node.js 26**, **Corepack / Yarn 4**, current stable **Rust**, and the [Tauri v2 system prerequisites](https://v2.tauri.app/start/prerequisites/) for your OS.

```sh
git clone https://github.com/Supersynergy/MDMaster.git
cd MDMaster
corepack enable
yarn install --immutable
yarn setup
yarn dev:desktop
```

Production desktop bundle:

```sh
yarn build:desktop
```

---

<a id="privacy-and-security"></a>

## Privacy, Security & Project Status

| Aspect | Posture |
| --- | --- |
| **File Storage** | All documents stay on your local disk. Opening a folder scopes indexing strictly to that workspace — never your home folder. |
| **Network Access** | Fully offline by default. External AI providers are opt-in only; local provider keys stay in local app settings (do not sync that file). |
| **HTML & Rendering Safety** | Strict CSP, sanitized README HTML, atomic file replacement, and recoverable renderer error boundaries. |
| **Security Reporting** | Supported versions and private disclosure instructions live in [SECURITY.md](.github/SECURITY.md). |
| **1.0 Roadmap** | Signed/notarized releases, external-edit conflict handling, and cross-platform E2E gates are tracked in [docs/ROADMAP-1.0.md](docs/ROADMAP-1.0.md). |

<details>
<summary><strong>Repository structure, provenance &amp; contributing</strong></summary>

- **Provenance:** MDMaster began as a fork of [MarkFlowy](https://github.com/drl990114/MarkFlowy) and is independently maintained with a local-first product direction. See [docs/ATTRIBUTIONS.md](docs/ATTRIBUTIONS.md).
- **Layout:** `apps/` (desktop & web apps + community themes) · `packages/` & `crates/` (shared TypeScript & Rust) · `docs/` (roadmap, ADRs, attributions) · `.github/` (CI, [SECURITY.md](.github/SECURITY.md), [CONTRIBUTING.md](.github/CONTRIBUTING.md), [CODE_OF_CONDUCT.md](.github/CODE_OF_CONDUCT.md)) · `scripts/`, `locales/`, `public/`.
- **Contributing:** Focused pull requests and reproducible issues are welcome — start with [CONTRIBUTING.md](.github/CONTRIBUTING.md) and keep user files and privacy as the first constraint.

</details>

---

<p align="center">
  <strong>Made by <a href="https://github.com/Supersynergy">SuperSynergy</a></strong> ·
  <a href="https://github.com/Supersynergy">GitHub Profile</a> ·
  <a href="https://github.com/Supersynergy/MDMaster/releases/tag/v0.104.1">v0.104.1 Release</a> ·
  <a href="https://github.com/Supersynergy/MDMaster/issues">Report an Issue</a> ·
  <a href="CHANGELOG.md">Changelog</a> ·
  <a href="LICENSE">AGPL-3.0-only License</a>
</p>
