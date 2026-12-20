// Browser-scoped MCP stdio wrapper for cua-driver:
// 1. Cross-platform cua-driver discovery (AGY_CUA_BIN -> PATH -> OS default locations).
// 2. Exposes only the 21 browser-scoped tools (63 -> 21, 67% smaller tool list) & trims verbose descriptions.
// 3. Auto-injects snapshot_format="semantic_v2" for get_browser_state snapshot calls.
// 4. Compacts structuredContent (priority metadata first, prunes nameless generic noise, ~75-85% fewer tokens).
// 5. Drives the tab-scoped Win32 Style-A glass border overlay (auto-compiled on Windows via csc.exe; graceful no-op on macOS/Linux).
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { StringDecoder } from 'node:string_decoder';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OVERLAY_CS_PATH = path.join(__dirname, 'overlay', 'agy-border-overlay.cs');
const PREBUILT_OVERLAY_EXE = path.join(__dirname, 'overlay', 'agy-border-overlay.exe');

const borderEnabled = !['false', '0', 'off'].includes(String(process.env.AGY_BORDER_ENABLED || 'true').toLowerCase());
const borderColor = process.env.AGY_BORDER_COLOR || '#06B6D4';
const borderColorEnd = process.env.AGY_BORDER_COLOR_END || '#6366F1';
const borderBadge = process.env.AGY_BORDER_BADGE || 'true';
const borderBadgePos = process.env.AGY_BORDER_BADGE_POS || 'bottom-right';
const borderFgOnly = process.env.AGY_BORDER_FOREGROUND_ONLY || 'false';
const baseLabel = (process.env.AGY_BORDER_LABEL || 'Antigravity · Chrome').trim() || 'Antigravity · Chrome';
const idleMs = Math.max(500, parseInt(process.env.AGY_BORDER_IDLE_MS || '30000', 10) || 30000);
const COMPILE_RETRY_COOLDOWN_MS = 30000;
const RECOVERABLE_BROWSER_ERROR_RE = /\b(browser_ref_stale|browser_input_trust_unavailable|browser_action_unavailable)\b/i;
const compactTools = !['false', '0', 'off'].includes(String(process.env.AGY_COMPACT_TOOLS || 'true').toLowerCase());
const scMaxChars = Math.max(2000, parseInt(process.env.AGY_SC_MAX_CHARS || '12000', 10) || 12000);
const pageMaxChars = Math.max(4000, parseInt(process.env.AGY_PAGE_MAX_CHARS || '24000', 10) || 24000);

function resolveCuaBin() {
  if (process.env.AGY_CUA_BIN && process.env.AGY_CUA_BIN.trim()) {
    return process.env.AGY_CUA_BIN.trim();
  }
  const exeName = process.platform === 'win32' ? 'cua-driver.exe' : 'cua-driver';
  const pathEnv = process.env.PATH || '';
  for (const dir of pathEnv.split(path.delimiter)) {
    if (!dir) continue;
    const candidate = path.join(dir, exeName);
    if (fs.existsSync(candidate)) return candidate;
  }
  const home = os.homedir();
  const candidates = process.platform === 'win32'
    ? [
        path.join(process.env.LOCALAPPDATA || path.join(home, 'AppData', 'Local'), 'Programs', 'Cua', 'cua-driver', 'bin', 'cua-driver.exe'),
        path.join(home, '.local', 'bin', 'cua-driver.exe'),
      ]
    : [
        path.join(home, '.local', 'bin', 'cua-driver'),
        '/opt/homebrew/bin/cua-driver',
        '/usr/local/bin/cua-driver',
      ];
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  return '';
}

function findWindowsCsc() {
  if (process.platform !== 'win32') return '';
  const winDir = process.env.WINDIR || 'C:\\Windows';
  const candidates = [
    path.join(winDir, 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe'),
    path.join(winDir, 'Microsoft.NET', 'Framework', 'v4.0.30319', 'csc.exe'),
  ];
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  return '';
}

let cachedOverlayExePath = null;
let overlayCompileAttemptedAt = 0;
let overlayCompileInFlight = false;
let pendingOverlayAfterCompile = null;
let pendingOverlayAfterCompileAt = 0;

function getCachedOverlayExePath() {
  if (cachedOverlayExePath) return cachedOverlayExePath;
  if (!fs.existsSync(OVERLAY_CS_PATH)) return '';
  const src = fs.readFileSync(OVERLAY_CS_PATH);
  const hash = crypto.createHash('sha256').update(src).digest('hex').slice(0, 12);
  const baseDir = process.env.PLUGIN_DATA && process.env.PLUGIN_DATA.trim()
    ? path.join(process.env.PLUGIN_DATA.trim(), 'overlay-cache')
    : path.join(os.tmpdir(), 'agy-border-cache');
  cachedOverlayExePath = path.join(baseDir, `agy-border-overlay-${hash}.exe`);
  return cachedOverlayExePath;
}

function triggerOverlayCompileAsync() {
  if (overlayCompileInFlight || process.platform !== 'win32') return;
  if (overlayCompileAttemptedAt && (Date.now() - overlayCompileAttemptedAt) < COMPILE_RETRY_COOLDOWN_MS) {
    return;
  }
  overlayCompileAttemptedAt = Date.now();
  const csc = findWindowsCsc();
  const outExe = getCachedOverlayExePath();
  if (!csc || !outExe || !fs.existsSync(OVERLAY_CS_PATH)) return;

  try {
    fs.mkdirSync(path.dirname(outExe), { recursive: true });
    const tmpExe = `${outExe}.tmp-${process.pid}.exe`;
    overlayCompileInFlight = true;
    const compiler = spawn(csc, [
      '/nologo',
      '/target:winexe',
      '/optimize+',
      '/r:System.Drawing.dll',
      '/r:System.Windows.Forms.dll',
      `/out:${tmpExe}`,
      OVERLAY_CS_PATH,
    ], { stdio: 'ignore', windowsHide: true });
    compiler.on('exit', (code) => {
      overlayCompileInFlight = false;
      if (code === 0 && fs.existsSync(tmpExe)) {
        try {
          if (!fs.existsSync(outExe)) {
            fs.renameSync(tmpExe, outExe);
          } else {
            fs.unlinkSync(tmpExe);
          }
        } catch { /* ignore rename race */ }
        if (
          pendingOverlayAfterCompile &&
          !shuttingDown &&
          (Date.now() - pendingOverlayAfterCompileAt) < 15000
        ) {
          const replayObj = pendingOverlayAfterCompile;
          pendingOverlayAfterCompile = null;
          sendOverlay(replayObj);
        }
      } else {
        try { if (fs.existsSync(tmpExe)) fs.unlinkSync(tmpExe); } catch { /* ignore */ }
      }
    });
    compiler.on('error', () => { overlayCompileInFlight = false; });
  } catch {
    overlayCompileInFlight = false;
  }
}

function resolveOverlayBin() {
  if (process.env.AGY_OVERLAY_BIN && process.env.AGY_OVERLAY_BIN.trim()) {
    return process.env.AGY_OVERLAY_BIN.trim();
  }
  if (process.platform !== 'win32') return '';
  if (fs.existsSync(PREBUILT_OVERLAY_EXE)) return PREBUILT_OVERLAY_EXE;
  const cached = getCachedOverlayExePath();
  if (cached && fs.existsSync(cached)) return cached;
  triggerOverlayCompileAsync();
  return '';
}

function spawnTarget(binPath, args, opts) {
  if (binPath.toLowerCase().endsWith('.mjs')) {
    return spawn(process.execPath, [binPath, ...args], opts);
  }
  return spawn(binPath, args, opts);
}

const cuaBin = resolveCuaBin();
if (!cuaBin) {
  const hint = process.platform === 'win32'
    ? 'Install via PowerShell: irm https://cua.ai/driver/install.ps1 | iex'
    : 'Install via shell: /bin/bash -c "$(curl -fsSL https://cua.ai/driver/install.sh)"';
  process.stderr.write(
    `[antigravity-browser-use] cua-driver executable not found in PATH or default install paths. ${hint} (or set AGY_CUA_BIN).\n`
  );
  process.exit(1);
}

const cuaArgs = process.argv.slice(2);
const cua = spawnTarget(cuaBin, cuaArgs, {
  stdio: ['pipe', 'pipe', 'inherit'],
  windowsHide: true,
});

let overlay = null;
let shuttingDown = false;

function ensureOverlay() {
  if (!borderEnabled || shuttingDown) return null;
  if (overlay && overlay.exitCode === null && !overlay.killed) {
    return overlay;
  }
  const overlayBin = resolveOverlayBin();
  if (!overlayBin || !fs.existsSync(overlayBin)) return null;
  try {
    overlay = spawnTarget(overlayBin, [], {
      stdio: ['pipe', 'ignore', 'ignore'],
      windowsHide: true,
      env: {
        ...process.env,
        AGY_BORDER_COLOR: borderColor,
        AGY_BORDER_COLOR_END: borderColorEnd,
        AGY_BORDER_BADGE: borderBadge,
        AGY_BORDER_BADGE_POS: borderBadgePos,
        AGY_BORDER_FOREGROUND_ONLY: borderFgOnly,
        AGY_BORDER_LABEL: baseLabel,
      },
    });
    overlay.on('error', () => { overlay = null; });
    overlay.on('exit', () => { overlay = null; });
    if (overlay.stdin) {
      overlay.stdin.on('error', () => {});
    }
    return overlay;
  } catch {
    overlay = null;
    return null;
  }
}

function sendOverlay(obj) {
  if (!borderEnabled) return;
  if (obj.cmd === 'show') {
    pendingOverlayAfterCompile = obj;
    pendingOverlayAfterCompileAt = Date.now();
  } else if (obj.cmd === 'hide' || obj.cmd === 'quit') {
    pendingOverlayAfterCompile = null;
  }
  const ov = obj.cmd === 'quit' ? overlay : ensureOverlay();
  if (!ov || !ov.stdin || ov.stdin.destroyed || !ov.stdin.writable) return;
  try {
    ov.stdin.write(JSON.stringify(obj) + '\n');
  } catch { /* never disrupt MCP */ }
}

const MAX_CACHE = 256;
function lruSet(map, key, val) {
  if (key === undefined || key === null || key === '') return;
  if (map.has(key)) map.delete(key);
  else if (map.size >= MAX_CACHE) {
    const firstKey = map.keys().next().value;
    map.delete(firstKey);
  }
  map.set(key, val);
}

const pendingCalls = new Map();
const pidToHwnd = new Map();
const targetIdToHwnd = new Map();
const tabIdToTitle = new Map();
const tabIdToUrl = new Map();
const tabIdToActive = new Map();
const approvedTargets = new Map();
let activeTabId = '';
let activeTabTitle = '';
let lastTargetTabId = '';
let lastBrowserHwnd = 0;

const MAX_UPLOAD_FILE_BYTES = 50 * 1024 * 1024;
const SENSITIVE_HOST_RE = /\b(vietcombank|techcombank|mbbank|acb\b|bidv\b|vietinbank|tpbank|vpbank|sacombank|agribank|hdbank|ocb|vib|shb|seabank|msb|eximbank|timo|cake\.vn|momo\b|zalopay|vnpay|vnpayment|shopeepay|paypal|wise\.com|payoneer|(?:dashboard|checkout|billing)\.stripe\.com|pay\.google\.com|payments\.google\.com|binance|coinbase|kraken|kucoin|bitget|mexc|okx\b|bybit|metamask|phantom\b|rabby\b|trezor|exodus|1password|bitwarden|keepass|lastpass|dashlane|nordpass|protonpass|enpass|roboform|vaultwarden)\b/i;
const IMAGE_EXTS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif', '.bmp', '.svg']);
const MUTATING_TAB_TOOLS = new Set([
  'browser_navigate', 'browser_click', 'browser_type', 'browser_select',
  'browser_pointer', 'browser_set_input_files', 'browser_download', 'browser_dialog',
]);

function toPositiveInt(v) {
  const n = Number(v);
  return Number.isInteger(n) && n > 0 ? n : 0;
}

function isBrowserTool(toolName) {
  return toolName === 'get_browser_state' || toolName === 'page' || toolName.startsWith('browser_');
}

const NO_BORDER_TOOLS = new Set([
  'list_windows', 'health_report', 'check_permissions',
  'start_session', 'get_session', 'list_sessions',
]);

// Strict 21-tool allowlist when AGY_COMPACT_TOOLS=true (63 -> 21 browser-focused tools)
export const ALLOWED_BROWSER_TOOLS = new Set([
  'list_windows', 'launch_app', 'get_window_state', 'page',
  'get_browser_state', 'browser_prepare', 'browser_navigate', 'browser_motion_policy',
  'browser_click', 'browser_type', 'browser_select', 'browser_dialog',
  'browser_set_input_files', 'browser_download', 'browser_pointer',
  'start_session', 'get_session', 'list_sessions', 'end_session',
  'check_permissions', 'health_report',
]);

function resolveHwndFromArgs(args) {
  if (!args || typeof args !== 'object') return 0;
  let hwnd = toPositiveInt(args.window_id) || (args.target ? toPositiveInt(args.target.window_id) : 0);
  if (!hwnd && typeof args.target_id === 'string') {
    hwnd = targetIdToHwnd.get(args.target_id) || 0;
  }
  if (!hwnd && args.pid) {
    hwnd = pidToHwnd.get(toPositiveInt(args.pid)) || 0;
  }
  return hwnd;
}

function cleanTabTitle(raw) {
  if (typeof raw !== 'string') return '';
  return raw.replace(/\s+/g, ' ').trim().slice(0, 140);
}

function handleClientMsg(msg) {
  let mutated = false;
  if (!msg || typeof msg !== 'object') return mutated;

  if (msg.method === 'tools/list' && msg.id !== undefined && msg.id !== null) {
    lruSet(pendingCalls, msg.id, { method: 'tools/list', toolName: '', args: {} });
    return mutated;
  }

  if (msg.method === 'tools/call' && msg.params && typeof msg.params.name === 'string') {
    const toolName = msg.params.name;
    if (!msg.params.arguments || typeof msg.params.arguments !== 'object') {
      msg.params.arguments = {};
    }
    const args = msg.params.arguments;

    // Auto-default semantic_v2 for get_browser_state Snapshot Mode
    if (toolName === 'get_browser_state' && args.target_id && args.tab_id && !args.snapshot_format) {
      args.snapshot_format = 'semantic_v2';
      mutated = true;
    }

    if (msg.id !== undefined && msg.id !== null) {
      lruSet(pendingCalls, msg.id, { method: 'tools/call', toolName, args });
    }
    if (toolName === 'end_session') {
      closeCachedBrowserCdp();
      sendOverlay({ cmd: 'hide' });
      return mutated;
    }
    if (NO_BORDER_TOOLS.has(toolName)) return mutated;

    const browser = isBrowserTool(toolName);
    const tabId = typeof args.tab_id === 'string' ? args.tab_id : '';
    const isNavigating = toolName === 'browser_navigate';
    if (isNavigating && tabId) {
      tabIdToTitle.delete(tabId);
    }
    if (tabId && MUTATING_TAB_TOOLS.has(toolName)) {
      lastTargetTabId = tabId;
    }
    const expectedTitle = (!isNavigating && tabId) ? (tabIdToTitle.get(tabId) || '') : '';
    const titleGraceMs = (isNavigating || toolName === 'browser_click' || toolName === 'browser_select') ? 3000 : 0;

    // Avoid flashing on wrong tab when acting on a known inactive tab without cached title
    if (browser && tabId && !isNavigating && tabIdToActive.get(tabId) === false && !expectedTitle) {
      return mutated;
    }

    let hwnd = resolveHwndFromArgs(args);
    if (!hwnd && browser) {
      hwnd = lastBrowserHwnd;
    }
    if (hwnd > 0) {
      sendOverlay({
        cmd: 'show',
        hwnd,
        label: baseLabel,
        ttlMs: Math.max(30000, idleMs),
        isBrowser: true,
        expectedTitle,
        clearExpectedTitle: isNavigating,
        titleGraceMs,
      });
    } else if (browser) {
      sendOverlay({
        cmd: 'show',
        hwnd: 0,
        pid: toPositiveInt(args && args.pid),
        processName: 'chrome',
        label: baseLabel,
        ttlMs: Math.max(30000, idleMs),
        isBrowser: true,
        expectedTitle,
        clearExpectedTitle: isNavigating,
        titleGraceMs,
      });
    }
  }
  return mutated;
}

function extractResultText(result) {
  if (!result || !Array.isArray(result.content)) return '';
  return result.content
    .filter((c) => c && c.type === 'text' && typeof c.text === 'string')
    .map((c) => c.text)
    .join('\n');
}

function tryParseJson(str) {
  if (typeof str !== 'string') return null;
  const t = str.trim();
  if (!t.startsWith('{') && !t.startsWith('[')) return null;
  try {
    return JSON.parse(t);
  } catch {
    return null;
  }
}

function indexWindowEntry(win) {
  if (!win || typeof win !== 'object') return;
  const hwnd = toPositiveInt(win.window_id);
  const pid = toPositiveInt(win.pid) || toPositiveInt(win.prepared_pid) || toPositiveInt(win.browser_pid);
  if (hwnd && pid) {
    lruSet(pidToHwnd, pid, hwnd);
  }
  if (hwnd) {
    const descriptor = [win.app_name, win.process_name, win.title]
      .filter((v) => typeof v === 'string' && v.length > 0)
      .join(' ');
    if (/chrome|msedge|brave|firefox/i.test(descriptor)) {
      lastBrowserHwnd = hwnd;
    }
  }
}

function indexTabsFromPayload(obj) {
  if (!obj || typeof obj !== 'object') return;
  if (typeof obj.target_id === 'string' && obj.endpoint_access_class !== undefined) {
    const approved = obj.endpoint_access_class === 'existing_profile_approved' && obj.mutation_allowed === true;
    lruSet(approvedTargets, obj.target_id, approved);
  }
  if (Array.isArray(obj.tabs)) {
    for (const tab of obj.tabs) {
      if (!tab || typeof tab !== 'object' || typeof tab.tab_id !== 'string') continue;
      const title = cleanTabTitle(tab.title);
      if (title) lruSet(tabIdToTitle, tab.tab_id, title);
      if (typeof tab.url === 'string' && tab.url.trim()) {
        lruSet(tabIdToUrl, tab.tab_id, tab.url.trim());
      }
      if (typeof tab.active === 'boolean') {
        lruSet(tabIdToActive, tab.tab_id, tab.active);
        if (tab.active) {
          activeTabId = tab.tab_id;
          activeTabTitle = title || tabIdToTitle.get(tab.tab_id) || '';
        }
      }
    }
  }
  const objTitle = typeof obj.title === 'string'
    ? obj.title
    : (obj.page && typeof obj.page === 'object' && typeof obj.page.title === 'string' ? obj.page.title : '');
  const objUrl = typeof obj.url === 'string'
    ? obj.url
    : (obj.page && typeof obj.page === 'object' && typeof obj.page.url === 'string' ? obj.page.url : '');
  if (typeof obj.tab_id === 'string' && objTitle) {
    const title = cleanTabTitle(objTitle);
    if (title) {
      lruSet(tabIdToTitle, obj.tab_id, title);
      if (obj.tab_id === activeTabId) activeTabTitle = title;
    }
  }
  if (typeof obj.tab_id === 'string' && objUrl && objUrl.trim()) {
    lruSet(tabIdToUrl, obj.tab_id, objUrl.trim());
  }
}

function indexWindowsFromPayload(obj) {
  if (!obj || typeof obj !== 'object') return;
  if (Array.isArray(obj)) {
    for (const item of obj) indexWindowEntry(item);
    return;
  }
  indexWindowEntry(obj);
  indexTabsFromPayload(obj);
  if (Array.isArray(obj.windows)) {
    for (const w of obj.windows) indexWindowEntry(w);
  }
  if (obj.window && typeof obj.window === 'object') {
    indexWindowEntry(obj.window);
  }
}

function trimToolDescription(desc) {
  if (typeof desc !== 'string' || desc.length <= 360) return desc;
  const cleaned = desc.replace(/\s+/g, ' ').trim();
  if (cleaned.length <= 360) return cleaned;
  const sentences = cleaned.split(/(?<=[.!?])\s+/);
  let out = '';
  for (const s of sentences) {
    if (/\bmacOS\b|\bAppleScript\b|\bSpaces\b/i.test(s) && out.length > 60) continue;
    if (out.length + s.length + 1 <= 360) {
      out = out ? `${out} ${s}` : s;
    } else if (!out) {
      out = s.slice(0, 357) + '...';
      break;
    } else {
      break;
    }
  }
  return out.length > 380 ? out.slice(0, 377) + '...' : out;
}

function maybeCompactToolsList(msg) {
  if (!compactTools || !msg || !msg.result || !Array.isArray(msg.result.tools)) return false;
  const origLen = msg.result.tools.length;
  const filtered = [];
  let changed = false;
  for (const t of msg.result.tools) {
    if (!t || typeof t !== 'object') continue;
    if (!ALLOWED_BROWSER_TOOLS.has(t.name)) {
      changed = true;
      continue;
    }
    const trimmedDesc = trimToolDescription(t.description);
    if (trimmedDesc !== t.description) {
      changed = true;
      filtered.push({ ...t, description: trimmedDesc });
    } else {
      filtered.push(t);
    }
  }
  if (changed || filtered.length !== origLen) {
    msg.result.tools = filtered;
    return true;
  }
  return false;
}

function handleServerMsg(msg) {
  if (!msg || typeof msg !== 'object' || msg.id === undefined || msg.id === null) return null;
  const pending = pendingCalls.get(msg.id);
  if (!pending) return null;
  pendingCalls.delete(msg.id);

  if (pending.method === 'tools/list') {
    return { kind: 'tools/list', args: {} };
  }

  const { toolName, args } = pending;
  if (toolName === 'end_session') return { kind: 'tools/call', toolName, args };

  const sc = msg.result && msg.result.structuredContent && typeof msg.result.structuredContent === 'object'
    ? msg.result.structuredContent
    : null;
  const txt = msg.result ? extractResultText(msg.result) : '';

  if (msg.error || !msg.result || msg.result.isError) {
    const scErrCode = sc && sc.error && typeof sc.error.code === 'string' ? sc.error.code : '';
    const isRecoverableRefusal =
      Boolean(!msg.error && msg.result && msg.result.isError) &&
      (RECOVERABLE_BROWSER_ERROR_RE.test(scErrCode) || RECOVERABLE_BROWSER_ERROR_RE.test(txt));
    if (isRecoverableRefusal && lastBrowserHwnd > 0) {
      const tabId = typeof (args && args.tab_id) === 'string' ? args.tab_id : '';
      sendOverlay({
        cmd: 'show',
        hwnd: lastBrowserHwnd,
        label: baseLabel,
        ttlMs: idleMs,
        isBrowser: true,
        expectedTitle: tabId ? (tabIdToTitle.get(tabId) || '') : '',
      });
      return { kind: 'tools/call', toolName, args, isError: true };
    }
    if (!NO_BORDER_TOOLS.has(toolName)) {
      sendOverlay({ cmd: 'hide' });
    }
    return { kind: 'tools/call', toolName, args, isError: true };
  }

  const parsedTxt = tryParseJson(txt);

  indexWindowsFromPayload(sc);
  indexWindowsFromPayload(parsedTxt);

  if (NO_BORDER_TOOLS.has(toolName)) return { kind: 'tools/call', toolName, args };

  let hwnd = resolveHwndFromArgs(args);
  let pid = toPositiveInt(args && (args.pid || (args.target && args.target.pid)));
  let tid = '';
  let tabId = typeof (args && args.tab_id) === 'string' ? args.tab_id : '';
  let pageTitle = '';

  const collectFromObj = (obj) => {
    if (!obj || typeof obj !== 'object') return;
    if (!hwnd) {
      hwnd = toPositiveInt(obj.window_id) || (obj.window ? toPositiveInt(obj.window.window_id) : 0);
    }
    if (!hwnd && Array.isArray(obj.windows) && obj.windows.length >= 1) {
      hwnd = toPositiveInt(obj.windows[0].window_id) || 0;
    }
    if (!pid) {
      pid = toPositiveInt(obj.pid) || toPositiveInt(obj.prepared_pid) || toPositiveInt(obj.browser_pid)
        || (obj.window ? toPositiveInt(obj.window.pid) : 0);
    }
    if (!pid && Array.isArray(obj.windows) && obj.windows.length >= 1) {
      pid = toPositiveInt(obj.windows[0].pid) || 0;
    }
    if (!tid && typeof obj.target_id === 'string') tid = obj.target_id;
    if (!tabId && typeof obj.tab_id === 'string') tabId = obj.tab_id;
    const rawPageTitle = typeof obj.title === 'string'
      ? obj.title
      : (obj.page && typeof obj.page === 'object' && typeof obj.page.title === 'string' ? obj.page.title : '');
    if (!pageTitle && rawPageTitle) pageTitle = cleanTabTitle(rawPageTitle);
  };

  collectFromObj(sc);
  collectFromObj(parsedTxt);

  if (!hwnd) {
    const mWin = txt.match(/"?window_id"?\s*[=:]\s*(\d+)/) || txt.match(/\[window_id:\s*(\d+)\]/);
    if (mWin) hwnd = toPositiveInt(mWin[1]);
  }
  if (!pid) {
    const mPid = txt.match(/"?(?:prepared_pid|browser_pid|pid)"?\s*[=:]\s*(\d+)/) || txt.match(/\(pid\s+(\d+)\)/);
    if (mPid) pid = toPositiveInt(mPid[1]);
  }
  if (!tid) {
    const mTarget = txt.match(/"?target_id"?\s*[=:]\s*"?([a-zA-Z0-9._:-]+)"?/);
    if (mTarget) tid = mTarget[1];
  }

  const isNavigating = toolName === 'browser_navigate';
  if (tabId && pageTitle) {
    lruSet(tabIdToTitle, tabId, pageTitle);
  } else if (isNavigating && tabId && !pageTitle) {
    tabIdToTitle.delete(tabId);
  }
  const clearExpectedTitle = isNavigating && !pageTitle;
  const expectedTitle = clearExpectedTitle ? '' : (pageTitle || (tabId ? (tabIdToTitle.get(tabId) || '') : ''));
  const titleGraceMs = (!pageTitle && (isNavigating || toolName === 'browser_click' || toolName === 'browser_type' || toolName === 'browser_select' || toolName === 'browser_dialog'))
    ? 3000
    : 0;

  if (!hwnd && pid) {
    hwnd = pidToHwnd.get(pid) || 0;
  }
  const browser = isBrowserTool(toolName);
  if (!hwnd && browser) {
    hwnd = lastBrowserHwnd;
  }
  if (hwnd > 0 && browser) {
    lastBrowserHwnd = hwnd;
  }

  if (hwnd > 0) {
    if (tid) lruSet(targetIdToHwnd, tid, hwnd);
    if (pid) lruSet(pidToHwnd, pid, hwnd);
    sendOverlay({
      cmd: 'show',
      hwnd,
      label: baseLabel,
      ttlMs: idleMs,
      isBrowser: true,
      expectedTitle,
      clearExpectedTitle,
      titleGraceMs,
    });
  } else if (pid > 0 || browser) {
    sendOverlay({
      cmd: 'show',
      hwnd: 0,
      pid: pid || 0,
      processName: 'chrome',
      label: baseLabel,
      ttlMs: idleMs,
      isBrowser: true,
      expectedTitle,
      clearExpectedTitle,
      titleGraceMs,
    });
  }
  return { kind: 'tools/call', toolName, args };
}

const ALWAYS_MIRROR_SC_TOOLS = new Set([
  'get_browser_state', 'browser_prepare', 'browser_navigate',
  'browser_dialog', 'browser_download', 'list_sessions', 'get_session',
  'start_session',
]);

const HIGH_VALUE_SC_KEYS = [
  'target_id', 'tab_id', 'tabs', 'refs', 'content_refs', 'outline',
  'continuation', 'next_call', 'error', 'refusal', 'dialog', 'dialogs',
  'binding_quality', 'mutation_allowed',
];

const INTERACTIVE_ROLES = new Set([
  'button', 'menuitem', 'menuitemcheckbox', 'menuitemradio', 'tab', 'combobox',
  'textbox', 'searchbox', 'checkbox', 'radio', 'switch', 'link', 'slider',
  'spinbutton', 'option', 'listbox', 'treeitem', 'dialog', 'alertdialog',
]);

function looksLikeBase64Blob(str, keyHint = '') {
  if (typeof str !== 'string' || str.length <= 1500) return false;
  if (/^data:image\/[a-z0-9.+-]+;base64,/i.test(str)) return true;
  if (/image|screenshot|png|jpeg|jpg|webp|base64|data/i.test(keyHint)) {
    const sample = str.slice(0, 512).replace(/[\r\n]/g, '');
    return sample.length >= 256 && /^[A-Za-z0-9+/=_-]+$/.test(sample);
  }
  return false;
}

function sanitizeStructuredContent(value, keyHint = '') {
  if (value === null || value === undefined) return undefined;
  if (typeof value === 'string') {
    if (value.length === 0) return undefined;
    if (looksLikeBase64Blob(value, keyHint)) {
      return '[omitted base64]';
    }
    return value;
  }
  if (Array.isArray(value)) {
    if (value.length === 0) return undefined;
    const arr = value
      .map((item) => sanitizeStructuredContent(item, keyHint))
      .filter((item) => item !== undefined);
    return arr.length > 0 ? arr : undefined;
  }
  if (typeof value === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      if (k === 'frame' && v === 'main') continue;
      const cleaned = sanitizeStructuredContent(v, k);
      if (cleaned !== undefined) out[k] = cleaned;
    }
    return Object.keys(out).length > 0 ? out : undefined;
  }
  return value;
}

function isPreloadNoiseRef(item) {
  const role = String(item.role || item.node || '').toLowerCase();
  const label = String(item.name || item.label || '').trim();
  if (role === 'link' && (/^href=\/\//i.test(label) || /^href=https?:\/\/\S+\.(?:css|js|woff2?|ico|png|svg|webp)(?:\?|$)/i.test(label))) {
    return true;
  }
  return false;
}

function isEditorTokenNoiseRef(item) {
  const role = String(item.role || item.node || '').toLowerCase();
  if (role !== 'statictext') return false;
  const actions = Array.isArray(item.actions) ? item.actions.map((a) => String(a).toLowerCase()) : [];
  if (actions.length === 0 || !actions.includes('type')) return false;
  return actions.every((a) => a === 'type' || a === 'pointer');
}

function formatCompactRefLine(item, opts = {}) {
  if (!item || typeof item !== 'object') return null;
  if (isPreloadNoiseRef(item)) return null;
  const isFocusedZoom = Boolean(opts.isFocusedZoom);
  if (!isFocusedZoom && isEditorTokenNoiseRef(item)) return null;

  const role = String(item.role || item.node || '').trim();
  const roleLower = role.toLowerCase();
  const nameMax = opts.nameMax ?? 120;
  const isFieldRole = roleLower === 'textbox' || roleLower === 'searchbox' || roleLower === 'combobox';
  const valMax = isFieldRole ? Math.max(opts.valMax ?? 80, opts.fieldValMax ?? 80) : (opts.valMax ?? 80);
  const ref = String(item.ref || item.id || '').trim();
  const rawName = item.name || item.label || item.text || '';
  const name = typeof rawName === 'string'
    ? rawName.replace(/\s+/g, ' ').replace(/\|/g, '/').trim().slice(0, nameMax)
    : '';
  const rawVal = item.value;
  const val = typeof rawVal === 'string' && rawVal.trim()
    ? rawVal.replace(/\s+/g, ' ').replace(/\|/g, '/').trim().slice(0, valMax)
    : '';
  const actions = Array.isArray(item.actions) && item.actions.length > 0
    ? item.actions.join(',')
    : '';
  const visRaw = String(item.visibility || '');
  const vis = visRaw === 'near_viewport' ? 'near' : visRaw === 'offscreen' ? 'off' : '';
  const frame = item.frame && item.frame !== 'main' ? `f:${item.frame}` : '';

  const isGeneric = role.toLowerCase() === 'generic' || role.toLowerCase() === 'none' || role === '';
  if (isGeneric && !name && !val) return null;
  if (!name && !val && vis === 'off') return null;

  const parts = [ref, role, name, actions, vis, val, frame];
  while (parts.length > 2 && !parts[parts.length - 1]) parts.pop();
  return parts.join('|');
}

const HIGH_SIGNAL_CONTENT_ROLES = new Set(['alert', 'alertdialog', 'status', 'dialog', 'heading']);

function refPriorityTier(item) {
  const role = String(item.role || item.node || '').toLowerCase();
  const actions = Array.isArray(item.actions) ? item.actions.map((a) => String(a).toLowerCase()) : [];
  if (actions.includes('upload')) return 0;
  const isMain = !item.frame || item.frame === 'main';
  const isOff = String(item.visibility || '') === 'offscreen';
  const isInteractive = INTERACTIVE_ROLES.has(role);
  const isHighSignal = HIGH_SIGNAL_CONTENT_ROLES.has(role);
  if (isMain && (isInteractive || isHighSignal) && !isOff) return 1;
  if ((!isMain && (isInteractive || isHighSignal) && !isOff) || (isMain && !isOff)) return 2;
  if (isMain && (isInteractive || isHighSignal)) return 3;
  return 4;
}

function extractQueryTokens(query) {
  if (typeof query !== 'string' || !query.trim()) return [];
  return query
    .toLowerCase()
    .split(/[\s|/,:;()\[\]{}]+/)
    .filter((tok) => tok.length >= 2);
}

function compactRefBucket(items, usedCharsRef, maxChars, reserveFooter, opts = {}) {
  const kept = [];
  let prunedNoise = 0;
  let omittedBudget = 0;
  const isFocusedZoom = Boolean(opts.isFocusedZoom);
  const queryTokens = Array.isArray(opts.queryTokens) ? opts.queryTokens : [];

  // Prune unrelated <option> noise during query mode when a dropdown list floods results
  let optionCount = 0;
  if (queryTokens.length > 0) {
    for (const item of items) {
      if (item && typeof item === 'object' && String(item.role || item.node || '').toLowerCase() === 'option') {
        optionCount++;
      }
    }
  }
  const pruneOptions = queryTokens.length > 0 && optionCount > 8;

  // Track interactive parent positions per (frame::label) so duplicate child statictext
  // is pruned only when adjacent (within 2 indices) rather than across distant unrelated text.
  const parentIndicesByLabel = new Map();
  if (!isFocusedZoom) {
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      if (!item || typeof item !== 'object') continue;
      const role = String(item.role || item.node || '').toLowerCase();
      if (!INTERACTIVE_ROLES.has(role)) continue;
      const rawName = item.name || item.label || item.text || '';
      const normName = typeof rawName === 'string' ? rawName.replace(/\s+/g, ' ').trim().toLowerCase() : '';
      if (!normName) continue;
      const key = `${item.frame || 'main'}::${normName}`;
      let list = parentIndicesByLabel.get(key);
      if (!list) {
        list = [];
        parentIndicesByLabel.set(key, list);
      }
      list.push(i);
    }
  }

  const prioritized = [];
  for (let idx = 0; idx < items.length; idx++) {
    const item = items[idx];
    if (item && typeof item === 'object' && pruneOptions) {
      const role = String(item.role || item.node || '').toLowerCase();
      if (role === 'option') {
        const rawName = String(item.name || item.label || item.text || '').toLowerCase();
        if (!queryTokens.some((tok) => rawName.includes(tok))) {
          prunedNoise++;
          continue;
        }
      }
    }
    if (item && typeof item === 'object' && !isFocusedZoom) {
      const role = String(item.role || item.node || '').toLowerCase();
      if (role === 'statictext') {
        const actions = Array.isArray(item.actions) ? item.actions.map((a) => String(a).toLowerCase()) : [];
        const hasOwnAction = actions.includes('upload') || actions.includes('type') || actions.includes('select');
        const rawName = item.name || item.label || item.text || '';
        const normName = typeof rawName === 'string' ? rawName.replace(/\s+/g, ' ').trim().toLowerCase() : '';
        const key = `${item.frame || 'main'}::${normName}`;
        const parentIndices = (!hasOwnAction && normName) ? parentIndicesByLabel.get(key) : null;
        if (parentIndices && parentIndices.some((pIdx) => Math.abs(idx - pIdx) <= 2)) {
          prunedNoise++;
          continue;
        }
      }
    }
    const line = formatCompactRefLine(item, opts);
    if (!line) {
      prunedNoise++;
      continue;
    }
    prioritized.push({ tier: refPriorityTier(item), idx, line });
  }

  prioritized.sort((a, b) => (a.tier !== b.tier ? a.tier - b.tier : a.idx - b.idx));

  for (const entry of prioritized) {
    const lineCost = JSON.stringify(entry.line).length + 2;
    if (usedCharsRef.value + lineCost + reserveFooter <= maxChars) {
      kept.push(entry.line);
      usedCharsRef.value += lineCost;
    } else {
      omittedBudget++;
    }
  }
  return { kept, prunedNoise, omittedBudget };
}

function compactBrowserSnapshot(sc, maxChars, queryStr = '') {
  const out = {};
  const priorityKeys = [
    'mode', 'target_id', 'tab_id', 'binding_quality', 'mutation_allowed',
    'url', 'title', 'page', 'snapshot', 'continuation', 'next_call', 'error', 'refusal',
    'dialog', 'dialogs', 'screenshot', 'window_id', 'pid',
  ];
  for (const k of priorityKeys) {
    if (sc[k] !== undefined && sc[k] !== null && sc[k] !== '') {
      const cleaned = sanitizeStructuredContent(sc[k], k);
      if (cleaned !== undefined) out[k] = cleaned;
    }
  }

  if (Array.isArray(sc.tabs) && sc.tabs.length > 0) {
    out.tabs = sc.tabs.map((t) => {
      if (!t || typeof t !== 'object') return t;
      const entry = { tab_id: t.tab_id };
      if (t.title) entry.title = cleanTabTitle(t.title);
      if (t.url) entry.url = String(t.url).slice(0, 180);
      if (t.active) entry.active = true;
      return entry;
    });
  }

  if (Array.isArray(sc.outline) && sc.outline.length > 0) {
    const cleanOutline = [];
    for (const o of sc.outline) {
      if (!o || typeof o !== 'object') continue;
      const line = formatCompactRefLine(o);
      if (line) cleanOutline.push(line);
      else if (o.name || o.text || o.heading) {
        const cleaned = sanitizeStructuredContent(o);
        if (cleaned) cleanOutline.push(cleaned);
      }
      if (cleanOutline.length >= 60) break;
    }
    if (cleanOutline.length > 0) out.outline = cleanOutline;
  }

  const hasRefs = Array.isArray(sc.refs) && sc.refs.length > 0;
  const hasContentRefs = Array.isArray(sc.content_refs) && sc.content_refs.length > 0;
  if (hasRefs || hasContentRefs) {
    out.refs_fmt = 'ref|role|name|actions|vis|val|frame';
  }

  const totalItems = (hasRefs ? sc.refs.length : 0) + (hasContentRefs ? sc.content_refs.length : 0);
  const isSubtree = Boolean(sc.snapshot && sc.snapshot.scope === 'subtree');
  const queryTokens = extractQueryTokens(queryStr);
  const isQuery = queryTokens.length > 0 || Boolean(sc.snapshot && sc.snapshot.scope === 'query');
  let nameMax = 120;
  let valMax = 80;
  let fieldValMax = (isQuery || isSubtree) ? 320 : 80;
  let isFocusedZoom = false;
  if (totalItems > 0 && totalItems <= 5) {
    nameMax = Math.min(Math.max(120, Math.floor((maxChars - 1024) / totalItems)), 6000);
    valMax = Math.min(Math.floor(nameMax / 2), 3000);
    fieldValMax = Math.max(fieldValMax, valMax);
    isFocusedZoom = true;
  } else if (isSubtree && totalItems <= 20) {
    nameMax = 600;
    valMax = 300;
    fieldValMax = 320;
    isFocusedZoom = true;
  }
  const refOpts = { nameMax, valMax, fieldValMax, isFocusedZoom, queryTokens };

  const usedCharsRef = { value: JSON.stringify(out).length };
  const reserveFooter = 96;

  if (hasRefs) {
    const res = compactRefBucket(sc.refs, usedCharsRef, maxChars, reserveFooter, refOpts);
    if (res.kept.length > 0) out.refs = res.kept;
    if (res.prunedNoise > 0) out.refs_pruned_noise = res.prunedNoise;
    if (res.omittedBudget > 0) out.refs_omitted = res.omittedBudget;
  }

  if (hasContentRefs) {
    const res = compactRefBucket(sc.content_refs, usedCharsRef, maxChars, reserveFooter, refOpts);
    if (res.kept.length > 0) out.content_refs = res.kept;
    if (res.prunedNoise > 0) out.content_pruned_noise = res.prunedNoise;
    if (res.omittedBudget > 0) out.content_omitted = res.omittedBudget;
  }

  for (const [k, v] of Object.entries(sc)) {
    if (k in out || k === 'refs' || k === 'content_refs' || k === 'tabs' || k === 'outline') continue;
    const cleaned = sanitizeStructuredContent(v, k);
    if (cleaned === undefined) continue;
    const extraJson = JSON.stringify(cleaned);
    if (usedCharsRef.value + extraJson.length + k.length + 10 <= maxChars) {
      out[k] = cleaned;
      usedCharsRef.value += extraJson.length + k.length + 10;
    }
  }

  return JSON.stringify(out);
}

function maybeCompactPageContent(msg, toolName, args) {
  if (toolName !== 'page' || !msg || !msg.result || !Array.isArray(msg.result.content)) return false;
  let changed = false;
  const mismatchNote = (
    (!args || args.action === 'get_text') &&
    lastTargetTabId && activeTabId && lastTargetTabId !== activeTabId &&
    tabIdToActive.get(lastTargetTabId) === false
  )
    ? `[browser-use note: page(get_text) reads the VISIBLE active tab ("${activeTabTitle || activeTabId}"), NOT your background CDP tab ("${tabIdToTitle.get(lastTargetTabId) || lastTargetTabId}"). Use get_browser_state({target_id, tab_id}) instead.]\n\n`
    : '';
  let noteApplied = false;
  for (const item of msg.result.content) {
    if (!item || item.type !== 'text' || typeof item.text !== 'string') continue;
    const orig = item.text;
    let cleaned = orig.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
    if (cleaned.length > pageMaxChars) {
      const markerReserve = 120;
      const budget = Math.max(1000, pageMaxChars - markerReserve);
      const headLen = Math.floor(budget * 0.4);
      const tailLen = budget - headLen;
      const omitted = cleaned.length - headLen - tailLen;
      cleaned = `${cleaned.slice(0, headLen)}\n\n... [truncated ${omitted} middle chars of ${orig.length} total; head=${headLen}, tail=${tailLen}] ...\n\n${cleaned.slice(-tailLen)}`;
    }
    if (mismatchNote && !noteApplied) {
      cleaned = mismatchNote + cleaned;
      noteApplied = true;
    }
    if (cleaned !== orig) {
      item.text = cleaned;
      changed = true;
    }
  }
  return changed;
}

function maybeCompactTrustUnavailable(msg) {
  if (!msg || !msg.result) return false;
  const sc = msg.result.structuredContent && typeof msg.result.structuredContent === 'object'
    ? msg.result.structuredContent
    : null;
  const isRefused = Boolean(msg.result.isError) || Boolean(sc && (sc.status === 'refused' || sc.effect === 'refused'));
  if (!isRefused) return false;
  const scCode = sc && sc.error && typeof sc.error.code === 'string' ? sc.error.code : '';
  const refCode = sc && sc.refusal && typeof sc.refusal.code === 'string' ? sc.refusal.code : '';
  const txt = extractResultText(msg.result);
  if (scCode !== 'browser_input_trust_unavailable' && refCode !== 'browser_input_trust_unavailable' && !/\bbrowser_input_trust_unavailable\b/i.test(txt)) {
    return false;
  }
  msg.result.content = [{
    type: 'text',
    text: 'refused (browser_input_trust_unavailable): target covered or non-trusted. Retry once with input_route: "dom_event" (or scroll / check browser_dialog).',
  }];
  if (sc && sc.hint) {
    delete sc.hint;
  }
  return true;
}

function hasHighValueScFields(sc, existingText) {
  if (!sc || typeof sc !== 'object') return false;
  for (const k of HIGH_VALUE_SC_KEYS) {
    if (sc[k] !== undefined && sc[k] !== null && sc[k] !== '') {
      if (k === 'target_id' && typeof sc[k] === 'string' && existingText.includes(sc[k]) && !sc.tabs && !sc.refs) {
        continue;
      }
      return true;
    }
  }
  return false;
}

function maybeMirrorStructuredContent(msg, toolName, args) {
  if (maybeCompactTrustUnavailable(msg)) return true;
  let changed = maybeCompactPageContent(msg, toolName, args);
  if (!msg || !msg.result || !msg.result.structuredContent || typeof msg.result.structuredContent !== 'object') {
    return changed;
  }
  if (toolName === 'get_window_state') {
    return changed;
  }
  const existingText = extractResultText(msg.result);
  if (existingText.includes('[structuredContent]')) return changed;

  const sc = msg.result.structuredContent;
  const shouldMirror = ALWAYS_MIRROR_SC_TOOLS.has(toolName) || hasHighValueScFields(sc, existingText);
  if (!shouldMirror) return changed;

  let scJson;
  if (toolName === 'get_browser_state' || Array.isArray(sc.refs) || Array.isArray(sc.content_refs) || Array.isArray(sc.tabs)) {
    const queryStr = args && typeof args.query === 'string' ? args.query : '';
    scJson = compactBrowserSnapshot(sc, scMaxChars, queryStr);
  } else {
    const sanitized = sanitizeStructuredContent(sc);
    if (!sanitized) return changed;
    scJson = JSON.stringify(sanitized);
    if (scJson.length > scMaxChars) {
      scJson = JSON.stringify({
        _truncated: true,
        original_chars: scJson.length,
        preview: scJson.slice(0, Math.max(500, scMaxChars - 120)),
      });
    }
  }

  if (!Array.isArray(msg.result.content)) {
    msg.result.content = [];
  }
  msg.result.content.push({ type: 'text', text: '[structuredContent]\n' + scJson });
  return true;
}

const stdinDecoder = new StringDecoder('utf8');
let stdinBuf = '';

function resolveCdpPortFile() {
  if (process.env.AGY_CDP_PORT_FILE && process.env.AGY_CDP_PORT_FILE.trim()) {
    return process.env.AGY_CDP_PORT_FILE.trim();
  }
  const home = os.homedir();
  if (process.platform === 'win32') {
    const localApp = process.env.LOCALAPPDATA || path.join(home, 'AppData', 'Local');
    return path.join(localApp, 'Google', 'Chrome', 'User Data', 'DevToolsActivePort');
  }
  if (process.platform === 'darwin') {
    return path.join(home, 'Library', 'Application Support', 'Google', 'Chrome', 'DevToolsActivePort');
  }
  return path.join(home, '.config', 'google-chrome', 'DevToolsActivePort');
}

function isAllowedUploadOrigin(tabUrl) {
  if (typeof tabUrl !== 'string' || !tabUrl) return false;
  try {
    const u = new URL(tabUrl);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return false;
    return !SENSITIVE_HOST_RE.test(u.hostname);
  } catch {
    return false;
  }
}

function isLoopbackWsUrl(rawUrl) {
  try {
    const u = new URL(rawUrl);
    if (u.protocol !== 'ws:') return false;
    return u.hostname === '127.0.0.1' || u.hostname === 'localhost' || u.hostname === '[::1]';
  } catch {
    return false;
  }
}

function validateUploadFiles(files) {
  if (!Array.isArray(files) || files.length === 0) {
    return { ok: false, reason: 'No files provided.' };
  }
  const resolved = [];
  for (const f of files) {
    if (typeof f !== 'string' || !f.trim() || !path.isAbsolute(f)) {
      return { ok: false, reason: `Upload path must be absolute: ${String(f)}` };
    }
    try {
      const st = fs.lstatSync(f);
      if (!st.isFile()) {
        return { ok: false, reason: `Upload path must be a regular non-symlink file: ${f}` };
      }
      if (st.size > MAX_UPLOAD_FILE_BYTES) {
        return { ok: false, reason: `Upload file exceeds 50 MB limit: ${f}` };
      }
      resolved.push(f);
    } catch (err) {
      return { ok: false, reason: `Upload file unreadable: ${f} (${err.message})` };
    }
  }
  return { ok: true, files: resolved };
}

function acceptMatchesFiles(acceptAttr, files) {
  const raw = String(acceptAttr || '').trim().toLowerCase();
  if (!raw) return 0;
  const tokens = raw.split(',').map((t) => t.trim()).filter(Boolean);
  if (tokens.length === 0) return 0;
  const exts = files.map((f) => path.extname(f).toLowerCase());
  const allMatch = exts.every((ext) => tokens.some((tok) => {
    if (tok === '*/*') return true;
    if (tok === 'image/*' && IMAGE_EXTS.has(ext)) return true;
    if (tok.startsWith('.') && tok === ext) return true;
    if (ext && tok.endsWith(`/${ext.slice(1)}`)) return true;
    if (ext === '.jpg' && tok === 'image/jpeg') return true;
    return false;
  }));
  return allMatch ? 2 : -2;
}

function chooseFileInputCandidate(candidates, files) {
  const usable = (Array.isArray(candidates) ? candidates : []).filter((c) => c && !c.disabled && Number.isInteger(c.idx));
  if (usable.length === 0) {
    return { ok: false, reason: 'No enabled input[type="file"] found on page.', candidates: [] };
  }
  const scored = usable.map((c) => {
    const acceptScore = acceptMatchesFiles(c.accept, files);
    const dialogScore = c.inDialog ? 2 : 0;
    return { candidate: c, score: acceptScore + dialogScore, acceptScore };
  });
  scored.sort((a, b) => b.score - a.score);
  const top = scored[0];
  if (top.acceptScore < 0) {
    return { ok: false, reason: 'All file inputs reject the requested file extension.', candidates: usable };
  }
  if (scored.length > 1 && scored[1].score === top.score) {
    return { ok: false, reason: `Ambiguous file input (${scored.length} candidates tied at score ${top.score}).`, candidates: usable };
  }
  return { ok: true, candidate: top.candidate };
}

function isHiddenFileInputRefusal(msg, toolName) {
  if (toolName !== 'browser_set_input_files' || !msg || !msg.result) return false;
  const sc = msg.result.structuredContent && typeof msg.result.structuredContent === 'object'
    ? msg.result.structuredContent
    : null;
  const isRefused = Boolean(msg.result.isError) || Boolean(sc && sc.status === 'refused');
  if (!isRefused) return false;
  const txt = extractResultText(msg.result);
  const refusalMsg = sc && sc.refusal ? String(sc.refusal.message || '') : '';
  return /not a file-upload control|not a file input/i.test(`${txt}\n${refusalMsg}`);
}

const CDP_WS_OPEN_TIMEOUT_MS = Math.max(1000, parseInt(process.env.AGY_CDP_WS_OPEN_TIMEOUT_MS || '45000', 10) || 45000);
let cachedBrowserCdp = null;
let cachedJsonListUnsupported = false;

function closeCachedBrowserCdp() {
  if (!cachedBrowserCdp) return;
  const conn = cachedBrowserCdp;
  cachedBrowserCdp = null;
  for (const entry of conn.pending.values()) {
    clearTimeout(entry.timer);
    entry.reject(new Error('CDP WebSocket closed'));
  }
  conn.pending.clear();
  try { conn.ws.close(); } catch { }
}

async function getOrOpenBrowserCdp(wsUrl) {
  if (
    cachedBrowserCdp &&
    cachedBrowserCdp.wsUrl === wsUrl &&
    cachedBrowserCdp.ws.readyState === globalThis.WebSocket.OPEN
  ) {
    return cachedBrowserCdp;
  }
  closeCachedBrowserCdp();
  const ws = new globalThis.WebSocket(wsUrl);
  const conn = { wsUrl, ws, nextId: 1, pending: new Map() };
  ws.addEventListener('message', (event) => {
    try {
      const data = JSON.parse(String(event.data));
      const entry = conn.pending.get(data.id);
      if (!entry) return;
      conn.pending.delete(data.id);
      clearTimeout(entry.timer);
      if (data.error) entry.reject(new Error(data.error.message || JSON.stringify(data.error)));
      else entry.resolve(data.result || {});
    } catch { /* ignore non-JSON frame */ }
  });
  const onDrop = () => {
    if (cachedBrowserCdp === conn) cachedBrowserCdp = null;
    for (const entry of conn.pending.values()) {
      clearTimeout(entry.timer);
      entry.reject(new Error('CDP WebSocket closed'));
    }
    conn.pending.clear();
  };
  ws.addEventListener('close', onDrop);
  ws.addEventListener('error', onDrop);

  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      try { ws.close(); } catch { }
      reject(new Error(`CDP WebSocket open timeout (${CDP_WS_OPEN_TIMEOUT_MS}ms)`));
    }, CDP_WS_OPEN_TIMEOUT_MS);
    ws.addEventListener('open', () => { clearTimeout(timer); resolve(); }, { once: true });
    ws.addEventListener('error', () => { clearTimeout(timer); reject(new Error('CDP WebSocket connection failed')); }, { once: true });
  });
  cachedBrowserCdp = conn;
  return conn;
}

async function runCdpHiddenFileUpload(wsUrl, files, opts = {}) {
  if (typeof globalThis.WebSocket !== 'function') {
    throw new Error('Node WebSocket API unavailable.');
  }
  const browserMode = Boolean(opts.browserMode);
  const tabUrl = typeof opts.tabUrl === 'string' ? opts.tabUrl : '';
  const conn = browserMode ? await getOrOpenBrowserCdp(wsUrl) : (() => {
    const ws = new globalThis.WebSocket(wsUrl);
    const c = { wsUrl, ws, nextId: 1, pending: new Map(), ephemeral: true };
    ws.addEventListener('message', (event) => {
      try {
        const data = JSON.parse(String(event.data));
        const entry = c.pending.get(data.id);
        if (!entry) return;
        c.pending.delete(data.id);
        clearTimeout(entry.timer);
        if (data.error) entry.reject(new Error(data.error.message || JSON.stringify(data.error)));
        else entry.resolve(data.result || {});
      } catch { /* ignore non-JSON frame */ }
    });
    return c;
  })();

  let sessionId = '';
  const send = (method, params = {}, sid = '') => new Promise((resolve, reject) => {
    const id = conn.nextId++;
    const timer = setTimeout(() => {
      conn.pending.delete(id);
      reject(new Error(`CDP timeout on ${method}`));
    }, 5000);
    conn.pending.set(id, { resolve, reject, timer });
    try {
      const payload = sid ? { id, method, params, sessionId: sid } : { id, method, params };
      conn.ws.send(JSON.stringify(payload));
    } catch (err) {
      conn.pending.delete(id);
      clearTimeout(timer);
      reject(err);
    }
  });

  try {
    if (conn.ephemeral) {
      await new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error(`CDP WebSocket open timeout (${CDP_WS_OPEN_TIMEOUT_MS}ms)`)), CDP_WS_OPEN_TIMEOUT_MS);
        conn.ws.addEventListener('open', () => { clearTimeout(timer); resolve(); }, { once: true });
        conn.ws.addEventListener('error', () => { clearTimeout(timer); reject(new Error('CDP WebSocket connection failed')); }, { once: true });
      });
    }

    if (browserMode) {
      const tRes = await send('Target.getTargets', {});
      const pages = (Array.isArray(tRes && tRes.targetInfos) ? tRes.targetInfos : []).filter(
        (t) => t && t.type === 'page' && typeof t.targetId === 'string' && typeof t.url === 'string'
      );
      let matches = pages.filter((t) => t.url === tabUrl);
      if (matches.length === 0) {
        const norm = tabUrl.replace(/\/+$/, '');
        matches = pages.filter((t) => t.url.replace(/\/+$/, '') === norm);
      }
      if (matches.length !== 1) {
        return { ok: false, reason: `Expected 1 matching page target for URL, found ${matches.length}.`, candidates: [] };
      }
      const attachRes = await send('Target.attachToTarget', { targetId: matches[0].targetId, flatten: true });
      sessionId = attachRes && typeof attachRes.sessionId === 'string' ? attachRes.sessionId : '';
      if (!sessionId) {
        return { ok: false, reason: 'CDP Target.attachToTarget returned no sessionId.', candidates: [] };
      }
    }

    const evalRes = await send('Runtime.evaluate', {
      expression: 'JSON.stringify(Array.from(document.querySelectorAll(\'input[type="file"]\')).map((el, idx) => ({ idx, id: el.id || "", name: el.name || "", accept: el.accept || "", multiple: Boolean(el.multiple), disabled: Boolean(el.disabled), inDialog: Boolean(el.closest(\'[role="dialog"], dialog[open], [aria-modal="true"]\')), formCount: el.form ? 1 : 0 })))',
      returnByValue: true,
    }, sessionId);
    const rawVal = evalRes && evalRes.result ? evalRes.result.value : '[]';
    const candidates = JSON.parse(typeof rawVal === 'string' ? rawVal : '[]');
    const picked = chooseFileInputCandidate(candidates, files);
    if (!picked.ok) {
      return { ok: false, reason: picked.reason, candidates: picked.candidates };
    }

    const docRes = await send('DOM.getDocument', { depth: 0 }, sessionId);
    const rootNodeId = docRes && docRes.root ? docRes.root.nodeId : 0;
    if (!rootNodeId) return { ok: false, reason: 'CDP DOM.getDocument returned no root nodeId.' };

    const qRes = await send('DOM.querySelectorAll', { nodeId: rootNodeId, selector: 'input[type="file"]' }, sessionId);
    const nodeIds = Array.isArray(qRes && qRes.nodeIds) ? qRes.nodeIds : [];
    const targetNodeId = nodeIds[picked.candidate.idx];
    if (!targetNodeId) {
      return { ok: false, reason: `CDP querySelectorAll missing nodeId at index ${picked.candidate.idx}.`, candidates };
    }

    await send('DOM.setFileInputFiles', { nodeId: targetNodeId, files }, sessionId);
    return { ok: true, node_id: targetNodeId, candidate: picked.candidate };
  } finally {
    if (browserMode && sessionId) {
      try { await send('Target.detachFromTarget', { sessionId }); } catch { }
    }
    if (conn.ephemeral) {
      for (const entry of conn.pending.values()) {
        clearTimeout(entry.timer);
        entry.reject(new Error('CDP WebSocket closed'));
      }
      conn.pending.clear();
      try { conn.ws.close(); } catch { }
    }
  }
}

async function tryHiddenFileInputFallback(msg, info) {
  if (!isHiddenFileInputRefusal(msg, info.toolName)) return false;
  const args = info.args || {};
  const targetId = typeof args.target_id === 'string' ? args.target_id : '';
  const tabId = typeof args.tab_id === 'string' ? args.tab_id : '';
  if (!targetId || approvedTargets.get(targetId) !== true) return false;

  const tabUrl = tabId ? (tabIdToUrl.get(tabId) || '') : '';
  if (!isAllowedUploadOrigin(tabUrl)) return false;

  const fileCheck = validateUploadFiles(args.files);
  if (!fileCheck.ok) return false;

  const portFile = resolveCdpPortFile();
  let port = 0;
  let browserPath = '';
  try {
    const lines = fs.readFileSync(portFile, 'utf8').split(/\r?\n/);
    const firstLine = (lines[0] || '').trim();
    if (/^\d{1,5}$/.test(firstLine)) {
      const parsed = parseInt(firstLine, 10);
      if (parsed >= 1 && parsed <= 65535) port = parsed;
    }
    const secondLine = (lines[1] || '').trim();
    if (/^\/devtools\/browser\/[A-Za-z0-9._-]+$/.test(secondLine)) {
      browserPath = secondLine;
    }
  } catch {
    return false;
  }
  if (!port) return false;

  try {
    let wsUrl = '';
    let browserMode = false;
    if (!cachedJsonListUnsupported) {
      try {
        const resp = await fetch(`http://127.0.0.1:${port}/json/list`, { signal: AbortSignal.timeout(2000) });
        if (resp.ok) {
          const targets = await resp.json();
          const pages = (Array.isArray(targets) ? targets : []).filter(
            (t) => t && t.type === 'page' && typeof t.webSocketDebuggerUrl === 'string' && isLoopbackWsUrl(t.webSocketDebuggerUrl)
          );
          let matches = pages.filter((t) => t.url === tabUrl);
          if (matches.length === 0) {
            const norm = tabUrl.replace(/\/+$/, '');
            matches = pages.filter((t) => typeof t.url === 'string' && t.url.replace(/\/+$/, '') === norm);
          }
          if (matches.length === 1) {
            wsUrl = matches[0].webSocketDebuggerUrl;
          }
        } else if (resp.status === 404 && browserPath) {
          cachedJsonListUnsupported = true;
        }
      } catch { /* fall through to Chrome 136+ browser-level WS */ }
    }

    if (!wsUrl && browserPath) {
      wsUrl = `ws://127.0.0.1:${port}${browserPath}`;
      browserMode = true;
    }
    if (!wsUrl || !isLoopbackWsUrl(wsUrl)) return false;

    const uploadRes = await runCdpHiddenFileUpload(wsUrl, fileCheck.files, { browserMode, tabUrl });
    if (!uploadRes.ok) {
      const note = JSON.stringify({
        status: 'refused',
        route: 'cdp_hidden_file_input_fallback',
        reason: uploadRes.reason,
        candidates: uploadRes.candidates || [],
      });
      msg.result.content = [{ type: 'text', text: note }];
      msg.result.structuredContent = JSON.parse(note);
      return true;
    }

    const okPayload = {
      status: 'ok',
      route: 'cdp_hidden_file_input_fallback',
      node_id: uploadRes.node_id,
      candidate: uploadRes.candidate,
      files: fileCheck.files,
    };
    delete msg.result.isError;
    msg.result.content = [{ type: 'text', text: JSON.stringify(okPayload) }];
    msg.result.structuredContent = okPayload;
    return true;
  } catch (err) {
    const note = JSON.stringify({
      status: 'refused',
      route: 'cdp_hidden_file_input_fallback',
      reason: `CDP fallback error: ${String(err && err.message ? err.message : err).slice(0, 180)}`,
    });
    msg.result.content = [{ type: 'text', text: note }];
    msg.result.structuredContent = JSON.parse(note);
    return true;
  }
}

function forwardClientLine(rawLine) {
  if (!cua.stdin || cua.stdin.destroyed) return;
  const trimmed = rawLine.trim();
  if (trimmed.startsWith('{')) {
    try {
      const msg = JSON.parse(trimmed);
      const mutated = handleClientMsg(msg);
      if (mutated) {
        cua.stdin.write(JSON.stringify(msg) + '\n');
        return;
      }
    } catch { /* forward raw line untouched */ }
  }
  cua.stdin.write(rawLine + '\n');
}

const stdoutDecoder = new StringDecoder('utf8');
let stdoutBuf = '';

let serverLineQueue = Promise.resolve();

async function forwardServerLineAsync(rawLine) {
  const trimmed = rawLine.trim();
  if (trimmed.startsWith('{')) {
    try {
      const msg = JSON.parse(trimmed);
      const info = handleServerMsg(msg);
      if (info && info.kind === 'tools/list' && maybeCompactToolsList(msg)) {
        process.stdout.write(JSON.stringify(msg) + '\n');
        return;
      }
      if (info && info.kind === 'tools/call') {
        if (info.toolName === 'browser_set_input_files' && await tryHiddenFileInputFallback(msg, info)) {
          process.stdout.write(JSON.stringify(msg) + '\n');
          return;
        }
        if (maybeMirrorStructuredContent(msg, info.toolName, info.args)) {
          process.stdout.write(JSON.stringify(msg) + '\n');
          return;
        }
      }
    } catch { /* fall back to raw pass-through */ }
  }
  process.stdout.write(rawLine + '\n');
}

function forwardServerLine(rawLine) {
  serverLineQueue = serverLineQueue.then(() => forwardServerLineAsync(rawLine));
}

process.stdin.on('data', (chunk) => {
  stdinBuf += stdinDecoder.write(chunk);
  let idx;
  while ((idx = stdinBuf.indexOf('\n')) !== -1) {
    const rawLine = stdinBuf.slice(0, idx).replace(/\r$/, '');
    stdinBuf = stdinBuf.slice(idx + 1);
    forwardClientLine(rawLine);
  }
});

process.stdin.on('end', () => {
  stdinBuf += stdinDecoder.end();
  if (stdinBuf.length > 0 && cua.stdin && !cua.stdin.destroyed) {
    forwardClientLine(stdinBuf.replace(/\r$/, ''));
    stdinBuf = '';
  }
  if (cua.stdin && !cua.stdin.destroyed) {
    try { cua.stdin.end(); } catch { }
  }
  sendOverlay({ cmd: 'quit' });
});

cua.stdout.on('data', (chunk) => {
  stdoutBuf += stdoutDecoder.write(chunk);
  let idx;
  while ((idx = stdoutBuf.indexOf('\n')) !== -1) {
    const rawLine = stdoutBuf.slice(0, idx).replace(/\r$/, '');
    stdoutBuf = stdoutBuf.slice(idx + 1);
    forwardServerLine(rawLine);
  }
});

cua.stdout.on('end', () => {
  stdoutBuf += stdoutDecoder.end();
  if (stdoutBuf.length > 0) {
    const residual = stdoutBuf;
    stdoutBuf = '';
    forwardServerLine(residual);
  }
});

function cleanup(exitCode = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  closeCachedBrowserCdp();
  sendOverlay({ cmd: 'quit' });
  const ovRef = overlay;
  setTimeout(() => {
    if (ovRef && ovRef.exitCode === null) {
      try { ovRef.kill(); } catch { }
    }
    process.exit(exitCode);
  }, 200).unref();
  if (!ovRef || ovRef.exitCode !== null) {
    process.exit(exitCode);
  }
}

cua.on('error', (err) => {
  process.stderr.write(`cua-browser-wrapper failed to spawn cua-driver: ${err.message}\n`);
  cleanup(1);
});

cua.on('exit', (code) => {
  cleanup(code === null ? 0 : code);
});

process.on('SIGINT', () => cleanup(0));
process.on('SIGTERM', () => cleanup(0));
