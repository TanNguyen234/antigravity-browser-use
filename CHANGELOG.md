# Changelog

## v1.1.0 (2026-12-14)

- **Heavy SPA / OOPIF Snapshot Compaction (`cua-browser-wrapper.mjs`)**:
  - Preserves `sc.page` (`url`, `title`) in `priorityKeys` and syncs `tabIdToTitle` from `sc.page.title` on SPA route changes so tab-scoped border matching never goes stale.
  - Dynamically expands per-ref `name`/`val` caps on focused `scope_ref` subtree zooms (`total <= 5` or `scope === "subtree"`) instead of slicing console outputs at 120 chars.
  - Prunes code-editor OOPIF syntax tokens (`statictext` with `type`/`pointer` actions only), deduplicates child `statictext` labels matching parent `button`/`menuitem`/`tab`/`link` controls, and prioritizes `upload` controls and `main`-frame interactive elements before background `f:oopif` text; updates `refs_fmt` to `ref|role|name|actions|vis|val|frame`.
  - Tightens base64 redaction in `sanitizeStructuredContent` so long plain-text/tabular `*data*` fields are preserved.
  - Splits `AGY_PAGE_MAX_CHARS` (default `24000`) for `page(get_text)` and switches truncation to 40% head + 60% tail so end-of-page logs/tracebacks survive.
- **Safety Gate & Installer Hardening (`pre-tool-use.mjs`, `install.ps1`)**:
  - Extracts URL hostnames for `http(s)://` and `--flag=https://...` entries in `launch_app.additional_arguments` (preventing false denies on paths) while explicitly blocking `file://` arguments in `launch_app`.
  - Fixes PowerShell directory copy in `install.ps1` so upgrades overwrite cleanly without nesting directories, and installs docs/manifests consistently.
- **Playbook & Runtime Recovery Docs (`SKILL.md`, `references/cua-cdp-semantic-v2.md`)**:
  - Documents localized `<input type="file">` queries (`"Chọn tệp|Choose File"`), idle `existing_profile` grant recovery (`browser_prepare` -> `get_browser_state({pid, window_id})`), tab re-listing after `launch_app`, React Portal `effect: "unverifiable"` handling, `dom_event` clicks for hover-revealed controls, and profile-configured Chrome download paths.

## v1.0.0 (2026-12-11)

- **Initial standalone release**, decoupled from native desktop automation (`antigravity-computer-use`).
- **21-tool browser allowlist (`cua-browser-wrapper.mjs`)**: reduces `cua-driver`'s 63 raw tools down to 21 browser-focused tools (`67%` smaller tool list) and trims verbose descriptions.
- **Auto `semantic_v2` & snapshot compactor**: injects `snapshot_format: "semantic_v2"` on snapshot calls, formats refs as `ref|role|name|actions|vis|val`, prunes nameless generic containers and preload CSS/JS/font links, preserves priority metadata (`target_id`, `tab_id`, `tabs`, `continuation`) at the top, and normalizes `page(get_text)` whitespace.
- **Tab-scoped glass border overlay**: pure C# source (`agy-border-overlay.cs`) auto-compiled locally on Windows via `csc.exe` (zero `.exe` in Git); tracks active Chrome tab titles and hides automatically when switching tabs or on errors.
- **Browser-hardened 3-tier safety gate**: blocks dangerous URL schemes (`javascript:`, `vbscript:`, `data:text/html`, `ms-msdt:`, `search-ms:`, `file://` in `browser_navigate`) and hostname-scoped banking/crypto/password-manager domains without breaking benign web searches.
