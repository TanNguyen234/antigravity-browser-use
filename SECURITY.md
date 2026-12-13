# Security Policy

## Defense-in-Depth Architecture

`antigravity-browser-use` enforces a 3-tier `PreToolUse` / `PostToolUse` hook gate (`scripts/pre-tool-use.mjs`, `scripts/post-tool-use.mjs`, `scripts/grant-store.mjs`) in front of `cua-driver`:

1. **Tier 1 (Permanent Deny — Never Bypassed by Conversation Grants)**:
   - Dangerous URL schemes (`javascript:`, `vbscript:`, `data:text/html`, `ms-msdt:`, `search-ms:`, and `file://` in `browser_navigate` and `launch_app.additional_arguments`).
   - Password managers (`1Password`, `Bitwarden`, `KeePassXC`, `LastPass`, `Dashlane`, `NordPass`, `Proton Pass`, `Vaultwarden`, `Credential Manager`) and privileged OS admin targets (`regedit`, `Task Manager`, `Administrator: PowerShell`).
   - Banking, payment, and crypto wallet domains (`vietcombank`, `techcombank`, `paypal`, `binance`, `okx`, `bybit`, `metamask`, `phantom`, `rabby`, `ledger live`, `trezor`, `exodus`) — checked strictly on URL hostnames and app targets so benign searches (e.g. searching `"Phantom of the Opera"` or `"Binance"` on YouTube) are never false-denied.
2. **Tier 2 (Read-Only Allow)**:
   - Pure read-only inspection calls: `list_windows`, `get_window_state`, `page`, `get_browser_state`, `start_session`, `get_session`, `list_sessions`, `end_session`, `health_report`, `check_permissions`.
3. **Tier 3 (Once-Per-Conversation Grant)**:
   - First mutating browser action (`browser_prepare`, `browser_navigate`, `browser_click`, `browser_type`, `browser_select`, `browser_pointer`, `browser_dialog`, `browser_set_input_files`, `browser_download`, `launch_app`) prompts via `force_ask`. Conversation grants are isolated per `conversationId` and expire after 24 hours.

## Auditable Source Code

- Zero pre-compiled `.exe` binaries are committed to this repository.
- The optional Windows Win32 tab-scoped border overlay ships solely as auditable C# source (`scripts/overlay/agy-border-overlay.cs`) and is compiled locally on Windows using the system's `.NET Framework 4.x` `csc.exe`.

## Reporting a Vulnerability

If you discover a safety-gate bypass or security issue, please open a private GitHub Security Advisory on `TanNguyen234/antigravity-browser-use` or email `tanntd.2005@gmail.com` with reproduction steps.
