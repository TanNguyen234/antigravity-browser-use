<div align="center">
  <img src="assets/logo.svg" alt="antigravity-browser-use logo" width="96" height="96" />
  <h1>antigravity-browser-use</h1>
  <p>
    <strong>Real-Chrome CDP Browser Automation Plugin &amp; Token-Compacting MCP Wrapper for <code>cua-driver</code></strong>
  </p>
  <p>
    <a href="README.md"><strong>English</strong></a> ·
    <a href="README.vi.md">Tiếng Việt</a> ·
    <a href="https://github.com/TanNguyen234/antigravity-computer-use">Companion: Computer Use</a>
  </p>
  <p>
    <a href="https://github.com/TanNguyen234/antigravity-browser-use/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/TanNguyen234/antigravity-browser-use/ci.yml?branch=main&label=CI" alt="CI Status" /></a>
    <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue.svg" alt="MIT License" /></a>
    <img src="https://img.shields.io/badge/MCP-stdio-06B6D4.svg" alt="MCP stdio" />
    <img src="https://img.shields.io/badge/tools-63%20%E2%86%92%2021%20browser-6366F1.svg" alt="63 to 21 browser tools" />
    <img src="https://img.shields.io/badge/snapshots-~80%25%20fewer%20tokens-10B981.svg" alt="80 percent fewer tokens" />
    <img src="https://img.shields.io/badge/dependencies-0%20npm-0EA5E9.svg" alt="Zero npm dependencies" />
  </p>
  <p>
    <img src="assets/banner.png" alt="antigravity-browser-use overview banner" width="100%" />
  </p>
</div>

---

Most browser automation tools either spin up a clean sandboxed browser (forcing you to re-login everywhere and triggering bot walls), require a heavy Python stack, or dump raw DOM/accessibility trees that burn thousands of tokens per step.

**`antigravity-browser-use`** connects directly to **your existing, logged-in Google Chrome** via [`cua-driver`](https://github.com/trycua/cua) (`--grant existing-profile`). It shrinks the exposed MCP surface from **63 to 21 browser-only tools (67% reduction)**, auto-injects **`semantic_v2`**, strips nameless generic noise and preload CSS/JS links (~**75–85% smaller snapshot payloads**), paints a **tab-scoped Win32 glass border** that hides the instant you switch Chrome tabs, and enforces a **3-tier `PreToolUse` URL/domain safety gate**—with **zero `.exe` binaries in Git**.

> Need to automate **native Windows desktop apps** (Explorer, Office, Zalo, Calculator, UWP/Win32)? Use the decoupled companion plugin: **[`TanNguyen234/antigravity-computer-use`](https://github.com/TanNguyen234/antigravity-computer-use)**.

---

## How Does It Compare?

| Feature | `antigravity-browser-use` | Playwright MCP | Chrome DevTools MCP | `browser-use` (Python) | Raw `cua-driver` |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Attach to Already-Logged-In Chrome** | Yes (`--grant existing-profile`, Chrome 144+) | Optional / isolated by default | Yes (`--autoConnect`) | Via CDP config | Yes (manual) |
| **Exposed MCP Tools** | **21 focused tools** | 70+ tools | DevTools-heavy | Agent loop / REPL | 63 mixed tools |
| **Fast ~1–3s Read-Only Peek (No CDP Attach)** | **Yes** (`page(get_text)`) | No | No | No | Manual |
| **Auto `semantic_v2` + Noise Pruning** | **Yes** (~75–85% smaller snapshots) | Accessibility tree | DOM / DevTools | DOM state | Raw JSON |
| **Tab-Scoped Visual Focus Border** | **Yes** (hides on tab switch) | No | No | No | No |
| **3-Tier URL & Domain Safety Gate** | **Yes** (`PreToolUse` hook) | No | No | Configurable | No |
| **Runtime Dependencies** | **Node 18+ (0 npm deps)** + `cua-driver` | Node + Playwright browsers | Node + Puppeteer | Python + `uv` + Chromium | `cua-driver` |

---

## 4-Lane Router & Architecture

```mermaid
flowchart TB
    Task["Web Task"] --> Router{"4-Lane Router"}
    Router -- "Static docs / SaaS API" --> L0["Lane 0: search_web / context7 / gmail / gh"]
    Router -- "Visible text/screenshot only" --> L1A["Lane 1A: page(get_text) (~1-3s, skips browser_prepare)"]
    Router -- "Interactive Chrome SPA" --> Gate["PreToolUse / PostToolUse Gate<br/>(URL schemes & banking/crypto domain guard)"]
    Gate --> Wrapper["cua-browser-wrapper.mjs<br/>(21 tools, auto semantic_v2, ~80% compaction)"]
    Wrapper --> CDP["cua-driver mcp --grant existing-profile<br/>(Real Chrome Cookies, 1 Reused Tab)"]
    Wrapper -. "Windows only (tab-scoped)" .-> Overlay["agy-border-overlay.cs<br/>(Hides when switching Chrome tabs)"]
    Router -- "Isolated localhost / fallback" --> L2["Lane 2: Built-in browser Subagent<br/>(Avoid autoplay-video sites)"]
```

---

## 60-Second Quickstart

### Prerequisites
1. **Node.js 18+** (`node --version`)
2. **Google Chrome 144+** (for `existing_profile` `DevToolsActivePort` auto-connect)
3. **`cua-driver`** installed on your machine:
   - **Windows (PowerShell)**:
     ```powershell
     irm https://cua.ai/driver/install.ps1 | iex
     ```
   - **macOS / Linux**:
     ```bash
     /bin/bash -c "$(curl -fsSL https://cua.ai/driver/install.sh)"
     ```

### Option A — Install as an Antigravity Plugin (Recommended)

Run the one-command installer in PowerShell (installs to `~/.gemini/config/plugins/browser-use` and pre-warms the Windows tab-scoped border cache):

```powershell
git clone https://github.com/TanNguyen234/antigravity-browser-use.git
cd antigravity-browser-use
./scripts/install.ps1
```

Then open Antigravity **Customizations → Plugins** and reload/enable **Browser Use (Real Chrome CDP)**.

### Option B — Standalone MCP Server (Claude Code, Cursor, Codex, Windsurf)

Point any MCP client to `scripts/cua-browser-wrapper.mjs`—zero `npm install` required:

```json
{
  "mcpServers": {
    "cua-browser": {
      "command": "node",
      "args": [
        "/ABS/PATH/TO/antigravity-browser-use/scripts/cua-browser-wrapper.mjs",
        "mcp",
        "--grant",
        "existing-profile"
      ],
      "env": {
        "AGY_BORDER_ENABLED": "true",
        "AGY_COMPACT_TOOLS": "true",
        "AGY_SC_MAX_CHARS": "12000",
        "AGY_PAGE_MAX_CHARS": "24000"
      }
    }
  }
}
```

Or add via Claude Code CLI:

```bash
claude mcp add cua-browser -- node /ABS/PATH/TO/antigravity-browser-use/scripts/cua-browser-wrapper.mjs mcp --grant existing-profile
```

---

## How Token Compaction Works

When calling `get_browser_state({target_id, tab_id})`, `cua-browser-wrapper.mjs` automatically:
1. Injects `snapshot_format: "semantic_v2"` if omitted.
2. Places high-value navigation state (`page`, `target_id`, `tab_id`, `tabs`, `snapshot`, `continuation`, `next_call`, `outline`) **first** so page URL/title and pagination tokens are never cut off, while keeping tab-scoped border titles synchronized across SPA route changes.
3. Strips nameless `generic`/`none` containers, code-editor OOPIF syntax tokens (`statictext` with `type`/`pointer` only), duplicate child `statictext` labels matching parent controls, empty offscreen nodes, and preload `<link>` CSS/JS/font noise.
4. Prioritizes `upload` file inputs and `main`-frame interactive controls into compact pipe-delimited lines: `ref|role|name|actions|vis|val|frame`, while dynamically expanding text limits during focused `scope_ref` subtree zooms.
5. Normalizes excessive blank lines and applies head+tail truncation (`AGY_PAGE_MAX_CHARS=24000`) to `page(get_text)` output so end-of-page logs/tracebacks survive.

---

## 3-Tier Security & Trust Model

Every call passes through `scripts/pre-tool-use.mjs` before reaching Chrome:

| Tier | Decision | What It Covers |
| :--- | :--- | :--- |
| **Tier 1** | `deny` *(Permanent)* | Dangerous URL schemes (`javascript:`, `vbscript:`, `data:text/html`, `ms-msdt:`, `search-ms:`, and `file://` in `browser_navigate` and `launch_app.additional_arguments`), password managers (`1Password`, `Bitwarden`, `KeePassXC`, `LastPass`, `Vaultwarden`), and sensitive banking/payment/crypto hostnames (`Vietcombank`, `PayPal`, `Binance`, `MetaMask`, `Phantom`, `Ledger`, etc.). Domain checks inspect URL hostnames—including URLs in `launch_app.additional_arguments`—so benign searches like `"Phantom of the Opera"` or repo/notebook paths are never false-denied. |
| **Tier 2** | `allow` *(Auto)* | Read-only inspection calls: `list_windows`, `get_window_state`, `page`, `get_browser_state`, `start/get/list/end_session`, `health_report`, `check_permissions`. |
| **Tier 3** | `force_ask` *(Once/Chat)* | First mutating browser action (`browser_prepare`, `browser_navigate`, `browser_click`, `browser_type`, `browser_select`, `browser_pointer`, `browser_dialog`, `browser_set_input_files`, `browser_download`) asks once per conversation. Subsequent safe actions in that chat auto-run for 24h while Tier 1 blocks remain enforced. |

### Zero Binaries in Git
`scripts/overlay/agy-border-overlay.cs` ships as plain, auditable C# source. On Windows, `cua-browser-wrapper.mjs` hashes the `.cs` file and compiles it once in the background using the built-in `.NET Framework 4.x` `csc.exe` into `PLUGIN_DATA` or `%TEMP%\agy-border-cache`. On macOS and Linux, the overlay degrades gracefully to a no-op.

---

## Configuration (`mcp_config.json` / Environment Variables)

| Variable | Default | Description |
| :--- | :--- | :--- |
| `AGY_CUA_BIN` | Auto-detected | Override path to `cua-driver` (otherwise checks `PATH` and OS defaults). |
| `AGY_COMPACT_TOOLS` | `true` | Restricts `tools/list` to the 21-tool browser allowlist (`63 → 21`) and trims descriptions. |
| `AGY_SC_MAX_CHARS` | `12000` | Max character budget for compacted `[structuredContent]` snapshots & non-`page` mirrored payloads. |
| `AGY_PAGE_MAX_CHARS` | `24000` | Max character budget for `page(get_text)` output (uses 40% head + 60% tail truncation when exceeded). |
| `AGY_BORDER_ENABLED` | `true` | Enable/disable the tab-scoped Win32 glass border overlay (`false` disables). |
| `AGY_BORDER_COLOR` | `#06B6D4` | Primary gradient border color (hex). |
| `AGY_BORDER_COLOR_END` | `#6366F1` | Secondary gradient border color (hex). |
| `AGY_BORDER_BADGE` | `true` | Show discreet status badge pill (`bottom-right`, `bottom-left`, or `top-right`). |
| `AGY_BORDER_LABEL` | `Antigravity · Chrome` | Badge label text. |
| `AGY_BORDER_IDLE_MS` | `30000` | Auto-hide timeout (ms) after the last tool action. |

---

## Testing & Verification

Zero external dependencies are needed to run the full test suite:

```bash
npm test
# or directly:
node scripts/test-cua-browser-wrapper.mjs
node scripts/test-pre-tool-use.mjs
```

See [SECURITY.md](SECURITY.md), [CONTRIBUTING.md](CONTRIBUTING.md), and [CHANGELOG.md](CHANGELOG.md) for details.

---

## Companion Ecosystem

- **[`antigravity-computer-use`](https://github.com/TanNguyen234/antigravity-computer-use)** — Dedicated Windows desktop GUI plugin (`36` desktop tools, background UIA `element_token` control, `run_steps` / QuickJS `run_script` batching, Vietnamese IME-safe entry, and recursive hotkey safety gate).
- **[`trycua/cua`](https://github.com/trycua/cua)** — The underlying open-source Cua Driver binary powering Chrome CDP and native OS automation.
