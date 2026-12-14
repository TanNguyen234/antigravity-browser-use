// PreToolUse Safety Gatekeeper for Browser-Use (Real Chrome CDP Cua Driver) Plugin
import fs from 'node:fs';
import {
  classifyExecution,
  extractBrowserUseCall,
  extractConversationId,
  hasActiveGrant,
  isPlainObject,
} from './grant-store.mjs';

function writeDecision(decision, reason = '') {
  const res = reason ? { decision, reason } : { decision };
  process.stdout.write(JSON.stringify(res));
  process.exit(0);
}

function getDangerousUrlMatch(node, effectiveTool, argsJson, unparseableStringArgs = false) {
  const urlValues = [];
  const launchArgValues = [];
  function walk(cur) {
    if (cur === null || cur === undefined) return;
    if (Array.isArray(cur)) {
      for (const item of cur) walk(item);
      return;
    }
    if (isPlainObject(cur)) {
      for (const [p, val] of Object.entries(cur)) {
        const lp = p.toLowerCase();
        if (lp === 'url' || lp === 'urls') {
          if (typeof val === 'string') urlValues.push(val);
          else if (Array.isArray(val)) {
            for (const u of val) {
              if (u !== null && u !== undefined) urlValues.push(String(u));
            }
          }
        } else if (lp === 'additional_arguments') {
          if (typeof val === 'string') launchArgValues.push(val);
          else if (Array.isArray(val)) {
            for (const a of val) {
              if (a !== null && a !== undefined) launchArgValues.push(String(a));
            }
          }
        } else {
          walk(val);
        }
      }
    }
  }
  walk(node);

  const toolLower = effectiveTool.toLowerCase();
  const isBrowserNav = toolLower === 'browser_navigate';
  for (const u of urlValues) {
    const trimmed = u.trim();
    const m = trimmed.match(/^(javascript|vbscript|ms-msdt|search-ms):/i);
    if (m) return `${m[1].toLowerCase()}:`;
    if (/^data:text\/html/i.test(trimmed)) return 'data:text/html';
    if (isBrowserNav && /^file:/i.test(trimmed)) return 'file:// in browser_navigate';
  }
  for (const arg of launchArgValues) {
    const m = arg.trim().match(/(?:^|[\s=/])(javascript|vbscript|ms-msdt|search-ms):/i);
    if (m) return `${m[1].toLowerCase()}:`;
    if (/(?:^|[\s=/])data:text\/html/i.test(arg.trim())) return 'data:text/html';
  }
  if (toolLower === 'launch_app') {
    for (const arg of launchArgValues) {
      const trimmed = arg.trim();
      const unflagged = trimmed.replace(/^--?[a-z0-9_-]+=/i, '');
      if (/^file:/i.test(trimmed) || /^file:/i.test(unflagged)) {
        return 'file:// in launch_app';
      }
    }
  }

  const allowStructuredRawFallback =
    unparseableStringArgs || (!isPlainObject(node) && !Array.isArray(node));
  if (allowStructuredRawFallback) {
    const rawMatch = argsJson.match(/(javascript:|vbscript:|data:text\/html|ms-msdt:|search-ms:)/i);
    if (rawMatch) return rawMatch[1].toLowerCase();
  }
  return null;
}

// Password managers & privileged system targets (always blocked)
const STRICT_GLOBAL_SENSITIVE_PATTERNS = [
  /\b(1password|bitwarden|keepass(?:xc)?|lastpass|dashlane|nordpass|proton\s*pass|protonpass|enpass|roboform|vaultwarden|credential\s*manager)\b/i,
  /\b(user\s*account\s*control|regedit|registry\s*editor|secpol\.msc|gpedit\.msc|windows\s*security|windows\s*defender|task\s*manager|run\s*as\s*administrator)\b/i,
  /administrator:\s*(command\s*prompt|windows\s*powershell|cmd|powershell)/i,
];

// Explicit public market data / official testnet / dev-doc hostnames that should not be falsely blocked
const BENIGN_PUBLIC_DATA_HOST_RE = /^(?:data|data-stream|testnet|developers)\.binance\.(?:vision|com)$/i;

// Banking / payment / crypto wallet domains (hostname-scoped so benign searches are not false-denied)
const TARGET_SCOPED_SENSITIVE_PATTERNS = [
  /\b(vietcombank|vcb\s*digibank|techcombank|mbbank|mb\s*bank|acb\b|bidv\b|vietinbank|tpbank|vpbank|sacombank|agribank|hdbank|ocb|vib|shb|seabank|msb|eximbank|timo|cake\.vn|momo\b|zalopay|vnpay|vnpayment|shopeepay|paypal|wise\.com|payoneer|(?:dashboard|checkout|billing)\.stripe\.com|\bstripe\s*dashboard\b|pay\.google\.com|payments\.google\.com|binance|coinbase|kraken|kucoin|bitget|mexc|okx\b|bybit|metamask|phantom\b|rabby\b|ledger\s*live|trezor|exodus)\b/i,
];

const TARGET_FIELD_KEYS = new Set([
  'app', 'window', 'path', 'aumid', 'bundle_id', 'process', 'process_name',
  'additional_arguments',
]);

function extractTargetSurfaceText(node, effectiveTool, fallbackRaw) {
  if (!isPlainObject(node) && !Array.isArray(node)) return fallbackRaw;
  const parts = [];
  function pushUrlHost(raw) {
    if (typeof raw !== 'string') return;
    const t = raw.trim();
    if (!t) return;
    try {
      const u = new URL(t);
      if (u.hostname) {
        if (!BENIGN_PUBLIC_DATA_HOST_RE.test(u.hostname)) parts.push(u.hostname);
      } else parts.push(t);
    } catch {
      parts.push(t);
    }
  }
  function pushTargetArg(raw) {
    if (typeof raw !== 'string') return;
    const t = raw.trim();
    if (!t) return;
    if (/^https?:\/\//i.test(t)) {
      pushUrlHost(t);
      return;
    }
    const flagUrl = t.match(/^--?[a-z0-9_-]+=(https?:\/\/\S+)$/i);
    if (flagUrl) {
      pushUrlHost(flagUrl[1]);
      return;
    }
    parts.push(t);
  }
  function walk(cur, currentTool) {
    if (cur === null || cur === undefined) return;
    if (Array.isArray(cur)) {
      for (const item of cur) walk(item, currentTool);
      return;
    }
    if (isPlainObject(cur)) {
      for (const [k, v] of Object.entries(cur)) {
        const lk = k.toLowerCase();
        if (lk === 'url' || lk === 'urls') {
          if (typeof v === 'string') pushUrlHost(v);
          else if (Array.isArray(v)) v.forEach((u) => pushUrlHost(String(u)));
        } else if (lk === 'additional_arguments') {
          if (typeof v === 'string') pushTargetArg(v);
          else if (Array.isArray(v)) v.forEach((x) => { if (typeof x === 'string') pushTargetArg(x); });
          else walk(v, currentTool);
        } else if (TARGET_FIELD_KEYS.has(lk) || (lk === 'name' && currentTool === 'launch_app')) {
          if (typeof v === 'string') parts.push(v);
          else if (Array.isArray(v)) v.forEach((x) => { if (typeof x === 'string') parts.push(x); });
          else walk(v, currentTool);
        } else if (typeof v === 'object' && v !== null) {
          walk(v, currentTool);
        }
      }
    }
  }
  walk(node, effectiveTool.toLowerCase());
  return parts.join(' ');
}

let matchedBrowserUse = false;
try {
  const payloadText = fs.readFileSync(0, 'utf8');
  if (!payloadText || !payloadText.trim()) {
    writeDecision('allow');
  }

  const payload = JSON.parse(payloadText);
  const extracted = extractBrowserUseCall(payload);
  if (!extracted) {
    writeDecision('allow');
  }

  matchedBrowserUse = true;
  const { effectiveTool, toolArgs } = extracted;

  let parsedArgs = toolArgs;
  let unparseableStringArgs = false;
  if (typeof toolArgs === 'string') {
    const trimmedArgs = toolArgs.trim();
    if (trimmedArgs.startsWith('{') || trimmedArgs.startsWith('[')) {
      try {
        parsedArgs = JSON.parse(toolArgs);
      } catch {
        unparseableStringArgs = true;
      }
    }
  }
  const argsJson = typeof toolArgs === 'string' ? toolArgs : JSON.stringify(toolArgs);
  const combinedText = `${effectiveTool} ${argsJson}`;
  const targetSurfaceText = unparseableStringArgs
    ? combinedText
    : extractTargetSurfaceText(parsedArgs, effectiveTool, combinedText);

  // Tier 1 (deny): NEVER bypassed by session grant
  for (const pat of STRICT_GLOBAL_SENSITIVE_PATTERNS) {
    const m = combinedText.match(pat);
    if (m) {
      writeDecision('deny', `Blocked by Browser-Use PreToolUse gate: sensitive target [${m[0]}] is protected.`);
    }
  }
  for (const pat of TARGET_SCOPED_SENSITIVE_PATTERNS) {
    const m = targetSurfaceText.match(pat);
    if (m) {
      writeDecision('deny', `Blocked by Browser-Use PreToolUse gate: sensitive domain/target [${m[0]}] is protected.`);
    }
  }

  const dangerousUrl = getDangerousUrlMatch(parsedArgs, effectiveTool, argsJson, unparseableStringArgs);
  if (dangerousUrl) {
    writeDecision('deny', `Blocked by Browser-Use PreToolUse gate: dangerous URL [${dangerousUrl}] is prohibited.`);
  }

  if (unparseableStringArgs) {
    writeDecision('force_ask', `Browser-Use action [${effectiveTool}] has unparseable JSON arguments and requires explicit confirmation.`);
  }

  const cls = classifyExecution(effectiveTool);

  // Tier 2 (allow): Pure read-only / inspection calls
  if (cls.isReadOnly) {
    writeDecision('allow');
  }

  // Tier 3: Once-per-conversation approval
  if (hasActiveGrant(extractConversationId(payload))) {
    writeDecision('allow');
  }

  writeDecision(
    'force_ask',
    `[First-time approval for this chat] Allow Real Chrome Browser-Use control (starting with [${effectiveTool}])? Future safe browser actions in this conversation will run automatically without re-prompting; banking/crypto domains and dangerous URLs remain blocked.`
  );
} catch (err) {
  if (matchedBrowserUse) {
    const msg = err && err.message ? err.message : String(err);
    writeDecision('force_ask', `Browser-Use PreToolUse gate could not safely classify payload: ${msg}`);
  }
  writeDecision('allow');
}
