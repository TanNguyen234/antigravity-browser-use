# Changelog

## v1.0.0 (2026-12-11)

- **Initial standalone release**, decoupled from native desktop automation (`antigravity-computer-use`).
- **21-tool browser allowlist (`cua-browser-wrapper.mjs`)**: reduces `cua-driver`'s 63 raw tools down to 21 browser-focused tools (`67%` smaller tool list) and trims verbose descriptions.
- **Auto `semantic_v2` & snapshot compactor**: injects `snapshot_format: "semantic_v2"` on snapshot calls, formats refs as `ref|role|name|actions|vis|val`, prunes nameless generic containers and preload CSS/JS/font links, preserves priority metadata (`target_id`, `tab_id`, `tabs`, `continuation`) at the top, and normalizes `page(get_text)` whitespace.
- **Tab-scoped glass border overlay**: pure C# source (`agy-border-overlay.cs`) auto-compiled locally on Windows via `csc.exe` (zero `.exe` in Git); tracks active Chrome tab titles and hides automatically when switching tabs or on errors.
- **Browser-hardened 3-tier safety gate**: blocks dangerous URL schemes (`javascript:`, `vbscript:`, `data:text/html`, `ms-msdt:`, `search-ms:`, `file://` in `browser_navigate`) and hostname-scoped banking/crypto/password-manager domains without breaking benign web searches.
