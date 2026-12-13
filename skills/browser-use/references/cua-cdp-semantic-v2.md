# `cua-driver 0.70+` External Chrome & CDP Playbook (`semantic_v2`)

Choose **Section 0 (Fast Read-Only Peek)** when you only need visible text/screenshot, or **Section 1 (Interactive CDP)** for DOM clicks, typing, background scrolling, and hidden tabs.

## 0. Fast Read-Only Peek (~1–4s, Skip `browser_prepare`)
When no DOM interaction or `browser_pointer` scroll is required (avoids CDP attach overhead):
1. `list_windows({app: "chrome"})` -> record the main Chrome `(pid, window_id)` (never use a transient `launch_app` child PID).
2. Open a fresh tab if needed: `launch_app({path: "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe", additional_arguments: ["https://example.com"]})`.
3. Read visible text via `page({action: "get_text", pid: <main_pid>, window_id: <window_id>})` (~1s) or capture viewport via `get_window_state({pid: <main_pid>, window_id: <window_id>, include_accessibility_tree: false, include_screenshot: true})` (~1s).

## 1. Primary Default: Interactive CDP (`existing_profile`)
Requires `--grant existing-profile` in `browser-use/mcp_config.json` and Chrome 144+ (`DevToolsActivePort` auto-connect).
1. **Locate Chrome window & establish one dedicated tab**:
   - `list_windows({app: "chrome"})` -> capture the main `chrome.exe` `(pid, window_id)`.
   - Only if you need a fresh tab without overwriting the user's active tab: call `launch_app({path: "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe", additional_arguments: ["https://example.com"], session: "web-1"})` **once** (note: `chrome.exe <url>` briefly brings Chrome foreground and spawns a short-lived PID; always keep the main `pid` from `list_windows`). For all subsequent URLs in the task, navigate silently in background with `browser_navigate({target_id, tab_id, url, session: "web-1"})` on that dedicated tab instead of re-launching `chrome.exe`!
2. **Prepare directly on a new `session`, then bind once**:
   - Call `browser_prepare({pid: <main_pid>, window_id: <window_id>, session: "web-1", strategy: {kind: "existing_profile"}})` **first** before `get_browser_state` (detects existing endpoints without side effects). Approve Chrome's prompt if shown.
   - Run `get_browser_state({pid: <main_pid>, window_id: <window_id>, session: "web-1"})` once -> `cua-browser-wrapper.mjs` mirrors compact `target_id` and `tabs` (`tab_id`, `url`, `title`, `active`) into `[structuredContent]`, and caches each tab's title (including `sc.page.title`) so the Style-A border hides whenever the user views another tab. Verify `binding_quality == "exact"` and `mutation_allowed == true`.
   - **Tab Re-Listing After `launch_app`**: Never call `get_browser_state({target_id, session})` without `tab_id` (`cua-driver` refuses with `requires an exact tab_id`); always re-run `get_browser_state({pid: <main_pid>, window_id: <window_id>, session: "web-1"})` to discover a newly opened `tab_id`.
   - If idle for >45s (e.g., after a timer) and a mutating call fails with `browser_consent_required: no live existing-profile grant remains`, immediately run `browser_prepare(existing_profile)` -> `get_browser_state({pid, window_id, session})` to refresh the driver grant. Only ask the user to reload `browser-use` if `browser_prepare` itself refuses. Never edit Chrome profile files or force-restart personal Chrome.

## 2. Isolated Profile Fallback (`isolated_new` / `isolated_named`)
Use only when a clean throwaway browser is explicitly desired:
- `browser_prepare({session: "web-iso", allow_launch: true, profile: {mode: "isolated_new"}})` (or `mode: "isolated_named", name: "my-site"`).
- Call `list_windows({pid: <prepared_pid>, session: "web-iso"})` and bind with `get_browser_state`.

## 3. Snapshot Narrowly (`semantic_v2`) & Mutate
1. **Snapshot** (`cua-browser-wrapper.mjs` auto-injects `snapshot_format: "semantic_v2"` if omitted, strips nameless generic noise, OOPIF editor `type,pointer` tokens, duplicate child `statictext` labels, and preload CSS/JS links; prioritizes `upload` & `main`-frame interactive controls; formats refs as `ref|role|name|actions|vis|val|frame`; expands long text on focused `scope_ref` zooms; always puts `page`/`target_id`/`tab_id`/`tabs`/`snapshot`/`continuation`/`outline` before `refs`):
   - `get_browser_state({target_id, tab_id, session: "web-1", query: "Sign in|Email", include_screenshot: false})`
   - Narrow large pages with `query` or `scope_ref: "<ref>"` (from `refs` or `content_refs`). Remember localized Chrome UI labels when querying file inputs (e.g., `"Chọn tệp|Choose File"`).
   - `page({action: "get_text", pid, window_id})` uses `AGY_PAGE_MAX_CHARS` (default `24000`) and head+tail truncation (40% head + 60% tail) so bottom logs/tracebacks remain visible.
   - Check `snapshot.complete`; if truncated and needed, pass `continuation: "<opaque-token>"` (single-use; invalidated by any newer snapshot).
   - Enable `include_screenshot: true` only when visual verification is required.
2. **Typed mutations**:
   - **Navigate**: `browser_navigate({target_id, tab_id, url, session: "web-1"})` (`http:`, `https:`, `about:` only — invalidates all refs!).
   - **Click**: `browser_click({target_id, tab_id, ref: "p3:7", input_route: "trusted", session: "web-1"})`.
     - Always prefer parent `button`/`menuitem`/`tab` refs over inner `statictext` refs (`covered` refusal).
     - `trusted` scrolls into view and hit-tests center; refuses with `browser_input_trust_unavailable` (`hit_test: "outside_viewport"` or `"covered"`) instead of clicking an overlay.
     - Use `input_route: "dom_event"` (ref required) only for explicit synthetic DOM clicks on background/covered/hover-revealed controls, then re-snapshot to verify.
     - React Portals (dropdown menus) and JS-triggered downloads commonly return `effect: "unverifiable"` even when successful — verify via re-snapshot or disk check rather than assuming failure.
   - **Type**: `browser_type({target_id, tab_id, ref: "p4:2", text: "hello", mode: "insert_text", replace: true, session: "web-1"})`.
     - `replace: true` selects existing text first (`text: ""`, `replace: true` clears cleanly while firing `beforeinput`/`input`). Append `\n` to press Enter on single-line inputs; use `mode: "keystrokes"` only when per-key events are required.
   - **Native `<select>`**: `browser_select({target_id, tab_id, ref: "p4:5", label: "Vietnam", session: "web-1"})` (pass exactly one of `label` or `value`; dispatches synthetic `input`/`change`, so verify acceptance).
   - **Pointer**: `browser_pointer({target_id, tab_id, session: "web-1", action: "hover"|"right_click"|"double_click"|"scroll"|"drag", ref, delta_y?, destination_ref?})` (`session` is required).
   - **File upload**: `browser_set_input_files({target_id, tab_id, ref, files: ["C:\\abs\\path.png"], session: "web-1"})` (1–32 regular non-symlink files; bypasses native picker; wrapper surfaces `upload` refs at priority Tier 0 even if localized as `"Chọn tệp"`).
   - **Download**: `browser_download({target_id, tab_id, ref, destination_root: "C:\\Users\\...", session: "web-1"})` (requires `session` + existing canonical directory + host approval; never returns URL/filename/path). Note: when a download is triggered via a JS `menuitem` click instead of `browser_download`, Chrome writes to the profile's configured download folder (not necessarily `%USERPROFILE%\Downloads`) — inspect Chrome Preferences or check custom download directories if needed.
   - **JS Dialogs**: `browser_dialog({target_id, tab_id, action: "inspect"|"accept"|"dismiss", dialog_id?, prompt_text?, session: "web-1"})`.
3. **Verify & Cleanup**:
   - Re-snapshot with `get_browser_state` (`semantic_v2`) to confirm postconditions.
   - Call `end_session({session: "web-1"})` when finished (leaves personal Chrome open; stops isolated processes).

## 4. Coordinate Scaling (Only When No Ref Exists)
When grounding a coordinate click from a `get_browser_state(..., include_screenshot: true)` PNG:
- `css_x = png_x * screenshot.pixel_to_css_scale_x`, `css_y = png_y * screenshot.pixel_to_css_scale_y` (never assume scale `1`).

## 5. Recovery Table
| Error / Refusal | Cause | Recovery |
| :--- | :--- | :--- |
| `browser_ref_stale` | Navigation or newer snapshot invalidated ref | Re-snapshot with `get_browser_state` (`semantic_v2`) and use fresh `p<snap>:<idx>`. |
| `browser_action_unavailable` | Used `content_ref` or ref missing required action | Pick a ref whose `actions` array includes the target capability. |
| `browser_input_trust_unavailable` (`covered` / `outside_viewport`) | Overlay blocking point or off-screen | Re-snapshot (check for modals/sticky headers), scroll container, or use `input_route: "dom_event"`. |
| `browser_binding_ambiguous` | Window moved/restarted/ambiguous | Re-run `list_windows({app: "chrome"})` and re-bind `get_browser_state({pid, window_id})`. |
| `authorization_host_failed` (`requires an exact tab_id`) | Called `get_browser_state({target_id})` without `tab_id` after opening/changing tabs | Re-call `get_browser_state({pid, window_id, session})` to list and bind active `tabs`. |
| `browser_consent_required` | Idle driver grant timeout (>45s wait), missing `--grant existing-profile`, or user declined | Call `browser_prepare(existing_profile)` then `get_browser_state({pid, window_id})` once; only ask user to reload `browser-use` / approve Chrome (or offer Lane 2) if `browser_prepare` refuses. |
